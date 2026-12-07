// Builds a small offline subset of the Lucide icon set for the <iconify-icon> element.
// Add a name to ICONS when a screen needs a new icon, then run `npm run icons`.
import { writeFileSync } from 'node:fs'
import { icons as lucide } from '@iconify-json/lucide'
import { getIcons } from '@iconify/utils'

const ICONS = [
  'alarm-clock', 'arrow-down', 'arrow-right', 'arrow-up', 'arrow-up-down', 'arrow-up-right', 'badge-check', 'bell',
  'briefcase-business', 'calendar', 'calendar-range', 'chevron-down', 'chevron-right', 'list-tree', 'circle-check',
  'circle-pause', 'clock', 'columns-3', 'download', 'file-badge', 'file-diff', 'file-spreadsheet',
  'file-text', 'folder', 'folder-kanban', 'folders', 'gauge', 'globe', 'history', 'hourglass',
  'info', 'layout-dashboard', 'link', 'list-checks', 'menu', 'octagon-alert', 'plus', 'radar',
  'rotate-ccw', 'search', 'filter', 'ticket', 'trending-down', 'trending-up', 'triangle-alert', 'upload', 'user-check',
  'user-round', 'users-round', 'workflow', 'x',
  'building-2', 'calendar-clock', 'contact-round', 'image', 'mail', 'map-pin', 'maximize-2',
  'notebook-pen', 'pencil', 'arrow-left', 'check', 'square-check', 'trash-2', 'video',
  'chart-gantt', 'diamond', 'calendar-days', 'route', 'bug', 'paperclip', 'message-square', 'zap', 'bold', 'italic', 'list', 'list-ordered', 'grip-vertical', 'play', 'arrow-right-left', 'arrow-up-to-line', 'arrow-down-to-line', 'code', 'eye', 'lock', 'circle', 'chevron-up',
  'user-round-plus', 'user-round-x', 'user-round-check',
]

const subset = getIcons(lucide, ICONS)
if (!subset) throw new Error('No icons resolved')
const missing = ICONS.filter(name => !subset.icons[name] && !subset.aliases?.[name])
if (missing.length) throw new Error('Unknown Lucide icons: ' + missing.join(', '))

const out = new URL('../src/lib/lucide-subset.json', import.meta.url)
writeFileSync(out, JSON.stringify(subset) + '\n')
console.log(`Wrote ${ICONS.length} icons to src/lib/lucide-subset.json`)
