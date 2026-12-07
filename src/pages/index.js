import { lazy } from 'react'

// Each page is its own chunk, loaded the first time it is opened.
const DxHub = lazy(() => import('./dx-hub/DxHub.jsx'))
const OverallTimeline = lazy(() => import('./timeline/OverallTimeline.jsx'))
const FreshdeskTickets = lazy(() => import('./tickets/FreshdeskTickets.jsx'))
const Presales = lazy(() => import('./presales/Presales.jsx'))
const ChangeRequests = lazy(() => import('./change-requests/ChangeRequests.jsx'))
const PortfolioDashboard = lazy(() => import('./portfolio-dashboard/PortfolioDashboard.jsx'))
const FunctionList = lazy(() => import('./functions/FunctionList.jsx'))
const MasterSchedule = lazy(() => import('./master-schedule/MasterSchedule.jsx'))
const Resources = lazy(() => import('./resources/Resources.jsx'))
const DailyProgress = lazy(() => import('./daily-progress/DailyProgress.jsx'))
const TaskBoard = lazy(() => import('./task-board/TaskBoard.jsx'))
const Backlog = lazy(() => import('./backlog/Backlog.jsx'))
const Assignments = lazy(() => import('./assignments/Assignments.jsx'))
const WorkHistory = lazy(() => import('./work-history/WorkHistory.jsx'))
const MaintenanceAgreements = lazy(() => import('./maintenance/MaintenanceAgreements.jsx'))
const MonthlyReport = lazy(() => import('./monthly-report/MonthlyReport.jsx'))
const Meetings = lazy(() => import('./meetings/Meetings.jsx'))
const Stakeholders = lazy(() => import('./stakeholders/Stakeholders.jsx'))

// Built pages. `route` is the hash route (#/…); each page renders inside the pm-shell.
// Unknown routes fall back to the first page (DX Hub).
export const PAGES = [
  { id: 'dx-hub', title: 'DX Hub', route: '/', component: DxHub },
  { id: 'timeline', title: 'Overall Timeline', route: '/timeline', component: OverallTimeline },
  { id: 'tickets', title: 'Freshdesk Tickets', route: '/tickets', component: FreshdeskTickets },
  { id: 'presales', title: 'Presales', route: '/presales', component: Presales },
  { id: 'change-requests', title: 'Change Requests', route: '/change-requests', component: ChangeRequests },
  { id: 'portfolio-dashboard', title: 'Project Management', route: '/projects', component: PortfolioDashboard },
  { id: 'functions', title: 'Function List', route: '/functions', component: FunctionList },
  { id: 'master-schedule', title: 'Master Schedule', route: '/schedule', component: MasterSchedule },
  { id: 'resources', title: 'Resources', route: '/resources', component: Resources },
  { id: 'daily-progress', title: 'Daily Progress', route: '/daily', component: DailyProgress },
  { id: 'task-board', title: 'Kanban Board', route: '/board', component: TaskBoard },
  { id: 'backlog', title: 'Backlog & Sprint', route: '/backlog', component: Backlog },
  { id: 'assignments', title: 'Assignment & My Tasks', route: '/assignments', component: Assignments },
  { id: 'work-history', title: 'Work History', route: '/work-history', component: WorkHistory },
  { id: 'maintenance', title: 'Maintenance Agreements', route: '/maintenance', component: MaintenanceAgreements },
  { id: 'monthly-report', title: 'Monthly Report', route: '/reports', component: MonthlyReport },
  { id: 'meetings', title: 'Meetings & Notes', route: '/meetings', component: Meetings },
  { id: 'stakeholders', title: 'Stakeholders & Departments', route: '/stakeholders', component: Stakeholders },
]
