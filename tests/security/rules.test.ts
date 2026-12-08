import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { assignmentIdFor, competitionRanks } from '@avaliaif/shared'
import {
  OperationError,
  calculateReview,
  closeCycle,
  createClass,
  duplicateClass,
  extendDeadline,
  getCycle,
  importMembers,
  listAssignments,
  listEvaluations,
  listMyAssignments,
  listMyClasses,
  listMyEvaluations,
  listParticipants,
  loadPublishedResults,
  openCycle,
  publishResults,
  reopenCycle,
  revokePublication,
  archiveCycle,
  saveEvaluation,
  updateCycleConfig,
  waiveAssignment,
  clearCycleIdentifiers,
  moderateEvaluation,
  ensureProfile,
  importProjects,
  listProjects,
  listStudentProjects,
  backfillProjectCopies,
  setMemberStatus,
  getClass,
  updateClass,
  setClassEditors,
  leaveClass,
  listAuditLogs,
  listOwnClasses,
  relaxRequirement,
  waiveStudents,
  startEditing,
  cancelOpening,
  deleteProject,
  loadPublicCycle,
  savePublicEvaluation,
  changeVisibility,
  saveStaffGrade,
  listPublicEvaluations,
  publicEvaluationId,
  saveProject,
} from '../../frontend/src/services/operations.ts'
import { type Person, fullScores, hour, person, seedClass, setupEnvironment, studentEmail, teams } from './helpers.ts'

let env: RulesTestEnvironment
let staff: Person
let otherStaff: Person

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
  otherStaff = person(env, 'staff2', 'outra@ifsc.edu.br')
})

/** Envio montado manualmente, sem as verificações da interface. */
const rawSubmit = (s: Person, classId: string, cycleId: string, id: string, revision: number) => {
  const batch = writeBatch(s.db)
  batch.set(doc(s.db, 'classes', classId, 'cycles', cycleId, 'evaluations', id), {
    assignmentId: id, projectId: id.split('__')[0], evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'submitted',
    scores: fullScores(9), feedback, criteriaVersion: 1, revision, writes: revision, submittedAt: serverTimestamp(),
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  })
  batch.update(doc(s.db, 'classes', classId, 'cycles', cycleId), {
    'counters.submitted': increment(1), lastSubmission: id.split('__')[0], lastSubmissionAt: serverTimestamp(),
  })
  return batch.commit()
}

/** Envia todas as avaliações de um aluno. */
const submitAll = async (n: number, classId: string, cycleId: string, value = 8) => {
  const s = student(n)
  for (const assignment of await listMyAssignments(s.db, s, classId, cycleId)) {
    if (assignment.status === 'pending') {
      await saveEvaluation(s.db, s, classId, cycleId, assignment.id, { scores: fullScores(value), feedback, submit: true })
    }
  }
}

describe('identidade e perfis', () => {
  it('servidor e aluno institucionais criam o próprio perfil com o papel do domínio', async () => {
    await assertSucceeds(ensureProfile(staff.db, { uid: staff.uid, email: staff.email, emailVerified: true, displayName: 'Prof' }))
    const s = student(1)
    await assertSucceeds(ensureProfile(s.db, { uid: s.uid, email: s.email, emailVerified: true, displayName: 'Aluno' }))
    await assertFails(setDoc(doc(s.db, 'users', s.uid), {
      email: s.email, role: 'staff', displayName: '', createdAt: serverTimestamp(), lastLoginAt: serverTimestamp(),
    }))
    await assertFails(setDoc(doc(s.db, 'users', 'outro'), {
      email: s.email, role: 'student', displayName: '', createdAt: serverTimestamp(), lastLoginAt: serverTimestamp(),
    }))
  })

  it('nega domínio externo, domínio semelhante, e-mail não verificado e outro provedor', async () => {
    const input = { name: 'X', campus: '', course: '', subject: '', year: 2026, semester: '', description: '' }
    const outsiders = [
      person(env, 'g', 'prof@gmail.com'),
      person(env, 'e1', 'prof@ifsc.edu.br.evil.com'),
      person(env, 'e2', 'prof@xifsc.edu.br'),
      person(env, 'e3', 'prof@ifsc-edu.br'),
      person(env, 'u', 'prof@ifsc.edu.br', { email_verified: false }),
      person(env, 'p', 'prof@ifsc.edu.br', { firebase: { sign_in_provider: 'password', identities: {} } }),
    ]
    for (const outsider of outsiders) {
      await assertFails(createClass(outsider.db, outsider, input))
      await assertFails(setDoc(doc(outsider.db, 'users', outsider.uid), {
        email: outsider.email, role: 'staff', displayName: '', createdAt: serverTimestamp(), lastLoginAt: serverTimestamp(),
      }))
    }
    await assertFails(createClass(student(1).db, student(1), input))
    await assertFails(getDocs(collection(env.unauthenticatedContext().firestore() as never, 'classes')))
  })
})

