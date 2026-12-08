import { useState } from 'react'
import { Award, Copy, Download } from 'lucide-react'
import { CERTIFICATE_SCOPE_LABELS, formatCertificateCode, rankLabel } from '@avaliaif/shared'
import { useAction } from '../../hooks/useAsync.ts'
import { downloadCertificatePdf } from '../../certificates/pdf.ts'
import { type CertificateView, validationPath, validationUrl } from '../../certificates/view.ts'
import { ajudaAluno } from '../../help/aluno.ts'
import { Alert, Badge, Button, Card } from '../ui/index.tsx'

/** Certificados do aluno na tela de resultados: baixar o PDF e copiar o link de validação. */
const CertificateList = ({ certificates }: { certificates: CertificateView[] }) => {
  const action = useAction()
  const [copied, setCopied] = useState<string | null>(null)
  if (certificates.length === 0) return null
  const copy = (code: string) => void action.run(`copiar-${code}`, async () => {
    await navigator.clipboard.writeText(validationUrl(code))
    setCopied(code)
  }, undefined, { invalidate: [] })
  return (
    <Card title="Certificado de colocação" help={ajudaAluno.certificadoAluno}>
      {certificates.some((item) => item.preview) && (
        <p className="mb-3 text-sm text-slate-600">Visão do servidor: certificado que este aluno receberia com estes resultados. A prévia não tem validade nem código.</p>
      )}
      <ul className="space-y-3">
        {certificates.map((item) => (
          <li key={item.code} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-3">
            <Award className={item.valid ? 'size-8 text-brand-600' : 'size-8 text-slate-400'} aria-hidden />
            <div className="min-w-48 flex-1">
              <p className="font-semibold">
                {rankLabel(item.rank)}{item.issue.scope === 'category' ? ` em ${item.category}` : ''} — {item.projectTitle}
              </p>
              <p className="text-xs text-slate-600">
                {CERTIFICATE_SCOPE_LABELS[item.issue.scope]} · {item.preview ? 'código gerado na emissão' : <>código <span className="font-mono">{formatCertificateCode(item.code)}</span></>}
              </p>
              {!item.valid && <p className="text-xs text-danger">Revogado{item.revokedReason ? `: ${item.revokedReason}` : ''}</p>}
            </div>
            {item.preview ? <Badge tone="pending">Prévia</Badge> : item.valid ? <Badge tone="success">Válido</Badge> : <Badge tone="danger">Revogado</Badge>}
            {item.preview && (
              <Button icon={<Download className="size-4" aria-hidden />} busy={action.busy === item.code} onClick={() => void action.run(item.code, () => downloadCertificatePdf(item), undefined, { invalidate: [] })}>Baixar prévia (PDF)</Button>
            )}
            {item.valid && !item.preview && (
              <div className="flex flex-wrap gap-2">
                <Button icon={<Download className="size-4" aria-hidden />} busy={action.busy === item.code} onClick={() => void action.run(item.code, () => downloadCertificatePdf(item), undefined, { invalidate: [] })}>Baixar PDF</Button>
                <Button variant="secondary" icon={<Copy className="size-4" aria-hidden />} busy={action.busy === `copiar-${item.code}`} onClick={() => copy(item.code)}>
                  {copied === item.code ? 'Link copiado' : 'Copiar link de validação'}
                </Button>
                <a className="self-center text-sm text-brand-700 underline" href={validationPath(item.code)} target="_blank" rel="noreferrer">Ver validação</a>
              </div>
            )}
          </li>
        ))}
      </ul>
      {action.error && <div className="mt-3"><Alert tone="danger">{action.error}</Alert></div>}
    </Card>
  )
}

export { CertificateList }
