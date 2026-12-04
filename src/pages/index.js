import PortfolioDashboard from './portfolio-dashboard/PortfolioDashboard.jsx'

// Built pages. `route` is the hash route (#/…); each page renders inside the pm-shell.
// Routes that are not here yet (Projects, Schedule, …) fall back to the first page.
export const PAGES = [
  { id: 'portfolio-dashboard', title: 'Project & Portfolio Dashboard', route: '/', component: PortfolioDashboard },
]