describe('isolamento de turmas', () => {
  it('servidor acessa apenas as próprias turmas, inclusive por ID direto', async () => {
    const { classId, cycleId } = await seedClass(staff)
    await assertSucceeds(getDoc(doc(staff.db, 'classes', classId)))
    await assertFails(getDoc(doc(otherStaff.db, 'classes', classId)))
    await assertFails(getDoc(doc(otherStaff.db, 'classes', classId, 'cycles', cycleId)))
    await assertFails(getDocs(collection(otherStaff.db, 'classes', classId, 'members')))
    await assertFails(getDocs(collection(otherStaff.db, 'classes')))
    await assertSucceeds(getDocs(query(collection(otherStaff.db, 'classes'), where('ownerUid', '==', otherStaff.uid))))
    await assertFails(updateDoc(doc(otherStaff.db, 'classes', classId), { name: 'Invadida', updatedAt: serverTimestamp() }))
  })

  it('aluno acessa somente turmas com matrícula ativa', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const enrolled = student(1)
    const outsider = person(env, 'fora', 'fora@aluno.ifsc.edu.br')
    expect((await listMyClasses(enrolled.db, enrolled)).map((item) => item.id)).toEqual([classId])
    expect(await listMyClasses(outsider.db, outsider)).toEqual([])
    await assertFails(getDoc(doc(outsider.db, 'classes', classId)))
    await assertFails(getDoc(doc(outsider.db, 'classes', classId, 'cycles', cycleId)))
    await assertFails(getDocs(collectionGroup(enrolled.db, 'members')))
    await assertFails(getDoc(doc(enrolled.db, 'classes', classId, 'members', studentEmail(2))))
    // Matrícula removida perde o acesso.
    await updateDoc(doc(staff.db, 'classes', classId, 'members', studentEmail(1)), { status: 'removed', updatedAt: serverTimestamp() })
    await assertFails(getDoc(doc(enrolled.db, 'classes', classId)))
  })

  it('aluno não vê ciclos em rascunho nem altera turmas', async () => {
    const { classId, cycleId } = await seedClass(staff, { open: false })
    const s = student(1)
    await assertFails(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId)))
    await assertFails(getDocs(collection(s.db, 'classes', classId, 'cycles', cycleId, 'projects')))
    await assertFails(updateDoc(doc(s.db, 'classes', classId), { name: 'x', updatedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(s.db, 'classes', classId, 'members', 'novo@aluno.ifsc.edu.br'), {
      classId, email: 'novo@aluno.ifsc.edu.br', name: '', studentNumber: '', status: 'active', addedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
  })
})

describe('co-servidores', () => {
  it('o dono compartilha a turma; o co-servidor gerencia tudo, exceto a lista e o arquivamento', async () => {
    const { classId } = await seedClass(staff, { open: false })
    const colleague = person(env, 'staff3', 'colega@ifsc.edu.br')
    // Antes de ser adicionado: sem acesso.
    await assertFails(getDoc(doc(colleague.db, 'classes', classId)))
    expect(await listOwnClasses(colleague.db, colleague)).toEqual([])

    await setClassEditors(staff.db, staff, classId, ['Colega@IFSC.edu.br'])
    expect((await getClass(staff.db, classId)).editorEmails).toEqual(['colega@ifsc.edu.br'])
    expect((await listOwnClasses(colleague.db, colleague)).map((item) => item.id)).toEqual([classId])

    // Gerencia o conteúdo: dados da turma, alunos, ciclos, projetos e abertura.
    const turma = await getClass(colleague.db, classId)
    await assertSucceeds(updateClass(colleague.db, classId, { ...turma, description: 'Editada pelo colega' }))
    await assertSucceeds(importMembers(colleague.db, classId, [{ email: 'novo@aluno.ifsc.edu.br', name: 'Novo', studentNumber: '' }]))
    const cycles = await getDocs(collection(colleague.db, 'classes', classId, 'cycles'))
    await assertSucceeds(openCycle(colleague.db, colleague, classId, cycles.docs[0]!.id))
    await assertSucceeds(getDocs(collection(colleague.db, 'classes', classId, 'auditLogs')))

    // Não altera a lista de co-servidores nem arquiva.
    await expect(setClassEditors(colleague.db, colleague, classId, [])).rejects.toThrow('Somente o servidor responsável')
    await assertFails(updateDoc(doc(colleague.db, 'classes', classId), { editorEmails: ['colega@ifsc.edu.br', 'outro@ifsc.edu.br'], updatedAt: serverTimestamp() }))
    await assertFails(updateClass(colleague.db, classId, { ...turma, status: 'archived' }))
    await assertFails(updateDoc(doc(colleague.db, 'classes', classId), { ownerUid: colleague.uid, updatedAt: serverTimestamp() }))

    // Outros servidores continuam sem acesso; removido, o colega perde o acesso.
    await assertFails(getDoc(doc(otherStaff.db, 'classes', classId)))
    await setClassEditors(staff.db, staff, classId, [])
    await assertFails(getDoc(doc(colleague.db, 'classes', classId)))
    await assertFails(getDocs(collection(colleague.db, 'classes', classId, 'cycles')))
  })

  it('o co-servidor deixa a turma sozinho, retirando só o próprio e-mail', async () => {
    const { classId } = await seedClass(staff, { open: false })
    const colleague = person(env, 'staff3', 'colega@ifsc.edu.br')
    const third = person(env, 'staff4', 'terceiro@ifsc.edu.br')
    await setClassEditors(staff.db, staff, classId, ['colega@ifsc.edu.br', 'terceiro@ifsc.edu.br'])
    const ref = doc(colleague.db, 'classes', classId)
    // Não retira outro co-servidor, não troca a lista e não muda outro campo junto com a saída.
    await assertFails(updateDoc(ref, { editorEmails: ['colega@ifsc.edu.br'], updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ref, { editorEmails: ['outro@ifsc.edu.br'], updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ref, { editorEmails: ['terceiro@ifsc.edu.br'], description: 'Saindo', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(ref, { editorEmails: [], updatedAt: serverTimestamp() }))
    // Outro servidor, de fora, não usa a saída para mexer na turma.
    await assertFails(updateDoc(doc(otherStaff.db, 'classes', classId), { editorEmails: ['colega@ifsc.edu.br'], updatedAt: serverTimestamp() }))
    // O dono não "deixa" a própria turma.
    await expect(leaveClass(staff.db, staff, classId)).rejects.toThrow('Só um co-servidor')

    await assertSucceeds(leaveClass(colleague.db, colleague, classId))
    expect((await getClass(staff.db, classId)).editorEmails).toEqual(['terceiro@ifsc.edu.br'])
    await assertFails(getDoc(doc(colleague.db, 'classes', classId)))
    // Fora da lista, não volta sozinho.
    await assertFails(updateDoc(doc(colleague.db, 'classes', classId), { editorEmails: ['terceiro@ifsc.edu.br', 'colega@ifsc.edu.br'], updatedAt: serverTimestamp() }))
    expect((await listOwnClasses(third.db, third)).map((item) => item.id)).toEqual([classId])
  })

  it('recusa e-mails de aluno, de outro domínio, do próprio dono e listas grandes', async () => {
    const { classId } = await seedClass(staff, { open: false })
    const write = (editorEmails: string[]) => updateDoc(doc(staff.db, 'classes', classId), { editorEmails, updatedAt: serverTimestamp() })
    await assertFails(write([studentEmail(1)]))
    await assertFails(write(['prof@gmail.com']))
    await assertFails(write(['prof@ifsc.edu.br.evil.com']))
    await assertFails(write([staff.email]))
    await assertFails(write(Array.from({ length: 11 }, (_, i) => `s${i}@ifsc.edu.br`)))
    await assertSucceeds(write(Array.from({ length: 10 }, (_, i) => `s${i}@ifsc.edu.br`)))
    await expect(setClassEditors(staff.db, staff, classId, ['aluno@aluno.ifsc.edu.br'])).rejects.toThrow('institucionais')
    // Aluno da turma não vira gestor por estar na lista de alunos.
    await assertFails(updateClass(student(1).db, classId, { name: 'x' }))
  })
})

describe('turmas e matrículas', () => {
  it('edita e arquiva a turma a partir do documento completo, como a tela faz', async () => {
    const { classId } = await seedClass(staff, { open: false })
    const loaded = await getClass(staff.db, classId)
    await assertSucceeds(updateClass(staff.db, classId, { ...loaded, name: '  Técnico Integrado 2026-2 ', course: 'Técnico Integrado ao Ensino Médio em Informática' }))
    const saved = await getClass(staff.db, classId)
    expect(saved.name).toBe('Técnico Integrado 2026-2')
    expect(saved.ownerUid).toBe(staff.uid)
    await assertSucceeds(updateClass(staff.db, classId, { ...saved, status: 'archived' }))
    expect((await getClass(staff.db, classId)).status).toBe('archived')
    await assertFails(updateClass(otherStaff.db, classId, { ...saved, name: 'Invadida' }))
  })

  it('cor da turma: Branco por padrão, só ids da paleta, editável pelo co-servidor e não pelo aluno', async () => {
    const { classId } = await seedClass(staff, { open: false })
    expect((await getClass(staff.db, classId)).color).toBe('branco')
    const loaded = await getClass(staff.db, classId)
    await assertSucceeds(updateClass(staff.db, classId, { ...loaded, color: 'pavao' }))
    expect((await getClass(staff.db, classId)).color).toBe('pavao')

    const write = (color: unknown) => updateDoc(doc(staff.db, 'classes', classId), { color, updatedAt: serverTimestamp() })
    await assertFails(write('azul'))
    await assertFails(write('#039BE5'))
    await assertFails(write(3))
    await assertFails(write(''))
    await expect(updateClass(staff.db, classId, { color: 'azul' })).rejects.toThrow('cores da lista')

    await setClassEditors(staff.db, staff, classId, ['colega@ifsc.edu.br'])
    const colleague = person(env, 'staff3', 'colega@ifsc.edu.br')
    await assertSucceeds(updateClass(colleague.db, classId, { color: 'uva' }))
    await assertFails(updateClass(student(1).db, classId, { color: 'tomate' }))
    expect((await getClass(staff.db, classId)).color).toBe('uva')

    // A cópia mantém a cor da turma de origem.
    const copyId = await duplicateClass(staff.db, staff, classId, { name: 'Cópia', copyMembers: false })
    expect((await getClass(staff.db, copyId)).color).toBe('uva')
  })

  it('turma cadastrada antes das cores continua editável e arquivável sem o campo', async () => {
    const ref = doc(collection(staff.db, 'classes'))
    await assertSucceeds(setDoc(ref, {
      name: 'Turma antiga', campus: '', course: '', subject: '', year: 2026, semester: '1', description: '',
      ownerUid: staff.uid, ownerEmail: staff.email, editorEmails: [], status: 'active',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
    const legacy = await getClass(staff.db, ref.id)
    expect(legacy.color).toBeUndefined()
    await assertSucceeds(updateClass(staff.db, ref.id, { ...legacy, description: 'Sem cor ainda' }))
    expect((await getClass(staff.db, ref.id)).color).toBeUndefined()
    await assertSucceeds(updateClass(staff.db, ref.id, { ...legacy, status: 'archived' }))
    await assertSucceeds(updateClass(staff.db, ref.id, { color: 'salvia' }))
    expect((await getClass(staff.db, ref.id)).color).toBe('salvia')
  })

  it('reimportar a lista preserva vínculos e evita duplicatas', async () => {
    const { classId } = await seedClass(staff, { open: false })
    const before = await getDoc(doc(staff.db, 'classes', classId, 'members', studentEmail(1)))
    const summary = await importMembers(staff.db, classId, teams.flat().map((email, i) => ({ email, name: `Aluno ${i + 1}`, studentNumber: String(1000 + i) })))
    expect(summary.added).toEqual([])
    expect(summary.unchanged).toHaveLength(30)
    const after = await getDoc(doc(staff.db, 'classes', classId, 'members', studentEmail(1)))
    expect(after.data()!.addedAt.toMillis()).toBe(before.data()!.addedAt.toMillis())
    expect((await getDocs(collection(staff.db, 'classes', classId, 'members'))).size).toBe(30)
  })

  it('rejeita matrícula com domínio externo', async () => {
    const { classId } = await seedClass(staff, { open: false })
    await assertFails(importMembers(staff.db, classId, [{ email: 'x@gmail.com', name: '', studentNumber: '' }]))
  })
})

describe('abertura do ciclo e atribuições', () => {
  it('gera exatamente 120 atribuições e fixa o retrato dos participantes', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const cycle = await getCycle(staff.db, classId, cycleId)
    expect(cycle.status).toBe('open')
    expect(cycle.counters).toEqual({ expected: 120, submitted: 0, waived: 0 })
    expect(await listAssignments(staff.db, classId, cycleId)).toHaveLength(120)
    // Alteração da turma não modifica o ciclo aberto.
    await importMembers(staff.db, classId, [{ email: 'tardio@aluno.ifsc.edu.br', name: 'Tardio', studentNumber: '' }])
    expect(await listParticipants(staff.db, classId, cycleId)).toHaveLength(30)
    expect(await listAssignments(staff.db, classId, cycleId)).toHaveLength(120)
  })

  it('repetir uma abertura interrompida não duplica atribuições', async () => {
    const { classId, cycleId } = await seedClass(staff, { open: false })
    // Dois lotes de 40 gravados (participantes e parte das atribuições), depois interrupção.
    await expect(openCycle(staff.db, staff, classId, cycleId, { batchSize: 40, stopAfterBatches: 2 })).rejects.toThrow(OperationError)
    expect((await getCycle(staff.db, classId, cycleId)).status).toBe('opening')
    expect((await listAssignments(staff.db, classId, cycleId)).length).toBe(50)
    await expect(openCycle(staff.db, staff, classId, cycleId)).resolves.toMatchObject({ assignments: 120 })
    await expect(openCycle(staff.db, staff, classId, cycleId)).rejects.toThrow('já foi aberto')
    expect(await listAssignments(staff.db, classId, cycleId)).toHaveLength(120)
  })

  it('bloqueia critérios, projetos e configurações após a abertura', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const cycleRef = doc(staff.db, 'classes', classId, 'cycles', cycleId)
    await assertFails(updateDoc(cycleRef, { 'criteria': [], updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(cycleRef, { 'settings.allowSelfEvaluation': true, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(cycleRef, { 'criteriaMax.qualidade': 100, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'projects', 'p1'), { title: 'Novo', updatedAt: serverTimestamp() }))
    await expect(updateCycleConfig(staff.db, classId, cycleId, {} as never)).rejects.toThrow('com o ciclo em edição')
  })

  it('aluno não altera obrigações, contadores ou estado do ciclo', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const own = assignmentIdFor('p1', studentEmail(7))
    const cycleRef = doc(s.db, 'classes', classId, 'cycles', cycleId)
    await assertFails(updateDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'assignments', own), { status: 'waived' }))
    await assertFails(setDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'assignments', 'p2__' + studentEmail(7)), {
      participantEmail: studentEmail(7), participantName: '', projectId: 'p2', status: 'pending', required: true,
      waiverReason: null, waivedBy: null, waivedAt: null, waiverAuditId: null, createdAt: serverTimestamp(),
    }))
    await assertFails(updateDoc(cycleRef, { 'counters.submitted': 5 }))
    await assertFails(updateDoc(cycleRef, { 'counters.expected': 1 }))
    await assertFails(updateDoc(cycleRef, { status: 'closed' }))
    await assertFails(updateDoc(cycleRef, { 'counters.submitted': 1, lastSubmission: 'p1', lastSubmissionAt: serverTimestamp() }))
    // Reenvio contado duas vezes é recusado.
    await saveEvaluation(s.db, s, classId, cycleId, own, { scores: fullScores(), feedback, submit: true })
    await assertFails(rawSubmit(s, classId, cycleId, own, 2))
    expect((await getCycle(staff.db, classId, cycleId)).counters.submitted).toBe(1)
    expect((await listMyAssignments(s.db, s, classId, cycleId)).map((item) => item.projectId).sort()).toEqual(['p1', 'p3', 'p4', 'p5'])
    await assertFails(getDocs(collection(s.db, 'classes', classId, 'cycles', cycleId, 'assignments')))
    await assertFails(getDocs(collection(s.db, 'classes', classId, 'cycles', cycleId, 'participants')))
  })
})

describe('avaliações', () => {
  it('rascunho não conta e dois envios contam uma vez', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const id = assignmentIdFor('p1', s.email)
    await saveEvaluation(s.db, s, classId, cycleId, id, { scores: { qualidade: 7 }, feedback, submit: false })
    expect((await getCycle(staff.db, classId, cycleId)).counters.submitted).toBe(0)
    await saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(8), feedback, submit: true })
    await saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(9), feedback, submit: true })
    const cycle = await getCycle(staff.db, classId, cycleId)
    expect(cycle.counters.submitted).toBe(1)
    const evaluation = (await listMyEvaluations(s.db, s, classId, cycleId))[0]!
    expect(evaluation.revision).toBe(2)
    expect(evaluation.scores.qualidade).toBe(9)
    await expect(saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(9), feedback, submit: false })).rejects.toThrow()
  })

  it('rejeita notas inválidas, campos extras e envios incompletos', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const id = assignmentIdFor('p1', s.email)
    const attempt = (scores: Record<string, unknown>, submit = true) =>
      saveEvaluation(s.db, s, classId, cycleId, id, { scores: scores as never, feedback, submit })
    await assertFails(attempt({ ...fullScores(8), qualidade: 11 }))
    await assertFails(attempt({ ...fullScores(8), qualidade: -1 }))
    await assertFails(attempt({ ...fullScores(8), qualidade: '9' }))
    await assertFails(attempt({ criatividade: 8 }))
    const ref = doc(s.db, 'classes', classId, 'cycles', cycleId, 'evaluations', id)
    await assertFails(setDoc(ref, {
      assignmentId: id, projectId: 'p1', evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'draft', scores: {},
      feedback, criteriaVersion: 1, revision: 0, writes: 1, submittedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      weightedScore: 10,
    }))
    await assertFails(setDoc(ref, {
      assignmentId: id, projectId: 'p1', evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'draft', scores: { inventado: 5 },
      feedback, criteriaVersion: 1, revision: 0, writes: 1, submittedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
    // Envio sem atualizar o contador do ciclo é recusado.
    await assertFails(setDoc(ref, {
      assignmentId: id, projectId: 'p1', evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'submitted', scores: fullScores(8),
      feedback, criteriaVersion: 1, revision: 1, writes: 1, submittedAt: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
    // Outro avaliador declarado.
    await assertFails(setDoc(ref, {
      assignmentId: id, projectId: 'p1', evaluatorEmail: studentEmail(8), evaluatorUid: s.uid, status: 'draft', scores: {},
      feedback, criteriaVersion: 1, revision: 0, writes: 1, submittedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
  })

  it('rejeita o próprio projeto e atribuições de outros alunos', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(1)
    await assertFails(saveEvaluation(s.db, s, classId, cycleId, assignmentIdFor('p1', s.email), { scores: fullScores(), feedback, submit: false }))
    await assertFails(saveEvaluation(s.db, s, classId, cycleId, assignmentIdFor('p2', studentEmail(2)), { scores: fullScores(), feedback, submit: false }))
    const ref = doc(s.db, 'classes', classId, 'cycles', cycleId, 'evaluations', assignmentIdFor('p1', s.email))
    await assertFails(setDoc(ref, {
      assignmentId: ref.id, projectId: 'p1', evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'draft', scores: {},
      feedback, criteriaVersion: 1, revision: 0, writes: 1, submittedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
  })

  it('exige comentários quando configurado e respeita a proibição de edição', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { requirePositiveFeedback: true, allowEvaluationEditing: false } })
    const s = student(7)
    const id = assignmentIdFor('p1', s.email)
    await assertFails(saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(), feedback: { strengths: '  ', improvements: '' }, submit: true }))
    await assertSucceeds(saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(), feedback, submit: true }))
    await expect(saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(9), feedback, submit: true })).rejects.toThrow()
  })

  it('aluno não lê avaliações de outros e servidor não altera respostas', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const id = assignmentIdFor('p1', s.email)
    await saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(), feedback, submit: true })
    const other = student(8)
    await assertFails(getDoc(doc(other.db, 'classes', classId, 'cycles', cycleId, 'evaluations', id)))
    await assertFails(getDocs(collection(other.db, 'classes', classId, 'cycles', cycleId, 'evaluations')))
    const author = student(1)
    await assertFails(getDocs(query(collection(author.db, 'classes', classId, 'cycles', cycleId, 'evaluations'), where('projectId', '==', 'p1'))))
    await assertFails(updateDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'evaluations', id), { 'scores.qualidade': 1 }))
  })

  it('rejeita envio fora do prazo e após o encerramento', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { requireAllEvaluations: false } })
    const s = student(7)
    await saveEvaluation(s.db, s, classId, cycleId, assignmentIdFor('p1', s.email), { scores: fullScores(), feedback, submit: true })
    await closeCycle(staff.db, staff, classId, cycleId)
    await expect(saveEvaluation(s.db, s, classId, cycleId, assignmentIdFor('p1', s.email), { scores: fullScores(9), feedback, submit: true })).rejects.toThrow()
    // Contornando a interface, as regras recusam o reenvio e o rascunho após o encerramento.
    await assertFails(rawSubmit(s, classId, cycleId, assignmentIdFor('p1', s.email), 2))
    await assertFails(rawSubmit(s, classId, cycleId, assignmentIdFor('p3', s.email), 1))
    await assertFails(saveEvaluation(s.db, s, classId, cycleId, assignmentIdFor('p3', s.email), { scores: fullScores(9), feedback, submit: false }))

    const late = await seedClass(staff, { startAt: new Date(Date.now() - 3 * hour), endAt: new Date(Date.now() + hour) })
    await env.withSecurityRulesDisabled(async (admin) => {
      await updateDoc(doc(admin.firestore() as never, 'classes', late.classId, 'cycles', late.cycleId), { endAt: new Date(Date.now() - hour) })
    })
    await assertFails(saveEvaluation(s.db, s, late.classId, late.cycleId, assignmentIdFor('p1', s.email), { scores: fullScores(), feedback, submit: false }))
    // Prorrogação auditada reabre a janela.
    await extendDeadline(staff.db, staff, late.classId, late.cycleId, new Date(Date.now() + hour), 'Prorrogação combinada com a turma')
    await assertSucceeds(saveEvaluation(s.db, s, late.classId, late.cycleId, assignmentIdFor('p1', s.email), { scores: fullScores(), feedback, submit: false }))
  })

  it('rejeita avaliações antes da abertura agendada', async () => {
    const { classId, cycleId } = await seedClass(staff, { startAt: new Date(Date.now() + hour), endAt: new Date(Date.now() + 5 * hour) })
    const s = student(7)
    await assertFails(saveEvaluation(s.db, s, classId, cycleId, assignmentIdFor('p1', s.email), { scores: fullScores(), feedback, submit: false }))
  })
})

