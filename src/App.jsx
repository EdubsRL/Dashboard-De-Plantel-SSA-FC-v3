import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import AppLayout from './components/layout/AppLayout'
import PageLoader from './components/feedback/PageLoader'
import { useAuth } from './context/AuthContext'
import { PlantelsProvider } from './context/PlantelsContext'
import { PlayersProvider } from './context/PlayersContext'
import { LineupsProvider } from './context/LineupsContext'
import Login, { NoAccess, SetPassword } from './pages/Login'
import { Empty } from './components/ui'
import { Lock } from 'lucide-react'

// Carregamento sob demanda: cada página só é baixada quando acessada.
const pages = {
  dashboard: () => import('./pages/Dashboard'),
  alertas: () => import('./pages/Alertas'),
  calendario: () => import('./pages/Calendario'),
  plantel: () => import('./pages/Plantel'),
  ficha: () => import('./pages/FichaAtleta'),
  escalacao: () => import('./pages/Escalacao'),
  profundidade: () => import('./pages/Profundidade'),
  performance: () => import('./pages/Performance'),
  saude: () => import('./pages/Saude'),
  medico: () => import('./pages/Medico'),
  nutricao: () => import('./pages/Nutricao'),
  recuperacao: () => import('./pages/Recuperacao'),
  psicologia: () => import('./pages/Psicologia'),
  scouting: () => import('./pages/Scouting'),
  relatorios: () => import('./pages/Relatorios'),
  admin: () => import('./pages/Admin'),
}
const P = Object.fromEntries(Object.entries(pages).map(([k, v]) => [k, lazy(v)]))
const AthleteApp = lazy(() => import('./pages/athlete/AthleteApp'))

function usePrefetchPages(enabled) {
  useEffect(() => {
    if (!enabled) return
    const conn = navigator.connection
    if (conn?.saveData || /2g/.test(conn?.effectiveType || '')) return
    const run = () => Object.values(pages).forEach((load) => load().catch(() => {}))
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 2000))
    const id = idle(run, { timeout: 5000 })
    return () => (window.cancelIdleCallback || clearTimeout)(id)
  }, [enabled])
}

/** Bloqueia a rota se o perfil não puder ler o módulo. */
function Guard({ module, children }) {
  const { can } = useAuth()
  if (!can(module)) {
    return <Empty icon={Lock} title="Acesso restrito" text="Seu perfil não tem permissão para este módulo. Fale com o administrador do clube." />
  }
  return children
}

export default function App() {
  const { ready, session, memberships, loadingAccess, isAthleteOnly, needsPassword } = useAuth()
  usePrefetchPages(Boolean(session) && !isAthleteOnly)

  if (!ready || (session && loadingAccess && !memberships.length)) return <div className="p-8"><PageLoader /></div>
  if (!session) return <Login />
  if (needsPassword) return <SetPassword />
  if (!memberships.length) return <NoAccess />

  if (isAthleteOnly) {
    return (
      <Suspense fallback={<div className="p-6"><PageLoader /></div>}>
        <AthleteApp />
      </Suspense>
    )
  }

  const g = (module, el) => <Guard module={module}>{el}</Guard>

  return (
    <PlantelsProvider>
      <PlayersProvider>
        <LineupsProvider>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={g('gestao', <P.dashboard />)} />
              <Route path="alertas" element={g('gestao', <P.alertas />)} />
              <Route path="calendario" element={g('gestao', <P.calendario />)} />
              <Route path="plantel" element={g('gestao', <P.plantel />)} />
              <Route path="atletas/:id" element={g('gestao', <P.ficha />)} />
              <Route path="escalacao" element={g('gestao', <P.escalacao />)} />
              <Route path="profundidade" element={g('gestao', <P.profundidade />)} />
              <Route path="performance" element={g('performance', <P.performance />)} />
              <Route path="saude" element={g('saude', <P.saude />)} />
              <Route path="medico" element={g('medico', <P.medico />)} />
              <Route path="nutricao" element={g('nutricao', <P.nutricao />)} />
              <Route path="recuperacao" element={g('recuperacao', <P.recuperacao />)} />
              <Route path="psicologia" element={g('psicologia', <P.psicologia />)} />
              <Route path="scouting" element={g('scouting', <P.scouting />)} />
              <Route path="relatorios" element={g('gestao', <P.relatorios />)} />
              <Route path="admin" element={g('admin', <P.admin />)} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </LineupsProvider>
      </PlayersProvider>
    </PlantelsProvider>
  )
}
