import { useEffect, useState } from 'react'
import { type Timestamp, onSnapshot } from 'firebase/firestore'
import { type CycleDoc, type CycleReleaseDoc, projectReleaseMode } from '@avaliaif/shared'
import { db } from '../config/firebase.ts'
import { releaseRef } from '../services/operations.ts'
import { isQuotaError, reportQuotaExhausted } from '../services/quota.ts'

const WATCHED_STATUSES: CycleDoc['status'][] = ['open', 'editing']

/**
 * Acompanha a liberação por projeto enquanto a tela do aluno está aberta: assim o botão Avaliar
 * aparece logo depois que o servidor libera o projeto, sem recarregar. Ouve o espelho
 * `release/state`, que só muda nas liberações e nas mudanças de situação do ciclo (não a cada envio
 * da turma, como o documento do ciclo). `active` falso dispensa o acompanhamento quando o aluno não
 * tem mais nada a fazer no ciclo. Sem espelho (ciclos anteriores a ele), vale o ciclo carregado.
 */
const useLiveCycle = <C extends CycleDoc<Timestamp>>(classId: string, cycleId: string, loaded: C | undefined, active = true) => {
  const [live, setLive] = useState<{ key: string; release: CycleReleaseDoc<Timestamp> } | null>(null)
  const [error, setError] = useState(false)
  const key = `${classId}/${cycleId}`
  const watch = Boolean(active && loaded && WATCHED_STATUSES.includes(loaded.status) && projectReleaseMode(loaded.settings) === 'manual')

  useEffect(() => {
    if (!watch) return undefined
    setError(false)
    return onSnapshot(
      releaseRef(db, classId, cycleId),
      (snapshot) => {
        if (snapshot.exists()) setLive({ key, release: snapshot.data() as CycleReleaseDoc<Timestamp> })
      },
      // Sem permissão, sem rede ou sem cota: a tela segue com o ciclo carregado e avisa para atualizar.
      (cause) => {
        if (isQuotaError(cause)) reportQuotaExhausted()
        setError(true)
      },
    )
  }, [watch, classId, cycleId, key])

  const release = live?.key === key ? live.release : null
  // O espelho mais antigo que o ciclo carregado (mudança do servidor que não o regrava) não vale.
  const fresh = Boolean(loaded && release?.updatedAt && release.updatedAt.toMillis() >= loaded.updatedAt.toMillis())
  const cycle = loaded && release && fresh
    ? ({
        ...loaded,
        status: release.status,
        releasedProjects: release.releasedProjects,
        settings: { ...loaded.settings, projectRelease: release.mode },
      } as C)
    : loaded
  return { cycle, liveError: watch && error }
}

export { useLiveCycle }
