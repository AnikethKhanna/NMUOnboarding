import { NextResponse, type NextRequest } from "next/server";
import { OAUTH_STATE_COOKIE, encodeOAuthCookie } from "@/lib/auth/oauth";
import { getAppUrl, getGoogleOAuthConfig } from "@/lib/config";
import { newPkceVerifier, pkceChallenge, randomToken } from "@/lib/security/pkce";

/**
 * Step 1 of "Sign in with Google": send the user to Google's consent screen.
 * Protections: random `state` (CSRF), PKCE (a stolen code is useless without
 * our verifier), and an OpenID `nonce` (a replayed ID token is rejected).
 * All three live only in a short-lived httpOnly cookie.
 */
export async function GET(request: NextRequest) {
  const google = getGoogleOAuthConfig();
  if (!google) return NextResponse.redirect(new URL("/sign-in?error=google-not-configured", request.url));

  const state = randomToken();
  const verifier = newPkceVerifier();
  const nonce = randomToken();
  const origin = getAppUrl() ?? request.nextUrl.origin;
  const params = new URLSearchParams({
    client_id: google.clientId,
    redirect_uri: `${origin}/auth/google/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: pkceChallenge(verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  if (google.allowedDomain) params.set("hd", google.allowedDomain);

  const res = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  res.cookies.set(OAUTH_STATE_COOKIE, encodeOAuthCookie([state, verifier, nonce]), {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax",
    path: "/auth/google",
    maxAge: 600,
  });
  return res;
}
