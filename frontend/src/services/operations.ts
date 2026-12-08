/**
 * Operações de domínio sobre o Firestore. Recebem a instância do banco e o ator, para serem
 * usadas tanto pela interface quanto pelos testes de regras nos emuladores. As regras em
 * firestore.rules são a garantia; estas funções montam requisições que elas aceitam.
 */
import {
  type DocumentData,
  type Firestore,
  type QueryDocumentSnapshot,
  type Timestamp,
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
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import {
  type AssignmentDoc,
  type CertificateDoc,
  type CertificateHolderDoc,
  type CertificateIssueDoc,
  type CertificateSettings,
  type ClassDirectoryDoc,
  type ClassDoc,
  type Criterion,
  type CycleDoc,
  type CycleSettings,
  type EvaluationDoc,
  type Feedback,
  type JoinRequestDoc,
  type MemberDoc,
  type ModerationDoc,
  type ParticipantDoc,
  type ProjectDoc,
  type PublicEvaluationDoc,
  type PublishedBoardEntry,
  type PublicProjectDoc,
  type PublicationDoc,
  type PublishedOverview,
  type PublishedProjectResult,
  type ReviewSummary,
  type RosterEntry,
  type RubricBand,
  type Scores,
  type StaffGradeDoc,
  type TemplateDoc,
  MAX_CLASS_EDITORS,
  MAX_DIRECTORY_RESULTS,
  MAX_JOIN_MESSAGE_LENGTH,
  MAX_EVALUATION_WRITES,
  MAX_EVALUATION_DRAFT_WRITES,
  MAX_PUBLIC_VOTE_WRITES,
  MAX_JOIN_REQUESTS,
  PROFILE_REFRESH_MINUTES,
  DEFAULT_CLASS_COLOR,
  classColor,
  isClassColorId,
  STUDENT_VISIBLE_CYCLE_STATUSES,
  DEFAULT_PROJECT_CATEGORY,
  projectCategory,
  PROJECTS_PER_RULES_BATCH,
  WRITE_BATCH_LIMIT,
  buildPublication,
  CERTIFICATES_PER_RULES_BATCH,
  MAX_CERTIFICATE_SIGNATURES,
  MIN_CERTIFICATE_REASON,
  classServers,
  generateCertificateCode,
  isCertificateCode,
  validateCertificateSigners,
  planCertificates,
  publishedCertificates,
  chunk,
  chunkByKey,
  computeReviewByAudience,
  criteriaIndex,
  isProjectId,
  isProjectReleased,
  isStaffEmail,
  isStudentEmail,
  normalizeEmail,
  projectReleaseMode,
  planOpening,
  planProjectSync,
  planReopen,
  planRosterSync,
  roleForEmail,
  validateCycleConfig,
} from '@avaliaif/shared'

interface Actor {
  uid: string
  email: string
}

type WithId<T> = T & { id: string }
type BatchOperation = (batch: ReturnType<typeof writeBatch>) => void
/** Operação de lote com a chave (projeto) que a regra do documento lê; `null` quando não lê nenhum. */
interface KeyedOperation {
  key: string | null
  apply: BatchOperation
}

class OperationError extends Error {
  readonly details: string[]
  constructor(message: string, details: string[] = []) {
    super(message)
    this.name = 'OperationError'
    this.details = details
  }
}

/** Projeto ainda não liberado no modo "por projeto": a mesma recusa das regras, com explicação. */
const NOT_RELEASED = 'Este projeto ainda não foi liberado para avaliação. Aguarde a apresentação da equipe e a liberação pelo servidor.'
const WRITES_EXHAUSTED = 'Esta avaliação atingiu o limite de gravações. A última versão enviada continua valendo; se precisar corrigir algo, fale com o servidor.'

const withId = <T>(snapshot: QueryDocumentSnapshot<DocumentData>): WithId<T> => ({ ...(snapshot.data() as T), id: snapshot.id })

const classRef = (db: Firestore, classId: string) => doc(db, 'classes', classId)
const cycleRef = (db: Firestore, classId: string, cycleId: string) => doc(db, 'classes', classId, 'cycles', cycleId)
const cycleCollection = (db: Firestore, classId: string, cycleId: string, name: string) =>
  collection(db, 'classes', classId, 'cycles', cycleId, name)
const releaseRef = (db: Firestore, classId: string, cycleId: string) => doc(db, 'classes', classId, 'cycles', cycleId, 'release', 'state')
const auditRef = (db: Firestore, classId: string) => doc(collection(db, 'classes', classId, 'auditLogs'))

const auditData = (actor: Actor, action: string, cycleId: string, target: string, reason: string) => ({
  action,
  cycleId,
  target,
  reason,
  actorUid: actor.uid,
  actorEmail: normalizeEmail(actor.email),
  at: serverTimestamp(),
})

// ---------------------------------------------------------------- Perfis

const ensureProfile = async (db: Firestore, user: { uid: string; email: string | null; emailVerified: boolean; displayName: string | null }) => {
  const role = roleForEmail(user.email, user.emailVerified)
  if (!role || !user.email) throw new OperationError('Conta sem domínio institucional autorizado.')
  const ref = doc(db, 'users', user.uid)
  const existing = await getDoc(ref)
  // Último acesso regravado no máximo a cada hora: as regras recusam intervalos menores que 10 minutos
  // (cota de escrita), e a folga cobre relógio adiantado no computador.
  const lastLogin = (existing.data()?.lastLoginAt as Timestamp | undefined)?.toMillis?.()
  if (existing.exists() && existing.data().role === role && lastLogin !== undefined && Date.now() - lastLogin < PROFILE_REFRESH_MINUTES * 60_000) return role
  const base = {
    email: normalizeEmail(user.email),
    role,
    displayName: (user.displayName ?? '').slice(0, 200),
    lastLoginAt: serverTimestamp(),
  }
  if (existing.exists()) await setDoc(ref, { ...base, createdAt: existing.data().createdAt })
  else await setDoc(ref, { ...base, createdAt: serverTimestamp() })
  return role
}

// ---------------------------------------------------------------- Turmas

interface ClassInput {
  name: string
  campus: string
  course: string
  subject: string
  year: number
  semester: string
  description: string
  /** Id de `CLASS_COLORS` (validado aqui e nas regras); ausente, vale a cor padrão. */
  color?: string
}

const createClass = async (db: Firestore, actor: Actor, input: ClassInput): Promise<string> => {
  const ref = doc(collection(db, 'classes'))
  await setDoc(ref, {
    ...input,
    color: isClassColorId(input.color) ? input.color : DEFAULT_CLASS_COLOR,
    ownerUid: actor.uid,
    ownerEmail: normalizeEmail(actor.email),
    editorEmails: [],
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

const CLASS_EDITABLE_FIELDS = ['name', 'campus', 'course', 'subject', 'year', 'semester', 'description', 'color', 'status'] as const

/**
 * Atualiza somente os campos editáveis. O formulário recebe o documento completo (com id,
 * dono e datas); enviar esses campos faria as regras recusarem a gravação.
 */
const updateClass = async (db: Firestore, classId: string, input: Partial<ClassInput> & { status?: 'active' | 'archived' }) => {
  const changes: Record<string, unknown> = {}
  for (const key of CLASS_EDITABLE_FIELDS) {
    const value = (input as Record<string, unknown>)[key]
    if (value === undefined) continue
    // Turma antiga sem cor: o documento completo chega sem o campo e nada é gravado.
    if (key === 'color' && !isClassColorId(value)) throw new OperationError('Escolha uma das cores da lista.')
    changes[key] = typeof value === 'string' && key !== 'status' && key !== 'color' ? value.trim() : value
  }
  // A entrada do diretório repete os dados da turma (as regras conferem campo a campo): muda junto,
  // na mesma escrita, e some quando a turma é arquivada.
  const listed = await getDoc(directoryRef(db, classId))
  const batch = writeBatch(db)
  batch.update(classRef(db, classId), { ...changes, updatedAt: serverTimestamp() })
  if (listed.exists()) {
    const merged = { ...(await getClass(db, classId)), ...changes } as ClassDoc<Timestamp>
    if (merged.status === 'active') batch.set(directoryRef(db, classId), directoryEntry(merged))
    else batch.delete(directoryRef(db, classId))
  }
  await batch.commit()
}

/** Turmas que o servidor gerencia: as próprias e as compartilhadas com ele por outro servidor. */
const listOwnClasses = async (db: Firestore, actor: Actor) => {
  const [own, shared] = await Promise.all([
    getDocs(query(collection(db, 'classes'), where('ownerUid', '==', actor.uid))),
    // Tolera regras antigas ainda sem co-servidores: mostra ao menos as turmas próprias.
    getDocs(query(collection(db, 'classes'), where('editorEmails', 'array-contains', normalizeEmail(actor.email)))).catch(() => ({ docs: [] })),
  ])
  const byId = new Map([...own.docs, ...shared.docs].map((item) => [item.id, withId<ClassDoc<Timestamp>>(item)]))
  return [...byId.values()]
}

const isClassOwner = (turma: { ownerUid: string }, actor: Actor) => turma.ownerUid === actor.uid

/**
 * Define os co-servidores da turma (somente o dono). Eles passam a gerenciar alunos, ciclos,
 * projetos, apuração e publicação como o dono, mas não alteram esta lista nem arquivam a turma.
 */
const setClassEditors = async (db: Firestore, actor: Actor, classId: string, emails: string[]) => {
  const turma = await getClass(db, classId)
  if (!isClassOwner(turma, actor)) throw new OperationError('Somente o servidor responsável pela turma gerencia os co-servidores.')
  const normalized = [...new Set(emails.map(normalizeEmail))]
  const invalid = normalized.filter((email) => !isStaffEmail(email))
  if (invalid.length) throw new OperationError('Use e-mails institucionais de servidor (@ifsc.edu.br).', invalid)
  if (normalized.includes(normalizeEmail(turma.ownerEmail))) throw new OperationError('O responsável pela turma já tem acesso.')
  if (normalized.length > MAX_CLASS_EDITORS) throw new OperationError(`Cadastre no máximo ${MAX_CLASS_EDITORS} co-servidores.`)
  await updateDoc(classRef(db, classId), { editorEmails: normalized, updatedAt: serverTimestamp() })
}

/** O co-servidor deixa a turma: retira só o próprio e-mail da lista. */
const leaveClass = async (db: Firestore, actor: Actor, classId: string) => {
  const turma = await getClass(db, classId)
  const me = normalizeEmail(actor.email)
  const editors = turma.editorEmails ?? []
  if (!editors.includes(me)) throw new OperationError('Só um co-servidor pode deixar a turma; o responsável continua com ela.')
  await updateDoc(classRef(db, classId), { editorEmails: editors.filter((email) => email !== me), updatedAt: serverTimestamp() })
}

const getClass = async (db: Firestore, classId: string) => {
  const snapshot = await getDoc(classRef(db, classId))
  if (!snapshot.exists()) throw new OperationError('Turma não encontrada.')
  return { ...(snapshot.data() as ClassDoc<Timestamp>), id: snapshot.id }
}

const listMembers = async (db: Firestore, classId: string) => {
  const snapshot = await getDocs(collection(db, 'classes', classId, 'members'))
  return snapshot.docs.map((item) => withId<MemberDoc<Timestamp>>(item)).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'pt-BR'))
}

interface ImportSummary {
  added: string[]
  updated: string[]
  reactivated: string[]
  unchanged: string[]
  removed: string[]
}

/**
 * Sincroniza a turma com a lista pela chave do e-mail. Reimportar não duplica matrículas nem
 * altera a data de inclusão; alunos removidos voltam a ficar ativos. Com `removeMissing`, quem
 * está ativo e não aparece na lista passa a "removido" (o registro é mantido). Ciclos já abertos
 * não mudam: eles usam o próprio retrato de participantes.
 */
const importMembers = async (db: Firestore, classId: string, entries: RosterEntry[], options: { removeMissing?: boolean } = {}): Promise<ImportSummary> => {
  const existing = await listMembers(db, classId)
  const byEmail = new Map(existing.map((member) => [member.email, member]))
  const plan = planRosterSync(existing, entries)
  const writes: Array<{ email: string; data: Record<string, unknown> }> = [
    ...plan.added.map((entry) => ({ email: entry.email, data: { classId, ...entry, status: 'active', addedAt: serverTimestamp(), updatedAt: serverTimestamp() } })),
    ...[...plan.updated, ...plan.reactivated].map((entry) => ({ email: entry.email, data: { classId, ...entry, status: 'active', addedAt: byEmail.get(entry.email)!.addedAt, updatedAt: serverTimestamp() } })),
    ...(options.removeMissing ? plan.missing : []).map((member) => ({ email: member.email, data: { status: 'removed', updatedAt: serverTimestamp() }, merge: true })),
  ]
  for (const part of chunk(writes, WRITE_BATCH_LIMIT)) {
    const batch = writeBatch(db)
    for (const write of part) {
      const ref = doc(db, 'classes', classId, 'members', write.email)
      if ('merge' in write) batch.update(ref, write.data)
      else batch.set(ref, write.data)
    }
    await batch.commit()
  }
  return {
    added: plan.added.map((entry) => entry.email),
    updated: plan.updated.map((entry) => entry.email),
    reactivated: plan.reactivated.map((entry) => entry.email),
    unchanged: plan.unchanged.map((entry) => entry.email),
    removed: options.removeMissing ? plan.missing.map((member) => member.email) : [],
  }
}

const setMemberStatus = async (db: Firestore, classId: string, email: string, status: 'active' | 'removed') => {
  await updateDoc(doc(db, 'classes', classId, 'members', email), { status, updatedAt: serverTimestamp() })
}

// ---------------------------------------------------------------- Diretório e pedidos de inclusão

const directoryRef = (db: Firestore, classId: string) => doc(db, 'classDirectory', classId)
const joinRequestRef = (db: Firestore, classId: string, email: string) => doc(db, 'classes', classId, 'joinRequests', normalizeEmail(email))

/** Cópia mínima da turma para o diretório: as regras exigem os mesmos valores da turma. */
const directoryEntry = (turma: ClassDoc<Timestamp>) => ({
  name: turma.name,
  subject: turma.subject,
  course: turma.course,
  campus: turma.campus,
  year: turma.year,
  semester: turma.semester,
  // Turma sem o campo vale Branco, como nas regras (`get('color', 'branco')`).
  color: isClassColorId(turma.color) ? turma.color : DEFAULT_CLASS_COLOR,
  ownerEmail: turma.ownerEmail,
  updatedAt: serverTimestamp(),
})

const isClassListed = async (db: Firestore, classId: string) => (await getDoc(directoryRef(db, classId))).exists()

/**
 * Mostra ou esconde a turma no diretório "Encontrar turmas". Visível, qualquer aluno IFSC vê os
 * dados básicos dela e pode pedir inclusão; escondida, ninguém mais pede (os pedidos ficam).
 */
const setClassListed = async (db: Firestore, classId: string, listed: boolean) => {
  if (!listed) {
    await deleteDoc(directoryRef(db, classId))
    return
  }
  const turma = await getClass(db, classId)
  if (turma.status !== 'active') throw new OperationError('Reative a turma antes de deixá-la visível aos alunos.')
  await setDoc(directoryRef(db, classId), directoryEntry(turma))
}

/** Turmas visíveis a alunos, para o aluno procurar e pedir inclusão. */
const listClassDirectory = async (db: Firestore) => {
  // As regras exigem o limite; com mais turmas visíveis, ficam as atualizadas mais recentemente.
  const snapshot = await getDocs(query(collection(db, 'classDirectory'), orderBy('updatedAt', 'desc'), limit(MAX_DIRECTORY_RESULTS)))
  return snapshot.docs
    .map((item) => withId<ClassDirectoryDoc<Timestamp>>(item))
    .sort((a, b) => b.year - a.year || a.name.localeCompare(b.name, 'pt-BR'))
}

/** Pedidos do próprio aluno, em todas as turmas. */
const listMyJoinRequests = async (db: Firestore, actor: Actor) => {
  const snapshot = await getDocs(query(collectionGroup(db, 'joinRequests'), where('email', '==', normalizeEmail(actor.email))))
  return snapshot.docs.map((item) => withId<JoinRequestDoc<Timestamp>>(item))
}

/**
 * O aluno pede inclusão na turma. `name` é o nome da conta Google (claim `name` do token), que as
 * regras conferem. Um pedido por aluno e turma: cancelado, ou aceito e depois removido, pode ser
 * renovado; recusado, só o servidor reconsidera.
 */
const requestToJoin = async (db: Firestore, actor: Actor, classId: string, input: { name: string; message: string }) => {
  const email = normalizeEmail(actor.email)
  if (!isStudentEmail(email)) throw new OperationError('Somente alunos com e-mail @aluno.ifsc.edu.br pedem inclusão em turmas.')
  const message = input.message.trim()
  if (message.length > MAX_JOIN_MESSAGE_LENGTH) throw new OperationError(`A mensagem tem no máximo ${MAX_JOIN_MESSAGE_LENGTH} caracteres.`)
  const ref = joinRequestRef(db, classId, email)
  const previous = (await getDoc(ref)).data() as JoinRequestDoc<Timestamp> | undefined
  if (previous?.status === 'pending') throw new OperationError('Seu pedido já foi enviado e aguarda o servidor.')
  if (previous?.status === 'rejected') throw new OperationError('O servidor recusou seu pedido. Converse com ele se achar que houve engano.')
  const asks = previous ? (previous.asks ?? 1) + 1 : 1
  if (asks > MAX_JOIN_REQUESTS) throw new OperationError('Você já pediu inclusão nesta turma muitas vezes. Converse com o servidor responsável.')
  await setDoc(ref, {
    classId,
    email,
    name: input.name,
    message,
    status: 'pending',
    createdAt: previous?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
    decidedBy: null,
    decidedByEmail: null,
    decidedAt: null,
    asks,
  })
}

const cancelJoinRequest = async (db: Firestore, actor: Actor, classId: string) => {
  await updateDoc(joinRequestRef(db, classId, actor.email), { status: 'cancelled', updatedAt: serverTimestamp() })
}

const listJoinRequests = async (db: Firestore, classId: string) => {
  const snapshot = await getDocs(collection(db, 'classes', classId, 'joinRequests'))
  return snapshot.docs
    .map((item) => withId<JoinRequestDoc<Timestamp>>(item))
    .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis())
}

/** Quantidade de pedidos pendentes (consulta de contagem: uma leitura por turma). */
const countPendingJoinRequests = async (db: Firestore, classId: string) => {
  const snapshot = await getCountFromServer(query(collection(db, 'classes', classId, 'joinRequests'), where('status', '==', 'pending')))
  return snapshot.data().count
}

/**
 * Aceita pedidos: cada aceite grava, na mesma escrita, a matrícula ativa (nova ou reativada, com a
 * data de inclusão preservada) e a decisão no pedido. Pedidos já decididos de outra forma são
 * ignorados. Devolve os e-mails aceitos.
 */
const approveJoinRequests = async (db: Firestore, actor: Actor, classId: string, emails: string[]) => {
  const wanted = new Set(emails.map(normalizeEmail))
  const [requests, members] = await Promise.all([listJoinRequests(db, classId), listMembers(db, classId)])
  const byEmail = new Map(members.map((member) => [member.email, member]))
  const targets = requests.filter((item) => wanted.has(item.email) && (item.status === 'pending' || item.status === 'rejected'))
  // Dois documentos por pedido; metade do limite do lote.
  for (const part of chunk(targets, Math.floor(WRITE_BATCH_LIMIT / 2))) {
    const batch = writeBatch(db)
    for (const request of part) {
      const member = byEmail.get(request.email)
      if (member?.status !== 'active') {
        batch.set(doc(db, 'classes', classId, 'members', request.email), {
          classId,
          email: request.email,
          name: member?.name || request.name,
          studentNumber: member?.studentNumber ?? '',
          status: 'active',
          addedAt: member?.addedAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      }
      batch.update(joinRequestRef(db, classId, request.email), decision(actor, 'approved'))
    }
    await batch.commit()
  }
  return targets.map((item) => item.email)
}

const decision = (actor: Actor, status: 'approved' | 'rejected') => ({
  status,
  decidedBy: actor.uid,
  decidedByEmail: normalizeEmail(actor.email),
  decidedAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
})

/** Recusa pedidos pendentes. O aluno não pede de novo; o servidor ainda pode aceitar depois. */
const rejectJoinRequests = async (db: Firestore, actor: Actor, classId: string, emails: string[]) => {
  const wanted = new Set(emails.map(normalizeEmail))
  const targets = (await listJoinRequests(db, classId)).filter((item) => wanted.has(item.email) && item.status === 'pending')
  for (const part of chunk(targets, WRITE_BATCH_LIMIT)) {
    const batch = writeBatch(db)
    for (const request of part) batch.update(joinRequestRef(db, classId, request.email), decision(actor, 'rejected'))
    await batch.commit()
  }
  return targets.map((item) => item.email)
}

const duplicateClass = async (db: Firestore, actor: Actor, classId: string, options: { name: string; copyMembers: boolean }) => {
  const source = await getClass(db, classId)
  const newId = await createClass(db, actor, {
    name: options.name,
    campus: source.campus,
    course: source.course,
    subject: source.subject,
    year: source.year,
    semester: source.semester,
    description: source.description,
    color: classColor(source.color).id,
  })
  if (options.copyMembers) {
    const members = (await listMembers(db, classId)).filter((member) => member.status === 'active')
    await importMembers(db, newId, members.map((member) => ({ email: member.email, name: member.name, studentNumber: member.studentNumber })))
  }
  return newId
}

// ---------------------------------------------------------------- Ciclos

interface CycleConfigInput {
  title: string
  description: string
  settings: CycleSettings
  criteria: Criterion[]
  rubric: RubricBand[]
  startAt: Date
  endAt: Date
}

const configFields = (input: CycleConfigInput, criteriaVersion: number) => ({
  title: input.title.trim(),
  description: input.description,
  settings: input.settings,
  criteria: input.criteria,
  ...criteriaIndex(input.criteria),
  criteriaVersion,
  rubric: input.rubric,
  startAt: input.startAt,
  endAt: input.endAt,
})

const createCycle = async (db: Firestore, classId: string, input: CycleConfigInput): Promise<string> => {
  const ref = doc(collection(db, 'classes', classId, 'cycles'))
  await setDoc(ref, {
    classId,
    ...configFields(input, 1),
    status: 'draft',
    counters: { expected: 0, submitted: 0, waived: 0 },
    lastSubmission: null,
    lastSubmissionAt: null,
    lastWaiver: null,
    lastAuditId: null,
    releasedProjects: {},
    lastRelease: null,
    openedAt: null,
    closedAt: null,
    publishedAt: null,
    activePublicationId: null,
    publicationVersion: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

const updateCycleConfig = async (db: Firestore, classId: string, cycleId: string, input: CycleConfigInput) => {
  const current = await getCycle(db, classId, cycleId)
  if (current.status !== 'draft' && current.status !== 'editing') throw new OperationError('A configuração só pode ser alterada no rascunho ou com o ciclo em edição.')
  await updateDoc(cycleRef(db, classId, cycleId), { ...configFields(input, current.criteriaVersion), updatedAt: serverTimestamp() })
}

const getCycle = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDoc(cycleRef(db, classId, cycleId))
  if (!snapshot.exists()) throw new OperationError('Ciclo não encontrado.')
  return { ...(snapshot.data() as CycleDoc<Timestamp>), id: snapshot.id }
}

/**
 * Ciclos gravados antes da correção SEG-01 guardam em `lastSubmission`/`lastWaiver` o id de uma
 * atribuição, que contém o e-mail do aluno e é lido pela turma e pelo público geral. O servidor
 * apaga esses valores; as regras só aceitam trocá-los por null. Recebe o ciclo já lido, quando
 * houver, para não repetir a leitura. Devolve se houve limpeza.
 */
const clearCycleIdentifiers = async (db: Firestore, classId: string, cycleId: string, loaded?: Pick<CycleDoc, 'lastSubmission' | 'lastWaiver'>) => {
  const cycle = loaded ?? await getCycle(db, classId, cycleId)
  const legacy = (value: string | null) => value !== null && value.includes('@')
  if (!legacy(cycle.lastSubmission) && !legacy(cycle.lastWaiver)) return false
  await updateDoc(cycleRef(db, classId, cycleId), {
    ...(legacy(cycle.lastSubmission) ? { lastSubmission: null } : {}),
    ...(legacy(cycle.lastWaiver) ? { lastWaiver: null } : {}),
    updatedAt: serverTimestamp(),
  })
  return true
}

const listCycles = async (db: Firestore, classId: string, asStudent: boolean) => {
  const base = collection(db, 'classes', classId, 'cycles')
  const snapshot = await getDocs(asStudent ? query(base, where('status', 'in', [...STUDENT_VISIBLE_CYCLE_STATUSES])) : base)
  return snapshot.docs
    .map((item) => withId<CycleDoc<Timestamp>>(item))
    .sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis())
}

const listProjects = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDocs(cycleCollection(db, classId, cycleId, 'projects'))
  return snapshot.docs.map((item) => withId<ProjectDoc<Timestamp>>(item)).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'pt-BR'))
}

/**
 * Projetos do ciclo como o aluno da turma os vê: a cópia sem e-mails (SEG-03), com os projetos de
 * que ele participa, pelo próprio retrato em `participants`.
 */
const listStudentProjects = async (db: Firestore, actor: Actor, classId: string, cycleId: string) => {
  const [copies, me] = await Promise.all([
    getDocs(cycleCollection(db, classId, cycleId, 'publicProjects')),
    getDoc(doc(db, 'classes', classId, 'cycles', cycleId, 'participants', normalizeEmail(actor.email))),
  ])
  return {
    projects: copies.docs.map((item) => withId<PublicProjectDoc<Timestamp>>(item)).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'pt-BR')),
    ownProjectIds: me.exists() ? (me.data() as ParticipantDoc<Timestamp>).projectIds : [],
  }
}

