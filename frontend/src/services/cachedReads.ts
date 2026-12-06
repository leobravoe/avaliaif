import { db } from '../config/firebase.ts'
import { type Actor, listOwnClasses, listTemplates, loadPublicCycle } from './operations.ts'
import { MINUTE, cachedRead } from './readCache.ts'

/**
 * Dados da votação do público geral com cache curto na aba: ir da lista ao formulário e voltar não
 * relê os projetos. Votar esvazia o cache; a liberação por projeto chega pelo ciclo acompanhado ao vivo.
 */
const publicCycleKey = (actor: Actor, classId: string, cycleId: string) => `publico/${classId}/${cycleId}/${actor.email}`

const loadPublicCycleCached = (actor: Actor, classId: string, cycleId: string) =>
  cachedRead(publicCycleKey(actor, classId, cycleId), 2 * MINUTE, () => loadPublicCycle(db, actor, classId, cycleId))

/**
 * Turmas e modelos do servidor: usados em listas e seletores (nova turma, duplicar ciclo, modelo do
 * ciclo). Criar, editar ou arquivar pela interface esvazia o cache; o de outro co-servidor aparece em
 * até 5 minutos ou ao recarregar a página.
 */
const listOwnClassesCached = (actor: Actor) => cachedRead(`servidor/turmas/${actor.uid}`, 5 * MINUTE, () => listOwnClasses(db, actor))

const listTemplatesCached = (actor: Actor) => cachedRead(`servidor/modelos/${actor.uid}`, 10 * MINUTE, () => listTemplates(db, actor))

export { publicCycleKey, loadPublicCycleCached, listOwnClassesCached, listTemplatesCached }
