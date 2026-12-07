# DX Hub — Integrated Work Management (UI)

Front-end for DX Hub: one place for tickets, projects, team work, contracts and reports.
The visual system (tokens, shell, Project Management page) comes from the BikinPakeAI design
**"DesainPakeAI — Project Management Enterprise"** (`.bikinpakeai/design/DESIGN.md`).
The module concept is described in [`docs/CONCEPT.md`](docs/CONCEPT.md).

> **Status: clickable prototype.** Every screen uses mock data from `src/data/`, held in a
> browser-side store (`src/store/`). Create, edit and status changes work across pages and are
> kept in `localStorage`; **Account menu → Reset demo data** restores the seed. The backend is
> being built from the PostgreSQL schema up (see [Database](#database)); the pages do not call
> an API yet.

## Run it

Requires Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build to dist/
npm run preview    # serve the build at http://localhost:4173
```

**Live demo:** https://ivanrayhannn.github.io/projectmanagement/ — built and deployed by
`.github/workflows/deploy-pages.yml` on every push to the working branch (GitHub Pages, source
"GitHub Actions").

## Pages

| Route | Page | Source |
| --- | --- | --- |
| `#/` | DX Hub overview (module flow + overall timeline) | `src/pages/dx-hub/` |
| `#/timeline` | Overall Timeline | `src/pages/timeline/` |
| `#/tickets` | Freshdesk Tickets (CSV import preview) | `src/pages/tickets/` |
| `#/presales` | Presales pipeline | `src/pages/presales/` |
| `#/change-requests` | Change Requests | `src/pages/change-requests/` |
| `#/projects` | Project Management (portfolio briefing) | `src/pages/portfolio-dashboard/` |
| `#/functions` | Function List (module → function → sub-function, man-day weighted progress) | `src/pages/functions/` |
| `#/board` | Ticket & Task Board | `src/pages/task-board/` |
| `#/assignments` | Assignment & My Tasks | `src/pages/assignments/` |
| `#/work-history` | Work History & Man-hours | `src/pages/work-history/` |
| `#/maintenance` | Maintenance Agreements | `src/pages/maintenance/` |
| `#/reports` | Monthly Report (Export Excel as CSV) | `src/pages/monthly-report/` |
| `#/meetings` | Meetings & Notes (minutes of meeting) | `src/pages/meetings/` |
| `#/stakeholders` | Stakeholders & Departments (master data) | `src/pages/stakeholders/` |

Unknown routes fall back to the DX Hub overview. Each page loads as its own chunk the first time it is opened.

## What you can click (prototype)

| Where | Action | Effect in the mock data |
| --- | --- | --- |
| Topbar | Search (⌘K / Ctrl+K), notifications, scope switcher, account menu | Opens the record; marks notifications read; jumps to a project category or MAs; resets demo data |
| Freshdesk Tickets | Import CSV (own file, drag & drop, or **Try sample file**) | Adds new tickets, skips duplicate IDs, records the import batch |
| Ticket panel (`?ticket=`) | Route to project / MA / presales, change status, **Create task**, **Mark order confirmed** | Links ticket ↔ task; an order turns the project into DX After Order |
| Presales | Move stage, **Start Before Order**, **Confirm order**, New opportunity | Creates a DX Before Order project, then converts it to After Order |
| Change Requests | New CR, Submit, Approve / Reject (with note), Mark delivered, Add WBS task | Approval trail grows with each step |
| Change Requests · Excel | **Download template**, **Upload Excel**, per CR: Download Excel, Upload revision, Open flows | Template has CR Info, Flow Before, Flow After (drawn flow) and Step Description; the upload shows the flows and steps before saving, then creates or updates the CR |
| Project Management | New project, **Update** (status, plan/actual, note, recovery plan), Add task, Export brief, Open tasks | Board opens filtered on that project |
| Ticket & Task Board | New task, drag cards between columns (Pending asks for the blocker), filters | Done resolves the source ticket |
| Task panel (`?task=`) | Edit every field, quick status, **Log work** | Hours appear in Work History |
| Assignment & My Tasks | Pick a person, Assign task, open a task to reassign | Workload bars recalculate |
| Work History | Log work, Review, Review all, Adjust (hours + reason) | Reviewed hours on MA tasks raise contract usage and the Monthly Report |
| Maintenance Agreements | New agreement, Add task, open tasks | — |
| Monthly Report | Month and view switch, Export Excel (CSV) | Includes newly reviewed entries |
| Overall Timeline | Group filter, click a bar label | Opens the project or MA |
| Meetings & Notes | New meeting (pick departments → their stakeholders are invited), Edit, Cancel, **Create meeting notes** (attendance, summary, discussion, decisions, action items), Download MoM (.doc) | An action item can become a task on the board |
| Stakeholders & Departments | New / edit department, new / edit stakeholder (department = mapping), delete when unused | Meetings invite people by this mapping |

### CR Excel template

The template (`DXHub-CR-template.xlsx`) has four sheets:

| Sheet | Content |
| --- | --- |
| CR Info | CR ID (empty = new CR), title, project code, requester, reason, objective, scope, systems, impact, billable, go-live, risks |
| Flow Before | AS-IS flow drawn with Excel shapes and arrows (or a pasted picture); comes with a worked example |
| Flow After | TO-BE flow, same rules |
| Step Description | One row per step: Flow (Before/After), Step, Process, System, PIC, Description / business rule, Next step, Master reference, Change (Unchanged / Changed / New / Removed), Remark |

The upload reads the shapes (boxes, decisions, data, lanes, arrows, text) and pictures from the flow
sheets and draws them in the app. Files that follow a similar layout also work: a sheet named
"Flow" is used as the After flow, and a step table is found by its "Step" and "Process" headers.

Selections and filters live in the URL (for example `#/board?task=TSK-210` or
`#/projects?category=before-order`), so a link opens the same view.

### Function List Excel

`#/functions` › **Export Excel** writes the project's Function List in the same columns the import
reads (Module, Code, Function name, Parent code, Type, Complexity, Man-days, PIC, Status,
Progress %, Description), with dropdowns and an Instructions sheet; **Download template** (in the
import dialog or the empty state) gives a blank file with example rows. **Import Excel** shows a
summary (new, updated, unchanged, rows with errors) before anything is saved; existing codes are
updated and blank cells keep the current value.

### Loading, error and empty states

The portfolio briefing loads through a stub API (`src/lib/mockApi.js`) until the backend exists.
Add `mock` to the URL to see each state:

- `#/projects?mock=slow`: skeletons for 2.5 s.
- `#/projects?mock=error`: the first load fails; Retry loads it and keeps the filters.
- `#/projects?mock=empty`: no projects yet.

## Database

The backend stores its data in PostgreSQL through Drizzle ORM (PRD §6 and §7). The schema lives
in `server/db/schema/` and each change becomes a SQL migration in `server/db/migrations/`.

| Table | Holds |
|---|---|
| `users` | people who sign in and the manpower pool (role, job title, capacity in hours per day) |
| `projects` | the portfolio: code, methodology, category, status and its note, PIC, dates, actual progress |
| `project_members` | who works on a project, in which project role, at what allocation |
| `project_progress_snapshots` | plan vs actual and task counts per project per day: the read model behind the S-curve and KPIs (task counts are `null` when not recorded) |
| `project_recovery_actions` | the ordered recovery plan of an off-track project |
| `modules` | level 2 of the work breakdown: the modules of a project, in order, with rolled-up progress |
| `functions` | the Function List: functions of a module and their sub-functions, code, type, complexity, man-days, PIC, status, progress and latest FSD/UISS/TSD |
| `tasks` | tasks, bugs and change requests of a project, optionally under a function and a parent task |
| `gantt_items` | the Master Schedule: work items and milestones per phase (Requirement to Hypercare), baseline and actual dates, predecessor with FS/SS/FF, link to a function or task, baseline version |
| `schedule_revisions` | baseline revisions v1, v2, … per project: reason, the dates each item moves from and to, who asked, and who approved or rejected it and when |
| `holidays` | days off for the work-day calendar: national holidays and company leave days, or a project's own days off |
| `schedule_phase_names` | a project's own names for the seven schedule phases (e.g. TMAP's UR, DR, PU …); phases without a row keep their standard name |
| `task_acceptance_criteria` | an issue's acceptance criteria as an ordered checklist, with who met each one and when |
| `task_links` | links between issues (blocks, relates to, duplicates), one row per pair, across projects too |
| `comments` | discussion on an issue, with the people @mentioned |
| `attachments` | files of a project, on one of its issues or on the project itself: name, storage URL, size, type, uploader |
| `activity_logs` | the append-only audit trail: what changed on a task, function, baseline or daily progress, by whom, before and after |
| `notifications` | notices to a person, one row per channel: in-app (the bell, read or not) and email (an outbox the mail job delivers, with attempts and the last error) |
| `kanban_columns` | a project's Kanban board: one column per task status, with its name (unique on the board), order, shown or hidden, and WIP limit (1 to 99, or none); a project without rows shows the default board |
| `board_preferences` | each person's view of a project's board: the swimlanes it is split into (none, assignee, module, priority) and the lanes they folded |

The database enforces the rules it can: unique project codes in the format `CRM-P2`, go-live on
or after the start date, percentages from 0 to 100, overdue tasks never above the total, one
membership per person per project, and no deleting a person who still leads a project.

In the work breakdown, a module, sub-function or task always sits in the same project as its
parent. Module names (ignoring case) and function codes are unique per project. A Done function
is at 100% and a Not started one at 0%, estimates go in steps of 0.5 man-day up to 250, and a task
has `closed_at` exactly when it is done. A module that still has functions cannot be deleted;
deleting a project removes its modules, functions and tasks. Sprint, board column and test case
links on tasks arrive with those modules.

In the Master Schedule (PRD rule 3), baseline dates change only through a revision. Revisions are
numbered per project, at most one waits for a decision at a time, and a decided one always names
who decided and when. An item's `baseline_version` points at a revision of its own project, or is
empty while the schedule is a draft. A predecessor, function or task is always in the same
project; an item links to a function or a task, not both. Dates run forward, a milestone is one
day with no effort, and an item with its own progress is at 100% once it has an actual end. An
item that others depend on, or a function or task on the schedule, cannot be deleted until
they are relinked. National holidays apply to every project; a project can add its own days off
(rule 5; Saturdays and Sundays are never work days). Deleting a project removes its schedule,
revisions and own days off.

Around an issue (PRD Modul 8), a met criterion names who met it and when, and an open one
neither. Two issues are linked at most once, whatever the type or direction, and never to
themselves; the other side reads the inverse (blocks / is blocked by). Comments have a body and a
list of mentions. A file attached to an issue belongs to the issue's project. Deleting an issue
removes its checklist, links, comments and files. Activity log entries are never changed (a
trigger refuses it); they go only with their project.

### Progress roll-up (PRD rule 1)

`server/domain/progress/rollup.ts` keeps every stored progress in the work breakdown in line,
each level a man-day weighted average of the one below, rounded to a whole percent like the screen:

| Level | From |
|---|---|
| function | its tasks, when it has any: each task without sub-tasks once, weighted by its estimate in hours; a done task counts 100% |
| function with sub-functions | its sub-functions, by man-days; its man-days are their sum |
| module | its functions, by man-days |
| project | its modules that have functions, by man-days; a project without a Function List keeps its figure |

A function without tasks keeps the progress entered for it. Statuses follow too: a parent is Done
when all its sub-functions are, Not started when none has started, In review when all are in review
or done, and In progress otherwise; a function driven by its tasks moves from Not started to In
progress once work starts, asks for review at 100%, and leaves Done if a task reopens.
`rollUpProject(tx, projectId)` recomputes a whole project and writes only the rows that changed;
every write to tasks, functions or modules calls it in the same transaction. The demo seed uses it
too, so the stored figures match the Function List screen.

```bash
cp .env.example .env               # then set DATABASE_URL to your PostgreSQL database
npm run db:migrate                 # apply migrations that have not run yet
npm run db:seed                    # load the prototype's demo portfolio into an empty database
npm run db:seed -- --reset         # replace the portfolio tables with the demo data
npm run db:generate -- --name <change>  # after editing the schema: write the next migration
npm run db:check                   # migrations and schema agree
npm run typecheck:server
```

The seed is demo data only: the projects, people, S-curves, Function Lists and Master Schedule the
prototype shows, with `example.com` addresses. Its weekly snapshots use the same plan and actual
curves the dashboard draws, so the API can be checked against the prototype screen by screen. The
CRM schedule comes in on baseline v1 with its predecessors, function links and the critical path
the Master Schedule screen marks. The holiday calendar starts empty: the prototype has none yet,
and its dates are set in Settings.

## API

The API is a Next.js app with route handlers only (`server/app/api/`), next to the Vite pages.
In development Vite proxies `/api` to it, so both run on the same origin.

```bash
npm run api:dev      # http://localhost:3001, needs DATABASE_URL
npm run dev          # pages; /api/... is forwarded to port 3001
npm run api:build && npm run api:start   # production build of the API
```

### `GET /api/portfolio/projects`

Portfolio projects with plan vs actual, task counts and recovery actions from each project's
latest snapshot on or before `asOf`. Rows come back in the same order as the dashboard table.

| Parameter | Values | Default |
|---|---|---|
| `category` | `all`, `after-order`, `before-order`, `cr` | `all` |
| `status` | `on-track`, `at-risk`, `delayed`, `closed` | every status |
| `pic` | PIC user id (UUID) | every PIC |
| `q` | text in the project name, code or PIC name, up to 80 characters | none |
| `sort` | `status`, `name`, `progress`, `target` or `overdue`, then `-asc` or `-desc` | `status-asc` |
| `limit`, `offset` | 1 to 100, and 0 or more | `50`, `0` |
| `asOf` | date, e.g. `2026-11-19` | today in Asia/Jakarta |

`200` gives `{ data: [{ id, code, name, methodology, category, status, statusNote, pic: { id, name },
startDate, targetGoLive, plan, actual, gap, tasks, overdue, snapshotDate, recovery: [{ order, action,
isDone }] }], meta: { total, limit, offset, asOf, sort } }`. A project without a snapshot yet has
`plan`, `gap` and `snapshotDate` as `null` and its own progress as `actual`. `400` lists each invalid
parameter as `{ param, message }`; `500` says only that the list could not be loaded, and the
cause goes to the server log. Sign-in and project permissions come with the auth tasks.

### `GET /api/portfolio/kpis`

The four KPI cards for the projects the filters cover. It takes the same `category`, `status`,
`pic`, `q` and `asOf` as the project list, so both always describe the same projects.

| Field | Meaning |
|---|---|
| `projects` | `total` and `byStatus` (`on-track`, `at-risk`, `delayed`, `closed`) |
| `tasks` | `total`, `done` (tasks x actual %), `donePct`, `delta` since the week before |
| `overdue` | `total`, `pctOfOpen`, `delta`, and `hotspots`: the two projects with the most overdue tasks |
| `planVsActual` | `plan` and `actual` weighted by task count, `gap` in points, `projectsWithoutSnapshot` |
| `manpower` | `null` until task assignments exist (Resources module) |

`meta` gives `asOf`, `comparedWith` (seven days earlier) and `filtered`. A `delta` is `null`
unless every project in view recorded its count in both weeks; reading the same snapshot twice
is not a change. Snapshot task counts are `null` when they were not recorded, never `0`.

### `GET /api/portfolio/filters`

Options of the dashboard filter bar, each with its number of projects across the whole portfolio
(the counts of the category tabs). No parameters.

- `categories`: `all` first, then every category, also at 0.
- `statuses`: every status in enum order, `closed` included.
- `pics`: `{ id, name, count }` of each person who owns a project, by name. Pass the `id` as
  `pic` to `/api/portfolio/projects` and `/api/portfolio/kpis`.

Values only: the labels ("After Order", "On Track") stay in the web app.

### `GET /api/portfolio/projects/{id}/s-curve`

Weekly cumulative plan vs actual of one project, oldest week first. Each point covers seven days
(`from` to `to`), the last one ending on `asOf`, and takes the latest snapshot inside it.

| Parameter | Values | Default |
|---|---|---|
| `weeks` | 1 to 52 | `10` |
| `asOf` | date, e.g. `2026-11-26` | today in Asia/Jakarta |

A point is `{ week, from, to, plan, actual, snapshotDate }`, with `week` as an ISO week such as
`2026-W48`. A week without a snapshot has `plan`, `actual` and `snapshotDate` as `null`; the
last known value is not repeated. Weeks after `asOf` are not returned: their plan comes from the
baseline schedule (Master Schedule module). `404` when the project does not exist.

### `GET /api/projects/{id}/functions`

The Function List of one project: modules by order, their functions by code (`CRM-LD-2` before
`CRM-LD-10`) and each function's sub-functions. No parameters; `404` when the project does not exist.

- `project`: `{ id, code, name, mandays, progress, count }`.
- A module: `{ id, name, description, order, mandays, progress, count, children }`, where
  `count` includes sub-functions.
- A function: `{ id, code, name, description, type, complexity, mandays, pic: { id, name },
  status, progress, doc, children }`, with `doc` as `{ kind, name, version, url }` or `null`.

A parent's `mandays` is the sum of its children and its `progress` their man-day weighted average
(PRD rule 1), worked out from the leaves on every request, the same way the screen does it. The
project's progress weighs only the modules that have functions.

### `PATCH /api/projects/{id}/functions` (bulk edit)

Sets the same values on several functions, each checked with the single-edit rules, as the bulk
edit on screen does (`validateBulkEdit`). Body:

```json
{ "ids": ["<function id>", "..."], "set": { "status": "done" } }
```

- `ids`: 1 to 500 functions of the project, each once.
- `set`: any of `pic` (user id), `type`, `complexity`, `status`, `progress`; at least one.
- A new status without a progress takes the one it implies (Done 100, Not started 0), except on a
  function whose progress follows its tasks. Status and progress are ignored on functions with
  sub-functions; a function that already has the values is skipped.

All or nothing: if any function cannot take the values, nothing is saved and `422` lists each one
with its messages (`invalid_rows`). With `?dryRun=true` nothing is saved either: the answer is the
review step, with each function's `patch` and `impact`, the project's rolled-up progress before and
after and every module or parent function whose progress moves. Saving rolls the project up.

- `200`: `{ data: { rows, counts: { changed, skipped, errors }, impact, applied } }`.
- `404`: no such project, or ids that are not functions of it (listed in `missing`).

### `PATCH /api/projects/{id}/functions/{functionId}`

Edits one function with the rules of the edit form, repeated on the server with the same messages.
Send any of these fields as JSON; the ones left out keep their values.

| Field | Rule |
|---|---|
| `name` | required, up to 120 characters |
| `code` | 2 to 24 letters, digits, dots or dashes, stored upper case, unique in the project |
| `pic` | id of an active user |
| `type`, `complexity` | `Screen`, `Report`, `Batch`, `Interface`; `Low`, `Medium`, `High` |
| `description` | up to 1,000 characters, or `null` |
| `mandays` | more than 0, up to 250, in steps of 0.5 |
| `status`, `progress` | whole 0 to 100; Done is 100, Not started is 0, 100 needs In review or Done |
| `doc` | `{ kind, name, version }` with kind `FSD`, `UISS` or `TSD` and a version like `1.2`, or `null` |

`mandays`, `status` and `progress` belong to functions without sub-functions; a parent's are rolled
up, and the `progress` of a function with tasks follows them. After saving, the project is rolled up
again in the same transaction (see Progress roll-up). A new document drops the link of the old file.

- `200`: `{ data: { function, rollup: { parentFunction, module, project } } }`.
- `422`: `{ error: { code: "invalid_fields", fields: { progress: "A Done function is 100%. ..." } } }`,
  keyed by the form's field names (`docKind`, `docName`, `docVersion` for the document).
- `400`: the body is not JSON, has an unknown field, or a field of the wrong type.
- `404`: no such function in the project.

### `POST /api/projects/{id}/functions/import`

Imports a Function List from Excel, row by row, with the rules of the import screen
(`src/lib/functionImport.js`) and the same messages. Send the workbook as `multipart/form-data` in
the field `file` (.xlsx, up to 5 MB and 2,000 rows). The first visible sheet with a header row
holding Code and two more known columns (Module, Function name, Parent code, Type, Complexity,
Man-days, PIC, Status, Progress %, Description) is read.

- Existing functions match by code, case ignored; blank cells keep the stored value.
- PIC: full name, e-mail, or a first name only one active person has.
- Status: key or label (`in-progress`, `In progress`). Progress may carry `%`.
- On a function with sub-functions the man-days, status and progress cells are ignored (rolled up);
  on a function with tasks a different progress is refused (it follows the tasks).
- Sub-functions go one level deep and sit in their parent's module (a blank module cell takes it);
  a sub-function whose new parent has errors is not saved either.
- Each row comes back as `new`, `update`, `unchanged` or `error`, with its `line` in the sheet.

With `?dryRun=true` nothing is saved: the answer is the preview. Without it, the valid `new` and
`update` rows are saved in one transaction: modules named in the file that do not exist yet are
added after the existing ones, then the project is rolled up. Rows with errors are never saved.

- `200`: `{ data: { source, counts, newModules, rows, applied } }`, with `applied` as
  `{ new, update, modules }` or `null` for a dry run.
- `400`: no `file` field. `413`: larger than 5 MB. `422`: not an .xlsx, no Function List sheet, or
  too many rows. `404`: no such project.

### `GET /api/projects/{id}/functions/export` and `GET /api/functions/template`

Function List workbooks as downloads (`.xlsx`, `Content-Disposition: attachment`), laid out like
the ones the screen makes (`src/lib/functionWorkbook.js`) and written by the same `.xlsx` writer:

- Export: `CRM-P2-function-list-2026-12-06.xlsx`, one row per function in the import columns with
  rolled-up figures, bold parents, dropdowns and an Instructions sheet. It imports back as
  unchanged, so it can be edited and uploaded again. `404` when the project does not exist.
- Template: `DXHub-function-list-template.xlsx`, the import columns with three example rows.

The PIC dropdown lists the active users while the names fit in an Excel cell dropdown (255
characters, no commas); otherwise the column takes free text and the Instructions sheet gives the
rule (full name, e-mail, or a first name only one person has).

### `GET /api/projects/{id}/schedule`

The Master Schedule as the Gantt draws it, on a given day. `404` when the project does not exist.

| Parameter | Values | Default |
|---|---|---|
| `asOf` | date, e.g. `2026-11-26` | today in Asia/Jakarta |

- `baseline`: the approved revision the dates come from, `{ version, decidedAt, decidedBy }`, or
  `null` for a draft. `pending`: a revision waiting for approval, `{ id, version, reason,
  requestedAt, requestedBy }`, or `null`.
- `summary`: `{ items, milestones, late, critical, worstFloat, start, end, current }`, where
  `start`/`end` is the baseline span and `worstFloat` the work days the most critical item is
  past its latest finish.
- `phases`: Requirement to Hypercare, empty ones left out, each `{ name, start, end, days,
  progress, current, variance, items }`; items by baseline start.
- An item: `{ id, name, phase, isMilestone, function, task, baseline: { start, end, version },
  actual, current: { start, end, forecast }, durationDays, days, variance, progress, state,
  dependsOn: { id, type }, conflict, float, critical }`. `state` is `done`, `late`, `active` or
  `planned`.
- `links`: `{ from, to, type, conflict, critical }` for each predecessor link.
- `holidays`: days off in the schedule's range, `{ date, name, projectOnly }`.

The figures follow the screen's rules (`src/lib/schedule.js`, repeated in
`server/domain/schedule/`): an unfinished item is forecast from its start slip and the work left,
a milestone not reached yet follows its predecessor, variance and float are in work days, and
unfinished items with no float are critical. A linked item takes its function's rolled-up progress
or its task's. Work days skip weekends and the company's and the project's holidays (PRD rule 5);
with no holidays the answer matches the screen exactly.

