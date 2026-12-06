import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  MAX_EVALUATION_DRAFT_WRITES,
  MAX_EVALUATION_WRITES,
  MAX_DIRECTORY_RESULTS,
  MAX_JOIN_REQUESTS,
  MAX_PUBLIC_VOTE_WRITES,
  PROFILE_REFRESH_MINUTES,
  PROFILE_WRITE_INTERVAL_MINUTES,
} from '@avaliaif/shared'
import { deadlineQuotaHint, nextQuotaReset } from '../../frontend/src/services/quota.ts'
import { cacheGeneration, cachedRead, clearReadCache, invalidateReads } from '../../frontend/src/services/readCache.ts'

const rules = readFileSync(fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8')

describe('limites de gravação nas regras', () => {
  it('as regras usam os mesmos números de shared/constants.ts', () => {
    expect(rules).toContain(`d.writes <= (d.status == 'submitted' ? ${MAX_EVALUATION_WRITES} : ${MAX_EVALUATION_DRAFT_WRITES})`)
    expect(rules).toContain(`d.revision <= ${MAX_PUBLIC_VOTE_WRITES}`)
    expect(rules).toContain(`request.resource.data.asks <= ${MAX_JOIN_REQUESTS}`)
    expect(rules).toContain(`request.query.limit <= ${MAX_DIRECTORY_RESULTS}`)
    expect(rules).toContain(`resource.data.lastLoginAt + duration.value(${PROFILE_WRITE_INTERVAL_MINUTES}, 'm')`)
  })

  it('rascunhos deixam gravações para enviar, e o navegador espera mais que as regras para regravar o perfil', () => {
    expect(MAX_EVALUATION_DRAFT_WRITES).toBeLessThan(MAX_EVALUATION_WRITES)
    expect(PROFILE_REFRESH_MINUTES).toBeGreaterThan(PROFILE_WRITE_INTERVAL_MINUTES)
  })
})

describe('renovação da cota diária', () => {
  it('é a próxima meia-noite no horário do Pacífico, com e sem horário de verão', () => {
    // Dezembro: PST (UTC-8) → 08:00 UTC, 05:00 em Brasília.
    expect(nextQuotaReset(new Date('2026-12-06T15:00:00Z')).toISOString()).toBe('2026-12-07T08:00:00.000Z')
    // Julho: PDT (UTC-7) → 07:00 UTC, 04:00 em Brasília.
    expect(nextQuotaReset(new Date('2026-07-01T12:00:00Z')).toISOString()).toBe('2026-07-02T07:00:00.000Z')
    // Pouco antes da meia-noite do Pacífico, a renovação é a mesma noite.
    expect(nextQuotaReset(new Date('2026-12-07T07:59:00Z')).toISOString()).toBe('2026-12-07T08:00:00.000Z')
    expect(nextQuotaReset(new Date('2026-12-07T08:00:00Z')).toISOString()).toBe('2026-12-08T08:00:00.000Z')
  })

  it('avisa sobre prazos longe da renovação, quando uma queda da cota passaria do prazo', () => {
    // Renovação em 07/12 às 08:00 UTC (05:00 em Brasília).
    expect(deadlineQuotaHint('2026-12-07T10:00:00Z')).toBeUndefined()
    expect(deadlineQuotaHint('2026-12-07T16:00:00Z')).toBeUndefined()
    expect(deadlineQuotaHint('2026-12-08T02:59:00Z')).toContain('reabrir o ciclo')
    expect(deadlineQuotaHint('2026-12-07T07:30:00Z')).toContain('reabrir o ciclo')
    expect(deadlineQuotaHint('')).toBeUndefined()
  })

  it('acompanha a troca de horário nos EUA', () => {
    // 8 de março de 2026: o Pacífico passa a UTC-7 às 2h; a meia-noite do dia 9 já é PDT.
    expect(nextQuotaReset(new Date('2026-03-08T12:00:00Z')).toISOString()).toBe('2026-03-09T07:00:00.000Z')
    // 1º de novembro de 2026: volta a UTC-8; a meia-noite do dia 2 é PST.
    expect(nextQuotaReset(new Date('2026-11-01T12:00:00Z')).toISOString()).toBe('2026-11-02T08:00:00.000Z')
  })
})

describe('cache de leituras', () => {
  it('reaproveita a leitura até expirar ou ser esvaziado, e não guarda falhas', async () => {
    clearReadCache()
    let calls = 0
    const load = async () => ++calls
    expect(await cachedRead('k', 60_000, load)).toBe(1)
    expect(await cachedRead('k', 60_000, load)).toBe(1)
    expect(await cachedRead('outra', 60_000, load)).toBe(2)
    clearReadCache()
    expect(await cachedRead('k', 60_000, load)).toBe(3)
    expect(await cachedRead('expirada', 0, load)).toBe(4)
    expect(await cachedRead('expirada', 0, load)).toBe(5)

    let fail = true
    const flaky = async () => {
      if (fail) throw new Error('sem rede')
      return 'ok'
    }
    await expect(cachedRead('instavel', 60_000, flaky)).rejects.toThrow('sem rede')
    fail = false
    expect(await cachedRead('instavel', 60_000, flaky)).toBe('ok')
  })

  it('descarta só as chaves dos prefixos pedidos', async () => {
    clearReadCache()
    let calls = 0
    const load = async () => ++calls
    await cachedRead('turma/c1', 60_000, load)
    await cachedRead('publico/c1/k1/a@x', 60_000, load)
    await cachedRead('publico/c2/k1/a@x', 60_000, load)
    invalidateReads([])
    expect(await cachedRead('turma/c1', 60_000, load)).toBe(1)
    invalidateReads(['publico/c1/'])
    expect(await cachedRead('publico/c1/k1/a@x', 60_000, load)).toBe(4)
    expect(await cachedRead('publico/c2/k1/a@x', 60_000, load)).toBe(3)
    expect(await cachedRead('turma/c1', 60_000, load)).toBe(1)
  })

  it('conta os esvaziamentos, para a ação saber se já releu a tela depois de gravar', () => {
    const before = cacheGeneration()
    invalidateReads(['x'])
    expect(cacheGeneration()).toBe(before)
    clearReadCache()
    expect(cacheGeneration()).toBe(before + 1)
  })
})
