import { lazy, Suspense, useEffect, useState } from 'react'
import { getCurrentUser, logout, type AuthUser } from './services/auth'
import { registrarGestionGarantia, type ActuacionInput } from './services/garantias'
import type { EstadoGestion } from './types'
import { CheckCircle2, ClipboardList, History, LayoutDashboard, ListChecks, LogOut, Settings, ShieldCheck, Upload, type LucideIcon } from 'lucide-react'
import type { Status } from './data'
import { Dashboard, Login, Logo, type Nav, type Page } from './pages/pages1'
import { cx } from './ui'
import { canReviewDataQuality, canUploadNominations, hasGlobalAccess, ROLE_LABELS } from './permissions'
import { apiRequest } from './services/api'
const Configuracion=lazy(()=>import('./pages/pages2').then(m=>({default:m.Configuracion})))
const Historial=lazy(()=>import('./pages/pages2').then(m=>({default:m.Historial})))
const Importar=lazy(()=>import('./pages/pages2').then(m=>({default:m.Importar})))
const Garantias=lazy(()=>import('./pages/GuaranteesPage').then(m=>({default:m.Garantias})))
const Detalle=lazy(()=>import('./pages/GuaranteesPage').then(m=>({default:m.Detalle})))
const SupervisionSome=lazy(()=>import('./pages/SupervisionSome'))
const CalidadDatos=lazy(()=>import('./pages/CalidadDatos'))
// Load code on navigation intent, never patient data or background RPCs.
const preloadPage = (page: Page) => {
  const load = page === 'garantias' ? import('./pages/GuaranteesPage')
    : page === 'supervision' ? import('./pages/SupervisionSome')
    : page === 'calidad' ? import('./pages/CalidadDatos')
    : page === 'importar' || page === 'historial' || page === 'configuracion' ? import('./pages/pages2') : null
  if (load) void load.catch(() => {})
}

