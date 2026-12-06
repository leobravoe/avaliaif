import { CheckCircle2, ChevronDown, CircleDashed, LockKeyhole, MinusCircle, PencilLine } from 'lucide-react'
import { type ClassDoc, type CycleDoc, type PublicProjectDoc, isProjectReleased, projectCategory, projectReleaseMode } from '@avaliaif/shared'
import type { Timestamp } from 'firebase/firestore'
import { PageHeader } from '../layout/Shell.tsx'
import { Alert, Badge, Card, ProgressBar, buttonClass, type Tone } from '../ui/index.tsx'
import { formatDateTime } from '../../utils/format.ts'
import { pendingSubmission } from '../../utils/localDraft.ts'
import { StudentLink, crumbTo, type StudentNav } from './nav.tsx'
import { EvaluationGuide, ResultsGuide } from './StudentGuides.tsx'

interface StudentCycleViewProps {
  turma: ClassDoc<Timestamp>
  cycle: CycleDoc<Timestamp>
  /** Cópia dos projetos, sem e-mails dos integrantes (SEG-03). */
  projects: Array<PublicProjectDoc<Timestamp> & { id: string }>
  /** Projetos de que o aluno participa. */
  ownProjectIds: string[]
  /** Atribuições do aluno (id, projeto e situação). */
  assignments: Array<{ id: string; projectId: string; status: 'pending' | 'waived' }>
  /** Avaliações do aluno, pelo id da atribuição. */
  evaluations: Array<{ id: string; status: 'draft' | 'submitted'; updatedAt?: { toMillis: () => number } }>
  nav: StudentNav
  /** A atualização automática da liberação falhou: o aluno precisa recarregar a página. */
  liveError?: boolean
}

