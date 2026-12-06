# DX Hub — Integrated Work Management (concept)

> Satu tempat untuk tiket, project, pekerjaan tim, kontrak, dan laporan.

DX Hub replaces separate trackers (Freshdesk exports, project sheets, timesheets, contract
quota sheets, monthly Excel reports) with one shared data set. Every unit of work is a
**task** that is charged to either a **project** or a **maintenance agreement (MA)**, and
every hour logged against a task updates progress, contract usage and the monthly report.

Status: clickable prototype with mock data (`src/data/`, held in `src/store/`). No backend yet.
The README lists every action the prototype supports.

## Flow

```
 INTAKE                    DELIVERY                                CONTRACT & REPORTING
 ───────                   ─────────                               ────────────────────
 Freshdesk Tickets ──┐     Project Management                      Maintenance Agreement
   (Import CSV)      │       DX After Order / DX Before Order / CR   period · internal/vendor
 Presales ───────────┼──►    WBS plan vs actual · recovery plan      hours/visits · quota & usage
   (Before Order)    │            │                                         ▲
 Change Request ─────┘     Ticket & Task Management  ◄── ticket ↔ task      │ periode & kuota
                             Open · On Progress · Pending · Done            │
                                  │                                         │
                           Assignment & My Tasks (DX Team)                  │
                                  │                                         │
                           Work History & Man-hours ────────────────────────┘
                             Catat → Review → Adjust                 Monthly Report
                                                                      per kontrak · per tanggal kerja
                                                                      Export Excel
                           Overall Timeline (all projects + active MAs)
```

## Modules

| # | Module | Route | Purpose | Key rules shown in the UI |
|---|---|---|---|---|
| 1 | DX Hub | `#/` | Overview of every module with live counts and the overall timeline | — |
| 2 | Freshdesk Tickets | `#/tickets` | Import Freshdesk CSV exports and route each ticket | Ticket routes to a project, an MA or presales; an "order confirmed" ticket starts a project; duplicates are skipped on import |
| 3 | Presales | `#/presales` | Pipeline: Discovery → Proposal → Negotiation → Order confirmed | Work that starts before the PO runs as a **DX Before Order** project; on order confirmation it becomes **DX After Order** |
| 4 | Change Requests | `#/change-requests` | CR register with impact (man-days), billability, approval trail and process change (Before / After flow + step description) from an Excel template | Draft → In review → Approved / Rejected → Delivered; an approved CR extends a project WBS or becomes a CR project; upload creates a CR or updates the one named by CR ID |
| 5 | Project Management | `#/projects` | Portfolio briefing: KPIs, project table, WBS S-curve, recovery plan, milestones | Categories: DX After Order, DX Before Order, CR; off-track projects must carry a recovery plan |
| 6 | Ticket & Task Board | `#/board` | Shared kanban for all tasks | Open → On Progress → Pending (with blocker) → Done; a task may link to its source ticket |
| 7 | Assignment & My Tasks | `#/assignments` | Team workload and per-person task list | Planned load = open task estimates ÷ weekly capacity (40 h) |
| 8 | Work History | `#/work-history` | Timesheet entries (man-hours) | Catat (logged) → Review (reviewed) → Adjust (corrected, with reason) |
| 9 | Maintenance Agreements | `#/maintenance` | Contracts with period, type and quota | Basis = hours or visits; usage ≥ 80% warns, ≥ 95% is critical; "ends in N days" within 30 days |
| 10 | Monthly Report | `#/reports` | Contract usage per month | Views: per contract, per work date; Export Excel (CSV) |
| 11 | Overall Timeline | `#/timeline` | Gantt of all projects and active MAs | Grouped by category; today marker |
| 12 | Meetings & Notes | `#/meetings` | Meetings with invited departments and stakeholders; meeting notes (MoM) | Picking a department invites its mapped stakeholders; notes = attendance, summary, discussion, decisions, action items; final notes need a summary and an owner + due date per action; an action item can become a task |
| 13 | Stakeholders & Departments | `#/stakeholders` | Master data: departments per organisation and the stakeholders mapped to them | One department per stakeholder; a department or stakeholder in use cannot be deleted |

## Core entities and relationships

| Entity | Key fields | Relationships |
|---|---|---|
| Ticket (Freshdesk) | id, subject, company, type, priority, status, created | → routed to Project / MA / Presales; → may create a Task |
| Presales opportunity | id, client, stage, man-days, value, owner | → may run as a DX Before Order Project |
| Change Request | id, project, impact (md), billable, status, history, details, flows (before, after), steps | → belongs to a Project; ← Meetings |
| Process step | flow (before/after), step, process, system, PIC, description, next, reference, change | → belongs to a CR |
| Department | code, name, organisation, head | ← Stakeholders; ← Meetings |
| Stakeholder | name, position, department, role, email | → one Department; ← Meetings |
| Meeting | id, title, type, date, time, mode, location, related project/MA/presales, CR, departments, stakeholders, DX team, agenda, notes | → Departments, Stakeholders; notes action items → Tasks |
| Project | code, category, method, status, plan %, actual %, start, target, recovery plan | ← Tasks, CRs, Presales |
| Task | id, title, status, assignee, estimate, due, priority, blocker | → charged to Project **or** MA; ← source Ticket; ← Work logs |
| Work log | date, member, task, hours, status, note | → Task (and so to its Project / MA) |
| Maintenance Agreement | id, client, party (internal/vendor), basis (hours/visits), period, quota, used | ← Tasks; ← approved Work logs (usage) |
| Team member | name, role, group, weekly capacity | ← Tasks (assignee), Work logs |

## Open questions for the BRD/FSD

1. Freshdesk: is CSV import enough, or is an API sync needed later? Which columns are mandatory?
2. MA usage: does an "adjusted" work log count toward quota before or after review?
3. Visits-based MAs: is one visit counted per site per day, or per ticket?
4. Before Order work: if the PO is never signed, who absorbs the man-hours (presales budget)?
5. Monthly report: is a cut-off date needed (e.g. 25th) for entries in the next month?
6. Roles and permissions: who may review/adjust work logs and approve CRs?
7. Meeting notes: must the client sign off the MoM, or is "final" by the organizer enough?
8. Stakeholder master: maintained by the PMO only, or by each project manager?
9. CR Excel: is the template the only intake, or should flows also be drawn in the app later?
