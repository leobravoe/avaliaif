import { db } from '../../../config/firebase.ts'
import { useAsync } from '../../../hooks/useAsync.ts'
import { listAuditLogs } from '../../../services/operations.ts'
import { Alert, Card, Spinner } from '../../../components/ui/index.tsx'
import { formatDateTime } from '../../../utils/format.ts'
import type { CycleContext } from './types.ts'

const actionLabels: Record<string, string> = {
  'cycle.open': 'Ciclo aberto',
  'cycle.extend': 'Prazo prorrogado',
  'cycle.close': 'Ciclo encerrado',
  'cycle.reopen': 'Ciclo reaberto',
  'cycle.publish': 'Resultados publicados',
  'cycle.republish': 'Resultados republicados',
  'cycle.revoke': 'Publicação revogada',
  'cycle.archive': 'Ciclo arquivado',
  'cycle.relax': 'Encerramento com pendências permitido',
  'cycle.edit': 'Avaliações pausadas para edição',
  'cycle.visibility': 'Visibilidade dos resultados alterada',
  'project.release': 'Projeto liberado para avaliação',
  'project.unrelease': 'Liberação do projeto recolhida',
  'assignment.waive': 'Dispensa registrada',
  'evaluation.moderate': 'Comentário moderado',
}

/** Histórico de auditoria do ciclo: quem fez cada ação registrada, quando e com que motivo. */
const AuditTab = ({ context }: { context: CycleContext }) => {
  const { classId, cycleId, cycle, projects } = context
  const projectTitle = (id: string) => projects.find((item) => item.id === id)?.title ?? id
  const data = useAsync(() => listAuditLogs(db, classId, cycleId), [classId, cycleId, cycle.status, cycle.updatedAt?.toMillis()])

  if (data.loading && !data.data) return <Spinner />
  const entries = data.data ?? []
  return (
    <div className="space-y-6">
      {data.error && <Alert tone="danger">{data.error}</Alert>}
      <Card title="Auditoria do ciclo">
        <p className="-mt-2 mb-3 text-sm text-slate-600">Registro permanente das decisões tomadas no ciclo, da mais recente para a mais antiga. Os registros não podem ser editados nem apagados.</p>
        {entries.length === 0 ? <p className="text-sm text-slate-600">Nenhum registro.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {entries.map((entry) => (
              <li key={entry.id} className="py-2">
                <p><strong>{actionLabels[entry.action] ?? entry.action}</strong>{entry.action.startsWith('project.') && entry.target ? `: ${projectTitle(entry.target)}` : ''} · {formatDateTime(entry.at)} · {entry.actorEmail}</p>
                {entry.reason && <p className="text-xs text-slate-600">{entry.target && entry.action === 'assignment.waive' ? `${entry.target}: ` : ''}{entry.reason}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

export default AuditTab
