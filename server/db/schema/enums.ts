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

// Function List (src/data/functions.js): FUNCTION_TYPES, COMPLEXITIES, FUNCTION_STATUS and the doc kinds.
export const functionType = pgEnum('function_type', ['Screen', 'Report', 'Batch', 'Interface'])

export const functionComplexity = pgEnum('function_complexity', ['Low', 'Medium', 'High'])

export const functionStatus = pgEnum('function_status', ['not-started', 'in-progress', 'in-review', 'done'])

export const documentKind = pgEnum('document_kind', ['FSD', 'UISS', 'TSD'])

// Tasks. Status keys are the task board's (src/data/tasks.js TASK_STATUSES); custom workflow
// statuses per project (PRD workflow_statuses) will map onto them. Priority keeps the board's Urgent.
export const taskType = pgEnum('task_type', ['Epic', 'Story', 'Task', 'Sub-task', 'Bug', 'Change Request'])

export const taskStatus = pgEnum('task_status', ['open', 'progress', 'pending', 'done'])

export const taskPriority = pgEnum('task_priority', ['Urgent', 'High', 'Medium', 'Low'])

// Master Schedule (src/data/schedule.js SCHEDULE_PHASES, src/lib/schedule.js DEPENDENCY_TYPES).
export const schedulePhase = pgEnum('schedule_phase', ['Requirement', 'Design', 'Development', 'SIT', 'UAT', 'Go-Live', 'Hypercare'])

// FS: starts after the predecessor finishes. SS: starts with it. FF: finishes with it.
export const dependencyType = pgEnum('dependency_type', ['FS', 'SS', 'FF'])

// Baseline revisions wait for a PM's decision (PRD rule 3).
export const revisionStatus = pgEnum('revision_status', ['Pending', 'Approved', 'Rejected'])

// Issue links, stored once per pair in the direction they read (PRD task_links). The panel shows
// the other side as its inverse: blocks ↔ is blocked by, duplicates ↔ is duplicated by.
export const taskLinkType = pgEnum('task_link_type', ['blocks', 'relates', 'duplicates'])

// What an activity log entry is about (PRD activity_logs).
export const activityEntity = pgEnum('activity_entity', ['project', 'module', 'function', 'task', 'baseline', 'daily_progress', 'board'])

// Where a notification goes (PRD notifications.channel).
export const notificationChannel = pgEnum('notification_channel', ['in-app', 'email'])

// How a person groups the Kanban board into swimlanes (PRD Modul 6: by assignee, module or priority).
export const boardSwimlane = pgEnum('board_swimlane', ['none', 'assignee', 'module', 'priority'])

// FigCraft / Figpulu design files (docs/figcraft-db.md).
// How a design file started: drawn in FigCraft, or imported from a Figma .fig or a .figcraft file.
export const designFileSource = pgEnum('design_file_source', ['created', 'imported_fig', 'imported_figcraft'])

// Why a version exists: a save from the editor, an import, or a restore of an older version.
export const designVersionOrigin = pgEnum('design_version_origin', ['save', 'import', 'restore'])

// What a person a file is shared with may do. The owner is not a share row.
export const fileShareRole = pgEnum('file_share_role', ['editor', 'viewer'])

// Format of an imported source file.
export const importSourceFormat = pgEnum('import_source_format', ['fig', 'figcraft'])

// Outcome of an audited action: done, failed (bad input, wrong password) or refused by access rules.
export const auditResult = pgEnum('audit_result', ['success', 'failure', 'denied'])
