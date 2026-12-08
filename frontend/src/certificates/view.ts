import { type CertificateScope, type CertificateSettings, normalizeEmail, planCertificates } from '@avaliaif/shared'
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
  /** Simulação da Visão do aluno, antes da emissão: sem código, sem QR Code e com a marca "PRÉVIA". */
  preview?: boolean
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

/** Posição do e-mail na lista de assinantes (fora dela, no fim). */
const signerIndex = (signers: string[] | undefined, email: string) => {
  const index = signers?.indexOf(email.trim().toLowerCase()) ?? -1
  return index < 0 ? Number.MAX_SAFE_INTEGER : index
}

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
    // Ordem das assinaturas: a da lista de assinantes escolhida; sem ela, quem assinou primeiro.
    signatures: Object.values(issue.signatures)
      .map((signature) => ({ name: signature.name, role: signature.role, email: signature.email, signedAt: toDate(signature.signedAt) }))
      .sort((a, b) => signerIndex(issue.signers, a.email) - signerIndex(issue.signers, b.email) || a.signedAt.getTime() - b.signedAt.getTime()),
  },
})

interface PreviewCertificatesInput {
  results: Parameters<typeof planCertificates>[0]
  members: Array<{ email: string; name: string }>
  settings: CertificateSettings
  email: string
  version: number
  cycle: { title: string; startAt: Date; endAt: Date }
  turma: { name: string; subject: string; course: string; campus: string; year: number; semester: string }
  signer: { name: string; role: string }
}

/** Certificados que o aluno receberia com estes resultados, para a prévia da Visão do aluno. */
const previewCertificateViews = (input: PreviewCertificatesInput): CertificateView[] => {
  if (!input.settings.enabled) return []
  const email = normalizeEmail(input.email)
  const now = new Date()
  return planCertificates(input.results, input.members, input.settings).recipients
    .filter((recipient) => normalizeEmail(recipient.email) === email)
    .map((recipient) => ({
      code: `PREVIA-${recipient.projectId}`,
      holderName: recipient.holderName,
      rank: recipient.rank,
      projectTitle: recipient.projectTitle,
      teamName: recipient.teamName,
      category: recipient.category,
      valid: true,
      preview: true,
      revokedReason: null,
      issue: {
        version: input.version,
        cycleTitle: input.cycle.title,
        className: input.turma.name,
        subject: input.turma.subject,
        course: input.turma.course,
        campus: input.turma.campus,
        year: input.turma.year,
        semester: input.turma.semester,
        startAt: input.cycle.startAt,
        endAt: input.cycle.endAt,
        scope: input.settings.scope,
        createdAt: now,
        signatures: [{ name: input.signer.name, role: input.signer.role, email: '', signedAt: now }],
      },
    }))
}

/** Endereço da validação; a página `validar.html` responde com status 200 no GitHub Pages. */
const validationPath = (code?: string) => `${import.meta.env.BASE_URL}validar${code ? `?codigo=${code}` : ''}`
const validationUrl = (code?: string) => `${window.location.origin}${validationPath(code)}`
/** O endereço impresso, sem o protocolo. */
const validationDisplayUrl = () => validationUrl().replace(/^https?:\/\//, '')

export { certificateView, previewCertificateViews, validationPath, validationUrl, validationDisplayUrl }
export type { CertificateView }
