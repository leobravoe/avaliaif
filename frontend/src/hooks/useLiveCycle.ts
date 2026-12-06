import { useEffect, useState } from 'react'
import { type Timestamp, doc, onSnapshot } from 'firebase/firestore'
import { type CycleDoc, projectReleaseMode } from '@avaliaif/shared'
import { db } from '../config/firebase.ts'
import { isQuotaError, reportQuotaExhausted } from '../services/quota.ts'

/**
 * Acompanha o documento do ciclo enquanto a tela do aluno está aberta, só quando as avaliações são
 * liberadas por projeto e o ciclo está em avaliação: assim o botão Avaliar aparece logo depois que o
 * servidor libera o projeto, sem recarregar. Custa uma leitura por mudança no ciclo. Nos demais casos
 * (e na visão do servidor, que não usa este gancho), vale o ciclo carregado com a página.
 */
const useLiveCycle = <C extends CycleDoc<Timestamp>>(classId: string, cycleId: string, loaded: C | undefined) => {
  const [live, setLive] = useState<{ key: string; cycle: CycleDoc<Timestamp> } | null>(null)
  const [error, setError] = useState(false)
  const key = `${classId}/${cycleId}`
  const watch = Boolean(loaded && loaded.status === 'open' && projectReleaseMode(loaded.settings) === 'manual')

  useEffect(() => {
    if (!watch) return undefined
    setError(false)
    return onSnapshot(
      doc(db, 'classes', classId, 'cycles', cycleId),
      (snapshot) => {
        if (snapshot.exists()) setLive({ key, cycle: snapshot.data() as CycleDoc<Timestamp> })
      },
      // Sem permissão, sem rede ou sem cota: a tela segue com o ciclo carregado e avisa para atualizar.
      (cause) => {
        if (isQuotaError(cause)) reportQuotaExhausted()
        setError(true)
      },
    )
  }, [watch, classId, cycleId, key])

  const cycle = loaded && live?.key === key ? ({ ...loaded, ...live.cycle } as C) : loaded
  return { cycle, liveError: watch && error }
}

export { useLiveCycle }
