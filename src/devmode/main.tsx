import '@fontsource-variable/inter'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { loadFigcraftFromUrl } from './model/loader'
import { createDevModeStore } from './store'
import { StoreProvider } from './store/react'
import { App } from './ui/App'
import './ui/styles.css'
import sampleUrl from '../../design/figcraft/dashboard-mobil/dashboard-mobil.figcraft?url'

const store = createDevModeStore()

// Optional ?file=<url> loads another document; otherwise the bundled sample.
const params = new URLSearchParams(location.search)
const url = params.get('file') ?? sampleUrl
loadFigcraftFromUrl(url, params.get('file') ? undefined : 'dashboard-mobil.figcraft')
  .then((f) => store.getState().loadFile(f))
  .catch((err) => store.getState().setLoadError(err instanceof Error ? err.message : String(err)))

// Exposed for debugging and automated checks.
;(window as unknown as { __devmodeStore: typeof store }).__devmodeStore = store

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider store={store}>
      <App />
    </StoreProvider>
  </StrictMode>,
)