type ProjectInput = Omit<ProjectDoc, 'createdAt' | 'updatedAt'>

const saveProject = async (db: Firestore, classId: string, cycleId: string, projectId: string | null, input: ProjectInput) => {
  const memberEmails = input.memberEmails.map(normalizeEmail)
  if (projectId) {
    const ref = doc(db, 'classes', classId, 'cycles', cycleId, 'projects', projectId)
    const existing = await getDoc(ref)
    await setDoc(ref, { ...input, category: projectCategory(input), memberEmails, createdAt: existing.data()?.createdAt ?? serverTimestamp(), updatedAt: serverTimestamp() })
    return projectId
  }
  const id = `p-${crypto.randomUUID().slice(0, 8)}`
  await setDoc(doc(db, 'classes', classId, 'cycles', cycleId, 'projects', id), {
    ...input,
    category: projectCategory(input),
    memberEmails,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return id
}

const deleteProject = async (db: Firestore, classId: string, cycleId: string, projectId: string) => {
  const batch = writeBatch(db)
  batch.delete(doc(db, 'classes', classId, 'cycles', cycleId, 'projects', projectId))
  await batch.commit()
}

interface ProjectImportItem {
  title: string
  teamName: string
  /** Vazia mantém a categoria atual do projeto, ou "Projetos" se ele não tiver uma. */
  category?: string
  order: number
  description: string
  repositoryUrl: string
  applicationUrl: string
  videoUrl: string
  members: Array<{ email: string; name: string }>
}

/**
 * Sincroniza os projetos do ciclo (em rascunho) com a lista. Cada linha atualiza o projeto de
 * mesmo título ou, se o título mudou, o da mesma equipe, mantendo id e data de criação. Com
 * `removeMissing`, projetos que não estão na lista são excluídos. Reimportar a planilha corrigida
 * deixa o ciclo exatamente igual a ela.
 */
const importProjects = async (
  db: Firestore,
  classId: string,
  cycleId: string,
  items: Array<ProjectImportItem & { id: string }>,
  options: { removeMissing?: boolean } = {},
) => {
  const existing = await listProjects(db, classId, cycleId)
  const byId = new Map(existing.map((project) => [project.id, project]))
  const plan = planProjectSync(existing, items)
  const operations: Array<(batch: ReturnType<typeof writeBatch>) => void> = items.map((item, index) => (batch) => {
    const target = plan.targets[index]!
    const current = byId.get(target.id)
    batch.set(doc(db, 'classes', classId, 'cycles', cycleId, 'projects', target.id), {
      title: item.title.trim(),
      description: item.description || current?.description || '',
      teamName: item.teamName,
      category: item.category?.trim() || current?.category || DEFAULT_PROJECT_CATEGORY,
      memberEmails: item.members.map((member) => normalizeEmail(member.email)),
      memberNames: item.members.map((member) => member.name || member.email),
      imageUrl: current?.imageUrl ?? '',
      repositoryUrl: item.repositoryUrl || current?.repositoryUrl || '',
      applicationUrl: item.applicationUrl || current?.applicationUrl || '',
      videoUrl: item.videoUrl || current?.videoUrl || '',
      instructions: current?.instructions ?? '',
      order: item.order,
      createdAt: current?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  })
  if (options.removeMissing) {
    for (const project of plan.missing) operations.push((batch) => batch.delete(doc(db, 'classes', classId, 'cycles', cycleId, 'projects', project.id)))
  }
  for (const part of chunk(operations)) {
    const batch = writeBatch(db)
    for (const operation of part) operation(batch)
    await batch.commit()
  }
  return {
    created: plan.targets.filter((target) => !target.existing).length,
    updated: plan.targets.filter((target) => target.existing).length,
    removed: options.removeMissing ? plan.missing.length : 0,
  }
}

/** Duplica a configuração e os projetos de um ciclo como novo rascunho, na mesma turma ou em outra. */
const duplicateCycle = async (db: Firestore, classId: string, cycleId: string, target: { classId: string; title: string; startAt: Date; endAt: Date; copyProjects: boolean }) => {
  const source = await getCycle(db, classId, cycleId)
  const newId = await createCycle(db, target.classId, {
    title: target.title,
    description: source.description,
    settings: source.settings,
    criteria: source.criteria,
    rubric: source.rubric,
    startAt: target.startAt,
    endAt: target.endAt,
  })
  if (target.copyProjects) {
    const projects = await listProjects(db, classId, cycleId)
    const batch = writeBatch(db)
    for (const project of projects) {
      const { id, createdAt: _c, updatedAt: _u, ...rest } = project
      const memberEmails = target.classId === classId ? rest.memberEmails : []
      const memberNames = target.classId === classId ? rest.memberNames : []
      batch.set(doc(db, 'classes', target.classId, 'cycles', newId, 'projects', id), {
        ...rest,
        memberEmails,
        memberNames,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }
    await batch.commit()
  }
  return newId
}

interface OpenOptions {
  /** Interrompe após N lotes de atribuições; usado nos testes de abertura interrompida. */
  stopAfterBatches?: number
  batchSize?: number
}

/**
 * Abre o ciclo em fases retomáveis: (1) congela a configuração em "opening"; (2) grava o retrato
 * dos participantes e as atribuições com identificadores determinísticos, em lotes; (3) passa a
 * "open" com o total esperado e auditoria. Repetir após uma interrupção não duplica atribuições.
 */
/**
 * Mantém a cópia dos projetos sem e-mails (`publicProjects`), lida pelos alunos da turma e, com a
 * votação aberta, pelo público geral. Os alunos não leem `projects`, que guarda os e-mails dos
 * integrantes (SEG-03). Executada com o ciclo em "opening"; os lotes são agrupados por projeto,
 * porque a regra de cada cópia confere o projeto (SEG-04).
 */
const syncPublicProjects = async (db: Firestore, classId: string, cycleId: string) => {
  const projects = await listProjects(db, classId, cycleId)
  const existing = await getDocs(cycleCollection(db, classId, cycleId, 'publicProjects'))
  const keep = new Set(projects.map((project) => project.id))
  const operations: KeyedOperation[] = [
    ...existing.docs.filter((item) => !keep.has(item.id)).map((item): KeyedOperation => ({ key: null, apply: (batch) => batch.delete(item.ref) })),
    ...projects.map((project): KeyedOperation => ({
      key: project.id,
      apply: (batch) => batch.set(doc(db, 'classes', classId, 'cycles', cycleId, 'publicProjects', project.id), projectCopy(project)),
    })),
  ]
  for (const part of chunkByKey(operations, (operation) => operation.key)) {
    const batch = writeBatch(db)
    for (const operation of part) operation.apply(batch)
    await batch.commit()
  }
}

/** Conteúdo da cópia de um projeto: os nomes dos integrantes, sem e-mails. */
const projectCopy = (project: ProjectDoc<Timestamp>) => ({
  title: project.title,
  description: project.description,
  teamName: project.teamName,
  category: projectCategory(project),
  // Sem nome cadastrado, o projeto guarda o e-mail no lugar; esse não entra na cópia.
  memberNames: project.memberNames.filter((name) => name && !name.includes('@')),
  imageUrl: project.imageUrl,
  repositoryUrl: project.repositoryUrl,
  applicationUrl: project.applicationUrl,
  videoUrl: project.videoUrl,
  instructions: project.instructions,
  order: project.order,
  updatedAt: serverTimestamp(),
})

/**
 * Ciclos abertos antes do SEG-03 só têm a cópia com a votação do público geral ligada. O servidor
 * cria as que faltam ao abrir a página do ciclo; as regras só permitem criar, nunca alterar, fora
 * da abertura. Devolve quantas cópias criou.
 */
const backfillProjectCopies = async (db: Firestore, classId: string, cycleId: string, cycle: CycleDoc<Timestamp>, projects: Array<ProjectDoc<Timestamp> & { id: string }>) => {
  if (['draft', 'opening'].includes(cycle.status) || projects.length === 0) return 0
  const existing = new Set((await getDocs(cycleCollection(db, classId, cycleId, 'publicProjects'))).docs.map((item) => item.id))
  const missing = projects.filter((project) => !existing.has(project.id))
  for (const part of chunkByKey(missing, (project) => project.id)) {
    const batch = writeBatch(db)
    for (const project of part) batch.set(doc(db, 'classes', classId, 'cycles', cycleId, 'publicProjects', project.id), projectCopy(project))
    await batch.commit()
  }
  return missing.length
}

/** Plano da abertura e, se o ciclo já foi aberto antes, o que a reabertura preserva e altera. */
const planCycleOpening = async (db: Firestore, classId: string, cycleId: string) => {
  const cycle = await getCycle(db, classId, cycleId)
  const errors = validateCycleConfig({
    title: cycle.title,
    criteria: cycle.criteria,
    rubric: cycle.rubric,
    settings: cycle.settings,
    startAt: cycle.startAt.toDate(),
    endAt: cycle.endAt.toDate(),
  })
  const members = (await listMembers(db, classId)).filter((member) => member.status === 'active')
  const projects = await listProjects(db, classId, cycleId)
  const plan = planOpening(members, projects, cycle.settings.allowSelfEvaluation)
  const reopen = cycle.openedAt
    ? planReopen(await listAssignments(db, classId, cycleId), (await listEvaluations(db, classId, cycleId)).map((item) => ({ id: item.id, status: item.status })), plan)
    : null
  return { cycle, plan, reopen, errors: [...errors, ...plan.errors] }
}

/**
 * Pausa um ciclo aberto para edição. Avaliações enviadas, rascunhos e dispensas são preservados;
 * as regras bloqueiam novas avaliações até a reabertura.
 */
const startEditing = (db: Firestore, actor: Actor, classId: string, cycleId: string, reason: string) =>
  auditedTransition(db, actor, classId, cycleId, 'cycle.edit', reason.trim(), (cycle) => {
    if (cycle.status !== 'open') throw new OperationError('Somente ciclos em avaliação podem entrar em edição.')
    return { status: 'editing' }
  })

const openCycle = async (db: Firestore, actor: Actor, classId: string, cycleId: string, options: OpenOptions = {}) => {
  let cycle = await getCycle(db, classId, cycleId)
  if (!['draft', 'opening', 'editing'].includes(cycle.status)) throw new OperationError('O ciclo já foi aberto.')
  if (cycle.openedAt) return reopenEditedCycle(db, actor, classId, cycleId)
  const errors = validateCycleConfig({
    title: cycle.title,
    criteria: cycle.criteria,
    rubric: cycle.rubric,
    settings: cycle.settings,
    startAt: cycle.startAt.toDate(),
    endAt: cycle.endAt.toDate(),
  })
  const members = (await listMembers(db, classId)).filter((member) => member.status === 'active')
  const projects = await listProjects(db, classId, cycleId)
  const plan = planOpening(members, projects, cycle.settings.allowSelfEvaluation)
  if (errors.length || plan.errors.length) throw new OperationError('A configuração não pode ser aberta.', [...errors, ...plan.errors])

  if (cycle.status === 'draft') {
    await updateDoc(cycleRef(db, classId, cycleId), { status: 'opening', updatedAt: serverTimestamp() })
    cycle = { ...cycle, status: 'opening' }
  }

  // Remove resíduos de uma tentativa anterior com outro retrato da turma.
  const planned = new Set(plan.assignments.map((assignment) => assignment.id))
  const plannedParticipants = new Set(plan.participants.map((participant) => participant.email))
  const existingAssignments = await getDocs(cycleCollection(db, classId, cycleId, 'assignments'))
  const existingParticipants = await getDocs(cycleCollection(db, classId, cycleId, 'participants'))
  const stale = [
    ...existingAssignments.docs.filter((item) => !planned.has(item.id)).map((item) => item.ref),
    ...existingParticipants.docs.filter((item) => !plannedParticipants.has(item.id)).map((item) => item.ref),
  ]
  for (const part of chunk(stale)) {
    const batch = writeBatch(db)
    for (const ref of part) batch.delete(ref)
    await batch.commit()
  }

  // A regra de cada atribuição lê o projeto: os lotes são agrupados por projeto (SEG-04).
  const writes = [
    ...plan.participants.map((participant) => ({
      key: null,
      ref: doc(db, 'classes', classId, 'cycles', cycleId, 'participants', participant.email),
      data: { ...participant, createdAt: serverTimestamp() },
    })),
    ...[...plan.assignments].sort((a, b) => a.projectId.localeCompare(b.projectId)).map((assignment) => ({
      key: assignment.projectId,
      ref: doc(db, 'classes', classId, 'cycles', cycleId, 'assignments', assignment.id),
      data: {
        participantEmail: assignment.participantEmail,
        participantName: assignment.participantName,
        projectId: assignment.projectId,
        status: 'pending',
        required: true,
        waiverReason: null,
        waivedBy: null,
        waivedAt: null,
        waiverAuditId: null,
        createdAt: serverTimestamp(),
      },
    })),
  ]
  let batches = 0
  for (const part of chunkByKey(writes, (write) => write.key, PROJECTS_PER_RULES_BATCH, options.batchSize)) {
    if (options.stopAfterBatches !== undefined && batches >= options.stopAfterBatches) {
      throw new OperationError('Abertura interrompida.')
    }
    const batch = writeBatch(db)
    for (const write of part) batch.set(write.ref, write.data)
    await batch.commit()
    batches += 1
  }

  await syncPublicProjects(db, classId, cycleId)
  const audit = auditRef(db, classId)
  const finalBatch = writeBatch(db)
  finalBatch.set(audit, auditData(actor, 'cycle.open', cycleId, cycleId, `${plan.participants.length} participantes, ${plan.assignments.length} atribuições`))
  finalBatch.update(cycleRef(db, classId, cycleId), {
    status: 'open',
    counters: { expected: plan.assignments.length, submitted: 0, waived: 0 },
    openedAt: serverTimestamp(),
    lastAuditId: audit.id,
    updatedAt: serverTimestamp(),
  })
  if (projectReleaseMode(cycle.settings) === 'manual') finalBatch.set(releaseRef(db, classId, cycleId), releaseMirror({ ...cycle, status: 'open' }))
  await finalBatch.commit()
  return { participants: plan.participants.length, assignments: plan.assignments.length, warnings: plan.warnings }
}

/**
 * Reabre um ciclo editado: mantém intactas as atribuições que continuam valendo (com avaliações,
 * rascunhos e dispensas), cria as novas, remove as que deixaram de existir e recalcula os
 * contadores. Retomável: repetir após uma interrupção chega ao mesmo resultado.
 */
const reopenEditedCycle = async (db: Firestore, actor: Actor, classId: string, cycleId: string) => {
  const { cycle, plan, reopen, errors } = await planCycleOpening(db, classId, cycleId)
  if (errors.length) throw new OperationError('A configuração não pode ser reaberta.', errors)
  if (cycle.status === 'editing') await updateDoc(cycleRef(db, classId, cycleId), { status: 'opening', updatedAt: serverTimestamp() })
  const changes = reopen!
  const plannedParticipants = new Set(plan.participants.map((participant) => participant.email))
  const staleParticipants = (await getDocs(cycleCollection(db, classId, cycleId, 'participants'))).docs.filter((item) => !plannedParticipants.has(item.id))
  const assignmentRef = (id: string) => doc(db, 'classes', classId, 'cycles', cycleId, 'assignments', id)
  // As atribuições novas leem o projeto nas regras: lotes agrupados por projeto (SEG-04).
  const operations: KeyedOperation[] = [
    ...changes.remove.map((id): KeyedOperation => ({ key: null, apply: (batch) => batch.delete(assignmentRef(id)) })),
    ...staleParticipants.map((item): KeyedOperation => ({ key: null, apply: (batch) => batch.delete(item.ref) })),
    ...plan.participants.map((participant): KeyedOperation => ({ key: null, apply: (batch) =>
      batch.set(doc(db, 'classes', classId, 'cycles', cycleId, 'participants', participant.email), { ...participant, createdAt: serverTimestamp() }) })),
    ...[...changes.create].sort((a, b) => a.projectId.localeCompare(b.projectId)).map((assignment): KeyedOperation => ({ key: assignment.projectId, apply: (batch) =>
      batch.set(assignmentRef(assignment.id), {
        participantEmail: assignment.participantEmail,
        participantName: assignment.participantName,
        projectId: assignment.projectId,
        status: 'pending',
        required: true,
        waiverReason: null,
        waivedBy: null,
        waivedAt: null,
        waiverAuditId: null,
        createdAt: serverTimestamp(),
      }) })),
  ]
  for (const part of chunkByKey(operations, (operation) => operation.key)) {
    const batch = writeBatch(db)
    for (const operation of part) operation.apply(batch)
    await batch.commit()
  }
  await syncPublicProjects(db, classId, cycleId)
  const audit = auditRef(db, classId)
  const summary = `Reabertura: ${changes.keep.length} atribuições mantidas, ${changes.create.length} novas, ${changes.remove.length} removidas; ${changes.counters.submitted} avaliações enviadas preservadas`
  const finalBatch = writeBatch(db)
  finalBatch.set(audit, auditData(actor, 'cycle.open', cycleId, cycleId, summary))
  finalBatch.update(cycleRef(db, classId, cycleId), {
    status: 'open',
    counters: changes.counters,
    openedAt: serverTimestamp(),
    lastAuditId: audit.id,
    updatedAt: serverTimestamp(),
  })
  if (projectReleaseMode(cycle.settings) === 'manual') finalBatch.set(releaseRef(db, classId, cycleId), releaseMirror({ ...cycle, status: 'open' }))
  await finalBatch.commit()
  return { participants: plan.participants.length, assignments: plan.assignments.length, warnings: plan.warnings, reopen: changes }
}

const cancelOpening = async (db: Firestore, classId: string, cycleId: string) => {
  const cycle = await getCycle(db, classId, cycleId)
  if (cycle.openedAt) {
    // Ciclo já aberto antes: volta à edição sem apagar atribuições, avaliações ou dispensas.
    await updateDoc(cycleRef(db, classId, cycleId), { status: 'editing', updatedAt: serverTimestamp() })
    return
  }
  await updateDoc(cycleRef(db, classId, cycleId), { status: 'draft', updatedAt: serverTimestamp() })
  const refs = [
    ...(await getDocs(cycleCollection(db, classId, cycleId, 'assignments'))).docs.map((item) => item.ref),
    ...(await getDocs(cycleCollection(db, classId, cycleId, 'participants'))).docs.map((item) => item.ref),
  ]
  for (const part of chunk(refs)) {
    const batch = writeBatch(db)
    for (const ref of part) batch.delete(ref)
    await batch.commit()
  }
}

const WATCHED_STATUSES: CycleDoc['status'][] = ['open', 'editing']

/**
 * Espelho da liberação (`release/state`), igual ao ciclo depois da gravação: o aluno acompanha este
 * documento, que não muda a cada envio da turma. Só existe no modo "por projeto", e é regravado
 * nas transições que o aluno precisa ver (liberações e entrada ou saída da avaliação).
 */
const releaseMirror = (cycle: Pick<CycleDoc<Timestamp>, 'status' | 'settings' | 'releasedProjects'>) => ({
  releasedProjects: cycle.releasedProjects ?? {},
  mode: projectReleaseMode(cycle.settings),
  status: cycle.status,
  updatedAt: serverTimestamp(),
})

const mirrorsTransition = (before: Pick<CycleDoc, 'status' | 'settings'>, after: Pick<CycleDoc, 'status'>) =>
  projectReleaseMode(before.settings) === 'manual' && (WATCHED_STATUSES.includes(before.status) || WATCHED_STATUSES.includes(after.status))

/** Transição auditada em transação, para serializar com os envios dos alunos. */
const auditedTransition = async (
  db: Firestore,
  actor: Actor,
  classId: string,
  cycleId: string,
  action: string,
  reason: string,
  build: (cycle: CycleDoc<Timestamp>) => Record<string, unknown>,
) => {
  const audit = auditRef(db, classId)
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(cycleRef(db, classId, cycleId))
    if (!snapshot.exists()) throw new OperationError('Ciclo não encontrado.')
    const cycle = snapshot.data() as CycleDoc<Timestamp>
    const changes = build(cycle)
    const after = { ...cycle, ...changes } as CycleDoc<Timestamp>
    transaction.set(audit, auditData(actor, action, cycleId, cycleId, reason))
    transaction.update(cycleRef(db, classId, cycleId), { ...changes, lastAuditId: audit.id, updatedAt: serverTimestamp() })
    if (mirrorsTransition(cycle, after)) transaction.set(releaseRef(db, classId, cycleId), releaseMirror(after))
  })
}

const extendDeadline = (db: Firestore, actor: Actor, classId: string, cycleId: string, endAt: Date, reason: string) =>
  auditedTransition(db, actor, classId, cycleId, 'cycle.extend', reason, (cycle) => {
    if (cycle.status !== 'open') throw new OperationError('Somente ciclos em avaliação podem ser prorrogados.')
    if (endAt.getTime() <= cycle.endAt.toMillis()) throw new OperationError('O novo prazo deve ser posterior ao atual.')
    return { endAt }
  })

const closeCycle = (db: Firestore, actor: Actor, classId: string, cycleId: string) =>
  auditedTransition(db, actor, classId, cycleId, 'cycle.close', '', (cycle) => {
    if (cycle.status !== 'open') throw new OperationError('O ciclo não está em avaliação.')
    const pending = cycle.counters.expected - cycle.counters.submitted - cycle.counters.waived
    if (cycle.settings.requireAllEvaluations && pending > 0) {
      throw new OperationError(`Ainda existem ${pending} avaliações obrigatórias pendentes.`)
    }
    return { status: 'closed', closedAt: serverTimestamp() }
  })

const reopenCycle = (db: Firestore, actor: Actor, classId: string, cycleId: string, endAt: Date, reason: string) =>
  auditedTransition(db, actor, classId, cycleId, 'cycle.reopen', reason, (cycle) => {
    if (cycle.status !== 'closed' || cycle.activePublicationId) throw new OperationError('Somente ciclos encerrados e não publicados podem ser reabertos.')
    return { status: 'open', closedAt: null, endAt }
  })

/**
 * Flexibiliza a exigência de todas as avaliações (ausências, desistências), com justificativa
 * auditada. O ciclo pode então ser encerrado com pendências; avaliações não feitas simplesmente
 * não entram na apuração e continuam visíveis nos relatórios de participação.
 */
const relaxRequirement = async (db: Firestore, actor: Actor, classId: string, cycleId: string, reason: string) => {
  if (reason.trim().length < 5) throw new OperationError('Justifique a flexibilização (mínimo de 5 caracteres).')
  return auditedTransition(db, actor, classId, cycleId, 'cycle.relax', reason.trim(), (cycle) => {
    if (cycle.status !== 'open') throw new OperationError('Somente ciclos em avaliação podem ser flexibilizados.')
    if (!cycle.settings.requireAllEvaluations) throw new OperationError('O ciclo já permite encerrar com pendências.')
    return { settings: { ...cycle.settings, requireAllEvaluations: false } }
  })
}

interface VisibilityInput {
  resultsVisibility: CycleSettings['resultsVisibility']
  showRanking: boolean
  showOtherComments: boolean
  /** Certificados de colocação; mudam junto com a visibilidade e valem na próxima publicação. */
  certificates?: CertificateSettings
}

/**
 * Muda só a visibilidade dos resultados (e suas opções), sem reabrir avaliações nem tocar em
 * critérios e notas. Com o ciclo já publicado, vale ao republicar.
 */
const changeVisibility = async (db: Firestore, actor: Actor, classId: string, cycleId: string, input: VisibilityInput, reason: string) =>
  auditedTransition(db, actor, classId, cycleId, 'cycle.visibility', reason.trim(), (cycle) => {
    if (!['open', 'closed', 'published'].includes(cycle.status)) throw new OperationError('No rascunho ou em edição, altere a visibilidade na Configuração.')
    return { settings: { ...cycle.settings, ...input } }
  })

/**
 * Libera (ou recolhe) as avaliações de um projeto no modo "por projeto", com auditoria. Recolher
 * impede novos envios e rascunhos; o que já foi enviado continua valendo.
 */
const setProjectRelease = async (db: Firestore, actor: Actor, classId: string, cycleId: string, projectId: string, released: boolean) => {
  if (!isProjectId(projectId)) throw new OperationError('Projeto inválido.')
  const audit = auditRef(db, classId)
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(cycleRef(db, classId, cycleId))
    if (!snapshot.exists()) throw new OperationError('Ciclo não encontrado.')
    const cycle = snapshot.data() as CycleDoc<Timestamp>
    if (cycle.status !== 'open') throw new OperationError('A liberação por projeto vale com o ciclo em avaliação.')
    if (projectReleaseMode(cycle.settings) !== 'manual') throw new OperationError('Neste ciclo todos os projetos já estão liberados.')
    const already = Object.prototype.hasOwnProperty.call(cycle.releasedProjects ?? {}, projectId)
    if (already === released) throw new OperationError(released ? 'Este projeto já está liberado.' : 'Este projeto ainda não foi liberado.')
    transaction.set(audit, auditData(actor, released ? 'project.release' : 'project.unrelease', cycleId, projectId, ''))
    transaction.update(cycleRef(db, classId, cycleId), {
      [`releasedProjects.${projectId}`]: released ? serverTimestamp() : deleteField(),
      lastRelease: projectId,
      lastAuditId: audit.id,
      updatedAt: serverTimestamp(),
    })
    const others = Object.fromEntries(Object.entries(cycle.releasedProjects ?? {}).filter(([id]) => id !== projectId))
    transaction.set(releaseRef(db, classId, cycleId), {
      ...releaseMirror(cycle),
      releasedProjects: released ? { ...others, [projectId]: serverTimestamp() } : others,
    })
  })
}

/** Libera todos os projetos de uma vez: o ciclo passa ao modo "todos", sem volta enquanto aberto. */
const releaseAllProjects = (db: Firestore, actor: Actor, classId: string, cycleId: string) =>
  auditedTransition(db, actor, classId, cycleId, 'cycle.releaseAll', '', (cycle) => {
    if (cycle.status !== 'open') throw new OperationError('A liberação vale com o ciclo em avaliação.')
    if (projectReleaseMode(cycle.settings) !== 'manual') throw new OperationError('Todos os projetos já estão liberados.')
    return { settings: { ...cycle.settings, projectRelease: 'all' } }
  })

const archiveCycle = (db: Firestore, actor: Actor, classId: string, cycleId: string, reason: string) =>
  auditedTransition(db, actor, classId, cycleId, 'cycle.archive', reason, (cycle) => {
    if (!['draft', 'closed', 'published'].includes(cycle.status)) throw new OperationError('Encerre o ciclo antes de arquivar.')
    return { status: 'archived' }
  })

// ---------------------------------------------------------------- Participação

const listAssignments = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDocs(cycleCollection(db, classId, cycleId, 'assignments'))
  return snapshot.docs.map((item) => withId<AssignmentDoc<Timestamp>>(item))
}

const listParticipants = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDocs(cycleCollection(db, classId, cycleId, 'participants'))
  return snapshot.docs.map((item) => withId<ParticipantDoc<Timestamp>>(item)).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'pt-BR'))
}

