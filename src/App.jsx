import { Suspense, useEffect } from 'react'
import PmShell from './components/layout/PmShell.jsx'
import { PAGES } from './pages/index.js'
import { useHashRoute } from './lib/useHashRoute.js'

export default function App() {
  const { route } = useHashRoute()
  const page = PAGES.find(entry => entry.route === route) ?? PAGES[0]
  const Page = page.component

  useEffect(() => {
    document.title = `${page.title} · DX Hub`
    window.scrollTo(0, 0)
  }, [page])

  return (
    <PmShell activeRoute={page.route}>
      <Suspense fallback={<main className="page" aria-busy="true"><p className="sr-only" role="status">Loading {page.title}…</p></main>}>
        <Page />
      </Suspense>
    </PmShell>
  )
}
