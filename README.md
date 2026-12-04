# Axis Delivery — Project Management Enterprise (UI)

Front-end for the enterprise project & portfolio management app, built from the
BikinPakeAI design **"DesainPakeAI — Project Management Enterprise"**
(reference: `.bikinpakeai/design/DESIGN.md`, pulled with `npx @bikinpakeai/cli design pull`).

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
| `#/` | Project & Portfolio Dashboard ("Portfolio briefing") | `src/pages/portfolio-dashboard/` |

The other sidebar links (Projects, Function List, Schedule, Backlog & Sprint, Resources,
Daily Progress, Kanban Board, Testing, Risk & Issue Log, Reports, Settings) have no design
yet and fall back to the dashboard.

## Structure

```
src/
  main.jsx                 entry: fonts, icons, global styles
  App.jsx                  hash router → page inside the pm-shell
  navigation.js            sidebar groups and routes
  pages/index.js           registry of built pages
  pages/portfolio-dashboard/
    PortfolioDashboard.jsx page (state: selected project, table sort)
    KpiRow / KpiCard       four KPI tiles
    ProjectTable           sortable project list
    ProjectSpotlight       selected project + SCurve chart
    MilestoneList, AttentionList
    dashboard.css
  components/layout/PmShell.jsx   shared shell: sidebar, topbar, mobile drawer
  components/ui/                  Icon, StatusPill, ProgressBar, Avatar + ui.css
  data/                           mock data (portfolio, status, workspace)
  styles/tokens.css               design tokens (from DESIGN.md)
  styles/base.css                 base styles + layout geometry
  lib/                            hash routing, offline Lucide icon subset
```

- **Tokens:** all colours, type, spacing and radii come from `src/styles/tokens.css`.
- **Fonts:** Inter, Geist and Geist Mono are self-hosted with Fontsource.
- **Icons:** Lucide icons through `<iconify-icon>`, from an offline subset. To add one, put
  its name in `scripts/build-icons.mjs` and run `npm run icons`.
- **Breakpoints:** sidebar becomes a drawer below 1024px; KPI and attention grids go to 2
  columns at 768px and 4/3 at 1180px; the table hides PIC and Overdue from 1180px to 1359px.
