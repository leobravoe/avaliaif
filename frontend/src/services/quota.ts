import { useSyncExternalStore } from 'react'

/**
 * Cota diária do Firestore no plano Spark (50 mil leituras, 20 mil escritas). Quando ela acaba, toda
 * operação falha com `resource-exhausted` até a renovação, à meia-noite do horário do Pacífico. Este
 * módulo guarda que a cota acabou (na aba, até a renovação) para o Shell avisar todo mundo, e calcula
 * o horário local da renovação.
 */

const QUOTA_TIME_ZONE = 'America/Los_Angeles'
const STORAGE_KEY = 'avaliaif:cota-esgotada-ate'

/** Diferença, em ms, entre o relógio de `timeZone` e o UTC no instante `date` (negativa a oeste). */
const zoneOffset = (date: Date, timeZone: string) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  )
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second))
  return asUtc - Math.floor(date.getTime() / 1000) * 1000
}

/** Próxima meia-noite no horário do Pacífico, quando a cota diária do Firestore renova. */
const nextQuotaReset = (now: Date = new Date()): Date => {
  const offset = zoneOffset(now, QUOTA_TIME_ZONE)
  const local = new Date(now.getTime() + offset)
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1)
  // Recalcula o deslocamento na própria meia-noite: cobre a troca do horário de verão nos EUA.
  return new Date(midnight - zoneOffset(new Date(midnight - offset), QUOTA_TIME_ZONE))
}

/** Hora local (do navegador) da renovação, como "05:00". */
const formatQuotaReset = (reset: Date) => reset.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

const HOUR = 60 * 60 * 1000
/** Prazo até estas horas depois da renovação: se a cota acabar antes dela, ainda sobra tempo no prazo. */
const SAFE_DEADLINE_HOURS = 8

/**
 * Dica para o campo de prazo. Se a cota acabar entre a renovação daquele dia e o prazo (por uso
 * excessivo ou por um script), o site só volta depois do prazo e o servidor precisa reabrir o ciclo.
 * Quanto mais perto da renovação (05:00 em Brasília no inverno dos EUA) é o prazo, menor essa janela.
 */
const deadlineQuotaHint = (value: string): string | undefined => {
  const deadline = new Date(value).getTime()
  if (Number.isNaN(deadline)) return undefined
  let reset = nextQuotaReset(new Date(deadline - 24 * HOUR))
  if (reset.getTime() > deadline) reset = nextQuotaReset(new Date(deadline - 48 * HOUR))
  if (deadline - reset.getTime() <= SAFE_DEADLINE_HOURS * HOUR) return undefined
  const safe = new Date(reset.getTime() + SAFE_DEADLINE_HOURS * HOUR)
  return `Se o limite diário gratuito do banco de dados acabar depois das ${formatQuotaReset(reset)} desse dia, o site só volta após o prazo e será preciso reabrir o ciclo. Prazos até as ${formatQuotaReset(safe)} diminuem esse risco.`
}

const isQuotaError = (cause: unknown) => (cause as { code?: string } | null)?.code === 'resource-exhausted'

const listeners = new Set<() => void>()

const readStored = (): number | null => {
  try {
    const value = Number(sessionStorage.getItem(STORAGE_KEY))
    return Number.isFinite(value) && value > Date.now() ? value : null
  } catch {
    return null
  }
}

let exhaustedUntil: number | null = typeof sessionStorage === 'undefined' ? null : readStored()

/** Registra que a cota acabou; vale até a próxima renovação. */
const reportQuotaExhausted = () => {
  const until = nextQuotaReset().getTime()
  if (exhaustedUntil === until) return
  exhaustedUntil = until
  try {
    sessionStorage.setItem(STORAGE_KEY, String(until))
  } catch {
    // Sem armazenamento de sessão (janela privada): o aviso vale até recarregar a página.
  }
  for (const listener of listeners) listener()
}

/** Uma gravação confirmada mostra que a cota voltou (ou que o aviso era de outra aba): some o aviso. */
const clearQuotaExhausted = () => {
  if (exhaustedUntil === null) return
  exhaustedUntil = null
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Sem armazenamento de sessão: basta limpar a memória.
  }
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const snapshot = () => (exhaustedUntil !== null && exhaustedUntil > Date.now() ? exhaustedUntil : null)

/** Horário (ms) em que a cota renova, se ela acabou nesta aba; senão, `null`. */
const useQuotaExhausted = () => useSyncExternalStore(subscribe, snapshot, () => null)

/** Mensagem das operações recusadas por cota, com o horário local da renovação. */
const quotaMessage = () =>
  `O limite diário gratuito do banco de dados foi atingido. Não é um erro seu: nada foi gravado nesta tentativa e o que você digitou continua na tela. O limite renova por volta das ${formatQuotaReset(nextQuotaReset())}; tente de novo depois disso.`

export { nextQuotaReset, formatQuotaReset, deadlineQuotaHint, isQuotaError, reportQuotaExhausted, clearQuotaExhausted, useQuotaExhausted, quotaMessage }
