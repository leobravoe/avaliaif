import { buildPublication } from './publication.ts'
import { publishedCertificates } from './certificates.ts'
import { computeReviewByAudience } from './calc.ts'
import type { ModerationEntry } from './publication.ts'
import type { ReviewEvaluation } from './calc.ts'
import type { Criterion, CycleSettings, Feedback, Scores } from './types.ts'

/** Gerador pseudoaleatório determinístico (mulberry32): a mesma semente gera a mesma simulação. */
const random = (seed: number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const hash = (value: string): number => {
  let h = 2166136261
  for (let i = 0; i < value.length; i += 1) h = Math.imul(h ^ value.charCodeAt(i), 16777619)
  return h >>> 0
}

const STRENGTHS = [
  'Interface clara e fácil de usar.',
  'Boa organização do código e do repositório.',
  'Proposta relevante para a comunidade.',
  'Apresentação segura e bem estruturada.',
  'Funcionalidades principais completas e estáveis.',
  'Ideia criativa e bem executada.',
  'Equipe demonstrou domínio das tecnologias.',
]

const IMPROVEMENTS = [
  'Melhorar a responsividade em celulares.',
  'Incluir mensagens de erro mais claras.',
  'Ampliar os testes automatizados.',
  'Documentar melhor a instalação.',
  'Revisar o contraste das cores.',
  'Reduzir o tempo de carregamento das telas.',
]

interface SimulationInput {
  seed: number
  criteria: Criterion[]
  criteriaVersion: number
  assignments: Array<{ id: string; projectId: string; participantEmail: string }>
  allowComments?: boolean
  /** Fração das atribuições enviadas (1 = todas). */
  completion?: number
}

/**
 * Gera avaliações fictícias plausíveis: cada projeto tem um nível de qualidade, cada critério uma
 * variação própria do projeto, cada avaliador uma tendência (mais rigoroso ou generoso), além de
 * ruído e algumas avaliações divergentes. Notas respeitam a escala de cada critério.
 */
const simulateEvaluations = (input: SimulationInput): Array<ReviewEvaluation & { evaluatorEmail: string }> => {
  const next = random(input.seed)
  const quality = new Map<string, number>()
  const criterionOffset = new Map<string, number>()
  const bias = new Map<string, number>()
  const completion = input.completion ?? 1
  const sorted = [...input.assignments].sort((a, b) => a.id.localeCompare(b.id))
  const result: Array<ReviewEvaluation & { evaluatorEmail: string }> = []
  for (const assignment of sorted) {
    if (completion < 1 && next() > completion) continue
    if (!quality.has(assignment.projectId)) quality.set(assignment.projectId, 0.55 + random(hash(assignment.projectId) ^ input.seed)() * 0.4)
    if (!bias.has(assignment.participantEmail)) bias.set(assignment.participantEmail, (next() - 0.5) * 0.16)
    const divergent = next() < 0.04
    const scores: Scores = {}
    for (const criterion of input.criteria) {
      const key = `${assignment.projectId}:${criterion.id}`
      if (!criterionOffset.has(key)) criterionOffset.set(key, (random(hash(key) ^ input.seed)() - 0.5) * 0.2)
      const ratio = quality.get(assignment.projectId)! + criterionOffset.get(key)! + bias.get(assignment.participantEmail)! + (next() - 0.5) * 0.16 - (divergent ? 0.35 : 0)
      const step = criterion.maxScore <= 10 ? 0.5 : 1
      const value = Math.round((Math.min(1, Math.max(0, ratio)) * criterion.maxScore) / step) * step
      scores[criterion.id] = Math.min(criterion.maxScore, Math.max(0, value))
    }
    const feedback: Feedback = input.allowComments === false
      ? { strengths: '', improvements: '' }
      : {
          strengths: next() < 0.7 ? STRENGTHS[Math.floor(next() * STRENGTHS.length)]! : '',
          improvements: next() < 0.5 ? IMPROVEMENTS[Math.floor(next() * IMPROVEMENTS.length)]! : '',
        }
    result.push({
      id: assignment.id,
      projectId: assignment.projectId,
      evaluatorEmail: assignment.participantEmail,
      status: 'submitted',
      scores,
      feedback,
      criteriaVersion: input.criteriaVersion,
    })
  }
  return result
}

interface PreviewInput {
  criteria: Criterion[]
  criteriaVersion: number
  settings: CycleSettings
  projects: Array<{ id: string; title: string; teamName: string; category?: string; memberEmails: string[] }>
  assignments: Array<{ id: string; projectId: string; status: 'pending' | 'waived' }>
  evaluations: ReviewEvaluation[]
  moderation?: Record<string, ModerationEntry>
  staffGrades?: Record<string, number | null>
}

/**
 * Apuração e publicação calculadas em memória, com o mesmo código da publicação real.
 * Nada é gravado: serve para a prévia ilustrativa e para conferir o que os alunos verão.
 */
const buildPreview = (input: PreviewInput) => {
  const submitted = input.evaluations.filter((evaluation) => evaluation.status === 'submitted' && evaluation.audience !== 'public').length
  const waived = input.assignments.filter((assignment) => assignment.status === 'waived').length
  const { all: review, audiences } = computeReviewByAudience({
    criteria: input.criteria,
    criteriaVersion: input.criteriaVersion,
    scale: input.settings.scoreScale,
    counters: { expected: input.assignments.length, submitted, waived },
    requireAllEvaluations: input.settings.requireAllEvaluations,
    projects: input.projects,
    assignments: input.assignments,
    evaluations: input.evaluations,
  })
  const publication = buildPublication(
    {
      version: 0,
      visibility: input.settings.resultsVisibility,
      showRanking: input.settings.showRanking,
      showOtherComments: input.settings.showOtherComments,
      minEvaluations: input.settings.minEvaluationsForDisclosure,
      composition: input.settings.academicComposition,
      certificates: publishedCertificates(input.settings),
      projects: review.projects,
      classStatistics: review.classStatistics,
      classCriterionAverages: review.classCriterionAverages,
      audiences,
      moderation: input.moderation ?? {},
      staffGrades: input.staffGrades ?? {},
    },
    null,
  )
  return { review, audiences, ...publication, counters: { expected: input.assignments.length, submitted, waived } }
}

/**
 * Votos fictícios do público geral para a prévia: alguns visitantes avaliam parte dos projetos,
 * com tendência um pouco diferente da turma.
 */
const simulatePublicVotes = (input: { seed: number; criteria: Criterion[]; criteriaVersion: number; projectIds: string[]; visitors?: number }) =>
  simulateEvaluations({
    seed: input.seed + 7919,
    criteria: input.criteria,
    criteriaVersion: input.criteriaVersion,
    completion: 0.6,
    assignments: Array.from({ length: input.visitors ?? 12 }, (_, n) => `visitante${n + 1}@aluno.ifsc.edu.br`)
      .flatMap((email) => input.projectIds.map((projectId) => ({ id: `pub__${projectId}__${email}`, projectId, participantEmail: email }))),
  }).map((evaluation) => ({ ...evaluation, audience: 'public' as const }))

export { simulateEvaluations, simulatePublicVotes, buildPreview, random, hash }
export type { SimulationInput, PreviewInput }
