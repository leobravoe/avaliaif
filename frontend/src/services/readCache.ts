/**
 * Cache de leituras em memória, só nesta aba. Evita reler, a cada navegação, dados que quase não
 * mudam (turma, projetos, atribuições, turmas do usuário), poupando a cota diária de leituras.
 *
 * - Some ao recarregar a página (F5) e ao sair da conta; nada vai para o armazenamento do navegador.
 * - `useAsync().reload()` e toda ação concluída com `useAction` esvaziam o cache: depois de gravar
 *   ou de pedir "Atualizar", a tela volta a ler do servidor. Uma ação que sabe o que mudou passa
 *   `invalidate` e descarta só essas chaves (o envio de uma avaliação não muda turma nem projetos).
 * - Não guarda falhas: uma leitura recusada é refeita na próxima vez.
 *
 * Não use para dados que precisam estar em dia a cada visita (estado do ciclo, contadores, avaliações
 * da turma vistas pelo servidor) nem dentro de operações que gravam.
 */

interface Entry {
  expires: number
  value: Promise<unknown>
}

const entries = new Map<string, Entry>()

const MINUTE = 60_000

/** Lê `key` do cache ou chama `load`, guardando o resultado por `ttlMs`. */
const cachedRead = <T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> => {
  const now = Date.now()
  const hit = entries.get(key)
  if (hit && hit.expires > now) return hit.value as Promise<T>
  const value = load()
  const entry = { expires: now + ttlMs, value }
  entries.set(key, entry)
  value.catch(() => {
    if (entries.get(key) === entry) entries.delete(key)
  })
  return value
}

let clears = 0

/** Esvazia o cache inteiro (depois de gravar, de "Atualizar" ou ao trocar de conta). */
const clearReadCache = () => {
  entries.clear()
  clears += 1
}

/**
 * Quantas vezes o cache foi esvaziado. Uma ação que relê a tela depois de gravar (`reload`) já
 * esvaziou o cache depois da gravação: o que foi guardado daí em diante está em dia e pode ficar.
 */
const cacheGeneration = () => clears

/** Descarta só as chaves que começam por um dos prefixos. */
const invalidateReads = (prefixes: string[]) => {
  for (const key of [...entries.keys()]) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) entries.delete(key)
  }
}

export { cachedRead, clearReadCache, cacheGeneration, invalidateReads, MINUTE }