describe('participação, dispensa e encerramento', () => {
  it('encerramento exige zero pendências; dispensa exige justificativa e auditoria', async () => {
    const { classId, cycleId } = await seedClass(staff)
    for (let n = 1; n <= 29; n += 1) await submitAll(n, classId, cycleId)
    await expect(closeCycle(staff.db, staff, classId, cycleId)).rejects.toThrow('4 avaliações')
    // Mesmo contornando a interface, as regras recusam o encerramento.
    const auditRef = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
    const batch = writeBatch(staff.db)
    batch.set(auditRef, { action: 'cycle.close', cycleId, target: cycleId, reason: '', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
    batch.update(doc(staff.db, 'classes', classId, 'cycles', cycleId), { status: 'closed', closedAt: serverTimestamp(), lastAuditId: auditRef.id, updatedAt: serverTimestamp() })
    await assertFails(batch.commit())

    const absent = await listAssignments(staff.db, classId, cycleId)
    const pending = absent.filter((item) => item.participantEmail === studentEmail(30))
    expect(pending).toHaveLength(4)
    await expect(waiveAssignment(staff.db, staff, classId, cycleId, pending[0]!.id, '')).rejects.toThrow()
    await assertFails(waiveAssignment(student(1).db, student(1), classId, cycleId, pending[0]!.id, 'Tentativa do aluno'))
    for (const item of pending) await waiveAssignment(staff.db, staff, classId, cycleId, item.id, 'Matrícula cancelada')
    const cycle = await getCycle(staff.db, classId, cycleId)
    expect(cycle.counters).toEqual({ expected: 120, submitted: 116, waived: 4 })
    await assertSucceeds(closeCycle(staff.db, staff, classId, cycleId))
    expect((await getCycle(staff.db, classId, cycleId)).status).toBe('closed')
    // Encerrar não publica (RN23).
    expect((await getCycle(staff.db, classId, cycleId)).activePublicationId).toBeNull()
  })

  it('dispensa em lote os alunos ausentes, com auditoria por avaliação', async () => {
    const { classId, cycleId } = await seedClass(staff)
    for (let n = 1; n <= 28; n += 1) await submitAll(n, classId, cycleId)
    const count = await waiveStudents(staff.db, staff, classId, cycleId, [studentEmail(29), studentEmail(30)], 'Não compareceram à apresentação')
    expect(count).toBe(8)
    expect((await getCycle(staff.db, classId, cycleId)).counters).toEqual({ expected: 120, submitted: 112, waived: 8 })
    const audit = await getDocs(query(collection(staff.db, 'classes', classId, 'auditLogs'), where('action', '==', 'assignment.waive')))
    expect(audit.size).toBe(8)
    await assertSucceeds(closeCycle(staff.db, staff, classId, cycleId))
  })

  it('flexibilização justificada permite encerrar e publicar com pendências', async () => {
    const { classId, cycleId } = await seedClass(staff)
    for (let n = 1; n <= 27; n += 1) await submitAll(n, classId, cycleId)
    await expect(closeCycle(staff.db, staff, classId, cycleId)).rejects.toThrow('pendentes')
    // Aluno não flexibiliza; justificativa vazia é recusada pelas regras mesmo contornando a interface.
    await assertFails(relaxRequirement(student(1).db, student(1), classId, cycleId, 'Tentativa do aluno'))
    await expect(relaxRequirement(staff.db, staff, classId, cycleId, '')).rejects.toThrow('Justifique')
    const auditRef = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
    const cycle = await getCycle(staff.db, classId, cycleId)
    const batch = writeBatch(staff.db)
    batch.set(auditRef, { action: 'cycle.relax', cycleId, target: cycleId, reason: '', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
    batch.update(doc(staff.db, 'classes', classId, 'cycles', cycleId), { settings: { ...cycle.settings, requireAllEvaluations: false }, lastAuditId: auditRef.id, updatedAt: serverTimestamp() })
    await assertFails(batch.commit())
    // Não muda outras configurações junto.
    await assertFails(updateDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId), { 'settings.requireAllEvaluations': false, 'settings.allowSelfEvaluation': true, updatedAt: serverTimestamp() }))

    await relaxRequirement(staff.db, staff, classId, cycleId, 'Três alunos desistiram do curso')
    await assertSucceeds(closeCycle(staff.db, staff, classId, cycleId))
    const review = await calculateReview(staff.db, staff, classId, cycleId)
    expect(review.issues).toEqual([])
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const author = student(1)
    const result = (await loadPublishedResults(author.db, author, classId, cycleId, publicationId)).results[0]!
    expect(result.statistics!.validEvaluations).toBe(21)
    const audit = await getDocs(query(collection(staff.db, 'classes', classId, 'auditLogs'), where('action', '==', 'cycle.relax')))
    expect(audit.docs.map((item) => item.data().reason)).toEqual(['Três alunos desistiram do curso'])
  })

  it('não dispensa avaliação já enviada', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const id = assignmentIdFor('p1', s.email)
    await saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(), feedback, submit: true })
    await expect(waiveAssignment(staff.db, staff, classId, cycleId, id, 'Motivo qualquer')).rejects.toThrow('já foi enviada')
  })
})

