import { useState } from 'react'
import { Download } from 'lucide-react'
import { formatScore, projectCategory, weightedScore } from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useAction, useAsync } from '../../../hooks/useAsync.ts'
import { loadPublishedResults } from '../../../services/operations.ts'
import { staffCycleReads } from '../../../services/cachedReads.ts'
import { Alert, Button, Card, Field, Select, Spinner } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { type Table, exportCsv, exportPdf, exportXlsx } from '../../../utils/exporters.ts'
import { formatDateTime } from '../../../utils/format.ts'
import { projectReportSections } from '../../../utils/projectReport.ts'
import type { CycleContext } from './types.ts'

const round = (value: number | null | undefined) => (typeof value === 'number' ? Math.round(value * 100) / 100 : null)

const ReportsTab = ({ context }: { context: CycleContext }) => {
  const { classId, cycleId, cycle, turma } = context
  const data = useAsync(async () => {
    const reads = staffCycleReads(classId, cycleId)
    const [input, participants, publications, moderation, grades] = await Promise.all([
      reads.reviewInput(),
      reads.participants(),
      reads.publications(),
      reads.moderation(),
      reads.grades(),
    ])
    return { ...input, participants, publications, moderation, grades }
  }, [classId, cycleId])
  const action = useAction()
  const [projectId, setProjectId] = useState('')

  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data) return <Alert tone="danger">{data.error}</Alert>
  const { review, assignments, evaluations, publicEvaluations, audiences, participants, publications, moderation, grades, projects } = data.data
  const base = `${turma.name}-${cycle.title}`
  const criteria = cycle.criteria
  const scale = cycle.settings.scoreScale
  const nameOf = new Map(participants.map((item) => [item.email, item.name || item.email]))
  const titleOf = new Map(projects.map((item) => [item.id, item.title]))
  const submittedIds = new Set(evaluations.filter((item) => item.status === 'submitted').map((item) => item.id))

  const consolidated: Table = {
    name: 'Notas consolidadas',
    headers: [
      'Projeto', 'Equipe', 'Categoria', 'Avaliações', 'Média', 'Mediana', 'Desvio padrão', 'Mínima', 'Máxima',
      ...(audiences ? ['Avaliações da turma', 'Média da turma', 'Votos do público geral', 'Média do público geral'] : []),
      ...(cycle.settings.academicComposition.enabled ? ['Nota do servidor'] : []),
    ],
    rows: review.projects.map((project) => {
      const ofAudience = (audience: 'class' | 'public') => audiences?.[audience].projects.find((item) => item.projectId === project.projectId)?.statistics
      return [
        project.title, project.teamName, projectCategory(project), project.statistics?.validEvaluations ?? 0, round(project.statistics?.average), round(project.statistics?.median),
        round(project.statistics?.standardDeviation), round(project.statistics?.minimum), round(project.statistics?.maximum),
        ...(audiences ? [ofAudience('class')?.validEvaluations ?? 0, round(ofAudience('class')?.average), ofAudience('public')?.validEvaluations ?? 0, round(ofAudience('public')?.average)] : []),
        ...(cycle.settings.academicComposition.enabled ? [grades[project.projectId]?.grade ?? null] : []),
      ]
    }),
  }
  const byCriterion: Table = {
    name: 'Notas por critério',
    headers: ['Projeto', ...criteria.map((item) => `${item.name} (peso ${item.weight})`)],
    rows: [
      ...review.projects.map((project) => [project.title, ...criteria.map((item) => round(project.criterionAverages[item.id]))]),
      ['Média da turma', ...criteria.map((item) => round(review.classCriterionAverages[item.id]))],
    ],
  }
  const participationRows = participants.map((participant) => {
    const own = assignments.filter((item) => item.participantEmail === participant.email)
    const done = own.filter((item) => submittedIds.has(item.id)).length
    const waived = own.filter((item) => item.status === 'waived').length
    return { participant, required: own.length, done, waived, pending: own.length - done - waived }
  })
  const participation: Table = {
    name: 'Participação',
    headers: ['Aluno', 'E-mail', 'Matrícula', 'Obrigatórias', 'Concluídas', 'Dispensadas', 'Pendentes'],
    rows: participationRows.map((row) => [row.participant.name, row.participant.email, row.participant.studentNumber, row.required, row.done, row.waived, row.pending]),
  }
  const pendingTable: Table = {
    name: 'Pendências',
    headers: ['Aluno', 'E-mail', 'Projeto pendente'],
    rows: assignments.filter((item) => item.status === 'pending' && !submittedIds.has(item.id)).map((item) => [nameOf.get(item.participantEmail) ?? '', item.participantEmail, titleOf.get(item.projectId) ?? item.projectId]),
  }
  const waiversTable: Table = {
    name: 'Dispensas',
    headers: ['Aluno', 'Projeto', 'Motivo', 'Data'],
    rows: assignments.filter((item) => item.status === 'waived').map((item) => [nameOf.get(item.participantEmail) ?? item.participantEmail, titleOf.get(item.projectId) ?? '', item.waiverReason, formatDateTime(item.waivedAt)]),
  }
  const individual: Table = {
    name: 'Avaliações individuais',
    headers: ['Projeto', 'Origem', 'Avaliador', 'E-mail', 'Situação', 'Enviada em', 'Revisão', ...criteria.map((item) => item.name), 'Nota ponderada', 'Pontos positivos', 'Sugestões'],
    rows: [...evaluations.map((item) => ({ ...item, origin: 'Turma' })), ...publicEvaluations.map((item) => ({ ...item, origin: 'Público geral' }))].map((item) => [
      titleOf.get(item.projectId) ?? item.projectId, item.origin, nameOf.get(item.evaluatorEmail) ?? '', item.evaluatorEmail, item.status === 'submitted' ? 'Enviada' : 'Rascunho',
      formatDateTime(item.submittedAt), item.revision, ...criteria.map((criterion) => item.scores[criterion.id] ?? null),
      round(weightedScore(item.scores, criteria, scale)), item.feedback.strengths, item.feedback.improvements,
    ]),
  }
  const comments: Table = {
    name: 'Comentários',
    headers: ['Projeto', 'Pontos positivos', 'Sugestões de melhoria', 'Moderação'],
    rows: review.projects.flatMap((project) => project.feedback.map((item) => {
      const mod = moderation[item.evaluationId]
      return [project.title, item.strengths, item.improvements, mod ? [mod.hideStrengths && 'positivos ocultos', mod.hideImprovements && 'sugestões ocultas'].filter(Boolean).join(', ') : '']
    })),
  }
  const history: Table = {
    name: 'Publicações',
    headers: ['Versão', 'Situação', 'Visibilidade', 'Criada', 'Encerrada', 'Motivo'],
    rows: publications.map((item) => [item.version, item.status, item.visibility, formatDateTime(item.createdAt), formatDateTime(item.endedAt), item.endReason ?? '']),
  }

  const generalPdf = () => exportPdf(`Relatório geral — ${cycle.title}`, `${turma.name} · ${turma.year} · versão do servidor (contém dados restritos)`, [
    { title: 'Participação', paragraphs: [`Esperadas: ${cycle.counters.expected} · Recebidas: ${cycle.counters.submitted} · Dispensadas: ${cycle.counters.waived}`, `Média geral entre projetos: ${formatScore(review.classStatistics?.average)}`] },
    { title: 'Desempenho dos projetos', bars: review.projects.map((project) => ({ label: project.title, value: project.statistics?.average ?? null, max: scale })) },
    { title: 'Desempenho médio por critério', bars: criteria.map((item) => ({ label: item.name, value: review.classCriterionAverages[item.id] ?? null, max: scale })) },
    { title: 'Notas consolidadas', table: consolidated },
    { title: 'Dispensas', table: waiversTable.rows.length ? waiversTable : undefined, paragraphs: waiversTable.rows.length ? [] : ['Nenhuma dispensa registrada.'] },
  ], `${base}-relatorio-geral`)

  const projectPdf = (audience: 'staff' | 'team') => action.run(`pdf-${audience}`, async () => {
    const project = review.projects.find((item) => item.projectId === projectId)
    if (!project) return
    const info = projects.find((item) => item.id === projectId)
    if (audience === 'team') {
      if (!cycle.activePublicationId) throw new Error('A versão para a equipe usa a publicação ativa. Publique os resultados primeiro.')
      const published = await loadPublishedResults(db, null, classId, cycleId, cycle.activePublicationId)
      const result = published.results.find((item) => item.projectId === projectId)
      if (!result) throw new Error('Projeto ausente na publicação ativa.')
      await exportPdf(`${result.projectTitle}`, `${cycle.title} · ${turma.name} · versão para a equipe (publicação v${published.publication.version})`,
        projectReportSections(result, published.overview, published.publication.criteria, scale, info?.memberNames ?? []), `${base}-${result.projectTitle}-equipe`)
      return
    }
    await exportPdf(project.title, `${cycle.title} · ${turma.name} · versão do servidor (preliminar, contém dados restritos)`, [
      { title: 'Identificação', paragraphs: [`Equipe: ${project.teamName || '—'}`, `Categoria: ${projectCategory(project)}`, `Integrantes: ${info?.memberNames.join(', ') || '—'}`] },
      { title: 'Nota entre pares', paragraphs: [`Média: ${formatScore(project.statistics?.average)} · Mediana: ${formatScore(project.statistics?.median)} · Desvio: ${formatScore(project.statistics?.standardDeviation)} · Avaliações: ${project.statistics?.validEvaluations ?? 0}`] },
      { title: 'Média por critério', bars: criteria.map((item) => ({ label: item.name, value: project.criterionAverages[item.id] ?? null, max: scale })) },
      { title: 'Distribuição', table: { headers: ['Faixa', 'Avaliações'], rows: project.distribution.map((bucket) => [`${formatScore(bucket.min, 1)} a ${formatScore(bucket.max, 1)}`, bucket.count]) } },
      { title: 'Feedback recebido', list: project.feedback.flatMap((item) => [item.strengths && `+ ${item.strengths}`, item.improvements && `→ ${item.improvements}`].filter(Boolean) as string[]) },
    ], `${base}-${project.title}-servidor`)
  })

  const row = (label: string, buttons: Array<{ label: string; run: () => unknown }>) => (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="text-sm">{label}</span>
      <span className="flex flex-wrap gap-1">
        {buttons.map((button) => (
          <Button key={button.label} variant="secondary" className="min-h-8 px-3 text-xs" icon={<Download className="size-3.5" aria-hidden />} busy={action.busy === `${label}-${button.label}`} onClick={() => void action.run(`${label}-${button.label}`, async () => { await button.run() })}>{button.label}</Button>
        ))}
      </span>
    </li>
  )
  const csv = (table: Table) => ({ label: 'CSV', run: () => exportCsv(table, `${base}-${table.name}`) })
  const xlsx = (...tables: Table[]) => ({ label: 'Excel', run: () => exportXlsx(tables, `${base}-${tables[0]!.name}`) })
  const tablePdf = (table: Table) => ({ label: 'PDF', run: () => exportPdf(table.name, `${cycle.title} · ${turma.name}`, [{ title: table.name, table }], `${base}-${table.name}`) })

  return (
    <div className="space-y-6">
      {action.error && <Alert tone="danger">{action.error}</Alert>}
      <Alert tone="info">Arquivos gerados no seu navegador a partir dos mesmos dados desta tela. Os relatórios do servidor contêm dados pessoais e respostas individuais: armazene-os com cuidado (LGPD).</Alert>
      <Card title="Relatórios da turma" help={ajudaCiclo.relatoriosTurma}>
        <ul className="divide-y divide-slate-100">
          {row('Notas consolidadas dos projetos', [xlsx(consolidated), csv(consolidated), tablePdf(consolidated)])}
          {row('Notas por critério', [xlsx(byCriterion), csv(byCriterion)])}
          {row('Participação dos alunos', [xlsx(participation, waiversTable), csv(participation)])}
          {row('Avaliações individuais', [xlsx(individual), csv(individual)])}
          {row('Comentários recebidos', [xlsx(comments), tablePdf(comments)])}
          {row('Alunos com pendências', [xlsx(pendingTable), csv(pendingTable)])}
          {row('Histórico de publicações', [xlsx(history), csv(history)])}
          {row('Relatório geral do ciclo', [{ label: 'PDF', run: generalPdf }, xlsx(consolidated, byCriterion, participation, waiversTable, history)])}
        </ul>
      </Card>
      <Card title="Relatório individual do projeto (PDF)" help={ajudaCiclo.relatorioProjeto}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Projeto">{(id) => (
            <Select id={id} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">Selecione</option>
              {review.projects.map((item) => <option key={item.projectId} value={item.projectId}>{item.title}</option>)}
            </Select>
          )}</Field>
          <Button variant="secondary" disabled={!projectId} busy={action.busy === 'pdf-team'} onClick={() => void projectPdf('team')}>Versão para a equipe</Button>
          <Button variant="secondary" disabled={!projectId} busy={action.busy === 'pdf-staff'} onClick={() => void projectPdf('staff')}>Versão do servidor</Button>
        </div>
        <p className="mt-2 text-xs text-slate-500">A versão para a equipe contém somente os campos da publicação ativa, como o aluno os vê. A versão do servidor inclui todos os comentários, inclusive moderados.</p>
      </Card>
    </div>
  )
}

export default ReportsTab
