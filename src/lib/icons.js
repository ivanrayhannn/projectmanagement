// Registers the offline Lucide subset so <iconify-icon> never calls the Iconify API.
// Regenerate the subset with `npm run icons` after adding names in scripts/build-icons.mjs.
import 'iconify-icon'
import { addCollection } from 'iconify-icon'
import lucideSubset from './lucide-subset.json'

addCollection(lucideSubset)
