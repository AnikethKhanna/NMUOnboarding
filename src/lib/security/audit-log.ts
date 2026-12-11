/**
 * Security event log (OWASP A09 Logging & Alerting Failures).
 *
 * One JSON line per security-relevant event, written to the server log
 * (Vercel → Project → Logs, or a log drain). Designed to be searchable and
 * alertable, e.g. filter on `"type":"security"` and `"event":"auth.sign_in_failed"`.
 *
 * Never log secrets, tokens, passwords, full emails, task titles or notes.
 * Users are identified by their Airtable record ID only.
 */

export type SecurityEvent =
  | "auth.sign_in"
  | "auth.sign_in_failed"
  | "auth.sign_out"
  | "auth.session_rejected"
  | "auth.rate_limited"
  | "authz.denied"
  | "admin.project_deleted"
  | "admin.site_created"
  | "admin.template_created"
  | "admin.workflow_updated"
  | "integration.calendar_connected"
  | "integration.calendar_disconnected"
  | "cron.unauthorized";

export interface SecurityEventDetails {
  /** Airtable record ID of the person acting, if known */
  userId?: string;
  /** Short machine-readable reason, e.g. "bad_state", "not_registered" */
  reason?: string;
  /** Sign-in method or feature, e.g. "google", "demo", "dev" */
  method?: string;
  /** Record the action was about (project/site/template ID) */
  target?: string;
  /** Permission that was missing */
  permission?: string;
  /** Client IP (security logs need it to spot repeated attacks) */
  ip?: string;
}

const ALLOWED_KEYS: (keyof SecurityEventDetails)[] = ["userId", "reason", "method", "target", "permission", "ip"];

/** Build the log line (exported for tests). Unknown keys are dropped; values are trimmed. */
export function formatSecurityEvent(
  event: SecurityEvent,
  details: SecurityEventDetails = {},
  now = new Date(),
): string {
  const safe: Record<string, string> = {};
  for (const key of ALLOWED_KEYS) {
    const value = details[key];
    if (typeof value === "string" && value) safe[key] = value.replace(/[\r\n]/g, " ").slice(0, 120);
  }
  return JSON.stringify({ type: "security", event, at: now.toISOString(), ...safe });
}

export function logSecurityEvent(event: SecurityEvent, details: SecurityEventDetails = {}): void {
  const line = formatSecurityEvent(event, details);
  if (
    event === "auth.sign_in" ||
    event === "auth.sign_out" ||
    event.startsWith("admin.") ||
    event.startsWith("integration.")
  )
    console.info(line);
  else console.warn(line);
}