const MENU: { id: Page; label: string; icon: LucideIcon; title: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, title: 'Dashboard' },
  { id: 'garantias', label: 'Garantías', icon: ListChecks, title: 'Garantías' },
  { id: 'supervision', label: 'Supervisión SOME', icon: ClipboardList, title: 'Supervisión SOME' },
  { id: 'importar', label: 'Importar nómina', icon: Upload, title: 'Importar nómina' },
  { id: 'calidad', label: 'Calidad de datos', icon: ShieldCheck, title: 'Calidad de datos' },
  { id: 'historial', label: 'Historial de importaciones', icon: History, title: 'Historial de importaciones' },
  // Estadísticas permanece temporalmente deshabilitada.
  // { id: 'estadisticas', label: 'Estadísticas', icon: BarChart3, title: 'Estadísticas' },
  { id: 'configuracion', label: 'Gestión de usuarios', icon: Settings, title: 'Gestión de usuarios' },
]

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [authReady, setAuthReady] = useState(false)
  useEffect(() => { getCurrentUser().then(setUser).catch(() => setUser(null)).finally(() => setAuthReady(true)) }, [])
  const [page, setPage] = useState<Page>('dashboard')
  const [sel, setSel] = useState<string | number>(1)
  const [preset, setPreset] = useState<Status[] | undefined>()
  const [gestionPreset, setGestionPreset] = useState<EstadoGestion | undefined>()
  const [pendingPreset, setPendingPreset] = useState(false)
  const [navKey, setNavKey] = useState(0)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  const toast = (m: string) => { setToastMsg(m); setTimeout(() => setToastMsg(null), 2600) }
  const closeSession = async () => { try { await logout(); setUser(null) } catch { toast('No fue posible cerrar la sesión con el servidor. Intente nuevamente.') } }
  const nav: Nav = (p, o) => {
    // Estadísticas permanece bloqueada mientras está temporalmente deshabilitada.
    if (p === 'estadisticas') return
    if (p === 'supervision' && user?.rol !== 'ADMIN' && user?.rol !== 'COORDINADOR_SOME') return
    if (p === 'calidad' && (!user || !canReviewDataQuality(user.rol))) return
    if (p === 'configuracion' && user?.rol !== 'ADMIN') return
    setPage(p); setNavKey((k) => k + 1)
    if (o?.id) setSel(o.id)
    setPreset(o?.estados)
    setGestionPreset(o?.estadoGestion); setPendingPreset(o?.soloPendientes ?? false)
    window.scrollTo({ top: 0 })
  }
  const gestionar = async (id: string | number, input: ActuacionInput) => {
    const result = await registrarGestionGarantia(id, input)
    toast('Gestión registrada correctamente.')
    return result
  }

  if (!authReady) return <div className='grid min-h-screen place-items-center text-sm text-muted'>Verificando sesión…</div>
  if (!user) return <Login onLogin={(authenticatedUser) => { setUser(authenticatedUser); nav('dashboard') }} />
  const globalAccess = hasGlobalAccess(user.rol)

  const active = page === 'detalle' ? 'garantias' : page
  const title = page === 'detalle' ? 'Detalle de garantía' : MENU.find((m) => m.id === page)!.title

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 flex w-[72px] flex-col bg-brand-dark text-white lg:w-64">
        <div className="flex items-center gap-3 px-4 py-5 lg:px-5">
          <Logo light />
          <div className="hidden leading-tight lg:block"><p className="text-sm font-semibold">Monitor de Garantías</p><p className="text-xs text-white/55">GES · Uso interno</p></div>
        </div>
        <nav className="mt-2 flex-1 space-y-1 px-3">
          {MENU.filter((m) => {
            if (m.id === 'importar') return canUploadNominations(user)
            if (m.id === 'configuracion') return user.rol === 'ADMIN'
            if (m.id === 'supervision') return user.rol === 'ADMIN' || user.rol === 'COORDINADOR_SOME'
            if (m.id === 'calidad') return canReviewDataQuality(user.rol)
            return true
          }).map((m) => (
            <button key={m.id} onClick={() => nav(m.id)} onPointerEnter={() => preloadPage(m.id)} onFocus={() => preloadPage(m.id)} title={m.label}
              className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors', active === m.id ? 'bg-white/14 font-medium text-white shadow-[inset_3px_0_0_#7fb3e6]' : 'text-white/65 hover:bg-white/8 hover:text-white')}>
              <m.icon className="size-[18px] shrink-0" /><span className="hidden truncate lg:block">{m.label}</span>
            </button>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/15 text-sm font-semibold uppercase">{user.nombre.slice(0, 2)}</span>
            <div className="hidden min-w-0 leading-tight lg:block"><p className="truncate text-sm font-medium">{user.nombre}</p><p className="text-xs text-white/55">{ROLE_LABELS[user.rol]}</p></div>
          </div>
          <button onClick={() => { void closeSession() }} title="Cerrar sesión" className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/65 hover:bg-white/8 hover:text-white">
            <LogOut className="size-[18px]" /><span className="hidden lg:block">Cerrar sesión</span>
          </button>
        </div>
      </aside>

      <div className="pl-[72px] lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-white/90 px-6 backdrop-blur lg:px-8">
          <h1 className="text-[15px] font-semibold">{title}</h1>
          <div className="flex items-center gap-5">
            <div className="flex items-center gap-2.5 border-l border-line pl-5"><span className="grid size-8 place-items-center rounded-full bg-brand-soft text-xs font-semibold uppercase text-brand">{user.nombre.slice(0, 2)}</span><span className="hidden text-sm font-medium md:block">{user.nombre}</span></div>
          </div>
        </header>

        <main key={navKey} className="mx-auto max-w-[1500px] p-6 lg:p-8">
          <Suspense fallback={<p role="status" className="py-8 text-center text-muted">Cargando sección…</p>}>
          {import.meta.env.VITE_RUNTIME === 'local-emulators' && <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-brand-soft p-3 text-sm"><span>Desarrollo local · datos ficticios · correos desactivados</span>{user.rol === 'ADMIN' && <button className="font-semibold text-brand" onClick={() => { void apiRequest<{data:{simulados:number}}>('/api/local/informes/simular', {method:'POST'}).then(r=>toast(`${r.data.simulados} informes simulados. No se enviaron correos.`)).catch(()=>toast('No se pudo generar la simulación.')) }}>Simular informes</button>}</div>}
          {page === 'dashboard' && <Dashboard nav={nav} isAdmin={globalAccess} />}
          {page === 'garantias' && <Garantias nav={nav} isAdmin={globalAccess} initial={preset} initialGestion={gestionPreset} initialPending={pendingPreset} />}
          {page === 'detalle' && <Detalle id={sel} nav={nav} onGestionar={gestionar} canManage={globalAccess || user.rol === 'PROFESIONAL'} isAdmin={globalAccess} />}
          {page === 'importar' && <Importar nav={nav} toast={toast} />}
          {page === 'historial' && <Historial />}
          {page === 'calidad' && <CalidadDatos role={user.rol} nav={nav} onSessionExpired={() => setUser(null)} />}
          {page === 'supervision' && <SupervisionSome isAdmin={user.rol === 'ADMIN'} isCoordinator={user.rol === 'COORDINADOR_SOME'} nav={nav} onSessionExpired={() => setUser(null)} />}
          {/* Estadísticas sigue temporalmente deshabilitada.
          {page === 'estadisticas' && <Estadisticas />}
          */}
          {page === 'configuracion' && <Configuracion isAdmin={user.rol === 'ADMIN'} toast={toast} />}
          </Suspense>
        </main>
      </div>

      {toastMsg && <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-xl page-in"><CheckCircle2 className="size-4 text-[#7fd6a4]" />{toastMsg}</div>}
    </div>
  )
}

