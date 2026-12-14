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
  classServers,
  normalizeEmail,
  signerStatuses,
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
  updateCertificateSigners,
} from '../../../services/operations.ts'
import { downloadCertificatePdf } from '../../../certificates/pdf.ts'
import { certificateView } from '../../../certificates/view.ts'
import { Alert, Badge, Button, Card, Checkbox, Field, Input, Modal, Select, Spinner, Textarea } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { formatDateTime } from '../../../utils/format.ts'
import { certificateGuides } from '../../../utils/fieldGuides.ts'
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

type Dialog = { kind: 'revokeAll' } | { kind: 'revokeOne'; code: string; name: string } | { kind: 'signers' } | null

/** Cargo lembrado no navegador, para quem assina várias emissões. */
const ROLE_KEY = 'avaliaif:cargo-certificado'
const rememberedRole = () => {
  try {
    return localStorage.getItem(ROLE_KEY) ?? ''
  } catch {
    return ''
  }
}
const rememberRole = (role: string) => {
  try {
    localStorage.setItem(ROLE_KEY, role.trim())
  } catch {
    // Navegador sem armazenamento local (ex.: modo privado restrito): o cargo só não fica lembrado.
  }
}

/** Escolha de quem assina: os servidores da turma, até o limite; quem emite fica sempre marcado. */
const SignerPicker = ({ servers, value, onChange, locked, signedEmails = [] }: {
  servers: string[]
  value: string[]
  onChange: (value: string[]) => void
  /** E-mail que não pode sair da lista (quem está emitindo). */
  locked?: string
  signedEmails?: string[]
}) => {
  const full = value.length >= MAX_CERTIFICATE_SIGNATURES
  return (
    <div className="space-y-1.5">
      {servers.map((email, index) => {
        const checked = value.includes(email)
        const isLocked = email === locked
        const hint = isLocked ? 'Você assina ao emitir.' : signedEmails.includes(email) ? (checked ? 'Já assinou.' : 'Já assinou; desmarcar retira a assinatura.') : undefined
        return (
          <Checkbox key={email} label={email} hint={hint} checked={checked} disabled={isLocked || (!checked && full)}
            help={index === 0 ? ajudaCiclo.assinantesCertificados : undefined}
            onChange={(on) => onChange(on ? [...value, email] : value.filter((item) => item !== email))} />
        )
      })}
      <p className="text-xs text-slate-500">
        {full ? `Limite de ${MAX_CERTIFICATE_SIGNATURES} assinaturas atingido.` : `Até ${MAX_CERTIFICATE_SIGNATURES} servidores. Os marcados assinam depois, cada um com a própria conta.`}
      </p>
    </div>
  )
}

