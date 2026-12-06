import { useState } from 'react'
import { formatScore, weightedScore } from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useActor } from '../../../contexts/AuthContext.tsx'
import { useAction, useAsync } from '../../../hooks/useAsync.ts'
import { moderateEvaluation } from '../../../services/operations.ts'
import { staffCycleReads } from '../../../services/cachedReads.ts'
import { Alert, Badge, Card, Checkbox, Empty, Field, HelpButton, Input, Select, Spinner } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { formatDateTime } from '../../../utils/format.ts'
import type { CycleContext } from './types.ts'
import { useQueryParam } from '../../../utils/routes.ts'

const EvaluationsTab = ({ context }: { context: CycleContext }) => {
  const actor = useActor()
  const { classId, cycleId, cycle, projects, members } = context
  const data = useAsync(async () => {
    const reads = staffCycleReads(classId, cycleId)
    const [evaluations, publicEvaluations, moderation] = await Promise.all([reads.evaluations(), reads.publicEvaluations(), reads.moderation()])
    return {
      evaluations: [
        ...evaluations.map((item) => ({ ...item, audience: 'class' as const })),
        ...publicEvaluations.map((item) => ({ ...item, audience: 'public' as const })),
      ],
      moderation,
    }
  }, [classId, cycleId])
  const action = useAction()
  // Filtros na URL (?projeto=…&situacao=…&origem=…); sem situação, mostra as enviadas.
  const [rawProject, setRawProject] = useQueryParam('projeto')
  const [rawStatus, setRawStatus] = useQueryParam('situacao')
  const [rawOrigin, setRawOrigin] = useQueryParam('origem')
  const project = rawProject ?? ''
  const status = rawStatus === null ? 'submitted' : rawStatus === 'todas' ? '' : rawStatus
  const origin = rawOrigin ?? ''
  const setProject = (value: string) => setRawProject(value || null)
  const setStatus = (value: string) => setRawStatus(value === 'submitted' ? null : value || 'todas')
  const setOrigin = (value: string) => setRawOrigin(value || null)
  const [reasons, setReasons] = useState<Record<string, string>>({})
  const canModerate = cycle.status === 'closed' || cycle.status === 'published'
  const projectTitle = new Map(projects.map((item) => [item.id, item.title]))
  const nameOf = new Map(members.map((item) => [item.email, item.name || item.email]))

  if (data.loading && !data.data) return <Spinner />
  const evaluations = (data.data?.evaluations ?? [])
    .filter((item) => (!project || item.projectId === project) && (!status || item.status === status) && (!origin || item.audience === origin))
    .sort((a, b) => a.projectId.localeCompare(b.projectId) || a.evaluatorEmail.localeCompare(b.evaluatorEmail))

  const toggle = (id: string, key: 'hideStrengths' | 'hideImprovements', value: boolean) => {
    const current = data.data?.moderation[id]
    void action.run(id, async () => {
      await moderateEvaluation(db, actor, classId, cycleId, id, {
        hideStrengths: key === 'hideStrengths' ? value : current?.hideStrengths ?? false,
        hideImprovements: key === 'hideImprovements' ? value : current?.hideImprovements ?? false,
        reason: reasons[id] ?? current?.reason ?? '',
      })
      await data.reload()
    })
  }

  return (
    <div className="space-y-4">
      <Alert tone="info">Respostas individuais visíveis somente ao servidor responsável. As respostas originais não podem ser alteradas; a moderação apenas impede a divulgação de um comentário.{!canModerate && ' A moderação fica disponível após o encerramento.'} <HelpButton topic={ajudaCiclo.moderacao} /></Alert>
      {data.error && <Alert tone="danger">{data.error}</Alert>}
      {action.error && <Alert tone="danger">{action.error}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Field label="Projeto">{(id) => (
          <Select id={id} value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">Todos</option>
            {projects.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </Select>
        )}</Field>
        {(data.data?.evaluations ?? []).some((item) => item.audience === 'public') && (
          <Field label="Origem" help={ajudaCiclo.origem}>{(id) => (
            <Select id={id} value={origin} onChange={(e) => setOrigin(e.target.value)}>
              <option value="">Turma e público geral</option>
              <option value="class">Alunos da turma</option>
              <option value="public">Público geral</option>
            </Select>
          )}</Field>
        )}
        <Field label="Situação" help={ajudaCiclo.situacaoAvaliacao}>{(id) => (
          <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="submitted">Enviadas</option>
            <option value="draft">Rascunhos</option>
            <option value="">Todas</option>
          </Select>
        )}</Field>
      </div>
      {evaluations.length === 0 ? <Empty title="Nenhuma avaliação neste filtro" /> : (
        <ul className="space-y-3">
          {evaluations.map((evaluation) => {
            const score = weightedScore(evaluation.scores, cycle.criteria, cycle.settings.scoreScale)
            const moderation = data.data?.moderation[evaluation.id]
            return (
              <li key={evaluation.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{projectTitle.get(evaluation.projectId) ?? evaluation.projectId}</p>
                      <p className="text-xs text-slate-500">{evaluation.audience === 'public' && <Badge tone="info">Público geral</Badge>} Avaliador: {nameOf.get(evaluation.evaluatorEmail) ?? evaluation.evaluatorEmail} · {evaluation.submittedAt ? `enviada em ${formatDateTime(evaluation.submittedAt)}` : `atualizada em ${formatDateTime(evaluation.updatedAt)}`} · revisão {evaluation.revision}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={evaluation.status === 'submitted' ? 'success' : 'pending'}>{evaluation.status === 'submitted' ? 'Enviada' : 'Rascunho'}</Badge>
                      <span className="text-lg font-bold tabular-nums">{formatScore(score)}</span>
                    </div>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-5">
                    {cycle.criteria.map((criterion) => (
                      <div key={criterion.id}><dt className="text-xs text-slate-500">{criterion.name}</dt><dd className="tabular-nums">{formatScore(evaluation.scores[criterion.id] ?? null, 1)} / {criterion.maxScore}</dd></div>
                    ))}
                  </dl>
                  {(evaluation.feedback.strengths || evaluation.feedback.improvements) && (
                    <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                      <div className={moderation?.hideStrengths ? 'opacity-60' : ''}>
                        <p className="text-xs font-semibold text-slate-600">Pontos positivos {moderation?.hideStrengths && <Badge tone="danger">Oculto</Badge>}</p>
                        <p className="whitespace-pre-wrap">{evaluation.feedback.strengths || '—'}</p>
                      </div>
                      <div className={moderation?.hideImprovements ? 'opacity-60' : ''}>
                        <p className="text-xs font-semibold text-slate-600">Sugestões de melhoria {moderation?.hideImprovements && <Badge tone="danger">Oculto</Badge>}</p>
                        <p className="whitespace-pre-wrap">{evaluation.feedback.improvements || '—'}</p>
                      </div>
                    </div>
                  )}
                  {canModerate && evaluation.status === 'submitted' && (evaluation.feedback.strengths || evaluation.feedback.improvements) && (
                    <div className="mt-3 flex flex-wrap items-end gap-4 border-t border-slate-100 pt-3">
                      <Input aria-label="Motivo da moderação" className="max-w-xs" placeholder="Motivo da moderação" value={reasons[evaluation.id] ?? moderation?.reason ?? ''} onChange={(e) => setReasons({ ...reasons, [evaluation.id]: e.target.value })} />
                      <Checkbox label="Ocultar pontos positivos" checked={moderation?.hideStrengths ?? false} disabled={action.busy === evaluation.id} onChange={(value) => toggle(evaluation.id, 'hideStrengths', value)} />
                      <Checkbox label="Ocultar sugestões" checked={moderation?.hideImprovements ?? false} disabled={action.busy === evaluation.id} onChange={(value) => toggle(evaluation.id, 'hideImprovements', value)} />
                    </div>
                  )}
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default EvaluationsTab
