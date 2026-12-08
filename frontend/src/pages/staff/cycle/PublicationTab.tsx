import { useState } from 'react'
import { CheckCircle2, Circle } from 'lucide-react'
import { VISIBILITY_LABELS, certificateSettingsOf, pendingCount, publishedCertificates } from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useActor } from '../../../contexts/AuthContext.tsx'
import { useAction, useAsync } from '../../../hooks/useAsync.ts'
import {
  archiveCycle,
  calculateReview,
  changeVisibility,
  closeCycle,
  getReview,
  listPublications,
  publishResults,
  relaxRequirement,
  reopenCycle,
  revokePublication,
} from '../../../services/operations.ts'
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Modal, Select, Spinner, Textarea } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { formatDateTime, fromLocalInput, toLocalInput } from '../../../utils/format.ts'
import { deadlineQuotaHint } from '../../../services/quota.ts'
import type { CycleContext } from './types.ts'
import { CertificateSettingsFields, CertificatesPanel } from './CertificatesPanel.tsx'

type MaybeCertificates = { enabled: boolean; scope: string; topN: number } | null | undefined
const sameCertificates = (a: MaybeCertificates, b: MaybeCertificates) =>
  (a?.enabled ?? false) === (b?.enabled ?? false) && (!a?.enabled || (a.scope === b?.scope && a.topN === b?.topN))

/** Nome da visibilidade no meio de uma frase ("visibilidade comparativo"). */
const visibilityNames: Record<string, string> = Object.fromEntries(Object.entries(VISIBILITY_LABELS).map(([key, label]) => [key, label.toLocaleLowerCase('pt-BR')]))

const statusLabels = { preparing: 'Em preparo (não visível)', complete: 'Visível', superseded: 'Substituída', revoked: 'Revogada' }

type Dialog = { kind: 'publish' | 'republish' | 'revoke' | 'reopen' | 'archive' | 'relax' | 'visibility' | 'apply'; reason: string; endAt: string } | null

