import { describe, expect, it } from 'vitest'
import { DEFAULT_CRITERIA, computeReview } from '@avaliaif/shared'
import { csvCell } from '../../frontend/src/utils/exporters.ts'
import { consolidatedTable } from '../../frontend/src/utils/consolidatedReport.ts'

describe('relatório "Notas consolidadas"', () => {
  const review = computeReview({
    criteria: DEFAULT_CRITERIA,
    criteriaVersion: 1,
    scale: 10,
    requireAllEvaluations: true,
    counters: { expected: 1, submitted: 1, waived: 0 },
    projects: [
      { id: 'p1', title: 'Portal de notícias', teamName: 'Equipe 01', memberEmails: ['a@aluno.ifsc.edu.br', 'b@aluno.ifsc.edu.br'] },
      { id: 'p2', title: 'Agenda escolar', teamName: 'Equipe 02', memberEmails: ['c@aluno.ifsc.edu.br', 'd@aluno.ifsc.edu.br'] },
    ],
    assignments: [{ id: 'e1', projectId: 'p1', status: 'pending' as const }],
    evaluations: [{
      id: 'e1', projectId: 'p1', status: 'submitted' as const, criteriaVersion: 1,
      scores: Object.fromEntries(DEFAULT_CRITERIA.map((c) => [c.id, 8])), feedback: { strengths: '', improvements: '' },
    }],
  })
  const nameOf = new Map([['c@aluno.ifsc.edu.br', 'Aluno C']])

  it('traz a coluna de integrantes com os nomes gravados no projeto', () => {
    const table = consolidatedTable({ projects: review.projects, memberNamesOf: new Map([['p1', ['Aluno A', 'Aluno B']]]), nameOf, audiences: null, grades: null })
    const column = table.headers.indexOf('Integrantes')
    expect(table.headers.slice(0, 4)).toEqual(['Projeto', 'Equipe', 'Integrantes', 'Categoria'])
    const p1 = table.rows.find((row) => row[0] === 'Portal de notícias')!
    expect(p1[column]).toBe('Aluno A, Aluno B')
    expect(table.rows.every((row) => row.length === table.headers.length)).toBe(true)
  })

  it('usa o nome do aluno, ou o e-mail, quando o projeto não tem a lista de nomes', () => {
    const table = consolidatedTable({ projects: review.projects, memberNamesOf: new Map(), nameOf, audiences: null, grades: null })
    const p2 = table.rows.find((row) => row[0] === 'Agenda escolar')!
    expect(p2[table.headers.indexOf('Integrantes')]).toBe('Aluno C, d@aluno.ifsc.edu.br')
  })

  it('mantém as colunas opcionais alinhadas e protege os nomes no CSV', () => {
    const table = consolidatedTable({
      projects: review.projects, memberNamesOf: new Map([['p1', ['=Aluno A']], ['p2', []]]), nameOf,
      audiences: { class: { projects: [] }, public: { projects: [] } }, grades: { p1: { grade: 9 } },
    })
    expect(table.headers.at(-1)).toBe('Nota do servidor')
    expect(table.rows.every((row) => row.length === table.headers.length)).toBe(true)
    const p1 = table.rows.find((row) => row[0] === 'Portal de notícias')!
    expect(p1.at(-1)).toBe(9)
    expect(csvCell(p1[table.headers.indexOf('Integrantes')])).toBe("'=Aluno A")
  })
})
