import { type DependencyList, useCallback, useEffect, useState } from 'react'
import { clearQuotaExhausted, isQuotaError, quotaMessage, reportQuotaExhausted } from '../services/quota.ts'
import { cacheGeneration, clearReadCache, invalidateReads } from '../services/readCache.ts'

interface AsyncState<T> {
  data: T | undefined
  error: string | null
  loading: boolean
  reload: () => Promise<void>
  /** Lê de novo mantendo o cache (dados guardados continuam valendo; o resto vem do servidor). */
  refresh: () => Promise<void>
}

const messageOf = (cause: unknown): string => {
  const code = (cause as { code?: string }).code
  if (code === 'permission-denied') return 'Acesso negado. Você não tem permissão para estes dados ou a operação não é permitida neste momento.'
  if (code === 'unavailable') return 'Sem conexão com o servidor. Verifique a internet e tente novamente.'
  if (isQuotaError(cause)) {
    reportQuotaExhausted()
    return quotaMessage()
  }
  if (cause instanceof Error) {
    const details = (cause as { details?: unknown }).details
    return Array.isArray(details) && details.length ? `${cause.message} ${details.join(' ')}` : cause.message
  }
  return 'Erro inesperado.'
}

const useAsync = <T,>(load: () => Promise<T>, deps: DependencyList): AsyncState<T> => {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps)
  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      setData(await run())
      setError(null)
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setLoading(false)
    }
  }, [run])
  useEffect(() => {
    void fetchData()
  }, [fetchData])
  // "Atualizar" e a releitura depois de gravar ignoram o cache de leituras.
  const reload = useCallback(async () => {
    clearReadCache()
    await fetchData()
  }, [fetchData])
  return { data, error, loading, reload, refresh: fetchData }
}

/** Executa uma ação com estado de ocupado e mensagem de erro legível. */
const useAction = () => {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /**
   * `options.invalidate`: prefixos do cache de leituras afetados pela ação. Sem ele, o cache inteiro é
   * esvaziado; com uma lista (mesmo vazia), só essas chaves.
   */
  const run = useCallback(async (key: string, action: () => Promise<unknown>, success?: string, options: { invalidate?: string[] } = {}) => {
    setBusy(key)
    setError(null)
    setNotice(null)
    const generation = cacheGeneration()
    try {
      await action()
      clearQuotaExhausted()
      if (success) setNotice(success)
      return true
    } catch (cause) {
      setError(messageOf(cause))
      return false
    } finally {
      // Depois de qualquer tentativa de gravar, as telas voltam a ler do servidor o que pode ter mudado.
      // Se a própria ação já releu a tela (`reload`), o cache foi esvaziado depois da gravação e o que
      // veio depois está em dia.
      if (options.invalidate) invalidateReads(options.invalidate)
      else if (cacheGeneration() === generation) clearReadCache()
      setBusy(null)
    }
  }, [])
  return { busy, error, notice, run, setError, setNotice }
}

export { useAsync, useAction, messageOf }