const listEvaluations = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDocs(cycleCollection(db, classId, cycleId, 'evaluations'))
  return snapshot.docs.map((item) => withId<EvaluationDoc<Timestamp>>(item))
}

/** Dispensa justificada de uma atribuição, com auditoria e contador na mesma transação. */
const waiveAssignment = async (db: Firestore, actor: Actor, classId: string, cycleId: string, assignmentId: string, reason: string) => {
  if (reason.trim().length < 5) throw new OperationError('Descreva o motivo da dispensa.')
  const audit = auditRef(db, classId)
  const assignment = doc(db, 'classes', classId, 'cycles', cycleId, 'assignments', assignmentId)
  await runTransaction(db, async (transaction) => {
    const cycleSnapshot = await transaction.get(cycleRef(db, classId, cycleId))
    const assignmentSnapshot = await transaction.get(assignment)
    const evaluationSnapshot = await transaction.get(doc(db, 'classes', classId, 'cycles', cycleId, 'evaluations', assignmentId))
    const cycle = cycleSnapshot.data() as CycleDoc<Timestamp> | undefined
    if (!cycle || cycle.status !== 'open') throw new OperationError('Dispensas só podem ser registradas durante a avaliação.')
    if (assignmentSnapshot.data()?.status !== 'pending') throw new OperationError('A atribuição não está pendente.')
    if (evaluationSnapshot.data()?.status === 'submitted') throw new OperationError('A avaliação já foi enviada.')
    transaction.set(audit, auditData(actor, 'assignment.waive', cycleId, assignmentId, reason.trim()))
    transaction.update(assignment, {
      status: 'waived',
      waiverReason: reason.trim(),
      waivedBy: actor.uid,
      waivedAt: serverTimestamp(),
      waiverAuditId: audit.id,
    })
    transaction.update(cycleRef(db, classId, cycleId), {
      'counters.waived': increment(1),
      lastWaiver: audit.id,
      updatedAt: serverTimestamp(),
    })
  })
}

