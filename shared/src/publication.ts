import { academicGrade } from './calc.ts'
import { competitionRanks } from './certificates.ts'
import { projectCategory } from './constants.ts'
import type {
  AcademicComposition,
  AudienceResult,
  CertificateSettings,
  EvaluationAudience,
  OverviewAudience,
  ProjectReview,
  PublishedBoardEntry,
  PublishedOverview,
  PublishedProjectResult,
  ResultsVisibility,
  Statistics,
} from './types.ts'

interface ModerationEntry {
  hideStrengths: boolean
  hideImprovements: boolean
}

interface AudienceReview {
  projects: ProjectReview[]
  classStatistics: Statistics | null
  classCriterionAverages: Record<string, number | null>
}

interface BuildPublicationInput {
  version: number
  visibility: ResultsVisibility
  showRanking: boolean
  /** Modo aberto à turma: divulgar comentários dos outros projetos (padrão: sim). */
  showOtherComments?: boolean
  /** Certificados de colocação da publicação; ligados, os resultados levam a posição do projeto. */
  certificates?: CertificateSettings | null
  minEvaluations: number
  composition: AcademicComposition
  /** Apuração com todas as avaliações válidas (turma e público geral). */
  projects: ProjectReview[]
  classStatistics: Statistics | null
  classCriterionAverages: Record<string, number | null>
  /** Apurações separadas por público, quando o ciclo aceita votos do público geral. */
  audiences?: Partial<Record<EvaluationAudience, AudienceReview>>
  moderation: Record<string, ModerationEntry>
  staffGrades: Record<string, number | null>
}

/** Campos permitidos nos documentos publicados. As regras do Firestore repetem esta lista. */
const PUBLISHED_RESULT_FIELDS = [
  'projectId',
  'projectTitle',
  'teamName',
  'category',
  'audienceEmails',
  'version',
  'statistics',
  'criterionAverages',
  'distribution',
  'strengths',
  'improvements',
  'withheld',
  'byAudience',
  'academic',
  'rank',
  'categoryRank',
  'createdAt',
] as const

/** Campos permitidos no painel da turma. As regras do Firestore repetem esta lista. */
const PUBLISHED_BOARD_FIELDS = [
  'projectId',
  'projectTitle',
  'teamName',
  'category',
  'version',
  'rank',
  'categoryRank',
  'statistics',
  'criterionAverages',
  'distribution',
  'strengths',
  'improvements',
  'withheld',
  'byAudience',
  'createdAt',
] as const

const sortedTexts = (values: string[]): string[] =>
  values.filter((value) => value.trim() !== '').sort((a, b) => a.localeCompare(b, 'pt-BR'))

/**
 * Resultado de um projeto para um público: sem identificadores de avaliação, com a moderação
 * aplicada, comentários em ordem alfabética e retenção de distribuição e comentários abaixo do
 * mínimo de avaliações. `forceWithheld` retém também um recorte que atingiu o mínimo (SEG-07).
 */
const toAudienceResult = (project: ProjectReview | undefined, input: BuildPublicationInput, forceWithheld = false): AudienceResult => {
  const count = project?.statistics?.validEvaluations ?? 0
  const withheld = forceWithheld || count < input.minEvaluations
  const visible = (project?.feedback ?? []).map((item) => ({
    strengths: input.moderation[item.evaluationId]?.hideStrengths ? '' : item.strengths,
    improvements: input.moderation[item.evaluationId]?.hideImprovements ? '' : item.improvements,
  }))
  return {
    statistics: project?.statistics ?? null,
    criterionAverages: project?.criterionAverages ?? {},
    distribution: withheld || !project ? [] : project.distribution,
    strengths: withheld ? [] : sortedTexts(visible.map((item) => item.strengths)),
    improvements: withheld ? [] : sortedTexts(visible.map((item) => item.improvements)),
    withheld,
  }
}

/** Posição de cada projeto pela média, com empates na mesma posição (1º, 1º, 3º). */
const rankOf = (projects: ProjectReview[]) => {
  const ranks = competitionRanks(projects, (project) => project.statistics?.average, (project) => project.projectId)
  return (projectId: string) => ranks.get(projectId) ?? null
}

/** Posição do projeto entre os da mesma categoria. */
const categoryRankOf = (projects: ProjectReview[]) => {
  const byCategory = new Map<string, ReturnType<typeof rankOf>>()
  for (const category of new Set(projects.map(projectCategory))) {
    byCategory.set(category, rankOf(projects.filter((project) => projectCategory(project) === category)))
  }
  return (project: { projectId: string; category?: string }) => byCategory.get(projectCategory(project))?.(project.projectId) ?? null
}

const overviewFor = (review: AudienceReview, input: BuildPublicationInput): OverviewAudience => {
  const rank = rankOf(review.projects)
  const categoryRank = categoryRankOf(review.projects)
  return {
    classAverage: review.classStatistics?.average ?? null,
    classCriterionAverages: review.classCriterionAverages,
    projectsEvaluated: review.projects.filter((project) => project.statistics).length,
    projects: input.visibility === 'shared' || input.visibility === 'open'
      ? review.projects.map((project) => ({
          projectId: project.projectId,
          title: project.title,
          teamName: project.teamName,
          category: projectCategory(project),
          average: project.statistics?.average ?? null,
          rank: input.showRanking && project.statistics ? rank(project.projectId) : null,
          categoryRank: input.showRanking && project.statistics ? categoryRank(project) : null,
        }))
      : [],
  }
}

