/**
 * Certificados de colocação (DECISIONS, 07/12/2026). O servidor assina a emissão com a própria
 * conta; cada certificado fica num registro público (`certificates/{código}`) conferido pelas regras
 * contra a publicação ativa, e a página de validação lê esse registro. O PDF é só uma apresentação
 * dos dados registrados.
 */
import type { CertificateScope, CertificateSettings, CycleSettings, TimestampLike } from './types.ts'
import { projectCategory } from './constants.ts'

/** Até que posição o servidor pode certificar. As regras repetem o número. */
const MAX_CERTIFICATE_TOP_N = 10
/** Assinaturas por emissão (responsável e até dois co-servidores). As regras repetem o número. */
const MAX_CERTIFICATE_SIGNATURES = 3
/**
 * Certificados por lote de escrita. A regra de cada certificado lê o resultado do projeto, o
 * cadastro do aluno e o próprio documento privado; com 4 por lote, o total fica abaixo de 20 acessos.
 */
const CERTIFICATES_PER_RULES_BATCH = 4
const MIN_CERTIFICATE_REASON = 5

const DEFAULT_CERTIFICATE_SETTINGS: CertificateSettings = { enabled: false, scope: 'overall', topN: 3 }

const CERTIFICATE_SCOPE_LABELS: Record<CertificateScope, string> = {
  overall: 'Classificação geral',
  category: 'Classificação dentro da categoria',
}

/** Configuração do ciclo, com o padrão (desligado) quando o campo não existe. */
const certificateSettingsOf = (settings: Pick<CycleSettings, 'certificates'>): CertificateSettings =>
  settings.certificates ?? DEFAULT_CERTIFICATE_SETTINGS

/** O que a publicação grava: a configuração quando ligada, ou null. As regras exigem o mesmo valor. */
const publishedCertificates = (settings: Pick<CycleSettings, 'certificates'>): CertificateSettings | null =>
  settings.certificates?.enabled ? { enabled: true, scope: settings.certificates.scope, topN: settings.certificates.topN } : null

const validateCertificateSettings = (settings: CertificateSettings | undefined): string[] => {
  if (!settings?.enabled) return []
  const errors: string[] = []
  if (!Number.isInteger(settings.topN) || settings.topN < 1 || settings.topN > MAX_CERTIFICATE_TOP_N) {
    errors.push(`Os certificados vão do 1º lugar até no máximo o ${MAX_CERTIFICATE_TOP_N}º.`)
  }
  if (settings.scope !== 'overall' && settings.scope !== 'category') errors.push('Escolha a classificação usada nos certificados.')
  return errors
}

// ---------------------------------------------------------------- Código de verificação

/** Base 32 de Crockford: sem I, L, O e U, para o código ser lido e digitado sem confusão. */
const CERTIFICATE_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
/** 16 caracteres de 5 bits: 80 bits aleatórios. As regras exigem o mesmo formato. */
const CERTIFICATE_CODE_LENGTH = 16
const CERTIFICATE_CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{16}$/

/** Gerador criptográfico do navegador e do Node (o pacote compartilhado não inclui os tipos do DOM). */
const secureRandom = (size: number): Uint8Array =>
  (globalThis as unknown as { crypto: { getRandomValues: (array: Uint8Array) => Uint8Array } }).crypto.getRandomValues(new Uint8Array(size))

/** Código aleatório; 256 é múltiplo de 32, então cada caractere tem a mesma chance. */
const generateCertificateCode = (random: (size: number) => Uint8Array = secureRandom): string =>
  Array.from(random(CERTIFICATE_CODE_LENGTH), (byte) => CERTIFICATE_CODE_ALPHABET[byte % 32]).join('')

/** `ABCD-EFGH-JKMN-PQRS`, como aparece no certificado. */
const formatCertificateCode = (code: string): string => code.match(/.{1,4}/g)?.join('-') ?? code

/**
 * Código digitado pela pessoa: ignora espaços, hífens e maiúsculas, e troca O por 0 e I ou L por 1,
 * como a base de Crockford prevê. Devolve null quando não é um código possível.
 */
