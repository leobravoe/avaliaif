import { useParams } from 'react-router-dom'
import { db } from '../../config/firebase.ts'
import { useActor } from '../../contexts/AuthContext.tsx'
import { useAsync } from '../../hooks/useAsync.ts'
import { useLiveCycle } from '../../hooks/useLiveCycle.ts'
import { getClass, getCycle, listMyAssignments, listMyEvaluations, listStudentProjects } from '../../services/operations.ts'
import { MINUTE, cachedRead } from '../../services/readCache.ts'
import { Alert, Spinner } from '../../components/ui/index.tsx'
import { StudentCycleView } from '../../components/student/StudentCycleView.tsx'
import { studentRoutes } from '../../components/student/nav.tsx'

/**
 * Carrega o necessário para o painel do aluno e para o formulário de avaliação. Turma, projetos e
 * atribuições quase não mudam durante o ciclo: ficam no cache da aba por alguns minutos, e ir do
 * painel ao formulário e voltar custa só as leituras do ciclo e das próprias avaliações (1 + uma
 * por projeto avaliado: 5 na turma fictícia de 30), não as 16 da primeira visita.
 */
const useStudentCycle = (classId: string, cycleId: string) => {
  const actor = useActor()
  return useAsync(async () => {
    const key = `${classId}/${cycleId}/${actor.email}`
    const [turma, cycle, { projects, ownProjectIds }, assignments, evaluations] = await Promise.all([
      cachedRead(`turma/${classId}`, 10 * MINUTE, () => getClass(db, classId)),
      getCycle(db, classId, cycleId),
      cachedRead(`aluno/projetos/${key}`, 10 * MINUTE, () => listStudentProjects(db, actor, classId, cycleId)),
      // Uma dispensa registrada pelo servidor aparece em até 5 minutos (ou ao recarregar a página).
      cachedRead(`aluno/atribuicoes/${key}`, 5 * MINUTE, () => listMyAssignments(db, actor, classId, cycleId)),
      listMyEvaluations(db, actor, classId, cycleId),
    ])
    return { turma, cycle, projects, ownProjectIds, assignments, evaluations }
  }, [classId, cycleId, actor.email])
}

const StudentCyclePage = () => {
  const { classId = '', cycleId = '' } = useParams()
  const data = useStudentCycle(classId, cycleId)
  // Quem já enviou todas as avaliações obrigatórias não precisa acompanhar as liberações.
  const pending = data.data?.assignments.some((item) => item.status === 'pending' && data.data?.evaluations.find((evaluation) => evaluation.id === item.id)?.status !== 'submitted') ?? false
  const { cycle, liveError } = useLiveCycle(classId, cycleId, data.data?.cycle, pending)
  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data || !cycle) return <Alert tone="danger">{data.error ?? 'Ciclo não encontrado.'}</Alert>
  const { turma, projects, ownProjectIds, assignments, evaluations } = data.data
  return <StudentCycleView turma={turma} cycle={cycle} projects={projects} ownProjectIds={ownProjectIds} assignments={assignments} evaluations={evaluations} nav={studentRoutes(classId, cycleId)} liveError={liveError} />
}

export default StudentCyclePage
export { useStudentCycle }
