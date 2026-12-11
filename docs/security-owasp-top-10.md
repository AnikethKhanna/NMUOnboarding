# Security review: OWASP Top 10 (2025)

| | |
| --- | --- |
| **Application** | NMU Onboarding (this repository) |
| **Code reviewed** | `main` at commit `5ca261c` (December 11, 2026), plus the fixes described here |
| **Standard** | [OWASP Top 10:2025](https://owasp.org/Top10/) (mapping to the 2021 edition included) |
| **Prepared by** | The capstone team, with Claude Code (AI coding agent) doing the code review, fixes and tests. The team should review this document before it's shared with NMU. |
| **Result** | No critical issue found in the deployed code. **9 weaknesses fixed**, 284 automated tests passing, 0 known vulnerable dependencies. Some protections depend on **settings NMU must turn on** when deploying ([checklist](#deployment-security-checklist-for-nmu)). |

> **Plain-language summary.** The app already did the most important things
> right: every page and action checks who you are and what you're allowed to
> do *on the server*, secrets never reach the browser, and stored Google tokens
> are encrypted. This review added the protections a production website is
> expected to have and that were missing: browser security headers, a strict
> Content Security Policy, safer Google sign-in, sign-in rate limiting, a
> security event log, safe error pages, automated security checks on every
> change, and fixes for vulnerable developer tools. It also closed one
> misconfiguration risk where password-free test sign-in could have been
> switched on for a public preview site.

---

## Contents

1. [Summary table](#summary-table)
2. [How the review was done](#how-the-review-was-done)
3. [What the app exposes (attack surface)](#what-the-app-exposes-attack-surface)
4. [A01 Broken Access Control](#a01-broken-access-control)
5. [A02 Security Misconfiguration](#a02-security-misconfiguration)
6. [A03 Software Supply Chain Failures](#a03-software-supply-chain-failures)
7. [A04 Cryptographic Failures](#a04-cryptographic-failures)
8. [A05 Injection](#a05-injection)
9. [A06 Insecure Design](#a06-insecure-design)
10. [A07 Authentication Failures](#a07-authentication-failures)
11. [A08 Software or Data Integrity Failures](#a08-software-or-data-integrity-failures)
12. [A09 Security Logging and Alerting Failures](#a09-security-logging-and-alerting-failures)
13. [A10 Mishandling of Exceptional Conditions](#a10-mishandling-of-exceptional-conditions)
14. [Deployment security checklist for NMU](#deployment-security-checklist-for-nmu)
15. [Remaining risks (risk register)](#remaining-risks-risk-register)
16. [Files changed](#files-changed)
17. [How to re-check](#how-to-re-check)

---

## Summary table

"Before" describes `main` at `5ca261c`. "After" includes the changes in this review.

| # | OWASP 2025 category | Before | After | Main changes |
| --- | --- | --- | --- | --- |
| A01 | Broken Access Control | ✅ Strong | ✅ Strong | No gaps in access checks. Denied attempts are now logged (A09). |
| A02 | Security Misconfiguration | ⚠️ Partial | ✅ | Security headers on every response; strict per-request CSP; password-free dev sign-in now impossible on any deployment |
| A03 | Software Supply Chain Failures | ⚠️ Partial | ✅ | 11 vulnerable dev-tool packages fixed (3 critical); CI with `npm audit`; Dependabot |
| A04 | Cryptographic Failures | ✅ Strong | ✅ Strong | HSTS added; existing encryption reviewed and kept |
| A05 | Injection | ✅ Good | ✅ Strong | Nonce-based Content Security Policy as a second line of defense against XSS |
| A06 | Insecure Design | ⚠️ Partial | ✅ | Sign-in rate limiting; threat review written down (this document) |
| A07 | Authentication Failures | ⚠️ Partial | ✅ | PKCE and an ID-token nonce for Google sign-in; PKCE for Calendar connect; constant-time state checks; sign-in fails closed |
| A08 | Software or Data Integrity Failures | ⚠️ Partial | ✅ | CI must pass on every change; locked installs (`npm ci`); least-privilege workflow |
| A09 | Security Logging and Alerting Failures | ❌ Missing | ✅ | Structured security event log for sign-ins, denials, admin actions and attacks on the daily job |
| A10 | Mishandling of Exceptional Conditions | ⚠️ Partial | ✅ | Error pages that leak nothing; sign-in callback fails closed when Google or Airtable fail |

Legend: ✅ in place · ⚠️ partly in place · ❌ missing.

---

## How the review was done

1. **Mapped every way into the app.** That's 17 server actions in 8 files,
   7 API/auth route handlers, 16 pages, and the daily Vercel Cron job
   ([attack surface](#what-the-app-exposes-attack-surface)). For each one we
   checked that it verifies the signed-in user and their permission **before**
   reading or changing data.
2. **Searched the code for dangerous patterns:** raw HTML, `eval`,
   user-controlled links and redirects, Airtable formula building, response
   headers, cookies, crypto, logging, and error handling.
3. **Ran `npm audit`** for known-vulnerable dependencies.
4. **Fixed the gaps,** each with automated tests
   ([`tests/security.test.ts`](../tests/security.test.ts), plus updates to
   `tests/demo-accounts.test.ts`). We confirmed the new tests **fail on the old
   code** where possible.
5. **Ran a production build in a real browser.** We visited every main page as
   an Admin and as a Staff user, recording any Content Security Policy
   violation or console error (none found). We used interactive features
   (status dropdowns, filters, the New Project preview) to prove the stricter
   policy breaks nothing. We also confirmed the site refuses to load in another
   site's frame, and checked the actual HTTP headers and OAuth redirects.

**Limits of this review.** It is a code review plus automated and manual
testing by the development team. It is **not** a third-party penetration test.
Nothing was tested against NMU's live Airtable base, Google Cloud project or
Vercel account, because those don't exist yet. The OWASP website wasn't
reachable from the environment used for the review, so the category names
follow the OWASP Top 10:2025 list as we know it; check them against
<https://owasp.org/Top10/> when citing this document.

---

## What the app exposes (attack surface)

| Entry point | Who can use it | Protection |
| --- | --- | --- |
| Pages under `/my-tasks`, `/calendar`, `/projects`, `/templates` | Signed-in users | Signed-in layout redirects anonymous visitors; each page checks permissions; inaccessible projects return "not found" |
| 17 server actions (forms and buttons) | Signed-in users, per permission | `requirePermission()` / `can…()` checks at the start of each action; Next.js rejects cross-site action calls (Origin check) |
| `/auth/google/*` (sign-in, Calendar, Sheets OAuth) | Anyone (sign-in) / signed-in users | OAuth `state` + PKCE (+ nonce for sign-in) in short-lived httpOnly cookies; email must match an active Users row |
| `/api/tasks/export/csv` | Signed-in users with `task.export` | Same permission and filter code as the dashboard; `no-store` |
| `/api/cron/calendar-sync` | Vercel Cron only | `Authorization: Bearer <CRON_SECRET>`, constant-time check; refuses everything if the secret is unset |

**Roles:** Admin (everything), Staff (only their own tasks), Partner (no access
yet). These are defined in
[`src/lib/auth/permissions.ts`](../src/lib/auth/permissions.ts).

**Data:** Airtable is the only datastore, and only the server can reach it.
Google refresh tokens are stored encrypted. **Secrets:** server-side
environment variables only.

---

## A01 Broken Access Control

**The guideline.** Users must not act outside their permissions: no viewing or
changing other people's data, no reaching admin functions, no tampering with
IDs in URLs or forms (IDOR), and no cross-site request forgery. The 2025
edition also includes server-side request forgery (SSRF) here.

**What we checked**

- Every server action and route handler: does it check the session and the
  specific permission before touching data? (Table above. All 24 entry points
  do.)
- **IDOR.** Can a Staff user change a task ID, project ID or user ID in a form
  or URL to reach someone else's data? Task status updates re-check
  `canUpdateTask(user, project, task)` on the server. Program edits verify the
  task belongs to that program. Calendar actions take the user ID from the
  session, never from the form. Exports reload the user and ignore
  `scope=all` / `assignee=` for Staff.
- **Enumeration.** A project a user can't see returns the same "not found" as a
  project that doesn't exist.
- **CSRF.** All state changes go through server actions (POST). Next.js
  compares the `Origin` header with the host and rejects cross-site calls. The
  session cookie is `SameSite=Lax`. The only GET routes either change nothing
  (CSV download, OAuth start) or are secret-protected (cron).
- **Open redirects.** Redirect targets are fixed paths or built from validated
  record IDs; none come from a free-form URL parameter.
- **SSRF.** The server only calls fixed hosts (`api.airtable.com`,
  `oauth2.googleapis.com`, `www.googleapis.com`, `sheets.googleapis.com`). The
  one user-chosen value in a Google URL, the calendar ID, is URL-encoded, and
  the calendar must be one Google lists as owned by that person.
- **Deactivation.** Unticking **Active** in Airtable locks a person out within
  60 seconds, because the session's user is re-read at least once a minute.

**Findings.** ✅ **No access-control flaws found.** This was the strongest area,
because access control was a design rule from the start: "hiding buttons is not
security". Earlier browser tests also replayed a Staff session against Admin
forms and confirmed the server refuses.

**Risk if this were missing.** A Staff member, or anyone who signs in, could
read or change any program, delete projects, or export everyone's tasks just by
editing a URL or form.

**Changes made.** Access denials in server actions are now **logged** (see
A09): `authz.denied` events record the user ID and the missing permission.

**Recommendations.** Keep using `requirePermission()` / `can…()` in every new
action, and add a test like `tests/permissions.test.ts` for each new
permission.

---

## A02 Security Misconfiguration

**The guideline.** Insecure defaults, missing hardening, unnecessary features
left on, verbose errors, and missing security headers.

**What we checked:** HTTP response headers, framework defaults, test-only
features, error output, and environment-variable handling.

**Findings**

| Finding | Before | Severity |
| --- | --- | --- |
| No security headers: no Content-Security-Policy, X-Frame-Options, HSTS, X-Content-Type-Options, Referrer-Policy or Permissions-Policy | ❌ | Medium |
| **Password-free "dev sign-in" was refused only on the *production* deployment.** If someone set `ALLOW_DEV_SIGN_IN=true` on a Vercel **preview** deployment (public URL), anyone could sign in as any user, Admins included, by typing an email. | ⚠️ | **High** (needs a misconfiguration, but the impact is a full takeover) |
| `X-Powered-By` header | ✅ already off | — |
| In-memory sample-data mode refused in production | ✅ already | — |
| Secrets server-only (`server-only` guard on `config.ts`; no `NEXT_PUBLIC_` secrets) | ✅ already | — |

**Risks if missing**

- **No Content Security Policy:** if any XSS bug ever appeared, an attacker's
  script could run with full access to the signed-in user's session.
- **No frame protection (clickjacking):** a malicious site could load the app in
  an invisible frame and trick an Admin into clicking **Delete project**.
- **No HSTS:** a first visit over plain `http://` on hostile Wi-Fi could be
  intercepted.
- **No `nosniff`:** a browser might treat a downloaded file as a script.
- **Referrer leaks:** full URLs (with project IDs and filters) would be sent to
  other sites.
- **Dev sign-in on a preview:** complete account takeover by anyone with the
  URL.

**Changes made**

1. **Security headers on every response**
   ([`next.config.ts`](../next.config.ts)):
   `Strict-Transport-Security: max-age=63072000; includeSubDomains`,
   `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
   `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy`
   disabling camera, microphone, geolocation, payment, USB and topics,
   `Cross-Origin-Opener-Policy: same-origin`, and `X-DNS-Prefetch-Control: off`.
   API routes also get `Content-Security-Policy: default-src 'none';
   frame-ancestors 'none'` and `Cache-Control: private, no-store`.
2. **Per-request Content Security Policy with a nonce**
   ([`src/proxy.ts`](../src/proxy.ts),
   [`src/lib/security/csp.ts`](../src/lib/security/csp.ts)). This follows the
   Next.js 16 guide bundled with the framework. Each page request gets a fresh
   random 128-bit nonce. Only scripts carrying it run (`'strict-dynamic'`, no
   `'unsafe-inline'` or `'unsafe-eval'` for scripts in production). The policy
   also sets `frame-ancestors 'none'`, `object-src 'none'`,
   `base-uri 'self'`, `form-action 'self' https://accounts.google.com`, and
   `connect-src 'self'`, plus `upgrade-insecure-requests` over HTTPS. The root
   layout renders per request (`connection()`), so every page gets the nonce.
3. **Dev sign-in can only run on a developer's own computer**
   ([`src/lib/config.ts`](../src/lib/config.ts)). It now requires the local
   dev server (`NODE_ENV=development`, i.e. `npm run dev`), and is refused on
   **any** Vercel deployment (`VERCEL` set) and whenever `APP_ENV=production`,
   whatever `ALLOW_DEV_SIGN_IN` says. `.env.example` explains this.

**Verified**

- Production build: all headers present.
- All 12 script tags on a page carry that request's nonce, and the nonce
  differs on each request.
- No CSP violations across 9 pages in a real browser, and interactive features
  still work.
- The site refuses to render inside another site's iframe.
- The production build doesn't offer dev sign-in, even with
  `ALLOW_DEV_SIGN_IN=true`.
- Unit tests for the policy and the dev sign-in rules; the dev sign-in tests
  **fail on the old code**.

**Notes and trade-offs.** `style-src` keeps `'unsafe-inline'` because React
renders some `style` attributes (e.g. progress bars), which nonces can't cover.
Inline styles can't run code, so the risk is low. HSTS isn't marked `preload`;
NMU can opt in once the final domain is settled.

---

## A03 Software Supply Chain Failures

**The guideline.** Vulnerable, unmaintained or compromised third-party
components; no inventory or update process; untrusted build pipelines.

**What we checked:** `npm audit`, the dependency list, the lockfile, and
whether anything checks dependencies over time.

**Findings**

| Finding | Before | Severity |
| --- | --- | --- |
| Code that runs on the website (production dependencies): `next`, `react`, `react-dom`, `server-only` | ✅ **0** known vulnerabilities | — |
| Developer tools (test runner, linter) | ❌ **11 vulnerable packages: 3 critical** (`vitest`, `tinypool`, `cross-spawn`), 8 moderate (`minimatch`, `@typescript-eslint/*`, `@vitest/mocker`) | Medium. These never ship to users, but run on developers' laptops and in CI. |
| Lockfile committed (`package-lock.json`) | ✅ | — |
| Automated dependency checks or updates | ❌ none | Medium |
| Very small dependency footprint (4 runtime packages; no auth, ORM or UI-kit libraries) | ✅ by design | — |

**Risk if missing.** A known-vulnerable package could be exploited, for
example through a malicious test file or crafted input to a developer tool.
New vulnerabilities would go unnoticed, because nothing checks.

**Changes made**

1. `npm audit fix`, then upgraded **Vitest 3 → 5** and **@types/node 20 → 22**
   (matching the Node 22 the README recommends). Result: **`npm audit` reports
   0 vulnerabilities**, and all tests pass on the new versions.
2. **CI pipeline**
   ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)). Every push to
   `main` and every pull request runs `npm ci`, then
   `npm audit --audit-level=high` (fails on any high or critical
   vulnerability), then lint, typecheck, tests and build.
3. **Dependabot**
   ([`.github/dependabot.yml`](../.github/dependabot.yml)) opens weekly pull
   requests for npm and GitHub Actions updates, including security fixes.
   Next.js and React packages are grouped into one pull request, because
   React refuses to run when `react` and `react-dom` versions differ.
   Unsupported major jumps (TypeScript, Node type definitions) are skipped
   until the rest of the toolchain supports them. **Merge a Dependabot pull
   request only when its CI check is green.**

**Recommendations.** Turn on **Dependabot alerts** and **secret scanning** in
GitHub (Settings → Code security). Review Dependabot pull requests rather than
auto-merging them.

---

## A04 Cryptographic Failures

**The guideline.** Sensitive data exposed through missing or weak encryption:
plain-text secrets, weak algorithms, bad key handling, no TLS.

**What we checked:** session tokens, stored Google tokens, OAuth cookies, key
handling, transport security, and what data is stored where.

**Findings (all already in place unless noted)**

| Item | Implementation | Assessment |
| --- | --- | --- |
| Session cookie | HMAC-SHA256 signed token (`uid`, `exp`) with a ≥32-character `SESSION_SECRET`; constant-time signature check; `httpOnly`, `SameSite=Lax`, `Secure` in production; 12-hour lifetime | ✅ |
| Google Calendar refresh tokens (stored in Airtable) | AES-256-GCM with a random 96-bit IV per value and an authentication tag; key `TOKEN_ENCRYPTION_KEY` (32 bytes); tampered values are rejected | ✅ |
| Sheets export tokens | AES-256-GCM in an httpOnly cookie scoped to `/my-tasks/export`, ≤1 hour, key derived from the session secret with purpose separation | ✅ |
| Demo password check | SHA-256 then `timingSafeEqual` (constant time); minimum 16 characters | ✅ |
| Cron secret check | Constant time | ✅ |
| Secrets in code, git or the browser | None. Earlier verified: a sentinel token value did not appear in any client bundle | ✅ |
| Transport (HTTPS) | Vercel serves HTTPS, but there was **no HSTS header** telling browsers to always use it | ⚠️ Low |

**Risk if missing.** Stolen sessions, forged cookies, or usable Google
tokens leaking from an Airtable export or backup.

**Changes made.** Added **HSTS** (see A02). OAuth `state` and nonce values are
now compared in constant time (`safeEqual` in
[`src/lib/security/pkce.ts`](../src/lib/security/pkce.ts)).

**Recommendations.** Store `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY` and
`CRON_SECRET` in NMU's password manager. Use **different values for Production
and Preview** in Vercel. Rotate any secret that was ever shared in chat or
email.

---

## A05 Injection

**The guideline.** Untrusted input interpreted as code or commands: SQL/NoSQL
or formula injection, cross-site scripting (XSS), header injection, CSV
injection.

**What we checked**

- **Airtable formula injection.** All 4 places that build `filterByFormula`
  either use constants or pass user values through `formulaString()`, which
  escapes quotes and backslashes. Lookups by ID only accept the `rec…`
  pattern.
- **XSS.** No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or
  `new Function` anywhere. React escapes all text. The one link built from
  outside data (the new Google Sheet) is always
  `https://docs.google.com/spreadsheets/d/<id>/edit`, so it can't become a
  `javascript:` URL.
- **CSV and spreadsheet injection.** Exported text starting with `=`, `+`, `-`
  or `@` is escaped in CSV and sent as plain text to Google Sheets (existing
  tests).
- **Header injection.** The CSV `Content-Disposition` filename is
  server-generated (date only).
- **Log injection.** New security log lines strip line breaks from every
  value, so a crafted value can't forge extra log entries (tested).
- **Input validation.** Server actions re-validate everything: allowed values,
  lengths, dates, IDs that must belong to the program, and loop checks for
  dependencies. Request bodies are capped by Next.js (1 MB default).

**Findings.** ✅ No injection flaw found. ⚠️ There was no second line of
defense if an XSS bug were ever introduced.

**Risk if missing.** An attacker's script running in an Admin's browser could
do anything that Admin can: export data, change or delete programs.

**Changes made.** The nonce-based **Content Security Policy** (A02) blocks
injected scripts even if one slipped through. Log-line sanitizing is built
into the new security log.

---

## A06 Insecure Design

**The guideline.** Security flaws in the design itself, which no amount of
correct code fixes: missing threat modeling, missing limits, trusting the
client, and unsafe business flows.

**What we checked:** the app's main security design choices, and abuse cases
such as password guessing, mass export, destructive actions and test features.

**Already designed in (✅):**
- deny-by-default roles (an unknown access level is treated as Partner, with
  no access);
- server-side authorization everywhere;
- "staff see only their own tasks";
- Airtable reachable only by the server, with no seats for staff;
- destructive actions (Delete project) are Admin-only and need confirmation;
- the Airtable setup script is additive-only and refuses non-test bases without
  `--force`;
- test-only features are fenced off from production;
- demo accounts can only be `@example.com` addresses (reserved, so they can't
  belong to a real person) and can't use Google features.

**Findings**

| Finding | Before | Severity |
| --- | --- | --- |
| Demo-account sign-in (shared password) had only a 1-second delay per wrong guess, and no limit on attempts. Parallel requests could guess faster. | ⚠️ | Low (the password must be 16+ random characters) |
| No written threat review or security documentation | ❌ | Low |

**Risk if missing.** Unlimited password guessing; and without a written
review, future changes can quietly undo protections.

**Changes made**

1. **Sign-in rate limiting**
   ([`src/lib/security/rate-limit.ts`](../src/lib/security/rate-limit.ts)):
   **10 demo sign-in attempts per 15 minutes per IP address**. After that,
   "Too many sign-in attempts" appears (logged as `auth.rate_limited`). The
   counter resets after a successful sign-in, and the 1-second delay remains.
   Memory use is bounded.
2. **This document** serves as the written security review and threat
   summary.

**Notes.** On Vercel, each server instance keeps its own counter, so this slows
attackers down rather than enforcing an exact global limit. For a hard limit,
enable **Vercel Firewall rate limiting** on `/sign-in` (see the
[checklist](#deployment-security-checklist-for-nmu)).

---

## A07 Authentication Failures

**The guideline.** Weak sign-in or session handling: credential stuffing,
weak passwords, session fixation, sessions that never expire, and flawed
OAuth/SSO flows.

**What we checked:** Google sign-in (the main method), the Calendar and Sheets
OAuth flows, demo and dev sign-in, sessions, sign-out, and deactivation.

**Already in place (✅):**
- no passwords stored for real users; Google handles sign-in, so Google's 2-Step
  Verification applies;
- Google email must be **verified** and match an **active** Users row;
- optional Workspace-domain restriction (`GOOGLE_ALLOWED_DOMAIN`);
- OAuth `state` in an httpOnly cookie;
- a new session cookie is issued at sign-in (no session fixation);
- 12-hour session lifetime;
- deactivation applies within 60 seconds;
- the Sheets export flow already used PKCE.

**Findings**

| Finding | Before | Severity |
| --- | --- | --- |
| Google **sign-in** didn't use **PKCE** or an OpenID **nonce**. Current OAuth security guidance (RFC 9700) recommends PKCE for every client, to stop authorization-code injection, and the nonce stops ID-token replay. | ⚠️ | Low–Medium (the client secret already protects the code exchange; this is defense in depth) |
| Google **Calendar connect** didn't use PKCE | ⚠️ | Low |
| OAuth `state` compared with a plain `!==` | ⚠️ | Low |
| If Google or Airtable failed during the sign-in callback, an unhandled error produced a raw error page | ⚠️ | Low |
| Password-free dev sign-in could be enabled on a preview deployment (see A02) | ⚠️ | High (if misconfigured) |
| Demo sign-in guessing limit (see A06) | ⚠️ | Low |

**Risk if missing.** An attacker who obtains an authorization code (through a
leaked log or browser history, for example), or replays an ID token, could try
to sign in as the victim. A preview deployment with dev sign-in on would allow
signing in as anyone.

**Changes made**

1. **Google sign-in** ([`src/app/auth/google/route.ts`](../src/app/auth/google/route.ts),
   [`callback/route.ts`](../src/app/auth/google/callback/route.ts)):
   - adds a PKCE `code_challenge` (S256) and an OpenID `nonce`;
   - the verifier and nonce live only in the 10-minute httpOnly cookie, next to
     `state`;
   - the callback sends `code_verifier` and requires the ID token's `nonce` to
     match;
   - `state` and `nonce` are compared in constant time;
   - malformed cookies are rejected;
   - any exception fails closed, back to the sign-in page;
   - every success and failure is logged with a reason code.
2. **Calendar connect** ([`src/app/auth/google/calendar/route.ts`](../src/app/auth/google/calendar/route.ts),
   [`callback/route.ts`](../src/app/auth/google/calendar/callback/route.ts)):
   PKCE added; constant-time state check; still bound to the signed-in user.
3. Dev sign-in locked to local development (A02). Demo sign-in rate-limited
   (A06).

**Verified.**
- The live redirect to Google contains `state`, `nonce`, `code_challenge` and
  `code_challenge_method=S256`, and the cookie is `HttpOnly`, path-scoped and
  10 minutes long.
- A forged callback (made-up code and state) is redirected to sign-in and
  logged as `bad_state`.
- Unit tests pass, including the RFC 7636 PKCE test vector, cookie
  tamper-rejection and constant-time comparison.

**Remaining risk.** Sessions are stateless signed cookies. Signing out deletes
the cookie, but a copied cookie stays valid until it expires (at most 12
hours). To cut someone off immediately, untick **Active** in Airtable (takes
effect within 60 seconds) or change `SESSION_SECRET`, which signs everyone out.

---

## A08 Software or Data Integrity Failures

**The guideline.** Code or data whose integrity isn't verified: unsigned or
unchecked updates, insecure CI/CD, untrusted deserialization, and critical data
changed without checks.

**What we checked:** how code reaches production, whether checks run before
merging, untrusted data parsing, and integrity of critical data flows.

**Already in place (✅):**
- the lockfile pins exact dependency versions;
- Vercel builds from GitHub;
- signed session cookies and authenticated encryption (tampering is detected);
- OAuth flows bound to the user and the flow;
- the cron job is secret-protected;
- the workflow-settings JSON is size-limited, schema-validated and
  revision-checked before saving;
- the Airtable setup script is additive-only;
- programs copy template data, so editing a template can't silently change
  history.

**Findings**

| Finding | Before | Severity |
| --- | --- | --- |
| No automated checks before code reaches `main` and production: tests, lint and audit relied on people remembering to run them | ❌ | Medium |
| Installs not locked in automation | ❌ | Low |

**Risk if missing.** Broken or vulnerable code, including a compromised
dependency update, could be merged and auto-deployed to production unnoticed.

**Changes made.** The CI workflow (A03) runs on every push and pull request. It
uses `npm ci`, which refuses to install if the lockfile and `package.json`
disagree. It runs with **read-only** repository permissions
(`permissions: contents: read`) and doesn't persist the checkout credentials.

**Recommendations (GitHub settings NMU must turn on).** Under **Settings →
Branches**, protect `main`: require pull requests, require the **CI** check to
pass, and block force-pushes. Vercel auto-deploys `main`, so this is what
prevents untested code reaching production. For the highest assurance, pin the
GitHub Actions in `ci.yml` to full commit SHAs; Dependabot can keep them
updated.

---

## A09 Security Logging and Alerting Failures

**The guideline.** Without logs of security events, and alerts on them,
attacks go unnoticed and incidents can't be investigated.

**What we checked:** what the app logged about sign-ins, failures, permission
denials and admin actions, and whether logs could leak secrets.

**Findings.** ❌ **Missing.** The app logged a few operational errors (without
secrets, which was good), but no security events: no record of sign-ins,
failed sign-ins, denied actions, deleted projects, or attempts on the cron
endpoint. **Severity: Medium.**

**Risk if missing.** Password guessing, someone probing for Admin functions, or
a deleted project couldn't be detected or traced afterwards.

**Changes made.** New structured **security event log**
([`src/lib/security/audit-log.ts`](../src/lib/security/audit-log.ts)). Each
event is one JSON line with `"type":"security"`, written to the server log
(Vercel → Project → **Logs**):

| Event | When |
| --- | --- |
| `auth.sign_in` / `auth.sign_in_failed` | Every Google, demo or dev sign-in attempt, with a reason code (e.g. `bad_state`, `bad_nonce`, `unknown_user`, `inactive_user`, `wrong_domain`, `bad_password`) |
| `auth.sign_out` | Sign-out |
| `auth.session_rejected` | A valid cookie for a deleted or deactivated user |
| `auth.rate_limited` | The sign-in limit was hit |
| `authz.denied` | A server action was refused for lack of permission |
| `admin.project_deleted`, `admin.site_created`, `admin.template_created`, `admin.workflow_updated` | Admin changes (audit trail) |
| `integration.calendar_connected` / `_disconnected` | Google Calendar connections |
| `cron.unauthorized` | A call to the daily job without the right secret |

Example:
`{"type":"security","event":"auth.sign_in_failed","at":"2026-12-11T20:09:36.737Z","reason":"bad_state","method":"google","ip":"127.0.0.1"}`

**Privacy by design.** Only an allow-list of fields can be logged: user record
ID, reason, method, target record ID, permission and IP. Emails, names, task
titles, tokens and passwords **can't** be logged, even by mistake; unknown
fields are dropped. Line breaks are stripped. This is covered by tests.

**Verified.** Running the production build, a forged OAuth callback and an
unauthenticated cron call each produced the expected log line.

**Recommendations (alerting).** Vercel keeps runtime logs only for a short
time, depending on the plan. Set up a **log drain** (Vercel → Settings → Log
Drains) to a log service, and alert on:
- many `auth.sign_in_failed` or `auth.rate_limited` events from one IP;
- any `cron.unauthorized`;
- `admin.project_deleted`.

Page-level denials (e.g. a Staff user opening `/templates`) show a "not
allowed" message without a log entry. Only *action* denials are logged, to
keep noise down.

---

## A10 Mishandling of Exceptional Conditions

**The guideline** (new in 2025). Errors and unexpected situations must be
handled safely: fail closed, don't leak details, and don't leave things
half-done.

**What we checked:** error pages, error handling in route handlers and
actions, behavior when Airtable or Google are down, and partial-failure
behavior.

**Already in place (✅):**
- permission checks fail closed (unknown roles get no access; a missing
  `CRON_SECRET` refuses every call);
- actions catch errors and show generic messages;
- project creation marks a half-finished project **"Setting Up"** rather than
  hiding it;
- calendar sync retries with backoff and records errors without stopping;
- Sheets export doesn't auto-retry creates, to avoid duplicates;
- production Next.js hides server error messages and shows only a reference
  code (`digest`);
- logs record error types, never tokens or data.

**Findings**

| Finding | Before | Severity |
| --- | --- | --- |
| No error pages: unexpected errors showed the framework's bare default page, with no guidance or way back | ⚠️ | Low |
| Google sign-in callback: a network or Airtable failure threw an unhandled exception instead of returning to sign-in | ⚠️ | Low |

**Risk if missing.** Confusing failures. In worse cases, unhandled paths can
leak internals or leave a sign-in flow in an inconsistent state.

**Changes made**

1. **Error pages:**
   - [`src/app/(app)/error.tsx`](../src/app/(app)/error.tsx), for signed-in
     screens: "Something went wrong. Nothing was changed", with **Try again**,
     **Go to My Tasks**, and the reference code to give an admin;
   - [`src/app/global-error.tsx`](../src/app/global-error.tsx), the last
     resort if even the main layout fails.

   Neither ever shows error messages or stack traces.
2. **Sign-in callback fails closed:** all network and Airtable steps are
   wrapped. Any error sends the person back to the sign-in page and logs
   `server_error`.

---

## Deployment security checklist for NMU

These settings live in NMU's accounts, not in the code, so they can't be done
by a code change. Do them when following the README's deployment steps.

**Vercel**
- [ ] Use separate `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY` and `CRON_SECRET`
      values for **Production** and **Preview**.
- [ ] **Never** set `ALLOW_DEV_SIGN_IN` or `DATA_BACKEND=memory`. The code now
      refuses both on Vercel, but they don't belong there.
- [ ] Keep **Deployment Protection** on for Preview deployments (Settings →
      Deployment Protection), so preview URLs aren't public.
- [ ] Optional: Vercel **Firewall** rate-limit rule on `/sign-in` (A06).
- [ ] Set up a **log drain** and alerts (A09).
- [ ] Only turn on `DEMO_PASSWORD` when testers need it; remove it afterwards.

**GitHub**
- [ ] Protect `main`: require pull requests and the **CI** check; no
      force-push (A08).
- [ ] Turn on Dependabot alerts and secret scanning (A03).
- [ ] Remove student accounts after handoff.

**Google Cloud / Workspace**
- [ ] Consent screen **Internal** (Workspace) and set `GOOGLE_ALLOWED_DOMAIN`
      to NMU's domain.
- [ ] Enforce **2-Step Verification** for NMU Google accounts. It protects
      sign-in to this app too.
- [ ] Two NMU owners on the Google Cloud project.

**Airtable**
- [ ] Token scoped to **this base only**; remove `schema.bases:write` after
      setup.
- [ ] Restrict who can open the **Calendar Connections** table.
- [ ] Two NMU owners on the workspace.

---

## Remaining risks (risk register)

| Risk | Likelihood | Impact | Mitigation in place | What NMU can do |
| --- | --- | --- | --- | --- |
| A copied session cookie stays valid until it expires (≤12 h) after sign-out | Low | Medium | `httpOnly`/`Secure`/`SameSite`, deactivation within 60 s | Untick **Active**, or rotate `SESSION_SECRET` in an emergency |
| Rate limiter is per server instance | Medium | Low | Long random demo password, 1 s delay, 10-attempt window | Vercel Firewall rule; keep `DEMO_PASSWORD` off unless needed |
| `style-src 'unsafe-inline'` in the CSP | Low | Low | Scripts still need the nonce; styles can't run code | None needed |
| No in-app multi-factor authentication | Low | High | Sign-in goes through Google | Enforce Google 2-Step Verification |
| The Airtable token can read and write the whole base | Low | High | Token is server-only, never in the browser or git | Scope it to one base; restrict who can see it; rotate on staff changes |
| Third-party services (Google, Airtable, Vercel) | Low | High | Narrow OAuth scopes; encrypted refresh tokens | Use NMU-owned accounts with 2FA |
| No independent penetration test | — | — | This review plus automated tests | Consider one before handling more sensitive data |
| GitHub Actions pinned by version tag, not commit SHA | Low | Medium | Read-only workflow permissions; Dependabot updates | Pin to SHAs |

---

## Files changed

| File | Change | OWASP |
| --- | --- | --- |
| `src/proxy.ts` (new) | Per-request nonce Content Security Policy | A02, A05 |
| `src/lib/security/csp.ts` (new) | CSP builder and nonce generator | A02, A05 |
| `next.config.ts` | Security headers on every response; locked-down API headers | A02, A04 |
| `src/app/layout.tsx` | Render per request so every page gets the nonce | A02 |
| `src/lib/config.ts` | Dev sign-in only on the local dev server; never on Vercel or in production | A02, A07 |
| `src/lib/security/pkce.ts` (new) | PKCE, random tokens, constant-time compare | A07, A04 |
| `src/lib/auth/oauth.ts` | Validated OAuth cookie encoding | A07 |
| `src/app/auth/google/route.ts`, `callback/route.ts` | PKCE, nonce, constant-time state, fail closed, logging | A07, A10, A09 |
| `src/app/auth/google/calendar/route.ts`, `callback/route.ts` | PKCE, constant-time state, logging | A07, A09 |
| `src/lib/security/rate-limit.ts` (new) | Bounded in-memory rate limiter | A06, A07 |
| `src/lib/security/client-ip.ts` (new) | Client IP for logs and limits | A06, A09 |
| `src/lib/security/audit-log.ts` (new) | Structured, privacy-safe security event log | A09 |
| `src/app/sign-in/actions.ts` | Rate limiting and logging for sign-in; sign-out logging | A06, A07, A09 |
| `src/lib/auth/current-user.ts` | Log denied permissions and rejected sessions | A01, A09 |
| `src/app/(app)/projects/actions.ts`, `projects/sites/actions.ts`, `projects/[id]/save-as-template/actions.ts`, `templates/workflow/actions.ts`, `calendar/google/actions.ts`, `api/cron/calendar-sync/route.ts` | Audit-log admin actions, denials and cron attempts | A09 |
| `src/app/(app)/error.tsx`, `src/app/global-error.tsx` (new) | Safe error pages | A10 |
| `.github/workflows/ci.yml` (new) | Audit, lint, typecheck, test and build on every change | A03, A08 |
| `.github/dependabot.yml` (new) | Weekly dependency and Actions updates | A03 |
| `package.json`, `package-lock.json` | Vitest 5, @types/node 22, audit fixes (0 vulnerabilities) | A03 |
| `.env.example` | Clarified that dev sign-in is local-only | A02 |
| `tests/security.test.ts` (new), `tests/demo-accounts.test.ts` | 18 new tests | All |

---

## How to re-check

Run each of these from the project folder:

```bash
npm audit
```

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run typecheck
```

```bash
npm run build
```

To check the headers on the live site, replace the address with yours. You
should see `content-security-policy` with a `nonce-…`, `strict-transport-security`,
`x-frame-options: DENY`, `x-content-type-options: nosniff` and
`referrer-policy`:

```bash
curl -sI https://YOUR-ADDRESS/sign-in
```

For an independent second opinion, run the free
[Mozilla HTTP Observatory](https://developer.mozilla.org/en-US/observatory) or
[securityheaders.com](https://securityheaders.com) against the live URL, and
repeat this review whenever a major feature is added.
