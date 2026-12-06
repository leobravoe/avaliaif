import { useState } from 'react'
import { type AudienceResult, type Criterion, type EvaluationAudience, type OverviewAudience, type PublishedOverview, type PublishedProjectResult, formatScore, pickAudience, pickOverview, projectCategory } from '@avaliaif/shared'
import { CriteriaRadar, DistributionChart, ScoreBars } from '../charts/index.tsx'
import { Alert, Badge, Button, Card, Field, Select, Stat } from '../ui/index.tsx'
import { ajudaAluno } from '../../help/aluno.ts'
import { CategoryFilter, categoriesOf, inCategory } from './CategoryFilter.tsx'
import { useCategoryParam } from '../../utils/routes.ts'

type AudienceFilter = EvaluationAudience | 'all'

const AUDIENCE_LABELS: Record<AudienceFilter, string> = {
  all: 'Todos (turma e público geral)',
  class: 'Somente alunos da turma',
  public: 'Somente público geral',
}

interface ResultViewProps {
  result: PublishedProjectResult<unknown> | (AudienceResult & { projectId?: string; projectTitle: string; teamName: string; category?: string; academic?: PublishedProjectResult<unknown>['academic'] })
  overview: OverviewAudience | null
  criteria: Criterion[]
  scale: number
  onDownloadPdf?: () => void
  downloading?: boolean
}

/** Resultado de um projeto como o aluno o vê. Usado na página do aluno e na prévia do servidor. */
const ResultView = ({ result, overview, criteria, scale, onDownloadPdf, downloading }: ResultViewProps) => {
  const stats = result.statistics
  const sorted = criteria
    .map((item) => ({ item, value: result.criterionAverages[item.id] }))
    .filter((entry): entry is { item: Criterion; value: number } => typeof entry.value === 'number')
    .sort((a, b) => b.value - a.value)
  const strengths = sorted.slice(0, 2)
  const weakest = sorted.length > 2 ? sorted[sorted.length - 1] : undefined
  // Posição e média da categoria, quando a publicação lista os projetos (modos compartilhado e aberto).
  const category = projectCategory(result)
  const sameCategory = (overview?.projects ?? []).filter((item) => projectCategory(item) === category)
  const multipleCategories = new Set((overview?.projects ?? []).map(projectCategory)).size > 1
  const mine = sameCategory.find((item) => item.projectId === result.projectId)
  const categoryAverages = sameCategory.map((item) => item.average).filter((value): value is number => typeof value === 'number')
  const categoryAverage = multipleCategories && categoryAverages.length ? categoryAverages.reduce((sum, value) => sum + value, 0) / categoryAverages.length : null
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">{result.projectTitle}</h2>
          <p className="flex flex-wrap items-center gap-2 text-sm text-slate-600">{result.teamName}<Badge tone="info">{category}</Badge></p>
        </div>
        {onDownloadPdf && <Button variant="secondary" busy={downloading} onClick={onDownloadPdf}>Baixar relatório (PDF)</Button>}
      </div>
      {!stats ? <Alert tone="info">Este projeto não recebeu avaliações válidas.</Alert> : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Nota da avaliação entre pares" help={ajudaAluno.notaPares} value={formatScore(stats.average)} hint={`${stats.validEvaluations} avaliações válidas`} tone="success" />
          {overview && <Stat label="Média da turma" value={formatScore(overview.classAverage)} />}
          {categoryAverage !== null && <Stat label={`Média da categoria ${category}`} value={formatScore(categoryAverage)} hint={mine?.categoryRank ? `Seu projeto: ${mine.categoryRank}º de ${sameCategory.length}` : `${sameCategory.length} projetos`} />}
          {overview?.classAverage != null && <Stat label="Seu desempenho" help={ajudaAluno.comparacaoTurma} value={`${stats.average - overview.classAverage >= 0 ? '+' : ''}${formatScore(stats.average - overview.classAverage)}`} hint="Em relação à média" />}
          {result.academic?.finalScore != null && <Stat label="Nota acadêmica" help={ajudaAluno.notaAcademicaAluno} value={formatScore(result.academic.finalScore)} hint={`Pares ${Math.round(result.academic.peerWeight * 100)}% · servidor ${Math.round((1 - result.academic.peerWeight) * 100)}%`} />}
        </div>
      )}
      {stats && (
        <div className="grid gap-6 lg:grid-cols-2">
          {overview ? (
            <CriteriaRadar title="Desempenho por critério" description="Seu projeto comparado à média da turma." max={scale} criteria={criteria}
              series={[{ name: 'Seu projeto', values: result.criterionAverages }, { name: 'Média da turma', values: overview.classCriterionAverages }]} />
          ) : (
            <ScoreBars title="Desempenho por critério" description="Média recebida em cada critério." max={scale} data={criteria.map((item) => ({ label: item.name, value: result.criterionAverages[item.id] ?? null }))} />
          )}
          {result.withheld
            ? <Card title="Distribuição das notas"><p className="text-sm text-slate-600">Não divulgada: o número de avaliações é pequeno e poderia identificar avaliadores.</p></Card>
            : <DistributionChart title="Distribuição das notas recebidas" description="Quantidade de avaliações por faixa." buckets={result.distribution} />}
        </div>
      )}
      {sorted.length > 0 && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card title="Pontos fortes">
            <ul className="space-y-2">{strengths.map(({ item, value }, index) => <li key={item.id} className="flex justify-between gap-2 text-sm"><span><strong>{item.name}</strong><span className="block text-xs text-slate-500">{index === 0 ? 'Maior média entre os critérios.' : 'Segundo critério com melhor desempenho.'}</span></span><span className="font-bold tabular-nums">{formatScore(value, 1)}</span></li>)}</ul>
          </Card>
          {weakest && (
            <Card title="Oportunidade de melhoria">
              <p className="flex justify-between gap-2 text-sm"><span><strong>{weakest.item.name}</strong><span className="block text-xs text-slate-500">Critério com menor média no projeto.</span></span><span className="font-bold tabular-nums">{formatScore(weakest.value, 1)}</span></p>
            </Card>
          )}
        </div>
      )}
      {!result.withheld && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card title="Pontos positivos recebidos">
            {result.strengths.length === 0 ? <p className="text-sm text-slate-600">Nenhum comentário.</p> : <ul className="space-y-2">{result.strengths.map((text, index) => <li key={index} className="rounded-lg bg-brand-50 p-3 text-sm"><span className="block text-xs text-slate-500">Avaliação anônima</span>{text}</li>)}</ul>}
          </Card>
          <Card title="Sugestões de melhoria">
            {result.improvements.length === 0 ? <p className="text-sm text-slate-600">Nenhuma sugestão.</p> : <ul className="space-y-2">{result.improvements.map((text, index) => <li key={index} className="rounded-lg bg-amber-50 p-3 text-sm"><span className="block text-xs text-slate-500">Avaliação anônima</span>{text}</li>)}</ul>}
          </Card>
        </div>
      )}
    </div>
  )
}

