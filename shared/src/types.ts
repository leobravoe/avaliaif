/**
 * Contratos dos documentos do Firestore. Os formatos de avaliação individual (Evaluation),
 * apuração privada (ReviewSummary) e resultado divulgado (PublishedProjectResult,
 * PublishedOverview) ficam separados para que o navegador do aluno nunca receba
 * identificadores de avaliadores.
 */

interface TimestampLike {
  toMillis(): number
}

type Role = 'staff' | 'student'
type CycleStatus = 'draft' | 'opening' | 'open' | 'editing' | 'closed' | 'published' | 'archived'
/** private: só a equipe; comparative: + média da turma; shared: + médias dos projetos; open: resultados completos de todos à turma. */
type ResultsVisibility = 'private' | 'comparative' | 'shared' | 'open'
type ClassStatus = 'active' | 'archived'
type ProjectReleaseMode = 'all' | 'manual'

interface UserProfile<T = TimestampLike> {
  email: string
  role: Role
  displayName: string
  createdAt: T
  lastLoginAt: T
}

interface ClassDoc<T = TimestampLike> {
  name: string
  campus: string
  course: string
  subject: string
  year: number
  semester: string
  description: string
  ownerUid: string
  ownerEmail: string
  /** Co-servidores com permissão de gerenciar a turma (ausente em turmas antigas). */
  editorEmails?: string[]
  /** Id de `CLASS_COLORS` (ausente em turmas antigas; a leitura usa `classColor`). */
  color?: string
  status: ClassStatus
  createdAt: T
  updatedAt: T
}

interface MemberDoc<T = TimestampLike> {
  classId: string
  email: string
  name: string
  studentNumber: string
  status: 'active' | 'removed'
  addedAt: T
  updatedAt: T
}

/**
 * Entrada do diretório de turmas (`classDirectory/{classId}`): cópia mínima da turma, lida por
 * qualquer aluno IFSC para encontrar a turma e pedir inclusão. Existe só enquanto o servidor deixa
 * a turma visível. Não tem e-mail de aluno; `ownerEmail` é o do servidor responsável.
 */
interface ClassDirectoryDoc<T = TimestampLike> {
  name: string
  subject: string
  course: string
  campus: string
  year: number
  semester: string
  color: string
  ownerEmail: string
  updatedAt: T
}

type JoinRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

/** Pedido de inclusão (`classes/{c}/joinRequests/{email}`), lido só pelo aluno e pela turma. */
interface JoinRequestDoc<T = TimestampLike> {
  classId: string
  email: string
  /** Nome da conta Google do aluno, conferido pelas regras com o token. */
  name: string
  message: string
  status: JoinRequestStatus
  createdAt: T
  updatedAt: T
  decidedBy: string | null
  decidedByEmail: string | null
  decidedAt: T | null
  /** Quantas vezes o aluno pediu inclusão nesta turma (limitado a MAX_JOIN_REQUESTS). Ausente nos pedidos antigos. */
  asks?: number
}

interface Criterion {
  id: string
  name: string
  description: string
  /** Peso relativo. A soma não precisa ser 100; o cálculo divide pela soma. */
  weight: number
  maxScore: number
}

interface RubricBand {
  /** Limites em fração da escala (0 a 1). */
  min: number
  max: number
  label: string
}

interface AcademicComposition {
  enabled: boolean
  /** Peso da avaliação entre pares na nota acadêmica, de 0 a 1. */
  peerWeight: number
  publishToStudents: boolean
}

