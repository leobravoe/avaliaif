import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { HelpTopic } from '../../frontend/src/help/types.ts'
import { ajudaCiclo } from '../../frontend/src/help/ciclo.ts'
import { ajudaTurma } from '../../frontend/src/help/turma.ts'
import { ajudaAluno } from '../../frontend/src/help/aluno.ts'

/**
 * Ajuda contextual (DECISIONS, 06/12/2026): todo tópico tem texto, é usado em alguma tela e não
 * traz valores quebrados nem e-mails de pessoas. Os números vêm das constantes de `shared`.
 */
const catalogs = { ajudaCiclo, ajudaTurma, ajudaAluno } as Record<string, Record<string, HelpTopic>>
const all = Object.values(catalogs).flatMap((catalog) => Object.values(catalog))

const root = join(import.meta.dirname, '..', '..', 'frontend', 'src')
const sources = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  if (statSync(path).isDirectory()) return sources(path)
  return path.endsWith('.tsx') ? [path] : []
})
const code = sources(root).map((file) => readFileSync(file, 'utf8')).join('\n')

const texts = (topic: HelpTopic) => [
  topic.title,
  topic.summary,
  ...(topic.blocks ?? []).flatMap((block) => [block.heading ?? '', block.text ?? '', ...(block.items ?? [])]),
]

describe('ajuda contextual', () => {
  it('todo tópico tem título, resumo e trechos com conteúdo', () => {
    for (const topic of all) {
      expect(topic.title.trim(), topic.title).not.toBe('')
      expect(topic.summary.trim(), topic.title).toMatch(/[.!?:]$/)
      for (const block of topic.blocks ?? []) {
        expect(Boolean(block.text?.trim()) || (block.items?.length ?? 0) > 0, `${topic.title}: trecho vazio`).toBe(true)
      }
    }
  })

  it('não traz valores quebrados nem e-mails de pessoas', () => {
    for (const topic of all) {
      for (const text of texts(topic)) {
        expect(text, topic.title).not.toMatch(/undefined|NaN|\[object|null/)
        // Domínios como @aluno.ifsc.edu.br são permitidos; endereços de alguém, não.
        expect(text, topic.title).not.toMatch(/[\w.-]+@[\w-]+\./)
      }
    }
  })

  it('títulos são únicos e os relacionados existem no catálogo', () => {
    const titles = all.map((topic) => topic.title)
    expect(new Set(titles).size).toBe(titles.length)
    for (const topic of all) {
      for (const related of topic.related?.() ?? []) {
        expect(all, `${topic.title} → ${related.title}`).toContain(related)
        expect(related, topic.title).not.toBe(topic)
      }
    }
  })

  it('todo tópico é usado em alguma tela', () => {
    const unused = Object.entries(catalogs).flatMap(([name, catalog]) =>
      Object.keys(catalog).filter((key) => !new RegExp(`${name}\\.${key}\\b`).test(code)).map((key) => `${name}.${key}`))
    expect(unused).toEqual([])
  })
})