const normalizeCertificateCode = (input: string): string | null => {
  const code = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  return CERTIFICATE_CODE_PATTERN.test(code) ? code : null
}

const isCertificateCode = (value: unknown): value is string => typeof value === 'string' && CERTIFICATE_CODE_PATTERN.test(value)

// ---------------------------------------------------------------- Colocação

/** Casas decimais da média usadas para o empate: as mesmas exibidas nas telas e relatórios. */
const RANK_PRECISION = 2

/**
 * Classificação com empates: médias iguais nas casas exibidas recebem a mesma posição, e a seguinte
 * pula as ocupadas (1º, 1º, 3º). Itens sem média ficam fora.
 */
const competitionRanks = <T>(items: T[], score: (item: T) => number | null | undefined, id: (item: T) => string): Map<string, number> => {
  const factor = 10 ** RANK_PRECISION
  const scored = items
    .flatMap((item) => {
      const value = score(item)
      return typeof value === 'number' && Number.isFinite(value) ? [{ id: id(item), value: Math.round(value * factor) }] : []
    })
    .sort((a, b) => b.value - a.value)
  const ranks = new Map<string, number>()
  scored.forEach((item, index) => {
    const previous = scored[index - 1]
    ranks.set(item.id, previous && previous.value === item.value ? ranks.get(previous.id)! : index + 1)
  })
  return ranks
}

/** Posição usada no certificado, conforme o escopo da emissão. */
const certificateRankOf = (result: { rank?: number | null; categoryRank?: number | null }, scope: CertificateScope): number | null =>
  (scope === 'category' ? result.categoryRank : result.rank) ?? null

interface CertificateRecipient {
  projectId: string
  email: string
  holderName: string
  rank: number
  projectTitle: string
  teamName: string
  category: string
}

interface CertificatePlan {
  recipients: CertificateRecipient[]
  /** Autores de projetos certificados sem nome no cadastro da turma (o certificado exige o nome). */
  missingNames: string[]
}

/**
 * Quem recebe certificado: os autores dos projetos colocados de 1 até `topN` (com os empatados), com
 * o nome do cadastro da turma, que as regras conferem. Ordem: colocação, projeto e nome.
 */
const planCertificates = (
  results: Array<{ projectId: string; projectTitle: string; teamName: string; category?: string; audienceEmails: string[]; rank?: number | null; categoryRank?: number | null }>,
  members: Array<{ email: string; name: string }>,
  settings: Pick<CertificateSettings, 'scope' | 'topN'>,
): CertificatePlan => {
  const names = new Map(members.map((member) => [member.email.trim().toLowerCase(), member.name]))
  const recipients: CertificateRecipient[] = []
  const missingNames: string[] = []
  for (const result of results) {
    const rank = certificateRankOf(result, settings.scope)
    if (rank === null || rank < 1 || rank > settings.topN) continue
    for (const email of [...result.audienceEmails].sort()) {
      const name = names.get(email.trim().toLowerCase()) ?? ''
      if (!name.trim() || name.length > 200) {
        missingNames.push(email)
        continue
      }
      recipients.push({
        projectId: result.projectId,
        email,
        holderName: name,
        rank,
        projectTitle: result.projectTitle,
        teamName: result.teamName,
        category: projectCategory(result),
      })
    }
  }
  recipients.sort((a, b) => a.rank - b.rank || a.projectTitle.localeCompare(b.projectTitle, 'pt-BR') || a.holderName.localeCompare(b.holderName, 'pt-BR'))
  return { recipients, missingNames }
}

// ---------------------------------------------------------------- Documentos

/** Assinatura dentro de `signatures`, indexada pelo uid de quem assinou. */
interface CertificateSignature<T = TimestampLike> {
  email: string
  /** Nome da conta Google, conferido pelas regras com o token de quem assinou. */
  name: string
  /** Cargo ou função informada por quem assinou (ex.: "Professor da unidade curricular"). */
  role: string
  signedAt: T
}

/**
 * Emissão assinada (`certificateIssues/{id}`), lida por qualquer pessoa com o id. Copia os dados da
 * turma, do ciclo e da publicação que aparecem no certificado; as regras conferem cada um.
 */
