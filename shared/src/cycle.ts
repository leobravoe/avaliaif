import { MAX_CRITERIA, MAX_PROJECT_MEMBERS, PROJECTS_PER_RULES_BATCH, WRITE_BATCH_LIMIT } from './constants.ts'
import { normalizeEmail } from './emails.ts'
import { validateCertificateSettings } from './certificates.ts'
import type { Criterion, CycleCounters, CycleSettings, CycleStatus, ProjectReleaseMode, RubricBand } from './types.ts'

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/

/** Gera um identificador estável para um critério a partir do nome. */
const slugify = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'criterio'

/** Identificador determinístico da atribuição: um por par projeto/participante. */
const assignmentIdFor = (projectId: string, participantEmail: string): string =>
  `${projectId}__${normalizeEmail(participantEmail)}`

interface ConfigInput {
  title: string
  criteria: Criterion[]
  rubric: RubricBand[]
  settings: CycleSettings
  startAt: Date | null
  endAt: Date | null
}

/** Valida a configuração antes da abertura. Retorna mensagens legíveis; vazio significa válido. */
const validateCycleConfig = (input: ConfigInput): string[] => {
  const errors: string[] = []
  if (!input.title.trim()) errors.push('Informe o título do ciclo.')
  if (input.criteria.length === 0) errors.push('Cadastre ao menos um critério.')
  if (input.criteria.length > MAX_CRITERIA) errors.push(`Use no máximo ${MAX_CRITERIA} critérios.`)
  const ids = new Set<string>()
  input.criteria.forEach((criterion, index) => {
    const label = criterion.name.trim() || `Critério ${index + 1}`
    if (!criterion.name.trim()) errors.push(`O critério ${index + 1} precisa de um nome.`)
    if (!ID_PATTERN.test(criterion.id)) errors.push(`${label}: identificador inválido.`)
    if (ids.has(criterion.id)) errors.push(`${label}: identificador repetido.`)
    ids.add(criterion.id)
    if (!(criterion.weight > 0)) errors.push(`${label}: o peso deve ser maior que zero.`)
    if (!(criterion.maxScore > 0) || criterion.maxScore > 1000) errors.push(`${label}: nota máxima entre 1 e 1000.`)
  })
  const scale = input.settings.scoreScale
  if (!(scale > 0) || scale > 1000) errors.push('A escala da nota deve estar entre 1 e 1000.')
  const sorted = [...input.rubric].sort((a, b) => a.min - b.min)
  sorted.forEach((band, index) => {
    if (!band.label.trim()) errors.push(`Faixa ${index + 1} da rubrica sem classificação.`)
    if (band.min < 0 || band.max > 1 || band.min >= band.max) errors.push(`Faixa "${band.label}" com limites inválidos.`)
  })
  const peerWeight = input.settings.academicComposition.peerWeight
  if (peerWeight < 0 || peerWeight > 1) errors.push('O peso dos alunos na nota acadêmica deve estar entre 0% e 100%.')
  if (input.settings.minEvaluationsForDisclosure < 1) errors.push('A quantidade mínima para divulgação deve ser ao menos 1.')
  errors.push(...validateCertificateSettings(input.settings.certificates))
  if (!input.startAt || !input.endAt) errors.push('Informe a abertura e o prazo de encerramento.')
  else if (input.endAt.getTime() <= input.startAt.getTime()) errors.push('O prazo deve ser posterior à abertura.')
  return errors
}

/** Campos derivados usados pelas regras para validar as notas. */
const criteriaIndex = (criteria: Criterion[]): { criteriaIds: string[]; criteriaMax: Record<string, number> } => ({
  criteriaIds: criteria.map((criterion) => criterion.id),
  criteriaMax: Object.fromEntries(criteria.map((criterion) => [criterion.id, criterion.maxScore])),
})

interface RosterMember {
  email: string
  name: string
  studentNumber: string
}

interface ProjectRef {
  id: string
  memberEmails: string[]
}

interface PlannedAssignment {
  id: string
  projectId: string
  participantEmail: string
  participantName: string
}

interface PlannedParticipant extends RosterMember {
  projectIds: string[]
}

interface OpeningPlan {
  participants: PlannedParticipant[]
  assignments: PlannedAssignment[]
  warnings: string[]
  errors: string[]
}

/**
 * Monta o retrato de participantes e a matriz de avaliações obrigatórias.
 * A ordem é determinística: a mesma entrada gera os mesmos identificadores.
 */
