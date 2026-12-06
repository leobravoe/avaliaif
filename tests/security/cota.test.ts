import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { Timestamp, deleteDoc, doc, getDoc, increment, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  MAX_EVALUATION_DRAFT_WRITES,
  MAX_EVALUATION_WRITES,
  MAX_JOIN_REQUESTS,
  MAX_PUBLIC_VOTE_WRITES,
  assignmentIdFor,
} from '@avaliaif/shared'
import {
  OperationError,
  cancelJoinRequest,
  ensureProfile,
  listMyEvaluations,
  requestToJoin,
  saveEvaluation,
  savePublicEvaluation,
  setClassListed,
} from '../../frontend/src/services/operations.ts'
import { type Person, fullScores, person, seedClass, setupEnvironment, studentEmail } from './helpers.ts'

/*
 * Limites que protegem a cota diária do Spark de um usuário logado que grave em laço. Cada teste
 * mostra o caminho normal, o limite pela interface e a mesma gravação montada à mão, recusada pelas
 * regras.
 */

let env: RulesTestEnvironment
let staff: Person

const student = (n: number) => person(env, `s${n}`, studentEmail(n))
const feedback = { strengths: 'Bom trabalho', improvements: 'Melhorar testes' }

beforeAll(async () => {
  env = await setupEnvironment()
})

afterAll(async () => {
  await env.cleanup()
})

beforeEach(async () => {
  await env.clearFirestore()
  staff = person(env, 'staff1', 'prof@ifsc.edu.br')
})

const evaluationRef = (s: Person, classId: string, cycleId: string, id: string) => doc(s.db, 'classes', classId, 'cycles', cycleId, 'evaluations', id)

/** Rascunho montado à mão com o contador escolhido. */
const rawDraft = (s: Person, classId: string, cycleId: string, id: string, writes: number) => setDoc(evaluationRef(s, classId, cycleId, id), {
  assignmentId: id, projectId: id.split('__')[0], evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'draft',
  scores: {}, feedback, criteriaVersion: 1, revision: 0, writes, submittedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
})

describe('limite de gravações por avaliação', () => {
  it('rascunhos param no limite, sobra espaço para enviar, e o total também tem teto', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const id = assignmentIdFor('p1', s.email)
    const save = (submit: boolean, value = 8) => saveEvaluation(s.db, s, classId, cycleId, id, { scores: submit ? fullScores(value) : { qualidade: value }, feedback, submit })

    for (let n = 1; n <= MAX_EVALUATION_DRAFT_WRITES; n += 1) await save(false)
    expect((await listMyEvaluations(s.db, s, classId, cycleId))[0]!.writes).toBe(MAX_EVALUATION_DRAFT_WRITES)
    // Mais um rascunho: a interface explica, e as regras recusam a gravação montada à mão.
    await expect(save(false)).rejects.toBeInstanceOf(OperationError)
    const createdAt = (await getDoc(evaluationRef(s, classId, cycleId, id))).data()!.createdAt as Timestamp
    await assertFails(setDoc(evaluationRef(s, classId, cycleId, id), {
      assignmentId: id, projectId: 'p1', evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'draft', scores: {}, feedback,
      criteriaVersion: 1, revision: 0, writes: MAX_EVALUATION_DRAFT_WRITES + 1, submittedAt: null, createdAt, updatedAt: serverTimestamp(),
    }))

    // O envio continua possível até o teto total.
    for (let n = MAX_EVALUATION_DRAFT_WRITES + 1; n <= MAX_EVALUATION_WRITES; n += 1) await assertSucceeds(save(true, 9))
    await expect(save(true)).rejects.toBeInstanceOf(OperationError)
    const batch = writeBatch(s.db)
    batch.set(evaluationRef(s, classId, cycleId, id), {
      assignmentId: id, projectId: 'p1', evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'submitted', scores: fullScores(), feedback,
      criteriaVersion: 1, revision: MAX_EVALUATION_WRITES - MAX_EVALUATION_DRAFT_WRITES + 1, writes: MAX_EVALUATION_WRITES + 1,
      submittedAt: serverTimestamp(), createdAt, updatedAt: serverTimestamp(),
    })
    batch.update(doc(s.db, 'classes', classId, 'cycles', cycleId), { 'counters.submitted': increment(0), lastSubmission: 'p1', lastSubmissionAt: serverTimestamp() })
    await assertFails(batch.commit())
    const saved = (await listMyEvaluations(s.db, s, classId, cycleId))[0]!
    expect(saved).toMatchObject({ status: 'submitted', writes: MAX_EVALUATION_WRITES, revision: MAX_EVALUATION_WRITES - MAX_EVALUATION_DRAFT_WRITES })
  })

  it('o contador não pode ser omitido, repetido, pular nem começar adiantado', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const id = assignmentIdFor('p1', s.email)
    await assertFails(rawDraft(s, classId, cycleId, id, 5))
    await assertFails(setDoc(evaluationRef(s, classId, cycleId, id), {
      assignmentId: id, projectId: 'p1', evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'draft',
      scores: {}, feedback, criteriaVersion: 1, revision: 0, submittedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
    await assertSucceeds(rawDraft(s, classId, cycleId, id, 1))
    await assertFails(updateDoc(evaluationRef(s, classId, cycleId, id), { 'scores.qualidade': 5, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(evaluationRef(s, classId, cycleId, id), { writes: 3, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(evaluationRef(s, classId, cycleId, id), { writes: 0, updatedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(evaluationRef(s, classId, cycleId, id), { writes: 2, 'scores.qualidade': 5, updatedAt: serverTimestamp() }))
  })

  it('o contador não some regravando o documento inteiro, com outro tipo ou apagando', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const id = assignmentIdFor('p1', s.email)
    await saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(8), feedback, submit: false })
    const ref = evaluationRef(s, classId, cycleId, id)
    const current = (await getDoc(ref)).data()!
    const { writes: _writes, ...rest } = current
    const next = { ...rest, revision: current.revision + 1, updatedAt: serverTimestamp() }
    await assertFails(setDoc(ref, next))
    await assertFails(setDoc(ref, { ...next, writes: 1 }))
    await assertFails(setDoc(ref, { ...next, writes: '2' }))
    await assertFails(deleteDoc(ref))
    // Um documento novo, com o contador do zero, só existe para projeto atribuído.
    const other = assignmentIdFor('p2', s.email)
    await assertFails(setDoc(evaluationRef(s, classId, cycleId, other), { ...rest, assignmentId: other, projectId: 'p2', writes: 1 }))
    expect((await getDoc(ref)).data()?.writes).toBe(1)
  })

  it('avaliação gravada antes do contador continua editável e passa a contar', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const id = assignmentIdFor('p1', s.email)
    // Documento antigo, criado sem as regras (como os do ciclo já aberto em produção).
    await env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'classes', classId, 'cycles', cycleId, 'evaluations', id), {
        assignmentId: id, projectId: 'p1', evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'draft',
        scores: { qualidade: 6 }, feedback, criteriaVersion: 1, revision: 0, submittedAt: null,
        createdAt: Timestamp.now(), updatedAt: Timestamp.now(),
      })
    })
    await assertSucceeds(saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(8), feedback, submit: true }))
    expect((await listMyEvaluations(s.db, s, classId, cycleId))[0]).toMatchObject({ status: 'submitted', writes: 1, revision: 1 })
  })
})