describe('edição de ciclo aberto', () => {
  it('pausa as avaliações, permite editar e reabre preservando o que foi salvo', async () => {
    const { classId, cycleId } = await seedClass(staff)
    // Antes da pausa: envios em p1 e p5, um rascunho e uma dispensa.
    for (let n = 7; n <= 12; n += 1) {
      const s = student(n)
      await saveEvaluation(s.db, s, classId, cycleId, assignmentIdFor('p1', s.email), { scores: fullScores(8), feedback, submit: true })
    }
    const author = student(1)
    await saveEvaluation(author.db, author, classId, cycleId, assignmentIdFor('p5', author.email), { scores: fullScores(6), feedback, submit: true })
    const drafter = student(13)
    await saveEvaluation(drafter.db, drafter, classId, cycleId, assignmentIdFor('p1', drafter.email), { scores: { qualidade: 7 }, feedback, submit: false })
    await waiveAssignment(staff.db, staff, classId, cycleId, assignmentIdFor('p1', studentEmail(30)), 'Desistiu do curso')

    // Aluno não pausa o ciclo; servidor pausa com auditoria.
    await assertFails(startEditing(student(2).db, student(2), classId, cycleId, ''))
    await startEditing(staff.db, staff, classId, cycleId, 'Corrigir projetos')
    expect((await getCycle(staff.db, classId, cycleId)).status).toBe('editing')

    // Avaliações bloqueadas, mas o aluno vê o ciclo e o que salvou.
    await assertFails(rawSubmit(student(14), classId, cycleId, assignmentIdFor('p1', studentEmail(14)), 1))
    await assertFails(saveEvaluation(drafter.db, drafter, classId, cycleId, assignmentIdFor('p1', drafter.email), { scores: { qualidade: 9 }, feedback, submit: false }))
    await assertSucceeds(getDoc(doc(drafter.db, 'classes', classId, 'cycles', cycleId)))
    expect((await listMyEvaluations(drafter.db, drafter, classId, cycleId))[0]!.scores).toEqual({ qualidade: 7 })

    // Com envios, critérios e notas máximas ficam fixos; pesos, textos e prazos mudam.
    const cycle = await getCycle(staff.db, classId, cycleId)
    const base = { title: cycle.title, description: cycle.description, settings: cycle.settings, rubric: cycle.rubric, startAt: cycle.startAt.toDate(), endAt: cycle.endAt.toDate() }
    await assertSucceeds(updateCycleConfig(staff.db, classId, cycleId, { ...base, title: 'Projetos finais (corrigido)', criteria: cycle.criteria.map((c) => ({ ...c, weight: c.weight + 5 })) }))
    await assertFails(updateCycleConfig(staff.db, classId, cycleId, { ...base, criteria: cycle.criteria.map((c) => ({ ...c, maxScore: 5 })) }))
    await assertFails(updateCycleConfig(staff.db, classId, cycleId, { ...base, criteria: cycle.criteria.slice(1) }))

    // Projetos voltam a ser editáveis: p5 excluído; aluno novo na turma.
    await assertSucceeds(deleteProject(staff.db, classId, cycleId, 'p5'))
    await importMembers(staff.db, classId, [{ email: 'tardio@aluno.ifsc.edu.br', name: 'Tardio', studentNumber: '' }])

    // Reabertura interrompida volta à edição sem apagar nada.
    await updateDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId), { status: 'opening', updatedAt: serverTimestamp() })
    await cancelOpening(staff.db, classId, cycleId)
    expect((await getCycle(staff.db, classId, cycleId)).status).toBe('editing')
    expect((await listAssignments(staff.db, classId, cycleId)).length).toBe(120)

    const reopened = await openCycle(staff.db, staff, classId, cycleId)
    const after = await getCycle(staff.db, classId, cycleId)
    expect(after.status).toBe('open')
    expect(after.title).toBe('Projetos finais (corrigido)')
    // 31 alunos, 4 projetos: membros de p1..p4 avaliam 3; membros de p5 e o novo avaliam 4.
    expect(after.counters).toEqual({ expected: 24 * 3 + 7 * 4, submitted: 6, waived: 1 })
    expect('reopen' in reopened && reopened.reopen.ignoredSubmitted).toBe(1)

    // O rascunho continua lá e volta a poder ser enviado; o aluno novo pode avaliar.
    await assertSucceeds(saveEvaluation(drafter.db, drafter, classId, cycleId, assignmentIdFor('p1', drafter.email), { scores: fullScores(9), feedback, submit: true }))
    const late = person(env, 'tardio', 'tardio@aluno.ifsc.edu.br')
    await assertSucceeds(saveEvaluation(late.db, late, classId, cycleId, assignmentIdFor('p1', late.email), { scores: fullScores(7), feedback, submit: true }))
    expect((await getCycle(staff.db, classId, cycleId)).counters.submitted).toBe(8)

    // A apuração ignora a avaliação do projeto excluído e não aponta inconsistência de contagem.
    const review = await calculateReview(staff.db, staff, classId, cycleId).catch(() => null)
    expect(review).toBeNull() // ainda aberto: a apuração gravada exige encerramento
    await relaxRequirement(staff.db, staff, classId, cycleId, 'Teste de reabertura')
    await closeCycle(staff.db, staff, classId, cycleId)
    const final = await calculateReview(staff.db, staff, classId, cycleId)
    expect(final.issues).toEqual([])
    expect(final.ignoredEvaluations).toBe(1)
    expect(final.projects.find((p) => p.projectId === 'p1')!.statistics!.validEvaluations).toBe(8)
    const audit = await getDocs(query(collection(staff.db, 'classes', classId, 'auditLogs'), where('action', '==', 'cycle.edit')))
    expect(audit.docs.map((item) => item.data().reason)).toEqual(['Corrigir projetos'])
  })

  it('só ciclos em avaliação entram em edição', async () => {
    const draft = await seedClass(staff, { open: false })
    await expect(startEditing(staff.db, staff, draft.classId, draft.cycleId, '')).rejects.toThrow('Somente ciclos em avaliação')
  })
})

