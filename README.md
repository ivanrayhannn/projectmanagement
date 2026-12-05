# DX Hub — Integrated Work Management (UI)

Front-end for DX Hub: one place for tickets, projects, team work, contracts and reports.
The visual system (tokens, shell, Project Management page) comes from the BikinPakeAI design
**"DesainPakeAI — Project Management Enterprise"** (`.bikinpakeai/design/DESIGN.md`).
The module concept is described in [`docs/CONCEPT.md`](docs/CONCEPT.md).

> **Status: UI only.** Every screen uses mock data from `src/data/`. There is no
> backend, database or API yet; those come later with the full-stack tasks.

## Run it

Requires Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build to dist/
npm run preview    # serve the build at http://localhost:4173
```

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
  data/                  mock data (tickets, presales, CRs, projects, tasks, work logs,
                         maintenance agreements, report entries, team) + lookup helpers
  lib/                   dates (mock "today" = 26 Nov 2026), hash routing, CSV export, icons
  styles/                design tokens + base styles
```

- **Tokens:** all colours, type, spacing and radii come from `src/styles/tokens.css`.
- **Fonts:** Inter, Geist and Geist Mono are self-hosted with Fontsource.
- **Icons:** Lucide icons through `<iconify-icon>`, from an offline subset. To add one, put
  its name in `scripts/build-icons.mjs` and run `npm run icons`.
- **Breakpoints:** sidebar becomes a drawer below 1024px; the DX Hub lanes sit side by side
  from 1280px; list + detail pages split into two columns from 1180px.
