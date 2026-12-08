import type { CertificateScope } from '@avaliaif/shared'
import type { CertificateEntry } from '../services/operations.ts'

/** Dados de um certificado já com datas, prontos para a tela e para o PDF. */
interface CertificateView {
  code: string
  holderName: string
  rank: number
  projectTitle: string
  teamName: string
  category: string
  /** Válido só quando o certificado e a emissão estão válidos. */
  valid: boolean
  revokedReason: string | null
  issue: {
    version: number
    cycleTitle: string
    className: string
    subject: string
    course: string
    campus: string
    year: number
    semester: string
    startAt: Date
    endAt: Date
    scope: CertificateScope
    createdAt: Date
    signatures: Array<{ name: string; role: string; email: string; signedAt: Date }>
  }
}

const toDate = (value: { toDate(): Date } | null | undefined): Date => value?.toDate?.() ?? new Date()

const certificateView = ({ code, certificate, issue }: CertificateEntry): CertificateView => ({
  code,
  holderName: certificate.holderName,
  rank: certificate.rank,
  projectTitle: certificate.projectTitle,
  teamName: certificate.teamName,
  category: certificate.category,
  valid: certificate.status === 'valid' && issue.status === 'valid',
  revokedReason: certificate.status === 'revoked' ? certificate.revokedReason : issue.status === 'revoked' ? issue.revokedReason : null,
  issue: {
    version: issue.version,
    cycleTitle: issue.cycleTitle,
    className: issue.className,
    subject: issue.subject,
    course: issue.course,
    campus: issue.campus,
    year: issue.year,
    semester: issue.semester,
    startAt: toDate(issue.startAt),
    endAt: toDate(issue.endAt),
    scope: issue.scope,
    createdAt: toDate(issue.createdAt),
    // Ordem das assinaturas: quem assinou primeiro.
    signatures: Object.values(issue.signatures)
      .map((signature) => ({ name: signature.name, role: signature.role, email: signature.email, signedAt: toDate(signature.signedAt) }))
      .sort((a, b) => a.signedAt.getTime() - b.signedAt.getTime()),
  },
})

/** Endereço da validação; a página `validar.html` responde com status 200 no GitHub Pages. */
const validationPath = (code?: string) => `${import.meta.env.BASE_URL}validar${code ? `?codigo=${code}` : ''}`
const validationUrl = (code?: string) => `${window.location.origin}${validationPath(code)}`
/** O endereço impresso, sem o protocolo. */
const validationDisplayUrl = () => validationUrl().replace(/^https?:\/\//, '')

export { certificateView, validationPath, validationUrl, validationDisplayUrl }
export type { CertificateView }