/**
 * Prepara os documentos de divulgação. O resultado principal usa todas as avaliações; com votos do
 * público geral, `byAudience` traz também os recortes "turma" e "público geral", com as mesmas
 * proteções de anonimato.
 */
const buildPublication = <T>(input: BuildPublicationInput, createdAt: T) => {
  const rank = rankOf(input.projects)
  const categoryRank = categoryRankOf(input.projects)
  // A própria equipe recebe a posição quando a turma vê a classificação ou quando ela vai para o certificado.
  const ranked = input.showRanking || input.certificates?.enabled === true
  const audiences = Object.entries(input.audiences ?? {}) as Array<[EvaluationAudience, AudienceReview]>
  const results: Array<PublishedProjectResult<T>> = input.projects.map((project) => {
    const main = toAudienceResult(project, input)
    const slices = audiences.map(([audience, review]) => [audience, review.projects.find((item) => item.projectId === project.projectId)] as const)
    // Um recorte com avaliações abaixo do mínimo seria reconstruído subtraindo os outros recortes do
    // resultado principal. Nesse caso, todos os recortes do projeto retêm distribuição e comentários (SEG-07).
    const smallSlice = slices.some(([, item]) => {
      const count = item?.statistics?.validEvaluations ?? 0
      return count > 0 && count < input.minEvaluations
    })
    const academic = input.composition.enabled && input.composition.publishToStudents
      ? academicGrade(project.statistics?.average ?? null, input.staffGrades[project.projectId] ?? null, input.composition.peerWeight)
      : null
    return {
      projectId: project.projectId,
      projectTitle: project.title,
      teamName: project.teamName,
      category: projectCategory(project),
      audienceEmails: [...project.memberEmails].sort(),
      version: input.version,
      ...main,
      byAudience: slices.length
        ? Object.fromEntries(slices.map(([audience, item]) => [audience, toAudienceResult(item, input, smallSlice)]))
        : null,
      academic,
      rank: ranked && project.statistics ? rank(project.projectId) : null,
      categoryRank: ranked && project.statistics ? categoryRank(project) : null,
      createdAt,
    }
  })

  const main = overviewFor(input, input)
  const overview: PublishedOverview<T> | null = input.visibility === 'private'
    ? null
    : {
        version: input.version,
        visibility: input.visibility,
        ...main,
        byAudience: audiences.length
          ? Object.fromEntries(audiences.map(([audience, review]) => [audience, overviewFor(review, input)]))
          : null,
        createdAt,
      }
  // Painel da turma: resultados de todos os projetos, sem nota acadêmica nem e-mails.
  const withoutComments = (result: AudienceResult): AudienceResult =>
    input.showOtherComments === false ? { ...result, strengths: [], improvements: [] } : result
  const board: Array<PublishedBoardEntry<T>> = input.visibility !== 'open'
    ? []
    : results.map((result) => ({
        projectId: result.projectId,
        projectTitle: result.projectTitle,
        teamName: result.teamName,
        category: projectCategory(result),
        version: input.version,
        rank: input.showRanking ? rank(result.projectId) : null,
        categoryRank: input.showRanking ? categoryRank(result) : null,
        ...withoutComments({
          statistics: result.statistics,
          criterionAverages: result.criterionAverages,
          distribution: result.distribution,
          strengths: result.strengths,
          improvements: result.improvements,
          withheld: result.withheld,
        }),
        byAudience: result.byAudience
          ? Object.fromEntries(Object.entries(result.byAudience).map(([audience, value]) => [audience, withoutComments(value!)]))
          : null,
        createdAt,
      }))
  return { results, overview, board }
}

/** Resultado e panorama de um público; "all" (ou recorte ausente) devolve o principal. */
const pickAudience = (result: AudienceResult & { byAudience?: Partial<Record<EvaluationAudience, AudienceResult>> | null }, audience: EvaluationAudience | 'all'): AudienceResult =>
  (audience !== 'all' && result.byAudience?.[audience]) || result

const pickOverview = <T>(overview: PublishedOverview<T> | null, audience: EvaluationAudience | 'all'): OverviewAudience | null =>
  overview ? (audience !== 'all' && overview.byAudience?.[audience]) || overview : null

/**
 * O que um aluno lê de uma publicação: os resultados dos projetos de que é autor (as regras do
 * Firestore aplicam o mesmo filtro por `audienceEmails`). Panorama e painel da turma são comuns.
 */
const resultsForStudent = <T extends { audienceEmails: string[] }>(results: T[], email: string): T[] => {
  const me = email.trim().toLowerCase()
  return results.filter((result) => result.audienceEmails.some((item) => item.trim().toLowerCase() === me))
}

export { buildPublication, pickAudience, pickOverview, resultsForStudent, PUBLISHED_RESULT_FIELDS, PUBLISHED_BOARD_FIELDS }
export type { BuildPublicationInput, ModerationEntry, AudienceReview }
