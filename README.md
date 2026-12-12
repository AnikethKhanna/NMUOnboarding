# NMU Onboarding

A web app that helps **No More Under (NMU)** plan and track each new swim-safety
program launch. A program's to-do list is generated from a reusable template,
each task gets an owner and a due date, and everyone can see what is overdue,
blocked or coming up.

It replaces the large per-program Google Sheets NMU used before. It was built
in autumn 2026 by a University of Washington Informatics capstone team: Pearl
Tugnayat (project lead), Aniketh Khanna (front end and UX), Josh Lee (data and
back end) and Owen Perenchio (testing and documentation).

> **Status: academic MVP, ready for NMU to deploy on its own accounts.** All
> features below are built and covered by automated tests. Some parts have
> **not yet been verified live with NMU's own accounts**; see
> [Known limitations](#known-limitations-and-next-steps).

**Contents**

1. [What the app does](#1-what-the-app-does)
2. [How the system is built](#2-how-the-system-is-built)
3. [How we built it with AI](#3-how-we-built-it-with-ai)
4. [Deploying it from scratch (for NMU)](#4-deploying-it-from-scratch-for-nmu)
5. [Environment variable reference](#5-environment-variable-reference)
6. [Running it on your own computer](#6-running-it-on-your-own-computer)
7. [Known limitations and next steps](#known-limitations-and-next-steps)
8. [More documentation](#more-documentation)
9. [Security summary](#security-summary)

---

## 1. What the app does

| Area | What people can do |
| --- | --- |
| **Sign in** | Sign in with Google. Only people listed in the Airtable **Users** table, marked **Active**, can get in. Optional shared-password demo accounts let testers try the app. |
| **New project** | Choose a site, a program template and dates. The app generates every task with a due date (e.g. "4 months before start"), owners by role, and dependencies. Tasks that don't apply can be unticked first. |
| **My Tasks** | A dashboard of each person's work: summary tiles, collapsible Overdue / Due in 7 days / In progress / Upcoming / Completed sections, plus search, filters and sorting. Admins can switch to **Everyone's tasks**. |
| **Calendar** | Month and week views of task due dates and program dates, with the same filters and permissions as My Tasks. |
| **Projects** | Every program with its progress and State/City filters. A project page lists its tasks by phase, with **Blocked** and **Overdue** labels. |
| **Sites** | Admins add the partner locations where programs run, from **Projects → Sites** or the New Project form's "Add a new site" link. City and state are entered separately. New sites appear straight away in the New Project form and the State/City filters. |
| **Edit a program** | Admins can add, edit, remove and reorder tasks in one program without changing its template or any other program. Admins can also delete a whole project. |
| **Templates** | Reusable task lists. **Save as Template** turns a finished program into a new template. **Workflow settings** lets admins manage phases and deadline presets. |
| **Google Calendar sync** (optional) | Each person can send their own task deadlines to their Google Calendar, with reminders and a weekly overdue summary. |
| **Export** | Download the current My Tasks view as CSV, or create a Google Sheet from it (optional). |

**Who can do what** (enforced on the server, not just hidden in the screens):

| Access level (set per person in Airtable) | Can |
| --- | --- |
| **Admin** | See and change every project and task; create, edit and delete projects; manage sites; manage templates and workflow settings. |
| **Staff** | See and update **only the tasks assigned to them**, and only the projects where they have a task. Sync their own calendar and export their own tasks. |
| **Partner** | Nothing yet. External partner access is waiting on a decision from NMU. |

To change what a level can do, edit `ROLE_PERMISSIONS` in
[`src/lib/auth/permissions.ts`](src/lib/auth/permissions.ts).

---

## 2. How the system is built

```
                 ┌──────────────────────── Vercel (hosting) ─────────────────────────┐
 Browser ──────▶ │  Next.js app                                                        │
 (staff, admins) │   • Front end: React pages rendered on the server                   │
                 │   • Back end: server actions + a few API routes                     │ ──▶ Airtable REST API
                 │   • Sign-in check + permission check on every page and action      │      (all app data)
                 │   • Secrets only in server environment variables                   │
                 │                                                                     │ ──▶ Google APIs
                 │  Vercel Cron ── once a day ──▶ /api/cron/calendar-sync             │      (sign-in, Calendar,
                 └─────────────────────────────────────────────────────────────────────┘       Sheets)
```

There is **no other database, server or paid service**. The app has only four
runtime packages: `next`, `react`, `react-dom` and `server-only`.

### Front end

- **Next.js 16 (App Router) with React 19 and TypeScript.** Pages are in
  [`src/app/`](src/app/). The signed-in pages are under `src/app/(app)/`:
  `my-tasks`, `calendar`, `projects`, `templates`.
- **Tailwind CSS 4** for styling. Shared buttons, cards and badges are in
  [`src/components/ui.tsx`](src/components/ui.tsx). NMU's logo, colors and
  accessibility choices are described in
  [`docs/how-it-works.md`](docs/how-it-works.md#branding-and-accessibility).
- Pages are rendered on the server. Only small interactive pieces (forms,
  dropdowns that save instantly) run in the browser. Filters are kept in the
  page address, so a filtered view can be bookmarked.
- Designed for laptops and phones. It uses keyboard-accessible controls,
  visible focus outlines and text labels that don't rely on color alone.

### Back end

- **Next.js server actions and route handlers.** There is no separate API
  server. Every page and action first checks who is signed in
  ([`src/lib/auth/current-user.ts`](src/lib/auth/current-user.ts)), then
  checks permissions
  ([`src/lib/auth/permissions.ts`](src/lib/auth/permissions.ts)).
- **Business rules are plain, tested TypeScript** in
  [`src/lib/domain/`](src/lib/domain/): due-date calculation, task generation,
  "blocked"/"overdue", dashboard filters, calendar placement.
- **Sign-in** is Google OAuth, written directly against Google's endpoints
  with no auth library. After sign-in, the app sets a signed, httpOnly session
  cookie that holds only the user's ID. Role and Active status are re-read from
  Airtable at least once a minute, so deactivating someone takes effect quickly.

### Database: Airtable

Airtable is the **single source of truth**. Staff never open Airtable and don't
need Airtable seats: the app reads and writes it on their behalf with one
server-side token.

| Table | Holds |
| --- | --- |
| **Users** | Everyone who can sign in: email, name, Access Level, Job Title, Active |
| **Sites** | Program locations and partner organizations |
| **Program Templates** and **Template Steps** | Reusable task lists, with relative deadlines, owner roles and dependencies |
| **Projects** | One program launch at one site, with its dates and status |
| **Tasks** | Each project's own copy of its tasks: owner, due date, status, dependencies, notes |
| **Workflow Settings** (optional) | Admin-configured phases and deadline presets |
| **Calendar Connections** (optional) | Who connected Google Calendar, with an **encrypted** refresh token |

- **All table and field names are in one file:**
  [`src/lib/airtable/schema.ts`](src/lib/airtable/schema.ts). If someone renames
  a field in Airtable, update that file to match. No other code changes are
  needed.
- The Airtable client ([`src/lib/airtable/client.ts`](src/lib/airtable/client.ts))
  stays under Airtable's per-base rate limit, writes in batches of 10, and
  retries when Airtable is busy.
- Creating a program **copies** template steps into Tasks, so editing a
  template never changes past programs. Every table and field is listed in
  [`docs/airtable.md`](docs/airtable.md); how tasks and due dates are generated
  is in [`docs/how-it-works.md`](docs/how-it-works.md).

### Automations

| What | When | How |
| --- | --- | --- |
| **Google Calendar sync** | Right after a task is created, changed or deleted | Runs in the background after the change is saved (Next.js `after()`), so saving never waits on Google |
| **Daily calendar catch-up and overdue reminder** | Once a day at 13:00 UTC (early morning Pacific) | **Vercel Cron** ([`vercel.json`](vercel.json)) calls `/api/cron/calendar-sync`, protected by `CRON_SECRET` |
| **Deadline reminders** | Before each due date | Pop-up reminders on the person's Google Calendar events (default 2 days before). **No emails are sent.** |

Everything else happens when someone clicks something. There are no other
scheduled jobs, background workers or email services. See
[`docs/google.md`](docs/google.md#google-calendar-sync).

### Code map

```
src/app/                 pages, server actions and API routes (one folder per screen)
src/components/          shared UI pieces
src/lib/airtable/        Airtable client + schema.ts (all table/field names)
src/lib/auth/            sessions, permissions, demo accounts
src/lib/data/            data access: Airtable store, in-memory sample store, export
src/lib/domain/          business rules (pure functions, unit-tested)
src/lib/google/          Google API calls, token encryption
src/lib/calendar-sync/   Google Calendar sync service
scripts/                 Airtable setup and inspection, sample-template import
tests/                   automated tests (Vitest), with fake Airtable and Google APIs
docs/                    detailed documentation (see the end of this file)
```

### Quality checks

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm test
```

```bash
npm run build
```

The automated tests run against **fake** Airtable and Google APIs, so they need
no accounts. CI runs all four checks on every push and pull request. They cover permissions,
due-date rules, task generation, program editing, the dashboard, calendar sync
and export.

---

## 3. How we built it with AI

### Tools

- **Claude Code** (Anthropic's AI coding agent) wrote most of the code, tests
  and documentation. We ran it in cloud sessions on claude.ai/code connected to
  this GitHub repository. Commits it helped write are labeled
  **"Co-Authored-By: Claude"** in the history.
- **Playwright** (a scripted browser) let the agent click through the real app
  as Admin, Staff and Partner users, take screenshots, and confirm that each
  feature worked before reporting it as done.
- **Vitest**, **TypeScript** and **ESLint** were the automatic checks the agent
  had to pass before every commit.
- **Next.js's own bundled documentation.**
  [`AGENTS.md`](AGENTS.md) tells any AI agent to read the docs shipped with this
  exact Next.js version before writing code, because Next.js 16 differs from
  what AI models were trained on.
<!-- TEAM: add any other AI tools you used (e.g. for Owen's Sheets-export and workflow-settings commits, which carry no AI label), plus Figma or other design tools. Remove this comment afterwards. -->

### How we worked

1. **We wrote a project brief** (requirements, constraints, team roles,
   priorities) and gave it to the agent first. The agent summarized its
   understanding, reviewed the data model, proposed the smallest architecture
   and a phased plan, and listed open questions before writing code.
2. **One feature per prompt.** Each sponsor request became one prompt, for
   example "flexible program templates" or "redesign the dashboard", with
   acceptance tests written in plain language.
3. **For each feature, the agent:**
   - inspected the existing code;
   - built the smallest working version;
   - added automated tests;
   - ran typecheck, lint, tests and the build;
   - tested it in a real browser;
   - reported what worked, what didn't, and which decisions we still needed
     to make.
4. **People reviewed and merged.** Team members reviewed every change, checked
   it locally with the sample data, and merged it into `main` through pull
   requests. Sponsor decisions (for example, "staff see only their own tasks")
   were made by the team and NMU, not by the agent.

### Rules we gave the agent

These came from our project brief and the instructions we repeated in our
prompts:

- **Airtable is the single source of truth.** No second database. Inspect the
  real Airtable structure and adapt to it rather than inventing a schema.
- **NMU staff must not need Airtable licenses.** Only the server talks to
  Airtable.
- **Secrets stay secret.** API tokens and keys are read only on the server,
  from environment variables. They are never put in browser code, commits,
  logs or chat. `.env.example` lists the names with no values. The agent was
  told never to ask us to paste a token, and to tell us which variable to set
  and where instead.
- **Real server-side authorization.** Hiding a button is not security; every
  protected action is checked on the server.
- **Keep it simple enough for NMU to maintain.** Avoid unnecessary services and
  dependencies, and ask before adding a major one or changing the agreed scope.
- **Use Google Workspace where it fits** (sign-in, Calendar, Sheets) instead of
  new third-party systems.
- **Work in small, verifiable steps.** Explain the approach, name the files and
  tables affected, build the smallest working version, test it, then report.
- **Never fabricate results.** Don't say something works unless it was actually
  tested. Clearly label any sample or mock data as a temporary placeholder; the
  in-memory sample mode shows a yellow banner and refuses to run in production.
- **Never change Airtable destructively** without approval. The setup script
  only adds tables and fields, and refuses to run on a base that isn't named as
  a test base unless explicitly forced.
- **Separate confirmed requirements from assumptions**, and list open questions
  for the sponsor instead of guessing.

### What the AI did not do

The agent had no access to NMU's real Airtable base, Google Cloud project or
Vercel account, so **it never tested against them**. Everything that needs real
NMU credentials is marked as unverified in the docs, and the
[deployment steps below](#4-deploying-it-from-scratch-for-nmu) end with a manual
checklist for NMU to run.

---

## 4. Deploying it from scratch (for NMU)

These steps assume NMU starts with **no accounts** and wants everything owned by
NMU, not by students. Allow about **2–3 hours**, plus waiting time for Google
if you're not on Google Workspace (see step 6).

<!-- TEAM: add Scribe (or screenshot) links next to each step below once recorded, e.g. "📸 Scribe: Creating the Airtable token". Remove this comment afterwards. -->

### Before you start

You will create or use these accounts. Sign up for each with a **shared NMU
admin email** (not a personal one), and add a second NMU person as an owner
wherever possible, so access isn't lost if someone leaves.

| Account | Used for | Notes |
| --- | --- | --- |
| **GitHub** (github.com) | Holds the code | Free. A GitHub **organization** for NMU is best. |
| **Airtable** (airtable.com) | Holds all the data | **Check the plan limits** before going live: this app makes many API calls, and each program adds about 140 task records. Free plans have monthly API-call and per-base record caps that can be reached quickly. Airtable has offered nonprofit discounts; ask them. |
| **Google Cloud** (console.cloud.google.com) | "Sign in with Google", plus the optional Calendar and Sheets features | Free for this use. Easiest if NMU uses **Google Workspace** (e.g. `name@nomoreunder.org`). |
| **Vercel** (vercel.com) | Runs the website and the daily calendar job | Vercel's free **Hobby** plan is intended for personal, non-commercial use. Check Vercel's current terms; an organization like NMU will likely need **Pro** or a nonprofit arrangement. |
| **A password manager** | Storing the secrets you create below | Any NMU-approved one. |

You also need a computer (Mac, Windows or Linux) for steps 2–4, to set up the
Airtable tables and generate secret keys.

> **Never paste any token, key or secret into email, chat, a GitHub issue or a
> file in the repository.** Secrets go only in Vercel's settings, your password
> manager, and the local `.env.local` file (which git ignores).

### Step 1: Get NMU's own copy of the code

1. Create NMU's GitHub account or organization.
2. Ask the student team to **transfer** this repository to it. In GitHub, go to
   **Settings → General → Danger Zone → Transfer ownership**. A transfer keeps
   the full history. If transferring isn't possible, the team can add NMU as a
   collaborator and NMU can **fork** it.
3. Keep the repository **private**. The branch to deploy is **`main`**.

### Step 2: Install the tools on your computer

1. Install **Node.js 22 LTS** from <https://nodejs.org> (any version from
   20.9 up works). This also installs `npm`.
2. Install **Git** from <https://git-scm.com>.
3. Download the code and install its packages. Open a terminal (Terminal on
   Mac, PowerShell on Windows) and run each command in turn, replacing
   `YOUR-ORG` with NMU's GitHub name:

   ```bash
   git clone https://github.com/YOUR-ORG/NMUOnboarding.git
   ```

   ```bash
   cd NMUOnboarding
   ```

   ```bash
   npm install
   ```

4. Make your local settings file by copying the example. On Mac or Linux:

   ```bash
   cp .env.example .env.local
   ```

   On Windows PowerShell: `Copy-Item .env.example .env.local`

### Step 3: Set up Airtable

> **Airtable template:** the student team's finished base is the reference for
> this step: [open the NMU Onboarding Airtable template](https://airtable.com/invite/l?inviteId=invSBg03InR0HBgMt&inviteToken=029a58d99e117a0190cfa22175bdccc016d4cdb760d99b7ccd8083d2e17913e8).
> It shows every table and field the app expects. Compare your base against it
> if anything below is unclear.

1. **Create the base.** In Airtable, create a new base from scratch named, for
   example, **NMU Onboarding**.
2. **Create the Users table.** Rename the first table to **Users**. Rename its
   first (primary) field to **Email Address**. The setup script adds all the
   other tables and fields.
   - If NMU already has an Airtable base with a Users table whose primary field
     is **Email Address**, you can use that base instead. The script only
     *adds* tables and fields next to what is there. Try it on a copy first:
     **Duplicate base**, with "test" in the copy's name.
3. **Find the base ID.** Open the base. Its address looks like
   `https://airtable.com/appXXXXXXXXXXXXXX/...`. The part starting with `app`
   is the **base ID**.
4. **Create a personal access token** at <https://airtable.com/create/tokens>:
   - **Scopes:** `data.records:read`, `data.records:write`,
     `schema.bases:read`, `schema.bases:write`.
   - **Access:** only this base.
   - Copy the token **once**, straight into your password manager. Airtable
     won't show it again.
5. **Put both values in `.env.local`.** Open `.env.local` in a text editor and
   fill in `AIRTABLE_TOKEN=` and `AIRTABLE_BASE_ID=`. Save it.
6. **Preview the tables the app needs.** This changes nothing:

   ```bash
   npm run airtable:setup
   ```

7. **Create them.** Add `--seed` to also load the sample *Collegiate Swim Safely
   Series* template (from `data/airtable-import/template-steps.csv`) and one
   sample site. The script refuses to change a base whose name doesn't contain
   "test" unless you add `--force`. Only use `--force` on NMU's real base once
   you're sure:

   ```bash
   npm run airtable:setup -- --apply --seed --force
   ```

8. **Check that the app finds everything.** This command is read-only. It
   should finish with "✅ The app's mapping matches this base":

   ```bash
   npm run airtable:inspect
   ```

9. **Add the people.** In the **Users** table, add one row per person and fill
   in **Email Address** (exactly their Google sign-in email), **Name**,
   **Access Level** (`Admin` or `Staff`), **Job Title** (e.g. "Program
   Manager") and tick **Active**. Add yourself as **Admin** first.
10. **Lock down sensitive tables.** In Airtable's sharing settings, limit who
    can open **Calendar Connections**. Its tokens are encrypted, but it still
    shows who connected which Google account.
11. *(Optional, recommended)* Once setup is done, edit the token and remove
    `schema.bases:write`. The running app only needs the other three scopes.

Templates for other program types can be added in Airtable (**Program
Templates** + **Template Steps**), or by building a program in the app and
using **Save as Template**.

### Step 4: Create the secret keys

Generate each value below and save it in your password manager. On Mac or
Linux, run this once per secret. On Windows, Git Bash (installed with Git)
also has `openssl`:

```bash
openssl rand -base64 32
```

If you don't have `openssl`, this works anywhere Node.js is installed:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

| Secret | Generate | Notes |
| --- | --- | --- |
| `SESSION_SECRET` | one value | Signs sign-in cookies. Changing it signs everyone out. |
| `TOKEN_ENCRYPTION_KEY` | one value (must be exactly this 32-byte format) | Encrypts stored Google Calendar tokens. **Keep it forever**: changing it means everyone must reconnect their calendar. |
| `CRON_SECRET` | one value | Protects the daily calendar job. |
| `DEMO_PASSWORD` | optional, one value | Only if you want shared-password demo accounts (see the [reference table](#5-environment-variable-reference)). |

### Step 5: First deployment on Vercel

1. Sign up at <https://vercel.com> **using NMU's GitHub account**, and allow
   Vercel to access the repository.
2. Choose **Add New… → Project**, then **Import** the repository. Vercel
   detects Next.js automatically; leave the build settings as they are.
3. Before clicking Deploy, open **Environment Variables** and add:
   `AIRTABLE_TOKEN`, `AIRTABLE_BASE_ID`, `SESSION_SECRET`,
   `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`. Add `DEMO_PASSWORD` too if you want
   demo accounts.
4. Click **Deploy**. When it finishes, Vercel shows the site's address, e.g.
   `https://nmu-onboarding.vercel.app`. **Write it down**: you need it in step
   6.
5. Add one more variable, `APP_URL`, set to that address (`https://…`, with no
   trailing slash).

You can't sign in yet unless you set `DEMO_PASSWORD`. That's expected: Google
sign-in comes next.

*(Optional)* To use NMU's own web address (e.g. `onboarding.nomoreunder.org`),
add it in Vercel under **Project → Settings → Domains** and follow Vercel's DNS
instructions. If you do, use **that** address for `APP_URL` and in step 6.

### Step 6: Set up "Sign in with Google" (and optional Google features)

In <https://console.cloud.google.com>, signed in with the NMU admin account:

1. **Create a project**, e.g. "NMU Onboarding". Under **IAM & Admin → IAM**, add
   a second NMU person as **Owner**.
2. **Set up the consent screen** (Google Auth Platform / OAuth consent screen):
   - App name "NMU Onboarding", support email, NMU logo.
   - **Audience / User type: Internal** if NMU uses Google Workspace. Only NMU
     accounts can then sign in, and Google needs no review.
   - If NMU isn't on Workspace, choose **External**. Plain sign-in works
     straight away, but the **Calendar** feature then needs Google's app
     verification before most staff can use it. That can take weeks; see
     [`docs/google.md`](docs/google.md#handing-over-to-nmu).
3. **Create the OAuth client.** Go to **APIs & Services → Credentials → Create
   credentials → OAuth client ID → Web application**. Under **Authorized
   redirect URIs**, add these exactly, using your address from step 5:

   ```
   https://YOUR-ADDRESS/auth/google/callback
   https://YOUR-ADDRESS/auth/google/calendar/callback
   https://YOUR-ADDRESS/auth/google/sheets/callback
   ```

   Save, then copy the **Client ID** and **Client secret** into your password
   manager. Changes can take about 5 minutes to apply.
4. *(Optional) Google Calendar sync:* under **APIs & Services → Library**,
   enable **Google Calendar API**. On the consent screen's scopes / data
   access, add `https://www.googleapis.com/auth/calendar.events.owned` and
   `https://www.googleapis.com/auth/calendar.calendarlist.readonly`.
5. *(Optional) Google Sheets export:* enable **Google Sheets API** and add the
   scope `https://www.googleapis.com/auth/drive.file`.
6. Back in Vercel (**Project → Settings → Environment Variables**), add
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and, if NMU uses Workspace,
   `GOOGLE_ALLOWED_DOMAIN` (e.g. `nomoreunder.org`).
7. **Redeploy** so the new settings apply: open **Deployments**, then the
   **⋯** menu on the latest one, then **Redeploy**. Settings only take effect
   on a new deployment.

### Step 7: Check that everything works

Do this on the live site, as yourself (Admin), then as one Staff member:

- [ ] **Sign in with Google** works. Someone not in Users, or not Active, is
      refused.
- [ ] **New Project**: create a small test program from the sample template.
      The tasks appear with due dates, and the rows appear in Airtable's
      **Projects** and **Tasks** tables.
- [ ] Change a task's **status**, refresh the page, and check it stayed
      changed.
- [ ] Sign in as a **Staff** user: they see **only their own tasks**, and no
      New Project, Templates or Delete buttons.
- [ ] *(If using Calendar)* **Calendar → Google Calendar sync → Connect**. The
      task deadlines appear in Google Calendar.
- [ ] *(If using Calendar)* Run the daily job by hand from a terminal. It should
      reply with counts such as `{"connections":1,"synced":1,...}`. Without
      the header it should refuse with 401:

  ```bash
  curl -H "Authorization: Bearer YOUR-CRON-SECRET" https://YOUR-ADDRESS/api/cron/calendar-sync
  ```

- [ ] *(If using Sheets)* **My Tasks → Export → Google Sheets** creates a sheet
      in your Drive.
- [ ] Delete the test program (**Delete project**) when done.

If something fails, check the troubleshooting table in
[`docs/google.md`](docs/google.md#troubleshooting). The most common
cause is a redirect URI that doesn't match exactly (`https`, no trailing `/`,
the same domain as `APP_URL`).

### Step 8: Finish the handoff

- [ ] Remove the student team's access to GitHub, Airtable, Google Cloud and
      Vercel.
- [ ] If any secret was ever shared outside NMU's password manager, create a
      new one and update it in Vercel, then redeploy.
- [ ] Students: delete local `.env.local` files and any test Google Cloud
      projects.

### Day-to-day running

- **Add or remove a person:** edit their row in the Airtable **Users** table.
  Unticking **Active** blocks them within about a minute.
- **Update the app:** changes merged into `main` on GitHub deploy
  automatically. Vercel keeps earlier deployments, so you can roll back from
  the **Deployments** page.
- **Change a secret:** update it in Vercel, then redeploy. See the notes in the
  secrets table about what each change affects.

---

## 5. Environment variable reference

Set these in **Vercel → Project → Settings → Environment Variables** (and in
`.env.local` for local use). **All are server-side only.** Never add a
`NEXT_PUBLIC_` prefix, because that would expose the value in the browser.
[`.env.example`](.env.example) has the same list with comments.

| Name | Needed? | What it is / where it comes from |
| --- | --- | --- |
| `AIRTABLE_TOKEN` | **Required** | Airtable personal access token (step 3) |
| `AIRTABLE_BASE_ID` | **Required** | The `app…` ID of the base (step 3) |
| `SESSION_SECRET` | **Required** | Random, 32+ characters (step 4) |
| `GOOGLE_CLIENT_ID` | **Required** for Google sign-in | Google OAuth client (step 6) |
| `GOOGLE_CLIENT_SECRET` | **Required** for Google sign-in | Google OAuth client (step 6) |
| `APP_URL` | **Required** in production | The site's public address, e.g. `https://onboarding.nomoreunder.org`. Used to build Google redirect addresses and calendar links. |
| `GOOGLE_ALLOWED_DOMAIN` | Recommended | Only allow Google accounts from this Workspace domain, e.g. `nomoreunder.org` |
| `TOKEN_ENCRYPTION_KEY` | For Calendar sync | 32-byte base64 key (step 4). Keep it stable. |
| `CRON_SECRET` | For Calendar sync | Random, 16+ characters (step 4). Vercel sends it to the daily job automatically. |
| `DEMO_PASSWORD` | Optional | Turns on shared-password **demo accounts**: Users rows whose email ends in `@example.com`. Must be 16+ characters. Demo accounts can't use Google features. Delete the variable to turn them off. |
| `DATA_BACKEND` | Leave unset | Defaults to `airtable`. `memory` is a local-only sample-data mode and is refused in production. |
| `ALLOW_DEV_SIGN_IN` | **Never set on Vercel** | Password-free sign-in for a developer's own computer. Works only with `npm run dev`; the app ignores it on every deployment and production build. |
| `APP_ENV` | Only if not on Vercel | Set to `production` when hosting somewhere other than Vercel. Vercel sets `VERCEL_ENV` itself. |

---

## 6. Running it on your own computer

**Without any accounts (sample data).** Put these three lines in `.env.local`:

```
DATA_BACKEND=memory
ALLOW_DEV_SIGN_IN=true
SESSION_SECRET=any-random-text-at-least-32-characters-long
```

Then start the app:

```bash
npm run dev
```

Open <http://localhost:3000> and choose one of the one-click sample accounts
(e.g. **Jordan Ellis**, Admin, or **Sam Okafor**, Staff). A yellow banner
reminds you that this is sample data, which resets whenever the server
restarts.

**With a real (test) Airtable base:** fill in `AIRTABLE_TOKEN`,
`AIRTABLE_BASE_ID` and `SESSION_SECRET` in `.env.local` instead, and run
`npm run airtable:inspect` before `npm run dev`. For local Google sign-in, add
`http://localhost:3000/auth/google/callback` (and the `/calendar/` and
`/sheets/` versions) to the OAuth client's redirect URIs.

**Other scripts**

| Command | What it does |
| --- | --- |
| `npm run airtable:setup` | Preview, or with `-- --apply`, add the app's tables and fields to a base (additive only) |
| `npm run airtable:inspect` | Read-only check that the base matches `schema.ts`; also writes a listing of the base to `docs/airtable-schema.generated.md` (git-ignored) |
| `npm run sample:import` | Rebuild the sample template after editing `data/sample-template-program-tasks.csv` |

---

## Known limitations and next steps

- **Not yet verified with NMU's own accounts.** Everything was tested with
  automated tests (fake Airtable and Google), the local sample-data mode, and
  student test accounts. Step 7 above is the live check.
- **Hosting and Airtable plan limits** must be checked against NMU's expected
  usage (see [Before you start](#before-you-start)).
- **Template steps, task notes and task document links** are edited in
  Airtable; the app has no editor for them yet. Programs' tasks themselves are
  fully editable in the app.
- **Changing a program's dates** doesn't recalculate its task deadlines; tasks
  are re-dated one at a time. A review-and-confirm flow is designed but not
  built (see [`docs/how-it-works.md`](docs/how-it-works.md#not-built-yet)).
- **Partner access** is turned off until NMU decides what partners may see.
- **No email notifications**, by design: reminders go to Google Calendar
  instead, as the sponsor asked.
- The `firebase-auth` branch is an **unmerged experiment** (Firebase
  sign-in/storage). It is not part of `main` and is not needed for deployment.

## More documentation

This README is the starting point. Everything else is in four documents:

| Document | Covers |
| --- | --- |
| [`docs/airtable.md`](docs/airtable.md) | Every Airtable table and field, how the app's tables sit next to NMU's, and the rules the data follows |
| [`docs/how-it-works.md`](docs/how-it-works.md) | Task generation, programs vs. templates, workflow settings, what's not built yet, branding and accessibility |
| [`docs/google.md`](docs/google.md) | Google sign-in, Calendar sync and Sheets export: behavior, local testing, handover to NMU, troubleshooting |
| [`docs/security-owasp-top-10.md`](docs/security-owasp-top-10.md) | OWASP Top 10 security review, fixes and deployment security checklist |

## Security summary

- Secrets live only in Vercel's settings and in git-ignored `.env.local`.
  [`src/lib/config.ts`](src/lib/config.ts) is server-only, so the build fails
  if browser code tries to read it.
- Every page and action checks permissions on the server. A project someone
  isn't allowed to see returns "not found".
- Google refresh tokens are encrypted (AES-256-GCM) before being stored.
  Google access uses the narrowest scopes that work.
- The daily job's endpoint refuses requests without `CRON_SECRET`.
- Every response carries security headers (HSTS, clickjacking protection and
  others), and pages use a strict per-request Content Security Policy.
- Google sign-in uses PKCE and a nonce. Sign-in attempts are rate-limited, and
  security events are written to a structured log.
- Every push and pull request runs CI (`.github/workflows/ci.yml`): dependency
  audit, lint, typecheck, tests and build. Dependabot proposes updates weekly.

**Full review:** [`docs/security-owasp-top-10.md`](docs/security-owasp-top-10.md)
covers each OWASP Top 10 (2025) category: what was checked, what was found and
fixed, the remaining risks, and a security checklist for NMU's deployment.
