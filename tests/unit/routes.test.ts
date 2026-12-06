import { describe, expect, it } from 'vitest'
import { CLASS_TABS, CYCLE_TABS, RESULT_TABS, classPath, cyclePath, studentResultsPath } from '../../frontend/src/utils/routes.ts'

describe('endereços das abas', () => {
  it('cada aba tem um trecho único, em minúsculas e sem acentos', () => {
    for (const tabs of [CLASS_TABS, CYCLE_TABS, RESULT_TABS]) {
      const slugs = Object.values(tabs)
      expect(new Set(slugs).size).toBe(slugs.length)
      for (const slug of slugs) expect(slug).toMatch(/^[a-z]+(-[a-z]+)*$/)
    }
  })

  it('monta os caminhos usados nas rotas do App', () => {
    expect(`${classPath('t1')}/${CLASS_TABS.members}`).toBe('/servidor/turmas/t1/alunos')
    expect(`${cyclePath('t1', 'c1')}/${CYCLE_TABS['student-view']}`).toBe('/servidor/turmas/t1/ciclos/c1/visao-do-aluno')
    expect(`${cyclePath('t1', 'c1')}/${CYCLE_TABS.audit}`).toBe('/servidor/turmas/t1/ciclos/c1/auditoria')
    expect(`${studentResultsPath('t1', 'c1')}/${RESULT_TABS.all}`).toBe('/aluno/turmas/t1/ciclos/c1/resultados/todos')
    // A aba "ciclos" da turma e a página do ciclo não se confundem: o ciclo tem um trecho a mais.
    expect(classPath('t1').split('/').length + 1).toBeLessThan(cyclePath('t1', 'c1').split('/').length + 1)
  })
})
