import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { DATA_INVALIDATED, DATA_TTL, santiagoDay } from '../services/session-data'

const RefreshContext = createContext(0)
const ActiveContext = createContext(true)
export const useScreenRevision = (enabled = true) => {
  const incoming = useContext(RefreshContext), active = useContext(ActiveContext) && enabled
  const [revision, setRevision] = useState(incoming)
  useLayoutEffect(() => { if (active) setRevision(incoming) }, [incoming, active])
  return revision
}

// Retain results, filters and page only in this session. Inactive screens refresh
// on return, rather than generating unused background clinical queries.
export default function CachedScreen({ name, active, children }: { name: string; active: boolean; children: ReactNode }) {
  const [revision, setRevision] = useState(0)
  const dirty = useRef(false), refreshed = useRef(Date.now()), day = useRef(santiagoDay()), scroll = useRef(0)
  const activeRef = useRef(active); activeRef.current = active
  useEffect(() => {
    const invalidate = () => { dirty.current = true; if (activeRef.current) { dirty.current = false; refreshed.current = Date.now(); day.current = santiagoDay(); setRevision(v => v + 1) } }
    window.addEventListener(DATA_INVALIDATED, invalidate)
    return () => window.removeEventListener(DATA_INVALIDATED, invalidate)
  }, [])
  useLayoutEffect(() => {
    if (!active) return
    if (dirty.current || Date.now() - refreshed.current >= DATA_TTL || day.current !== santiagoDay()) {
      dirty.current = false; refreshed.current = Date.now(); day.current = santiagoDay(); setRevision(v => v + 1)
    }
    const restore = requestAnimationFrame(() => window.scrollTo({ top: scroll.current }))
    const remember = () => { scroll.current = window.scrollY }
    window.addEventListener('scroll', remember, { passive: true })
    return () => { cancelAnimationFrame(restore); window.removeEventListener('scroll', remember) }
  }, [active])
  return <div data-screen={name} hidden={!active}><ActiveContext.Provider value={active}><RefreshContext.Provider value={revision}>{children}</RefreshContext.Provider></ActiveContext.Provider></div>
}
