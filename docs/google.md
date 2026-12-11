# Google features: sign-in, Calendar sync, Sheets export

The app uses **one Google Cloud project and one OAuth client** for three
things:

| Feature | Needed? | Who can use it | Google access requested |
| --- | --- | --- | --- |
| **Sign in with Google** | Yes, for real users | Everyone in the Users table marked Active | `openid email profile` |
| **Google Calendar sync** | Optional | Admin and Staff (`calendar.sync`) | `openid email`, `calendar.events.owned`, `calendar.calendarlist.readonly` |
| **Google Sheets export** | Optional | Admin and Staff (`task.export`) | `openid email`, `drive.file` |

Demo accounts (`@example.com`) can't use Calendar or Sheets, because nobody
owns the Google account behind them. **Download CSV** on the export page needs
no Google setup at all.

NMU staff use Google Workspace accounts, so all three fit directly.

**Setting up the Google Cloud project** (consent screen, OAuth client, redirect
addresses, APIs and scopes) is in the README,
[step 6](../README.md#step-6-set-up-sign-in-with-google-and-optional-google-features).
This page explains how each feature behaves, how to test it locally, how to
hand it over to NMU, and how to fix common problems.

---

## Google Calendar sync

Each person can connect their own Google Calendar. Every task assigned to them
then appears as an all-day event on its due date, with pop-up reminders. NMU
asked for this instead of email reminders, because staff inboxes are already
full. Airtable stays the only source of task data: the calendar holds copies
that the app keeps up to date.

### What it does

| | |
| --- | --- |
| **What syncs** | Only tasks **assigned to that person**, in active programs they can see. It uses the same permission code as My Tasks. Admins also get only their own tasks, not everyone's. |
| **Event** | An all-day event on the due date called "NMU task: …". It shows as "free", so it never blocks meetings, and it links back to the task (when `APP_URL` is set). |
| **No duplicates** | Each event's ID is derived from the user ID and task ID. Syncing again, two syncs at once, or someone deleting an event by hand all end with exactly one event per task. |
| **Updates** | A changed due date, title or status updates the event in place. The event is removed when the task is done or not needed, the person is taken off it, its due date is cleared, the task is deleted, or the program is completed or cancelled. It comes back if the task is reopened. |
| **Only its own events** | The app only lists, changes and deletes events it created (they carry private `nmuApp`/`nmuUser` tags and an `nmu…` ID). Nothing else in the calendar is touched. |
| **Deadline reminders** | Pop-ups 1, 2, 3 and/or 7 days before (default: 2 days, at 9:00 AM) in the calendar's own time zone. Overdue tasks get no reminders. |
| **Overdue reminder** | One short event, "NMU: 3 overdue tasks", listing them. **Weekly** (default) puts it on the next Monday, **daily** on today, or it can be turned off. It's a single event that only moves on those days, so repeated syncs never create extra notifications. It disappears when nothing is overdue. |
| **Settings** | **Calendar → Google Calendar sync** (`/calendar/google`): connect, choose a calendar (only ones the person owns), turn syncing on or off, set reminders, sync now, and disconnect. Disconnecting revokes access at Google and can remove the NMU events. |

Due dates have no time of day, so deadline events are all-day and show on the
same date in every time zone. Reminders and "overdue" use the chosen calendar's
time zone.

### When syncs happen

1. **Right after a task changes**: status updates, task edits (for both old and
   new assignees), task deletion and project creation. This runs after the
   change is saved (Next.js `after()`), so saving never waits on Google.
2. **When someone presses "Sync now"** or saves their settings.
3. **Once a day**, via Vercel Cron. [`vercel.json`](../vercel.json) calls
   `GET /api/cron/calendar-sync` at 13:00 UTC (5 AM Pacific in winter, 6 AM in
   summer). This catches anything the other two missed: a failed sync, edits
   made directly in Airtable, tasks becoming overdue, and the overdue reminder
   moving.

About the daily job:

- It only runs on **production** deployments. On the Hobby plan Vercel may run
  it any time within that hour.
- Vercel sends `Authorization: Bearer <CRON_SECRET>` automatically. Without
  `CRON_SECRET` set, the endpoint refuses every request.
- Each run handles about 4 minutes' worth of people (`maxDuration` is 300
  seconds) and leaves the rest for the next run. Vercel doesn't retry a failed
  run, but the next day's run, task-change syncs and "Sync now" cover it.
- Hosting somewhere other than Vercel? Call the URL once a day from any
  scheduler with the same header.

To run it by hand (e.g. after deploying):

```bash
curl -H "Authorization: Bearer YOUR-CRON-SECRET" https://YOUR-ADDRESS/api/cron/calendar-sync
```

It replies with counts only, e.g.
`{"connections":3,"synced":3,"skipped":0,"needsReconnect":0,"errors":0,"deferred":0}`.

### When something goes wrong