// ---------------------------------------------------------------- Aluno

/**
 * Dispensa, com o mesmo motivo, todas as avaliações pendentes (não enviadas) dos alunos indicados.
 * Cada dispensa é uma transação auditada; em caso de falha, as anteriores permanecem registradas.
 */
const waiveStudents = async (db: Firestore, actor: Actor, classId: string, cycleId: string, emails: string[], reason: string) => {
  if (reason.trim().length < 5) throw new OperationError('Descreva o motivo da dispensa.')
  const wanted = new Set(emails.map(normalizeEmail))
  const [assignments, evaluations] = await Promise.all([listAssignments(db, classId, cycleId), listEvaluations(db, classId, cycleId)])
  const submitted = new Set(evaluations.filter((item) => item.status === 'submitted').map((item) => item.id))
  const targets = assignments.filter((item) => wanted.has(item.participantEmail) && item.status === 'pending' && !submitted.has(item.id))
  for (const item of targets) await waiveAssignment(db, actor, classId, cycleId, item.id, reason)
  return targets.length
}

const listMyClasses = async (db: Firestore, actor: Actor) => {
  const snapshot = await getDocs(query(collectionGroup(db, 'members'), where('email', '==', normalizeEmail(actor.email))))
  const memberships = snapshot.docs.map((item) => item.data() as MemberDoc<Timestamp>).filter((member) => member.status === 'active')
  const classes = await Promise.all(memberships.map((member) => getClass(db, member.classId).catch(() => null)))
  return classes.filter((item): item is NonNullable<typeof item> => item !== null)
}

