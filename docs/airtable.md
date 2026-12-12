# Airtable reference

Airtable is the app's only database. Staff never open it: the server reads and
writes it with one token, so app users don't need Airtable seats.

Every table and field name the app uses is in one file,
[`src/lib/airtable/schema.ts`](../src/lib/airtable/schema.ts). If a table or
field is renamed in Airtable, change that file to match; nothing else in the
code needs to change.

**Setting up a base** is covered in the README,
[step 3](../README.md#step-3-set-up-airtable). In short:
`npm run airtable:setup -- --apply` creates every table and field below, and
`npm run airtable:inspect` checks that the base matches `schema.ts`.
The student team's finished base is available as a reference:
[NMU Onboarding Airtable template](https://airtable.com/invite/l?inviteId=invSBg03InR0HBgMt&inviteToken=029a58d99e117a0190cfa22175bdccc016d4cdb760d99b7ccd8083d2e17913e8).

## How the app fits next to NMU's existing base

NMU's own base models its work differently (Region → Site → Session → Work).
Its Work table's Status, Due Date and Assignee are formulas or lookups, which
the app can't write to. So the app's tables are **added next to** NMU's
tables, which stay untouched. The only table the two share is **Users**, whose
primary field must be **Email Address**.

The setup script is additive only: it never deletes or renames existing tables
or fields, and never changes existing records. It refuses to run on a base
whose name doesn't contain "test" unless you pass `--force`.

## Tables

Link fields marked *(back-link)* are created automatically by Airtable on the
other side of a link. The setup script gives them the names the app expects.

### Users

Everyone who can sign in. Shared with NMU's existing base.

| Field | Type | Notes |
| --- | --- | --- |
| Email Address (primary) | Single line text | Must match the person's Google sign-in email exactly |
| Name | Single line text | |
| Access Level | Single select: `Admin`, `Staff`, `Partner` | What they're allowed to do (see the README's [access table](../README.md#1-what-the-app-does)). Independent of job title |
| Job Title | Single line text | e.g. "Program Manager". Pre-fills role assignments when creating a project. Not a permission |
| Active | Checkbox | Unticked = can't sign in. Takes effect within about a minute |
| Assigned Tasks | Link → Tasks *(back-link of Tasks → Assignees)* | |
| Projects | Link → Projects *(back-link of Projects → Team)* | |

Rows whose email ends in `@example.com` are **demo accounts**, usable only
when `DEMO_PASSWORD` is set (see the README's environment variable table).

### Sites

Where programs run. Admins can add sites in the app (**Projects → Sites**).

| Field | Type | Notes |
| --- | --- | --- |
| Name (primary) | Single line text | |
| Location | Single line text | Write it as "City, ST" (e.g. "Seattle, WA") so the State and City filters can read it. The app writes it this way |
| Partner Organization | Single line text | |
| Site Type | Single select: `University`, `YMCA`, `Other` | |
| Contacts | Long text | Airtable only |
| Notes | Long text | Airtable only |

### Program Templates

A reusable task list for one kind of program. Each program profile (e.g.
Collegiate vs. YMCA-operated) is its own template; that's how "not every task
applies to every program" is modeled.

| Field | Type | Notes |
| --- | --- | --- |
| Name (primary) | Single line text | e.g. "Collegiate Swim Safely Series" |
| Program Type | Single select: `Collegiate`, `YMCA`, `Other` | |
| Description | Long text | |
| Active | Checkbox | Only active templates are offered for new projects |
| Steps | Link → Template Steps *(back-link)* | |

### Template Steps

One task in a template, with a deadline rule instead of a date. Steps are
edited in Airtable; the app has no step editor yet.

| Field | Type | Example / notes |
| --- | --- | --- |
| Title (primary) | Single line text | "Ship program supplies" |
| Description | Long text | |
| Template | Link → Program Templates | |
| Order | Number | 7 |
| Phase | Single select | Pre-launch / During program / Post-program, plus any phases added in Workflow settings |
| Offset Amount | Number | 3 |
| Offset Unit | Single select: `Days`, `Weeks`, `Months` | Weeks |
| Timing | Single select: `Before`, `After` | Before |
| Anchor | Single select: `Program Start`, `Program End` | Program Start |
| Default Owner Role | Multiple select | "Program Manager", "Executive Director". Must be Multiple select, because Save as Template writes a list |
| Depends On | Link → Template Steps | Prerequisite steps |
| Default Assignees | Link → Users | Optional. Only written by Save as Template with "include assignments" ticked |

### Projects

One program launch at one site.

| Field | Type | Notes |
| --- | --- | --- |
| Name (primary) | Single line text | |
| Site | Link → Sites | |
| Template | Link → Program Templates | |
| Program Start Date | Date | |
| Program End Date | Date | Optional |
| Status | Single select: `Setting Up`, `Planning`, `Active`, `Completed`, `Cancelled` | `Setting Up` means task creation didn't finish (see [how-it-works.md](how-it-works.md#saving-to-airtable)) |
| Team | Link → Users | Everyone given a role when the project was created |
| Tasks | Link → Tasks *(back-link)* | |
| Notes | Long text | Airtable only |
| Created By | Link → Users | |

### Tasks

A project's own copy of each template step.

| Field | Type | Notes |
| --- | --- | --- |
| Title (primary) | Single line text | Copied from the step |
| Description | Long text | Copied from the step |
| Project | Link → Projects | |
| Template Step | Link → Template Steps | Which step it came from |
| Assignees | Link → Users | Several people = shared ownership |
| Owner Role | Single line text | Copied from the step |
| Phase | Single select | Copied from the step |
| Order | Number | Position within the program; changed by the app's reorder buttons |
| Due Date | Date | Calculated at creation, editable afterwards |
| Status | Single select: `Not Started`, `In Progress`, `Done`, `Not Needed` | |
| Depends On | Link → Tasks | Prerequisites |
| Notes | Long text | Edited in Airtable; included in exports |
| Document Links | Long text | One Google Drive URL per line. Edited in Airtable; included in exports |
| Completed At | Date | Set by the app when the status becomes Done |

"Blocked" and "Overdue" are **worked out by the app** every time a page loads,
never stored, so they can't go stale.

### Workflow Settings (optional)

Stores the phases and deadline presets admins manage in **Templates → Workflow
settings**. Without this table the app uses the built-in defaults and the
settings page explains that saving is unavailable.

| Field | Type | Notes |
| --- | --- | --- |
| Name (primary) | Single line text | |
| Value | Long text (plain, not rich text) | Versioned JSON written by the app |

Leave it empty. The first save creates one row named `workflow`; later saves
update that row. Keep only that one row.

### Calendar Connections (optional)

One row per person who connected Google Calendar. Only needed for
[Calendar sync](google.md#google-calendar-sync). **Limit who can open this
table**: the tokens are encrypted, but it still shows who connected which
Google account.

| Field | Type | Notes |
| --- | --- | --- |
| User ID (primary) | Single line text | The person's Users record ID (`rec…`) |
| User | Link → Users | For people reading the table |
| Google Account | Single line text | |
| Refresh Token (encrypted) | Long text | Encrypted by the app with `TOKEN_ENCRYPTION_KEY`; useless without it |
| Calendar ID | Single line text | `primary` = the person's main calendar |
| Calendar Name | Single line text | |
| Calendar Time Zone | Single line text | e.g. `America/Los_Angeles` |
| Sync Enabled | Checkbox | |
| Reminder Days | Single line text | e.g. `2` or `1,7` |
| Reminder Time | Single line text | `HH:MM` |
| Overdue Reminders | Single select: `off`, `daily`, `weekly` | |
| Status | Single select: `connected`, `needs_reconnect`, `error` | |
| Last Synced At | Single line text | ISO timestamp |
| Last Error | Long text | Plain-language message; never contains a token |

## Rules the data follows

- **Programs copy their templates.** Creating a project copies each step's
  title, description, role and calculated date into new Task records. Editing,
  deactivating or saving a template never changes existing projects, so past
  projects stay an accurate record.
- **Editing a program touches only its own tasks.** Adding, editing,
  reordering and removing tasks writes only that project's Task records.
  Removing a task first unlinks it from tasks that depended on it. To keep a
  task for history instead, set its status to **Not Needed**.
- **Save as Template creates new records.** It makes a new Program Templates
  row plus new Template Steps, and never edits the source project or its
  original template.
- **Links are read by ID.** Linked-record formulas return display names, not
  IDs, so the app reads link fields such as `Users → Assigned Tasks` and
  fetches those records by ID.
- **New select options.** The app sends `typecast: true`, so Airtable adds a
  new phase name to Tasks → Phase (and Template Steps → Phase) the first time
  it's used. If the token isn't allowed to do that, add the option by hand in
  Airtable.
- **Rate limit.** Airtable allows 5 requests per second per base. The client
  ([`src/lib/airtable/client.ts`](../src/lib/airtable/client.ts)) spaces out
  requests, writes 10 records per request and retries when Airtable is busy.

## Importing a task spreadsheet

`npm run sample:import` reads `data/sample-template-program-tasks.csv`
(columns: Timeline, Task, Owner, Role). It understands timeline labels such as
"4 months prior", "Program day 3" and "2 weeks post" (see
[`src/lib/domain/timeline.ts`](../src/lib/domain/timeline.ts)), and stops with
an error if any label isn't understood, so no row is silently dropped. It
writes:

- `src/lib/data/sample-template-tasks.ts`, used by the local sample-data mode;
- `data/airtable-import/template-steps.csv`, which
  `npm run airtable:setup -- --apply --seed` loads into Template Steps.

"Program day N" means N−1 calendar days after the start date. If NMU's program
days skip weekends, this needs adjusting.

## Checking a base: `npm run airtable:inspect`

A read-only check of the base against `schema.ts`. It prints every missing
table or field, and whether the field types are ones the app can use. It also
writes a full listing of the base's tables and fields (names and types only, no
records) to `docs/airtable-schema.generated.md`. That file is git-ignored,
because it changes on every run and describes NMU's private base.
