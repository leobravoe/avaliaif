import { useState } from 'react'
import { Download } from 'lucide-react'
import {
  CERTIFICATE_SCOPE_LABELS,
  type CertificateSettings,
  DEFAULT_CERTIFICATE_SETTINGS,
  MAX_CERTIFICATE_SIGNATURES,
  MAX_CERTIFICATE_TOP_N,
  MIN_CERTIFICATE_REASON,
  type PublicationDoc,
  certificateSettingsOf,
  formatCertificateCode,
  rankLabel,
} from '@avaliaif/shared'
import type { Timestamp } from 'firebase/firestore'
import { db } from '../../../config/firebase.ts'
import { useActor, useAuth } from '../../../contexts/AuthContext.tsx'
import { useAction, useAsync } from '../../../hooks/useAsync.ts'
import {
  coSignCertificates,
  issueCertificates,
  listCycleCertificates,
  revokeCertificate,
  revokeCertificateIssue,
} from '../../../services/operations.ts'
import { downloadCertificatePdf } from '../../../certificates/pdf.ts'
import { certificateView } from '../../../certificates/view.ts'
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Modal, Select, Spinner, Textarea } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { formatDateTime } from '../../../utils/format.ts'
import type { CycleContext } from './types.ts'

/** Campos da configuração dos certificados, na Configuração (rascunho) e na aba Publicação. */
const CertificateSettingsFields = ({ value, onChange, helpNote, disabled }: {
  value: CertificateSettings | undefined
  onChange: (value: CertificateSettings) => void
  helpNote?: string
  disabled?: boolean
}) => {
  const current = value ?? DEFAULT_CERTIFICATE_SETTINGS
  return (
    <div className="space-y-2">
      <Checkbox label="Emitir certificados de colocação" help={ajudaCiclo.certificados} helpNote={helpNote} disabled={disabled}
        hint="Depois da publicação, os autores dos projetos mais bem colocados baixam um certificado verificável no site."
        checked={current.enabled} onChange={(enabled) => onChange({ ...current, enabled })} />
      {current.enabled && (
        <div className="grid gap-3 pl-6 sm:grid-cols-2">
          <Field label="Colocação usada">{(id) => (
            <Select id={id} value={current.scope} disabled={disabled} onChange={(event) => onChange({ ...current, scope: event.target.value as CertificateSettings['scope'] })}>
              <option value="overall">{CERTIFICATE_SCOPE_LABELS.overall}</option>
              <option value="category">{CERTIFICATE_SCOPE_LABELS.category}</option>
            </Select>
          )}</Field>
          <Field label="Certificar até a posição" hint={`De 1 a ${MAX_CERTIFICATE_TOP_N}; empatados recebem a mesma posição.`}>{(id, describedBy) => (
            <Input id={id} aria-describedby={describedBy} type="number" min={1} max={MAX_CERTIFICATE_TOP_N} step={1} value={current.topN} disabled={disabled}
              onChange={(event) => onChange({ ...current, topN: Math.min(MAX_CERTIFICATE_TOP_N, Math.max(1, Math.round(Number(event.target.value) || 1))) })} />
          )}</Field>
        </div>
      )}
    </div>
  )
}

type Dialog = { kind: 'revokeAll' } | { kind: 'revokeOne'; code: string; name: string } | null