const listMyAssignments = async (db: Firestore, actor: Actor, classId: string, cycleId: string) => {
  const snapshot = await getDocs(query(cycleCollection(db, classId, cycleId, 'assignments'), where('participantEmail', '==', normalizeEmail(actor.email))))
  return snapshot.docs.map((item) => withId<AssignmentDoc<Timestamp>>(item))
}

const listMyEvaluations = async (db: Firestore, actor: Actor, classId: string, cycleId: string) => {
  const snapshot = await getDocs(query(cycleCollection(db, classId, cycleId, 'evaluations'), where('evaluatorEmail', '==', normalizeEmail(actor.email))))
  return snapshot.docs.map((item) => withId<EvaluationDoc<Timestamp>>(item))
}

interface EvaluationInput {
  scores: Scores
  feedback: Feedback
  submit: boolean
}

/**
 * Salva rascunho ou envia. O envio ocorre em transação com o documento do ciclo, que registra o
 * contador de envios verificado pelas regras; assim o envio e o encerramento ficam serializados.
 */
const saveEvaluation = async (db: Firestore, actor: Actor, classId: string, cycleId: string, assignmentId: string, input: EvaluationInput) => {
  const evaluation = doc(db, 'classes', classId, 'cycles', cycleId, 'evaluations', assignmentId)
  const assignment = await getDoc(doc(db, 'classes', classId, 'cycles', cycleId, 'assignments', assignmentId))
  const assignmentData = assignment.data() as AssignmentDoc | undefined
  if (!assignmentData) throw new OperationError('Atribuição não encontrada.')
  const email = normalizeEmail(actor.email)

  const payload = (cycle: CycleDoc<Timestamp>, previous: EvaluationDoc<Timestamp> | undefined) => {
    if (previous?.status === 'submitted' && !input.submit) throw new OperationError('Uma avaliação enviada não volta a rascunho.')
    if (previous?.status === 'submitted' && !cycle.settings.allowEvaluationEditing) throw new OperationError('Este ciclo não permite editar avaliações enviadas.')
    if (!isProjectReleased(cycle, assignmentData.projectId)) throw new OperationError(NOT_RELEASED)
    const writes = (previous?.writes ?? 0) + 1
    if (writes > MAX_EVALUATION_WRITES) throw new OperationError(WRITES_EXHAUSTED)
    if (!input.submit && writes > MAX_EVALUATION_DRAFT_WRITES) throw new OperationError('Você salvou muitos rascunhos desta avaliação. Suas respostas continuam neste navegador; envie a avaliação quando terminar.')
    const scores = Object.fromEntries(Object.entries(input.scores).filter(([key, value]) => cycle.criteriaIds.includes(key) && Number.isFinite(value)))
    return {
      assignmentId,
      projectId: assignmentData.projectId,
      evaluatorEmail: email,
      evaluatorUid: actor.uid,
      status: input.submit ? 'submitted' : 'draft',
      scores,
      feedback: { strengths: input.feedback.strengths, improvements: input.feedback.improvements },
      criteriaVersion: cycle.criteriaVersion,
      revision: (previous?.revision ?? 0) + (input.submit ? 1 : 0),
      writes,
      submittedAt: input.submit ? serverTimestamp() : null,
      createdAt: previous?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    }
  }

  if (!input.submit) {
    const cycle = await getCycle(db, classId, cycleId)
    const previous = await getDoc(evaluation)
    await setDoc(evaluation, payload(cycle, previous.data() as EvaluationDoc<Timestamp> | undefined))
    return
  }
  // Sem transação: o contador usa increment(), e as regras comparam com o valor atual do servidor.
  // Assim envios simultâneos não falham por leitura defasada, e o estado do ciclo é conferido
  // pelas regras no momento da gravação (envio e encerramento ficam serializados no ciclo).
  const cycle = await getCycle(db, classId, cycleId)
  if (cycle.status !== 'open') throw new OperationError('O ciclo não está aceitando avaliações.')
  const previous = (await getDoc(evaluation)).data() as EvaluationDoc<Timestamp> | undefined
  const firstSubmission = previous?.status !== 'submitted'
  const batch = writeBatch(db)
  batch.set(evaluation, payload(cycle, previous))
  batch.update(cycleRef(db, classId, cycleId), {
    'counters.submitted': increment(firstSubmission ? 1 : 0),
    lastSubmission: assignmentData.projectId,
    lastSubmissionAt: serverTimestamp(),
  })
  await batch.commit()
}