/** Emissão, coassinatura e revogação dos certificados da publicação ativa. */
const CertificatesPanel = ({ context, activePublication }: { context: CycleContext; activePublication: (PublicationDoc<Timestamp> & { id: string }) | undefined }) => {
  const actor = useActor()
  const { user } = useAuth()
  const { classId, cycleId, cycle } = context
  const signerName = user?.displayName?.trim() ?? ''
  const data = useAsync(() => listCycleCertificates(db, classId, cycleId, cycle.certificateIssueId), [classId, cycleId, cycle.certificateIssueId])
  const action = useAction()
  const [role, setRole] = useState(rememberedRole)
  const me = normalizeEmail(actor.email)
  const servers = classServers(context.turma)
  const [chosen, setChosen] = useState<string[]>([me])
  const [draftSigners, setDraftSigners] = useState<string[]>([])
  const [missing, setMissing] = useState<string[]>([])
  const [dialog, setDialog] = useState<Dialog>(null)
  const [reason, setReason] = useState('')
  const enabled = activePublication?.certificates?.enabled === true
  const planned = certificateSettingsOf(cycle.settings)
  const published = cycle.status === 'published' || cycle.status === 'archived'
  if (!enabled && !planned.enabled && !cycle.certificateIssueId) return null
  const issue = data.data?.issue ?? null
  const items = data.data?.items ?? []
  const statuses = issue ? signerStatuses(issue) : []
  const signed = issue ? Object.hasOwn(issue.signatures, actor.uid) : false
  const signedCount = issue ? Object.keys(issue.signatures).length : 0
  const canSign = issue !== null && !signed && (issue.signers ? issue.signers.includes(me) : signedCount < MAX_CERTIFICATE_SIGNATURES)
  const canChangeSigners = issue !== null && (context.turma.ownerUid === actor.uid || issue.createdBy === actor.uid)
  const signedEmails = issue ? Object.values(issue.signatures).map((signature) => normalizeEmail(signature.email)) : []
  const roleOk = role.trim().length >= 2

  const after = async () => {
    await context.reload()
    await data.reload()
  }
  const emit = () => void action.run('emitir', async () => {
    const outcome = await issueCertificates(db, actor, classId, cycleId, { name: signerName, role }, issue ? undefined : chosen)
    rememberRole(role)
    setMissing(outcome.missingNames)
    await after()
    return outcome
  }, issue ? 'Emissão atualizada. Os certificados que faltavam foram criados.' : 'Certificados assinados e emitidos. Os alunos já podem baixá-los na tela de resultados.')
  const coSign = () => void action.run('coassinar', async () => {
    await coSignCertificates(db, actor, issue!.id, { name: signerName, role })
    rememberRole(role)
    await data.reload()
  }, 'Sua assinatura foi acrescentada. Os PDFs baixados a partir de agora trazem todas as assinaturas.')
  const confirm = () => {
    if (!dialog) return
    void action.run(dialog.kind, async () => {
      if (dialog.kind === 'signers') await updateCertificateSigners(db, actor, classId, cycleId, issue!.id, draftSigners, reason)
      else if (dialog.kind === 'revokeAll') await revokeCertificateIssue(db, actor, classId, cycleId, reason)
      else await revokeCertificate(db, dialog.code, reason)
      setDialog(null)
      setReason('')
      await after()
    }, dialog.kind === 'signers' ? 'Assinantes alterados. Os PDFs baixados a partir de agora seguem a nova lista.'
      : dialog.kind === 'revokeAll' ? 'Certificados revogados. A validação passa a mostrá-los como revogados.' : 'Certificado revogado.')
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
                <Field label="Cargo ou função *" hint={certificateGuides.role.hint}>{(id, describedBy) => (
                  <Input id={id} aria-describedby={describedBy} value={role} maxLength={120} placeholder={certificateGuides.role.placeholder} onChange={(event) => setRole(event.target.value)} />
                )}</Field>
              </div>
              <div>
                <h3 className="mb-1 font-semibold">Quem assina</h3>
                <SignerPicker servers={servers} value={chosen} onChange={setChosen} locked={me} />
              </div>
              <Button busy={action.busy === 'emitir'} disabled={!roleOk || !signerName} onClick={emit}>Assinar e emitir certificados</Button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <div>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Assinaturas ({signedCount}/{issue.signers?.length ?? MAX_CERTIFICATE_SIGNATURES})</h3>
              {canChangeSigners && (
                <Button variant="ghost" onClick={() => { setDraftSigners(issue.signers ?? signedEmails); setDialog({ kind: 'signers' }) }}>Alterar assinantes…</Button>
              )}
            </div>
            <ul className="space-y-1">
              {statuses.map((status) => (
                <li key={status.email} className="flex flex-wrap items-center gap-2">
                  {status.signature ? (
                    <>
                      <Badge tone="success">Assinou</Badge>
                      <span>{status.signature.name}, {status.signature.role} <span className="text-slate-600">— {status.email}{status.signature.signedAt ? `, ${formatDateTime(status.signature.signedAt)}` : ''}</span></span>
                    </>
                  ) : (
                    <>
                      <Badge tone="pending">Pendente</Badge>
                      <span className="text-slate-600">{status.email}{status.email === me ? ' (você)' : ''}</span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
          {canSign && issue.signers?.includes(me) && (
            <Alert tone="pending" title="Aguardando sua assinatura">Você foi escolhido para assinar estes certificados. Informe seu cargo ou função e clique em "Assinar também".</Alert>
          )}
          {canSign && (
            <div className="flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 p-3">
              <div className="min-w-60 flex-1">
                <Field label="Seu cargo ou função para coassinar" hint={certificateGuides.role.hint}>{(id, d) => <Input id={id} aria-describedby={d} value={role} maxLength={120} placeholder={certificateGuides.role.placeholder} onChange={(event) => setRole(event.target.value)} />}</Field>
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

      <Modal title="Alterar assinantes" help={ajudaCiclo.assinantesCertificados} open={dialog?.kind === 'signers'}
        onClose={() => { setDialog(null); setReason('') }} busy={action.busy === 'signers'} dirty={reason.trim() !== '' || draftSigners.join() !== (issue?.signers ?? signedEmails).join()} footer={
          <>
            <Button variant="secondary" onClick={() => { setDialog(null); setReason('') }}>Cancelar</Button>
            <Button busy={action.busy === 'signers'} disabled={draftSigners.length === 0} onClick={confirm}>Salvar assinantes</Button>
          </>
        }>
        {dialog?.kind === 'signers' && (
          <div className="space-y-3 text-sm">
            <SignerPicker servers={[...new Set([...servers, ...draftSigners])]} value={draftSigners} onChange={setDraftSigners} signedEmails={signedEmails} />
            {signedEmails.some((email) => !draftSigners.includes(email)) && (
              <Alert tone="pending">Quem já assinou e for desmarcado terá a assinatura retirada dos PDFs baixados daqui em diante.</Alert>
            )}
            <Field label="Motivo (opcional, registrado na auditoria)">{(id) => <Input id={id} value={reason} maxLength={300} placeholder={certificateGuides.signersReason} onChange={(event) => setReason(event.target.value)} />}</Field>
            {action.error && <Alert tone="danger">{action.error}</Alert>}
          </div>
        )}
      </Modal>

      <Modal title={dialog?.kind === 'revokeAll' ? 'Revogar todos os certificados' : 'Revogar certificado'} help={ajudaCiclo.emitirCertificados} open={dialog !== null && dialog.kind !== 'signers'}
        onClose={() => { setDialog(null); setReason('') }} busy={dialog !== null && action.busy === dialog.kind} dirty={reason.trim() !== ''} footer={
          <>
            <Button variant="secondary" onClick={() => { setDialog(null); setReason('') }}>Cancelar</Button>
            <Button variant="danger" busy={dialog !== null && action.busy === dialog.kind} disabled={reason.trim().length < MIN_CERTIFICATE_REASON} onClick={confirm}>Confirmar</Button>
          </>
        }>
        {dialog && dialog.kind !== 'signers' && (
          <div className="space-y-3 text-sm">
            <p>
              {dialog.kind === 'revokeAll'
                ? 'Todos os certificados desta emissão passam a constar como revogados na validação, com o motivo abaixo. Depois, você pode emitir de novo.'
                : `O certificado de ${dialog.name} passa a constar como revogado na validação. Para emitir outro (ex.: com o nome corrigido), use "Revogar todos" e emita de novo.`}
            </p>
            <Field label="Justificativa * (aparece na validação pública)">{(id) => <Textarea id={id} value={reason} maxLength={1000} placeholder={certificateGuides.revokeReason} onChange={(event) => setReason(event.target.value)} />}</Field>
            {action.error && <Alert tone="danger">{action.error}</Alert>}
          </div>
        )}
      </Modal>
    </Card>
  )
}

export { CertificatesPanel, CertificateSettingsFields }
