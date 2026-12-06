import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { MAX_DIRECTORY_RESULTS, assignmentIdFor } from '@avaliaif/shared'
import {
  OperationError,
  approveJoinRequests,
  closeCycle,
  releaseRef,
  reopenCycle,
  startEditing,
  cancelJoinRequest,
  countPendingJoinRequests,
  getCycle,
  isClassListed,
  listAuditLogs,
  listClassDirectory,
  listJoinRequests,
  listMyClasses,
  listMyJoinRequests,
  listEvaluations,
  rejectJoinRequests,
  releaseAllProjects,
  requestToJoin,
  saveEvaluation,
  savePublicEvaluation,
  setClassEditors,
  setClassListed,
  setMemberStatus,
  setProjectRelease,
  updateClass,
  getClass,
} from '../../frontend/src/services/operations.ts'
import { DEFAULT_CRITERIA, DEFAULT_RUBRIC, DEFAULT_SETTINGS } from '@avaliaif/shared'
import { type Person, fullScores, hour, person, seedClass, setupEnvironment, studentEmail } from './helpers.ts'

let env: RulesTestEnvironment
let staff: Person
let otherStaff: Person

const feedback = { strengths: 'Bom trabalho', improvements: 'Melhorar testes' }
const student = (n: number, name = `Aluno ${n}`) => person(env, `s${n}`, studentEmail(n), { name })
/** Aluno de fora da turma fictícia (a turma tem os alunos 1 a 30). */
const outsider = (n = 90, name = `Visitante ${n}`) => person(env, `o${n}`, studentEmail(n), { name })

beforeAll(async () => {
  env = await setupEnvironment()
})

afterAll(async () => {
  await env.cleanup()
})

beforeEach(async () => {
  await env.clearFirestore()
  staff = person(env, 'staff1', 'prof@ifsc.edu.br')
  otherStaff = person(env, 'staff2', 'outra@ifsc.edu.br')
})

const expectOperationError = async (promise: Promise<unknown>) => {
  await expect(promise).rejects.toBeInstanceOf(OperationError)
}

// ---------------------------------------------------------------- Liberação por projeto

/** O aluno 7 (equipe 2) avalia o projeto p1 (equipe 1). */
const evaluator = () => student(7)
const p1 = assignmentIdFor('p1', studentEmail(7))
const p3 = assignmentIdFor('p3', studentEmail(7))

const submit = (s: Person, classId: string, cycleId: string, assignmentId: string, submitFlag = true) =>
  saveEvaluation(s.db, s, classId, cycleId, assignmentId, { scores: fullScores(8), feedback, submit: submitFlag })

/** Envio montado sem as verificações da interface, como faria um cliente adulterado. */
const rawSubmit = (s: Person, classId: string, cycleId: string, assignmentId: string) => {
  const projectId = assignmentId.split('__')[0]!
  const batch = writeBatch(s.db)
  batch.set(doc(s.db, 'classes', classId, 'cycles', cycleId, 'evaluations', assignmentId), {
    assignmentId, projectId, evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'submitted',
    scores: fullScores(9), feedback, criteriaVersion: 1, revision: 1, writes: 1, submittedAt: serverTimestamp(),
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  })
  batch.update(doc(s.db, 'classes', classId, 'cycles', cycleId), {
    'counters.submitted': increment(1), lastSubmission: projectId, lastSubmissionAt: serverTimestamp(),
  })
  return batch.commit()
}

/** Liberação montada à mão: permite testar as variações que a interface nunca envia. */
const rawRelease = (s: Person, classId: string, cycleId: string, input: { changes: Record<string, unknown>; action?: string; target?: string; withAudit?: boolean }) => {
  const batch = writeBatch(s.db)
  const audit = doc(collection(s.db, 'classes', classId, 'auditLogs'))
  if (input.withAudit !== false) {
    batch.set(audit, {
      action: input.action ?? 'project.release', cycleId, target: input.target ?? String(input.changes.lastRelease ?? ''), reason: '',
      actorUid: s.uid, actorEmail: s.email, at: serverTimestamp(),
    })
  }
  batch.update(doc(s.db, 'classes', classId, 'cycles', cycleId), { ...input.changes, lastAuditId: audit.id, updatedAt: serverTimestamp() })
  return batch.commit()
}