### Baseline revisions: `/api/projects/{id}/schedule/revisions`

Baseline dates change only through a revision a PM approves (PRD rule 3, flow 4). Until sign-in
exists, the body names the person asking (`requestedBy`) or deciding (`decidedBy`) by user id.

- `GET`: the project's revisions, newest first, each `{ id, version, status, reason, changes,
  requestedBy, requestedAt, decidedBy, decidedAt, decisionNote }`. A change is `{ itemId, name,
  from: { start, end }, to: { start, end } }`.
- `POST` with `{ requestedBy, reason, changes: [{ itemId, to: { start, end } }] }`: sends a
  request as `Pending`, version = highest so far + 1 (`201`). The server fills each item's name
  and the dates it moves from. `409 revision_pending` while another request waits.
- `PATCH /{revisionId}` with `{ status: "Approved" | "Rejected", decidedBy, note }`: approving
  moves each item to its new dates, keeps its work-day duration in `durationDays` for forecasts,
  puts every item on the new `baseline_version` and refreshes the cached critical path; the
  answer is `{ revision, baseline: { version, moved, critical } }` (`baseline` is `null` for a
  rejection). `409 revision_decided` for a revision already decided; `409 revision_stale` when an
  item changed or left the schedule since the request (nothing is saved; reject it and ask again).

`422 invalid_fields` names the field that breaks a rule: the person is not on the project
(asking) or not its PM (deciding: the PIC, a member in the `pm` role, or an admin); a reason
under 15 characters; no item picked once a baseline exists (the first baseline may move
nothing); an item from another project; an end before its start; a milestone longer than a day;
dates equal to the current baseline; a rejection without a note. Keys follow the body, e.g.
`changes.0.to`.

### Phase names: `/api/projects/{id}/schedule/phases`

The seven phases and their order are fixed (Requirement, Design, Development, SIT, UAT, Go-Live,
Hypercare); what a project calls them is its own, e.g. "UR · User Requirement" and "DR · Design
Requirement" in TMAP. The schedule's `phases` carry it as `label` next to `name`.

- `GET`: `{ project, phases }`, each `{ phase, label, renamed }` in order.
- `PUT` with `{ changedBy, phases: [{ phase, label }] }`: a phase left out keeps its name, and its
  standard name puts it back. Only a PM of the project. Up to 40 characters, unique in the project
  ignoring case (`422` on `phases.{i}.label`). Logged on the project as "Phase names: Requirement
  renamed to UR · User Requirement".

### `PATCH /api/projects/{id}/schedule/items/{itemId}`

New dates for one Gantt bar, as a drag or resize gives them: `{ changedBy, start, end, reason? }`.
The baseline guards them (PRD rule 3, flow 4):

- No approved baseline yet (a draft): a PM of the project sets the dates at once, and the
  critical path is refreshed. `200 { result: "applied", item, critical }`.
- An approved baseline, no `reason`: nothing is saved. `409 revision_required` with `baseline`
  and the `change` a request would send (`{ itemId, name, from, to }`), for the "Baseline change
  request" dialog.
- An approved baseline and a `reason`: the change goes for approval as a baseline revision, with
  the same checks as `POST .../schedule/revisions`. `202 { result: "requested", revision }`.
- The item's own baseline dates: `200 { result: "unchanged" }`.

What can move follows the screen: `409 item_finished` for a finished item, `409
revision_pending` while a request waits; `422` when a started item's start is not its actual
start (only the finish changes), a milestone is longer than a day, or the end is before the start.

### `PUT /api/projects/{id}/schedule/items/{itemId}/dependency`

Sets the item a schedule item follows, `{ changedBy, dependsOn, type? }` (`type` FS, SS or FF,
FS when left out), or clears it with `dependsOn: null`. Only a PM of the project. Links hold no
dates, so no baseline revision is needed; the cached critical path is worked out again.

The answer: `{ result: "applied" | "unchanged", item: { id, name, dependsOn: { id, name, type } },
conflict, proposal, baseline, critical }`. When the link is broken on the current dates,
`proposal` gives dates that keep it, with the item's length in work days: FS starts the next work
day after the predecessor finishes, SS starts with it, FF finishes with it. A started item only
moves its finish, so FS and SS give no proposal there. Send a proposal through `PATCH
.../items/{itemId}`, which applies it to a draft or turns it into a baseline change request.

`422` for the item itself, an item of another schedule or a link that would close a loop (the
message names it, `A → B → … → A`, read as "follows"); `409 item_finished` for a finished item.

### Issue detail: description and acceptance criteria

Who may see and change an issue follows the PRD's roles, per project
(`server/domain/access/policy.ts`):

| Role | Sees | Changes |
| --- | --- | --- |
| Admin | every issue | every issue |
| PM, Member | the issues of the projects they are on (as PIC or member) | the same issues |
| Vendor (global role, or vendor on the project) | only the issues assigned to them | only those |
| Viewer (global role: Management) | every issue | nothing |
| Viewer on a project | the issues of that project | nothing |

Until sign-in exists, the caller names the person: each change in its body (`changedBy`, a user
id; `authorId` or `uploadedBy` where the endpoint says so), each read with `?viewedBy={userId}`. A
session will supply the same id and the rules stay as they are. A change the person may not make is
`422` on that field ("Only people on the project change TSK-212."). A read answers `400` without
`viewedBy`, and `403 forbidden` for an unknown person or one the rules keep from the issue. In what
an issue shows of other issues (its links, the blockers of the Done check), one the person may not
see keeps only its id and code, with `shared: false`; the others carry `shared: true`. A person
@mentioned must be able to see the issue. Every change is written to `activity_logs` with the
words the activity timeline shows.

- `PUT /api/tasks/{taskId}/description` with `{ changedBy, description }`: the Markdown subset
  of the editor, up to 5000 characters; an empty one removes it. Logged as "Description added",
  "edited" or "removed"; `result` is `unchanged` when nothing differs.
- `GET /api/tasks/{taskId}/criteria`: `{ task, met, total, items }`, each item `{ id, text, met,
  metBy, metAt }`, in order.
- `POST /api/tasks/{taskId}/criteria` with `{ changedBy, text }` (`201`): adds a criterion at the
  end. One line of up to 200 characters (spaces and line breaks collapse); unique on the issue,
  ignoring case; at most 100 per issue.
- `PATCH /api/tasks/{taskId}/criteria/{criterionId}` with `{ changedBy, met?, text? }`: ticks
  (recording who met it and when) or unticks it, and/or rewords it.
- `DELETE /api/tasks/{taskId}/criteria/{criterionId}?changedBy={userId}`: removes it.

The checklist calls answer the whole list, so the panel redraws from one response. Each change is
its own call, so two people ticking different criteria never undo each other.

- `GET /api/tasks/{taskId}/comments`: `{ task, total, items }`, oldest first, each `{ id, body,
  author, mentions: [{ id, name }], createdAt }`.
- `POST /api/tasks/{taskId}/comments` with `{ authorId, body, mentions }` (`201`): the body is the
  description's Markdown subset, up to 2000 characters, where `@id` marks a mention. `mentions`
  holds the ids of the people picked after "@" (repeats count once, at most 50). Each must be an
  active person who can see the issue (a vendor sees only the issues assigned to them), else `422`
  on `mentions.N`. The answer is `{ comment, notify }`, where `notify` lists everyone mentioned
  except the author, for the notification job. Logged as "Commented".
- `GET /api/tasks/{taskId}/attachments`: `{ task, total, items }`, oldest first, each `{ id,
  fileName, kind, size, mimeType, uploadedBy, createdAt }`.
- `POST /api/tasks/{taskId}/attachments` as multipart/form-data with `file` and `uploadedBy`
  (`201`). The browser's rules again, on the server (`server/domain/files/fileRules.ts`): PDF, Word
  (.docx), Excel (.xlsx), PNG or JPG; not empty; up to 25 MB; a name of up to 120 characters
  without folders or control characters, unique on the issue ignoring case; and first bytes that
  match the extension, so a program renamed to .pdf is refused. A refusal is `422` with the reason
  on `file`; a request over the limit is `413`. The stored type comes from the extension, never
  from the client. Logged as "Attached …".
- `GET /api/tasks/{taskId}/attachments/{attachmentId}`: downloads the file with its name and type
  (`Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`).
- `DELETE /api/tasks/{taskId}/attachments/{attachmentId}?changedBy={userId}`: removes the file
  from the issue and from storage. Logged as "Removed …".

- `GET /api/tasks/{taskId}/links`: `{ task, items }`, each `{ id, kind, label, issue: { id, code,
  title, type, status, priority } }`, read from this issue's side: `blocks`, `blockedBy`,
  `relates`, `duplicates`, `duplicatedBy`.
- `POST /api/tasks/{taskId}/links` with `{ changedBy, kind, target }` (`201`): `target` is the
  other issue's id or code (`TSK-214`), in any project. The link is stored once in the direction it
  reads, so the other issue shows the inverse (blocked by ↔ blocks). `409 already_linked` for a
  pair that is linked already, whatever the kind; `422` on `target` for the issue itself, an
  unknown issue, or one the person cannot see. Logged on both issues as "Linked: …".
- `DELETE /api/tasks/{taskId}/links/{linkId}?changedBy={userId}`: removes the link from both
  issues, logged on both as "Link to … removed".

- `GET /api/tasks/{taskId}/done-check`: `{ task, canBeDone, reason, blockers }` (PRD rule 2). An
  issue may be Done once no sub-task is open and no open bug of Urgent priority (the critical level)
  is linked to it either way; `reason` is the panel's sentence, e.g. "1 sub-task is still open
  (TSK-2) and 1 Urgent bug is not fixed (TSK-3)".
- `PATCH /api/tasks/{taskId}/status` with `{ changedBy, status, blocker? }`: `open`, `progress`,
  `pending` (with `blocker`, what it waits for, up to 200 characters) or `done`. Done is refused
  with `409 done_blocked`, the message and the `blockers`; the refusal itself is logged ("Done
  refused: …"). Done sets `closed_at` and leaving Done clears it; leaving Pending clears the
  blocker. A task of a function going to or from Done rolls the project up again (rule 1). Logged
  as "Status Open → Done", "Now waiting for: …". A board column at its WIP limit takes no more cards
  (`409 wip_limit` with the column's `{ status, label, wip, cards }`); a PM of the project may send
  `overWip: true` to go over it, logged as "…; over the WIP limit of In Progress: 7 of 6". A change
  the limit stops is logged as refused too ("Status change refused: In Progress is at its WIP limit
  (6 of 6)"), with the limit and the count in `after.wip`.

- `GET /api/tasks/{taskId}/activity?kind=&person=&limit=10&before=`: the issue's history, newest
  first, grouped by day in WIB (`days: [{ date, entries }]`). Each entry has `kind` (the logged
  action), `text`, `by` (`null` when no person made it), `at`, the WIB `date` and `time`, and the
  `before` and `after` values. `kind` filters by the screen's groups (`status`, `fields`,
  `criteria`, `files`, `links`, `comments`, `work`) and `person` by who made the change. `groups`
  and `people` list every group and person the issue has, each counted under the other filter (0
  included), and `total` counts the entries that match. `limit` is 1 to 100 (default 10, the
  screen's page); `next` is the id to send as `before` for older entries, `null` on the last page,
  and `422` on `before` for an id that is not in this issue's history.

Every change made through the endpoints above is logged in the same transaction that makes it, so
an issue's record and its history never disagree. Field edits (title, assignee, priority, due date,
estimate) and the work log are listed in the groups already; they are logged once their endpoints
exist.

Files are kept by a `FileStore` (`server/domain/files/fileStore.ts`): for now the server's disk
under `UPLOAD_DIR` (default `storage/uploads`, ignored by git), with an object storage bucket to
take its place behind the same calls. A file is stored under `<projectId>/<attachmentId>`, never
under its own name, and the bytes are removed again when the row cannot be saved.

### Kanban board columns: `/api/projects/{id}/board/columns`

Each column of a project's board shows one task status. A project with nothing saved shows the
default board: every status in workflow order, named after it, with no WIP limit.

- `GET ...?viewedBy={userId}`: `{ project, saved, columns }`, in board order, each `{ status,
  statusLabel, label, wip, hidden, cards, wipState }`: `cards` is how many of the project's tasks
  have that status now, `wipState` is `none`, `under`, `at` or `over`. People on the project, admins
  and Management see it; others get `403 forbidden`.
- `PUT` with `{ changedBy, columns: [{ status, label, wip, hidden }] }`: saves the whole setup in
  the order given, as the Columns & WIP limits panel does. Only a PM of the project (its PIC, a
  member with project role PM, or an admin). Every status once (`columns`); a name of up to 24
  characters, unique on the board ignoring case (`columns.{i}.label`); a WIP limit from 1 to 99 or
  `null` (`columns.{i}.wip`); at least one column shown. The answer is the board as `GET` gives it,
  with `result` (`saved` or `unchanged`) and `changes`, the same lines logged on the board's history
  ("In Progress WIP limit none → 6", "Pending renamed to Blocked", "Blocked hidden", "Order: …").

### `GET /api/projects/{id}/board`

The Kanban board with its cards: `?viewedBy={userId}&lanes=none&assignee={userId}&function={functionId}`.

| Answer | What it holds |
| --- | --- |
| `columns`, `saved`, `project` | the board's columns as `/board/columns` gives them; `cards` and `wipState` count every card in the column, whatever the filters show |
| `lanes` | `[{ id, label, detail, columns: [{ status, cards }] }]` over the shown columns: one lane (`id: null`) without swimlanes; otherwise only lanes that hold a card: people by name with Unassigned last, modules in project order with No module last, or Urgent to Low |
| `lanesBy`, `filtered`, `shown`, `overdue` | the swimlane in use, whether `assignee` or `function` narrows the cards, the cards in shown columns, and the overdue ones (not Done, due before today in WIB) |

A card is `{ id, code, title, type, status, priority, assignee, function, module, parent,
subtasks: { done, total }, blocker, estimateHours, storyPoint, dueDate, overdue }`. In a column,
cards go by priority, then due date (none last), then code. A vendor sees only the cards assigned
to them; people not on the project get `403` (admins and Management see every board); a `function`
of another project is `422`.

Without `lanes` the board opens as the person last left it: the swimlanes of their saved view, each
lane with `collapsed` for the ones they folded (`none` stands for Unassigned and No module).

### Board view: `/api/projects/{id}/board/preferences`

Each person's own view of the board, saved for them alone and not logged.

- `GET ...?viewedBy={userId}`: `{ swimlane, collapsed, saved }`; with nothing saved, `none` and `[]`.
- `PUT` with `{ changedBy, swimlane, collapsed? }`: replaces the view. `collapsed` lists the lane
  ids folded under that grouping (people, module ids, priorities or `none`), at most 100, and is
  refused without swimlanes. People who may not see the board get `422` on `changedBy`.

### `PATCH /api/projects/{id}/board/cards/{taskId}`

Moves a card to another column, dragged or from its Move to… menu: `{ changedBy, to, blocker?,
overWip? }`, `to` being the column's status. The status rules are those of
`PATCH /api/tasks/{taskId}/status`: Pending needs `blocker`, Done follows the Done rule
(`409 done_blocked`), and a column already holding as many cards as its WIP limit refuses it
(`409 wip_limit`, PRD flow 2) unless a PM of the project sends `overWip: true`. A hidden column is
`422` on `to`; a card of another project is `404`. The answer is the task and the board's
`columns` with their new counts and WIP states.

Every move is in the issue's history under Status, with the columns it moved between: "Status Open
→ On Progress, moved on the board from To Do to In Progress" (`after.board: { from, to }`, and
`after.overWip` when a PM went over the limit). A move the WIP limit stops is logged as "Move
refused: In Progress is at its WIP limit (6 of 6)", as a refused Done is.

### Notifications: `/api/users/{userId}/notifications`

A mention in a comment notifies each person mentioned except the author, in the same transaction
as the comment: one in-app notice for the topbar bell and one email in the outbox. Title "Rangga
Aditama mentioned you on TSK-212", the comment as the body, and the link `#/board?task=TSK-212`.
The same comment never notifies a person twice on a channel. Until sign-in exists, the person is
named in the path, and nothing can yet tell who is calling: with a session, a person reads and
marks only their own notifications.

