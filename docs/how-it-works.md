# How it works

The rules behind the main features, for whoever maintains the app. The README
covers what each screen does; [airtable.md](airtable.md) covers where the data
lives.

## Creating a project: task generation

Code: [`src/lib/domain/generate-tasks.ts`](../src/lib/domain/generate-tasks.ts)
and [`src/lib/domain/dates.ts`](../src/lib/domain/dates.ts).

1. An admin picks a **site**, a **template**, a **start date** and an optional
   **end date**.
2. For each role the template uses (e.g. "Program Manager"), they pick a person
   or leave it unassigned. A person whose **Job Title** matches the role name
   is pre-selected.
3. They untick any steps that don't apply to this program.
4. Each remaining step gets a due date:

   `due = anchor date ± offset amount × offset unit`

   | Rule | Start 2027‑04‑15, end 2027‑05‑20 |
   | --- | --- |
   | 4 Months Before Program Start | 2026‑12‑15 |
   | 3 Weeks Before Program Start | 2027‑03‑25 |
   | 2 Weeks After Program End | 2027‑06‑03 |

   - Months are calendar months, clamped to the end of shorter months
     (Mar 31 − 1 month = Feb 28).
   - "Program End" uses the start date if no end date was entered.
5. Dependencies between steps become dependencies between the new tasks. If a
   prerequisite step was unticked, the link is dropped and a warning is shown.
   A circular dependency in a template blocks creation.
6. The form shows a live preview built with the **same function** the server
   uses, so the preview matches what's saved. The server recalculates
   everything itself and doesn't trust the browser.

### Saving to Airtable

The project is created with status **Setting Up**. Its tasks are then created
10 per request (Airtable's limit), and dependency links are added in a second
pass. Only then is the status switched to **Planning**. If anything fails
midway, the project stays in "Setting Up" and its page shows a warning, so a
half-created project can't go unnoticed.

## Programs and templates

- **A program owns its tasks.** They're copies of the template steps, so
  admins can add, edit, remove and reorder them on the project page without
  affecting the template or any other program.
- **Save as Template** (on a project page) turns a program into a **new**
  template. Each task's deadline becomes a relative rule again: the original
  rule is kept if the task's date wasn't changed, otherwise it's worked out
  from the program dates. Program dates, statuses and completion dates are
  never copied. Notes, assignments and "Not Needed" tasks are copied only if
  ticked.
- **Template steps are edited in Airtable.** The app lists templates but has
  no step editor yet.

## What people see: My Tasks, Calendar, Projects

- **My Tasks** and **Calendar** load tasks through the same function
  ([`src/lib/data/task-scope.ts`](../src/lib/data/task-scope.ts)), so they
  always apply the same permission rules. They show only **active** programs
  (not Completed or Cancelled).
- **Blocked** means an open task has a prerequisite that isn't Done or Not
  Needed. **Overdue** means an open task's due date is before today. Both are
  worked out on every page load.
- **"Today" is Pacific time**, where NMU operates. Dates have no time of day.
- Filters and sorting live in the page address, so a filtered view can be
  bookmarked or shared. The dashboard logic is in
  [`src/lib/domain/task-dashboard.ts`](../src/lib/domain/task-dashboard.ts) and
  calendar placement in
  [`src/lib/domain/calendar.ts`](../src/lib/domain/calendar.ts).

## Workflow settings

Admins open **Templates → Workflow settings** (`/templates/workflow`) to
manage two things. Settings are saved in the optional Airtable
[Workflow Settings](airtable.md#workflow-settings-optional) table; without it,
the built-in defaults are used.

**Phases** (the groups tasks are listed under):

- The three built-in phases (Pre-launch, During program, Post-program) can't be
  removed. Admins can add phases, change their order, and archive or restore
  custom ones.
- Saved phase names can't be renamed or deleted; archive the old one and add a
  new one instead.
- Archived phases are no longer offered for new tasks, but a task that already
  uses one keeps it. Existing tasks and templates are never rewritten.
- Project pages group tasks in the configured order. Unknown older phases are
  listed after the configured ones.

**Deadline presets** (shortcuts for setting a task's due date):

- Each preset has a name and a rule (amount, Days/Weeks/Months, Before/After,
  Program Start/End).
- In Add/Edit Task, pick a preset and click **Apply date** to fill in the date
  from that program's dates. It can still be adjusted before saving. A preset
  is disabled if the program is missing the date it needs.
- Changing or removing a preset never changes dates already saved.

Limits enforced on the server: unique names, at most 40 phases and 20 presets,
offsets from 0 to 365. If two admins edit at once, the second save is rejected
and asked to reload.

What stays fixed in code: task and project statuses, access levels, date units
and anchors, and the dashboard's urgency sections, because scheduling and
permissions depend on them.

## Not built yet

- **Changing a program's dates.** Today a task's due date is set at creation
  and edited one task at a time. The planned flow: changing a project's dates
  opens a review screen listing each task's current and proposed new date (from
  its original rule), with done and hand-edited tasks unticked, and nothing
  changes until confirmed.
- **Editing template steps, task notes and document links in the app.** These
  are edited in Airtable for now.

## Branding and accessibility

- **Logo:** NMU's original logo from
  [nomoreunder.org](https://www.nomoreunder.org/), stored unchanged at
  `public/brand/nmu-logo.png`. NMU owns it.
- **Colors** (taken from NMU's website in November 2026, not from an official
  brand guide): cyan `#3EBFEF`, pale cyan `#BCE9FA`, dark blue `#373B60`,
  navy `#080D38`, ink `#14171F`. They're defined in
  [`src/app/globals.css`](../src/app/globals.css). Buttons use the darker blue
  and navy, because white text on cyan is hard to read; cyan is only an accent.
- **Accessibility:** skip-to-content link, visible focus outlines, labeled form
  controls, current-page indicators that don't rely on color alone, announced
  status and error messages, and respect for the reduced-motion setting.
- The system font is used, so no fonts are downloaded. There are no analytics
  or tracking scripts.
