import { db } from '../config/firebase.ts'
import {
  type Actor,
  getClass,
  getCycle,
  listAssignments,
  listEvaluations,
  listMembers,
  listModeration,
  listOwnClasses,
  listParticipants,
  listProjects,
  listPublicEvaluations,
  listPublications,
  listStaffGrades,
  listTemplates,
  loadPublicCycle,
  reviewInputFrom,
} from './operations.ts'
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

/**
 * Turma e membros vistos pelo servidor: lidos na página da turma e na de cada ciclo. Toda ação pela
 * interface esvazia o cache; uma mudança feita por outro co-servidor aparece em até 5 minutos.
 */
const getClassCached = (classId: string) => cachedRead(`servidor/turma/${classId}`, 10 * MINUTE, () => getClass(db, classId))

const listMembersCached = (classId: string) => cachedRead(`servidor/membros/${classId}`, 5 * MINUTE, () => listMembers(db, classId))

/**
 * Listas de um ciclo vistas pelo servidor (participação, avaliações, resultados e relatórios). As
 * abas leem as mesmas listas: trocar de aba não as relê por 2 minutos. "Atualizar" e qualquer ação
 * esvaziam o cache. O ciclo em si (situação e contadores) é sempre lido do servidor.
 */
const STAFF_CYCLE_TTL = 2 * MINUTE

const staffCycleReads = (classId: string, cycleId: string) => {
  const read = <T>(name: string, load: () => Promise<T>) => cachedRead(`servidor/ciclo/${classId}/${cycleId}/${name}`, STAFF_CYCLE_TTL, load)
  const reads = {
    projects: () => read('projetos', () => listProjects(db, classId, cycleId)),
    participants: () => read('participantes', () => listParticipants(db, classId, cycleId)),
    assignments: () => read('atribuicoes', () => listAssignments(db, classId, cycleId)),
    evaluations: () => read('avaliacoes', () => listEvaluations(db, classId, cycleId)),
    publicEvaluations: () => read('votos', () => listPublicEvaluations(db, classId, cycleId)),
    moderation: () => read('moderacao', () => listModeration(db, classId, cycleId)),
    grades: () => read('notas', () => listStaffGrades(db, classId, cycleId)),
    publications: () => read('publicacoes', () => listPublications(db, classId, cycleId)),
    /** Mesma apuração de `loadReviewInput`, reaproveitando as listas guardadas. */
    reviewInput: async () => reviewInputFrom(await Promise.all([
      getCycle(db, classId, cycleId),
      reads.projects(),
      reads.assignments(),
      reads.evaluations(),
      reads.publicEvaluations(),
    ])),
  }
  return reads
}

export {
  publicCycleKey,
  loadPublicCycleCached,
  listOwnClassesCached,
  listTemplatesCached,
  getClassCached,
  listMembersCached,
  staffCycleReads,
}
