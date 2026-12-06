import { pgEnum } from 'drizzle-orm/pg-core'

// Enum values use the keys the web app already uses (src/data, src/store), so API responses
// need no mapping. Labels ("On Track", "DX After Order") stay in the UI.

export const globalRole = pgEnum('global_role', ['admin', 'pm', 'member', 'vendor', 'viewer'])

export const companyType = pgEnum('company_type', ['in-house', 'vendor'])

export const projectMethodology = pgEnum('project_methodology', ['Waterfall', 'Agile', 'Hybrid'])

export const projectStatus = pgEnum('project_status', ['on-track', 'at-risk', 'delayed', 'closed'])

// How the work was commissioned; the Portfolio Dashboard groups projects by it.
// after-order: PO received. before-order: started from presales ahead of the PO. cr: approved change request.
export const projectCategory = pgEnum('project_category', ['after-order', 'before-order', 'cr'])

export const projectRole = pgEnum('project_role', ['pm', 'ba', 'dev', 'qa', 'vendor', 'viewer'])
