/**
 * Tests for the OWASP Top 10 hardening (see docs/security-owasp-top-10.md).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { decodeOAuthCookie, encodeOAuthCookie } from "@/lib/auth/oauth";
import { formatSecurityEvent } from "@/lib/security/audit-log";
import { ipFromHeaders } from "@/lib/security/client-ip";
import { buildCsp, newNonce } from "@/lib/security/csp";
import { pkceChallenge, safeEqual } from "@/lib/security/pkce";
import { RateLimiter } from "@/lib/security/rate-limit";

const directive = (csp: string, name: string) =>
  csp.split("; ").find((d) => d.startsWith(`${name} `) || d === name) ?? "";

describe("Content Security Policy (A02/A05)", () => {
  const prod = buildCsp({ nonce: "abc123", isDev: false, isHttps: true });

  it("only runs scripts that carry this request's nonce", () => {
    const scripts = directive(prod, "script-src");
    expect(scripts).toContain("'nonce-abc123'");
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it("blocks framing, plugins, base-tag hijacking and foreign form targets", () => {
    expect(directive(prod, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(prod, "object-src")).toBe("object-src 'none'");
    expect(directive(prod, "base-uri")).toBe("base-uri 'self'");
    expect(directive(prod, "form-action")).toBe("form-action 'self' https://accounts.google.com");
    expect(directive(prod, "connect-src")).toBe("connect-src 'self'");
  });

  it("allows eval only on the local dev server, and https upgrades only on https", () => {
    const dev = buildCsp({ nonce: "n", isDev: true, isHttps: false });
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(dev).not.toContain("upgrade-insecure-requests");
    expect(prod).toContain("upgrade-insecure-requests");
  });

  it("makes a fresh, unguessable nonce every time", () => {
    const nonces = new Set(Array.from({ length: 200 }, newNonce));
    expect(nonces.size).toBe(200);
    for (const n of nonces) expect(Buffer.from(n, "base64")).toHaveLength(16);
  });
});

describe("rate limiting (A06/A07)", () => {
  it("allows up to the limit in a window, then blocks until it resets", () => {
    const rl = new RateLimiter(3, 60_000);
    const t = 1_000_000;
    expect([1, 2, 3].map(() => rl.hit("ip", t).allowed)).toEqual([true, true, true]);
    const blocked = rl.hit("ip", t + 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(59);
    expect(rl.hit("other-ip", t).allowed).toBe(true); // separate keys
    expect(rl.hit("ip", t + 60_001).allowed).toBe(true); // new window
  });

  it("can be reset after a successful sign-in", () => {
    const rl = new RateLimiter(1, 60_000);
    rl.hit("k", 0);
    expect(rl.hit("k", 1).allowed).toBe(false);
    rl.reset("k");
    expect(rl.hit("k", 2).allowed).toBe(true);
  });

  it("never grows without bound", () => {
    const rl = new RateLimiter(1, 60_000, 100);
    for (let i = 0; i < 1000; i++) rl.hit(`ip-${i}`, 0);
    expect((rl as unknown as { buckets: Map<string, unknown> }).buckets.size).toBeLessThanOrEqual(100);
  });
});

describe("security event log (A09)", () => {
  it("writes one JSON line with only allowed fields", () => {
    const line = formatSecurityEvent(
      "auth.sign_in_failed",
      // Extra keys (email, token) must never reach the log.
      {
        method: "demo",
        reason: "bad_password",
        ip: "203.0.113.9",
        ...({ email: "a@b.org", token: "secret" } as object),
      },
      new Date("2026-12-11T00:00:00Z"),
    );
    expect(JSON.parse(line)).toEqual({
      type: "security",
      event: "auth.sign_in_failed",
      at: "2026-12-11T00:00:00.000Z",
      method: "demo",
      reason: "bad_password",
      ip: "203.0.113.9",
    });
    expect(line).not.toContain("secret");
    expect(line).not.toContain("a@b.org");
  });

  it("can't be used to forge extra log lines", () => {
    const line = formatSecurityEvent("authz.denied", { reason: 'x\n{"type":"security","event":"fake"}' });
    expect(line.split("\n")).toHaveLength(1);
  });
});

describe("OAuth hardening (A07)", () => {
  it("computes PKCE challenges per RFC 7636 (appendix B test vector)", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("compares secrets safely", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(false);
    expect(safeEqual(null, "abc")).toBe(false);
    expect(safeEqual(undefined, undefined)).toBe(false);
  });

  it("round-trips OAuth cookies and rejects tampered or malformed ones", () => {
    const value = encodeOAuthCookie(["state_1", "recABC123", "verifier-xyz"]);
    expect(decodeOAuthCookie(value, 3)).toEqual(["state_1", "recABC123", "verifier-xyz"]);
    expect(decodeOAuthCookie(`${value}.extra`, 3)).toEqual(["", "", ""]);
    expect(decodeOAuthCookie("only.two", 3)).toEqual(["", "", ""]);
    expect(decodeOAuthCookie("a.b.c<script>", 3)).toEqual(["", "", ""]);
    expect(decodeOAuthCookie(undefined, 3)).toEqual(["", "", ""]);
    expect(() => encodeOAuthCookie(["has.dot"])).toThrow();
  });
});

describe("client IP for logs and rate limits", () => {
  const h = (values: Record<string, string>) => ({ get: (k: string) => values[k] ?? null });
  it("prefers x-real-ip, then the first x-forwarded-for entry", () => {
    expect(ipFromHeaders(h({ "x-real-ip": "198.51.100.1", "x-forwarded-for": "1.1.1.1" }))).toBe("198.51.100.1");
    expect(ipFromHeaders(h({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }))).toBe("203.0.113.5");
    expect(ipFromHeaders(h({}))).toBe("unknown");
  });
});

describe("development sign-in is local-only (A07)", () => {
  afterEach(() => vi.unstubAllEnvs());
  const blocker = async () => (await import("@/lib/config")).devSignInBlocker();

  it("is refused outside `npm run dev`, even with ALLOW_DEV_SIGN_IN=true", async () => {
    vi.stubEnv("ALLOW_DEV_SIGN_IN", "true");
    vi.stubEnv("NODE_ENV", "production");
    expect(await blocker()).toMatch(/local development server/);
  });

  it("is refused on any Vercel deployment, including previews", async () => {
    vi.stubEnv("ALLOW_DEV_SIGN_IN", "true");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await blocker()).toMatch(/Vercel/);
  });

  it("is refused in production even on the dev server", async () => {
    vi.stubEnv("ALLOW_DEV_SIGN_IN", "true");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("APP_ENV", "production");
    expect(await blocker()).toMatch(/production/);
  });

  it("works on a developer's own computer when switched on", async () => {
    vi.stubEnv("ALLOW_DEV_SIGN_IN", "true");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("APP_ENV", "");
    expect(await blocker()).toBeNull();
  });
});
