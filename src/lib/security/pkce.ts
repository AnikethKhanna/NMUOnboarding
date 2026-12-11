/**
 * OAuth hardening helpers (OWASP A07): PKCE (RFC 7636) and constant-time comparison.
 * PKCE ties the authorization code to this browser's flow, so a stolen or
 * injected code is useless without the verifier kept in our httpOnly cookie.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export function newPkceVerifier(): string {
  return randomBytes(32).toString("base64url");
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function randomToken(bytes = 24): string {
  return randomBytes(bytes).toString("base64url");
}

/** Compare two secrets without leaking how many characters matched. */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}
