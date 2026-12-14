import { type FormEvent, type ReactNode, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Download, ShieldX } from 'lucide-react'
import {
  CERTIFICATE_SCOPE_LABELS,
  campusLabel,
  certificateContext,
  certificatePeriod,
  formatCertificateCode,
  normalizeCertificateCode,
  rankLabel,
  shortDateTime,
  teamLabel,
} from '@avaliaif/shared'
import { db } from '../../config/firebase.ts'
import { useAction, useAsync } from '../../hooks/useAsync.ts'
import { getCertificateForValidation } from '../../services/operations.ts'
import { downloadCertificatePdf } from '../../certificates/pdf.ts'
import { type CertificateView, certificateView, validationDisplayUrl } from '../../certificates/view.ts'
import { SignatureStamp } from '../../components/certificates/SignatureStamp.tsx'
import { Alert, Badge, Button, Field, Input, Spinner } from '../../components/ui/index.tsx'

/** "Programação II · curso Técnico em Informática · turma 2º ano A · 2026/2", sem repetir campos. */
const unitLabel = (issue: CertificateView['issue']): string => {
  const { subject, course, className, period } = certificateContext(issue)
  return [subject, course && `curso ${course}`, className && `turma ${className}`, period].filter(Boolean).join(' · ')
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid gap-1 border-t border-slate-100 py-2 sm:grid-cols-[12rem_1fr]">
    <dt className="text-sm text-slate-600">{label}</dt>
    <dd className="text-sm font-medium">{children}</dd>
  </div>
)

const Result = ({ view }: { view: CertificateView }) => {
  const action = useAction()
  const { issue } = view
  return (
    <section aria-labelledby="resultado" className="mt-6 space-y-4">
      <div className={view.valid ? 'flex items-start gap-3 rounded-xl bg-brand-50 p-4 ring-1 ring-brand-200' : 'flex items-start gap-3 rounded-xl bg-red-50 p-4 ring-1 ring-red-200'}>
        {view.valid ? <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-brand-600" aria-hidden /> : <ShieldX className="mt-0.5 size-6 shrink-0 text-danger" aria-hidden />}
        <div>
          <h2 id="resultado" className="font-semibold">{view.valid ? 'Certificado válido' : 'Certificado revogado'}</h2>
          <p className="text-sm text-slate-700">
            {view.valid
              ? 'Os dados abaixo estão registrados no AvaliaIF e conferem com os resultados publicados. Compare-os com o documento apresentado.'
              : `Este certificado não tem mais validade${view.revokedReason ? `. Motivo: ${view.revokedReason}` : '.'}`}
          </p>
        </div>
      </div>
      <dl>
        <Row label="Código">{formatCertificateCode(view.code)}</Row>
        <Row label="Nome">{view.holderName}</Row>
        <Row label="Colocação">
          {rankLabel(view.rank)}{issue.scope === 'category' ? ` na categoria ${view.category}` : ''}{' '}
          <Badge tone="neutral">{CERTIFICATE_SCOPE_LABELS[issue.scope]}</Badge>
        </Row>
        <Row label="Projeto">{view.projectTitle}{teamLabel(view.projectTitle, view.teamName)}</Row>
        <Row label="Ciclo de avaliação">{issue.cycleTitle}</Row>
        <Row label="Unidade curricular">{unitLabel(issue)}</Row>
        <Row label="Período">{certificatePeriod(issue.startAt, issue.endAt)}</Row>
        <Row label="Instituição">Instituto Federal de Santa Catarina{campusLabel(issue.campus) ? ` – ${campusLabel(issue.campus)}` : ''}</Row>
        <Row label="Assinado eletronicamente por">
          <ul className="flex flex-wrap gap-x-6 gap-y-4 pt-1">
            {issue.signatures.map((signature) => (
              <li key={signature.email}><SignatureStamp signature={signature} validationAddress={validationDisplayUrl()} /></li>
            ))}
          </ul>
        </Row>
        <Row label="Base">Versão {issue.version} dos resultados publicados, emitido em {shortDateTime(issue.createdAt)}</Row>
      </dl>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" icon={<Download className="size-4" aria-hidden />} busy={action.busy === 'pdf'}
          onClick={() => void action.run('pdf', () => downloadCertificatePdf(view), undefined, { invalidate: [] })}>
          {view.valid ? 'Baixar segunda via (PDF)' : 'Baixar PDF com a marca de revogado'}
        </Button>
      </div>
      {action.error && <Alert tone="danger">{action.error}</Alert>}
    </section>
  )
}

/** Validação pública de certificados, sem login: lê o registro pelo código (DECISIONS, 07/12/2026). */
const ValidatePage = () => {
  const [params, setParams] = useSearchParams()
  const fromUrl = params.get('codigo') ?? ''
  const [typed, setTyped] = useState(fromUrl)
  const code = normalizeCertificateCode(fromUrl)
  useEffect(() => setTyped(fromUrl), [fromUrl])
  const lookup = useAsync(async () => {
    if (!code) return null
    const entry = await getCertificateForValidation(db, code)
    return entry ? certificateView(entry) : null
  }, [code])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const normalized = normalizeCertificateCode(typed)
    setParams(normalized ? { codigo: normalized } : { codigo: typed.trim() })
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <span aria-hidden className="grid size-11 place-items-center rounded-xl bg-brand-600 text-xl font-bold text-white">✓</span>
          <div>
            <h1 className="text-2xl font-bold">Validação de certificados</h1>
            <p className="text-sm text-slate-600">AvaliaIF · Instituto Federal de Santa Catarina</p>
          </div>
        </div>
        <p className="mb-4 text-sm text-slate-700">Informe o código de verificação impresso no rodapé do certificado (16 letras e números) ou leia o QR Code.</p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
          <div className="min-w-64 flex-1">
            <Field label="Código de verificação">{(id) => (
              <Input id={id} name="codigo" value={typed} autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-XXXX" maxLength={40}
                className="font-mono uppercase" onChange={(event) => setTyped(event.target.value)} />
            )}</Field>
          </div>
          <Button type="submit">Validar</Button>
        </form>
        {fromUrl && !code && <div className="mt-6"><Alert tone="danger">Código em formato inválido. Confira os 16 caracteres; as letras I, L, O e U não são usadas.</Alert></div>}
        {code && lookup.loading && <Spinner label="Consultando…" />}
        {code && lookup.error && <div className="mt-6"><Alert tone="danger">{lookup.error}</Alert></div>}
        {code && !lookup.loading && !lookup.error && lookup.data === null && (
          <div className="mt-6"><Alert tone="danger" title="Certificado não encontrado">Nenhum certificado tem o código {formatCertificateCode(code)}. Confira a digitação; um documento com código inexistente não foi emitido pelo AvaliaIF.</Alert></div>
        )}
        {code && lookup.data && <Result view={lookup.data} />}
        <p className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-500">
          Os certificados de colocação reconhecem o desempenho em ciclos de avaliação de projetos de unidades curriculares do IFSC e são emitidos pelo AvaliaIF. Não substituem certificados do SIGAA nem registros acadêmicos. <Link className="underline" to="/entrar">Entrar no AvaliaIF</Link>
        </p>
      </div>
    </main>
  )
}

export default ValidatePage
