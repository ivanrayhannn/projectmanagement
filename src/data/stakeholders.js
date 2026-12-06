// Master data (mock): departments and the stakeholders mapped to each department.
// A meeting invites departments; its stakeholder list comes from this mapping.
export const DEPARTMENTS = [
  { id: 'dep-arn-sales', code: 'SOP', name: 'Sales Operations', organisation: 'PT Arunika Finance', head: 'sh-dewi' },
  { id: 'dep-arn-cc', code: 'CC', name: 'Contact Center', organisation: 'PT Arunika Finance', head: 'sh-hendra' },
  { id: 'dep-arn-it', code: 'IT', name: 'IT Application', organisation: 'PT Arunika Finance', head: 'sh-yusuf' },
  { id: 'dep-bm-fin', code: 'FIN', name: 'Finance & Accounting', organisation: 'Bank Mandala', head: 'sh-ratna' },
  { id: 'dep-bm-ops', code: 'OPS', name: 'Branch Operations', organisation: 'Bank Mandala', head: 'sh-agus' },
  { id: 'dep-nr-hr', code: 'HR', name: 'Human Resources', organisation: 'PT Nusantara Retail', head: 'sh-sari' },
  { id: 'dep-int-sec', code: 'SEC', name: 'Information Security', organisation: 'Internal', head: 'sh-fajar' },
  { id: 'dep-int-ito', code: 'ITO', name: 'IT Operations', organisation: 'Internal', head: 'sh-wulan' },
]

export const STAKEHOLDERS = [
  { id: 'sh-dewi', name: 'Dewi Kartika', position: 'Head of Sales Operations', departmentId: 'dep-arn-sales', email: 'dewi.kartika@arunika.example', role: 'Decision maker' },
  { id: 'sh-bimo', name: 'Bimo Santoso', position: 'Sales Ops Analyst', departmentId: 'dep-arn-sales', email: 'bimo.santoso@arunika.example', role: 'Key user' },
  { id: 'sh-hendra', name: 'Hendra Wijaya', position: 'Contact Center Manager', departmentId: 'dep-arn-cc', email: 'hendra.wijaya@arunika.example', role: 'Process owner' },
  { id: 'sh-maya', name: 'Maya Lestari', position: 'Team Leader, Agents', departmentId: 'dep-arn-cc', email: 'maya.lestari@arunika.example', role: 'Key user' },
  { id: 'sh-yusuf', name: 'Yusuf Hakim', position: 'IT Application Lead', departmentId: 'dep-arn-it', email: 'yusuf.hakim@arunika.example', role: 'Technical PIC' },
  { id: 'sh-ratna', name: 'Ratna Puspita', position: 'Finance Controller', departmentId: 'dep-bm-fin', email: 'ratna.puspita@mandala.example', role: 'Decision maker' },
  { id: 'sh-teguh', name: 'Teguh Prasetyo', position: 'GL Accountant', departmentId: 'dep-bm-fin', email: 'teguh.prasetyo@mandala.example', role: 'Key user' },
  { id: 'sh-agus', name: 'Agus Salim', position: 'Branch Operations Head', departmentId: 'dep-bm-ops', email: 'agus.salim@mandala.example', role: 'Process owner' },
  { id: 'sh-sari', name: 'Sari Anggraini', position: 'HR Services Manager', departmentId: 'dep-nr-hr', email: 'sari.anggraini@nusantara.example', role: 'Process owner' },
  { id: 'sh-fajar', name: 'Fajar Nugroho', position: 'Security Lead', departmentId: 'dep-int-sec', email: 'fajar.nugroho@dxhub.example', role: 'Decision maker' },
  { id: 'sh-wulan', name: 'Wulan Sari', position: 'IT Operations Manager', departmentId: 'dep-int-ito', email: 'wulan.sari@dxhub.example', role: 'Process owner' },
]

export const STAKEHOLDER_ROLES = ['Decision maker', 'Process owner', 'Key user', 'Technical PIC', 'Informed']
