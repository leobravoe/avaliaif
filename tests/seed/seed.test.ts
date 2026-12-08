/**
 * Popula os emuladores com a turma fictícia da seção 10 da proposta, usando as mesmas operações
 * e regras da aplicação. Execute com os emuladores ligados: `npm run seed`.
 * Contas: prof@ifsc.edu.br (servidor) e aluno01..aluno30@aluno.ifsc.edu.br. O aluno 30 fica
 * ausente, para demonstrar pendências e dispensa justificada. O ciclo aceita o público geral:
 * fora01..fora04@aluno.ifsc.edu.br votam de fora da turma. O projeto p1 recebe um único voto de
 * fora, para mostrar os recortes por público retidos juntos (SEG-07); o p2 recebe três.
 * A turma fica visível em "Encontrar turmas", com pedidos de inclusão pendentes de fora02 e
 * fora03 (fora01 ainda pode pedir). Um segundo ciclo libera as avaliações por projeto: p1 e p2
 * liberados, os demais aguardando a apresentação. O terceiro ciclo tem certificados emitidos por
 * prof, com coprof@ifsc.edu.br (co-servidor) escolhido como assinante e ainda pendente.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import type { Firestore } from 'firebase/firestore'
import { it } from 'vitest'
import { DEFAULT_CRITERIA, DEFAULT_RUBRIC, DEFAULT_SETTINGS } from '@avaliaif/shared'
import {
  calculateReview,
  closeCycle,
  createClass,
  createCycle,
  issueCertificates,
  importMembers,
  listMyAssignments,
  openCycle,
  publishResults,
  requestToJoin,
  saveEvaluation,
  setClassEditors,
  setClassListed,
  setProjectRelease,
  savePublicEvaluation,
  saveProject,
} from '../../frontend/src/services/operations.ts'

const PROJECT = 'demo-avaliaif'
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'

/** Cria (ou recupera) a conta Google fictícia no emulador e devolve o uid. */
const googleAccount = async (email: string): Promise<string> => {
  const response = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestUri: 'http://localhost',
      returnSecureToken: true,
      postBody: `id_token=${encodeURIComponent(JSON.stringify({ sub: `emu-${email}`, email, email_verified: true, name: email.split('@')[0] }))}&providerId=google.com`,
    }),
  })
  const body = (await response.json()) as { localId?: string }
  if (!body.localId) throw new Error(`Falha ao criar ${email}: ${JSON.stringify(body)}`)
  return body.localId
}

const titles = ['Sistema de gerenciamento de tarefas', 'Aplicativo educacional', 'Sistema de controle financeiro', 'Portal de notícias', 'Sistema de controle de estoque']
const strengths = ['Interface clara e organizada.', 'Boa organização do código.', 'Proposta relevante para a comunidade.', 'Apresentação segura e objetiva.']
const improvements = ['Melhorar a responsividade em celulares.', 'Incluir mensagens de erro mais claras.', 'Ampliar os testes automatizados.', '']

