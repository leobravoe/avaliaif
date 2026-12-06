import { useState } from 'react'
import { academicGrade, formatScore, projectCategory, rubricLabel } from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useActor } from '../../../contexts/AuthContext.tsx'
import { formatDateTime } from '../../../utils/format.ts'
import { useAction, useAsync } from '../../../hooks/useAsync.ts'
import { saveStaffGrade } from '../../../services/operations.ts'
import { staffCycleReads } from '../../../services/cachedReads.ts'
import { CriteriaRadar, DistributionChart, ScoreBars } from '../../../components/charts/index.tsx'
import { Alert, Badge, Button, Card, Checkbox, Field, HelpButton, Input, Select, Spinner, Stat } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { AUDIENCE_LABELS, type AudienceFilter } from '../../../components/results/ResultView.tsx'
import { type CategoryChoice, CategoryFilter, categoriesOf, inCategory, positionsBy } from '../../../components/results/CategoryFilter.tsx'
import type { CycleContext } from './types.ts'
import { useAudienceParam, useQueryParam } from '../../../utils/routes.ts'

const ResultsTab = ({ context }: { context: CycleContext }) => {
  const { classId, cycleId, cycle } = context
  const data = useAsync(async () => {
    const reads = staffCycleReads(classId, cycleId)
    const [input, grades] = await Promise.all([reads.reviewInput(), reads.grades()])
    return { ...input, grades }
  }, [classId, cycleId])
  const action = useAction()
  const actor = useActor()
  const [compare, setCompare] = useState<string[]>([])
  const [gradeDraft, setGradeDraft] = useState<Record<string, string>>({})
  // Público e categoria ficam na URL (?publico=…&categoria=…): o F5 mantém o filtro.
  const [audience, setAudience] = useAudienceParam()
  const [rawCategory, setCategory] = useQueryParam('categoria')
  const scale = cycle.settings.scoreScale
  const composition = cycle.settings.academicComposition
  // A nota do servidor fica fixa a partir da publicação (SEG-06): para corrigi-la, revogue a publicação.
  const gradesLocked = !['open', 'editing', 'closed'].includes(cycle.status)

  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data) return <Alert tone="danger">{data.error}</Alert>
  const { grades, audiences } = data.data
  // Consistência e pendências sempre pela apuração completa; números pelo público escolhido.
  const full = data.data.review
  const review = (audience !== 'all' && audiences?.[audience]) || full
  const categories = categoriesOf(review.projects)
  const category: CategoryChoice = rawCategory !== null && categories.some((item) => item.name === rawCategory) ? rawCategory : null
  const projects = inCategory(review.projects, category)
  const ranked = [...projects].sort((a, b) => (b.statistics?.average ?? -1) - (a.statistics?.average ?? -1))
  const best = ranked[0]?.statistics ? ranked[0] : null
  const evaluated = projects.filter((project) => project.statistics).length
  const comparing = review.projects.filter((project) => compare.includes(project.projectId))
  const positions = positionsBy(projects, (project) => project.statistics?.average)
  // Com uma categoria escolhida, as médias de referência passam a ser as da categoria.
  const mean = (values: Array<number | null | undefined>) => {
    const valid = values.filter((value): value is number => typeof value === 'number')
    return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null
  }
  const groupAverage = category === null ? review.classStatistics?.average ?? null : mean(projects.map((project) => project.statistics?.average))
  const groupCriteria = category === null
    ? review.classCriterionAverages
    : Object.fromEntries(cycle.criteria.map((criterion) => [criterion.id, mean(projects.map((project) => project.criterionAverages[criterion.id]))]))
  const groupLabel = category === null ? 'turma' : `categoria ${category}`

  return (
    <div className="space-y-6">
      <Alert tone={cycle.status === 'open' ? 'pending' : 'info'} title="Resultados preliminares — visíveis apenas para você">
        {cycle.status === 'open'
          ? 'O ciclo ainda está aberto; os números mudam com novos envios. Rascunhos não entram no cálculo.'
          : 'Calculados a partir das avaliações enviadas e válidas. A publicação aos alunos é feita na aba Publicação.'}
      </Alert>
      {full.issues.length > 0 && (
        <Alert tone="pending" title="Pontos de atenção na apuração"><ul className="list-disc pl-4">{full.issues.map((issue) => <li key={issue.code + issue.message}>{issue.message}</li>)}</ul></Alert>
      )}
      {audiences && (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Avaliações consideradas" help={ajudaCiclo.publicoConsiderado} hint={`${full.publicEvaluations} votos do público geral recebidos.`}>{(id, d) => (
            <Select id={id} aria-describedby={d} value={audience} onChange={(e) => setAudience(e.target.value as AudienceFilter)}>
              {(Object.keys(AUDIENCE_LABELS) as AudienceFilter[]).map((key) => <option key={key} value={key}>{AUDIENCE_LABELS[key]}</option>)}
            </Select>
          )}</Field>
        </div>
      )}
      <CategoryFilter categories={categories} value={category} onChange={(value) => { setCategory(value); setCompare([]) }} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={category === null ? 'Nota média geral' : `Nota média — ${category}`} value={formatScore(groupAverage)} hint="Média entre projetos" help={ajudaCiclo.notaMediaGeral} />
        <Stat label="Maior média" value={formatScore(best?.statistics?.average)} hint={best?.title} />
        <Stat label="Projetos avaliados" value={evaluated} hint={`${evaluated} de ${projects.length}`} />
        <Stat label="Avaliações válidas" help={ajudaCiclo.avaliacoesValidas} value={projects.reduce((sum, project) => sum + (project.statistics?.validEvaluations ?? 0), 0)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <ScoreBars title={category === null ? 'Desempenho dos projetos' : `Desempenho dos projetos — ${category}`} description={`Média ponderada de cada projeto, escala 0 a ${scale}.`} max={scale} data={ranked.map((project) => ({ label: project.title, value: project.statistics?.average ?? null }))} />
        <ScoreBars title="Desempenho médio por critério" description={`Média da ${groupLabel} em cada critério, normalizada para a escala.`} max={scale} data={cycle.criteria.map((criterion) => ({ label: criterion.name, value: groupCriteria[criterion.id] ?? null }))} />
      </div>
      <Card title="Comparativo entre projetos">
        <div className="mb-3 flex flex-wrap gap-4">
          {projects.map((project) => (
            <Checkbox key={project.projectId} label={project.title} checked={compare.includes(project.projectId)} onChange={(value) => setCompare(value ? [...compare, project.projectId].slice(-4) : compare.filter((id) => id !== project.projectId))} />
          ))}
        </div>
        {comparing.length > 0 && (
          <CriteriaRadar title="Critérios por projeto" description="Até quatro projetos sobre os mesmos critérios." max={scale} criteria={cycle.criteria} series={[
            ...comparing.map((project) => ({ name: project.title, values: project.criterionAverages })),
            { name: category === null ? 'Média da turma' : `Média — ${category}`, values: groupCriteria },
          ]} />
        )}
      </Card>
      <div className="space-y-4">
        {ranked.map((project, index) => {
          const stats = project.statistics
          const grade = grades[project.projectId]?.grade ?? null
          const composed = composition.enabled ? academicGrade(stats?.average ?? null, grade, composition.peerWeight) : null
          return (
            <Card key={project.projectId} title={project.title} help={index === 0 ? ajudaCiclo.estatisticas : undefined} actions={
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{projectCategory(project)}{positions.get(project.projectId) ? ` · ${positions.get(project.projectId)}º${category === null ? ' geral' : ''}` : ''}</Badge>
                {stats && <Badge tone="info">{rubricLabel(stats.average, scale, cycle.rubric)}</Badge>}
              </span>
            }>
              {!stats ? <p className="text-sm text-slate-600">Sem avaliações válidas. O projeto não recebe nota zero automaticamente.</p> : (
                <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
                  <div>
                    <dl className="grid grid-cols-3 gap-3 text-sm">
                      {([['Média', stats.average], ['Mediana', stats.median], ['Desvio padrão', stats.standardDeviation], ['Mínima', stats.minimum], ['Máxima', stats.maximum]] as const).map(([label, value]) => (
                        <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="text-lg font-semibold tabular-nums">{formatScore(value)}</dd></div>
                      ))}
                      <div><dt className="text-xs text-slate-500">Avaliações</dt><dd className="text-lg font-semibold">{stats.validEvaluations}</dd></div>
                    </dl>
                    <table className="mt-3 w-full text-sm">
                      <caption className="text-left text-xs font-semibold text-slate-600">Média por critério</caption>
                      <tbody>{cycle.criteria.map((criterion) => <tr key={criterion.id} className="border-t border-slate-100"><th scope="row" className="py-1 text-left font-normal">{criterion.name} <span className="text-xs text-slate-500">({criterion.weight})</span></th><td className="text-right tabular-nums">{formatScore(project.criterionAverages[criterion.id])}</td></tr>)}</tbody>
                    </table>
                    {project.divergentEvaluationIds.length > 0 && (
                      <p className="mt-2 text-xs text-amber-800">{project.divergentEvaluationIds.length} avaliação(ões) muito divergente(s) da média. Revise na aba Avaliações; nenhuma resposta é alterada automaticamente.</p>
                    )}
                    {composition.enabled && (
                      <div className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">
                        <p className="font-semibold">Composição da nota acadêmica</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <label className="text-xs text-slate-600" htmlFor={`grade-${project.projectId}`}>Nota do servidor</label>
                          <HelpButton topic={ajudaCiclo.notaServidor} note={gradesLocked ? 'Neste ciclo, a nota do servidor está fixa porque os resultados já foram publicados.' : undefined} />
                          <Input id={`grade-${project.projectId}`} type="number" min={0} max={scale} step="any" className="w-24" disabled={gradesLocked} value={gradeDraft[project.projectId] ?? (grade ?? '')} onChange={(e) => setGradeDraft({ ...gradeDraft, [project.projectId]: e.target.value })} />
                          <Button variant="secondary" className="min-h-8 px-3" disabled={gradesLocked} busy={action.busy === project.projectId} onClick={() => void action.run(project.projectId, async () => {
                            const raw = gradeDraft[project.projectId]
                            const value = raw === undefined || raw === '' ? null : Number(raw)
                            await saveStaffGrade(db, actor, classId, cycleId, project.projectId, value, '')
                            await data.reload()
                          })}>Salvar</Button>
                        </div>
                        {grades[project.projectId]?.updatedByEmail && <p className="mt-2 text-xs text-slate-600">Gravada por {grades[project.projectId]!.updatedByEmail} em {formatDateTime(grades[project.projectId]!.updatedAt)}.</p>}
                        {gradesLocked && <p className="mt-2 text-xs text-slate-600">A nota fica fixa depois da publicação. Para corrigi-la, revogue a publicação na aba Publicação, com justificativa, e publique de novo.</p>}
                        <p className="mt-2">Pares ({Math.round(composition.peerWeight * 100)}%): {formatScore(stats.average)} · Servidor ({Math.round((1 - composition.peerWeight) * 100)}%): {formatScore(grade)} → <strong>Nota acadêmica: {formatScore(composed?.finalScore)}</strong></p>
                      </div>
                    )}
                  </div>
                  <DistributionChart title="Distribuição das notas" description="Quantidade de avaliações por faixa da nota ponderada." buckets={project.distribution} />
                </div>
              )}
            </Card>
          )
        })}
      </div>
      {action.error && <Alert tone="danger">{action.error}</Alert>}
    </div>
  )
}

export default ResultsTab