/** Tabela das notas dos projetos, presente só no modo compartilhado. */
const OverviewTable = ({ overview }: { overview: OverviewAudience }) => {
  const categories = categoriesOf(overview.projects)
  const [category, setCategory] = useCategoryParam(categories)
  if (overview.projects.length === 0) return null
  const shown = inCategory(overview.projects, category)
  const ranked = shown.some((project) => project.rank)
  const positionOf = (item: OverviewAudience['projects'][number]) => (category === null ? item.rank : item.categoryRank ?? null)
  return (
    <Card className="mt-6" title="Projetos da turma">
      <CategoryFilter className="mb-3" categories={categories} value={category} onChange={setCategory} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-slate-600">{ranked && <th className="py-1">{category === null ? 'Posição' : 'Posição na categoria'}</th>}<th>Projeto</th><th>Equipe</th>{categories.length > 1 && <th>Categoria</th>}<th className="text-right">Média</th></tr></thead>
          <tbody>
            {[...shown].sort((a, b) => (positionOf(a) ?? 99) - (positionOf(b) ?? 99) || (b.average ?? -1) - (a.average ?? -1)).map((item) => (
              <tr key={item.projectId} className="border-t border-slate-100">
                {ranked && <td className="py-1">{positionOf(item) ? `${positionOf(item)}º` : '—'}</td>}
                <td className="py-1">{item.title}</td><td>{item.teamName}</td>{categories.length > 1 && <td>{projectCategory(item)}</td>}<td className="text-right tabular-nums">{formatScore(item.average)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

/** Seletor do público considerado: todos, somente a turma ou somente o público geral. */
const AudienceSelect = ({ value, onChange }: { value: AudienceFilter; onChange: (value: AudienceFilter) => void }) => (
  <div className="max-w-sm">
    <Field label="Avaliações consideradas" hint="Alunos da turma, público geral (outros alunos do IFSC) ou todos.">
      {(id, d) => (
        <Select id={id} aria-describedby={d} value={value} onChange={(e) => onChange(e.target.value as AudienceFilter)}>
          {(Object.keys(AUDIENCE_LABELS) as AudienceFilter[]).map((key) => <option key={key} value={key}>{AUDIENCE_LABELS[key]}</option>)}
        </Select>
      )}
    </Field>
  </div>
)

interface PublishedResultsProps {
  results: Array<PublishedProjectResult<unknown>>
  overview: PublishedOverview<unknown> | null
  criteria: Criterion[]
  scale: number
  onDownloadPdf?: (result: PublishedProjectResult<unknown>, audience: AudienceFilter) => void
  downloading?: string | null
  /** Controle externo do público (quando a página tem um seletor próprio). */
  audience?: AudienceFilter
  onAudienceChange?: (audience: AudienceFilter) => void
}

/**
 * Resultados publicados com filtro por público ("todos", "turma", "público geral"). O filtro só
 * aparece quando o ciclo recebeu votos do público geral.
 */
const PublishedResults = ({ results, overview, criteria, scale, onDownloadPdf, downloading, audience: controlled, onAudienceChange }: PublishedResultsProps) => {
  const [internal, setInternal] = useState<AudienceFilter>('all')
  const audience = controlled ?? internal
  const setAudience = onAudienceChange ?? setInternal
  const hasAudiences = results.some((result) => result.byAudience) || Boolean(overview?.byAudience)
  const shownOverview = pickOverview(overview, audience)
  return (
    <div className="space-y-6">
      {hasAudiences && controlled === undefined && <AudienceSelect value={audience} onChange={setAudience} />}
      {results.map((result) => (
        <ResultView
          key={result.projectId}
          result={{ ...result, ...pickAudience(result, audience), academic: audience === 'all' ? result.academic : null }}
          overview={shownOverview}
          criteria={criteria}
          scale={scale}
          downloading={downloading === result.projectId}
          onDownloadPdf={onDownloadPdf ? () => onDownloadPdf(result, audience) : undefined}
        />
      ))}
      {shownOverview && <OverviewTable overview={shownOverview} />}
    </div>
  )
}

export { ResultView, OverviewTable, PublishedResults, AudienceSelect, AUDIENCE_LABELS }
export type { AudienceFilter }