- `GET ...?unread=true&limit=50`: `{ unread, items }`, newest first, each `{ id, type, title,
  body, linkUrl, isRead, createdAt }` (in-app only; `limit` up to 100).
- `PATCH .../{notificationId}` with `{ read }`: marks one read or unread again (`404` when it is
  another person's).
- `POST .../read-all`: marks all read, `{ updated }`.

Emails go out with the scheduled job, run every few minutes:

```bash
npm run jobs:emails   # needs DATABASE_URL; MAIL_TRANSPORT picks the transport, APP_URL makes links absolute
```

Several runs can work at once (rows another run holds are skipped). A failed send is tried again on
the next run, up to 5 attempts, with the last error kept; a person no longer active is not mailed.
Without `MAIL_TRANSPORT` the job sends nothing and the emails stay queued, so none is marked sent
by mistake. `MAIL_TRANSPORT=log` writes one line per mail to the log for development. A real
transport (SMTP or an email API) plugs in as a `Mailer` in `server/domain/notifications/mail.ts`.

### Tests

```bash
npm run test:server                                    # query rules; database tests are skipped
TEST_DATABASE_URL=postgres://... npm run test:server   # also the API against a throwaway database
```

`TEST_DATABASE_URL` must point at a database you can lose: the tests migrate it and replace its
data with the demo portfolio. They check every figure and every sort order against the prototype.

## Structure

```
src/
  main.jsx               entry: fonts, icons, global styles
  App.jsx                hash router → page inside the pm-shell
  navigation.js          sidebar groups (Overview, Intake, Delivery, Contract & reporting)
  pages/index.js         registry of pages and routes
  pages/<module>/        one folder per page (+ its CSS)
  components/layout/     PmShell: sidebar, topbar, mobile drawer
  components/ui/         shared UI: PageHeader, KpiCard, Tag, Segmented, UsageMeter,
                         Gantt, TaskCard, TargetLink, StatusPill, ProgressBar, Avatar
  components/records/     task and ticket side panels, new-task and log-work forms
  store/                 db.js: shared mock data store (localStorage) + toasts;
                         actions.js: every create/update the prototype can do
  components/flow/       FlowDiagram (SVG renderer for drawn flows) and the CR process-change views
  data/                  seed mock data (tickets, presales, CRs + CR-019 flows, projects, tasks, work logs,
                         maintenance agreements, report entries, team, notifications, departments,
                         stakeholders, meetings) + lookups
  lib/                   dates (mock "today" = 26 Nov 2026), hash routing with params, CSV import/export, icons
  lib/xlsx/              small .xlsx writer and reader (cells, shapes, arrows, pictures) on fflate
  lib/flow/              flow model shared by the Excel template, the reader and the renderer
  lib/crWorkbook.js      CR template (download) and parser (upload)
  styles/                design tokens + base styles
server/
  db/schema/             Drizzle tables and enums (one file per domain)
  db/migrations/         generated SQL migrations, applied in order by db:migrate
  db/client.ts           PostgreSQL pool + Drizzle instance from DATABASE_URL
  db/seed.ts             CLI for db/demoPortfolio.ts: the demo portfolio from src/data
  domain/                business rules and queries, one folder per module (portfolio/...)
  app/api/               Next.js route handlers: HTTP in, domain call, JSON out
  http/                  shared JSON responses (200 no-store, 400 per parameter, 500 logged)
  test/                  test database helper
```

- **Tokens:** all colours, type, spacing and radii come from `src/styles/tokens.css`.
- **Fonts:** Inter (all text and figures) and Geist Mono (code only), self-hosted with Fontsource.
- **Icons:** Lucide icons through `<iconify-icon>`, from an offline subset. To add one, put
  its name in `scripts/build-icons.mjs` and run `npm run icons`.
- **Breakpoints:** sidebar becomes a drawer below 1024px; the DX Hub lanes sit side by side
  from 1280px; list + detail pages split into two columns from 1180px.