describe('liberação das avaliações por projeto', () => {
  it('no modo por projeto, nada é avaliado antes da liberação; depois, só o projeto liberado', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    const s = evaluator()
    // Rascunho, envio pela interface e envio montado à mão: todos recusados.
    await expectOperationError(submit(s, classId, cycleId, p1, false))
    await expectOperationError(submit(s, classId, cycleId, p1))
    await assertFails(rawSubmit(s, classId, cycleId, p1))

    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', true)
    const cycle = await getCycle(staff.db, classId, cycleId)
    expect(Object.keys(cycle.releasedProjects ?? {})).toEqual(['p1'])
    expect(cycle.lastRelease).toBe('p1')

    await assertSucceeds(submit(s, classId, cycleId, p1))
    await expectOperationError(submit(s, classId, cycleId, p3))
    await assertFails(rawSubmit(s, classId, cycleId, p3))
    // Controle: o mesmo envio montado à mão passa quando o projeto está liberado.
    await assertSucceeds(rawSubmit(student(13), classId, cycleId, assignmentIdFor('p1', studentEmail(13))))
    expect((await getCycle(staff.db, classId, cycleId)).counters.submitted).toBe(2)

    const logs = await listAuditLogs(staff.db, classId, cycleId)
    expect(logs.some((log) => log.action === 'project.release' && log.target === 'p1')).toBe(true)
  })

  it('ciclos no modo padrão, inclusive os anteriores à opção, aceitam todos os projetos', async () => {
    const { classId, cycleId } = await seedClass(staff)
    await assertSucceeds(submit(evaluator(), classId, cycleId, p3))
    // No modo padrão não há o que liberar.
    await expectOperationError(setProjectRelease(staff.db, staff, classId, cycleId, 'p1', true))
    await assertFails(rawRelease(staff, classId, cycleId, { changes: { 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1' } }))
  })

  it('o aluno não libera projetos nem escreve no mapa de liberações', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    const s = evaluator()
    await assertFails(rawRelease(s, classId, cycleId, { changes: { 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1' } }))
    await assertFails(updateDoc(doc(s.db, 'classes', classId, 'cycles', cycleId), { 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1' }))
    await assertFails(updateDoc(doc(s.db, 'classes', classId, 'cycles', cycleId), { 'settings.projectRelease': 'all' }))
    // Outro servidor também não.
    await assertFails(rawRelease(otherStaff, classId, cycleId, { changes: { 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1' } }))
  })

  it('recusa liberação sem auditoria, com dois projetos, de projeto inexistente, com horário forjado ou auditoria de outro projeto', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    const release = (changes: Record<string, unknown>, extra: { action?: string; target?: string; withAudit?: boolean } = {}) =>
      rawRelease(staff, classId, cycleId, { changes, ...extra })
    await assertFails(release({ 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1' }, { withAudit: false }))
    await assertFails(release({ 'releasedProjects.p1': serverTimestamp(), 'releasedProjects.p2': serverTimestamp(), lastRelease: 'p1' }))
    await assertFails(release({ 'releasedProjects.p9': serverTimestamp(), lastRelease: 'p9' }))
    await assertFails(release({ 'releasedProjects.p1': new Date(Date.now() - hour), lastRelease: 'p1' }))
    await assertFails(release({ 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p2' }))
    await assertFails(release({ 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1' }, { target: 'p2' }))
    await assertFails(release({ 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1' }, { action: 'project.unrelease' }))
    await assertFails(release({ 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1', endAt: new Date(Date.now() + 48 * hour) }))
    await assertFails(release({ 'releasedProjects.a@b': serverTimestamp(), lastRelease: 'a@b' }))
    await assertSucceeds(release({ 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1' }))
  })

  it('recolher bloqueia novos envios e preserva os já feitos', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    const s = evaluator()
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', true)
    await submit(s, classId, cycleId, p1)
    const other = student(13)
    const otherP1 = assignmentIdFor('p1', studentEmail(13))
    await submit(other, classId, cycleId, otherP1, false)

    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', false)
    expect((await getCycle(staff.db, classId, cycleId)).releasedProjects).toEqual({})
    await expectOperationError(submit(other, classId, cycleId, otherP1))
    await assertFails(rawSubmit(other, classId, cycleId, otherP1))
    // Envio e rascunho anteriores continuam guardados.
    const evaluations = await listEvaluations(staff.db, classId, cycleId)
    expect(evaluations.find((item) => item.id === p1)?.status).toBe('submitted')
    expect(evaluations.find((item) => item.id === otherP1)?.status).toBe('draft')
    expect((await getCycle(staff.db, classId, cycleId)).counters.submitted).toBe(1)
    // Recolher um projeto não liberado é recusado.
    await assertFails(rawRelease(staff, classId, cycleId, { changes: { 'releasedProjects.p2': deleteField(), lastRelease: 'p2' }, action: 'project.unrelease' }))
  })

  it('"Liberar todos" libera de uma vez e não volta ao modo por projeto com o ciclo aberto', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    await releaseAllProjects(staff.db, staff, classId, cycleId)
    const cycle = await getCycle(staff.db, classId, cycleId)
    expect(cycle.settings.projectRelease).toBe('all')
    await assertSucceeds(submit(evaluator(), classId, cycleId, p3))
    await expectOperationError(releaseAllProjects(staff.db, staff, classId, cycleId))
    await assertFails(rawRelease(staff, classId, cycleId, { changes: { settings: { ...cycle.settings, projectRelease: 'manual' } }, action: 'cycle.releaseAll', target: cycleId }))
    await assertFails(rawRelease(staff, classId, cycleId, { changes: { settings: { ...cycle.settings, projectRelease: 'manual' } }, action: 'cycle.visibility', target: cycleId }))
    // "Liberar todos" não muda outras opções junto.
    const { classId: c2, cycleId: y2 } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    const manual = await getCycle(staff.db, c2, y2)
    await assertFails(rawRelease(staff, c2, y2, { changes: { settings: { ...manual.settings, projectRelease: 'all', allowEvaluationEditing: false } }, action: 'cycle.releaseAll', target: y2 }))
  })

  it('o voto do público geral também espera a liberação', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual', publicVoting: true } })
    const visitor = outsider()
    const vote = () => savePublicEvaluation(visitor.db, visitor, classId, cycleId, 'p2', { scores: fullScores(7), feedback })
    await expectOperationError(vote())
    await assertFails(setDoc(doc(visitor.db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations', `pub__p2__${visitor.email}`), {
      projectId: 'p2', evaluatorEmail: visitor.email, evaluatorUid: visitor.uid, status: 'submitted', scores: fullScores(7), feedback,
      criteriaVersion: 1, revision: 1, submittedAt: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p2', true)
    await assertSucceeds(vote())
  })

  it('o documento do ciclo, lido pela turma e pelo público, continua sem e-mails', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual', publicVoting: true } })
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', true)
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p2', true)
    await submit(evaluator(), classId, cycleId, p1)
    const visitor = outsider()
    const read = await getDoc(doc(visitor.db, 'classes', classId, 'cycles', cycleId))
    expect(JSON.stringify(read.data())).not.toContain('@')
  })

  it('o ciclo nasce sem liberações e o modo só aceita os valores conhecidos', async () => {
    const { classId } = await seedClass(staff, { open: false })
    const base = {
      classId, title: 'Novo', description: '', status: 'draft', settings: { ...DEFAULT_SETTINGS }, criteria: DEFAULT_CRITERIA,
      criteriaIds: DEFAULT_CRITERIA.map((item) => item.id), criteriaMax: Object.fromEntries(DEFAULT_CRITERIA.map((item) => [item.id, item.maxScore])),
      criteriaVersion: 1, rubric: DEFAULT_RUBRIC, startAt: new Date(), endAt: new Date(Date.now() + hour),
      counters: { expected: 0, submitted: 0, waived: 0 }, lastSubmission: null, lastSubmissionAt: null, lastWaiver: null, lastAuditId: null,
      openedAt: null, closedAt: null, publishedAt: null, activePublicationId: null, publicationVersion: 0,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }
    const cycles = collection(staff.db, 'classes', classId, 'cycles')
    await assertFails(setDoc(doc(cycles), { ...base, releasedProjects: { p1: new Date() }, lastRelease: null }))
    await assertFails(setDoc(doc(cycles), { ...base, releasedProjects: {}, lastRelease: 'p1' }))
    await assertFails(setDoc(doc(cycles), { ...base, settings: { ...DEFAULT_SETTINGS, projectRelease: 'parcial' } }))
    // Front-end anterior, sem os campos novos: aceito.
    const settings = { ...DEFAULT_SETTINGS } as Record<string, unknown>
    delete settings.projectRelease
    await assertSucceeds(setDoc(doc(cycles), { ...base, settings }))
  })
})

// ---------------------------------------------------------------- Diretório e pedidos de inclusão

const joinRequestDoc = (s: Person, classId: string, overrides: Record<string, unknown> = {}) => ({
  classId, email: s.email, name: `Visitante 90`, message: '', status: 'pending',
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(), decidedBy: null, decidedByEmail: null, decidedAt: null, asks: 1,
  ...overrides,
})

const listedClass = async () => {
  const { classId } = await seedClass(staff, { open: false })
  await setClassListed(staff.db, classId, true)
  return classId
}

describe('diretório de turmas', () => {
  it('só a turma marcada como visível aparece, sem e-mail de aluno, e some ao esconder ou arquivar', async () => {
    const { classId } = await seedClass(staff, { open: false })
    const visitor = outsider()
    expect(await listClassDirectory(visitor.db)).toHaveLength(0)
    await setClassListed(staff.db, classId, true)
    expect(await isClassListed(staff.db, classId)).toBe(true)
    const listed = await listClassDirectory(visitor.db)
    expect(listed.map((item) => item.id)).toEqual([classId])
    expect(JSON.stringify(listed)).not.toContain('@aluno')

    // Editar a turma atualiza o diretório na mesma escrita.
    await updateClass(staff.db, classId, { name: 'Programação III' })
    expect((await listClassDirectory(visitor.db))[0]!.name).toBe('Programação III')

    await setClassListed(staff.db, classId, false)
    expect(await listClassDirectory(visitor.db)).toHaveLength(0)
    await setClassListed(staff.db, classId, true)
    const turma = await getClass(staff.db, classId)
    await updateClass(staff.db, classId, { ...turma, status: 'archived' })
    expect(await listClassDirectory(visitor.db)).toHaveLength(0)
    await expectOperationError(setClassListed(staff.db, classId, true))
  })

  it('a consulta ao diretório precisa de limite de até 100 turmas', async () => {
    await listedClass()
    const visitor = outsider()
    const directory = collection(visitor.db, 'classDirectory')
    await assertFails(getDocs(directory))
    await assertFails(getDocs(query(directory, limit(MAX_DIRECTORY_RESULTS + 1))))
    await assertFails(getCountFromServer(directory))
    await assertSucceeds(getDocs(query(directory, limit(MAX_DIRECTORY_RESULTS))))
    await assertSucceeds(getDocs(query(directory, orderBy('updatedAt', 'desc'), limit(10))))
    expect(await listClassDirectory(visitor.db)).toHaveLength(1)
  })

  it('a entrada copia a turma: dados diferentes, outro servidor, aluno e turma arquivada são recusados', async () => {
    const { classId } = await seedClass(staff, { open: false })
    const turma = await getClass(staff.db, classId)
    const entry = {
      name: turma.name, subject: turma.subject, course: turma.course, campus: turma.campus, year: turma.year,
      semester: turma.semester, color: 'branco', ownerEmail: turma.ownerEmail, updatedAt: serverTimestamp(),
    }
    const ref = (s: Person) => doc(s.db, 'classDirectory', classId)
    await assertFails(setDoc(ref(staff), { ...entry, name: 'Turma inventada' }))
    await assertFails(setDoc(ref(staff), { ...entry, ownerEmail: 'outra@ifsc.edu.br' }))
    await assertFails(setDoc(ref(staff), { ...entry, extra: 'campo' }))
    await assertFails(setDoc(ref(otherStaff), entry))
    await assertFails(setDoc(ref(outsider()), entry))
    await assertSucceeds(setDoc(ref(staff), entry))
    await assertFails(setDoc(doc(outsider().db, 'classDirectory', classId), entry))
    // Co-servidor também gerencia a visibilidade.
    await setClassEditors(staff.db, staff, classId, [otherStaff.email])
    await assertSucceeds(setClassListed(otherStaff.db, classId, false))
    // Servidores sem relação com a turma não listam o diretório.
    await assertFails(getDocs(collection(person(env, 'staff3', 'terceira@ifsc.edu.br').db, 'classDirectory')))
  })
})

describe('pedidos de inclusão', () => {
  it('o aluno de fora pede, o servidor aceita e a turma passa a aparecer para ele', async () => {
    const classId = await listedClass()
    const visitor = outsider()
    await requestToJoin(visitor.db, visitor, classId, { name: 'Visitante 90', message: 'Sou da turma B' })
    expect(await countPendingJoinRequests(staff.db, classId)).toBe(1)
    const mine = await listMyJoinRequests(visitor.db, visitor)
    expect(mine.map((item) => [item.classId, item.status])).toEqual([[classId, 'pending']])
    await expectOperationError(requestToJoin(visitor.db, visitor, classId, { name: 'Visitante 90', message: '' }))

    expect(await approveJoinRequests(staff.db, staff, classId, [visitor.email])).toEqual([visitor.email])
    const [request] = await listJoinRequests(staff.db, classId)
    expect(request).toMatchObject({ status: 'approved', decidedBy: staff.uid, decidedByEmail: staff.email })
    expect((await listMyClasses(visitor.db, visitor)).map((item) => item.id)).toEqual([classId])
    expect(await countPendingJoinRequests(staff.db, classId)).toBe(0)
  })

  it('recusa pedido em nome de outro aluno, com nome diferente do da conta, campos extras ou já decidido', async () => {
    const classId = await listedClass()
    const visitor = outsider()
    const ref = (email: string) => doc(visitor.db, 'classes', classId, 'joinRequests', email)
    await assertFails(setDoc(ref(studentEmail(91)), joinRequestDoc(visitor, classId, { email: studentEmail(91) })))
    await assertFails(setDoc(ref(visitor.email), joinRequestDoc(visitor, classId, { name: 'Outro Nome' })))
    await assertFails(setDoc(ref(visitor.email), joinRequestDoc(visitor, classId, { extra: true })))
    await assertFails(setDoc(ref(visitor.email), joinRequestDoc(visitor, classId, { status: 'approved' })))
    await assertFails(setDoc(ref(visitor.email), joinRequestDoc(visitor, classId, { decidedBy: visitor.uid })))
    await assertFails(setDoc(ref(visitor.email), joinRequestDoc(visitor, classId, { message: 'x'.repeat(301) })))
    await assertFails(setDoc(ref(visitor.email), joinRequestDoc(visitor, classId, { classId: 'outra' })))
    await assertSucceeds(setDoc(ref(visitor.email), joinRequestDoc(visitor, classId)))
    // Servidor não cria pedido em nome do aluno.
    await assertFails(setDoc(doc(staff.db, 'classes', classId, 'joinRequests', studentEmail(92)), { ...joinRequestDoc(visitor, classId), email: studentEmail(92) }))
  })

  it('sem a turma no diretório, arquivada, ou para quem já é membro ativo, não há pedido', async () => {
    const { classId } = await seedClass(staff, { open: false })
    const visitor = outsider()
    await assertFails(requestToJoin(visitor.db, visitor, classId, { name: 'Visitante 90', message: '' }))
    await setClassListed(staff.db, classId, true)
    const member = student(3)
    await assertFails(requestToJoin(member.db, member, classId, { name: 'Aluno 3', message: '' }))
    // Servidor não pede inclusão como aluno.
    await assertFails(setDoc(doc(staff.db, 'classes', classId, 'joinRequests', staff.email), joinRequestDoc(staff, classId)))
    const turma = await getClass(staff.db, classId)
    await updateClass(staff.db, classId, { ...turma, status: 'archived' })
    await assertFails(requestToJoin(visitor.db, visitor, classId, { name: 'Visitante 90', message: '' }))
  })

  it('o aluno não aceita o próprio pedido; outro servidor não lê nem decide; aceitar exige a matrícula junto', async () => {
    const classId = await listedClass()
    const visitor = outsider()
    await requestToJoin(visitor.db, visitor, classId, { name: 'Visitante 90', message: '' })
    const decisionData = (s: Person, status: string) => ({ status, decidedBy: s.uid, decidedByEmail: s.email, decidedAt: serverTimestamp(), updatedAt: serverTimestamp() })
    const ref = (s: Person) => doc(s.db, 'classes', classId, 'joinRequests', visitor.email)

    await assertFails(updateDoc(ref(visitor), decisionData(visitor, 'approved')))
    await assertFails(setDoc(doc(visitor.db, 'classes', classId, 'members', visitor.email), {
      classId, email: visitor.email, name: 'x', studentNumber: '', status: 'active', addedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
    await assertFails(getDocs(collection(otherStaff.db, 'classes', classId, 'joinRequests')))
    await assertFails(updateDoc(ref(otherStaff), decisionData(otherStaff, 'rejected')))
    // Aceite sem a matrícula, com autor forjado ou mudando outros campos: recusado.
    await assertFails(updateDoc(ref(staff), decisionData(staff, 'approved')))
    await assertFails(updateDoc(ref(staff), { ...decisionData(staff, 'rejected'), decidedBy: 'outro' }))
    await assertFails(updateDoc(ref(staff), { ...decisionData(staff, 'rejected'), name: 'Trocado' }))
    expect(await listMyClasses(visitor.db, visitor)).toHaveLength(0)

    // Co-servidor decide como o responsável.
    await setClassEditors(staff.db, staff, classId, [otherStaff.email])
    await assertSucceeds(approveJoinRequests(otherStaff.db, otherStaff, classId, [visitor.email]))
  })

  it('o aluno lê só os próprios pedidos', async () => {
    const classId = await listedClass()
    const a = outsider(90)
    const b = outsider(91)
    await requestToJoin(a.db, a, classId, { name: 'Visitante 90', message: 'oi' })
    await requestToJoin(b.db, b, classId, { name: 'Visitante 91', message: '' })
    await assertFails(getDoc(doc(a.db, 'classes', classId, 'joinRequests', b.email)))
    await assertFails(getDocs(collection(a.db, 'classes', classId, 'joinRequests')))
    await assertFails(getDocs(collectionGroup(a.db, 'joinRequests')))
    await assertFails(getDocs(query(collectionGroup(a.db, 'joinRequests'), where('email', '==', b.email))))
    expect((await listMyJoinRequests(a.db, a)).map((item) => item.email)).toEqual([a.email])
    // Contagens e consulta de grupo seguem as mesmas regras (nona rodada de pentest).
    await assertFails(getCountFromServer(collection(a.db, 'classes', classId, 'joinRequests')))
    await assertFails(getCountFromServer(query(collectionGroup(a.db, 'joinRequests'), where('email', '==', b.email))))
    await assertFails(getDocs(query(collectionGroup(staff.db, 'joinRequests'), where('classId', '==', classId))))
  })

  it('cancelar e pedir de novo; recusado, só o servidor reconsidera; aceito e removido, pode pedir de novo', async () => {
    const classId = await listedClass()
    const visitor = outsider()
    const ask = () => requestToJoin(visitor.db, visitor, classId, { name: 'Visitante 90', message: '' })
    await ask()
    await cancelJoinRequest(visitor.db, visitor, classId)
    expect((await listMyJoinRequests(visitor.db, visitor))[0]!.status).toBe('cancelled')
    await assertSucceeds(ask())

    await rejectJoinRequests(staff.db, staff, classId, [visitor.email])
    await expectOperationError(ask())
    await assertFails(setDoc(doc(visitor.db, 'classes', classId, 'joinRequests', visitor.email), joinRequestDoc(visitor, classId)))
    await assertFails(cancelJoinRequest(visitor.db, visitor, classId))

    await approveJoinRequests(staff.db, staff, classId, [visitor.email])
    expect((await listMyClasses(visitor.db, visitor)).map((item) => item.id)).toEqual([classId])
    await assertFails(ask())

    await setMemberStatus(staff.db, classId, visitor.email, 'removed')
    await assertSucceeds(ask())
    expect(await countPendingJoinRequests(staff.db, classId)).toBe(1)
  })

  it('aceitar quem já foi removido reativa a matrícula com os dados anteriores', async () => {
    const classId = await listedClass()
    const former = student(5, 'Nome Google')
    await setMemberStatus(staff.db, classId, former.email, 'removed')
    await requestToJoin(former.db, former, classId, { name: 'Nome Google', message: '' })
    await approveJoinRequests(staff.db, staff, classId, [former.email])
    const member = await getDoc(doc(staff.db, 'classes', classId, 'members', former.email))
    expect(member.data()).toMatchObject({ status: 'active', name: 'Aluno 5', studentNumber: '1004' })
  })

  // Cada aceite lê a matrícula com getAfter(); o lote precisa passar do limite de 20 acessos das
  // regras (SEG-04) sem ser recusado. Nona rodada de pentest: 240 pedidos aceitos nos emuladores.
  it('aceitar 30 pedidos de uma vez cabe num lote só', async () => {
    const classId = await listedClass()
    const visitors = Array.from({ length: 30 }, (_, i) => outsider(100 + i))
    for (const [i, visitor] of visitors.entries()) await requestToJoin(visitor.db, visitor, classId, { name: `Visitante ${100 + i}`, message: '' })
    expect(await approveJoinRequests(staff.db, staff, classId, visitors.map((visitor) => visitor.email))).toHaveLength(30)
    expect(await countPendingJoinRequests(staff.db, classId)).toBe(0)
  })
})

// ---------------------------------------------------------------- Espelho da liberação

describe('espelho da liberação (release/state)', () => {
  const mirror = async (classId: string, cycleId: string) => (await getDoc(releaseRef(staff.db, classId, cycleId))).data()

  it('acompanha liberação e recolhimento, igual ao ciclo, e não muda com os envios da turma', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual', publicVoting: true } })
    // A abertura já cria o espelho, sem liberações.
    expect(await mirror(classId, cycleId)).toMatchObject({ releasedProjects: {}, mode: 'manual', status: 'open' })
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', true)
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p2', true)
    let cycle = await getCycle(staff.db, classId, cycleId)
    let state = await mirror(classId, cycleId)
    expect(state?.releasedProjects).toEqual(cycle.releasedProjects)
    expect(state).toMatchObject({ mode: 'manual', status: 'open' })
    expect(state?.updatedAt.toMillis()).toBe(cycle.updatedAt.toMillis())

    const before = state?.updatedAt.toMillis()
    await submit(evaluator(), classId, cycleId, p1)
    expect((await mirror(classId, cycleId))?.updatedAt.toMillis()).toBe(before)

    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', false)
    cycle = await getCycle(staff.db, classId, cycleId)
    state = await mirror(classId, cycleId)
    expect(Object.keys(state?.releasedProjects ?? {})).toEqual(['p2'])
    expect(state?.releasedProjects).toEqual(cycle.releasedProjects)
    expect(JSON.stringify(state)).not.toContain('@')
  })

  it('a turma e o público com votação leem; quem está de fora, não; ninguém além do servidor grava', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', true)
    const s = evaluator()
    await assertSucceeds(getDoc(releaseRef(s.db, classId, cycleId)))
    await assertFails(getDoc(releaseRef(outsider().db, classId, cycleId)))
    await assertFails(getDoc(releaseRef(otherStaff.db, classId, cycleId)))
    await assertFails(getDocs(collection(s.db, 'classes', classId, 'cycles', cycleId, 'release')))
    const state = await mirror(classId, cycleId)
    const copy = { ...state, updatedAt: serverTimestamp() }
    await assertFails(setDoc(releaseRef(s.db, classId, cycleId), copy))
    await assertFails(setDoc(releaseRef(otherStaff.db, classId, cycleId), copy))

    const { classId: c2, cycleId: y2 } = await seedClass(staff, { settings: { projectRelease: 'manual', publicVoting: true } })
    await setProjectRelease(staff.db, staff, c2, y2, 'p1', true)
    await assertSucceeds(getDoc(releaseRef(outsider().db, c2, y2)))
  })

  it('recusa espelho diferente do ciclo', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', true)
    const state = (await mirror(classId, cycleId))!
    const ref = releaseRef(staff.db, classId, cycleId)
    const base = { releasedProjects: state.releasedProjects, mode: 'manual', status: 'open', updatedAt: serverTimestamp() }
    await assertFails(setDoc(ref, { ...base, releasedProjects: { ...state.releasedProjects, p2: serverTimestamp() } }))
    await assertFails(setDoc(ref, { ...base, releasedProjects: {} }))
    await assertFails(setDoc(ref, { ...base, mode: 'all' }))
    await assertFails(setDoc(ref, { ...base, status: 'closed' }))
    await assertFails(setDoc(ref, { ...base, updatedAt: new Date() }))
    await assertFails(setDoc(ref, { ...base, extra: true }))
    await assertFails(setDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'release', 'outro'), base))
    // Liberar no ciclo com o espelho divergente no mesmo lote também é recusado.
    const batch = writeBatch(staff.db)
    const audit = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
    batch.set(audit, { action: 'project.release', cycleId, target: 'p2', reason: '', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
    batch.update(doc(staff.db, 'classes', classId, 'cycles', cycleId), { 'releasedProjects.p2': serverTimestamp(), lastRelease: 'p2', lastAuditId: audit.id, updatedAt: serverTimestamp() })
    batch.set(ref, base)
    await assertFails(batch.commit())
    // Controle: a cópia fiel do ciclo é aceita, mesmo sozinha.
    await assertSucceeds(setDoc(ref, base))
    await assertFails(updateDoc(ref, { status: 'closed' }))
  })

  it('pausa, encerramento, reabertura e "Liberar todos" regravam o espelho', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', true)
    await startEditing(staff.db, staff, classId, cycleId, 'Ajuste de critérios')
    expect((await mirror(classId, cycleId))?.status).toBe('editing')

    const { classId: c2, cycleId: y2 } = await seedClass(staff, { settings: { projectRelease: 'manual', requireAllEvaluations: false } })
    await closeCycle(staff.db, staff, c2, y2)
    expect((await mirror(c2, y2))?.status).toBe('closed')
    await reopenCycle(staff.db, staff, c2, y2, new Date(Date.now() + 48 * hour), 'Prazo novo')
    expect((await mirror(c2, y2))?.status).toBe('open')
    await releaseAllProjects(staff.db, staff, c2, y2)
    expect(await mirror(c2, y2)).toMatchObject({ mode: 'all', status: 'open' })
  })

  it('co-servidor removido, aluno removido, conta não verificada e quem tenta apagar ou contar ficam de fora', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    await setProjectRelease(staff.db, staff, classId, cycleId, 'p1', true)
    const ref = (s: Person) => releaseRef(s.db, classId, cycleId)
    const copy = { ...(await mirror(classId, cycleId)), updatedAt: serverTimestamp() }
    const editor = person(env, 'co1', 'co@ifsc.edu.br')
    await setClassEditors(staff.db, staff, classId, ['co@ifsc.edu.br'])
    await assertSucceeds(setDoc(ref(editor), copy))
    await setClassEditors(staff.db, staff, classId, [])
    await assertFails(setDoc(ref(editor), copy))
    await assertFails(getDoc(ref(editor)))
    await setMemberStatus(staff.db, classId, studentEmail(9), 'removed')
    await assertFails(getDoc(ref(student(9))))
    await assertFails(getDoc(ref(person(env, 'nv1', studentEmail(10), { email_verified: false }))))
    await assertFails(getDoc(ref(person(env, 'gm1', 'alguem@gmail.com'))))
    await assertFails(getCountFromServer(collection(evaluator().db, 'classes', classId, 'cycles', cycleId, 'release')))
    await assertFails(deleteDoc(ref(staff)))
    await assertFails(setDoc(releaseRef(staff.db, classId, 'naoexiste'), { releasedProjects: {}, mode: 'all', status: 'draft', updatedAt: serverTimestamp() }))
    await assertFails(setDoc(ref(staff), { ...copy, releasedProjects: 'p1' }))
    await assertFails(setDoc(ref(staff), { ...copy, mode: null }))
  })

  it('o aluno não libera um projeto gravando o ciclo e o espelho no mesmo lote', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' } })
    const s = evaluator()
    const batch = writeBatch(s.db)
    batch.update(doc(s.db, 'classes', classId, 'cycles', cycleId), { 'releasedProjects.p1': serverTimestamp(), lastRelease: 'p1', updatedAt: serverTimestamp() })
    batch.set(releaseRef(s.db, classId, cycleId), { releasedProjects: { p1: serverTimestamp() }, mode: 'manual', status: 'open', updatedAt: serverTimestamp() })
    await assertFails(batch.commit())
  })

  it('ciclo em rascunho: o servidor pode espelhar, o aluno não lê', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { projectRelease: 'manual' }, open: false })
    const cycle = await getCycle(staff.db, classId, cycleId)
    await assertSucceeds(setDoc(releaseRef(staff.db, classId, cycleId), { releasedProjects: {}, mode: 'manual', status: cycle.status, updatedAt: serverTimestamp() }))
    await assertFails(getDoc(releaseRef(evaluator().db, classId, cycleId)))
  })

  it('no modo padrão o espelho não é criado', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { requireAllEvaluations: false } })
    await closeCycle(staff.db, staff, classId, cycleId)
    expect(await mirror(classId, cycleId)).toBeUndefined()
  })
})
