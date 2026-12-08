import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { Role } from '@avaliaif/shared'
import { useAuth } from './contexts/AuthContext.tsx'
import { Shell } from './components/layout/Shell.tsx'
import { HelpProvider, Spinner } from './components/ui/index.tsx'
import LoginPage from './pages/public/LoginPage.tsx'

const ClassesPage = lazy(() => import('./pages/staff/ClassesPage.tsx'))
const ClassPage = lazy(() => import('./pages/staff/ClassPage.tsx'))
const StaffCyclePage = lazy(() => import('./pages/staff/CyclePage.tsx'))
const StudentScreenPage = lazy(() => import('./pages/staff/cycle/StudentScreen.tsx'))
const StudentHome = lazy(() => import('./pages/student/StudentHome.tsx'))
const StudentCyclePage = lazy(() => import('./pages/student/StudentCyclePage.tsx'))
const EvaluatePage = lazy(() => import('./pages/student/EvaluatePage.tsx'))
const StudentResultsPage = lazy(() => import('./pages/student/StudentResultsPage.tsx'))
const FindClassesPage = lazy(() => import('./pages/student/FindClassesPage.tsx'))
const PublicCyclePage = lazy(() => import('./pages/student/PublicCyclePage.tsx'))
// Validação pública de certificados: sem login e sem o cabeçalho do site.
const ValidatePage = lazy(() => import('./pages/public/ValidatePage.tsx'))
const PublicEvaluatePage = lazy(() => import('./pages/student/EvaluatePage.tsx').then((module) => ({ default: module.PublicEvaluatePage })))

const RequireRole = ({ role, children, bare = false }: { role: Role; children: ReactNode; bare?: boolean }) => {
  const auth = useAuth()
  const location = useLocation()
  if (auth.loading) return <Spinner />
  // Guarda o destino (ex.: link público de votação) para voltar a ele depois do login.
  if (!auth.user) return <Navigate to="/entrar" replace state={{ from: `${location.pathname}${location.search}` }} />
  if (auth.role !== role) return <Navigate to="/" replace />
  // `bare`: sem cabeçalho do site (ex.: tela do aluno dentro de um iframe na visão do servidor).
  if (bare) return <Suspense fallback={<Spinner />}>{children}</Suspense>
  return <Shell><Suspense fallback={<Spinner />}>{children}</Suspense></Shell>
}

const Home = () => {
  const auth = useAuth()
  if (auth.loading) return <Spinner />
  if (!auth.user) return <Navigate to="/entrar" replace />
  return <Navigate to={auth.role === 'staff' ? '/servidor' : '/aluno'} replace />
}

// A ajuda contextual fica acima das rotas: inclusive a tela do aluno em iframe (`bare`) tem o diálogo.
const App = () => (
  <HelpProvider>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/entrar" element={<LoginPage />} />
      <Route path="/validar" element={<Suspense fallback={<Spinner />}><ValidatePage /></Suspense>} />
      <Route path="/servidor" element={<RequireRole role="staff"><ClassesPage /></RequireRole>} />
      {/* O último trecho (:tab) é a aba aberta; sem ele, abre a aba padrão. */}
      <Route path="/servidor/turmas/:classId/:tab?" element={<RequireRole role="staff"><ClassPage /></RequireRole>} />
      <Route path="/servidor/turmas/:classId/ciclos/:cycleId/tela-do-aluno" element={<RequireRole role="staff" bare><StudentScreenPage /></RequireRole>} />
      <Route path="/servidor/turmas/:classId/ciclos/:cycleId/:tab?" element={<RequireRole role="staff"><StaffCyclePage /></RequireRole>} />
      <Route path="/aluno" element={<RequireRole role="student"><StudentHome /></RequireRole>} />
      <Route path="/aluno/encontrar-turmas" element={<RequireRole role="student"><FindClassesPage /></RequireRole>} />
      <Route path="/aluno/turmas/:classId/ciclos/:cycleId" element={<RequireRole role="student"><StudentCyclePage /></RequireRole>} />
      <Route path="/aluno/turmas/:classId/ciclos/:cycleId/avaliar/:projectId" element={<RequireRole role="student"><EvaluatePage /></RequireRole>} />
      <Route path="/aluno/turmas/:classId/ciclos/:cycleId/resultados/:tab?" element={<RequireRole role="student"><StudentResultsPage /></RequireRole>} />
      <Route path="/aluno/publico/:classId/:cycleId" element={<RequireRole role="student"><PublicCyclePage /></RequireRole>} />
      <Route path="/aluno/publico/:classId/:cycleId/avaliar/:projectId" element={<RequireRole role="student"><PublicEvaluatePage /></RequireRole>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </HelpProvider>
)

export default App
