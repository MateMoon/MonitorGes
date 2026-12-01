import { useScreenRevision } from '../components/CachedScreen'
import { useEffect, useId, useState } from 'react'
import {
  AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Clock, Eye, EyeOff, FileSpreadsheet, Loader2, Lock, Search, ShieldCheck, User, X, CircleSlash, Timer,
} from 'lucide-react'
import { STATUS, STATUS_ORDER, fmt, rutFull, type Status } from '../data'
import { login as authenticate, type AuthUser } from '../services/auth'

import { getDashboard } from '../services/dashboard'
import type { Garantia, GarantiaSeguimiento, EstadoGestion } from '../types'
import { MANAGEMENT, MANAGEMENT_ORDER, managementPreset } from '../management'
import { Btn, Card, CardHeader, Days, Empty, StatusBadge, Th, cx, inputCls, tdCls } from '../ui'

export type Page = 'dashboard' | 'garantias' | 'detalle' | 'importar' | 'historial' | 'estadisticas' | 'configuracion' | 'supervision' | 'calidad'
export type Nav = (p: Page, o?: { id?: string | number; preview?: GarantiaSeguimiento; estados?: Status[]; estadoGestion?: EstadoGestion; soloPendientes?: boolean }) => void

export function Logo({ light, size = 36 }: { light?: boolean; size?: number }) {
  return (
    <div className={cx('grid place-items-center rounded-lg', light ? 'bg-white/10 text-white ring-1 ring-white/20' : 'bg-brand text-white')} style={{ width: size, height: size }}>
      <ShieldCheck style={{ width: size * 0.55, height: size * 0.55 }} />
    </div>
  )
}

