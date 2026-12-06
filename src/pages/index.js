import DxHub from './dx-hub/DxHub.jsx'
import OverallTimeline from './timeline/OverallTimeline.jsx'
import FreshdeskTickets from './tickets/FreshdeskTickets.jsx'
import Presales from './presales/Presales.jsx'
import ChangeRequests from './change-requests/ChangeRequests.jsx'
import PortfolioDashboard from './portfolio-dashboard/PortfolioDashboard.jsx'
import TaskBoard from './task-board/TaskBoard.jsx'
import Assignments from './assignments/Assignments.jsx'
import WorkHistory from './work-history/WorkHistory.jsx'
import MaintenanceAgreements from './maintenance/MaintenanceAgreements.jsx'
import MonthlyReport from './monthly-report/MonthlyReport.jsx'
import Meetings from './meetings/Meetings.jsx'
import Stakeholders from './stakeholders/Stakeholders.jsx'

// Built pages. `route` is the hash route (#/…); each page renders inside the pm-shell.
// Unknown routes fall back to the first page (DX Hub).
export const PAGES = [
  { id: 'dx-hub', title: 'DX Hub', route: '/', component: DxHub },
  { id: 'timeline', title: 'Overall Timeline', route: '/timeline', component: OverallTimeline },
  { id: 'tickets', title: 'Freshdesk Tickets', route: '/tickets', component: FreshdeskTickets },
  { id: 'presales', title: 'Presales', route: '/presales', component: Presales },
  { id: 'change-requests', title: 'Change Requests', route: '/change-requests', component: ChangeRequests },
  { id: 'portfolio-dashboard', title: 'Project Management', route: '/projects', component: PortfolioDashboard },
  { id: 'task-board', title: 'Ticket & Task Board', route: '/board', component: TaskBoard },
  { id: 'assignments', title: 'Assignment & My Tasks', route: '/assignments', component: Assignments },
  { id: 'work-history', title: 'Work History', route: '/work-history', component: WorkHistory },
  { id: 'maintenance', title: 'Maintenance Agreements', route: '/maintenance', component: MaintenanceAgreements },
  { id: 'monthly-report', title: 'Monthly Report', route: '/reports', component: MonthlyReport },
  { id: 'meetings', title: 'Meetings & Notes', route: '/meetings', component: Meetings },
  { id: 'stakeholders', title: 'Stakeholders & Departments', route: '/stakeholders', component: Stakeholders },
]