// ---------------------------------------------------------------- Público geral

const publicEvaluationId = (projectId: string, email: string) => `pub__${projectId}__${normalizeEmail(email)}`

const listPublicEvaluations = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDocs(cycleCollection(db, classId, cycleId, 'publicEvaluations'))
  return snapshot.docs.map((item) => withId<PublicEvaluationDoc<Timestamp>>(item))
}

/**
 * Dados da página pública de um ciclo: ciclo, cópia pública dos projetos e os votos do próprio
 * aluno. `member` indica que o aluno é da turma e deve usar as avaliações obrigatórias.
 */
const loadPublicCycle = async (db: Firestore, actor: Actor, classId: string, cycleId: string) => {
  const email = normalizeEmail(actor.email)
  const membership = await getDoc(doc(db, 'classes', classId, 'members', email))
  if (membership.exists() && membership.data().status === 'active') return { member: true as const }
  const cycle = await getCycle(db, classId, cycleId)
  const [projects, mine] = await Promise.all([
    getDocs(cycleCollection(db, classId, cycleId, 'publicProjects')),
    getDocs(query(cycleCollection(db, classId, cycleId, 'publicEvaluations'), where('evaluatorEmail', '==', email))),
  ])
  return {
    member: false as const,
    cycle,
    projects: projects.docs.map((item) => withId<PublicProjectDoc<Timestamp>>(item)).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'pt-BR')),
    evaluations: mine.docs.map((item) => withId<PublicEvaluationDoc<Timestamp>>(item)),
  }
}

/** Voto do público geral: um por aluno e projeto, sempre enviado (sem rascunho no servidor). */
const savePublicEvaluation = async (db: Firestore, actor: Actor, classId: string, cycleId: string, projectId: string, input: { scores: Scores; feedback: Feedback }) => {
  const cycle = await getCycle(db, classId, cycleId)
  if (cycle.status !== 'open') throw new OperationError('O ciclo não está aceitando avaliações.')
  if (!isProjectReleased(cycle, projectId)) throw new OperationError(NOT_RELEASED)
  const ref = doc(db, 'classes', classId, 'cycles', cycleId, 'publicEvaluations', publicEvaluationId(projectId, actor.email))
  const previous = (await getDoc(ref)).data() as PublicEvaluationDoc<Timestamp> | undefined
  if (previous && !cycle.settings.allowEvaluationEditing) throw new OperationError('Este ciclo não permite editar avaliações enviadas.')
  if ((previous?.revision ?? 0) >= MAX_PUBLIC_VOTE_WRITES) throw new OperationError(WRITES_EXHAUSTED)
  await setDoc(ref, {
    projectId,
    evaluatorEmail: normalizeEmail(actor.email),
    evaluatorUid: actor.uid,
    status: 'submitted',
    scores: Object.fromEntries(Object.entries(input.scores).filter(([key, value]) => cycle.criteriaIds.includes(key) && Number.isFinite(value))),
    feedback: { strengths: input.feedback.strengths, improvements: input.feedback.improvements },
    criteriaVersion: cycle.criteriaVersion,
    revision: (previous?.revision ?? 0) + 1,
    submittedAt: serverTimestamp(),
    createdAt: previous?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
}

// ---------------------------------------------------------------- Apuração e publicação

type ReviewSources = [
  CycleDoc<Timestamp>,
  Awaited<ReturnType<typeof listProjects>>,
  Awaited<ReturnType<typeof listAssignments>>,
  Awaited<ReturnType<typeof listEvaluations>>,
  Awaited<ReturnType<typeof listPublicEvaluations>>,
]

const loadReviewInput = async (db: Firestore, classId: string, cycleId: string) =>
  reviewInputFrom(await Promise.all([
    getCycle(db, classId, cycleId),
    listProjects(db, classId, cycleId),
    listAssignments(db, classId, cycleId),
    listEvaluations(db, classId, cycleId),
    listPublicEvaluations(db, classId, cycleId),
  ]))

/** Apuração calculada no navegador a partir das listas já lidas (com ou sem cache). */
const reviewInputFrom = ([cycle, projects, assignments, evaluations, publicEvaluations]: ReviewSources) => {
  const { all: review, audiences } = computeReviewByAudience({
    criteria: cycle.criteria,
    criteriaVersion: cycle.criteriaVersion,
    scale: cycle.settings.scoreScale,
    counters: cycle.counters,
    requireAllEvaluations: cycle.settings.requireAllEvaluations,
    projects: projects.map((project) => ({ id: project.id, title: project.title, teamName: project.teamName, category: projectCategory(project), memberEmails: project.memberEmails })),
    assignments: assignments.map((assignment) => ({ id: assignment.id, projectId: assignment.projectId, status: assignment.status })),
    evaluations: [
      ...evaluations.map((evaluation) => ({
        id: evaluation.id,
        projectId: evaluation.projectId,
        status: evaluation.status,
        scores: evaluation.scores,
        feedback: evaluation.feedback,
        criteriaVersion: evaluation.criteriaVersion,
        audience: 'class' as const,
      })),
      ...publicEvaluations.map((evaluation) => ({
        id: evaluation.id,
        projectId: evaluation.projectId,
        status: evaluation.status,
        scores: evaluation.scores,
        feedback: evaluation.feedback,
        criteriaVersion: evaluation.criteriaVersion,
        audience: 'public' as const,
      })),
    ],
  })
  return { cycle, projects, assignments, evaluations, publicEvaluations, review, audiences }
}

/** Calcula e grava a apuração privada. Só é aceita com o ciclo encerrado. */
const calculateReview = async (db: Firestore, actor: Actor, classId: string, cycleId: string) => {
  const { cycle, review } = await loadReviewInput(db, classId, cycleId)
  if (cycle.status !== 'closed' && cycle.status !== 'published') throw new OperationError('Encerre o ciclo antes da apuração.')
  const summary = {
    calculatedAt: serverTimestamp(),
    calculatedBy: actor.uid,
    criteriaVersion: cycle.criteriaVersion,
    counters: cycle.counters,
    classStatistics: review.classStatistics,
    classCriterionAverages: review.classCriterionAverages,
    projects: review.projects,
    issues: review.issues,
    publicEvaluations: review.publicEvaluations,
  }
  await setDoc(doc(db, 'classes', classId, 'cycles', cycleId, 'review', 'summary'), summary)
  return review
}

const getReview = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDoc(doc(db, 'classes', classId, 'cycles', cycleId, 'review', 'summary'))
  return snapshot.exists() ? (snapshot.data() as ReviewSummary<Timestamp>) : null
}

const listModeration = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDocs(cycleCollection(db, classId, cycleId, 'moderation'))
  return Object.fromEntries(snapshot.docs.map((item) => [item.id, item.data() as ModerationDoc<Timestamp>]))
}

/** Texto do histórico: o que ficou oculto e o motivo informado. */
const moderationSummary = (input: { hideStrengths: boolean; hideImprovements: boolean; reason: string }) => {
  const state = input.hideStrengths && input.hideImprovements ? 'Pontos positivos e sugestões de melhoria ocultos'
    : input.hideStrengths ? 'Pontos positivos ocultos'
      : input.hideImprovements ? 'Sugestões de melhoria ocultas'
        : 'Comentários visíveis'
  return input.reason.trim() ? `${state}. Motivo: ${input.reason.trim()}` : `${state}.`
}

/**
 * Moderação de comentários. O documento guarda o estado atual, e cada mudança deixa um registro
 * no histórico de auditoria na mesma escrita (as regras exigem o vínculo nos dois sentidos).
 */