const planOpening = (members: RosterMember[], projects: ProjectRef[], allowSelfEvaluation: boolean): OpeningPlan => {
  const warnings: string[] = []
  const errors: string[] = []
  const roster = new Map(members.map((member) => [normalizeEmail(member.email), member]))
  if (roster.size === 0) errors.push('A turma não possui alunos ativos.')
  if (projects.length === 0) errors.push('Cadastre ao menos um projeto.')

  const projectsByMember = new Map<string, string[]>()
  for (const project of projects) {
    if (project.memberEmails.length > MAX_PROJECT_MEMBERS) errors.push(`Projeto ${project.id} excede ${MAX_PROJECT_MEMBERS} integrantes.`)
    for (const raw of project.memberEmails) {
      const email = normalizeEmail(raw)
      if (!roster.has(email)) warnings.push(`${email} integra um projeto, mas não está ativo na turma.`)
      projectsByMember.set(email, [...(projectsByMember.get(email) ?? []), project.id])
    }
  }

  const sortedMembers = [...roster.entries()].sort(([a], [b]) => a.localeCompare(b))
  const sortedProjects = [...projects].sort((a, b) => a.id.localeCompare(b.id))
  const participants: PlannedParticipant[] = sortedMembers.map(([email, member]) => ({
    email,
    name: member.name,
    studentNumber: member.studentNumber,
    projectIds: projectsByMember.get(email) ?? [],
  }))
  const assignments: PlannedAssignment[] = []
  for (const participant of participants) {
    for (const project of sortedProjects) {
      const own = project.memberEmails.map(normalizeEmail).includes(participant.email)
      if (own && !allowSelfEvaluation) continue
      assignments.push({
        id: assignmentIdFor(project.id, participant.email),
        projectId: project.id,
        participantEmail: participant.email,
        participantName: participant.name,
      })
    }
  }
  for (const participant of participants) {
    if (participant.projectIds.length === 0) warnings.push(`${participant.email} não integra nenhum projeto.`)
    if (participant.projectIds.length > 1) warnings.push(`${participant.email} integra mais de um projeto.`)
  }
  if (assignments.length === 0 && errors.length === 0) errors.push('A configuração não gera nenhuma avaliação obrigatória.')
  return { participants, assignments, warnings, errors }
}

interface ReopenPlan {
  /** Atribuições que continuam valendo e são mantidas intactas (com dispensa, se houver). */
  keep: string[]
  /** Atribuições novas (projeto ou aluno incluído na edição). */
  create: PlannedAssignment[]
  /** Atribuições que deixam de existir (projeto excluído, aluno fora da turma). */
  remove: string[]
  counters: { expected: number; submitted: number; waived: number }
  /** Avaliações enviadas que deixam de contar porque a atribuição foi removida. */
  ignoredSubmitted: number
  /** Rascunhos guardados que deixam de aparecer pelo mesmo motivo. */
  ignoredDrafts: number
}

/**
 * Compara as atribuições gravadas com o novo plano, ao reabrir um ciclo editado. O que continua
 * valendo é preservado (avaliações enviadas, rascunhos e dispensas); o resto é recalculado.
 */
const planReopen = (
  existing: Array<{ id: string; status: 'pending' | 'waived' }>,
  evaluations: Array<{ id: string; status: 'draft' | 'submitted' }>,
  plan: OpeningPlan,
): ReopenPlan => {
  const planned = new Map(plan.assignments.map((assignment) => [assignment.id, assignment]))
  const current = new Map(existing.map((assignment) => [assignment.id, assignment]))
  const keep = existing.filter((assignment) => planned.has(assignment.id)).map((assignment) => assignment.id)
  const kept = new Set(keep)
  const submitted = evaluations.filter((evaluation) => evaluation.status === 'submitted')
  return {
    keep,
    create: plan.assignments.filter((assignment) => !current.has(assignment.id)),
    remove: existing.filter((assignment) => !planned.has(assignment.id)).map((assignment) => assignment.id),
    counters: {
      expected: plan.assignments.length,
      submitted: submitted.filter((evaluation) => kept.has(evaluation.id) && current.get(evaluation.id)!.status === 'pending').length,
      waived: keep.filter((id) => current.get(id)!.status === 'waived').length,
    },
    ignoredSubmitted: submitted.filter((evaluation) => !planned.has(evaluation.id)).length,
    ignoredDrafts: evaluations.filter((evaluation) => evaluation.status === 'draft' && !planned.has(evaluation.id)).length,
  }
}

/** Divide escritas em lotes que respeitam o limite do Firestore. */
const chunk = <T>(items: T[], size = WRITE_BATCH_LIMIT): T[][] => {
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size))
  return chunks
}

/**
 * Divide escritas em lotes que tocam no máximo `maxKeys` chaves distintas (por exemplo, projetos
 * que a regra de cada documento lê). Itens sem chave (`null`) não contam. A ordem é preservada;
 * agrupe os itens pela chave antes para gerar menos lotes.
 */
