// Presales pipeline (mock). Opportunities that start work before the PO become "DX Before Order" projects.
export const PRESALES_STAGES = [
  { id: 'discovery', label: 'Discovery' },
  { id: 'proposal', label: 'Proposal' },
  { id: 'negotiation', label: 'Negotiation' },
  { id: 'order-confirmed', label: 'Order confirmed' },
]

export const PRESALES = [
  { id: 'PS-043', title: 'Warehouse mobile scanner', client: 'PT Nusantara Retail', stage: 'discovery', mandays: 60, value: 'Rp 640 jt', owner: 'jundi', updated: '2026-11-24' },
  { id: 'PS-044', title: 'e-Procurement integration', client: 'PT Kemitraan Energi', stage: 'discovery', mandays: 95, value: 'Rp 1,1 M', owner: 'rangga', updated: '2026-11-23' },
  { id: 'PS-041', title: 'Fleet tracking portal phase 2', client: 'PT Sinar Logistik', stage: 'proposal', mandays: 120, value: 'Rp 1,45 M', owner: 'jundi', updated: '2026-11-25' },
  { id: 'PS-036', title: 'Vendor EDI Gateway', client: 'Bank Mandala', stage: 'negotiation', mandays: 180, value: 'Rp 2,3 M', owner: 'rangga', updated: '2026-11-22', projectId: 'edi' },
  { id: 'PS-038', title: 'Data Warehouse Consolidation', client: 'Grup Sentosa', stage: 'negotiation', mandays: 240, value: 'Rp 3,2 M', owner: 'rangga', updated: '2026-11-19', projectId: 'datawh' },
  { id: 'PS-030', title: 'CRM Revamp Phase 2', client: 'PT Arunika Finance', stage: 'order-confirmed', mandays: 210, value: 'Rp 2,8 M', owner: 'rangga', updated: '2026-05-28', projectId: 'crm' },
]