interface CertificateIssueDoc<T = TimestampLike> {
  classId: string
  cycleId: string
  publicationId: string
  version: number
  cycleTitle: string
  className: string
  subject: string
  course: string
  campus: string
  year: number
  semester: string
  startAt: T
  endAt: T
  scope: CertificateScope
  topN: number
  /**
   * Assinaturas por uid (um mapa, porque o horário do servidor não pode ser gravado dentro de uma
   * lista). A ordem de exibição é a do horário da assinatura.
   */
  signatures: Record<string, CertificateSignature<T>>
  /**
   * Servidores escolhidos para assinar (e-mails, de 1 a 3). Só eles assinam e aparecem no PDF.
   * Ausente nas emissões feitas antes da escolha de assinantes (07/12/2026): qualquer servidor da turma assina, até 3.
   */
  signers?: string[]
  /** Último registro de auditoria `certificates.signers` (troca de assinantes). */
  signersAuditId?: string
  status: 'valid' | 'revoked'
  createdBy: string
  createdAt: T
  updatedAt: T
  revokedAt: T | null
  revokedReason: string | null
}

/** Servidores da turma que podem assinar: o responsável e os co-servidores, sem repetição. */
const classServers = (turma: { ownerEmail: string; editorEmails?: string[] }): string[] =>
  [...new Set([turma.ownerEmail, ...(turma.editorEmails ?? [])].map((email) => email.trim().toLowerCase()).filter(Boolean))]

/** Confere a lista de assinantes escolhida: de 1 a 3 servidores da turma, sem repetição. */
const validateCertificateSigners = (signers: string[], servers: string[]): string[] => {
  const errors: string[] = []
  if (signers.length < 1) errors.push('Escolha ao menos um servidor para assinar.')
  if (signers.length > MAX_CERTIFICATE_SIGNATURES) errors.push(`Escolha no máximo ${MAX_CERTIFICATE_SIGNATURES} servidores para assinar.`)
  if (new Set(signers).size !== signers.length) errors.push('Há servidor repetido na lista de assinantes.')
  if (signers.some((email) => !servers.includes(email))) errors.push('Só o responsável e os co-servidores da turma podem assinar.')
  return errors
}

interface SignerStatus {
  email: string
  /** Assinatura feita, ou null se pendente. */
  signature: { name: string; role: string; signedAt: Date | null } | null
}

/**
 * Situação de cada assinante da emissão. Com assinantes escolhidos, a ordem é a da lista; sem eles
 * (emissões antigas), só quem já assinou, na ordem do horário.
 */
const signerStatuses = <T extends { toDate(): Date }>(issue: Pick<CertificateIssueDoc<T>, 'signatures' | 'signers'>): SignerStatus[] => {
  const byEmail = new Map(Object.values(issue.signatures).map((signature) => [signature.email.toLowerCase(), signature]))
  const toStatus = (email: string): SignerStatus => {
    const signature = byEmail.get(email.toLowerCase())
    return { email, signature: signature ? { name: signature.name, role: signature.role, signedAt: signature.signedAt?.toDate?.() ?? null } : null }
  }
  if (issue.signers) return issue.signers.map(toStatus)
  return Object.values(issue.signatures)
    .sort((a, b) => (a.signedAt?.toDate?.().getTime() ?? 0) - (b.signedAt?.toDate?.().getTime() ?? 0))
    .map((signature) => toStatus(signature.email))
}

/** Certificado (`certificates/{código}`), lido por qualquer pessoa com o código. Sem e-mail. */
interface CertificateDoc<T = TimestampLike> {
  issueId: string
  projectId: string
  holderName: string
  projectTitle: string
  teamName: string
  category: string
  rank: number
  status: 'valid' | 'revoked'
  createdAt: T
  revokedAt: T | null
  revokedReason: string | null
}

/** Ligação privada entre o código e o aluno (`…/cycles/{c}/certificateHolders/{código}`). */
interface CertificateHolderDoc<T = TimestampLike> {
  code: string
  issueId: string
  projectId: string
  email: string
  holderName: string
  rank: number
  createdAt: T
}

// ---------------------------------------------------------------- Texto

