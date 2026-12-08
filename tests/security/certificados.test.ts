import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { type Firestore, collection, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_CRITERIA, DEFAULT_RUBRIC, DEFAULT_SETTINGS, type CertificateSettings, generateCertificateCode } from '@avaliaif/shared'
import {
  OperationError,
  closeCycle,
  coSignCertificates,
  getCertificateForValidation,
  getCycle,
  issueCertificates,
  listCycleCertificates,
  listMyAssignments,
  listMyCertificates,
  publishResults,
  revokeCertificate,
  revokeCertificateIssue,
  revokePublication,
  saveEvaluation,
  setClassEditors,
  updateCertificateSigners,
  updateCycleConfig,
} from '../../frontend/src/services/operations.ts'
import { type Person, fullScores, person, seedClass, setupEnvironment, studentEmail, teams } from './helpers.ts'

let env: RulesTestEnvironment
let staff: Person
let coStaff: Person

const student = (n: number) => person(env, `s${n}`, studentEmail(n))
const anonymous = () => env.unauthenticatedContext().firestore() as unknown as Firestore
const signer = { name: 'Professora Fictícia', role: 'Professora da unidade curricular' }
const feedback = { strengths: 'Bom trabalho', improvements: 'Melhorar testes' }
const certificates = (overrides: Partial<CertificateSettings> = {}): CertificateSettings => ({ enabled: true, scope: 'overall', topN: 2, ...overrides })

beforeAll(async () => {
  env = await setupEnvironment()
})

afterAll(async () => {
  await env.cleanup()
})

beforeEach(async () => {
  await env.clearFirestore()
  staff = person(env, 'staff1', 'prof@ifsc.edu.br', { name: signer.name })
  coStaff = person(env, 'staff3', 'coprof@ifsc.edu.br', { name: 'Coordenador Fictício' })
})

/**
 * Ciclo publicado com notas distintas por equipe: a equipe 1 recebe as maiores notas e a equipe 5
 * as menores, então a classificação geral é p1, p2, p3, p4, p5.
 */
const publishedCycle = async (settings: Partial<CertificateSettings> | null = {}) => {
  const ids = await seedClass(staff, { settings: settings === null ? {} : { certificates: certificates(settings) } })
  for (let n = 1; n <= 30; n += 1) {
    const s = student(n)
    for (const assignment of await listMyAssignments(s.db, s, ids.classId, ids.cycleId)) {
      const team = Number(assignment.projectId.slice(1))
      await saveEvaluation(s.db, s, ids.classId, ids.cycleId, assignment.id, { scores: fullScores(10 - team), feedback, submit: true })
    }
  }
  await closeCycle(staff.db, staff, ids.classId, ids.cycleId)
  const { publicationId } = await publishResults(staff.db, staff, ids.classId, ids.cycleId, { reason: '' })
  return { ...ids, publicationId }
}

/** Certificado montado à mão, sem as conferências da interface. */
const rawCertificate = (who: Person, classId: string, cycleId: string, issueId: string, input: { projectId: string; email: string; holderName: string; rank: number; projectTitle?: string; teamName?: string; category?: string }) => {
  const code = generateCertificateCode()
  const batch = writeBatch(who.db)
  batch.set(doc(who.db, 'certificates', code), {
    issueId,
    projectId: input.projectId,
    holderName: input.holderName,
    projectTitle: input.projectTitle ?? `Projeto ${input.projectId.slice(1)}`,
    teamName: input.teamName ?? `Equipe 0${input.projectId.slice(1)}`,
    category: input.category ?? (Number(input.projectId.slice(1)) <= 2 ? 'Jogos' : 'Sistemas'),
    rank: input.rank,
    status: 'valid',
    createdAt: serverTimestamp(),
    revokedAt: null,
    revokedReason: null,
  })
  batch.set(doc(who.db, 'classes', classId, 'cycles', cycleId, 'certificateHolders', code), {
    code,
    issueId,
    projectId: input.projectId,
    email: input.email,
    holderName: input.holderName,
    rank: input.rank,
    createdAt: serverTimestamp(),
  })
  return batch.commit()
}