describe('votação do público geral', () => {
  const outsider = () => person(env, 'fora1', 'visitante@aluno.ifsc.edu.br')

  it('sem a opção, alunos de fora não veem o ciclo', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const visitor = outsider()
    await assertFails(getDoc(doc(visitor.db, 'classes', classId, 'cycles', cycleId)))
    await assertFails(savePublicEvaluation(visitor.db, visitor, classId, cycleId, 'p1', { scores: fullScores(), feedback }))
  })

  it('com a opção, qualquer aluno IFSC vota uma vez por projeto, sem ver e-mails nem afetar pendências', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { publicVoting: true } })
    const visitor = outsider()
    const view = await loadPublicCycle(visitor.db, visitor, classId, cycleId)
    expect(view.member).toBe(false)
    if (view.member) return
    expect(view.projects.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
    expect(JSON.stringify(view.projects)).not.toContain('@aluno')
    // Projetos completos (com e-mails), turma e atribuições continuam restritos.
    await assertFails(getDocs(collection(visitor.db, 'classes', classId, 'cycles', cycleId, 'projects')))
    await assertFails(getDoc(doc(visitor.db, 'classes', classId)))
    await assertFails(getDocs(collection(visitor.db, 'classes', classId, 'cycles', cycleId, 'assignments')))

    await assertSucceeds(savePublicEvaluation(visitor.db, visitor, classId, cycleId, 'p1', { scores: fullScores(7), feedback }))
    await assertSucceeds(savePublicEvaluation(visitor.db, visitor, classId, cycleId, 'p1', { scores: fullScores(9), feedback }))
    const votes = await listPublicEvaluations(staff.db, classId, cycleId)
    expect(votes).toHaveLength(1)
    expect(votes[0]).toMatchObject({ id: publicEvaluationId('p1', visitor.email), revision: 2 })
    expect((await getCycle(staff.db, classId, cycleId)).counters).toEqual({ expected: 120, submitted: 0, waived: 0 })

    // Recusas: nota inválida, voto em nome de outro, aluno da turma pelo canal público, servidor.
    await assertFails(savePublicEvaluation(visitor.db, visitor, classId, cycleId, 'p2', { scores: { ...fullScores(), qualidade: 11 }, feedback }))
    await assertFails(setDoc(doc(visitor.db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations', publicEvaluationId('p2', 'outro@aluno.ifsc.edu.br')), {
      projectId: 'p2', evaluatorEmail: visitor.email, evaluatorUid: visitor.uid, status: 'submitted', scores: fullScores(), feedback,
      criteriaVersion: 1, revision: 1, submittedAt: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
    const member = student(7)
    expect((await loadPublicCycle(member.db, member, classId, cycleId)).member).toBe(true)
    await assertFails(savePublicEvaluation(member.db, member, classId, cycleId, 'p1', { scores: fullScores(), feedback }))
    await assertFails(savePublicEvaluation(staff.db, staff, classId, cycleId, 'p1', { scores: fullScores(), feedback }))
    // Visitante não lê votos alheios.
    const other = person(env, 'fora2', 'outra.visitante@aluno.ifsc.edu.br')
    await assertFails(getDoc(doc(other.db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations', publicEvaluationId('p1', visitor.email))))
    await assertFails(getDocs(collection(other.db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations')))
  })

  it('não vota no próprio projeto nem após o encerramento; resultados separados por público', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { publicVoting: true, minEvaluationsForDisclosure: 1, requireAllEvaluations: false } })
    const visitors = [1, 2, 3].map((n) => person(env, `v${n}`, `visitante${n}@aluno.ifsc.edu.br`))
    // Aluno removido da turma vira público geral, mas não vota no próprio projeto.
    await updateDoc(doc(staff.db, 'classes', classId, 'members', studentEmail(2)), { status: 'removed', updatedAt: serverTimestamp() })
    const former = student(2)
    await assertFails(savePublicEvaluation(former.db, former, classId, cycleId, 'p1', { scores: fullScores(), feedback }))
    await assertSucceeds(savePublicEvaluation(former.db, former, classId, cycleId, 'p2', { scores: fullScores(6), feedback }))
    for (const visitor of visitors) await savePublicEvaluation(visitor.db, visitor, classId, cycleId, 'p1', { scores: fullScores(10), feedback: { strengths: `Público ${visitor.uid}`, improvements: '' } })
    for (let n = 1; n <= 30; n += 1) if (n !== 2) await submitAll(n, classId, cycleId, 6)
    await closeCycle(staff.db, staff, classId, cycleId)
    const rawPublic = (who: Person, projectId: string) => setDoc(doc(who.db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations', publicEvaluationId(projectId, who.email)), {
      projectId, evaluatorEmail: who.email, evaluatorUid: who.uid, status: 'submitted', scores: fullScores(), feedback,
      criteriaVersion: 1, revision: 1, submittedAt: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    })
    await assertFails(rawPublic(visitors[0]!, 'p2'))
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const author = student(1)
    const result = (await loadPublishedResults(author.db, author, classId, cycleId, publicationId)).results[0]!
    expect(result.statistics!.validEvaluations).toBe(27)
    expect(result.byAudience!.class!.statistics!.validEvaluations).toBe(24)
    expect(result.byAudience!.public!.statistics!.validEvaluations).toBe(3)
    expect(result.byAudience!.class!.statistics!.average).toBeCloseTo(6, 10)
    expect(result.byAudience!.public!.statistics!.average).toBeCloseTo(10, 10)
    expect(JSON.stringify(result)).not.toMatch(/visitante|evaluator|pub__/)
    await assertFails(getDocs(collection(visitors[0]!.db, 'classes', classId, 'cycles', cycleId, 'publications', publicationId, 'results')))
  })
})

describe('e-mail com "__" no voto do público geral', () => {
  // SEG-05: a leitura do próprio voto ainda inexistente conferia que o id tivesse exatamente três
  // partes separadas por "__". Um e-mail com "__" gera uma quarta, e o aluno de fora não votava.
  it('o aluno de fora com "__" no e-mail vota e relê o voto; outro aluno não lê o voto dele', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { publicVoting: true } })
    const odd = person(env, 'fora6', 'maria__souza@aluno.ifsc.edu.br')
    await savePublicEvaluation(odd.db, odd, classId, cycleId, 'p2', { scores: fullScores(), feedback })
    await assertSucceeds(getDoc(doc(odd.db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations', publicEvaluationId('p3', odd.email))))
    expect((await listPublicEvaluations(staff.db, classId, cycleId)).map((item) => item.evaluatorEmail)).toEqual([odd.email])
    // Ids forjados continuam recusados: o e-mail de outro, ou o próprio com um projeto embutido.
    const other = person(env, 'fora7', 'souza@aluno.ifsc.edu.br')
    await assertFails(getDoc(doc(other.db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations', publicEvaluationId('p2', odd.email))))
    await assertFails(getDoc(doc(other.db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations', `pub__p2__maria__${other.email}`)))
  })
})

describe('identificadores no documento do ciclo', () => {
  // SEG-01: o ciclo é lido por toda a turma e, com votação aberta, por qualquer aluno IFSC.
  // Nenhum campo dele pode carregar e-mail de aluno (atribuição de quem avaliou ou foi dispensado).
  it('envio e dispensa não deixam e-mails de alunos no ciclo lido por colegas e pelo público geral', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { publicVoting: true } })
    const victim = student(7)
    const [first] = await listMyAssignments(victim.db, victim, classId, cycleId)
    await saveEvaluation(victim.db, victim, classId, cycleId, first!.id, { scores: fullScores(9), feedback, submit: true })
    const absent = student(13)
    const [pending] = await listMyAssignments(absent.db, absent, classId, cycleId)
    await waiveAssignment(staff.db, staff, classId, cycleId, pending!.id, 'Ausência justificada')

    const visitor = person(env, 'fora1', 'visitante@aluno.ifsc.edu.br')
    for (const reader of [visitor, student(1)]) {
      const cycle = (await assertSucceeds(getDoc(doc(reader.db, 'classes', classId, 'cycles', cycleId)))).data()!
      expect(JSON.stringify(cycle)).not.toContain('@')
      expect(cycle.counters).toEqual({ expected: 120, submitted: 1, waived: 1 })
    }
    // A dispensa continua rastreável pelo servidor, na atribuição e na auditoria.
    const waived = (await listAssignments(staff.db, classId, cycleId)).find((item) => item.id === pending!.id)!
    expect(waived.status).toBe('waived')
    expect((await getCycle(staff.db, classId, cycleId)).lastWaiver).toBe(waived.waiverAuditId)
  })

  // A decisão de 01/12 veda e-mail de aluno em todo documento lido pela turma ou pelo público:
  // ciclo, publicProjects, board e overview. O ciclo já é conferido acima; o board, no bloco
  // "resultados abertos à turma". Aqui ficam o panorama (overview) e a cópia pública dos projetos.
  it('panorama e cópia pública dos projetos, lidos pela turma e pelo público, não contêm e-mail de aluno', async () => {
    const { classId, cycleId } = await seedClass(staff, {
      settings: { publicVoting: true, resultsVisibility: 'open', minEvaluationsForDisclosure: 1, requireAllEvaluations: false },
    })
    for (const n of [1, 2]) await submitAll(n, classId, cycleId)
    await closeCycle(staff.db, staff, classId, cycleId)
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })

    // Panorama (overview): não tem campos de comentário; só títulos, equipes e médias.
    const member = student(5)
    const view = await loadPublishedResults(member.db, member, classId, cycleId, publicationId)
    expect(view.overview).not.toBeNull()
    expect(view.overview!.projects).toHaveLength(5)
    expect(JSON.stringify(view.overview)).not.toContain('@')

    // Cópia pública dos projetos, lida por qualquer aluno IFSC de fora da turma.
    const visitor = person(env, 'fora3', 'visitante3@aluno.ifsc.edu.br')
    const pub = await loadPublicCycle(visitor.db, visitor, classId, cycleId)
    expect(pub.member).toBe(false)
    if (pub.member) return
    expect(pub.projects).toHaveLength(5)
    expect(JSON.stringify(pub.projects)).not.toContain('@')
    // Decisão de 02/12: os nomes dos integrantes aparecem na tela de avaliação do público geral.
    expect(pub.projects.find((item) => item.id === 'p1')!.memberNames).toEqual(teams[0]!.map((email) => email.split('@')[0]))
  })

  it('a cópia pública leva os nomes dos integrantes, mas não o e-mail guardado no lugar de um nome', async () => {
    const { classId, cycleId } = await seedClass(staff, { open: false, settings: { publicVoting: true } })
    const [first, ...rest] = teams[0]!
    await saveProject(staff.db, classId, cycleId, 'p1', {
      title: 'Projeto 1', description: '', teamName: 'Equipe 01', category: 'Jogos',
      memberEmails: teams[0]!, memberNames: [first!, ...rest.map((email) => `Nome ${email.split('@')[0]}`)],
      imageUrl: '', repositoryUrl: '', applicationUrl: '', videoUrl: '', instructions: '', order: 1,
    })
    await openCycle(staff.db, staff, classId, cycleId)

    const visitor = person(env, 'fora4', 'visitante4@aluno.ifsc.edu.br')
    const pub = await loadPublicCycle(visitor.db, visitor, classId, cycleId)
    if (pub.member) throw new Error('o visitante não é da turma')
    expect(pub.projects.find((item) => item.id === 'p1')!.memberNames).toEqual(rest.map((email) => `Nome ${email.split('@')[0]}`))
    expect(JSON.stringify(pub.projects)).not.toContain('@')
  })

  it('o aluno não aponta o envio para outro projeto nem o servidor forja a dispensa de outra atribuição', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const own = assignmentIdFor('p1', studentEmail(7))
    const batch = writeBatch(s.db)
    batch.set(doc(s.db, 'classes', classId, 'cycles', cycleId, 'evaluations', own), {
      assignmentId: own, projectId: 'p1', evaluatorEmail: s.email, evaluatorUid: s.uid, status: 'submitted',
      scores: fullScores(9), feedback, criteriaVersion: 1, revision: 1, writes: 1, submittedAt: serverTimestamp(),
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    })
    batch.update(doc(s.db, 'classes', classId, 'cycles', cycleId), { 'counters.submitted': increment(1), lastSubmission: 'p3', lastSubmissionAt: serverTimestamp() })
    await assertFails(batch.commit())

    // Auditoria de uma atribuição, dispensa gravada em outra.
    const target = assignmentIdFor('p2', studentEmail(13))
    const other = assignmentIdFor('p3', studentEmail(13))
    const audit = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
    const forged = writeBatch(staff.db)
    forged.set(audit, { action: 'assignment.waive', cycleId, target, reason: 'Ausência justificada', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
    forged.update(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'assignments', other), {
      status: 'waived', waiverReason: 'Ausência justificada', waivedBy: staff.uid, waivedAt: serverTimestamp(), waiverAuditId: audit.id,
    })
    forged.update(doc(staff.db, 'classes', classId, 'cycles', cycleId), { 'counters.waived': increment(1), lastWaiver: audit.id, updatedAt: serverTimestamp() })
    await assertFails(forged.commit())
    expect((await getCycle(staff.db, classId, cycleId)).counters).toEqual({ expected: 120, submitted: 0, waived: 0 })
  })

  it('ciclos antigos com e-mail são limpos pelo servidor ao abrir o ciclo; o aluno não limpa nem escolhe o valor', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { publicVoting: true } })
    await env.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'classes', classId, 'cycles', cycleId), {
        lastSubmission: assignmentIdFor('p1', studentEmail(7)),
        lastWaiver: assignmentIdFor('p2', studentEmail(13)),
      })
    })
    const s = student(1)
    const cycleRef = (who: Person) => doc(who.db, 'classes', classId, 'cycles', cycleId)
    await assertFails(updateDoc(cycleRef(s), { lastSubmission: null, lastWaiver: null }))
    await assertFails(updateDoc(cycleRef(staff), { lastSubmission: 'p4', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(cycleRef(staff), { lastSubmission: null, 'counters.waived': 3, updatedAt: serverTimestamp() }))
    expect(await clearCycleIdentifiers(staff.db, classId, cycleId)).toBe(true)
    expect(await clearCycleIdentifiers(staff.db, classId, cycleId)).toBe(false)
    const visitor = person(env, 'fora1', 'visitante@aluno.ifsc.edu.br')
    const cycle = (await getDoc(cycleRef(visitor))).data()!
    expect(cycle.lastSubmission).toBeNull()
    expect(cycle.lastWaiver).toBeNull()
    // O fluxo normal segue funcionando depois da limpeza.
    await submitAll(7, classId, cycleId)
    expect((await getCycle(staff.db, classId, cycleId)).counters.submitted).toBe(4)
  })
})