const PublicationTab = ({ context }: { context: CycleContext }) => {
  const actor = useActor()
  const { classId, cycleId, cycle } = context
  const data = useAsync(async () => {
    const [review, publications] = await Promise.all([
      getReview(db, classId, cycleId),
      listPublications(db, classId, cycleId),
    ])
    return { review, publications }
  }, [classId, cycleId, cycle.status, cycle.activePublicationId])
  const action = useAction()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [visibility, setVisibility] = useState({
    resultsVisibility: cycle.settings.resultsVisibility,
    showRanking: cycle.settings.showRanking,
    showOtherComments: cycle.settings.showOtherComments !== false,
    certificates: certificateSettingsOf(cycle.settings),
    reason: '',
  })
  const visibilityChanged = visibility.resultsVisibility !== cycle.settings.resultsVisibility
    || visibility.showRanking !== cycle.settings.showRanking
    || visibility.showOtherComments !== (cycle.settings.showOtherComments !== false)
    || !sameCertificates(visibility.certificates, certificateSettingsOf(cycle.settings))
  const pending = pendingCount(cycle.counters)
  const closed = cycle.status !== 'open'
  const review = data.data?.review
  const reviewFresh = review && review.counters.submitted === cycle.counters.submitted && review.counters.waived === cycle.counters.waived
  const requirements = [
    { ok: cycle.criteria.length > 0, label: 'Critérios de avaliação configurados' },
    { ok: cycle.counters.expected > 0, label: 'Projetos e alunos validados na abertura' },
    {
      ok: !cycle.settings.requireAllEvaluations || pending === 0,
      label: !cycle.settings.requireAllEvaluations && pending > 0
        ? `Pendências permitidas por decisão justificada (${pending} avaliações não serão consideradas)`
        : pending ? `Todas as avaliações obrigatórias recebidas ou dispensadas (${pending} pendentes)` : 'Todas as avaliações obrigatórias recebidas ou dispensadas',
    },
    { ok: closed && Boolean(reviewFresh) && review!.issues.length === 0, label: 'Ciclo encerrado e resultados consolidados sem inconsistências' },
  ]
  const ready = requirements.every((item) => item.ok)
  const activePublication = (data.data?.publications ?? []).find((item) => item.id === cycle.activePublicationId)
  const publishedOutdated = cycle.status === 'published' && activePublication !== undefined && (
    activePublication.visibility !== cycle.settings.resultsVisibility
    || activePublication.showRanking !== cycle.settings.showRanking
    || (activePublication.showOtherComments ?? true) !== (cycle.settings.showOtherComments !== false)
    || !sameCertificates(activePublication.certificates, publishedCertificates(cycle.settings)))
  const visibilityReason = (reason: string, chosen: string) => reason.trim().length >= 5 ? reason.trim() : `Visibilidade dos resultados alterada para "${visibilityNames[chosen] ?? chosen}"`
  const after = async () => {
    setDialog(null)
    await context.reload()
    await data.reload()
  }

  const confirm = () => {
    if (!dialog) return
    const reason = dialog.reason.trim()
    void action.run(dialog.kind, async () => {
      if (dialog.kind === 'publish' || dialog.kind === 'republish') await publishResults(db, actor, classId, cycleId, { reason })
      if (dialog.kind === 'revoke') await revokePublication(db, actor, classId, cycleId, reason)
      if (dialog.kind === 'reopen') await reopenCycle(db, actor, classId, cycleId, fromLocalInput(dialog.endAt), reason)
      if (dialog.kind === 'archive') await archiveCycle(db, actor, classId, cycleId, reason)
      if (dialog.kind === 'relax') await relaxRequirement(db, actor, classId, cycleId, reason)
      if (dialog.kind === 'visibility') {
        await changeVisibility(db, actor, classId, cycleId, {
          resultsVisibility: visibility.resultsVisibility,
          showRanking: visibility.showRanking,
          showOtherComments: visibility.showOtherComments,
          certificates: visibility.certificates,
        }, reason)
        await publishResults(db, actor, classId, cycleId, { reason })
        setVisibility({ ...visibility, reason: '' })
      }
      if (dialog.kind === 'apply') await publishResults(db, actor, classId, cycleId, { reason })
      await after()
    }, {
      publish: 'Resultados publicados simultaneamente para todos os alunos autorizados.',
      republish: 'Nova versão publicada; a anterior foi preservada como substituída.',
      revoke: 'Publicação revogada e preservada para auditoria.',
      reopen: 'Ciclo reaberto para avaliações.',
      archive: 'Ciclo arquivado.',
      relax: 'O ciclo pode ser encerrado com as pendências atuais. A decisão foi registrada na auditoria.',
      visibility: `Visibilidade alterada e versão ${cycle.publicationVersion + 1} publicada. Os alunos já veem os resultados assim.`,
      apply: `Versão ${cycle.publicationVersion + 1} publicada com a visibilidade atual.`,
    }[dialog.kind])
  }

  if (data.loading && !data.data) return <Spinner />
  return (
    <div className="space-y-6">
      {data.error && <Alert tone="danger">{data.error}</Alert>}
      {action.error && <Alert tone="danger">{action.error}</Alert>}
      {action.notice && <Alert tone="success">{action.notice}</Alert>}
      <Card title="Central de publicação" help={ajudaCiclo.centralPublicacao} actions={<Badge tone={cycle.status === 'published' ? 'success' : 'neutral'}>{cycle.status === 'published' ? `Publicado (versão ${cycle.publicationVersion})` : 'Não publicado'}</Badge>}>
        <h3 className="mb-2 text-sm font-semibold">Requisitos para publicação</h3>
        <ul className="space-y-1 text-sm">
          {requirements.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              {item.ok ? <CheckCircle2 className="size-4 text-brand-600" aria-hidden /> : <Circle className="size-4 text-slate-400" aria-hidden />}
              <span>{item.label}</span><span className="sr-only">{item.ok ? '(atendido)' : '(pendente)'}</span>
            </li>
          ))}
        </ul>
        {cycle.status === 'open' && cycle.settings.requireAllEvaluations && pending > 0 && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
            <p className="font-semibold text-amber-900">Há {pending} avaliações pendentes. Para encerrar, escolha um caminho:</p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-amber-900">
              <li><strong>Dispensar alunos ausentes ou desistentes</strong> na aba Participação: selecione os alunos e registre o motivo uma única vez.</li>
              <li><strong>Permitir encerrar com pendências</strong>: as avaliações não feitas deixam de bloquear o encerramento e não entram nas médias. A decisão exige justificativa e fica na auditoria.</li>
            </ul>
            <Button variant="secondary" className="mt-2" onClick={() => setDialog({ kind: 'relax', reason: '', endAt: '' })}>Permitir encerrar com pendências…</Button>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">Encerrar não publica. Mesmo com 100% de participação, a publicação depende da sua confirmação.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {cycle.status === 'open' && (
            <Button busy={action.busy === 'close'} disabled={cycle.settings.requireAllEvaluations && pending > 0} onClick={() => void action.run('close', async () => {
              await closeCycle(db, actor, classId, cycleId)
              await calculateReview(db, actor, classId, cycleId)
              await context.reload()
              await data.reload()
            }, 'Ciclo encerrado e resultados consolidados. Revise antes de publicar.')}>Encerrar e revisar resultados</Button>
          )}
          {closed && cycle.status !== 'archived' && (
            <Button variant="secondary" busy={action.busy === 'calc'} onClick={() => void action.run('calc', async () => { await calculateReview(db, actor, classId, cycleId); await data.reload() }, 'Apuração atualizada.')}>Recalcular apuração</Button>
          )}
          {cycle.status === 'closed' && <Button disabled={!ready} onClick={() => setDialog({ kind: 'publish', reason: '', endAt: '' })}>Publicar resultados…</Button>}
          {cycle.status === 'published' && <Button disabled={!ready} variant="secondary" onClick={() => setDialog({ kind: 'republish', reason: '', endAt: '' })}>Republicar nova versão…</Button>}
          {cycle.status === 'published' && <Button variant="danger" onClick={() => setDialog({ kind: 'revoke', reason: '', endAt: '' })}>Revogar publicação…</Button>}
          {cycle.status === 'closed' && <Button variant="secondary" onClick={() => setDialog({ kind: 'reopen', reason: '', endAt: toLocalInput(new Date(Date.now() + 2 * 86_400_000)) })}>Reabrir avaliações…</Button>}
          {(cycle.status === 'closed' || cycle.status === 'published') && <Button variant="ghost" onClick={() => setDialog({ kind: 'archive', reason: '', endAt: '' })}>Arquivar ciclo…</Button>}
        </div>
        {review && (
          <p className="mt-3 text-xs text-slate-500">Última apuração: {formatDateTime(review.calculatedAt)}{reviewFresh ? '' : ' — desatualizada em relação aos contadores; recalcule.'}{review.issues.length > 0 && ` · ${review.issues.length} inconsistência(s): ${review.issues.map((item) => item.message).join(' ')}`}</p>
        )}
      </Card>

      {['open', 'closed', 'published'].includes(cycle.status) && (
        <Card title="Visibilidade dos resultados" help={ajudaCiclo.visibilidade}>
          <p className="-mt-2 mb-3 text-sm text-slate-600">
            Define o que os alunos veem ao publicar. Pode ser alterada sem reabrir as avaliações.
            {cycle.status === 'published' && ' Com resultados publicados, salvar gera uma nova versão com a visibilidade escolhida, e os alunos a veem na hora.'}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Os alunos veem">{(id) => (
              <Select id={id} value={visibility.resultsVisibility} onChange={(e) => setVisibility({ ...visibility, resultsVisibility: e.target.value as typeof visibility.resultsVisibility })}>
                <option value="private">{VISIBILITY_LABELS.private} — só o próprio projeto</option>
                <option value="comparative">{VISIBILITY_LABELS.comparative} — + média da turma</option>
                <option value="shared">{VISIBILITY_LABELS.shared} — + médias dos projetos</option>
                <option value="open">{VISIBILITY_LABELS.open} — resultados de todos os projetos</option>
              </Select>
            )}</Field>
            <div className="space-y-2 pt-1">
              {(visibility.resultsVisibility === 'shared' || visibility.resultsVisibility === 'open') && (
                <Checkbox label="Mostrar classificação entre projetos" help={ajudaCiclo.classificacao} checked={visibility.showRanking} onChange={(value) => setVisibility({ ...visibility, showRanking: value })} />
              )}
              {visibility.resultsVisibility === 'open' && (
                <Checkbox label="Mostrar os comentários recebidos pelos outros projetos" help={ajudaCiclo.comentariosOutros} checked={visibility.showOtherComments} onChange={(value) => setVisibility({ ...visibility, showOtherComments: value })} />
              )}
            </div>
          </div>
          <div className="mt-3 border-t border-slate-100 pt-3">
            <CertificateSettingsFields value={visibility.certificates} onChange={(certificates) => setVisibility({ ...visibility, certificates })} />
          </div>
          {visibility.resultsVisibility === 'open' && (
            <div className="mt-3"><Alert tone="pending">Os alunos da turma verão as notas{visibility.showOtherComments ? ' e os comentários' : ''} de todas as equipes. Quem avaliou e a nota acadêmica nunca são divulgados.</Alert></div>
          )}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-60 flex-1"><Field label="Motivo (opcional, registrado na auditoria)">{(id) => <Input id={id} value={visibility.reason} maxLength={500} onChange={(e) => setVisibility({ ...visibility, reason: e.target.value })} />}</Field></div>
            <Button variant="secondary" busy={action.busy === 'visibility'} disabled={!visibilityChanged || (cycle.status === 'published' && !ready)} onClick={() => cycle.status === 'published'
              ? setDialog({ kind: 'visibility', reason: visibilityReason(visibility.reason, visibility.resultsVisibility), endAt: '' })
              : void action.run('visibility', async () => {
                await changeVisibility(db, actor, classId, cycleId, {
                  resultsVisibility: visibility.resultsVisibility,
                  showRanking: visibility.showRanking,
                  showOtherComments: visibility.showOtherComments,
                  certificates: visibility.certificates,
                }, visibility.reason)
                setVisibility({ ...visibility, reason: '' })
                await context.reload()
                await data.reload()
              }, 'Visibilidade alterada. Ela vale quando os resultados forem publicados.')}>{cycle.status === 'published' ? 'Salvar e republicar…' : 'Salvar visibilidade'}</Button>
          </div>
          {publishedOutdated && !visibilityChanged && (
            <div className="mt-3">
              <Alert tone="pending">
                A versão publicada ainda usa outra visibilidade ({visibilityNames[activePublication!.visibility] ?? activePublication!.visibility}); os alunos não veem a alteração.{' '}
                <Button variant="secondary" className="mt-2" disabled={!ready} onClick={() => setDialog({ kind: 'apply', reason: visibilityReason('', cycle.settings.resultsVisibility), endAt: '' })}>Aplicar aos alunos agora…</Button>
              </Alert>
            </div>
          )}
        </Card>
      )}

      {(cycle.status === 'published' || cycle.status === 'archived') && <CertificatesPanel context={context} activePublication={activePublication} />}

      <Card title="Histórico de publicações" help={ajudaCiclo.versoes}>
        {(data.data?.publications ?? []).length === 0 ? <p className="text-sm text-slate-600">Nenhuma versão publicada.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-slate-600"><th className="py-1">Versão</th><th>Situação</th><th>Criada</th><th>Encerrada</th><th>Motivo</th></tr></thead>
            <tbody>
              {(data.data?.publications ?? []).map((item) => (
                <tr key={item.id} className="border-t border-slate-100">
                  <td className="py-1">v{item.version}</td>
                  <td><Badge tone={item.status === 'complete' ? 'success' : item.status === 'revoked' ? 'danger' : 'neutral'}>{statusLabels[item.status]}</Badge></td>
                  <td>{formatDateTime(item.createdAt)}</td>
                  <td>{formatDateTime(item.endedAt)}</td>
                  <td className="max-w-xs truncate" title={item.endReason ?? ''}>{item.endReason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal title={dialog ? { publish: 'Publicar resultados', republish: 'Republicar resultados', revoke: 'Revogar publicação', reopen: 'Reabrir avaliações', archive: 'Arquivar ciclo', relax: 'Permitir encerrar com pendências', visibility: 'Alterar visibilidade e republicar', apply: 'Aplicar a visibilidade aos alunos' }[dialog.kind] : ''} help={dialog?.kind === 'relax' ? ajudaCiclo.encerrarComPendencias : dialog?.kind === 'visibility' || dialog?.kind === 'apply' ? ajudaCiclo.visibilidade : ajudaCiclo.centralPublicacao} open={dialog !== null} onClose={() => setDialog(null)} busy={dialog !== null && action.busy === dialog.kind}
        dirty={dialog !== null && dialog.kind !== 'visibility' && dialog.kind !== 'apply' && dialog.reason.trim() !== ''} footer={
        <>
          <Button variant="secondary" onClick={() => setDialog(null)}>Cancelar</Button>
          <Button variant={dialog?.kind === 'revoke' ? 'danger' : 'primary'} busy={action.busy === dialog?.kind} disabled={dialog !== null && dialog.kind !== 'publish' && dialog.kind !== 'archive' && dialog.reason.trim().length < 5} onClick={confirm}>Confirmar</Button>
        </>
      }>
        {dialog && (
          <div className="space-y-3 text-sm">
            {dialog.kind === 'publish' && <p>Todos os resultados do ciclo serão liberados de uma só vez, conforme a visibilidade <strong>{visibilityNames[cycle.settings.resultsVisibility]}</strong>. Os avaliadores nunca são identificados. A versão publicada é imutável.</p>}
            {dialog.kind === 'republish' && <p>Uma nova versão completa será gerada e substituirá a visível numa única troca. A versão atual fica preservada no histórico.</p>}
            {(dialog.kind === 'republish' || dialog.kind === 'revoke' || dialog.kind === 'visibility' || dialog.kind === 'apply') && cycle.certificateIssueId && (
              <Alert tone="pending">Os certificados emitidos para a versão atual serão revogados, com este motivo. Depois de republicar, emita-os de novo.</Alert>
            )}
            {(dialog.kind === 'visibility' || dialog.kind === 'apply') && (() => {
              const target = dialog.kind === 'visibility'
                ? visibility
                : { resultsVisibility: cycle.settings.resultsVisibility, showRanking: cycle.settings.showRanking, showOtherComments: cycle.settings.showOtherComments !== false }
              const from = activePublication?.visibility ?? cycle.settings.resultsVisibility
              return (
                <>
                  <p>
                    Visibilidade: <strong>{visibilityNames[from]}</strong> → <strong>{visibilityNames[target.resultsVisibility]}</strong>
                    {(target.resultsVisibility === 'shared' || target.resultsVisibility === 'open') && <>, {target.showRanking ? 'com' : 'sem'} classificação</>}
                    {target.resultsVisibility === 'open' && <>, {target.showOtherComments ? 'com' : 'sem'} os comentários dos outros projetos</>}.
                  </p>
                  <p>A <strong>versão {cycle.publicationVersion + 1}</strong> será publicada com essa visibilidade e substituirá a versão {cycle.publicationVersion} numa única troca. As notas e avaliações não mudam; a versão atual fica preservada no histórico.</p>
                  {target.resultsVisibility === 'open' && <Alert tone="pending">Os alunos da turma passarão a ver as notas{target.showOtherComments ? ' e os comentários' : ''} de todas as equipes. Quem avaliou e a nota acadêmica nunca são divulgados.</Alert>}
                </>
              )
            })()}
            {dialog.kind === 'revoke' && <p>Os alunos deixam de ver os resultados. A versão é preservada para auditoria. Depois será possível reabrir ou republicar.</p>}
            {dialog.kind === 'reopen' && (
              <Field label="Novo prazo" hint={deadlineQuotaHint(dialog.endAt)}>{(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" value={dialog.endAt} onChange={(e) => setDialog({ ...dialog, endAt: e.target.value })} />}</Field>
            )}
            {dialog.kind === 'archive' && <p>O ciclo deixa de aceitar alterações. Resultados publicados continuam disponíveis para consulta.</p>}
            {dialog.kind === 'relax' && (
              <>
                <p>Hoje há <strong>{pending}</strong> avaliações pendentes. Depois desta decisão, o ciclo pode ser encerrado mesmo que elas não sejam feitas. Até o encerramento, os alunos continuam podendo avaliar dentro do prazo.</p>
                <p>As avaliações não realizadas não entram nas médias e continuam listadas nos relatórios de participação e de pendências. Projetos com poucas avaliações podem ter distribuição e comentários retidos pelo mínimo de divulgação.</p>
                <p className="text-slate-600">Se poucos alunos faltaram, prefira dispensá-los individualmente na aba Participação.</p>
              </>
            )}
            <Field label={dialog.kind === 'publish' || dialog.kind === 'archive' ? 'Observação (opcional)' : 'Justificativa * (registrada na auditoria)'}>
              {(id) => <Textarea id={id} value={dialog.reason} maxLength={1000} onChange={(e) => setDialog({ ...dialog, reason: e.target.value })} />}
            </Field>
            {action.error && <Alert tone="danger">{action.error}</Alert>}
          </div>
        )}
      </Modal>
    </div>
  )
}

export default PublicationTab