interface CycleSettings {
  allowSelfEvaluation: boolean
  allowEvaluationEditing: boolean
  requireAllEvaluations: boolean
  allowComments: boolean
  requirePositiveFeedback: boolean
  requireImprovementFeedback: boolean
  anonymousFeedback: boolean
  resultsVisibility: ResultsVisibility
  showRanking: boolean
  publicationMode: 'manual'
  scoreScale: number
  minEvaluationsForDisclosure: number
  academicComposition: AcademicComposition
  /** Permite que qualquer aluno @aluno.ifsc.edu.br (público geral) avalie os projetos. Ausente = falso. */
  publicVoting?: boolean
  /** Modo "aberto à turma": divulga também os comentários recebidos pelos outros projetos. Ausente = verdadeiro. */
  showOtherComments?: boolean
  /**
   * Liberação das avaliações: `all` libera todos os projetos na abertura; `manual` libera cada
   * projeto quando o servidor indicar (depois da apresentação). Ausente = `all`.
   */
  projectRelease?: ProjectReleaseMode
  /** Certificados de colocação emitidos depois da publicação (DECISIONS, 07/12/2026). Ausente = desligado. */
  certificates?: CertificateSettings
}

/** Escopo da colocação no certificado: a posição geral ou a posição dentro da categoria do projeto. */
type CertificateScope = 'overall' | 'category'

interface CertificateSettings {
  enabled: boolean
  scope: CertificateScope
  /** Recebem certificado os projetos colocados de 1 até este número (com empates, todos os empatados). */
  topN: number
}

interface CycleCounters {
  expected: number
  submitted: number
  waived: number
}

interface CycleDoc<T = TimestampLike> {
  classId: string
  title: string
  description: string
  status: CycleStatus
  settings: CycleSettings
  criteria: Criterion[]
  /** Derivados de `criteria` para que as regras validem notas sem laços. */
  criteriaIds: string[]
  criteriaMax: Record<string, number>
  criteriaVersion: number
  rubric: RubricBand[]
  startAt: T
  endAt: T
  counters: CycleCounters
  /** Projeto do último envio. Nunca o id da avaliação, que contém o e-mail do aluno (SEG-01). */
  lastSubmission: string | null
  lastSubmissionAt: T | null
  /** Id da auditoria da última dispensa (restrita ao servidor), não o da atribuição (SEG-01). */
  lastWaiver: string | null
  lastAuditId: string | null
  /** Projetos liberados para avaliação no modo `manual`, com o momento da liberação. Ausente = nenhum. */
  releasedProjects?: Record<string, T>
  /** Projeto da última liberação ou recolhimento (id opaco, sem e-mail). */
  lastRelease?: string | null
  openedAt: T | null
  closedAt: T | null
  publishedAt: T | null
  activePublicationId: string | null
  publicationVersion: number
  /** Emissão de certificados válida da publicação ativa (`certificateIssues/{id}`). Ausente ou null = nenhuma. */
  certificateIssueId?: string | null
  createdAt: T
  updatedAt: T
}

/**
 * Espelho da liberação por projeto (`cycles/{id}/release/state`). As regras exigem que seja igual
 * ao ciclo depois da gravação; o aluno acompanha este documento em vez do ciclo.
 */
interface CycleReleaseDoc<T = TimestampLike> {
  releasedProjects: Record<string, T>
  mode: ProjectReleaseMode
  status: CycleStatus
  updatedAt: T
}

interface ProjectDoc<T = TimestampLike> {
  title: string
  description: string
  teamName: string
  /** Ausente nos projetos antigos; vale "Projetos" (ver projectCategory). */
  category?: string
  memberEmails: string[]
  memberNames: string[]
  imageUrl: string
  repositoryUrl: string
  applicationUrl: string
  videoUrl: string
  instructions: string
  order: number
  createdAt: T
  updatedAt: T
}

interface ParticipantDoc<T = TimestampLike> {
  email: string
  name: string
  studentNumber: string
  projectIds: string[]
  createdAt: T
}

interface AssignmentDoc<T = TimestampLike> {
  participantEmail: string
  participantName: string
  projectId: string
  status: 'pending' | 'waived'
  required: boolean
  waiverReason: string | null
  waivedBy: string | null
  waivedAt: T | null
  waiverAuditId: string | null
  createdAt: T
}

type Scores = Record<string, number>

interface Feedback {
  strengths: string
  improvements: string
}

