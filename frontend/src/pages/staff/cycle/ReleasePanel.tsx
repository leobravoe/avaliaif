import { LockKeyhole, Unlock } from 'lucide-react'
import { isProjectReleased, projectReleaseMode } from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useActor } from '../../../contexts/AuthContext.tsx'
import { useAction } from '../../../hooks/useAsync.ts'
import { releaseAllProjects, setProjectRelease } from '../../../services/operations.ts'
import { Alert, Badge, Button, Card } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { formatDateTime } from '../../../utils/format.ts'
import type { CycleContext } from './types.ts'

/**
 * Liberação das avaliações por projeto, conforme as apresentações. Aparece na aba Projetos quando o
 * ciclo usa o modo "por projeto". Cada liberação fica no histórico do ciclo.
 */
const ReleasePanel = ({ context }: { context: CycleContext }) => {
  const { classId, cycleId, cycle, projects, reload } = context
  const actor = useActor()
  const action = useAction()
  if (projectReleaseMode(cycle.settings) !== 'manual') return null

  if (cycle.status !== 'open') {
    return (
      <Alert tone="info" title="Liberação por projeto">
        {cycle.status === 'draft' || cycle.status === 'opening'
          ? 'Ao abrir o ciclo, todos os projetos começam bloqueados. Libere cada um aqui, logo depois da apresentação da equipe.'
          : 'As liberações ficam como estão enquanto o ciclo não está em avaliação.'}
      </Alert>
    )
  }

  const ordered = [...projects].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'pt-BR'))
  const released = ordered.filter((project) => isProjectReleased(cycle, project.id)).length
  const toggle = (projectId: string, title: string, release: boolean) => {
    if (!release && !window.confirm(`Bloquear de novo as avaliações de "${title}"? Quem ainda não enviou não poderá avaliar até você liberar outra vez. O que já foi enviado continua valendo.`)) return
    void action.run(projectId, async () => {
      await setProjectRelease(db, actor, classId, cycleId, projectId, release)
      await reload()
    }, release ? `"${title}" liberado para avaliação.` : `"${title}" bloqueado.`)
  }

  return (
    <Card title={`Liberação das avaliações (${released} de ${ordered.length})`} help={ajudaCiclo.liberacaoPorProjeto} actions={
      <Button variant="secondary" className="min-h-8" busy={action.busy === 'all'} onClick={() => {
        if (!window.confirm('Liberar todos os projetos de uma vez? O ciclo passa a "Todos os projetos" e não volta à liberação por projeto enquanto estiver em avaliação.')) return
        void action.run('all', async () => {
          await releaseAllProjects(db, actor, classId, cycleId)
          await reload()
        }, 'Todos os projetos foram liberados.')
      }}>Liberar todos</Button>
    }>
      <p className="-mt-2 mb-3 text-sm text-slate-600">Libere cada projeto logo depois da apresentação da equipe. Antes disso, os alunos veem o projeto como "Aguardando apresentação" e não conseguem avaliá-lo. A tela dos alunos mostra a liberação sozinha, sem recarregar.</p>
      {action.error && <div className="mb-3"><Alert tone="danger">{action.error}</Alert></div>}
      {action.notice && <div className="mb-3"><Alert tone="success">{action.notice}</Alert></div>}
      <ul className="divide-y divide-slate-100">
        {ordered.map((project) => {
          const at = cycle.releasedProjects?.[project.id]
          const open = isProjectReleased(cycle, project.id)
          return (
            <li key={project.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{project.order ? `${project.order}. ` : ''}{project.title}</p>
                <p className="text-xs text-slate-500">{[project.teamName, open && at ? `liberado em ${formatDateTime(at)}` : null].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex items-center gap-2">
                {open
                  ? <Badge tone="success"><Unlock className="size-3.5" aria-hidden />Liberado</Badge>
                  : <Badge tone="pending"><LockKeyhole className="size-3.5" aria-hidden />Aguardando apresentação</Badge>}
                <Button variant={open ? 'ghost' : 'primary'} className="min-h-8 px-3 text-xs" busy={action.busy === project.id} disabled={action.busy !== null && action.busy !== project.id} onClick={() => toggle(project.id, project.title, !open)}>
                  {open ? 'Bloquear' : 'Liberar'}<span className="sr-only"> {project.title}</span>
                </Button>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export { ReleasePanel }
