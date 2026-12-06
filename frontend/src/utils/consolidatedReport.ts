import { type ProjectReview, type Statistics, projectCategory } from '@avaliaif/shared'
import type { Table } from './exporters.ts'

type AudienceStatistics = { projects: Array<{ projectId: string; statistics: Statistics | null }> }

interface ConsolidatedInput {
  projects: ProjectReview[]
  /** Nomes dos integrantes gravados no projeto, os mesmos da aba Projetos. */
  memberNamesOf: Map<string, string[]>
  /** Nome do aluno pelo e-mail, para projetos sem a lista de nomes. */
  nameOf: Map<string, string>
  audiences?: { class: AudienceStatistics; public: AudienceStatistics } | null
  grades: Record<string, { grade?: number | null } | undefined> | null
}

const round = (value: number | null | undefined) => (typeof value === 'number' ? Math.round(value * 100) / 100 : null)

const membersOf = (project: ProjectReview, memberNamesOf: Map<string, string[]>, nameOf: Map<string, string>) => {
  const names = memberNamesOf.get(project.projectId) ?? project.memberEmails.map((email) => nameOf.get(email) ?? email)
  return names.filter(Boolean).join(', ')
}

/** Tabela "Notas consolidadas" dos relatórios do servidor (Excel, CSV e PDF). `grades` nulo omite a nota do servidor. */
const consolidatedTable = ({ projects, memberNamesOf, nameOf, audiences, grades }: ConsolidatedInput): Table => ({
  name: 'Notas consolidadas',
  headers: [
    'Projeto', 'Equipe', 'Integrantes', 'Categoria', 'Avaliações', 'Média', 'Mediana', 'Desvio padrão', 'Mínima', 'Máxima',
    ...(audiences ? ['Avaliações da turma', 'Média da turma', 'Votos do público geral', 'Média do público geral'] : []),
    ...(grades ? ['Nota do servidor'] : []),
  ],
  rows: projects.map((project) => {
    const ofAudience = (audience: 'class' | 'public') => audiences?.[audience].projects.find((item) => item.projectId === project.projectId)?.statistics
    return [
      project.title, project.teamName, membersOf(project, memberNamesOf, nameOf), projectCategory(project),
      project.statistics?.validEvaluations ?? 0, round(project.statistics?.average), round(project.statistics?.median),
      round(project.statistics?.standardDeviation), round(project.statistics?.minimum), round(project.statistics?.maximum),
      ...(audiences ? [ofAudience('class')?.validEvaluations ?? 0, round(ofAudience('class')?.average), ofAudience('public')?.validEvaluations ?? 0, round(ofAudience('public')?.average)] : []),
      ...(grades ? [grades[project.projectId]?.grade ?? null] : []),
    ]
  }),
})

export { consolidatedTable, round }