/** Emissão, coassinatura e revogação dos certificados da publicação ativa. */
const CertificatesPanel = ({ context, activePublication }: { context: CycleContext; activePublication: (PublicationDoc<Timestamp> & { id: string }) | undefined }) => {
  const actor = useActor()
  const { user } = useAuth()
  const { classId, cycleId, cycle } = context
  const signerName = user?.displayName?.trim() ?? ''
  const data = useAsync(() => listCycleCertificates(db, classId, cycleId, cycle.certificateIssueId), [classId, cycleId, cycle.certificateIssueId])
  const action = useAction()
  const [role, setRole] = useState('')
  const [missing, setMissing] = useState<string[]>([])
  const [dialog, setDialog] = useState<Dialog>(null)
  const [reason, setReason] = useState('')
  const enabled = activePublication?.certificates?.enabled === true
  const planned = certificateSettingsOf(cycle.settings)
  const published = cycle.status === 'published' || cycle.status === 'archived'
  if (!enabled && !planned.enabled && !cycle.certificateIssueId) return null
  const issue = data.data?.issue ?? null
  const items = data.data?.items ?? []
  const signatures = issue ? Object.entries(issue.signatures).sort(([, a], [, b]) => (a.signedAt?.toMillis() ?? 0) - (b.signedAt?.toMillis() ?? 0)) : []
  const signed = issue ? Object.hasOwn(issue.signatures, actor.uid) : false
  const roleOk = role.trim().length >= 2

  const after = async () => {
    await context.reload()
    await data.reload()
  }
  const emit = () => void action.run('emitir', async () => {
    const outcome = await issueCertificates(db, actor, classId, cycleId, { name: signerName, role })
    setMissing(outcome.missingNames)
    await after()
    return outcome
  }, issue ? 'Emissão atualizada. Os certificados que faltavam foram criados.' : 'Certificados assinados e emitidos. Os alunos já podem baixá-los na tela de resultados.')
  const coSign = () => void action.run('coassinar', async () => {
    await coSignCertificates(db, actor, issue!.id, { name: signerName, role })
    await data.reload()
  }, 'Sua assinatura foi acrescentada. Os PDFs baixados a partir de agora trazem todas as assinaturas.')
  const confirm = () => {
    if (!dialog) return
    void action.run(dialog.kind, async () => {
      if (dialog.kind === 'revokeAll') await revokeCertificateIssue(db, actor, classId, cycleId, reason)
      else await revokeCertificate(db, dialog.code, reason)
      setDialog(null)
      setReason('')
      await after()
    }, dialog.kind === 'revokeAll' ? 'Certificados revogados. A validação passa a mostrá-los como revogados.' : 'Certificado revogado.')
  }

  return (
    <Card title="Certificados de colocação" help={ajudaCiclo.emitirCertificados} actions={issue ? <Badge tone="success">{items.length} emitido(s)</Badge> : <Badge tone="neutral">Não emitidos</Badge>}>
      {data.error && <Alert tone="danger">{data.error}</Alert>}
      {action.error && <div className="mb-3"><Alert tone="danger">{action.error}</Alert></div>}
      {action.notice && <div className="mb-3"><Alert tone="success">{action.notice}</Alert></div>}
      {missing.length > 0 && (
        <div className="mb-3"><Alert tone="pending" title="Alunos sem nome no cadastro">{missing.length} autor(es) de projetos colocados ficaram sem certificado porque o nome não está preenchido na aba Alunos da turma. Preencha e clique em "Emitir os que faltam".</Alert></div>
      )}
      {!published ? (
        <div className="space-y-3 text-sm">
          <p>
            Este ciclo prevê certificados até o <strong>{planned.topN}º lugar</strong> ({CERTIFICATE_SCOPE_LABELS[planned.scope].toLocaleLowerCase('pt-BR')}).
          </p>
          <Alert tone="pending" title="Assinatura depois da publicação">
            A assinatura e a emissão ficam disponíveis aqui depois que os resultados forem publicados em "Central de publicação", porque os certificados usam a classificação publicada.
          </Alert>
        </div>
      ) : data.loading && !data.data ? <Spinner /> : !issue ? (
        <div className="space-y-3 text-sm">
          {enabled ? (
            <p>
              A versão publicada prevê certificados até o <strong>{activePublication!.certificates!.topN}º lugar</strong> ({CERTIFICATE_SCOPE_LABELS[activePublication!.certificates!.scope].toLocaleLowerCase('pt-BR')}).
              Ao assinar, cada autor desses projetos recebe um certificado com o próprio nome e um código de verificação público.
            </p>
          ) : (
            <Alert tone="pending">A versão publicada não prevê certificados. Ligue-os em "Visibilidade dos resultados" e republique.</Alert>
          )}
          {enabled && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Assinado por" hint="Nome da sua conta Google, conferido pelo sistema.">{(id, describedBy) => <Input id={id} aria-describedby={describedBy} value={signerName || '(conta sem nome)'} readOnly />}</Field>
                <Field label="Cargo ou função *" hint='Aparece abaixo do nome, ex.: "Professor da unidade curricular".'>{(id, describedBy) => (
                  <Input id={id} aria-describedby={describedBy} value={role} maxLength={120} onChange={(event) => setRole(event.target.value)} />
                )}</Field>
              </div>
              <Button busy={action.busy === 'emitir'} disabled={!roleOk || !signerName} onClick={emit}>Assinar e emitir certificados</Button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <div>
            <h3 className="mb-1 font-semibold">Assinaturas ({signatures.length}/{MAX_CERTIFICATE_SIGNATURES})</h3>
            <ul className="space-y-1">
              {signatures.map(([uid, signature]) => (
                <li key={uid}>{signature.name}, {signature.role} <span className="text-slate-600">— {signature.email}, {formatDateTime(signature.signedAt)}</span></li>
              ))}
            </ul>
          </div>
          {!signed && signatures.length < MAX_CERTIFICATE_SIGNATURES && (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 p-3">
              <div className="min-w-60 flex-1">
                <Field label="Seu cargo ou função para coassinar">{(id) => <Input id={id} value={role} maxLength={120} onChange={(event) => setRole(event.target.value)} />}</Field>
              </div>
              <Button variant="secondary" busy={action.busy === 'coassinar'} disabled={!roleOk || !signerName} onClick={coSign}>Assinar também</Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" busy={action.busy === 'emitir'} onClick={emit}>Emitir os que faltam</Button>
            <Button variant="danger" onClick={() => setDialog({ kind: 'revokeAll' })}>Revogar todos os certificados…</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-slate-600"><th className="py-1">Posição</th><th>Aluno</th><th>Projeto</th><th>Código</th><th>Situação</th><th><span className="sr-only">Ações</span></th></tr></thead>
              <tbody>
                {items.map(({ holder, certificate }) => {
                  const valid = certificate?.status === 'valid'
                  return (
                    <tr key={holder.code} className="border-t border-slate-100">
                      <td className="py-1">{rankLabel(holder.rank)}</td>
                      <td>{holder.holderName}</td>
                      <td>{certificate?.projectTitle ?? holder.projectId}</td>
                      <td className="font-mono text-xs">{formatCertificateCode(holder.code)}</td>
                      <td>{valid ? <Badge tone="success">Válido</Badge> : <Badge tone="danger">Revogado</Badge>}</td>
                      <td className="whitespace-nowrap text-right">
                        {certificate && (
                          <Button variant="ghost" aria-label={`Baixar o certificado de ${holder.holderName}`} icon={<Download className="size-4" aria-hidden />} busy={action.busy === holder.code}
                            onClick={() => void action.run(holder.code, () => downloadCertificatePdf(certificateView({ code: holder.code, certificate, issue })), undefined, { invalidate: [] })} />
                        )}
                        {valid && <Button variant="ghost" onClick={() => setDialog({ kind: 'revokeOne', code: holder.code, name: holder.holderName })}>Revogar…</Button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal title={dialog?.kind === 'revokeAll' ? 'Revogar todos os certificados' : 'Revogar certificado'} help={ajudaCiclo.emitirCertificados} open={dialog !== null}
        onClose={() => { setDialog(null); setReason('') }} busy={dialog !== null && action.busy === dialog.kind} dirty={reason.trim() !== ''} footer={
          <>
            <Button variant="secondary" onClick={() => { setDialog(null); setReason('') }}>Cancelar</Button>
            <Button variant="danger" busy={dialog !== null && action.busy === dialog.kind} disabled={reason.trim().length < MIN_CERTIFICATE_REASON} onClick={confirm}>Confirmar</Button>
          </>
        }>
        {dialog && (
          <div className="space-y-3 text-sm">
            <p>
              {dialog.kind === 'revokeAll'
                ? 'Todos os certificados desta emissão passam a constar como revogados na validação, com o motivo abaixo. Depois, você pode emitir de novo.'
                : `O certificado de ${dialog.name} passa a constar como revogado na validação. Para emitir outro (ex.: com o nome corrigido), use "Revogar todos" e emita de novo.`}
            </p>
            <Field label="Justificativa * (aparece na validação pública)">{(id) => <Textarea id={id} value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />}</Field>
            {action.error && <Alert tone="danger">{action.error}</Alert>}
          </div>
        )}
      </Modal>
    </Card>
  )
}

export { CertificatesPanel, CertificateSettingsFields }
