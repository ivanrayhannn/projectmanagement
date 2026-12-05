# DX Hub — Integrated Work Management (UI)

Front-end for DX Hub: one place for tickets, projects, team work, contracts and reports.
The visual system (tokens, shell, Project Management page) comes from the BikinPakeAI design
**"DesainPakeAI — Project Management Enterprise"** (`.bikinpakeai/design/DESIGN.md`).
The module concept is described in [`docs/CONCEPT.md`](docs/CONCEPT.md).

> **Status: clickable prototype.** Every screen uses mock data from `src/data/`, held in a
> browser-side store (`src/store/`). Create, edit and status changes work across pages and are
> kept in `localStorage`; **Account menu → Reset demo data** restores the seed. There is no
> backend, database or API yet; those come later with the full-stack tasks.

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
| `#/board` | Ticket & Task Board | `src/pages/task-board/` |
| `#/assignments` | Assignment & My Tasks | `src/pages/assignments/` |
| `#/work-history` | Work History & Man-hours | `src/pages/work-history/` |
| `#/maintenance` | Maintenance Agreements | `src/pages/maintenance/` |
| `#/reports` | Monthly Report (Export Excel as CSV) | `src/pages/monthly-report/` |

Unknown routes fall back to the DX Hub overview.

## What you can click (prototype)

| Where | Action | Effect in the mock data |
| --- | --- | --- |
| Topbar | Search (⌘K / Ctrl+K), notifications, scope switcher, account menu | Opens the record; marks notifications read; jumps to a project category or MAs; resets demo data |
| Freshdesk Tickets | Import CSV (own file, drag & drop, or **Try sample file**) | Adds new tickets, skips duplicate IDs, records the import batch |
| Ticket panel (`?ticket=`) | Route to project / MA / presales, change status, **Create task**, **Mark order confirmed** | Links ticket ↔ task; an order turns the project into DX After Order |
| Presales | Move stage, **Start Before Order**, **Confirm order**, New opportunity | Creates a DX Before Order project, then converts it to After Order |
| Change Requests | New CR, Submit, Approve / Reject (with note), Mark delivered, Add WBS task | Approval trail grows with each step |
| Project Management | New project, **Update** (status, plan/actual, note, recovery plan), Add task, Export brief, Open tasks | Board opens filtered on that project |
| Ticket & Task Board | New task, drag cards between columns (Pending asks for the blocker), filters | Done resolves the source ticket |
| Task panel (`?task=`) | Edit every field, quick status, **Log work** | Hours appear in Work History |
| Assignment & My Tasks | Pick a person, Assign task, open a task to reassign | Workload bars recalculate |
| Work History | Log work, Review, Review all, Adjust (hours + reason) | Reviewed hours on MA tasks raise contract usage and the Monthly Report |
| Maintenance Agreements | New agreement, Add task, open tasks | — |
| Monthly Report | Month and view switch, Export Excel (CSV) | Includes newly reviewed entries |
| Overall Timeline | Group filter, click a bar label | Opens the project or MA |

Selections and filters live in the URL (for example `#/board?task=TSK-210` or
`#/projects?category=before-order`), so a link opens the same view.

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
  data/                  seed mock data (tickets, presales, CRs, projects, tasks, work logs,
                         maintenance agreements, report entries, team, notifications) + lookups
  lib/                   dates (mock "today" = 26 Nov 2026), hash routing with params, CSV import/export, icons
  styles/                design tokens + base styles
```

- **Tokens:** all colours, type, spacing and radii come from `src/styles/tokens.css`.
- **Fonts:** Inter, Geist and Geist Mono are self-hosted with Fontsource.
- **Icons:** Lucide icons through `<iconify-icon>`, from an offline subset. To add one, put
  its name in `scripts/build-icons.mjs` and run `npm run icons`.
- **Breakpoints:** sidebar becomes a drawer below 1024px; the DX Hub lanes sit side by side
  from 1280px; list + detail pages split into two columns from 1180px.