| Situation | What happens |
| --- | --- |
| Access token expired (after about an hour) | Refreshed automatically, and the request is retried once. |
| Access revoked, password changed or refresh token expired | The connection is marked **Needs reconnecting**. The person sees a Reconnect button, and the daily job skips them. |
| A calendar permission was unticked on Google's screen | The connection is refused with a clear message, and the partial access is revoked. |
| Google busy (429, 5xx) | Retried 3 times with increasing waits. If it still fails, the other events are still saved, the problem shows on the settings page, and the next sync tries again. |
| The chosen calendar was deleted, or isn't the person's own | A message asks them to choose another calendar. |
| `TOKEN_ENCRYPTION_KEY` changed | Stored tokens can't be decrypted, so everyone is asked to reconnect. |
| Calendar Connections table missing in Airtable | The settings page says so (admins see the table name). |

### Security

- Google access is requested only when someone clicks **Connect**, and only
  for calendars **the person owns**. The app can't read or change calendars
  that are merely shared with them.
- The refresh token is encrypted (AES-256-GCM, `TOKEN_ENCRYPTION_KEY`) before
  it is stored in Airtable. Tokens never reach the browser, and logs record
  only error types and status codes.
- The connect flow uses PKCE and a one-time `state` tied to the signed-in user.

---

## Google Sheets export