describe('e-mails dos integrantes nos projetos', () => {
  // SEG-03: `projects` guarda os e-mails dos integrantes e era lido por toda a turma. Um aluno
  // obtinha os e-mails de todos os colegas de outras equipes, embora a matrícula de cada um
  // (`members`) lhe seja negada. A turma passa a ler a cópia sem e-mails (`publicProjects`).
  it('o aluno da turma não lê projects e monta o painel sem nenhum e-mail de colega', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const reader = student(1)
    await assertFails(getDocs(collection(reader.db, 'classes', classId, 'cycles', cycleId, 'projects')))
    await assertFails(getDoc(doc(reader.db, 'classes', classId, 'cycles', cycleId, 'projects', 'p3')))
    const { projects, ownProjectIds } = await listStudentProjects(reader.db, reader, classId, cycleId)
    expect(projects.map((item) => item.id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
    expect(JSON.stringify(projects)).not.toContain('@')
    expect(ownProjectIds).toEqual(['p1'])
    // O próprio retrato sim; o de um colega, não.
    await assertFails(getDoc(doc(reader.db, 'classes', classId, 'cycles', cycleId, 'participants', studentEmail(20))))
    // Aluno removido e aluno de fora não leem a cópia sem a votação do público geral.
    await setMemberStatus(staff.db, classId, studentEmail(2), 'removed')
    for (const outsider of [student(2), person(env, 'fora5', 'visitante5@aluno.ifsc.edu.br')]) {
      await assertFails(getDocs(collection(outsider.db, 'classes', classId, 'cycles', cycleId, 'publicProjects')))
      await assertFails(getDocs(collection(outsider.db, 'classes', classId, 'cycles', cycleId, 'projects')))
    }
  })

  it('ciclos abertos antes da correção recebem a cópia que faltava, que depois não muda', async () => {
    const { classId, cycleId } = await seedClass(staff)
    // Simula um ciclo antigo: sem votação pública, a cópia não existia.
    await env.withSecurityRulesDisabled(async (admin) => {
      const copies = await getDocs(collection(admin.firestore(), 'classes', classId, 'cycles', cycleId, 'publicProjects'))
      for (const item of copies.docs) await deleteDoc(item.ref)
    })
    const reader = student(7)
    expect((await listStudentProjects(reader.db, reader, classId, cycleId)).projects).toHaveLength(0)
    const projects = await listProjects(staff.db, classId, cycleId)
    expect(await backfillProjectCopies(staff.db, classId, cycleId, await getCycle(staff.db, classId, cycleId), projects)).toBe(5)
    expect(await backfillProjectCopies(staff.db, classId, cycleId, await getCycle(staff.db, classId, cycleId), projects)).toBe(0)
    const { projects: copies, ownProjectIds } = await listStudentProjects(reader.db, reader, classId, cycleId)
    expect(copies).toHaveLength(5)
    expect(ownProjectIds).toEqual(['p2'])
    // Com o ciclo aberto, a cópia existente não é alterada, e o aluno não grava.
    const copy = doc(staff.db, 'classes', classId, 'cycles', cycleId, 'publicProjects', 'p1')
    await assertFails(setDoc(copy, { title: 'Outro título', updatedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(reader.db, 'classes', classId, 'cycles', cycleId, 'publicProjects', 'p9'), { title: 'Falso', updatedAt: serverTimestamp() }))
  })
})

describe('abertura com muitos projetos', () => {
  // SEG-04: os lotes de até 450 gravações juntavam atribuições de todos os projetos, e a regra de
  // cada uma lê o projeto. Com uns 10 projetos num lote, o limite de acessos das regras estourava
  // e o ciclo não abria.
  it('abre e reabre um ciclo de 30 alunos em 15 equipes de 2', async () => {
    const { classId, cycleId } = await seedClass(staff, { open: false, settings: { publicVoting: true } })
    for (const id of ['p1', 'p2', 'p3', 'p4', 'p5']) await deleteProject(staff.db, classId, cycleId, id)
    const all = teams.flat()
    for (let t = 0; t < 15; t++) {
      const members = all.slice(t * 2, t * 2 + 2)
      await saveProject(staff.db, classId, cycleId, `t${String(t + 1).padStart(2, '0')}`, {
        title: `Projeto ${t + 1}`, description: '', teamName: `Equipe ${t + 1}`, category: 'Sistemas',
        memberEmails: members, memberNames: members.map((email) => email.split('@')[0]!),
        imageUrl: '', repositoryUrl: '', applicationUrl: '', videoUrl: '', instructions: '', order: t + 1,
      })
    }
    const opened = await openCycle(staff.db, staff, classId, cycleId)
    expect(opened.assignments).toBe(30 * 14)
    const reader = student(1)
    expect((await listStudentProjects(reader.db, reader, classId, cycleId)).projects).toHaveLength(15)
    // Reabertura depois de uma edição: as mesmas regras, pelo caminho de reopenEditedCycle.
    await startEditing(staff.db, staff, classId, cycleId, 'Ajuste de projetos')
    await saveProject(staff.db, classId, cycleId, 't16', {
      title: 'Projeto 16', description: '', teamName: 'Equipe 16', category: 'Sistemas', memberEmails: [], memberNames: [],
      imageUrl: '', repositoryUrl: '', applicationUrl: '', videoUrl: '', instructions: '', order: 16,
    })
    const reopened = await openCycle(staff.db, staff, classId, cycleId)
    expect(reopened.assignments).toBe(30 * 15)
  })
})

describe('auditoria vinculada à transição', () => {
  // SEG-02: o histórico (RN31) não pode receber registros sem a operação correspondente.
  const auditDoc = (who: Person, classId: string, data: Record<string, unknown>) =>
    setDoc(doc(collection(who.db, 'classes', classId, 'auditLogs')), { target: '', reason: '', actorUid: who.uid, actorEmail: who.email, at: serverTimestamp(), ...data })

  it('recusa registros avulsos, de ciclo inexistente e de ação sem transição', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const co = person(env, 'co', 'co@ifsc.edu.br')
    await setClassEditors(staff.db, staff, classId, [co.email])
    await assertFails(auditDoc(co, classId, { action: 'cycle.revoke', cycleId, reason: 'REVOGACAO-FALSA' }))
    await assertFails(auditDoc(staff, classId, { action: 'assignment.waive', cycleId, target: assignmentIdFor('p1', studentEmail(3)), reason: 'DISPENSA-FALSA' }))
    await assertFails(auditDoc(staff, classId, { action: 'cycle.close', cycleId: 'inexistente', reason: '' }))
    await assertFails(auditDoc(staff, classId, { action: 'evaluation.moderate', cycleId, reason: 'Comentário ofensivo' }))
    // Registro de dispensa junto de uma transição de ciclo (e vice-versa) também é recusado.
    const audit = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
    const batch = writeBatch(staff.db)
    batch.set(audit, { action: 'assignment.waive', cycleId, target: cycleId, reason: 'Prazo', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
    batch.update(doc(staff.db, 'classes', classId, 'cycles', cycleId), { endAt: new Date(Date.now() + 48 * hour), lastAuditId: audit.id, updatedAt: serverTimestamp() })
    await assertFails(batch.commit())
    const history = await listAuditLogs(staff.db, classId, cycleId)
    expect(history.map((item) => item.reason)).not.toContain('REVOGACAO-FALSA')
    expect(history.map((item) => item.action)).toEqual(['cycle.open'])
  })

  it('as transições reais continuam gravando o histórico', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { requireAllEvaluations: true } })
    await extendDeadline(staff.db, staff, classId, cycleId, new Date(Date.now() + 48 * hour), 'Feriado')
    await waiveAssignment(staff.db, staff, classId, cycleId, assignmentIdFor('p1', studentEmail(13)), 'Ausência justificada')
    await relaxRequirement(staff.db, staff, classId, cycleId, 'Desistências na turma')
    await closeCycle(staff.db, staff, classId, cycleId)
    const actions = (await listAuditLogs(staff.db, classId, cycleId)).map((item) => item.action).sort()
    expect(actions).toEqual(['assignment.waive', 'cycle.close', 'cycle.extend', 'cycle.open', 'cycle.relax'])
  })
})

describe('categorias de projetos', () => {
  it('guarda a categoria, recusa categoria longa e publica a posição dentro de cada categoria', async () => {
    const { classId, cycleId } = await seedClass(staff, { open: false, settings: { resultsVisibility: 'open', showRanking: true } })
    const project = doc(staff.db, 'classes', classId, 'cycles', cycleId, 'projects', 'p1')
    expect((await getDoc(project)).data()!.category).toBe('Jogos')
    await assertFails(updateDoc(project, { category: 'x'.repeat(61), updatedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(project, { category: 'Jogos digitais', updatedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(project, { category: 'Jogos', updatedAt: serverTimestamp() }))
    await openCycle(staff.db, staff, classId, cycleId)
    for (let n = 1; n <= 30; n += 1) await submitAll(n, classId, cycleId, 4 + (n % 6))
    await closeCycle(staff.db, staff, classId, cycleId)
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const s = student(1)
    const { board } = await loadPublishedResults(s.db, s, classId, cycleId, publicationId)
    expect(new Set(board.map((entry) => entry.category))).toEqual(new Set(['Jogos', 'Sistemas']))
    for (const category of ['Jogos', 'Sistemas']) {
      const inCategory = board.filter((entry) => entry.category === category)
      // Médias iguais (nas duas casas exibidas) dividem a posição: 1º, 1º, 3º.
      const expected = competitionRanks(inCategory, (entry) => entry.statistics?.average, (entry) => entry.projectId)
      expect(inCategory.map((entry) => entry.categoryRank)).toEqual(inCategory.map((entry) => expected.get(entry.projectId)))
      expect(Math.min(...inCategory.map((entry) => entry.categoryRank!))).toBe(1)
    }
  })
})

describe('resultados abertos à turma', () => {
  const finish = async (settings = {}) => {
    const ids = await seedClass(staff, { settings })
    for (let n = 1; n <= 30; n += 1) await submitAll(n, ids.classId, ids.cycleId, 5 + (n % 5))
    await closeCycle(staff.db, staff, ids.classId, ids.cycleId)
    return ids
  }
  const boardOf = (who: Person, classId: string, cycleId: string, pubId: string) =>
    collection(who.db, 'classes', classId, 'cycles', cycleId, 'publications', pubId, 'board')

  it('colegas veem e comparam todos os projetos; nota acadêmica e avaliadores ficam de fora', async () => {
    const { classId, cycleId } = await finish({ resultsVisibility: 'open', showRanking: true, academicComposition: { enabled: true, peerWeight: 0.5, publishToStudents: true } })
    await saveStaffGrade(staff.db, staff, classId, cycleId, 'p2', 9.5, '')
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const s = student(1)
    const view = await loadPublishedResults(s.db, s, classId, cycleId, publicationId)
    expect(view.board.map((entry) => entry.projectId).sort()).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
    expect(view.board.every((entry) => entry.rank !== null)).toBe(true)
    expect(JSON.stringify(view.board)).not.toMatch(/academic|9\.5|audienceEmails|@aluno|evaluator/)
    // O resultado completo (com nota acadêmica) de outra equipe continua restrito.
    await assertFails(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'publications', publicationId, 'results', 'p2')))
    // Fora da turma, aluno removido e público geral não leem o painel.
    await assertFails(getDocs(boardOf(person(env, 'fora9', 'fora9@aluno.ifsc.edu.br'), classId, cycleId, publicationId)))
    await updateDoc(doc(staff.db, 'classes', classId, 'members', studentEmail(3)), { status: 'removed', updatedAt: serverTimestamp() })
    await assertFails(getDocs(boardOf(student(3), classId, cycleId, publicationId)))
    // Painel imutável.
    await assertFails(updateDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'publications', publicationId, 'board', 'p1'), { rank: 1 }))
  })

  it('sem comentários dos outros, o painel não os recebe nem pode recebê-los', async () => {
    const { classId, cycleId } = await finish({ resultsVisibility: 'open', showOtherComments: false })
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const s = student(1)
    const view = await loadPublishedResults(s.db, s, classId, cycleId, publicationId)
    expect(view.board.every((entry) => entry.strengths.length === 0 && entry.improvements.length === 0)).toBe(true)
    expect(view.results[0]!.strengths.length).toBeGreaterThan(0)
  })

  it('nos outros modos não há painel; a visibilidade muda sem reabrir e vale ao republicar', async () => {
    const { classId, cycleId } = await finish({ resultsVisibility: 'comparative' })
    const first = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const s = student(1)
    expect((await loadPublishedResults(s.db, s, classId, cycleId, first.publicationId)).board).toEqual([])
    await assertFails(getDocs(boardOf(s, classId, cycleId, first.publicationId)))

    // Aluno não muda a visibilidade; servidor muda com auditoria, sem reabrir avaliações.
    await assertFails(changeVisibility(s.db, s, classId, cycleId, { resultsVisibility: 'open', showRanking: false, showOtherComments: true }, ''))
    await changeVisibility(staff.db, staff, classId, cycleId, { resultsVisibility: 'open', showRanking: false, showOtherComments: true }, 'Turma pediu para comparar')
    const cycle = await getCycle(staff.db, classId, cycleId)
    expect(cycle.status).toBe('published')
    expect(cycle.settings.resultsVisibility).toBe('open')
    // A mudança não pode carregar outras configurações junto.
    await assertFails(updateDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId), { 'settings.resultsVisibility': 'shared', 'settings.allowSelfEvaluation': true, updatedAt: serverTimestamp() }))

    const second = await publishResults(staff.db, staff, classId, cycleId, { reason: 'Abrir os resultados à turma' })
    expect((await loadPublishedResults(s.db, s, classId, cycleId, second.publicationId)).board).toHaveLength(5)
    const audit = await getDocs(query(collection(staff.db, 'classes', classId, 'auditLogs'), where('action', '==', 'cycle.visibility')))
    expect(audit.docs.map((item) => item.data().reason)).toEqual(['Turma pediu para comparar'])
  })
})