it('popula os emuladores', async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':')
  const env = await initializeTestEnvironment({
    projectId: PROJECT,
    firestore: { host: host!, port: Number(port), rules: readFileSync(resolve(import.meta.dirname, '../../firestore.rules'), 'utf8') },
  })
  // `name` acompanha o nome da conta criada em googleAccount, como no token real.
  const context = (uid: string, email: string) => env.authenticatedContext(uid, {
    email, email_verified: true, name: email.split('@')[0], firebase: { sign_in_provider: 'google.com', identities: {} },
  } as never).firestore() as unknown as Firestore

  const staffEmail = 'prof@ifsc.edu.br'
  const staff = { uid: await googleAccount(staffEmail), email: staffEmail }
  const staffDb = context(staff.uid, staffEmail)
  const students = await Promise.all(Array.from({ length: 30 }, async (_, i) => {
    const email = `aluno${String(i + 1).padStart(2, '0')}@aluno.ifsc.edu.br`
    return { uid: await googleAccount(email), email, name: `Aluno ${String(i + 1).padStart(2, '0')}` }
  }))

  const classId = await createClass(staffDb, staff, { name: 'Programação II', campus: 'Campus Exemplo', course: 'Técnico em Informática', subject: 'Programação II', year: 2026, semester: '2', description: 'Turma fictícia para demonstração.' })
  await importMembers(staffDb, classId, students.map((s, i) => ({ email: s.email, name: s.name, studentNumber: String(2026000 + i + 1) })))
  const cycleId = await createCycle(staffDb, classId, {
    title: 'Apresentação dos projetos finais',
    description: 'Avalie cada projeto pelos critérios abaixo. Seja específico nos comentários.',
    settings: { ...DEFAULT_SETTINGS, publicVoting: true },
    criteria: DEFAULT_CRITERIA,
    rubric: DEFAULT_RUBRIC,
    startAt: new Date(Date.now() - 3600_000),
    endAt: new Date(Date.now() + 7 * 86_400_000),
  })
  for (const [index, title] of titles.entries()) {
    const members = students.slice(index * 6, index * 6 + 6)
    await saveProject(staffDb, classId, cycleId, `p${index + 1}`, {
      title, description: `Projeto fictício: ${title.toLowerCase()}.`, teamName: `Equipe 0${index + 1}`, category: index % 2 ? 'Jogos' : 'Sistemas',
      memberEmails: members.map((s) => s.email), memberNames: members.map((s) => s.name),
      imageUrl: '', repositoryUrl: 'https://github.com/', applicationUrl: '', videoUrl: '', instructions: '', order: index + 1,
    })
  }
  await openCycle(staffDb, staff, classId, cycleId)

  for (const [i, student] of students.slice(0, 29).entries()) {
    const db = context(student.uid, student.email)
    for (const [j, assignment] of (await listMyAssignments(db, student, classId, cycleId)).entries()) {
      const base = 6 + Number(assignment.projectId.slice(1)) * 0.6
      const scores = Object.fromEntries(DEFAULT_CRITERIA.map((criterion, k) => [criterion.id, Math.min(10, Math.round((base + ((i + j + k) % 4) * 0.5) * 2) / 2)]))
      // O aluno 29 deixa a última avaliação como rascunho.
      const submit = !(i === 28 && j === 3)
      await saveEvaluation(db, student, classId, cycleId, assignment.id, {
        scores, feedback: { strengths: strengths[(i + j) % 4]!, improvements: improvements[(i * 3 + j) % 4]! }, submit,
      })
    }
  }
  // Público geral: alunos de fora da turma, com voto opcional.
  const outsiders = await Promise.all(['fora01', 'fora02', 'fora03', 'fora04'].map(async (name) => {
    const email = `${name}@aluno.ifsc.edu.br`
    return { uid: await googleAccount(email), email }
  }))
  const publicVotes: Array<[number, string]> = [[0, 'p1'], [1, 'p2'], [2, 'p2'], [3, 'p2']]
  for (const [index, projectId] of publicVotes) {
    const voter = outsiders[index]!
    const scores = Object.fromEntries(DEFAULT_CRITERIA.map((criterion) => [criterion.id, 7 + index * 0.5]))
    await savePublicEvaluation(context(voter.uid, voter.email), voter, classId, cycleId, projectId, {
      scores, feedback: { strengths: `Voto de fora ${index + 1}: boa apresentação.`, improvements: 'Detalhar melhor o público-alvo.' },
    })
  }
  // Liberação por projeto: segundo ciclo, com os mesmos projetos, aberto e com p1 e p2 liberados.
  const feiraId = await createCycle(staffDb, classId, {
    title: 'Feira de projetos (liberação por apresentação)',
    description: 'Cada projeto é liberado para avaliação logo depois da apresentação da equipe.',
    settings: { ...DEFAULT_SETTINGS, projectRelease: 'manual' },
    criteria: DEFAULT_CRITERIA,
    rubric: DEFAULT_RUBRIC,
    startAt: new Date(Date.now() - 3600_000),
    endAt: new Date(Date.now() + 7 * 86_400_000),
  })
  for (const [index, title] of titles.entries()) {
    const members = students.slice(index * 6, index * 6 + 6)
    await saveProject(staffDb, classId, feiraId, `p${index + 1}`, {
      title, description: `Projeto fictício: ${title.toLowerCase()}.`, teamName: `Equipe 0${index + 1}`, category: index % 2 ? 'Jogos' : 'Sistemas',
      memberEmails: members.map((s) => s.email), memberNames: members.map((s) => s.name),
      imageUrl: '', repositoryUrl: '', applicationUrl: '', videoUrl: '', instructions: '', order: index + 1,
    })
  }
  await openCycle(staffDb, staff, classId, feiraId)
  for (const projectId of ['p1', 'p2']) await setProjectRelease(staffDb, staff, classId, feiraId, projectId, true)

  // Certificados de colocação: terceiro ciclo, publicado, com os certificados assinados e emitidos.
  // As notas favorecem a equipe 1, para o aluno01 ter certificado de 1º lugar.
  const mostraId = await createCycle(staffDb, classId, {
    title: 'Mostra de protótipos (certificados)',
    description: 'Ciclo publicado com certificados de colocação até o 3º lugar.',
    settings: { ...DEFAULT_SETTINGS, showRanking: true, certificates: { enabled: true, scope: 'overall', topN: 3 } },
    criteria: DEFAULT_CRITERIA,
    rubric: DEFAULT_RUBRIC,
    startAt: new Date(Date.now() - 7200_000),
    endAt: new Date(Date.now() + 86_400_000),
  })
  for (const [index, title] of titles.entries()) {
    const members = students.slice(index * 6, index * 6 + 6)
    await saveProject(staffDb, classId, mostraId, `p${index + 1}`, {
      title, description: `Projeto fictício: ${title.toLowerCase()}.`, teamName: `Equipe 0${index + 1}`, category: index % 2 ? 'Jogos' : 'Sistemas',
      memberEmails: members.map((s) => s.email), memberNames: members.map((s) => s.name),
      imageUrl: '', repositoryUrl: '', applicationUrl: '', videoUrl: '', instructions: '', order: index + 1,
    })
  }
  await openCycle(staffDb, staff, classId, mostraId)
  for (const student of students) {
    const db = context(student.uid, student.email)
    for (const assignment of await listMyAssignments(db, student, classId, mostraId)) {
      const value = 10 - Number(assignment.projectId.slice(1))
      await saveEvaluation(db, student, classId, mostraId, assignment.id, {
        scores: Object.fromEntries(DEFAULT_CRITERIA.map((criterion) => [criterion.id, value])), feedback: { strengths: strengths[0]!, improvements: improvements[0]! }, submit: true,
      })
    }
  }
  await closeCycle(staffDb, staff, classId, mostraId)
  await calculateReview(staffDb, staff, classId, mostraId)
  await publishResults(staffDb, staff, classId, mostraId, { reason: '' })
  // Co-servidor escolhido para assinar junto: a assinatura dele fica pendente.
  const coStaffEmail = 'coprof@ifsc.edu.br'
  await googleAccount(coStaffEmail)
  await setClassEditors(staffDb, staff, classId, [coStaffEmail])
  await issueCertificates(staffDb, staff, classId, mostraId, { name: 'prof', role: 'Professor da unidade curricular' }, [staffEmail, coStaffEmail])

  // Diretório de turmas e pedidos de inclusão pendentes.
  await setClassListed(staffDb, classId, true)
  for (const [index, voter] of outsiders.slice(1, 3).entries()) {
    await requestToJoin(context(voter.uid, voter.email), voter, classId, { name: voter.email.split('@')[0]!, message: index === 0 ? 'Sou da turma da tarde e apresento junto.' : '' })
  }

  console.info(`Turma ${classId}, ciclo ${cycleId}. Entre como ${staffEmail} ou aluno01@aluno.ifsc.edu.br no modo emulador.`)
  await env.cleanup()
}, 300_000)