interface EvaluationDoc<T = TimestampLike> {
  assignmentId: string
  projectId: string
  evaluatorEmail: string
  evaluatorUid: string
  status: 'draft' | 'submitted'
  scores: Scores
  feedback: Feedback
  criteriaVersion: number
  revision: number
  /** Gravações deste documento, rascunhos incluídos (limitado a MAX_EVALUATION_WRITES). Ausente nas antigas. */
  writes?: number
  submittedAt: T | null
  createdAt: T
  updatedAt: T
}

interface ModerationDoc<T = TimestampLike> {
  hideStrengths: boolean
  hideImprovements: boolean
  reason: string
  moderatedBy: string
  /** Registro da última mudança no histórico de auditoria. Ausente nas moderações antigas. */
  auditId?: string
  updatedAt: T
}

interface StaffGradeDoc<T = TimestampLike> {
  grade: number | null
  comment: string
  updatedAt: T
  /** Quem gravou por último (ausente nas notas gravadas antes de 03/12/2026). */
  updatedBy?: string
  updatedByEmail?: string
}

interface Statistics {
  validEvaluations: number
  average: number
  median: number
  standardDeviation: number
  minimum: number
  maximum: number
}

interface DistributionBucket {
  min: number
  max: number
  count: number
}

interface FeedbackItem {
  evaluationId: string
  strengths: string
  improvements: string
}

/** Apuração privada de um projeto. Fica restrita ao servidor. */
interface ProjectReview {
  projectId: string
  title: string
  teamName: string
  category?: string
  memberEmails: string[]
  statistics: Statistics | null
  criterionAverages: Record<string, number | null>
  distribution: DistributionBucket[]
  weightedScores: Array<{ evaluationId: string; score: number }>
  divergentEvaluationIds: string[]
  feedback: FeedbackItem[]
}

interface ConsistencyIssue {
  code: string
  message: string
}

interface ReviewSummary<T = TimestampLike> {
  calculatedAt: T
  calculatedBy: string
  criteriaVersion: number
  counters: CycleCounters
  classStatistics: Statistics | null
  classCriterionAverages: Record<string, number | null>
  projects: ProjectReview[]
  issues: ConsistencyIssue[]
}

interface PublicationDoc<T = TimestampLike> {
  version: number
  status: 'preparing' | 'complete' | 'superseded' | 'revoked'
  visibility: ResultsVisibility
  showRanking: boolean
  /** Presente nas publicações em modo aberto à turma. */
  showOtherComments?: boolean
  minEvaluations: number
  cycleTitle: string
  scoreScale: number
  criteria: Criterion[]
  expectedResults: number
  createdAt: T
  createdBy: string
  completedAt: T | null
  endedAt: T | null
  endReason: string | null
  /** Configuração dos certificados no momento da publicação; null ou ausente = sem certificados. */
  certificates?: CertificateSettings | null
}

interface AcademicGrade {
  peerScore: number | null
  staffScore: number | null
  finalScore: number | null
  peerWeight: number
}

/** Resultado de um projeto divulgado aos seus autores. Não contém dados de avaliadores. */
/** Origem da avaliação: aluno da turma (atribuição obrigatória) ou público geral (voto opcional). */
type EvaluationAudience = 'class' | 'public'

/** Números e comentários de um projeto para um público. */
interface AudienceResult {
  statistics: Statistics | null
  criterionAverages: Record<string, number | null>
  distribution: DistributionBucket[]
  strengths: string[]
  improvements: string[]
  withheld: boolean
}

/** Resultado de um projeto divulgado aos seus autores. Não contém dados de avaliadores. */
interface PublishedProjectResult<T = TimestampLike> extends AudienceResult {
  projectId: string
  projectTitle: string
  teamName: string
  category?: string
  audienceEmails: string[]
  version: number
  /** Recortes por público; presente quando o ciclo aceita votos do público geral. */
  byAudience?: Partial<Record<EvaluationAudience, AudienceResult>> | null
  academic: AcademicGrade | null
  /**
   * Posição geral e na categoria, gravadas quando a classificação ou os certificados estão ligados.
   * Ausentes nas publicações anteriores a 07/12/2026.
   */
  rank?: number | null
  categoryRank?: number | null
  createdAt: T
}

