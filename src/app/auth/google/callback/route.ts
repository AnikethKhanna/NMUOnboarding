import { NextResponse, type NextRequest } from "next/server";
import { sessionCookie } from "@/lib/auth/current-user";
import { OAUTH_STATE_COOKIE, decodeOAuthCookie } from "@/lib/auth/oauth";
import { getAppUrl, getGoogleOAuthConfig } from "@/lib/config";
import { getStore } from "@/lib/data";
import { logSecurityEvent } from "@/lib/security/audit-log";
import { ipFromHeaders } from "@/lib/security/client-ip";
import { safeEqual } from "@/lib/security/pkce";

interface IdTokenClaims {
  iss?: string;
  aud?: string;
  exp?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
  hd?: string;
}

/**
 * Step 2 of "Sign in with Google": Google redirects back here with a code.
 * We exchange it (server-to-server, over TLS, with the PKCE verifier) for an
 * ID token, check it, and sign the person in ONLY if the verified email
 * belongs to an active user in the Airtable Users table. Any failure, including
 * Google or Airtable being unreachable, ends on the sign-in page (fail closed).
 */
export async function GET(request: NextRequest) {
  const ip = ipFromHeaders(request.headers);
  const fail = (reason: string, logReason = reason) => {
    logSecurityEvent("auth.sign_in_failed", { method: "google", reason: logReason, ip });
    const res = NextResponse.redirect(new URL(`/sign-in?error=${reason}`, request.url));
    res.cookies.delete({ name: OAUTH_STATE_COOKIE, path: "/auth/google" });
    return res;
  };

  const google = getGoogleOAuthConfig();
  if (!google) return fail("google-not-configured");
  if (request.nextUrl.searchParams.get("error")) return fail("sign-in-failed", "cancelled_at_google");

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const [expectedState, verifier, expectedNonce] = decodeOAuthCookie(request.cookies.get(OAUTH_STATE_COOKIE)?.value, 3);
  if (!code || !safeEqual(state, expectedState) || !verifier || !expectedNonce)
    return fail("sign-in-failed", "bad_state");

  try {
    const origin = getAppUrl() ?? request.nextUrl.origin;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: google.clientId,
        client_secret: google.clientSecret,
        redirect_uri: `${origin}/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
      cache: "no-store",
    });
    if (!tokenRes.ok) return fail("sign-in-failed", `token_exchange_${tokenRes.status}`);
    const { id_token } = (await tokenRes.json()) as { id_token?: string };
    if (!id_token) return fail("sign-in-failed", "no_id_token");

    // The ID token came directly from Google's token endpoint over TLS, so per
    // OpenID Connect Core §3.1.3.7 its signature need not be re-verified; we
    // still check issuer, audience, expiry, nonce and email verification.
    const claims = JSON.parse(Buffer.from(id_token.split(".")[1] ?? "", "base64url").toString("utf8")) as IdTokenClaims;
    const validIssuer = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
    if (!validIssuer || claims.aud !== google.clientId || !claims.exp || claims.exp * 1000 < Date.now())
      return fail("sign-in-failed", "bad_id_token");
    if (!safeEqual(claims.nonce, expectedNonce)) return fail("sign-in-failed", "bad_nonce");
    if (!claims.email || claims.email_verified !== true) return fail("sign-in-failed", "email_not_verified");
    if (google.allowedDomain && claims.hd !== google.allowedDomain) return fail("not-registered", "wrong_domain");

    const user = await getStore().getUserByEmail(claims.email);
    if (!user || !user.active) return fail("not-registered", user ? "inactive_user" : "unknown_user");

    logSecurityEvent("auth.sign_in", { method: "google", userId: user.id, ip });
    const res = NextResponse.redirect(new URL("/my-tasks", request.url));
    res.cookies.set(sessionCookie(user.id));
    res.cookies.delete({ name: OAUTH_STATE_COOKIE, path: "/auth/google" });
    return res;
  } catch (err) {
    console.error("Google sign-in failed:", err instanceof Error ? err.name : "unknown");
    return fail("sign-in-failed", "server_error");
  }
}
