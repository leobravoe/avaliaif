import { db } from '../../config/firebase.ts'
import { useActor } from '../../contexts/AuthContext.tsx'
import { useAsync } from '../../hooks/useAsync.ts'
import { listCycles, listMyClasses } from '../../services/operations.ts'
import { MINUTE, cachedRead } from '../../services/readCache.ts'
import { Alert, Spinner } from '../../components/ui/index.tsx'
import { StudentHomeView } from '../../components/student/StudentHomeView.tsx'
import { studentRoutes } from '../../components/student/nav.tsx'

const StudentHome = () => {
  const actor = useActor()
  const data = useAsync(async () => {
    // As turmas do aluno mudam pouco; os ciclos (novos, abertos, publicados) são lidos a cada visita.
    const classes = await cachedRead(`aluno/turmas/${actor.email}`, 10 * MINUTE, () => listMyClasses(db, actor))
    return Promise.all(classes.map(async (turma) => ({ turma, cycles: await listCycles(db, turma.id, true) })))
  }, [actor.email])

  if (data.loading) return <Spinner />
  if (data.error) return <Alert tone="danger">{data.error}</Alert>
  return (
    <StudentHomeView
      email={actor.email}
      findClassesTo="/aluno/encontrar-turmas"
      classes={(data.data ?? []).map(({ turma, cycles }) => ({ turma, cycles, nav: (cycleId: string) => studentRoutes(turma.id, cycleId) }))}
    />
  )
}

export default StudentHome
