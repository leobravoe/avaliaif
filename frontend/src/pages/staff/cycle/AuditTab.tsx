import { db } from '../../../config/firebase.ts'
import { useAsync } from '../../../hooks/useAsync.ts'
import { listAuditLogs } from '../../../services/operations.ts'
import { Alert, Card, Field, Select, Spinner } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { formatDateTime } from '../../../utils/format.ts'
import { useQueryParam } from '../../../utils/routes.ts'
import type { CycleContext } from './types.ts'

/** Rótulo e trecho da URL (`?acao=…`) de cada ação registrada. */
const actions: Record<string, { label: string; slug: string }> = {
  'cycle.open': { label: 'Ciclo aberto', slug: 'abertura' },
  'cycle.extend': { label: 'Prazo prorrogado', slug: 'prorrogacao' },
  'cycle.edit': { label: 'Avaliações pausadas para edição', slug: 'edicao' },
  'cycle.relax': { label: 'Encerramento com pendências permitido', slug: 'pendencias' },
  'cycle.close': { label: 'Ciclo encerrado', slug: 'encerramento' },
  'cycle.reopen': { label: 'Ciclo reaberto', slug: 'reabertura' },
  'cycle.visibility': { label: 'Visibilidade dos resultados alterada', slug: 'visibilidade' },
  'cycle.publish': { label: 'Resultados publicados', slug: 'publicacao' },
  'cycle.republish': { label: 'Resultados republicados', slug: 'republicacao' },
  'cycle.revoke': { label: 'Publicação revogada', slug: 'revogacao' },
  'cycle.archive': { label: 'Ciclo arquivado', slug: 'arquivamento' },
  'project.release': { label: 'Projeto liberado para avaliação', slug: 'liberacao' },
  'project.unrelease': { label: 'Liberação do projeto recolhida', slug: 'recolhimento' },
  'certificates.issue': { label: 'Certificados assinados e emitidos', slug: 'certificados' },
  'certificates.revoke': { label: 'Certificados revogados', slug: 'certificados-revogados' },
  'certificates.signers': { label: 'Assinantes dos certificados alterados', slug: 'assinantes' },
  'assignment.waive': { label: 'Dispensa registrada', slug: 'dispensa' },
  'evaluation.moderate': { label: 'Comentário moderado', slug: 'moderacao' },
}

const labelOf = (action: string) => actions[action]?.label ?? action
const slugOf = (action: string) => actions[action]?.slug ?? action

/** Histórico de auditoria do ciclo: quem fez cada ação registrada, quando e com que motivo. */
const AuditTab = ({ context }: { context: CycleContext }) => {
  const { classId, cycleId, cycle, projects } = context
  const projectTitle = (id: string) => projects.find((item) => item.id === id)?.title ?? id
  const [rawAction, setRawAction] = useQueryParam('acao')
  const data = useAsync(() => listAuditLogs(db, classId, cycleId), [classId, cycleId, cycle.status, cycle.updatedAt?.toMillis()])

  if (data.loading && !data.data) return <Spinner />
  const all = data.data ?? []
  // Só as ações que aparecem no ciclo, na ordem da tabela acima (as desconhecidas no fim).
  const order = Object.keys(actions)
  const present = [...new Set(all.map((entry) => entry.action))]
    .sort((a, b) => (order.indexOf(a) + 1 || order.length + 1) - (order.indexOf(b) + 1 || order.length + 1) || a.localeCompare(b))
  const counts = new Map(present.map((action) => [action, all.filter((entry) => entry.action === action).length]))
  // Filtro na URL; um trecho que não corresponde a nenhuma ação presente vale "Todas".
  const selected = present.find((action) => slugOf(action) === rawAction) ?? ''
  const entries = selected ? all.filter((entry) => entry.action === selected) : all
  return (
    <div className="space-y-6">
      {data.error && <Alert tone="danger">{data.error}</Alert>}
      <Card title="Auditoria do ciclo" help={ajudaCiclo.auditoria}>
        <p className="-mt-2 mb-3 text-sm text-slate-600">Registro permanente das decisões tomadas no ciclo, da mais recente para a mais antiga. Os registros não podem ser editados nem apagados.</p>
        {present.length > 1 && (
          <div className="mb-3 max-w-sm">
            <Field label="Tipo de ação">{(id) => (
              <Select id={id} value={selected} onChange={(e) => setRawAction(e.target.value ? slugOf(e.target.value) : null)}>
                <option value="">Todas ({all.length})</option>
                {present.map((action) => <option key={action} value={action}>{labelOf(action)} ({counts.get(action)})</option>)}
              </Select>
            )}</Field>
          </div>
        )}
        {entries.length === 0 ? <p className="text-sm text-slate-600">Nenhum registro.</p> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {entries.map((entry) => (
              <li key={entry.id} className="py-2">
                <p><strong>{labelOf(entry.action)}</strong>{entry.action.startsWith('project.') && entry.target ? `: ${projectTitle(entry.target)}` : ''} · {formatDateTime(entry.at)} · {entry.actorEmail}</p>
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