/** Painel do ciclo como o aluno o vê: progresso, prazo, projetos e acesso aos resultados. */
const StudentCycleView = ({ turma, cycle, projects, ownProjectIds, assignments, evaluations, nav, liveError = false }: StudentCycleViewProps) => {
  const byProject = new Map(assignments.map((item) => [item.projectId, item]))
  const evaluationOf = new Map(evaluations.map((item) => [item.id, item]))
  const required = assignments.filter((item) => item.status === 'pending')
  const done = required.filter((item) => evaluationOf.get(item.id)?.status === 'submitted').length
  const remaining = required.length - done
  const manual = projectReleaseMode(cycle.settings) === 'manual'
  const waiting = required.filter((item) => evaluationOf.get(item.id)?.status !== 'submitted' && !isProjectReleased(cycle, item.projectId)).length
  const now = Date.now()
  const accepting = cycle.status === 'open' && now >= cycle.startAt.toMillis() && now < cycle.endAt.toMillis()
  const published = cycle.status === 'published' || (cycle.status === 'archived' && Boolean(cycle.activePublicationId))
  const guideOpen = remaining > 0 && !published && cycle.status !== 'archived'

  return (
    <>
      <PageHeader crumbs={[crumbTo(nav, 'Minhas turmas', { screen: 'home' }), { label: turma.name }]} title={turma.name} subtitle={cycle.title} />
      {cycle.description && <Card className="mb-6" title="Orientações"><p className="whitespace-pre-wrap text-sm">{cycle.description}</p></Card>}
      {/* Aberto enquanto há o que avaliar; depois fica recolhido para não empurrar a lista. */}
      <details open={guideOpen} className="group mb-6 rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-xl p-4 [&::-webkit-details-marker]:hidden text-lg font-semibold sm:px-6">
          Como avaliar
          <ChevronDown className="size-5 text-slate-500 transition group-open:rotate-180" aria-hidden />
        </summary>
        <div className="px-4 pb-4 sm:px-6 sm:pb-6"><EvaluationGuide cycle={cycle} /></div>
      </details>
      <Card className="mb-6" title="Seu progresso">
        <div className="flex flex-wrap items-end gap-6">
          <p className="text-3xl font-bold tabular-nums">{done} de {required.length}</p>
          <p className="text-3xl font-bold tabular-nums text-brand-700">{required.length ? Math.round((done / required.length) * 100) : 100}%</p>
        </div>
        <div className="mt-3"><ProgressBar value={required.length ? (done / required.length) * 100 : 100} label="Progresso das suas avaliações" /></div>
        <p className="mt-2 text-sm text-slate-600">
          {remaining > 0 ? `Falta avaliar ${remaining} projeto${remaining > 1 ? 's' : ''} para concluir sua participação.` : 'Você concluiu todas as avaliações obrigatórias.'}
          {waiting > 0 && ` ${waiting === remaining ? (waiting > 1 ? 'Todos aguardam' : 'Ele aguarda') : `${waiting} ${waiting > 1 ? 'aguardam' : 'aguarda'}`} a apresentação da equipe.`}
          {' '}Prazo: {formatDateTime(cycle.endAt)}.
        </p>
        {manual && cycle.status === 'open' && waiting > 0 && <div className="mt-3"><Alert tone="info" title="Avaliação liberada a cada apresentação">Cada projeto pode ser avaliado depois que a equipe apresentar e o servidor liberar. {liveError ? 'Atualize a página para ver as liberações.' : 'Esta página mostra as liberações sozinha, sem precisar recarregar.'}</Alert></div>}
        {cycle.status === 'editing' && <div className="mt-3"><Alert tone="pending" title="Avaliações pausadas">O servidor está ajustando este ciclo. O que você já salvou está preservado; as avaliações voltam a ser aceitas quando ele reabrir.</Alert></div>}
        {cycle.status === 'open' && now < cycle.startAt.toMillis() && <div className="mt-3"><Alert tone="info">As avaliações abrem em {formatDateTime(cycle.startAt)}.</Alert></div>}
        {cycle.status === 'open' && now >= cycle.endAt.toMillis() && <div className="mt-3"><Alert tone="pending">O prazo terminou. Converse com o servidor responsável se houver pendências.</Alert></div>}
      </Card>
      {/* O layout depende da largura da lista, não do texto: todos os cartões ficam lado a lado ou todos empilhados. */}
      <ul className="@container space-y-3">
        {projects.map((project) => {
          const assignment = byProject.get(project.id)
          const evaluation = assignment ? evaluationOf.get(assignment.id) : undefined
          const own = ownProjectIds.includes(project.id)
          const released = isProjectReleased(cycle, project.id)
          let status: { label: string; tone: Tone; icon: typeof MinusCircle } = { label: 'Não atribuído', tone: 'neutral', icon: MinusCircle }
          if (own && !assignment) status = { label: 'Seu projeto — avaliação dispensada', tone: 'neutral', icon: MinusCircle }
          else if (assignment?.status === 'waived') status = { label: 'Avaliação dispensada', tone: 'neutral', icon: MinusCircle }
          else if (evaluation?.status === 'submitted') status = { label: 'Avaliação concluída', tone: 'success', icon: CheckCircle2 }
          else if (evaluation) status = { label: 'Rascunho — ainda não conta', tone: 'pending', icon: PencilLine }
          else if (assignment && !released) status = { label: evaluation ? 'Rascunho — aguardando apresentação' : 'Aguardando apresentação', tone: 'neutral', icon: LockKeyhole }
          else if (assignment) status = { label: 'Avaliação pendente', tone: 'pending', icon: CircleDashed }
          // Envio que não chegou ao servidor (sem rede ou sem cota): as respostas estão neste navegador.
          if (assignment?.status === 'pending' && pendingSubmission(assignment.id, evaluation?.updatedAt?.toMillis() ?? 0) !== null) {
            status = { label: 'Envio não concluído — envie de novo', tone: 'danger', icon: CircleDashed }
          }
          const Icon = status.icon
          return (
            <li key={project.id} className="grid grid-cols-1 gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center">
              <div className="min-w-0">
                <p className="font-semibold">{project.title}</p>
                <p className="text-sm text-slate-600">{[project.teamName, projectCategory(project)].filter(Boolean).join(' · ')}</p>
                {project.memberNames?.length ? <p className="text-sm text-slate-600"><span className="font-medium">Integrantes:</span> {project.memberNames.join(', ')}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-3 @2xl:justify-end">
                <Badge tone={status.tone}><Icon className="size-3.5" aria-hidden />{status.label}</Badge>
                {assignment?.status === 'pending' && (released || evaluation) && (
                  <StudentLink nav={nav} target={{ screen: 'evaluate', projectId: project.id }} className={buttonClass(evaluation?.status === 'submitted' ? 'secondary' : 'primary', 'min-h-9')}>
                    {evaluation?.status === 'submitted' ? (accepting && released && cycle.settings.allowEvaluationEditing ? 'Editar' : 'Ver') : accepting && released ? 'Avaliar' : 'Ver'}
                    <span className="sr-only"> {project.title}</span>
                  </StudentLink>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <Card className="mt-6" title="Resultados da avaliação">
        {published
          ? <StudentLink nav={nav} target={{ screen: 'results' }} className={buttonClass()}>Ver resultados publicados</StudentLink>
          : <p className="text-sm text-slate-600">As notas estarão disponíveis após a conclusão das avaliações e a publicação pelo servidor.</p>}
        <h3 className="mb-3 mt-6 border-t border-slate-100 pt-4 font-semibold">{published ? 'Como conferir os resultados' : 'Quando os resultados forem publicados'}</h3>
        <ResultsGuide cycle={cycle} published={published} />
      </Card>
    </>
  )
}

export { StudentCycleView }