const TIME_ZONE = 'America/Sao_Paulo'

const longDate = (date: Date): string =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' }).format(date)
    // "1 de dezembro" → "1º de dezembro", como nos documentos oficiais.
    .replace(/^1 de/, '1º de')

const shortDateTime = (date: Date): string => {
  const parts = new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(date)
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('day')}/${part('month')}/${part('year')}, às ${part('hour')}h${part('minute')}`
}

/**
 * Data do carimbo de assinatura, no formato dos documentos assinados do IFSC: `08/12/2026 14:30:12-0300`.
 * O deslocamento vem do fuso de Brasília na própria data.
 */
const stampDateTime = (date: Date): string => {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'longOffset',
  }).formatToParts(date)
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  // "GMT-03:00" → "-0300"; "GMT" (deslocamento zero) → "+0000".
  const offset = /([+-])(\d{2}):?(\d{2})/.exec(part('timeZoneName'))
  const zone = offset ? `${offset[1]}${offset[2]}${offset[3]}` : '+0000'
  return `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}:${part('second')}${zone}`
}

/** Login mostrado no carimbo: a parte do e-mail antes do @ (`ana.souza`). */
const signerLogin = (email: string): string => email.trim().split('@')[0] ?? ''

const sameDay = (a: Date, b: Date) => longDate(a) === longDate(b)

/** "de 1º de dezembro a 7 de dezembro de 2026", ou "em 7 de dezembro de 2026". */
const certificatePeriod = (start: Date, end: Date): string => (sameDay(start, end) ? `em ${longDate(end)}` : `de ${longDate(start)} a ${longDate(end)}`)

const rankLabel = (rank: number): string => `${rank}º lugar`

/** "Câmpus Florianópolis": acrescenta a palavra quando a turma informou só a cidade. */
const campusLabel = (campus: string): string => {
  const value = campus.trim()
  if (!value) return ''
  return /^c[aâ]mpus\b/i.test(value) ? value.replace(/^c[aâ]mpus\b/i, 'Câmpus') : `Câmpus ${value}`
}

interface CertificateTextInput {
  holderName: string
  rank: number
  scope: CertificateScope
  category: string
  projectTitle: string
  teamName: string
  cycleTitle: string
  className: string
  subject: string
  course: string
  campus: string
  year: number
  semester: string
  startAt: Date
  endAt: Date
}

/** Compara textos sem caixa, acentos, pontuação nem espaços extras. */
const comparable = (value: string): string =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim()

/** "2º semestre", "2o sem." ou "2" viram "2"; o resto fica como foi escrito. */
const semesterNumber = (semester: string): string => {
  const value = semester.trim()
  const match = /^(\d+)\s*(?:[º°o]|ª)?\s*(?:sem(?:estre)?\.?)?$/i.exec(value)
  return match ? match[1]! : value
}

interface CertificateContext {
  subject: string
  course: string
  /** Só o que distingue a turma; vazio quando ela só repetia disciplina, curso ou período. */
  className: string
  /** "2026/2" ou "2026"; vazio quando o nome da turma já traz o período. */
  period: string
}

/**
 * Dados da turma como entram no certificado, sem repetições: o nome da turma costuma ser escrito
 * como "Disciplina - Curso - 2026/2", e o texto já cita cada um desses campos.
 */
const certificateContext = (input: { className: string; subject: string; course: string; year: number; semester: string }): CertificateContext => {
  const subject = input.subject.trim().replace(/^(?:unidade curricular|disciplina)\s*:?\s+/i, '')
  const course = input.course.trim().replace(/^curso\s*:?\s+/i, '')
  const semester = semesterNumber(input.semester)
  const periods = input.year
    ? (semester ? ['/', '.', '-', ' ', ''].map((sep) => `${input.year}${sep}${semester}`) : [String(input.year)]).map(comparable)
    : []
  const repeated = new Set([comparable(subject), comparable(course), comparable(input.subject), comparable(input.course), ...periods].filter(Boolean))
  const className = input.className
    .split(/\s+[-–—|]\s+|\s*[()]\s*/)
    .map((part) => part.trim().replace(/^[\s,;:.]+|[\s,;:]+$/g, ''))
    .filter((part) => part && !repeated.has(comparable(part)))
    .join(' - ')
  const words = ` ${comparable(className)} `
  const nameHasPeriod = periods.some((period) => words.includes(` ${period} `))
  const period = input.year && !nameHasPeriod ? `${input.year}${semester ? `/${semester}` : ''}` : ''
  return { subject, course, className, period }
}

interface TextRun {
  text: string
  bold?: boolean
}

/** Complemento "(equipe X)" do projeto; vazio quando repete o título e sem duplicar "equipe". */
const teamLabel = (projectTitle: string, teamName: string): string => {
  const team = teamName.trim()
  if (!team || team.toLocaleLowerCase('pt-BR') === projectTitle.trim().toLocaleLowerCase('pt-BR')) return ''
  return /^equipe\b/i.test(team) ? ` (${team})` : ` (equipe ${team})`
}

/** Corpo do certificado em trechos, com os destaques em negrito. */
const certificateText = (input: CertificateTextInput): TextRun[] => {
  const runs: TextRun[] = [
    { text: 'Certificamos que ' },
    { text: input.holderName.trim().toLocaleUpperCase('pt-BR'), bold: true },
    { text: ' obteve o ' },
    { text: rankLabel(input.rank), bold: true },
  ]
  if (input.scope === 'category') runs.push({ text: ' na categoria ' }, { text: input.category, bold: true })
  runs.push({ text: ' no ciclo de avaliação de projetos ' }, { text: `“${input.cycleTitle.trim()}”`, bold: true })
  runs.push({ text: ', com o projeto ' }, { text: `“${input.projectTitle.trim()}”`, bold: true })
  const team = teamLabel(input.projectTitle, input.teamName)
  if (team) runs.push({ text: team })
  const { subject, course, className, period } = certificateContext(input)
  let context = subject ? `, na unidade curricular ${subject}` : ''
  if (course) context += ` do curso ${course}`
  if (className) context += `, turma ${className}`
  if (period) context += ` (${period})`
  runs.push({ text: `${context}, realizado ${certificatePeriod(input.startAt, input.endAt)}, no Instituto Federal de Santa Catarina` })
  const campus = campusLabel(input.campus)
  runs.push({ text: campus ? ` – ${campus}.` : '.' })
  return runs
}

const certificatePlainText = (input: CertificateTextInput): string => certificateText(input).map((run) => run.text).join('')

/** "Assinado eletronicamente por … em 07/12/2026, às 14h30." */
const signatureLine = (signature: { name: string; role: string; signedAt: Date }): string =>
  `Assinado eletronicamente por ${signature.name.trim()}${signature.role.trim() ? `, ${signature.role.trim()}` : ''}, em ${shortDateTime(signature.signedAt)}.`

export {
  MAX_CERTIFICATE_TOP_N,
  MAX_CERTIFICATE_SIGNATURES,
  classServers,
  validateCertificateSigners,
  signerStatuses,
  CERTIFICATES_PER_RULES_BATCH,
  MIN_CERTIFICATE_REASON,
  DEFAULT_CERTIFICATE_SETTINGS,
  CERTIFICATE_SCOPE_LABELS,
  CERTIFICATE_CODE_ALPHABET,
  CERTIFICATE_CODE_LENGTH,
  CERTIFICATE_CODE_PATTERN,
  RANK_PRECISION,
  certificateSettingsOf,
  publishedCertificates,
  validateCertificateSettings,
  generateCertificateCode,
  formatCertificateCode,
  normalizeCertificateCode,
  isCertificateCode,
  competitionRanks,
  certificateRankOf,
  planCertificates,
  longDate,
  shortDateTime,
  stampDateTime,
  signerLogin,
  certificatePeriod,
  rankLabel,
  campusLabel,
  teamLabel,
  certificateContext,
  certificateText,
  certificatePlainText,
  signatureLine,
}
export type {
  CertificateRecipient,
  CertificatePlan,
  CertificateSignature,
  CertificateIssueDoc,
  SignerStatus,
  CertificateDoc,
  CertificateHolderDoc,
  CertificateTextInput,
  TextRun,
  CertificateContext,
}