// SEG-06: a nota do servidor mudava depois da publicação, sem auditoria, e o relatório lia o valor novo.
describe('nota do servidor depois da publicação', () => {
  it('fica fixa com a publicação e no arquivamento; muda de novo só depois da revogação justificada', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { academicComposition: { enabled: true, peerWeight: 0.5, publishToStudents: true } } })
    for (let n = 1; n <= 30; n += 1) await submitAll(n, classId, cycleId)
    // Com o ciclo aberto ou encerrado, o servidor registra a nota normalmente.
    await assertSucceeds(saveStaffGrade(staff.db, staff, classId, cycleId, 'p1', 7, ''))
    await closeCycle(staff.db, staff, classId, cycleId)
    await assertSucceeds(saveStaffGrade(staff.db, staff, classId, cycleId, 'p1', 8, ''))
    await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    await setClassEditors(staff.db, staff, classId, ['colega@ifsc.edu.br'])
    const colleague = person(env, 'colega', 'colega@ifsc.edu.br')
    // Publicado: nem o dono nem o co-servidor trocam a nota em silêncio.
    await assertFails(saveStaffGrade(colleague.db, colleague, classId, cycleId, 'p1', 2, ''))
    await assertFails(saveStaffGrade(staff.db, staff, classId, cycleId, 'p1', 2, ''))
    await assertFails(saveStaffGrade(staff.db, staff, classId, cycleId, 'p3', 2, ''))
    // Revogação justificada (auditada) devolve o ciclo a "encerrado" e libera a correção.
    await revokePublication(staff.db, staff, classId, cycleId, 'Correção da nota do servidor')
    await assertSucceeds(saveStaffGrade(colleague.db, colleague, classId, cycleId, 'p1', 9, ''))
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: 'Nota corrigida' })
    await archiveCycle(staff.db, staff, classId, cycleId, 'Fim do semestre')
    await assertFails(saveStaffGrade(colleague.db, colleague, classId, cycleId, 'p1', 2, ''))
    // A nota guardada é a da última publicação.
    const grade = (await getDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'staffGrades', 'p1'))).data()
    expect(grade?.grade).toBe(9)
    const s = student(1)
    expect((await loadPublishedResults(s.db, s, classId, cycleId, publicationId)).results[0]?.academic?.staffScore).toBe(9)
  })

  it('registra quem gravou a nota e recusa autor forjado', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { academicComposition: { enabled: true, peerWeight: 0.5, publishToStudents: true } } })
    await setClassEditors(staff.db, staff, classId, ['colega@ifsc.edu.br'])
    const colleague = person(env, 'colega', 'colega@ifsc.edu.br')
    await assertSucceeds(saveStaffGrade(colleague.db, colleague, classId, cycleId, 'p1', 7, ''))
    const saved = (await getDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'staffGrades', 'p1'))).data()
    expect(saved?.updatedBy).toBe('colega')
    expect(saved?.updatedByEmail).toBe('colega@ifsc.edu.br')
    const ref = doc(colleague.db, 'classes', classId, 'cycles', cycleId, 'staffGrades', 'p1')
    // Sem autor, com o autor de outro servidor ou com e-mail diferente do token: recusado.
    await assertFails(setDoc(ref, { grade: 6, comment: '', updatedAt: serverTimestamp() }))
    await assertFails(setDoc(ref, { grade: 6, comment: '', updatedAt: serverTimestamp(), updatedBy: staff.uid, updatedByEmail: staff.email }))
    await assertFails(setDoc(ref, { grade: 6, comment: '', updatedAt: serverTimestamp(), updatedBy: 'colega', updatedByEmail: staff.email }))
  })
})

describe('concorrência', () => {
  it('envios simultâneos mantêm o contador consistente', async () => {
    const { classId, cycleId } = await seedClass(staff)
    await Promise.all(Array.from({ length: 30 }, (_, i) => {
      const s = student(i + 1)
      const project = `p${(Math.floor(i / 6) + 1) % 5 + 1}`
      return saveEvaluation(s.db, s, classId, cycleId, assignmentIdFor(project, s.email), { scores: fullScores(), feedback, submit: true })
    }))
    const cycle = await getCycle(staff.db, classId, cycleId)
    const submitted = (await listEvaluations(staff.db, classId, cycleId)).filter((item) => item.status === 'submitted')
    expect(cycle.counters.submitted).toBe(30)
    expect(submitted).toHaveLength(30)
  })

  it('submissão simultânea ao encerramento não perde dados', async () => {
    const { classId, cycleId } = await seedClass(staff, { settings: { requireAllEvaluations: false } })
    const outcomes: Array<{ id: string; ok: boolean }> = []
    const submissions = Array.from({ length: 24 }, (_, i) => {
      const s = student(i + 7)
      const id = assignmentIdFor('p1', s.email)
      return saveEvaluation(s.db, s, classId, cycleId, id, { scores: fullScores(), feedback, submit: true })
        .then(() => outcomes.push({ id, ok: true }), () => outcomes.push({ id, ok: false }))
    })
    const closing = new Promise((resolve) => setTimeout(resolve, 15)).then(() => closeCycle(staff.db, staff, classId, cycleId))
    await Promise.all([...submissions, closing])
    const cycle = await getCycle(staff.db, classId, cycleId)
    expect(cycle.status).toBe('closed')
    const stored = new Map((await listEvaluations(staff.db, classId, cycleId)).map((item) => [item.id, item]))
    for (const outcome of outcomes) {
      // Todo envio confirmado está armazenado; todo envio recusado não deixou resíduo enviado.
      expect(stored.get(outcome.id)?.status === 'submitted').toBe(outcome.ok)
      if (outcome.ok) expect(stored.get(outcome.id)!.submittedAt!.toMillis()).toBeLessThanOrEqual(cycle.closedAt!.toMillis())
    }
    expect(cycle.counters.submitted).toBe(outcomes.filter((item) => item.ok).length)
    const review = await calculateReview(staff.db, staff, classId, cycleId)
    expect(review.issues).toEqual([])
  })
})