describe('limite de gravações do voto do público geral', () => {
  it('um voto aceita até o teto de gravações', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { publicVoting: true } })
    const visitor = person(env, 'fora1', 'visitante@aluno.ifsc.edu.br')
    const vote = () => savePublicEvaluation(visitor.db, visitor, classId, cycleId, 'p1', { scores: fullScores(7), feedback })
    for (let n = 1; n <= MAX_PUBLIC_VOTE_WRITES; n += 1) await vote()
    await expect(vote()).rejects.toBeInstanceOf(OperationError)
    const ref = doc(visitor.db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations', `pub__p1__${visitor.email}`)
    const previous = (await getDoc(ref)).data()!
    await assertFails(setDoc(ref, { ...previous, revision: MAX_PUBLIC_VOTE_WRITES + 1, submittedAt: serverTimestamp(), updatedAt: serverTimestamp() }))
  })
})

describe('perfil e pedidos de inclusão', () => {
  it('o último acesso não é regravado em sequência', async () => {
    const s = student(3)
    const user = { uid: s.uid, email: s.email, emailVerified: true, displayName: 'Aluno' }
    await ensureProfile(s.db, user)
    const first = (await getDoc(doc(s.db, 'users', s.uid))).data()!
    // Novo login logo depois: a interface não regrava, e a gravação montada à mão é recusada.
    await assertSucceeds(ensureProfile(s.db, user))
    expect((await getDoc(doc(s.db, 'users', s.uid))).data()!.lastLoginAt).toEqual(first.lastLoginAt)
    await assertFails(setDoc(doc(s.db, 'users', s.uid), { ...first, lastLoginAt: serverTimestamp() }))
  })

  it('o perfil não pode ser apagado nem recriado para furar o intervalo', async () => {
    const s = student(4)
    const ref = doc(s.db, 'users', s.uid)
    const profile = { email: s.email, role: 'student', displayName: 'Aluno', createdAt: serverTimestamp(), lastLoginAt: serverTimestamp() }
    await assertSucceeds(setDoc(ref, profile))
    await assertFails(deleteDoc(ref))
    await assertFails(setDoc(ref, profile))
    await assertFails(updateDoc(ref, { lastLoginAt: serverTimestamp() }))
  })

  it('cancelar e pedir de novo tem teto por turma; o contador não volta', async () => {
    const { classId } = await seedClass(staff, { open: false })
    await setClassListed(staff.db, classId, true)
    const visitor = person(env, 'o90', studentEmail(90), { name: 'Visitante 90' })
    const ask = () => requestToJoin(visitor.db, visitor, classId, { name: 'Visitante 90', message: '' })
    const ref = doc(visitor.db, 'classes', classId, 'joinRequests', visitor.email)
    for (let n = 1; n <= MAX_JOIN_REQUESTS; n += 1) {
      await ask()
      expect((await getDoc(ref)).data()!.asks).toBe(n)
      if (n < MAX_JOIN_REQUESTS) {
        // Cancelar não mexe no contador.
        await assertFails(updateDoc(ref, { status: 'cancelled', asks: 0, updatedAt: serverTimestamp() }))
        await cancelJoinRequest(visitor.db, visitor, classId)
        // Renovar sem subir o contador é recusado.
        const cancelled = (await getDoc(ref)).data()!
        await assertFails(setDoc(ref, { ...cancelled, status: 'pending', updatedAt: serverTimestamp() }))
      }
    }
    await cancelJoinRequest(visitor.db, visitor, classId)
    await expect(ask()).rejects.toBeInstanceOf(OperationError)
    const cancelled = (await getDoc(ref)).data()!
    await assertFails(setDoc(ref, { ...cancelled, status: 'pending', asks: MAX_JOIN_REQUESTS + 1, updatedAt: serverTimestamp() }))
  })
})
