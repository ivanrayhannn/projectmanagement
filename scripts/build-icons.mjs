// Builds a small offline subset of the Lucide icon set for the <iconify-icon> element.
// Add a name to ICONS when a screen needs a new icon, then run `npm run icons`.
import { writeFileSync } from 'node:fs'
import { icons as lucide } from '@iconify-json/lucide'
import { getIcons } from '@iconify/utils'

const ICONS = [
  'alarm-clock', 'arrow-right', 'arrow-up-down', 'bell', 'chevron-down', 'circle-check',
  'clipboard-check', 'clock', 'columns-3', 'download', 'file-bar-chart', 'filter',
  'flask-conical', 'folder-kanban', 'folders', 'gantt-chart', 'git-branch', 'globe', 'layers',
  'layout-dashboard', 'list-checks', 'list-tree', 'menu', 'octagon-alert', 'plus', 'radar',
  'search', 'settings', 'shield-alert', 'trending-down', 'triangle-alert', 'user-round',
  'users-round', 'x',
]

const subset = getIcons(lucide, ICONS)
if (!subset) throw new Error('No icons resolved')
const missing = ICONS.filter(name => !subset.icons[name] && !subset.aliases?.[name])
if (missing.length) throw new Error('Unknown Lucide icons: ' + missing.join(', '))

const out = new URL('../src/lib/lucide-subset.json', import.meta.url)
writeFileSync(out, JSON.stringify(subset) + '\n')
console.log(`Wrote ${ICONS.length} icons to src/lib/lucide-subset.json`)
