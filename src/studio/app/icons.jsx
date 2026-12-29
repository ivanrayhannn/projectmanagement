// Small line icons from the Studio mockups (14 px grid, currentColor). Decorative: aria-hidden.

const svg = (size, view, children) => (
  <svg width={size} height={size} viewBox={view} aria-hidden="true" focusable="false">
    {children}
  </svg>
)
const line = { fill: 'none', stroke: 'currentColor' }

export const Icon = {
  brand: (s = 16) => svg(s, '0 0 16 16', <><path d="M2 2h12v12H2z" {...line} strokeWidth="1.5" strokeDasharray="3 2" /><path d="M6 6h4v4H6z" fill="currentColor" /></>),
  home: (s = 14) => svg(s, '0 0 14 14', <path d="M1.5 6.5 7 2l5.5 4.5V12.5h-3.5v-3.5h-4v3.5H1.5z" {...line} strokeWidth="1.3" strokeLinejoin="round" />),
  users: (s = 14) => svg(s, '0 0 14 14', <><circle cx="5" cy="4.5" r="2.2" {...line} strokeWidth="1.3" /><path d="M1 12c.4-2.3 2-3.5 4-3.5s3.6 1.2 4 3.5M9.5 2.6a2.2 2.2 0 0 1 0 3.9M11 8.8c1 .5 1.8 1.6 2 3.2" {...line} strokeWidth="1.3" /></>),
  log: (s = 14) => svg(s, '0 0 14 14', <path d="M2.5 1.5h9v11h-9zM5 4.5h4M5 7h4M5 9.5h2.5" {...line} strokeWidth="1.3" />),
  chevron: (s = 10) => svg(s, '0 0 10 10', <path d="M2 3.5 5 6.5 8 3.5" {...line} strokeWidth="1.3" />),
  chevronRight: (s = 10) => svg(s, '0 0 10 10', <path d="M3.5 2 6.5 5l-3 3" {...line} strokeWidth="1.4" />),
  back: (s = 14) => svg(s, '0 0 14 14', <path d="M8.5 3 4.5 7l4 4" {...line} strokeWidth="1.5" />),
  upload: (s = 14) => svg(s, '0 0 14 14', <path d="M7 9V1.5M4 4.5l3-3 3 3M2 10v2.5h10V10" {...line} strokeWidth="1.3" />),
  download: (s = 14) => svg(s, '0 0 14 14', <path d="M7 1.5v7M4 5.5l3 3 3-3M2 10v2.5h10V10" {...line} strokeWidth="1.3" />),
  plus: (s = 14) => svg(s, '0 0 14 14', <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.5" />),
  file: (s = 14) => svg(s, '0 0 14 14', <path d="M3.5 1.5h5l2.5 2.5v8.5h-7.5z" {...line} strokeWidth="1.2" />),
  history: (s = 14) => svg(s, '0 0 14 14', <path d="M2 7a5 5 0 1 0 1.5-3.6M2 1.8v2.4h2.4M7 4.2V7l2 1.4" {...line} strokeWidth="1.3" />),
  copy: (s = 14) => svg(s, '0 0 14 14', <><path d="M4.5 4.5h7v7h-7z" {...line} strokeWidth="1.3" /><path d="M2.5 9.5v-7h7" {...line} strokeWidth="1.3" /></>),
  close: (s = 12) => svg(s, '0 0 12 12', <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" />),
  check: (s = 12) => svg(s, '0 0 12 12', <path d="M2 6.2 4.8 9 10 3.5" {...line} strokeWidth="1.6" />),
  spinner: (s = 12) => svg(s, '0 0 12 12', <circle cx="6" cy="6" r="4.5" {...line} strokeWidth="1.5" strokeDasharray="14 20" />),
  eye: (s = 12) => svg(s, '0 0 14 14', <><path d="M1 7s2.2-4 6-4 6 4 6 4-2.2 4-6 4-6-4-6-4z" {...line} strokeWidth="1.2" /><circle cx="7" cy="7" r="1.8" fill="currentColor" /></>),
  alert: (s = 14) => svg(s, '0 0 14 14', <><circle cx="7" cy="7" r="6" {...line} strokeWidth="1.3" /><path d="M7 3.8v3.8M7 9.6v.6" stroke="currentColor" strokeWidth="1.4" /></>),
  blocked: (s = 14) => svg(s, '0 0 14 14', <><circle cx="7" cy="7" r="6" {...line} strokeWidth="1.3" /><path d="M3 11 11 3" stroke="currentColor" strokeWidth="1.3" /></>),
  more: (s = 14) => svg(s, '0 0 14 14', <><circle cx="3" cy="7" r="1.2" fill="currentColor" /><circle cx="7" cy="7" r="1.2" fill="currentColor" /><circle cx="11" cy="7" r="1.2" fill="currentColor" /></>),
  trash: (s = 14) => svg(s, '0 0 14 14', <path d="M2 3.5h10M5.5 3.5V2h3v1.5M3.5 3.5l.6 9h5.8l.6-9" {...line} strokeWidth="1.3" />),
}
