export const OAUTH_STATE_COOKIE = "nmu_oauth_state";
/** Separate state cookie for "Connect Google Calendar", bound to the signed-in user. */
export const CALENDAR_OAUTH_STATE_COOKIE = "nmu_calendar_oauth_state";
export const CALENDAR_OAUTH_PATH = "/auth/google/calendar";

/**
 * OAuth flow cookies hold a few random values (state, PKCE verifier, nonce,
 * user ID). All are base64url / record IDs, so "." is a safe separator.
 */
export function encodeOAuthCookie(parts: string[]): string {
  if (parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) throw new Error("OAuth cookie parts must be base64url");
  return parts.join(".");
}

/** Returns exactly `count` parts, or an array of empty strings if the cookie is missing or malformed. */
export function decodeOAuthCookie(value: string | undefined, count: number): string[] {
  const parts = (value ?? "").split(".");
  const valid = parts.length === count && parts.every((p) => /^[A-Za-z0-9_-]+$/.test(p));
  return valid ? parts : Array.from({ length: count }, () => "");
}
