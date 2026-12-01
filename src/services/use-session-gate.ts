import { useEffect, useRef, useState } from 'react'
import { getCurrentUser, type AuthUser } from './auth'
import { AUTH_TTL, DATA_INVALIDATED, SESSION_RECHECK, SESSION_REJECTED, notify, santiagoDay } from './session-data'

export default function useSessionGate(user: AuthUser | null, update: (user: AuthUser | null) => void) {
  const [blocked, setBlocked] = useState(false), [error, setError] = useState(false)
  const current = useRef(user), setter = useRef(update), retry = useRef(() => {})
  current.current = user; setter.current = update
  useEffect(() => {
    let alive = true, checking = false, failed = false, validUntil = Date.now() + AUTH_TTL, day = santiagoDay()
    const rejected = () => { validUntil = 0; setter.current(null) }
    const verify = async () => {
      if (!current.current || checking || !alive) return
      checking = true; failed = false; setBlocked(true); setError(false)
      try {
        const fresh = await getCurrentUser()
        if (!alive) return
        setter.current(fresh); validUntil = Date.now() + AUTH_TTL; setBlocked(false)
      } catch { if (alive) { failed = true; setBlocked(true); setError(true) } }
      finally { checking = false }
    }
    retry.current = () => { void verify() }
    const focus = () => { if (document.visibilityState !== 'hidden') void verify() }
    const visibility = () => { if (document.visibilityState === 'hidden') setBlocked(true); else focus() }
    const tick = () => {
      if (!current.current || document.visibilityState === 'hidden') return
      if (day !== santiagoDay()) { day = santiagoDay(); notify(DATA_INVALIDATED) }
      if (Date.now() >= validUntil && !failed) void verify()
    }
    window.addEventListener(SESSION_REJECTED, rejected); window.addEventListener(SESSION_RECHECK, focus)
    window.addEventListener('focus', focus); document.addEventListener('visibilitychange', visibility)
    const timer = window.setInterval(tick, 1000)
    setBlocked(false); setError(false)
    return () => { alive = false; clearInterval(timer); window.removeEventListener(SESSION_REJECTED, rejected); window.removeEventListener(SESSION_RECHECK, focus); window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', visibility) }
  }, [user?.id])
  return { blocked, error, retry: () => retry.current() }
}
