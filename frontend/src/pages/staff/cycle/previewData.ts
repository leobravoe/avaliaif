import { useMemo } from 'react'
import { type CycleSettings, type ReviewEvaluation, VISIBILITY_LABELS, buildPreview, planOpening, projectCategory, simulateEvaluations, simulatePublicVotes } from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useAsync } from '../../../hooks/useAsync.ts'
import { listAssignments, listModeration, listStaffGrades, loadReviewInput } from '../../../services/operations.ts'
import { useQueryParam } from '../../../utils/routes.ts'
import type { CycleContext } from './types.ts'

type Visibility = CycleSettings['resultsVisibility']

const COMPLETIONS = { '100': 1, '85': 0.85, '50': 0.5 } as const

interface PreviewOptions {
  source: 'simulated' | 'real'
  completion: keyof typeof COMPLETIONS
  seed: number
  visibility: Visibility
}

/**
 * Opções da prévia guardadas na URL (?fonte=reais&participacao=85&semente=3&visibilidade=open),
 * para o F5 manter a simulação e a tela do celular (iframe) usar a mesma.
 */
const usePreviewOptions = (cycle: CycleContext['cycle']) => {
  const [rawSource, setSource] = useQueryParam('fonte')
  const [rawCompletion, setCompletion] = useQueryParam('participacao')
  const [rawSeed, setSeed] = useQueryParam('semente')
  const [rawVisibility, setVisibility] = useQueryParam('visibilidade')
  const opened = !['draft', 'opening'].includes(cycle.status)
  const options: PreviewOptions = {
    source: rawSource === 'reais' && opened ? 'real' : 'simulated',
    completion: rawCompletion && rawCompletion in COMPLETIONS ? (rawCompletion as PreviewOptions['completion']) : '100',
    seed: Math.max(1, Number.parseInt(rawSeed ?? '1', 10) || 1),
    visibility: rawVisibility && rawVisibility in VISIBILITY_LABELS ? (rawVisibility as Visibility) : cycle.settings.resultsVisibility,
  }
  return {
    options,
    opened,
    setSource: (value: PreviewOptions['source']) => setSource(value === 'real' ? 'reais' : null),
    setCompletion: (value: PreviewOptions['completion']) => setCompletion(value === '100' ? null : value),
    nextSeed: () => setSeed(String(options.seed + 1)),
    setVisibility: (value: Visibility) => setVisibility(value === cycle.settings.resultsVisibility ? null : value),
  }
}

/**
 * Apuração e publicação calculadas em memória com o mesmo código da publicação real. Com dados
 * simulados, gera avaliações fictícias e determinísticas (mesma semente, mesmo resultado).
 */
const usePreviewData = (context: Pick<CycleContext, 'classId' | 'cycleId' | 'cycle' | 'projects' | 'members'>, options: PreviewOptions, enabled = true) => {
  const { classId, cycleId, cycle, projects, members } = context
  const opened = !['draft', 'opening'].includes(cycle.status)
  const publicVoting = cycle.settings.publicVoting === true
  const data = useAsync(async () => {
    if (!enabled) return null
    if (options.source === 'real') {
      const [input, moderation, grades] = await Promise.all([
        loadReviewInput(db, classId, cycleId),
        listModeration(db, classId, cycleId),
        listStaffGrades(db, classId, cycleId),
      ])
      return {
        assignments: input.assignments.map((item) => ({ id: item.id, projectId: item.projectId, participantEmail: item.participantEmail, status: item.status })),
        evaluations: [
          ...input.evaluations.map((item): ReviewEvaluation => ({ id: item.id, projectId: item.projectId, status: item.status, scores: item.scores, feedback: item.feedback, criteriaVersion: item.criteriaVersion, audience: 'class' })),
          ...input.publicEvaluations.map((item): ReviewEvaluation => ({ id: item.id, projectId: item.projectId, status: item.status, scores: item.scores, feedback: item.feedback, criteriaVersion: item.criteriaVersion, audience: 'public' })),
        ],
        moderation,
        grades: Object.fromEntries(Object.entries(grades).map(([id, grade]) => [id, grade.grade])),
      }
    }
    const assignments = opened
      ? (await listAssignments(db, classId, cycleId)).map((item) => ({ id: item.id, projectId: item.projectId, participantEmail: item.participantEmail, status: item.status }))
      : planOpening(members.filter((member) => member.status === 'active'), projects, cycle.settings.allowSelfEvaluation).assignments.map((item) => ({ ...item, status: 'pending' as const }))
    return { assignments, evaluations: null, moderation: {}, grades: {} }
  }, [enabled, options.source, classId, cycleId, opened, members, projects, cycle.settings.allowSelfEvaluation])

  const preview = useMemo(() => {
    if (!data.data) return null
    const evaluations = data.data.evaluations ?? [
      ...simulateEvaluations({
        seed: options.seed,
        criteria: cycle.criteria,
        criteriaVersion: cycle.criteriaVersion,
        assignments: data.data.assignments.filter((item) => item.status === 'pending'),
        allowComments: cycle.settings.allowComments,
        completion: COMPLETIONS[options.completion],
      }),
      ...(publicVoting ? simulatePublicVotes({ seed: options.seed, criteria: cycle.criteria, criteriaVersion: cycle.criteriaVersion, projectIds: projects.map((project) => project.id) }) : []),
    ]
    return buildPreview({
      criteria: cycle.criteria,
      criteriaVersion: cycle.criteriaVersion,
      settings: { ...cycle.settings, resultsVisibility: options.visibility },
      projects: projects.map((project) => ({ id: project.id, title: project.title, teamName: project.teamName, category: projectCategory(project), memberEmails: project.memberEmails })),
      assignments: data.data.assignments,
      evaluations,
      moderation: data.data.moderation,
      staffGrades: data.data.grades,
    })
  }, [data.data, options.seed, options.completion, options.visibility, cycle, projects, publicVoting])

  return { preview, loading: data.loading, error: data.error }
}

export { VISIBILITY_LABELS, usePreviewOptions, usePreviewData }
export type { PreviewOptions, Visibility }