const moderateEvaluation = async (db: Firestore, actor: Actor, classId: string, cycleId: string, evaluationId: string, input: { hideStrengths: boolean; hideImprovements: boolean; reason: string }) => {
  const audit = auditRef(db, classId)
  const batch = writeBatch(db)
  batch.set(audit, auditData(actor, 'evaluation.moderate', cycleId, evaluationId, moderationSummary(input)))
  batch.set(doc(db, 'classes', classId, 'cycles', cycleId, 'moderation', evaluationId), {
    ...input,
    moderatedBy: actor.uid,
    auditId: audit.id,
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
}

const listStaffGrades = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDocs(cycleCollection(db, classId, cycleId, 'staffGrades'))
  return Object.fromEntries(snapshot.docs.map((item) => [item.id, item.data() as StaffGradeDoc<Timestamp>]))
}

const saveStaffGrade = async (db: Firestore, actor: Actor, classId: string, cycleId: string, projectId: string, grade: number | null, comment: string) => {
  await setDoc(doc(db, 'classes', classId, 'cycles', cycleId, 'staffGrades', projectId), {
    grade, comment, updatedAt: serverTimestamp(), updatedBy: actor.uid, updatedByEmail: normalizeEmail(actor.email),
  })
}

interface PublishOptions {
  reason: string
  /** Simula falha após gravar parte dos resultados (testes). */
  failAfterResults?: number
}

/**
 * Publica uma versão completa: recalcula a apuração a partir dos dados armazenados, recusa
 * qualquer inconsistência (RN33), grava todos os resultados numa publicação "preparing" e só
 * então troca a versão visível do ciclo numa única escrita, com auditoria.
 */
const publishResults = async (db: Firestore, actor: Actor, classId: string, cycleId: string, options: PublishOptions) => {
  const { cycle, review, audiences } = await loadReviewInput(db, classId, cycleId)
  if (cycle.status !== 'closed' && cycle.status !== 'published') throw new OperationError('Encerre o ciclo antes de publicar.')
  if (review.issues.length > 0) throw new OperationError('A apuração possui inconsistências.', review.issues.map((issue) => issue.message))
  const republish = cycle.status === 'published' && cycle.activePublicationId
  if (republish && options.reason.trim().length < 5) throw new OperationError('Justifique a republicação.')

  const [moderation, grades] = await Promise.all([listModeration(db, classId, cycleId), listStaffGrades(db, classId, cycleId)])
  const version = cycle.publicationVersion + 1
  const publication = doc(cycleCollection(db, classId, cycleId, 'publications'))
  await setDoc(publication, {
    version,
    status: 'preparing',
    visibility: cycle.settings.resultsVisibility,
    showRanking: cycle.settings.showRanking,
    showOtherComments: cycle.settings.showOtherComments ?? true,
    minEvaluations: cycle.settings.minEvaluationsForDisclosure,
    cycleTitle: cycle.title,
    scoreScale: cycle.settings.scoreScale,
    criteria: cycle.criteria,
    expectedResults: review.projects.length,
    createdAt: serverTimestamp(),
    createdBy: actor.uid,
    completedAt: null,
    endedAt: null,
    endReason: null,
    certificates: publishedCertificates(cycle.settings),
  })

  const built = buildPublication(
    {
      version,
      visibility: cycle.settings.resultsVisibility,
      showRanking: cycle.settings.showRanking,
      certificates: publishedCertificates(cycle.settings),
      showOtherComments: cycle.settings.showOtherComments ?? true,
      minEvaluations: cycle.settings.minEvaluationsForDisclosure,
      composition: cycle.settings.academicComposition,
      projects: review.projects,
      classStatistics: review.classStatistics,
      classCriterionAverages: review.classCriterionAverages,
      audiences,
      moderation,
      staffGrades: Object.fromEntries(Object.entries(grades).map(([id, grade]) => [id, grade.grade])),
    },
    serverTimestamp(),
  )
  const writes = [
    ...built.results.map((result) => ({ ref: doc(publication, 'results', result.projectId), data: result as unknown as Record<string, unknown> })),
    ...(built.overview ? [{ ref: doc(publication, 'overview', 'class'), data: built.overview as unknown as Record<string, unknown> }] : []),
    ...built.board.map((entry) => ({ ref: doc(publication, 'board', entry.projectId), data: entry as unknown as Record<string, unknown> })),
  ]
  let written = 0
  for (const part of chunk(writes, 100)) {
    if (options.failAfterResults !== undefined && written >= options.failAfterResults) throw new OperationError('Falha simulada na preparação.')
    const batch = writeBatch(db)
    for (const write of part) batch.set(write.ref, write.data)
    await batch.commit()
    written += part.length
  }
  if (options.failAfterResults !== undefined && written >= options.failAfterResults) throw new OperationError('Falha simulada na preparação.')

  const audit = auditRef(db, classId)
  const batch = writeBatch(db)
  batch.set(audit, auditData(actor, republish ? 'cycle.republish' : 'cycle.publish', cycleId, publication.id, options.reason.trim()))
  batch.update(publication, { status: 'complete', completedAt: serverTimestamp() })
  if (republish) {
    batch.update(doc(cycleCollection(db, classId, cycleId, 'publications'), cycle.activePublicationId!), {
      status: 'superseded',
      endedAt: serverTimestamp(),
      endReason: options.reason.trim(),
    })
  }
  // A emissão de certificados pertence à versão substituída: é revogada antes da troca (as regras exigem).
  if (republish && cycle.certificateIssueId) {
    await revokeCertificateIssue(db, actor, classId, cycleId, `Publicação substituída pela versão ${version}: ${options.reason.trim()}`)
  }
  batch.update(cycleRef(db, classId, cycleId), {
    status: 'published',
    activePublicationId: publication.id,
    publicationVersion: version,
    publishedAt: serverTimestamp(),
    lastAuditId: audit.id,
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
  return { publicationId: publication.id, version }
}

/** Revogação justificada: preserva a versão para auditoria e retira os resultados dos alunos. */
const revokePublication = async (db: Firestore, actor: Actor, classId: string, cycleId: string, reason: string) => {
  if (reason.trim().length < 5) throw new OperationError('Justifique a revogação.')
  const cycle = await getCycle(db, classId, cycleId)
  if (cycle.status !== 'published' || !cycle.activePublicationId) throw new OperationError('Não há publicação ativa.')
  // Os certificados da versão revogada deixam de valer antes (as regras exigem).
  if (cycle.certificateIssueId) await revokeCertificateIssue(db, actor, classId, cycleId, `Publicação revogada: ${reason.trim()}`)
  const audit = auditRef(db, classId)
  const batch = writeBatch(db)
  batch.set(audit, auditData(actor, 'cycle.revoke', cycleId, cycle.activePublicationId, reason.trim()))
  batch.update(doc(cycleCollection(db, classId, cycleId, 'publications'), cycle.activePublicationId), {
    status: 'revoked',
    endedAt: serverTimestamp(),
    endReason: reason.trim(),
  })
  batch.update(cycleRef(db, classId, cycleId), {
    status: 'closed',
    activePublicationId: null,
    publishedAt: null,
    lastAuditId: audit.id,
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
}

const listPublications = async (db: Firestore, classId: string, cycleId: string) => {
  const snapshot = await getDocs(cycleCollection(db, classId, cycleId, 'publications'))
  return snapshot.docs.map((item) => withId<PublicationDoc<Timestamp>>(item)).sort((a, b) => b.version - a.version)
}

const listAuditLogs = async (db: Firestore, classId: string, cycleId?: string) => {
  const base = collection(db, 'classes', classId, 'auditLogs')
  const snapshot = await getDocs(cycleId ? query(base, where('cycleId', '==', cycleId)) : base)
  return snapshot.docs
    .map((item) => withId<{ action: string; cycleId: string; target: string; reason: string; actorEmail: string; at: Timestamp }>(item))
    .sort((a, b) => (b.at?.toMillis() ?? 0) - (a.at?.toMillis() ?? 0))
}

/** Resultados da publicação ativa. O servidor recebe todos; o aluno, somente os do próprio projeto. */
const loadPublishedResults = async (db: Firestore, actor: Actor | null, classId: string, cycleId: string, publicationId: string) => {
  const publicationRef = doc(db, 'classes', classId, 'cycles', cycleId, 'publications', publicationId)
  const publication = await getDoc(publicationRef)
  if (!publication.exists()) throw new OperationError('Publicação não encontrada.')
  const pub = { ...(publication.data() as PublicationDoc<Timestamp>), id: publication.id }
  const resultsQuery = actor
    ? query(collection(publicationRef, 'results'), where('audienceEmails', 'array-contains', normalizeEmail(actor.email)))
    : collection(publicationRef, 'results')
  const results = (await getDocs(resultsQuery)).docs.map((item) => item.data() as PublishedProjectResult<Timestamp>)
  let overview: PublishedOverview<Timestamp> | null = null
  if (pub.visibility !== 'private') {
    const snapshot = await getDoc(doc(publicationRef, 'overview', 'class'))
    overview = snapshot.exists() ? (snapshot.data() as PublishedOverview<Timestamp>) : null
  }
  // Modo aberto à turma: resultados de todos os projetos (sem nota acadêmica nem e-mails).
  const board = pub.visibility === 'open'
    ? (await getDocs(collection(publicationRef, 'board'))).docs.map((item) => item.data() as PublishedBoardEntry<Timestamp>)
        .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || a.projectTitle.localeCompare(b.projectTitle, 'pt-BR'))
    : []
  return { publication: pub, results, overview, board }
}


// ---------------------------------------------------------------- Certificados de colocação

const issueRef = (db: Firestore, issueId: string) => doc(db, 'certificateIssues', issueId)
const certificateRef = (db: Firestore, code: string) => doc(db, 'certificates', code)
const holderRef = (db: Firestore, classId: string, cycleId: string, code: string) => doc(db, 'classes', classId, 'cycles', cycleId, 'certificateHolders', code)

/** Revogação da emissão dentro de um lote que também tira o apontamento do ciclo. */
function revokeIssueIn(batch: ReturnType<typeof writeBatch>, db: Firestore, issueId: string, reason: string) {
  batch.update(issueRef(db, issueId), {
    status: 'revoked',
    revokedAt: serverTimestamp(),
    revokedReason: reason.slice(0, 1000),
    updatedAt: serverTimestamp(),
  })
}

interface CertificateSigner {
  /** Nome da conta Google de quem assina; as regras o conferem com o token. */
  name: string
  /** Cargo ou função que aparece no certificado. */
  role: string
}

const signatureData = (actor: Actor, signer: CertificateSigner) => ({
  email: normalizeEmail(actor.email),
  name: signer.name,
  role: signer.role.trim(),
  signedAt: serverTimestamp(),
})

const checkSigner = (signer: CertificateSigner) => {
  if (!signer.name.trim()) throw new OperationError('Sua conta Google não tem nome; o certificado precisa do nome de quem assina.')
  if (signer.role.trim().length < 2 || signer.role.trim().length > 120) throw new OperationError('Informe o cargo ou a função que aparece abaixo da assinatura (2 a 120 caracteres).')
}

type HolderEntry = WithId<CertificateHolderDoc<Timestamp>>

const listHolders = async (db: Firestore, classId: string, cycleId: string, issueId: string) => {
  const snapshot = await getDocs(query(cycleCollection(db, classId, cycleId, 'certificateHolders'), where('issueId', '==', issueId)))
  return snapshot.docs.map((item) => withId<CertificateHolderDoc<Timestamp>>(item))
}

interface IssueOutcome {
  issueId: string
  created: number
  /** Certificados que já existiam (emissão retomada). */
  existing: number
  /** Autores sem nome no cadastro da turma; ficam sem certificado até o nome ser preenchido. */
  missingNames: string[]
}

/**
 * Assina e emite os certificados da publicação ativa. A primeira chamada grava a emissão assinada,
 * o apontamento do ciclo e a auditoria num só lote; depois grava cada certificado com a ligação
 * privada ao aluno. Repetir a chamada retoma uma emissão interrompida e cria só os que faltam (por
 * exemplo, depois de preencher um nome no cadastro).
 */
/** Lista de assinantes normalizada e conferida com os servidores da turma. */
const checkedSigners = (signers: string[], turma: { ownerEmail: string; editorEmails?: string[] }) => {
  const list = signers.map(normalizeEmail)
  const errors = validateCertificateSigners(list, classServers(turma))
  if (errors.length > 0) throw new OperationError(errors[0]!)
  return list
}

/**
 * Assina e emite. `signers` são os servidores escolhidos para assinar (até 3), sempre com quem emite;
 * os demais assinam depois, cada um com a própria conta.
 */
const issueCertificates = async (db: Firestore, actor: Actor, classId: string, cycleId: string, signer: CertificateSigner, signers: string[] = [actor.email]): Promise<IssueOutcome> => {
  const [turma, cycle] = await Promise.all([getClass(db, classId), getCycle(db, classId, cycleId)])
  if (cycle.status !== 'published' || !cycle.activePublicationId) throw new OperationError('Publique os resultados antes de emitir os certificados.')
  const publicationRef = doc(cycleCollection(db, classId, cycleId, 'publications'), cycle.activePublicationId)
  const publication = await getDoc(publicationRef)
  if (!publication.exists()) throw new OperationError('Publicação não encontrada.')
  const pub = publication.data() as PublicationDoc<Timestamp>
  if (!pub.certificates?.enabled) {
    throw new OperationError('A versão publicada não tem certificados. Ligue os certificados em "Visibilidade dos resultados" e republique.')
  }
  const [results, members] = await Promise.all([
    getDocs(collection(publicationRef, 'results')).then((snapshot) => snapshot.docs.map((item) => item.data() as PublishedProjectResult<Timestamp>)),
    listMembers(db, classId),
  ])
  const plan = planCertificates(results, members, pub.certificates)
  if (plan.recipients.length === 0 && plan.missingNames.length === 0) {
    throw new OperationError(results.some((result) => result.rank === undefined)
      ? 'A versão publicada não traz as posições dos projetos. Republique os resultados para emitir os certificados.'
      : 'Nenhum projeto ficou nas posições certificadas.')
  }

  let issueId = cycle.certificateIssueId ?? null
  if (!issueId) {
    checkSigner(signer)
    const chosen = checkedSigners(signers, turma)
    if (!chosen.includes(normalizeEmail(actor.email))) throw new OperationError('Quem emite também assina: inclua-se na lista de assinantes.')
    const issue = doc(collection(db, 'certificateIssues'))
    const audit = auditRef(db, classId)
    const batch = writeBatch(db)
    batch.set(issue, {
      classId,
      cycleId,
      publicationId: cycle.activePublicationId,
      version: pub.version,
      cycleTitle: cycle.title,
      className: turma.name,
      subject: turma.subject,
      course: turma.course,
      campus: turma.campus,
      year: turma.year,
      semester: turma.semester,
      startAt: cycle.startAt,
      endAt: cycle.endAt,
      scope: pub.certificates.scope,
      topN: pub.certificates.topN,
      signatures: { [actor.uid]: signatureData(actor, signer) },
      signers: chosen,
      status: 'valid',
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      revokedAt: null,
      revokedReason: null,
    })
    batch.set(audit, auditData(actor, 'certificates.issue', cycleId, issue.id, `${plan.recipients.length} certificado(s) da versão ${pub.version}`))
    batch.update(cycleRef(db, classId, cycleId), { certificateIssueId: issue.id, lastAuditId: audit.id, updatedAt: serverTimestamp() })
    await batch.commit()
    issueId = issue.id
  }

  const holders = await listHolders(db, classId, cycleId, issueId)
  const done = new Set(holders.map((holder) => `${holder.projectId}__${holder.email}`))
  const pending = plan.recipients.filter((recipient) => !done.has(`${recipient.projectId}__${recipient.email}`))
  for (const part of chunk(pending, CERTIFICATES_PER_RULES_BATCH)) {
    const batch = writeBatch(db)
    for (const recipient of part) {
      const code = generateCertificateCode()
      batch.set(certificateRef(db, code), {
        issueId,
        projectId: recipient.projectId,
        holderName: recipient.holderName,
        projectTitle: recipient.projectTitle,
        teamName: recipient.teamName,
        category: recipient.category,
        rank: recipient.rank,
        status: 'valid',
        createdAt: serverTimestamp(),
        revokedAt: null,
        revokedReason: null,
      })
      batch.set(holderRef(db, classId, cycleId, code), {
        code,
        issueId,
        projectId: recipient.projectId,
        email: recipient.email,
        holderName: recipient.holderName,
        rank: recipient.rank,
        createdAt: serverTimestamp(),
      })
    }
    await batch.commit()
  }
  return { issueId, created: pending.length, existing: plan.recipients.length - pending.length, missingNames: plan.missingNames }
}

/** Outro servidor da turma acrescenta a própria assinatura à emissão (até 3). */
const coSignCertificates = async (db: Firestore, actor: Actor, issueId: string, signer: CertificateSigner) => {
  checkSigner(signer)
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(issueRef(db, issueId))
    if (!snapshot.exists()) throw new OperationError('Emissão não encontrada.')
    const issue = snapshot.data() as CertificateIssueDoc<Timestamp>
    if (issue.status !== 'valid') throw new OperationError('Esta emissão foi revogada.')
    if (Object.hasOwn(issue.signatures, actor.uid)) throw new OperationError('Você já assinou esta emissão.')
    if (issue.signers && !issue.signers.includes(normalizeEmail(actor.email))) throw new OperationError('Você não está entre os servidores escolhidos para assinar estes certificados.')
    if (Object.keys(issue.signatures).length >= MAX_CERTIFICATE_SIGNATURES) throw new OperationError(`A emissão já tem ${MAX_CERTIFICATE_SIGNATURES} assinaturas.`)
    transaction.update(issueRef(db, issueId), {
      [`signatures.${actor.uid}`]: signatureData(actor, signer),
      updatedAt: serverTimestamp(),
    })
  })
}

/**
 * Troca os servidores que assinam (responsável da turma ou quem emitiu), com auditoria. Retirar quem
 * já assinou remove a assinatura dele dos PDFs baixados daí em diante.
 */
const updateCertificateSigners = async (db: Firestore, actor: Actor, classId: string, cycleId: string, issueId: string, signers: string[], reason: string) => {
  const [turma, issue] = await Promise.all([getClass(db, classId), getIssue(db, issueId)])
  if (!issue || issue.classId !== classId) throw new OperationError('Emissão não encontrada.')
  if (issue.status !== 'valid') throw new OperationError('Esta emissão foi revogada.')
  if (turma.ownerUid !== actor.uid && issue.createdBy !== actor.uid) throw new OperationError('Só o responsável pela turma ou quem emitiu os certificados altera os assinantes.')
  const chosen = checkedSigners(signers, turma)
  const kept = Object.fromEntries(Object.entries(issue.signatures).filter(([, signature]) => chosen.includes(normalizeEmail(signature.email))))
  const removed = Object.values(issue.signatures).filter((signature) => !chosen.includes(normalizeEmail(signature.email))).map((signature) => signature.email)
  const summary = `Assinantes: ${chosen.join(', ')}${removed.length > 0 ? `. Assinatura retirada: ${removed.join(', ')}` : ''}`
  const audit = auditRef(db, classId)
  const batch = writeBatch(db)
  batch.set(audit, auditData(actor, 'certificates.signers', cycleId, issueId, `${reason.trim() ? `${reason.trim()} — ` : ''}${summary}`.slice(0, 1000)))
  batch.update(issueRef(db, issueId), { signers: chosen, signatures: kept, signersAuditId: audit.id, updatedAt: serverTimestamp() })
  await batch.commit()
}

interface PendingSignature {
  classId: string
  className: string
  cycleId: string
  cycleTitle: string
}

/** Ciclos com certificados emitidos em que o servidor foi escolhido para assinar e ainda não assinou. */
const listPendingSignatures = async (db: Firestore, actor: Actor, classes: Array<{ id: string; name: string; status?: string }>): Promise<PendingSignature[]> => {
  const me = normalizeEmail(actor.email)
  const pending: PendingSignature[] = []
  await Promise.all(classes.filter((turma) => turma.status !== 'archived').map(async (turma) => {
    const snapshot = await getDocs(query(collection(db, 'classes', turma.id, 'cycles'), where('certificateIssueId', '!=', null)))
    for (const item of snapshot.docs) {
      const cycle = item.data() as CycleDoc<Timestamp>
      if (!cycle.certificateIssueId) continue
      const issue = await getIssue(db, cycle.certificateIssueId)
      if (!issue || issue.status !== 'valid' || !issue.signers?.includes(me)) continue
      if (Object.values(issue.signatures).some((signature) => normalizeEmail(signature.email) === me)) continue
      pending.push({ classId: turma.id, className: turma.name, cycleId: item.id, cycleTitle: cycle.title })
    }
  }))
  return pending.sort((a, b) => a.className.localeCompare(b.className, 'pt-BR') || a.cycleTitle.localeCompare(b.cycleTitle, 'pt-BR'))
}

/** Revoga a emissão inteira: todos os certificados dela passam a constar como revogados na validação. */
const revokeCertificateIssue = async (db: Firestore, actor: Actor, classId: string, cycleId: string, reason: string) => {
  if (reason.trim().length < MIN_CERTIFICATE_REASON) throw new OperationError('Justifique a revogação dos certificados.')
  const cycle = await getCycle(db, classId, cycleId)
  if (!cycle.certificateIssueId) throw new OperationError('Não há certificados emitidos neste ciclo.')
  const audit = auditRef(db, classId)
  const batch = writeBatch(db)
  revokeIssueIn(batch, db, cycle.certificateIssueId, reason.trim())
  batch.set(audit, auditData(actor, 'certificates.revoke', cycleId, cycle.certificateIssueId, reason.trim()))
  batch.update(cycleRef(db, classId, cycleId), { certificateIssueId: null, lastAuditId: audit.id, updatedAt: serverTimestamp() })
  await batch.commit()
}

/** Revoga um certificado (ex.: nome corrigido no cadastro); os demais da emissão continuam valendo. */
const revokeCertificate = async (db: Firestore, code: string, reason: string) => {
  if (reason.trim().length < MIN_CERTIFICATE_REASON) throw new OperationError('Justifique a revogação do certificado.')
  await updateDoc(certificateRef(db, code), { status: 'revoked', revokedAt: serverTimestamp(), revokedReason: reason.trim() })
}

interface CertificateEntry {
  code: string
  certificate: CertificateDoc<Timestamp>
  issue: WithId<CertificateIssueDoc<Timestamp>>
}

interface CycleCertificates {
  issue: WithId<CertificateIssueDoc<Timestamp>> | null
  items: Array<{ holder: HolderEntry; certificate: CertificateDoc<Timestamp> | null }>
}

const getIssue = async (db: Firestore, issueId: string) => {
  const snapshot = await getDoc(issueRef(db, issueId))
  return snapshot.exists() ? { ...(snapshot.data() as CertificateIssueDoc<Timestamp>), id: snapshot.id } : null
}

/** Emissão válida do ciclo e os certificados dela, para a tela do servidor. */
const listCycleCertificates = async (db: Firestore, classId: string, cycleId: string, issueId: string | null | undefined): Promise<CycleCertificates> => {
  if (!issueId) return { issue: null, items: [] }
  const [issue, holders] = await Promise.all([getIssue(db, issueId), listHolders(db, classId, cycleId, issueId)])
  const certificates = await Promise.all(holders.map((holder) => getDoc(certificateRef(db, holder.code))))
  const items = holders
    .map((holder, index) => ({ holder, certificate: certificates[index]!.exists() ? (certificates[index]!.data() as CertificateDoc<Timestamp>) : null }))
    .sort((a, b) => a.holder.rank - b.holder.rank || a.holder.holderName.localeCompare(b.holder.holderName, 'pt-BR'))
  return { issue, items }
}

/** Certificados do próprio aluno no ciclo (de qualquer emissão; a validade vem da emissão e do certificado). */
const listMyCertificates = (db: Firestore, actor: Actor, classId: string, cycleId: string): Promise<CertificateEntry[]> =>
  listStudentCertificates(db, classId, cycleId, actor.email)

/** Certificados de um aluno no ciclo: o próprio aluno lê os seus; o servidor da turma lê os de qualquer aluno (Visão do aluno). */
const listStudentCertificates = async (db: Firestore, classId: string, cycleId: string, email: string): Promise<CertificateEntry[]> => {
  const snapshot = await getDocs(query(cycleCollection(db, classId, cycleId, 'certificateHolders'), where('email', '==', normalizeEmail(email))))
  const holders = snapshot.docs.map((item) => item.data() as CertificateHolderDoc<Timestamp>)
  const issues = new Map<string, WithId<CertificateIssueDoc<Timestamp>> | null>()
  for (const issueId of new Set(holders.map((holder) => holder.issueId))) issues.set(issueId, await getIssue(db, issueId))
  const entries: CertificateEntry[] = []
  for (const holder of holders) {
    const issue = issues.get(holder.issueId)
    const certificate = await getDoc(certificateRef(db, holder.code))
    if (issue && certificate.exists()) entries.push({ code: holder.code, certificate: certificate.data() as CertificateDoc<Timestamp>, issue })
  }
  // Válidos primeiro, depois pela posição.
  return entries.sort((a, b) => Number(isCertificateValid(b)) - Number(isCertificateValid(a)) || a.certificate.rank - b.certificate.rank)
}

const isCertificateValid = (entry: Pick<CertificateEntry, 'certificate' | 'issue'>) => entry.certificate.status === 'valid' && entry.issue.status === 'valid'

/** Validação pública, sem login: o certificado pelo código e a emissão que ele cita. */
const getCertificateForValidation = async (db: Firestore, code: string): Promise<CertificateEntry | null> => {
  if (!isCertificateCode(code)) return null
  const certificate = await getDoc(certificateRef(db, code))
  if (!certificate.exists()) return null
  const data = certificate.data() as CertificateDoc<Timestamp>
  const issue = await getIssue(db, data.issueId)
  return issue ? { code, certificate: data, issue } : null
}

// ---------------------------------------------------------------- Modelos

const listTemplates = async (db: Firestore, actor: Actor) => {
  const snapshot = await getDocs(query(collection(db, 'evaluationTemplates'), where('ownerUid', '==', actor.uid)))
  return snapshot.docs.map((item) => withId<TemplateDoc<Timestamp>>(item))
}

const saveTemplate = async (db: Firestore, actor: Actor, input: { name: string; criteria: Criterion[]; rubric: RubricBand[]; settings: CycleSettings }) => {
  const ref = doc(collection(db, 'evaluationTemplates'))
  await setDoc(ref, { ownerUid: actor.uid, ...input, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
  return ref.id
}

const deleteTemplate = async (db: Firestore, templateId: string) => {
  const batch = writeBatch(db)
  batch.delete(doc(db, 'evaluationTemplates', templateId))
  await batch.commit()
}

export {
  releaseRef,
  reviewInputFrom,
  OperationError,
  ensureProfile,
  createClass,
  updateClass,
  listOwnClasses,
  isClassOwner,
  setClassEditors,
  leaveClass,
  getClass,
  listMembers,
  importMembers,
  setMemberStatus,
  duplicateClass,
  isClassListed,
  setClassListed,
  listClassDirectory,
  listMyJoinRequests,
  requestToJoin,
  cancelJoinRequest,
  listJoinRequests,
  countPendingJoinRequests,
  approveJoinRequests,
  rejectJoinRequests,
  createCycle,
  updateCycleConfig,
  getCycle,
  clearCycleIdentifiers,
  backfillProjectCopies,
  listCycles,
  listProjects,
  listStudentProjects,
  saveProject,
  deleteProject,
  importProjects,
  duplicateCycle,
  openCycle,
  planCycleOpening,
  startEditing,
  cancelOpening,
  extendDeadline,
  closeCycle,
  reopenCycle,
  archiveCycle,
  changeVisibility,
  relaxRequirement,
  setProjectRelease,
  releaseAllProjects,
  listAssignments,
  listParticipants,
  listEvaluations,
  waiveAssignment,
  waiveStudents,
  listMyClasses,
  listMyAssignments,
  listMyEvaluations,
  saveEvaluation,
  listPublicEvaluations,
  loadPublicCycle,
  savePublicEvaluation,
  publicEvaluationId,
  loadReviewInput,
  calculateReview,
  getReview,
  listModeration,
  moderateEvaluation,
  listStaffGrades,
  saveStaffGrade,
  publishResults,
  revokePublication,
  listPublications,
  listAuditLogs,
  loadPublishedResults,
  listTemplates,
  saveTemplate,
  deleteTemplate,
  issueCertificates,
  coSignCertificates,
  revokeCertificateIssue,
  revokeCertificate,
  listCycleCertificates,
  listMyCertificates,
  listStudentCertificates,
  updateCertificateSigners,
  listPendingSignatures,
  isCertificateValid,
  getCertificateForValidation,
}
export type { CertificateSigner, IssueOutcome, CertificateEntry, CycleCertificates, PendingSignature, VisibilityInput, Actor, WithId, ProjectImportItem, ClassInput, CycleConfigInput, ProjectInput, EvaluationInput, ImportSummary }