On **My Tasks**, choose a scope (admins can pick Everyone's tasks), filters and
sort order, then click **Export to Google Sheets**.

1. The export page shows how many tasks match and the first five rows.
2. **Authorize Google Sheets**, using the Google account that matches your NMU
   email. The app refuses a different account.
3. **Create Google Sheet** makes a new spreadsheet in your own Drive and links
   to it. The app never changes its sharing.

**Download CSV** on the same page gives the same rows without any Google
setup.

Details:

- The export includes every matching task, including ones hidden in collapsed
  sections. Like My Tasks, it only covers active programs (not Completed or
  Cancelled). Staff can't widen it by editing the URL.
- Columns: Task Name, Program/Project, Assigned To, Status, Due Date, Days
  Overdue, Phase, Owner Role, Description, Notes, Document Links, Blocked.
  Dates are `YYYY-MM-DD`.
- It's a snapshot taken when you click Create; it doesn't stay in sync.
- Text starting with `=` is written as text, never as a formula (in the CSV
  too).
- Very large exports (over 2 MB) show a message asking you to narrow the
  filters; nothing is silently cut off.
- Creating isn't retried automatically, to avoid duplicate files. If Google
  doesn't confirm, the page asks you to check Drive before trying again.
- The `drive.file` scope only lets the app touch files it created. The
  short-lived access token is kept encrypted in a cookie for at most an hour;
  no refresh token is stored and no Airtable table is needed.

---

## Trying it locally with your own Google Cloud project

Any team member can test the real Google connection with a personal Google
account, before NMU has a project.

1. At <https://console.cloud.google.com>, create a project (e.g. "NMU
   Onboarding Test") and enable **Google Calendar API** and/or **Google Sheets
   API**.
2. **Google Auth Platform → Audience**: user type **External**, publishing
   status **Testing** (don't publish). Add every Gmail address you'll test with
   under **Test users**.
3. **Data access**: add the scopes from the table at the top of this page.
4. **Credentials → Create credentials → OAuth client ID → Web application**,
   with these **Authorized redirect URIs**:

   ```
   http://localhost:3000/auth/google/callback
   http://localhost:3000/auth/google/calendar/callback
   http://localhost:3000/auth/google/sheets/callback
   ```

5. In `.env.local`:

   ```
   DATA_BACKEND=memory
   ALLOW_DEV_SIGN_IN=true
   SESSION_SECRET=<32+ random characters>
   GOOGLE_CLIENT_ID=<…apps.googleusercontent.com>
   GOOGLE_CLIENT_SECRET=<…>
   TOKEN_ENCRYPTION_KEY=<output of: openssl rand -base64 32>
   ```

6. Run `npm run dev` and open **http://localhost:3000**. Use `localhost`, not
   `127.0.0.1`, because the redirect address must match exactly.
7. Sign in with a one-click sample account (e.g. Sam Okafor, Staff), then go
   to **Calendar → Google Calendar sync → Connect**. Choose your test Gmail,
   click **Continue** past "Google hasn't verified this app", and tick **both**
   calendar boxes. Sam's deadlines appear as "NMU task: …" events. Afterwards,
   **Disconnect** with "remove the NMU events" ticked.

Sheets export checks that the Google account matches the signed-in user's
email, so it can't be tried with the made-up sample accounts. Test it against a
test Airtable base with your own email in Users.

Testing mode limits: only listed test users can connect, the "unverified"
warning appears, and **refresh tokens expire after 7 days** (the app then shows
"Needs reconnecting"). Sample data and connections reset when the dev server
restarts.

---

## Handing over to NMU

Calendar sync has so far only been tested with a **student-owned** Google
Cloud project. Before staff rely on it, every account and secret should be
NMU's. No code changes; only settings.

- [ ] Decide which NMU account **owns** the Google Cloud project: ideally a
      shared admin account plus a second named owner.
- [ ] Follow README [step 6](../README.md#step-6-set-up-sign-in-with-google-and-optional-google-features)
      in NMU's project, with user type **Internal**. Internal apps only accept
      NMU accounts, need no Google verification, and avoid the 7-day token
      expiry.
- [ ] Register the production address only. Google doesn't accept wildcards,
      so each Vercel preview address would need its own entry; test on
      production or one fixed preview domain instead.
- [ ] In Vercel (Production): NMU's `GOOGLE_CLIENT_ID` and
      `GOOGLE_CLIENT_SECRET` (never the student client), a **new**
      `TOKEN_ENCRYPTION_KEY` and `CRON_SECRET`, `APP_URL`, and
      `GOOGLE_ALLOWED_DOMAIN`. Then redeploy.
- [ ] Make sure the **Calendar Connections** table exists (`airtable:setup`
      creates it) and restrict who can open it.
- [ ] Do the [live checks](#checks-that-need-real-google-accounts) on the
      production address.
- [ ] Clean up: students **Disconnect** in the app (or at
      <https://myaccount.google.com/permissions>), delete the student test
      project, delete local `.env.local` files with old secrets, and remove
      student access to NMU's accounts.

If NMU ever used an **External** consent screen instead, the Calendar scopes
are "sensitive": Google's app verification (privacy policy, homepage, short
video) would be needed before anyone outside the test-user list could connect.
That can take weeks.

---

## Troubleshooting

| What you see | Why | Fix |
| --- | --- | --- |
| Google: **Error 400: redirect_uri_mismatch** | The address the app sent isn't registered on **that** OAuth client. "See error details" shows the `redirect_uri` sent. | Add that exact address to the client whose ID is in your settings. Watch for `http` vs `https`, a trailing `/`, and `localhost` vs `127.0.0.1`. Save, then wait about 5 minutes. |
| Google: **Access blocked: … has not completed the Google verification process** | External app, and the account isn't a test user (or the app was published without verification). | Add the account under **Audience → Test users** and keep the status at **Testing**. |
| Google: "Google hasn't verified this app", with a **Continue** button | Normal for an External app in Testing mode. | Click **Continue**. An Internal app never shows this. |
| App: "isn't set up on this server yet. Missing settings: …" | Those environment variables are empty here. Admins see the names; staff see "Ask an administrator". | Set them (`.env.local` locally, Vercel settings in production) and restart or redeploy. |
| App: "Use your NMU Google account" / "Use matching account" | `GOOGLE_ALLOWED_DOMAIN` is set, or the Google email doesn't match the signed-in user. | Choose the NMU account that matches your sign-in. |
| App: a permission was unticked | A box on Google's screen was left unticked. | Connect or authorize again and tick every box. |
| App: **Needs reconnecting** | Access removed, 7-day test token expired, password changed, or `TOKEN_ENCRYPTION_KEY` changed. | Click **Reconnect**. If it happens to everyone at once, check whether the key changed. |
| Calendar connected, but no events | Calendar API not enabled, or the person has no open tasks with due dates in active programs. | Enable the API, check **Last synced** and any error on the settings page, and press **Sync now**. |
| Settings page: Airtable table missing | Calendar Connections doesn't exist, or its name differs from `schema.ts`. | Run `npm run airtable:setup -- --apply`, or edit [`schema.ts`](../src/lib/airtable/schema.ts). |
| Sheets: authorization expired | Sheets access deliberately lasts at most an hour. | Authorize again. |
| Sheets: export too large | Over the 2 MB limit. | Narrow the filters. |
| Sheets: Google didn't confirm the export | Timeout or Google error after sending. | Check your Drive before trying again. |
| Cron URL returns 401 or 503 | Wrong or missing `Authorization` header (401), or `CRON_SECRET` / Google settings not set (503). | Set `CRON_SECRET` in Vercel; Vercel sends the header itself on production. |

---

## Checks that need real Google accounts

The automated tests (`tests/calendar-sync*.test.ts`, `tests/sheets-*.test.ts`)
run the real code against **fake** Google and Airtable APIs. They cover
duplicates, updates and removals, permissions, the overdue reminder, token
refresh and revocation, retries, encryption, cron authorization, export
filters, CSV injection and Google errors. They never contact Google, so do
these by hand once on the live site:

1. **Connect** Calendar and check Google's screen lists only the permissions in
   the table at the top of this page.
2. Check events appear in Google Calendar with a 2-day reminder.
3. Change a due date and mark a task Done; Google Calendar should follow.
4. Remove access at <https://myaccount.google.com/permissions> and press
   **Sync now**. You should see "Needs reconnecting".
5. Call the cron URL with the secret (counts come back) and without it (401).
6. Export a filtered My Tasks view to Google Sheets and check the columns,
   count and order. Sign in as Staff and check you can't export other people's
   tasks.