const chunkByKey = <T>(items: T[], keyOf: (item: T) => string | null, maxKeys = PROJECTS_PER_RULES_BATCH, size = WRITE_BATCH_LIMIT): T[][] => {
  const chunks: T[][] = []
  let current: T[] = []
  let keys = new Set<string>()
  for (const item of items) {
    const key = keyOf(item)
    const opensKey = key !== null && !keys.has(key)
    if (current.length >= size || (opensKey && keys.size >= maxKeys)) {
      chunks.push(current)
      current = []
      keys = new Set()
    }
    current.push(item)
    if (key !== null) keys.add(key)
  }
  if (current.length) chunks.push(current)
  return chunks
}

type CyclePhase =
  | 'draft'
  | 'opening'
  | 'editing'
  | 'scheduled'
  | 'evaluating'
  | 'awaiting'
  | 'ready'
  | 'review'
  | 'published'
  | 'archived'

const PHASE_LABELS: Record<CyclePhase, string> = {
  draft: 'Rascunho',
  opening: 'Abrindo',
  editing: 'Em edição — avaliações pausadas',
  scheduled: 'Agendado',
  evaluating: 'Em avaliação',
  awaiting: 'Aguardando pendências',
  ready: 'Pronto para encerramento',
  review: 'Em revisão',
  published: 'Resultados publicados',
  archived: 'Arquivado',
}

/** Nome de cada visibilidade dos resultados, igual em todas as telas. */
const VISIBILITY_LABELS: Record<CycleSettings['resultsVisibility'], string> = {
  private: 'Privado',
  comparative: 'Comparativo',
  shared: 'Compartilhado',
  open: 'Aberto à turma',
}

/** O que os alunos veem em cada visibilidade, numa frase (ajuda e dicas dos campos). */
const VISIBILITY_SUMMARIES: Record<CycleSettings['resultsVisibility'], string> = {
  private: 'cada equipe vê apenas a própria nota, gráficos e comentários.',
  comparative: 'inclui a média da turma e a comparação do projeto com ela.',
  shared: 'inclui também as notas dos demais projetos, sem os comentários deles.',
  open: 'todos os alunos da turma veem os resultados completos de todos os projetos e podem comparar.',
}

const pendingCount = (counters: CycleCounters): number =>
  Math.max(0, counters.expected - counters.submitted - counters.waived)

/** Estado apresentado ao usuário, calculado a partir do estado armazenado e do relógio. */
const derivePhase = (status: CycleStatus, counters: CycleCounters, startAt: number, endAt: number, now: number): CyclePhase => {
  switch (status) {
    case 'draft':
      return 'draft'
    case 'opening':
      return 'opening'
    case 'editing':
      return 'editing'
    case 'closed':
      return 'review'
    case 'published':
      return 'published'
    case 'archived':
      return 'archived'
    case 'open': {
      if (counters.expected > 0 && pendingCount(counters) === 0) return 'ready'
      if (now < startAt) return 'scheduled'
      if (now >= endAt) return 'awaiting'
      return 'evaluating'
    }
  }
}

/** Modo de liberação das avaliações; ciclos anteriores à opção liberam tudo na abertura. */
const projectReleaseMode = (settings: Pick<CycleSettings, 'projectRelease'>): ProjectReleaseMode =>
  settings.projectRelease === 'manual' ? 'manual' : 'all'

/**
 * Se o projeto aceita avaliações: no modo `all`, sempre; no modo `manual`, só depois que o servidor
 * o libera. É a mesma condição que as regras aplicam às avaliações e aos votos do público geral.
 */
const isProjectReleased = (
  cycle: { settings: Pick<CycleSettings, 'projectRelease'>; releasedProjects?: Record<string, unknown> | null },
  projectId: string,
): boolean => projectReleaseMode(cycle.settings) === 'all' || Object.hasOwn(cycle.releasedProjects ?? {}, projectId)

/** Id de projeto aceito pelas regras: minúsculas, números e hífen, sem "_" nem "@". */
const isProjectId = (value: string): boolean => ID_PATTERN.test(value)

export {
  slugify,
  projectReleaseMode,
  isProjectReleased,
  isProjectId,
  assignmentIdFor,
  validateCycleConfig,
  criteriaIndex,
  planOpening,
  planReopen,
  chunk,
  chunkByKey,
  derivePhase,
  pendingCount,
  PHASE_LABELS,
  VISIBILITY_LABELS,
  VISIBILITY_SUMMARIES,
}
export type { ReopenPlan, ConfigInput, RosterMember, ProjectRef, PlannedAssignment, PlannedParticipant, OpeningPlan, CyclePhase }