describe('apuração e publicação', () => {
  const completeCycle = async (settings = {}) => {
    const ids = await seedClass(staff, { settings })
    for (let n = 1; n <= 30; n += 1) await submitAll(n, ids.classId, ids.cycleId, 5 + (n % 5))
    await closeCycle(staff.db, staff, ids.classId, ids.cycleId)
    return ids
  }

  it('resultados preliminares e publicações em preparo ficam invisíveis aos alunos', async () => {
    const { classId, cycleId } = await completeCycle()
    await calculateReview(staff.db, staff, classId, cycleId)
    const s = student(1)
    await assertFails(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'review', 'summary')))
    await expect(publishResults(staff.db, staff, classId, cycleId, { reason: '', failAfterResults: 2 })).rejects.toThrow('Falha simulada')
    const cycle = await getCycle(staff.db, classId, cycleId)
    expect(cycle.status).toBe('closed')
    expect(cycle.activePublicationId).toBeNull()
    const pubs = await getDocs(collection(staff.db, 'classes', classId, 'cycles', cycleId, 'publications'))
    expect(pubs.docs.map((item) => item.data().status)).toEqual(['preparing'])
    const partial = pubs.docs[0]!.id
    await assertFails(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'publications', partial)))
    await assertFails(getDocs(query(collection(s.db, 'classes', classId, 'cycles', cycleId, 'publications', partial, 'results'), where('audienceEmails', 'array-contains', s.email))))
    // A publicação parcial não pode ser ativada sem passar por "complete" com a troca.
    await assertFails(updateDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'publications', partial), { status: 'complete', completedAt: serverTimestamp() }))
  })

  it('publica versão completa e o aluno lê apenas o próprio projeto e campos liberados', async () => {
    const { classId, cycleId } = await completeCycle({ resultsVisibility: 'comparative' })
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const s = student(1)
    const mine = await loadPublishedResults(s.db, s, classId, cycleId, publicationId)
    expect(mine.results.map((item) => item.projectId)).toEqual(['p1'])
    expect(mine.overview?.classAverage).toBeTypeOf('number')
    expect(mine.overview?.projects).toEqual([])
    const serialized = JSON.stringify(mine)
    expect(serialized).not.toMatch(/evaluator|evaluationId|aluno0[7-9]@/)
    await assertFails(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'publications', publicationId, 'results', 'p2')))
    await assertFails(getDocs(collection(s.db, 'classes', classId, 'cycles', cycleId, 'publications', publicationId, 'results')))
    // Versão publicada é imutável.
    await assertFails(updateDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'publications', publicationId, 'results', 'p1'), { withheld: true }))
    await assertFails(setDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'publications', publicationId, 'results', 'p9'), { projectId: 'p9' }))
    // Aluno não publica nem lê a apuração.
    await assertFails(getDocs(collection(s.db, 'classes', classId, 'cycles', cycleId, 'review')))
  })

  it('modo privado não entrega panorama da turma', async () => {
    const { classId, cycleId } = await completeCycle({ resultsVisibility: 'private' })
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const s = student(1)
    await assertFails(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'publications', publicationId, 'overview', 'class')))
    const mine = await loadPublishedResults(s.db, s, classId, cycleId, publicationId)
    expect(mine.overview).toBeNull()
  })

  it('modo compartilhado entrega notas dos projetos, mas não os comentários alheios', async () => {
    const { classId, cycleId } = await completeCycle({ resultsVisibility: 'shared', showRanking: true })
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const s = student(1)
    const mine = await loadPublishedResults(s.db, s, classId, cycleId, publicationId)
    expect(mine.overview!.projects).toHaveLength(5)
    expect(mine.overview!.projects.every((item) => item.rank !== null)).toBe(true)
    expect(mine.results).toHaveLength(1)
  })

  it('moderação oculta comentários sem apagar o original', async () => {
    const { classId, cycleId } = await completeCycle()
    const target = assignmentIdFor('p1', studentEmail(7))
    await moderateEvaluation(staff.db, staff, classId, cycleId, target, { hideStrengths: true, hideImprovements: true, reason: 'Conteúdo inadequado' })
    const { publicationId } = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const author = student(1)
    const result = (await loadPublishedResults(author.db, author, classId, cycleId, publicationId)).results[0]!
    expect(result.strengths).toHaveLength(23)
    const original = await getDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'evaluations', target))
    expect(original.data()!.feedback.strengths).toBe('Bom trabalho')
  })

  it('cada moderação fica no histórico; moderação sem auditoria ou com auditoria de outra avaliação é recusada', async () => {
    const { classId, cycleId } = await completeCycle()
    const target = assignmentIdFor('p1', studentEmail(7))
    const other = assignmentIdFor('p2', studentEmail(1))
    const moderationRef = (id: string) => doc(staff.db, 'classes', classId, 'cycles', cycleId, 'moderation', id)
    // Gravação direta, como antes: sem registro no histórico.
    await assertFails(setDoc(moderationRef(target), { hideStrengths: true, hideImprovements: false, reason: 'Ofensivo', moderatedBy: staff.uid, updatedAt: serverTimestamp() }))
    // Auditoria de uma avaliação usada para moderar outra.
    const audit = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
    const forged = writeBatch(staff.db)
    forged.set(audit, { action: 'evaluation.moderate', cycleId, target: other, reason: 'Ofensivo', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
    forged.set(moderationRef(target), { hideStrengths: true, hideImprovements: false, reason: 'Ofensivo', moderatedBy: staff.uid, auditId: audit.id, updatedAt: serverTimestamp() })
    await assertFails(forged.commit())

    await moderateEvaluation(staff.db, staff, classId, cycleId, target, { hideStrengths: true, hideImprovements: false, reason: 'Ofensivo' })
    await moderateEvaluation(staff.db, staff, classId, cycleId, target, { hideStrengths: false, hideImprovements: false, reason: 'Revisto com a turma' })
    const history = (await listAuditLogs(staff.db, classId, cycleId)).filter((item) => item.action === 'evaluation.moderate')
    expect(history).toHaveLength(2)
    expect(history.every((item) => item.target === target)).toBe(true)
    expect(history.map((item) => item.reason).sort()).toEqual([
      'Comentários visíveis. Motivo: Revisto com a turma',
      'Pontos positivos ocultos. Motivo: Ofensivo',
    ])
    expect((await getDoc(moderationRef(target))).data()).toMatchObject({ hideStrengths: false, reason: 'Revisto com a turma', auditId: expect.any(String) })
    // Aluno e servidor de outra turma não moderam.
    await assertFails(moderateEvaluation(student(1).db, student(1), classId, cycleId, target, { hideStrengths: true, hideImprovements: true, reason: '' }))
    await assertFails(moderateEvaluation(otherStaff.db, otherStaff, classId, cycleId, target, { hideStrengths: true, hideImprovements: true, reason: '' }))
  })

  it('revogação e republicação preservam versões e trocam a visível de uma vez', async () => {
    const { classId, cycleId } = await completeCycle()
    const first = await publishResults(staff.db, staff, classId, cycleId, { reason: '' })
    const s = student(1)
    await assertSucceeds(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'publications', first.publicationId)))
    // Reabrir após publicar exige revogar antes.
    await expect(reopenCycle(staff.db, staff, classId, cycleId, new Date(Date.now() + hour), 'Reabrir')).rejects.toThrow()

    const second = await publishResults(staff.db, staff, classId, cycleId, { reason: 'Correção da moderação' })
    expect(second.version).toBe(2)
    await assertFails(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'publications', first.publicationId)))
    await assertSucceeds(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'publications', second.publicationId)))

    await expect(revokePublication(staff.db, staff, classId, cycleId, '')).rejects.toThrow()
    await revokePublication(staff.db, staff, classId, cycleId, 'Erro identificado na rubrica')
    await assertFails(getDoc(doc(s.db, 'classes', classId, 'cycles', cycleId, 'publications', second.publicationId)))
    const pubs = await getDocs(collection(staff.db, 'classes', classId, 'cycles', cycleId, 'publications'))
    expect(pubs.docs.map((item) => item.data().status).sort()).toEqual(['revoked', 'superseded'])
    const audit = await getDocs(collection(staff.db, 'classes', classId, 'auditLogs'))
    expect(audit.docs.map((item) => item.data().action)).toEqual(expect.arrayContaining(['cycle.publish', 'cycle.republish', 'cycle.revoke', 'cycle.close', 'cycle.open']))
    await assertFails(updateDoc(doc(staff.db, 'classes', classId, 'auditLogs', audit.docs[0]!.id), { reason: 'apagado' }))
    // Após revogar, a reabertura auditada é permitida.
    await assertSucceeds(reopenCycle(staff.db, staff, classId, cycleId, new Date(Date.now() + hour), 'Nova rodada de avaliações'))
  })

  it('publicação é recusada quando a apuração tem inconsistência', async () => {
    const { classId, cycleId } = await completeCycle()
    await env.withSecurityRulesDisabled(async (admin) => {
      await updateDoc(doc(admin.firestore() as never, 'classes', classId, 'cycles', cycleId), { 'counters.expected': 121 })
    })
    await expect(publishResults(staff.db, staff, classId, cycleId, { reason: '' })).rejects.toThrow('inconsistências')
    expect((await getCycle(staff.db, classId, cycleId)).activePublicationId).toBeNull()
  })
})

describe('custos de leitura', () => {
  it('mede documentos lidos nas telas principais da turma de 30 alunos', async () => {
    const { classId, cycleId } = await seedClass(staff)
    const s = student(7)
    const classes = await listMyClasses(s.db, s)
    const cycles = await getDocs(query(collection(s.db, 'classes', classId, 'cycles'), where('status', 'in', ['open', 'closed', 'published', 'archived'])))
    const assignments = await listMyAssignments(s.db, s, classId, cycleId)
    const evaluations = await listMyEvaluations(s.db, s, classId, cycleId)
    const { projects } = await listStudentProjects(s.db, s, classId, cycleId)
    // Consultas vazias são cobradas como 1 leitura; o retrato do próprio aluno, mais uma.
    const studentReads = 1 + classes.length + cycles.size + assignments.length + Math.max(1, evaluations.length) + projects.length + 1
    const staffMatrixReads = 1 + (await listParticipants(staff.db, classId, cycleId)).length
      + (await listAssignments(staff.db, classId, cycleId)).length + Math.max(1, (await listEvaluations(staff.db, classId, cycleId)).length) + 5
    console.info(`Leituras: painel do aluno ≈ ${studentReads}; matriz de participação ≈ ${staffMatrixReads}`)
    expect(studentReads).toBeLessThan(20)
    expect(staffMatrixReads).toBeLessThan(200)
  })
})

describe('importação de projetos', () => {
  it('importa em lote no rascunho, reimporta sem duplicar e é recusada após a abertura', async () => {
    const { classId, cycleId } = await seedClass(staff, { open: false })
    const item = (title: string, n: number) => ({
      id: title.toLowerCase().replace(/ /g, '-'), title, teamName: 'Grupo X', order: 9, description: '',
      repositoryUrl: '', applicationUrl: '', videoUrl: '',
      members: [{ email: studentEmail(n), name: `Aluno ${n}` }],
    })
    await importProjects(staff.db, classId, cycleId, [item('Projeto 1', 1), item('Novo projeto', 2)])
    const after = await listProjects(staff.db, classId, cycleId)
    expect(after).toHaveLength(6)
    expect(after.find((p) => p.id === 'p1')!.memberEmails).toEqual([studentEmail(1)])
    await importProjects(staff.db, classId, cycleId, [item('Novo projeto', 3)])
    expect(await listProjects(staff.db, classId, cycleId)).toHaveLength(6)
    await assertFails(importProjects(student(1).db, classId, cycleId, [item('Intruso', 1)]))
    await assertFails(importProjects(otherStaff.db, classId, cycleId, [item('Intruso', 1)]))
  })

  it('reimportar a lista corrigida deixa projetos e turma iguais a ela', async () => {
    const { classId, cycleId } = await seedClass(staff, { open: false })
    const item = (id: string, title: string, teamName: string, emails: string[]) => ({
      id, title, teamName, order: 1, description: '', repositoryUrl: '', applicationUrl: '', videoUrl: '',
      members: emails.map((email) => ({ email, name: email })),
    })
    // Projeto 1 renomeado (casa pela equipe), Projeto 2 mantido, os demais saem.
    const summary = await importProjects(staff.db, classId, cycleId, [
      item('renomeado', 'Renomeado', 'Equipe 01', teams[0]!),
      item('projeto-2', 'Projeto 2', 'Equipe 02', teams[1]!),
    ], { removeMissing: true })
    expect(summary).toEqual({ created: 0, updated: 2, removed: 3 })
    const after = await listProjects(staff.db, classId, cycleId)
    expect(after.map((p) => [p.id, p.title]).sort()).toEqual([['p1', 'Renomeado'], ['p2', 'Projeto 2']])

    const roster = teams.flat().slice(0, 28).map((email) => ({ email, name: '', studentNumber: '' }))
    const result = await importMembers(staff.db, classId, roster, { removeMissing: true })
    expect(result.removed).toEqual([studentEmail(29), studentEmail(30)])
    const members = await getDocs(collection(staff.db, 'classes', classId, 'members'))
    expect(members.size).toBe(30)
    expect(members.docs.filter((d) => d.data().status === 'active')).toHaveLength(28)
    // Nomes preservados quando a lista vem sem eles.
    expect(members.docs.find((d) => d.id === studentEmail(1))!.data().name).toBe('Aluno 1')
    await assertFails(importMembers(otherStaff.db, classId, roster, { removeMissing: true }))
  })

  it('não altera projetos depois de aberto o ciclo', async () => {
    const { classId, cycleId } = await seedClass(staff)
    await assertFails(importProjects(staff.db, classId, cycleId, [{
      id: 'extra', title: 'Extra', teamName: '', order: 1, description: '', repositoryUrl: '', applicationUrl: '', videoUrl: '', members: [],
    }]))
  })
})