describe('certificados de colocação', () => {
  it('a configuração aceita só escopos conhecidos e de 1 a 10 posições', async () => {
    const { classId, cycleId } = await seedClass(staff, { open: false })
    const base = {
      title: 'Projetos finais', description: '', criteria: DEFAULT_CRITERIA, rubric: DEFAULT_RUBRIC,
      startAt: new Date(Date.now() - 3600_000), endAt: new Date(Date.now() + 86_400_000),
    }
    const withCertificates = (value: unknown) => updateDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId), {
      settings: { ...DEFAULT_SETTINGS, certificates: value }, updatedAt: serverTimestamp(),
    })
    await assertFails(withCertificates({ enabled: true, scope: 'overall', topN: 11 }))
    await assertFails(withCertificates({ enabled: true, scope: 'turma', topN: 3 }))
    await assertFails(withCertificates({ enabled: true, scope: 'overall', topN: 3, extra: 1 }))
    await assertSucceeds(updateCycleConfig(staff.db, classId, cycleId, { ...base, settings: { ...DEFAULT_SETTINGS, certificates: certificates({ topN: 3 }) } }))
    await assertFails(updateCycleConfig(staff.db, classId, cycleId, { ...base, settings: { ...DEFAULT_SETTINGS, certificates: certificates({ topN: 0 }) } }))
  })

  it('emite para os autores dos projetos colocados, e a validação funciona sem login e sem e-mail de aluno', async () => {
    const { classId, cycleId } = await publishedCycle()
    const outcome = await issueCertificates(staff.db, staff, classId, cycleId, signer)
    expect(outcome.created).toBe(12)
    expect(outcome.missingNames).toEqual([])

    // Repetir não duplica.
    expect(await issueCertificates(staff.db, staff, classId, cycleId, signer)).toMatchObject({ created: 0, existing: 12 })

    const { issue, items } = await listCycleCertificates(staff.db, classId, cycleId, outcome.issueId)
    expect(issue!.status).toBe('valid')
    expect(Object.values(issue!.signatures).map((item) => item.name)).toEqual([signer.name])
    expect(new Set(items.map((item) => item.holder.projectId))).toEqual(new Set(['p1', 'p2']))
    expect(items.filter((item) => item.holder.rank === 1)).toHaveLength(6)

    // O aluno vê só os próprios certificados.
    const winner = student(1)
    const mine = await listMyCertificates(winner.db, winner, classId, cycleId)
    expect(mine).toHaveLength(1)
    expect(mine[0]!.certificate).toMatchObject({ holderName: 'Aluno 1', rank: 1, projectTitle: 'Projeto 1', status: 'valid' })
    expect(await listMyCertificates(student(30).db, student(30), classId, cycleId)).toEqual([])
    await assertFails(getDocs(collection(winner.db, 'classes', classId, 'cycles', cycleId, 'certificateHolders')))
    await assertFails(getDoc(doc(student(7).db, 'classes', classId, 'cycles', cycleId, 'certificateHolders', mine[0]!.code)))

    // Validação pública: lê pelo código, sem listar e sem e-mail de aluno.
    const validated = await getCertificateForValidation(anonymous(), mine[0]!.code)
    expect(validated!.certificate.holderName).toBe('Aluno 1')
    expect(validated!.issue.cycleTitle).toBe('Projetos finais')
    expect(JSON.stringify(validated)).not.toMatch(/@aluno/)
    expect(await getCertificateForValidation(anonymous(), generateCertificateCode())).toBeNull()
    await assertFails(getDocs(collection(anonymous(), 'certificates')))
    await assertFails(getDocs(collection(anonymous(), 'certificateIssues')))
    // Ninguém altera um certificado sem revogá-lo, e o público não revoga.
    await assertFails(updateDoc(doc(staff.db, 'certificates', mine[0]!.code), { rank: 2 }))
    await assertFails(updateDoc(doc(anonymous(), 'certificates', mine[0]!.code), { status: 'revoked', revokedAt: serverTimestamp(), revokedReason: 'Teste anônimo' }))
  })

  it('recusa certificado forjado: posição, nome, autoria, título, posição além do limite e sem ligação privada', async () => {
    const { classId, cycleId } = await publishedCycle()
    const { issueId } = await issueCertificates(staff.db, staff, classId, cycleId, signer)
    const author = teams[0]![0]!
    const other = teams[2]![0]!
    await assertFails(rawCertificate(staff, classId, cycleId, issueId, { projectId: 'p1', email: author, holderName: 'Aluno 1', rank: 2 }))
    await assertFails(rawCertificate(staff, classId, cycleId, issueId, { projectId: 'p1', email: author, holderName: 'Outro Nome', rank: 1 }))
    await assertFails(rawCertificate(staff, classId, cycleId, issueId, { projectId: 'p1', email: other, holderName: 'Aluno 13', rank: 1 }))
    await assertFails(rawCertificate(staff, classId, cycleId, issueId, { projectId: 'p1', email: author, holderName: 'Aluno 1', rank: 1, projectTitle: 'Título trocado' }))
    await assertFails(rawCertificate(staff, classId, cycleId, issueId, { projectId: 'p3', email: other, holderName: 'Aluno 13', rank: 3 }))
    // O mesmo certificado, montado corretamente, é aceito (o forjado não é recusado por outro motivo).
    await assertSucceeds(rawCertificate(staff, classId, cycleId, issueId, { projectId: 'p1', email: author, holderName: 'Aluno 1', rank: 1 }))
    // Sem a ligação privada, ou só a ligação, também não.
    const code = generateCertificateCode()
    await assertFails(setDoc(doc(staff.db, 'certificates', code), {
      issueId, projectId: 'p1', holderName: 'Aluno 1', projectTitle: 'Projeto 1', teamName: 'Equipe 01', category: 'Jogos', rank: 1,
      status: 'valid', createdAt: serverTimestamp(), revokedAt: null, revokedReason: null,
    }))
    await assertFails(setDoc(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'certificateHolders', code), {
      code, issueId, projectId: 'p1', email: author, holderName: 'Aluno 1', rank: 1, createdAt: serverTimestamp(),
    }))
    // Aluno e servidor de outra turma não emitem.
    await assertFails(rawCertificate(student(1), classId, cycleId, issueId, { projectId: 'p1', email: author, holderName: 'Aluno 1', rank: 1 }))
    const stranger = person(env, 'staff9', 'outra@ifsc.edu.br', { name: 'Outra Pessoa' })
    await assertFails(rawCertificate(stranger, classId, cycleId, issueId, { projectId: 'p1', email: author, holderName: 'Aluno 1', rank: 1 }))
    await expect(issueCertificates(stranger.db, stranger, classId, cycleId, signer)).rejects.toThrow()
  })

  it('a emissão exige a publicação com certificados, a assinatura do próprio token e o apontamento do ciclo', async () => {
    const plain = await publishedCycle(null)
    await expect(issueCertificates(staff.db, staff, plain.classId, plain.cycleId, signer)).rejects.toThrow(/não tem certificados/)

    const { classId, cycleId, publicationId } = await publishedCycle()
    const cycle = await getCycle(staff.db, classId, cycleId)
    const turma = (await getDoc(doc(staff.db, 'classes', classId))).data()!
    const issue = doc(collection(staff.db, 'certificateIssues'))
    const audit = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
    const forge = (changes: Record<string, unknown>, linkCycle = true) => {
      const batch = writeBatch(staff.db)
      batch.set(issue, {
        classId, cycleId, publicationId, version: 1, cycleTitle: cycle.title, className: turma.name, subject: turma.subject,
        course: turma.course, campus: turma.campus, year: turma.year, semester: turma.semester, startAt: cycle.startAt, endAt: cycle.endAt,
        scope: 'overall', topN: 2,
        signatures: { [staff.uid]: { email: staff.email, name: signer.name, role: signer.role, signedAt: serverTimestamp() } },
        status: 'valid', createdBy: staff.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), revokedAt: null, revokedReason: null,
        ...changes,
      })
      if (linkCycle) {
        batch.set(audit, { action: 'certificates.issue', cycleId, target: issue.id, reason: '', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
        batch.update(doc(staff.db, 'classes', classId, 'cycles', cycleId), { certificateIssueId: issue.id, lastAuditId: audit.id, updatedAt: serverTimestamp() })
      }
      return batch.commit()
    }
    await assertFails(forge({ topN: 5 }))
    await assertFails(forge({ scope: 'category' }))
    await assertFails(forge({ cycleTitle: 'Outro título' }))
    await assertFails(forge({ campus: 'Outro câmpus' }))
    await assertFails(forge({ signatures: { [staff.uid]: { email: staff.email, name: 'Nome inventado', role: signer.role, signedAt: serverTimestamp() } } }))
    await assertFails(forge({ signatures: { staff9: { email: staff.email, name: signer.name, role: signer.role, signedAt: serverTimestamp() } } }))
    await assertFails(forge({}, false))
    await assertSucceeds(forge({}))
    // Uma segunda emissão não substitui a válida sem revogá-la antes.
    await expect(revokeCertificateIssue(staff.db, staff, classId, cycleId, 'abc')).rejects.toBeInstanceOf(OperationError)
    const other = doc(collection(staff.db, 'certificateIssues'))
    await assertFails(setDoc(other, { classId, cycleId }))
  })

  it('coassinatura de co-servidor, uma vez por pessoa e com o nome do token', async () => {
    const { classId, cycleId } = await publishedCycle()
    await setClassEditors(staff.db, staff, classId, [coStaff.email])
    const { issueId } = await issueCertificates(staff.db, staff, classId, cycleId, signer, [staff.email, coStaff.email])
    await expect(coSignCertificates(staff.db, staff, issueId, signer)).rejects.toThrow(/já assinou/)
    await assertFails(updateDoc(doc(coStaff.db, 'certificateIssues', issueId), {
      [`signatures.${coStaff.uid}`]: { email: coStaff.email, name: 'Nome inventado', role: 'Coordenador', signedAt: serverTimestamp() }, updatedAt: serverTimestamp(),
    }))
    await coSignCertificates(coStaff.db, coStaff, issueId, { name: 'Coordenador Fictício', role: 'Coordenador do curso' })
    const issue = (await getCertificateForValidation(anonymous(), (await listCycleCertificates(staff.db, classId, cycleId, issueId)).items[0]!.holder.code))!.issue
    expect(Object.values(issue.signatures).map((item) => item.role).sort()).toEqual(['Coordenador do curso', signer.role].sort())
    // Quem não é da turma não assina.
    const stranger = person(env, 'staff9', 'outra@ifsc.edu.br', { name: 'Outra Pessoa' })
    await expect(coSignCertificates(stranger.db, stranger, issueId, { name: 'Outra Pessoa', role: 'Diretora' })).rejects.toThrow()
  })

  it('revogar ou substituir a publicação revoga os certificados; a revogação vale na validação pública', async () => {
    const { classId, cycleId } = await publishedCycle()
    const first = await issueCertificates(staff.db, staff, classId, cycleId, signer)
    const code = (await listMyCertificates(student(1).db, student(1), classId, cycleId))[0]!.code

    // O ciclo não larga a emissão sem revogá-la com auditoria.
    const cycleRef = doc(staff.db, 'classes', classId, 'cycles', cycleId)
    await assertFails(updateDoc(cycleRef, { certificateIssueId: null, updatedAt: serverTimestamp() }))
    // Revogar a publicação com a emissão ainda válida é recusado.
    const pubId = (await getCycle(staff.db, classId, cycleId)).activePublicationId!
    const audit = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
    const raw = writeBatch(staff.db)
    raw.set(audit, { action: 'cycle.revoke', cycleId, target: pubId, reason: 'Sem revogar certificados', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
    raw.update(doc(staff.db, 'classes', classId, 'cycles', cycleId, 'publications', pubId), { status: 'revoked', endedAt: serverTimestamp(), endReason: 'Sem revogar certificados' })
    raw.update(cycleRef, { status: 'closed', activePublicationId: null, publishedAt: null, lastAuditId: audit.id, updatedAt: serverTimestamp() })
    await assertFails(raw.commit())
    await publishResults(staff.db, staff, classId, cycleId, { reason: 'Correção de nome do projeto' })
    expect((await getCertificateForValidation(anonymous(), code))!.issue.status).toBe('revoked')
    expect((await getCycle(staff.db, classId, cycleId)).certificateIssueId ?? null).toBeNull()

    // Nova emissão para a nova versão; a antiga continua revogada.
    const second = await issueCertificates(staff.db, staff, classId, cycleId, signer)
    expect(second.issueId).not.toBe(first.issueId)
    const mine = await listMyCertificates(student(1).db, student(1), classId, cycleId)
    expect(mine.map((entry) => entry.issue.status)).toEqual(['valid', 'revoked'])

    // Revogação individual e revogação da publicação.
    await revokeCertificate(staff.db, mine[0]!.code, 'Nome corrigido no cadastro')
    expect((await getCertificateForValidation(anonymous(), mine[0]!.code))!.certificate.status).toBe('revoked')
    await revokePublication(staff.db, staff, classId, cycleId, 'Erro na apuração')
    expect((await getCertificateForValidation(anonymous(), mine[0]!.code))!.issue.status).toBe('revoked')
    // Sem publicação ativa, não há emissão.
    await expect(issueCertificates(staff.db, staff, classId, cycleId, signer)).rejects.toThrow(/Publique/)
  })

  it('revogação da emissão pelo servidor, com justificativa e auditoria, e nova emissão depois', async () => {
    const { classId, cycleId } = await publishedCycle({ scope: 'category', topN: 1 })
    const first = await issueCertificates(staff.db, staff, classId, cycleId, signer)
    // Primeiro de cada categoria: p1 (Jogos) e p3 (Sistemas).
    const { items } = await listCycleCertificates(staff.db, classId, cycleId, first.issueId)
    expect(new Set(items.map((item) => item.holder.projectId))).toEqual(new Set(['p1', 'p3']))
    // Revogar a emissão sem tirar o apontamento do ciclo é recusado.
    await assertFails(updateDoc(doc(staff.db, 'certificateIssues', first.issueId), {
      status: 'revoked', revokedAt: serverTimestamp(), revokedReason: 'Teste sem ciclo', updatedAt: serverTimestamp(),
    }))
    await revokeCertificateIssue(staff.db, staff, classId, cycleId, 'Certificados emitidos antes da correção')
    const again = await issueCertificates(staff.db, staff, classId, cycleId, signer)
    expect(again.created).toBe(12)
    // O aluno não revoga.
    await assertFails(updateDoc(doc(student(1).db, 'certificateIssues', again.issueId), {
      status: 'revoked', revokedAt: serverTimestamp(), revokedReason: 'Tentativa do aluno', updatedAt: serverTimestamp(),
    }))
  })

  describe('assinantes escolhidos', () => {
    const third = () => person(env, 'staff4', 'coprof2@ifsc.edu.br', { name: 'Co-servidora Fictícia' })
    const names: Record<string, string> = { staff3: 'Coordenador Fictício', staff4: 'Co-servidora Fictícia', staff5: 'Quarta Pessoa' }
    const signAs = (who: Person, issueId: string, name = names[who.uid] ?? '') => updateDoc(doc(who.db, 'certificateIssues', issueId), {
      [`signatures.${who.uid}`]: { email: who.email, name, role: 'Coordenação do curso', signedAt: serverTimestamp() }, updatedAt: serverTimestamp(),
    })

    it('só os servidores escolhidos assinam; a lista tem de 1 a 3 servidores da turma e inclui quem emite', async () => {
      const { classId, cycleId } = await publishedCycle()
      const other = third()
      await setClassEditors(staff.db, staff, classId, [coStaff.email, other.email])
      await expect(issueCertificates(staff.db, staff, classId, cycleId, signer, [coStaff.email])).rejects.toThrow(/Quem emite/)
      await expect(issueCertificates(staff.db, staff, classId, cycleId, signer, [staff.email, 'fora@ifsc.edu.br'])).rejects.toThrow(/co-servidores/)
      await expect(issueCertificates(staff.db, staff, classId, cycleId, signer, [staff.email, coStaff.email, other.email, 'x@ifsc.edu.br'])).rejects.toThrow(/no máximo 3/)
      const { issueId } = await issueCertificates(staff.db, staff, classId, cycleId, signer, [staff.email, coStaff.email])
      // Co-servidora fora da lista: recusada na operação e nas regras.
      await expect(coSignCertificates(other.db, other, issueId, { name: 'Co-servidora Fictícia', role: 'Coordenação' })).rejects.toThrow(/escolhidos/)
      await assertFails(signAs(other, issueId))
      // Escolhido assina; ninguém assina pelo uid de outro.
      await assertFails(updateDoc(doc(other.db, 'certificateIssues', issueId), {
        [`signatures.${coStaff.uid}`]: { email: coStaff.email, name: 'Coordenador Fictício', role: 'Coordenação', signedAt: serverTimestamp() }, updatedAt: serverTimestamp(),
      }))
      await assertSucceeds(signAs(coStaff, issueId))
      const issue = (await getDoc(doc(staff.db, 'certificateIssues', issueId))).data()!
      expect(issue.signers).toEqual([staff.email, coStaff.email])
      expect(Object.keys(issue.signatures).sort()).toEqual([coStaff.uid, staff.uid].sort())
    })

    it('a emissão gravada direto recusa lista inválida', async () => {
      const { classId, cycleId } = await publishedCycle()
      await setClassEditors(staff.db, staff, classId, [coStaff.email])
      const { issueId } = await issueCertificates(staff.db, staff, classId, cycleId, signer, [staff.email])
      const issue = (await getDoc(doc(staff.db, 'certificateIssues', issueId))).data()!
      // Revoga e tenta emitir de novo, gravando a lista sem passar pela operação.
      await revokeCertificateIssue(staff.db, staff, classId, cycleId, 'Teste de lista inválida')
      const forge = (signers: unknown) => {
        const batch = writeBatch(staff.db)
        const ref = doc(collection(staff.db, 'certificateIssues'))
        const audit = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
        batch.set(ref, { ...issue, signers, status: 'valid', revokedAt: null, revokedReason: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
          signatures: { [staff.uid]: { email: staff.email, name: signer.name, role: signer.role, signedAt: serverTimestamp() } } })
        batch.set(audit, { action: 'certificates.issue', cycleId, target: ref.id, reason: '', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
        batch.update(doc(staff.db, 'classes', classId, 'cycles', cycleId), { certificateIssueId: ref.id, lastAuditId: audit.id, updatedAt: serverTimestamp() })
        return batch.commit()
      }
      await assertFails(forge([coStaff.email]))
      await assertFails(forge([staff.email, 'fora@ifsc.edu.br']))
      await assertFails(forge([staff.email, staff.email]))
      await assertFails(forge([staff.email, coStaff.email, 'a@ifsc.edu.br', 'b@ifsc.edu.br']))
      await assertFails(forge([]))
      await assertSucceeds(forge([staff.email, coStaff.email]))
    })

    it('o responsável troca os assinantes com auditoria; retirar quem assinou remove a assinatura', async () => {
      const { classId, cycleId } = await publishedCycle()
      const other = third()
      await setClassEditors(staff.db, staff, classId, [coStaff.email, other.email])
      const { issueId } = await issueCertificates(staff.db, staff, classId, cycleId, signer, [staff.email, coStaff.email])
      await coSignCertificates(coStaff.db, coStaff, issueId, { name: 'Coordenador Fictício', role: 'Coordenação do curso' })
      // Co-servidor que não emitiu e não é o responsável não troca a lista.
      await expect(updateCertificateSigners(coStaff.db, coStaff, classId, cycleId, issueId, [coStaff.email], '')).rejects.toThrow(/responsável/)
      // Troca direta sem auditoria é recusada.
      await assertFails(updateDoc(doc(staff.db, 'certificateIssues', issueId), { signers: [staff.email, other.email], updatedAt: serverTimestamp() }))
      await updateCertificateSigners(staff.db, staff, classId, cycleId, issueId, [staff.email, other.email], 'Troca de coordenação')
      const issue = (await getDoc(doc(staff.db, 'certificateIssues', issueId))).data()!
      expect(issue.signers).toEqual([staff.email, other.email])
      expect(Object.keys(issue.signatures)).toEqual([staff.uid])
      const logs = await getDocs(collection(staff.db, 'classes', classId, 'auditLogs'))
      const log = logs.docs.map((item) => item.data()).find((item) => item.action === 'certificates.signers')!
      expect(log.target).toBe(issueId)
      expect(log.reason).toMatch(/Troca de coordenação.*coprof@ifsc.edu.br/)
      // Quem saiu não assina de novo; quem entrou assina.
      await expect(coSignCertificates(coStaff.db, coStaff, issueId, { name: 'Coordenador Fictício', role: 'Coordenação' })).rejects.toThrow(/escolhidos/)
      await assertSucceeds(signAs(other, issueId))
      // A troca não acrescenta assinatura de ninguém.
      const audit = doc(collection(staff.db, 'classes', classId, 'auditLogs'))
      const batch = writeBatch(staff.db)
      batch.set(audit, { action: 'certificates.signers', cycleId, target: issueId, reason: '', actorUid: staff.uid, actorEmail: staff.email, at: serverTimestamp() })
      batch.update(doc(staff.db, 'certificateIssues', issueId), {
        signers: [staff.email, other.email, coStaff.email], signersAuditId: audit.id, updatedAt: serverTimestamp(),
        [`signatures.${coStaff.uid}`]: { email: coStaff.email, name: 'Coordenador Fictício', role: 'Coordenação', signedAt: serverTimestamp() },
      })
      await assertFails(batch.commit())
      // Nem lista com quatro nomes.
      await expect(updateCertificateSigners(staff.db, staff, classId, cycleId, issueId, [staff.email, other.email, coStaff.email, 'x@ifsc.edu.br'], '')).rejects.toThrow(/no máximo 3/)
    })

    it('emissões antigas, sem lista, continuam aceitando qualquer servidor da turma, até 3', async () => {
      const { classId, cycleId } = await publishedCycle()
      const other = third()
      await setClassEditors(staff.db, staff, classId, [coStaff.email, other.email])
      const { issueId } = await issueCertificates(staff.db, staff, classId, cycleId, signer, [staff.email])
      await env.withSecurityRulesDisabled(async (context) => {
        await updateDoc(doc(context.firestore() as unknown as Firestore, 'certificateIssues', issueId), { signers: deleteField() })
      })
      await assertSucceeds(signAs(coStaff, issueId))
      await assertSucceeds(signAs(other, issueId))
      const fourth = person(env, 'staff5', 'coprof3@ifsc.edu.br', { name: 'Quarta Pessoa' })
      await setClassEditors(staff.db, staff, classId, [coStaff.email, other.email, fourth.email])
      await assertFails(signAs(fourth, issueId))
    })
  })
})