interface OverviewAudience {
  classAverage: number | null
  classCriterionAverages: Record<string, number | null>
  projectsEvaluated: number
  /** Presente somente no modo compartilhado. */
  projects: Array<{ projectId: string; title: string; teamName: string; category?: string; average: number | null; rank: number | null; categoryRank?: number | null }>
}

interface PublishedOverview<T = TimestampLike> extends OverviewAudience {
  version: number
  visibility: ResultsVisibility
  byAudience?: Partial<Record<EvaluationAudience, OverviewAudience>> | null
  createdAt: T
}

/**
 * Resultado de um projeto no painel da turma (modo aberto à turma). Sem nota acadêmica, sem e-mails
 * e sem dados de avaliadores; comentários só quando o servidor libera.
 */
interface PublishedBoardEntry<T = TimestampLike> extends AudienceResult {
  projectId: string
  projectTitle: string
  teamName: string
  category?: string
  version: number
  rank: number | null
  /** Posição entre os projetos da mesma categoria. */
  categoryRank?: number | null
  byAudience?: Partial<Record<EvaluationAudience, AudienceResult>> | null
  createdAt: T
}

/** Cópia pública do projeto para o público geral: nomes dos integrantes, sem e-mails. */
interface PublicProjectDoc<T = TimestampLike> {
  title: string
  description: string
  teamName: string
  category?: string
  /** Ausente nas cópias gravadas antes de 02/12/2026; volta a ser gravada na reabertura. */
  memberNames?: string[]
  imageUrl: string
  repositoryUrl: string
  applicationUrl: string
  videoUrl: string
  instructions: string
  order: number
  updatedAt: T
}

/** Voto opcional de um aluno de fora da turma. Id: pub__{projectId}__{email}. */
interface PublicEvaluationDoc<T = TimestampLike> {
  projectId: string
  evaluatorEmail: string
  evaluatorUid: string
  status: 'submitted'
  scores: Scores
  feedback: Feedback
  criteriaVersion: number
  revision: number
  submittedAt: T
  createdAt: T
  updatedAt: T
}

interface AuditLogDoc<T = TimestampLike> {
  action: string
  cycleId: string
  target: string
  reason: string
  actorUid: string
  actorEmail: string
  at: T
}

interface TemplateDoc<T = TimestampLike> {
  ownerUid: string
  name: string
  criteria: Criterion[]
  rubric: RubricBand[]
  settings: CycleSettings
  createdAt: T
  updatedAt: T
}

export type {
  TimestampLike,
  Role,
  CycleStatus,
  ResultsVisibility,
  ClassStatus,
  ProjectReleaseMode,
  UserProfile,
  ClassDoc,
  MemberDoc,
  ClassDirectoryDoc,
  JoinRequestStatus,
  JoinRequestDoc,
  Criterion,
  RubricBand,
  AcademicComposition,
  CycleSettings,
  CertificateScope,
  CertificateSettings,
  CycleCounters,
  CycleDoc,
  CycleReleaseDoc,
  ProjectDoc,
  ParticipantDoc,
  AssignmentDoc,
  Scores,
  Feedback,
  EvaluationDoc,
  ModerationDoc,
  StaffGradeDoc,
  Statistics,
  DistributionBucket,
  FeedbackItem,
  ProjectReview,
  ConsistencyIssue,
  ReviewSummary,
  PublicationDoc,
  AcademicGrade,
  PublishedProjectResult,
  PublishedOverview,
  EvaluationAudience,
  AudienceResult,
  OverviewAudience,
  PublicProjectDoc,
  PublicEvaluationDoc,
  PublishedBoardEntry,
  AuditLogDoc,
  TemplateDoc,
}
