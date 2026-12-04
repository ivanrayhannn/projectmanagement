import { useEffect, useState } from 'react'

// Hash-based routing (#/route). Front-end only; swap for a real router when pages grow.
export function currentRoute() {
  return window.location.hash.replace(/^#/, '').split('?')[0] || '/'
}

export function useHashRoute() {
  const [route, setRoute] = useState(currentRoute)
  useEffect(() => {
    const onHashChange = () => {
      setRoute(currentRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  return route
}
