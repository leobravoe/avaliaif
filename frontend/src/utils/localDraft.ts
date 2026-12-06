/**
 * Cópia local da avaliação em preenchimento, guardada no navegador do aluno (`localStorage`). Protege
 * as respostas contra queda de rede, aba fechada e cota diária do Firebase esgotada. Some depois que
 * o servidor confirma a gravação.
 */
interface LocalDraft {
  scores: Record<string, string>
  strengths: string
  improvements: string
  savedAt: number
  /** Quando o aluno tentou enviar e o servidor não confirmou (sem rede, sem cota, recusa). */
  pendingSubmitAt?: number
}

const storageKey = (id: string) => `avaliaif:rascunho:${id}`

const readLocal = (id: string): LocalDraft | null => {
  try {
    const raw = localStorage.getItem(storageKey(id))
    return raw ? (JSON.parse(raw) as LocalDraft) : null
  } catch {
    return null
  }
}

const writeLocal = (id: string, draft: LocalDraft | null) => {
  try {
    if (draft) localStorage.setItem(storageKey(id), JSON.stringify(draft))
    else localStorage.removeItem(storageKey(id))
  } catch {
    // Armazenamento indisponível (janela privada): o formulário continua funcionando.
  }
}

/**
 * Envio que ficou só neste navegador: houve tentativa de envio sem confirmação, e a cópia local é
 * mais nova que a versão do servidor. Devolve o horário da tentativa.
 */
const pendingSubmission = (id: string, serverUpdatedAt: number): number | null => {
  const local = readLocal(id)
  return local?.pendingSubmitAt && local.savedAt > serverUpdatedAt ? local.pendingSubmitAt : null
}

export { readLocal, writeLocal, pendingSubmission }
export type { LocalDraft }
