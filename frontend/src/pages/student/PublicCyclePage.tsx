import { Link, Navigate, useParams } from 'react-router-dom'
import { CheckCircle2, CircleDashed, LockKeyhole } from 'lucide-react'
import { isProjectReleased, projectCategory, projectReleaseMode } from '@avaliaif/shared'
import { useActor } from '../../contexts/AuthContext.tsx'
import { useAsync } from '../../hooks/useAsync.ts'
import { useLiveCycle } from '../../hooks/useLiveCycle.ts'
import { loadPublicCycleCached } from '../../services/cachedReads.ts'
import { PageHeader } from '../../components/layout/Shell.tsx'
import { Alert, Badge, Card, Spinner, buttonClass } from '../../components/ui/index.tsx'
import { formatDateTime } from '../../utils/format.ts'

/**
 * Página do público geral: qualquer aluno @aluno.ifsc.edu.br que receba o link (ou leia um QR
 * Code) vê os projetos e pode votar, se o servidor liberou. Alunos da turma vão para o painel deles.
 */
const PublicCyclePage = () => {
  const { classId = '', cycleId = '' } = useParams()
  const actor = useActor()
  const data = useAsync(() => loadPublicCycleCached(actor, classId, cycleId), [classId, cycleId, actor.email])
  // Quem já votou em todos os projetos não precisa acompanhar as liberações.
  const missing = data.data?.projects?.some((project) => !data.data?.evaluations?.some((item) => item.projectId === project.id)) ?? false
  const live = useLiveCycle(classId, cycleId, data.data && !data.data.member ? data.data.cycle : undefined, missing)

  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data) {
    return <Alert tone="danger" title="Votação indisponível">Este link só funciona quando o servidor responsável libera a votação para o público geral.</Alert>
  }
  if (data.data.member) return <Navigate to={`/aluno/turmas/${classId}/ciclos/${cycleId}`} replace />
  const { projects, evaluations } = data.data
  const cycle = live.cycle ?? data.data.cycle
  const manual = projectReleaseMode(cycle.settings) === 'manual'
  const voted = new Set(evaluations.map((item) => item.projectId))
  const now = Date.now()
  const open = cycle.status === 'open' && now >= cycle.startAt.toMillis() && now < cycle.endAt.toMillis()

  return (
    <>
      <PageHeader title={cycle.title} subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone="info">Público geral</Badge> Prazo: {formatDateTime(cycle.endAt)}</span>} />
      <div className="mb-6 space-y-3">
        {cycle.description && <Card><p className="whitespace-pre-wrap text-sm">{cycle.description}</p></Card>}
        <Alert tone="info">
          Você foi convidado a avaliar estes projetos como público geral. A participação é opcional, cada projeto recebe no máximo um voto seu, e a equipe não sabe quem avaliou. Você não pode votar no projeto de que participa.
        </Alert>
        {cycle.status === 'editing' && <Alert tone="pending">As avaliações estão pausadas enquanto o servidor ajusta o ciclo.</Alert>}
        {cycle.status === 'open' && now < cycle.startAt.toMillis() && <Alert tone="info">As avaliações abrem em {formatDateTime(cycle.startAt)}.</Alert>}
        {!open && cycle.status !== 'editing' && !(cycle.status === 'open' && now < cycle.startAt.toMillis()) && <Alert tone="neutral">O período de avaliação terminou.</Alert>}
        {manual && open && projects.some((project) => !isProjectReleased(cycle, project.id)) && <Alert tone="info" title="Avaliação liberada a cada apresentação">Cada projeto pode ser avaliado depois que a equipe apresentar e o servidor liberar. {live.liveError ? 'Atualize a página para ver as liberações.' : 'Esta página mostra as liberações sozinha.'}</Alert>}
        <p className="text-sm text-slate-600">Você avaliou <strong>{voted.size}</strong> de {projects.length} projetos.</p>
      </div>
      {/* O layout depende da largura da lista, não do texto: todos os cartões ficam lado a lado ou todos empilhados. */}
      <ul className="@container space-y-3">
        {projects.map((project) => {
          const done = voted.has(project.id)
          const released = isProjectReleased(cycle, project.id)
          return (
            <li key={project.id} className="grid grid-cols-1 gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 @2xl:grid-cols-[minmax(0,1fr)_auto] @2xl:items-center">
              <div className="min-w-0">
                <p className="font-semibold">{project.title}</p>
                <p className="text-sm text-slate-600">{[project.teamName, projectCategory(project)].filter(Boolean).join(' · ')}</p>
                {/* Cópias públicas gravadas antes de 02/12/2026 não têm os nomes. */}
                {(project.memberNames?.length ?? 0) > 0 && <p className="text-sm text-slate-600"><span className="font-medium">Integrantes:</span> {project.memberNames!.join(', ')}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-3 @2xl:justify-end">
                {done || released
                  ? <Badge tone={done ? 'success' : 'neutral'}>{done ? <CheckCircle2 className="size-3.5" aria-hidden /> : <CircleDashed className="size-3.5" aria-hidden />}{done ? 'Avaliado' : 'Não avaliado'}</Badge>
                  : <Badge tone="neutral"><LockKeyhole className="size-3.5" aria-hidden />Aguardando apresentação</Badge>}
                {(done || released) && <Link to={`/aluno/publico/${classId}/${cycleId}/avaliar/${project.id}`} className={buttonClass(done ? 'secondary' : 'primary', 'min-h-9')}>
                  {done ? (open && released && cycle.settings.allowEvaluationEditing ? 'Editar' : 'Ver') : open ? 'Avaliar' : 'Ver'}<span className="sr-only"> {project.title}</span>
                </Link>}
              </div>
            </li>
          )
        })}
      </ul>
      {projects.length === 0 && <Alert tone="info">Nenhum projeto disponível.</Alert>}
    </>
  )
}

export default PublicCyclePage