/* ---------------- LOGIN ---------------- */
export function Login({ onLogin }: { onLogin: (user: AuthUser) => void }) {
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const passwordId = useId()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try { onLogin(await authenticate(u.trim(), p)) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No fue posible iniciar sesión.') }
    finally { setLoading(false) }
  }

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-brand-dark p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '44px 44px' }} />
        <div className="relative flex items-center gap-3"><Logo light size={40} /><div className="leading-tight"><p className="text-sm font-semibold">Servicio de Salud</p><p className="text-xs text-white/60">Unidad de Gestión GES</p></div></div>
        <div className="relative max-w-md"><h2 className="text-3xl font-semibold leading-snug">Seguimiento operacional de garantías explícitas en salud.</h2><p className="mt-4 text-white/70">Ingrese con su cuenta institucional autorizada.</p></div>
        <p className="relative text-xs text-white/50">Monitor de Garantías GES</p>
      </div>
      <div className="flex items-center justify-center p-8">
        <form onSubmit={submit} className="w-full max-w-sm page-in">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><Logo /><span className="font-semibold">Servicio de Salud</span></div>
          <h1 className="text-2xl font-semibold">Monitor de Garantías GES</h1><p className="mt-1.5 text-sm text-muted">Ingrese con su usuario o correo institucional.</p>
          {error && <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-lg border border-[#f1b9b4] bg-[#fbe7e5] px-3.5 py-3 text-sm text-[#a12a22]"><AlertCircle className="mt-0.5 size-4 shrink-0" /><span>{error}</span></div>}
          <div className="mt-6 space-y-4">
            <label className="block"><span className="mb-1.5 block text-sm font-medium">Usuario o correo electrónico</span><div className="relative"><User aria-hidden="true" className="absolute left-3 top-2.5 size-4 text-muted" /><input required type="text" maxLength={254} autoComplete="username" autoCapitalize="none" spellCheck={false} className={cx(inputCls, 'pl-9')} value={u} onChange={(e) => setU(e.target.value)} placeholder="nombre.apellido o correo@institucion.cl" autoFocus /></div></label>
            <div>
              <label htmlFor={passwordId} className="mb-1.5 block text-sm font-medium">Contraseña</label>
              <div className="relative">
                <Lock aria-hidden="true" className="absolute left-3 top-2.5 size-4 text-muted" />
                <input id={passwordId} required type={showPassword ? 'text' : 'password'} autoComplete="current-password" className={cx(inputCls, 'pl-9 pr-11')} value={p} onChange={(e) => setP(e.target.value)} placeholder="Contraseña" />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-controls={passwordId} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-muted hover:text-brand focus-visible:outline-2 focus-visible:outline-brand">
                  {showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
                </button>
              </div>
            </div>
          </div>
          <Btn type="submit" variant="primary" className="mt-6 w-full py-2.5" disabled={loading}>{loading ? <><Loader2 className="size-4 animate-spin" />Verificando…</> : 'Ingresar'}</Btn>
          <p className="mt-8 flex items-center gap-1.5 text-xs text-muted"><Lock className="size-3" />El acceso se valida en el servidor.</p>
        </form>
      </div>
    </div>
  )
}

/* ---------------- TABLA REUTILIZABLE ---------------- */
function RowBar({ s }: { s: Status }) {
  return <td className="w-1 p-0"><div className={cx('h-full min-h-[48px] w-1', STATUS[s].dot)} /></td>
}

/* ---------------- DASHBOARD ---------------- */
export function Dashboard({ nav, isAdmin = false }: { nav: Nav; isAdmin?: boolean }) {
  const screenRevision = useScreenRevision()
  const [dashboard, setDashboard] = useState<Awaited<ReturnType<typeof getDashboard>> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError(null)
    getDashboard(controller.signal).then(value => { if (!controller.signal.aborted) setDashboard(value) }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'No fue posible cargar el dashboard.')
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [screenRevision])
  const urgentes = dashboard?.garantiasUrgentes ?? []
  return (
    <div className="page-in space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-2xl font-semibold">Resumen de garantías</h2>
          <p className="mt-1 text-sm text-muted">{isAdmin ? 'Vista general de todas las garantías.' : 'Resumen de las garantías que coinciden con sus reglas de asignación.'}</p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><Clock className="size-3.5" />Última actualización de nómina: <span className="font-medium text-ink">{dashboard?.ultimaImportacion ? new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(dashboard.ultimaImportacion.fechaImportacion)) : loading ? 'Cargando…' : 'Sin importaciones registradas'}</span></p>
        </div>
        <Btn variant="primary" onClick={() => nav('importar')}><FileSpreadsheet className="size-4" />Importar nómina</Btn>
      </div>

      <p className="text-xs font-semibold uppercase tracking-wider text-muted">Plazo restante · garantías no cumplidas</p>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
        {STATUS_ORDER.map((s) => (
          <button key={s} onClick={() => nav('garantias', { estados: [s], soloPendientes: true })}
            className={cx('group rounded-xl border border-line border-t-4 bg-white p-5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition hover:-translate-y-0.5 hover:shadow-md', STATUS[s].card, s === 'normal' && 'col-span-1')}>
            <div className="flex items-center justify-between">
              <StatusBadge s={s} />
              <ArrowRight className="size-4 text-muted opacity-0 transition group-hover:opacity-100" />
            </div>
            <p className="tnum mt-4 text-4xl font-semibold tracking-tight">{loading || error ? '—' : dashboard?.conteosPorEstado[s] ?? 0}</p>
            <p className="mt-1 text-sm text-muted">garantías · {STATUS[s].range}</p>
          </button>
        ))}
      </div>

      <section aria-label="Seguimiento de gestión" className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">Seguimiento de gestión · todas las garantías</h3>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {MANAGEMENT_ORDER.map((state) => <button key={state} onClick={() => nav('garantias', managementPreset(state))} className="rounded-xl border border-line bg-white px-5 py-3.5 text-left transition hover:bg-canvas">
            <span className={cx('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset', MANAGEMENT[state].badge)}>{MANAGEMENT[state].label}</span>
            <p className="tnum mt-2 text-2xl font-semibold">{loading || error ? '—' : dashboard?.conteosPorGestion[state]}</p>
            <p className="mt-1 text-xs text-muted">{MANAGEMENT[state].desc}</p>
          </button>)}
        </div>
      </section>
      <div className="grid grid-cols-1 gap-6">
        <Card className="overflow-hidden">
          <CardHeader title="Requieren atención" sub="Garantías no cumplidas: vencidas o con fecha límite dentro de los próximos 7 días"
            right={<Btn variant="ghost" onClick={() => nav('garantias', { estados: ['vencida', 'critica'], soloPendientes: true })}>Ver todas<ChevronRight className="size-4" /></Btn>} />
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className="w-1 bg-[#f8f9fb] p-0" /><Th>Estado</Th><Th>RUT</Th><Th>Paciente</Th><Th>Problema de salud</Th><Th>Garantía</Th><Th>Responsable</Th><Th>Fecha límite</Th><Th>Días restantes</Th></tr></thead>
              <tbody className="divide-y divide-line">
                {loading ? <tr><td colSpan={9} className={`${tdCls} py-8 text-center text-muted`}>Cargando garantías…</td></tr> : error ? <tr><td colSpan={9} className={`${tdCls} py-8 text-center text-[#a12a22]`}>No se pudo cargar el dashboard: {error}</td></tr> : urgentes.length === 0 ? <tr><td colSpan={9} className={`${tdCls} py-8 text-center text-muted`}>No hay garantías que requieran atención.</td></tr> : urgentes.map((g) => (
                  <tr key={g.id} onClick={() => nav('detalle', { id: g.id })}
                    className={cx('cursor-pointer transition-colors', g.estado === 'critica' ? 'bg-[#fff7f6] hover:bg-[#fdeeec]' : 'hover:bg-canvas')}>
                    <RowBar s={g.estado} />
                    <td className={tdCls}><StatusBadge s={g.estado} short /></td>
                    <td className={cx(tdCls, 'font-mono text-[13px]')}>{rutFull(g)}</td>
                    <td className={cx(tdCls, 'font-medium')}>{g.nombre}</td>
                    <td className={tdCls}>{g.problema}</td>
                    <td className={tdCls}>{g.garantia}</td>
                    <td className={tdCls}>{g.responsable}</td>
                    <td className={cx(tdCls, 'tnum')}>{fmt(g.limite)}</td>
                    <td className={tdCls}><Days d={g.dias} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

      </div>
    </div>
  )
}

/* ---------------- GARANTÍAS ---------------- */
