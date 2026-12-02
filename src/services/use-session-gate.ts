import { useEffect, useRef, useState } from 'react'
import { getCurrentUser, type AuthUser } from './auth'
import { AUTH_TTL, DATA_INVALIDATED, SESSION_RECHECK, SESSION_REJECTED, notify, santiagoDay } from './session-data'

export default function useSessionGate(user: AuthUser | null, update: (user: AuthUser | null) => void) {
  const [blocked, setBlocked] = useState(false), [error, setError] = useState(false)
  const current = useRef(user), setter = useRef(update), retry = useRef(() => {})
  current.current = user; setter.current = update
  useEffect(() => {
    let retryAfter = 0
    let alive = true, checking = false, failed = false, validUntil = Date.now() + AUTH_TTL, day = santiagoDay()
    const rejected = () => { validUntil = 0; setter.current(null) }
    const expired = () => { const until = Date.parse(current.current?.expiresAt ?? ''); return !Number.isFinite(until) || Date.now() >= until };
    const verify = async (force = false) => {
      if (!current.current || checking || !alive) return
      checking = true; failed = false; if (force || expired()) setBlocked(true); setError(false)
      try {
        const fresh = await getCurrentUser()
        if (!alive) return
        setter.current(fresh); validUntil = Date.now() + AUTH_TTL; setBlocked(false)
      } catch { if (alive) { failed = true; retryAfter = Date.now() + 10000; if (force || expired() || Date.now() >= validUntil) setBlocked(true); setError(true) } }
      finally { checking = false }
    }
    retry.current = () => { void verify() }
    const focus = () => { if (document.visibilityState !== 'hidden') void verify() }
    const recheck = () => { setBlocked(true); void verify(true) }
    const visibility = () => { if (document.visibilityState !== 'hidden') focus() }
    const tick = () => {
      if (!current.current || document.visibilityState === 'hidden') return
      if (day !== santiagoDay()) { day = santiagoDay(); notify(DATA_INVALIDATED) }
      if (expired()) { setBlocked(true); if (!failed) void verify(true) }
      else if (Date.now() >= validUntil && (!failed || Date.now() >= retryAfter)) void verify()
    }
    window.addEventListener(SESSION_REJECTED, rejected); window.addEventListener(SESSION_RECHECK, recheck)
    window.addEventListener('focus', focus); document.addEventListener('visibilitychange', visibility)
    const timer = window.setInterval(tick, 1000)
    setBlocked(false); setError(false)
    return () => { alive = false; clearInterval(timer); window.removeEventListener(SESSION_REJECTED, rejected); window.removeEventListener(SESSION_RECHECK, recheck); window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', visibility) }
  }, [user?.id])
  return { blocked, error, retry: () => retry.current() }
}
