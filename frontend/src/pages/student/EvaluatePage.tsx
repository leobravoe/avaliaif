import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, ExternalLink } from 'lucide-react'
import type { Timestamp } from 'firebase/firestore'
import { type CycleDoc, type Feedback, type Scores, MAX_FEEDBACK_LENGTH, assignmentIdFor, formatScore, isProjectReleased, weightedScore, withDefaultDescriptions, projectCategory } from '@avaliaif/shared'
import { db } from '../../config/firebase.ts'
import { useActor } from '../../contexts/AuthContext.tsx'
import { useAction, useAsync } from '../../hooks/useAsync.ts'
import { useLiveCycle } from '../../hooks/useLiveCycle.ts'
import { publicEvaluationId, saveEvaluation, savePublicEvaluation } from '../../services/operations.ts'
import { loadPublicCycleCached, publicCycleKey } from '../../services/cachedReads.ts'
import { type Crumb, PageHeader } from '../../components/layout/Shell.tsx'
import { Alert, Badge, Button, Card, Field, Fieldset, Spinner, Textarea, cx } from '../../components/ui/index.tsx'
import { ajudaAluno } from '../../help/aluno.ts'
import { ScoreInput } from '../../components/score/ScoreInput.tsx'
import { formatDateTime } from '../../utils/format.ts'
import { useStudentCycle } from './StudentCyclePage.tsx'
import { type LocalDraft, readLocal, writeLocal } from '../../utils/localDraft.ts'

interface ProjectInfo {
  title: string
  teamName: string
  category?: string
  /** Nomes dos integrantes; cópias públicas antigas podem não ter. */
  memberNames?: string[]
  description: string
  imageUrl: string
  repositoryUrl: string
  applicationUrl: string
  videoUrl: string
  instructions: string
}

interface SavedEvaluation {
  status: 'draft' | 'submitted'
  scores: Scores
  feedback: Feedback
  revision: number
  updatedAt: Timestamp
}

interface EvaluationScreenProps {
  storageId: string
  cycle: CycleDoc<Timestamp>
  project: ProjectInfo
  evaluation: SavedEvaluation | undefined
  crumbs: Crumb[]
  /** Público geral: voto sempre enviado, sem rascunho no servidor. */
  allowDraft: boolean
  note?: string
  save: (input: { scores: Scores; feedback: Feedback; submit: boolean }) => Promise<void>
  afterSubmit: () => void
  reload: () => Promise<void>
  /** Visão do servidor: mostra as respostas do aluno sem permitir editar nem guardar nada no navegador. */
  readOnly?: boolean
  /** Projeto liberado para avaliação (liberação por projeto); falso bloqueia o formulário. */
  released?: boolean
  /** A atualização automática da liberação falhou. */
  liveError?: boolean
  /**
   * Chaves do cache de leituras que a gravação torna velhas. Ausente, gravar esvazia o cache todo.
   * Na avaliação da turma é vazia: turma, projetos e atribuições não mudam, e o ciclo e as avaliações
   * nunca ficam no cache.
   */
  invalidates?: string[]
}

/** Formulário de avaliação comum à turma (atribuições) e ao público geral (votos opcionais). */
const EvaluationScreen = ({ storageId, cycle, project, evaluation, crumbs, allowDraft, note, save, afterSubmit, reload, readOnly = false, released = true, liveError = false, invalidates }: EvaluationScreenProps) => {
  const action = useAction()
  const [form, setForm] = useState<LocalDraft | null>(null)
  const [dirty, setDirty] = useState(false)
  const [serverSavedAt, setServerSavedAt] = useState<number | null>(null)
  const [showProject, setShowProject] = useState(false)
  /** Tentativa de envio que o servidor não confirmou; as respostas ficaram neste navegador. */
  const [pendingSince, setPendingSince] = useState<number | null>(null)

  useEffect(() => {
    if (form) return
    const local = readOnly ? null : readLocal(storageId)
    const serverTime = evaluation?.updatedAt?.toMillis() ?? 0
    if (local && local.savedAt > serverTime) {
      setForm(local)
      setDirty(true)
      setPendingSince(local.pendingSubmitAt ?? null)
    } else {
      setForm({
        scores: Object.fromEntries(Object.entries(evaluation?.scores ?? {}).map(([key, value]) => [key, String(value)])),
        strengths: evaluation?.feedback.strengths ?? '',
        improvements: evaluation?.feedback.improvements ?? '',
        savedAt: serverTime,
      })
    }
    setServerSavedAt(serverTime || null)
  }, [evaluation, storageId, form, readOnly])

  // Cópia no navegador com atraso: não grava a cada passo do arraste.
  useEffect(() => {
    if (!form || !dirty || readOnly) return
    const timer = setTimeout(() => writeLocal(storageId, { ...form, savedAt: Date.now(), pendingSubmitAt: pendingSince ?? undefined }), 500)
    return () => clearTimeout(timer)
  }, [form, dirty, storageId, readOnly, pendingSince])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // Callback estável: cada critério só é redesenhado quando o próprio valor muda.
  const changeScore = useCallback((criterionId: string, raw: string) => {
    setForm((current) => (current ? { ...current, scores: { ...current.scores, [criterionId]: raw } } : current))
    setDirty(true)
  }, [])

  const parsed = useMemo(() => {
    if (!form) return { scores: {} as Record<string, number>, errors: {} as Record<string, string> }
    const scores: Record<string, number> = {}
    const errors: Record<string, string> = {}
    for (const criterion of cycle.criteria) {
      const raw = (form.scores[criterion.id] ?? '').replace(',', '.').trim()
      if (raw === '') continue
      const value = Number(raw)
      if (!Number.isFinite(value) || value < 0 || value > criterion.maxScore) errors[criterion.id] = `Informe um valor entre 0 e ${criterion.maxScore}.`
      else scores[criterion.id] = value
    }
    return { scores, errors }
  }, [form, cycle])

  const criteria = useMemo(() => withDefaultDescriptions(cycle.criteria), [cycle.criteria])

  if (!form) return <Spinner />

  const now = Date.now()
  const windowOpen = cycle.status === 'open' && now >= cycle.startAt.toMillis() && now < cycle.endAt.toMillis()
  const submitted = evaluation?.status === 'submitted'
  const editable = !readOnly && windowOpen && released && (!submitted || cycle.settings.allowEvaluationEditing)
  const answered = cycle.criteria.filter((criterion) => criterion.id in parsed.scores).length
  const complete = answered === cycle.criteria.length
  const hasErrors = Object.keys(parsed.errors).length > 0
  const feedbackMissing = (cycle.settings.requirePositiveFeedback && !form.strengths.trim()) || (cycle.settings.requireImprovementFeedback && !form.improvements.trim())
  const preview = complete ? weightedScore(parsed.scores, cycle.criteria, cycle.settings.scoreScale) : null
  const update = (patch: Partial<LocalDraft>) => { setForm({ ...form, ...patch }); setDirty(true) }
  const status = hasErrors
    ? 'Corrija as notas fora do intervalo.'
    : !complete ? `Faltam ${cycle.criteria.length - answered} critério(s).`
    : feedbackMissing ? 'Preencha os comentários obrigatórios.'
    : dirty ? 'Alterações guardadas neste navegador; envie para salvar no servidor.'
    : serverSavedAt ? `Salvo no servidor em ${new Date(serverSavedAt).toLocaleString('pt-BR')}.`
    : 'Pronto para enviar.'

  const persist = async (submit: boolean) => {
    const saved = await action.run(submit ? 'submit' : 'draft', async () => {
      await save({
        scores: parsed.scores,
        feedback: { strengths: cycle.settings.allowComments ? form.strengths : '', improvements: cycle.settings.allowComments ? form.improvements : '' },
        submit,
      })
      writeLocal(storageId, null)
      setDirty(false)
      setPendingSince(null)
      setServerSavedAt(Date.now())
      // Depois do envio a tela sai para o painel, que lê o que precisa; reler aqui seria desperdício.
      if (submit) afterSubmit()
      else await reload()
    }, submit ? 'Avaliação enviada.' : 'Rascunho salvo no servidor. Ele ainda não conta como avaliação concluída.', { invalidate: invalidates })
    // Envio sem confirmação: a cópia local passa a lembrar a tentativa, mesmo se a aba for fechada.
    if (!saved && submit && !readOnly) {
      const at = Date.now()
      writeLocal(storageId, { ...form, savedAt: at, pendingSubmitAt: at })
      setPendingSince(at)
      setDirty(true)
    }
  }

  const links = ([['Repositório', project.repositoryUrl], ['Aplicação', project.applicationUrl], ['Vídeo de apresentação', project.videoUrl]] as const).filter(([, url]) => url)
  const memberNames = (project.memberNames ?? []).filter(Boolean)

  return (
    <>
      <PageHeader
        crumbs={crumbs}
        title={project.title}
        subtitle={
          <span className="flex flex-col gap-1">
            <span className="flex flex-wrap items-center gap-2">{project.teamName} <Badge tone="info">{projectCategory(project)}</Badge> <Badge tone={submitted ? 'success' : evaluation ? 'pending' : 'neutral'}>{submitted ? `Enviada (revisão ${evaluation!.revision})` : evaluation ? 'Rascunho' : 'Não iniciada'}</Badge></span>
            {memberNames.length > 0 && <span className="text-sm text-slate-600"><span className="font-medium">Integrantes:</span> {memberNames.join(', ')}</span>}
          </span>
        }
      />
      {note && <div className="mb-6"><Alert tone="info">{note}</Alert></div>}
      {pendingSince !== null && editable && (
        <div className="mb-6">
          <Alert tone="pending" title="Envio não concluído">
            Você tentou enviar esta avaliação em {new Date(pendingSince).toLocaleString('pt-BR')}, mas o servidor não confirmou. As respostas estão guardadas neste navegador.{' '}
            <button type="button" className="font-semibold underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-60" disabled={action.busy !== null || !complete || hasErrors || feedbackMissing} onClick={() => void persist(true)}>Enviar agora</button>
          </Alert>
        </div>
      )}
      {!windowOpen && <div className="mb-6"><Alert tone="info">{cycle.status === 'editing' ? 'As avaliações estão pausadas enquanto o servidor ajusta o ciclo. O que você salvou está preservado; volte quando ele reabrir.' : cycle.status === 'open' && now < cycle.startAt.toMillis() ? `As avaliações abrem em ${formatDateTime(cycle.startAt)}.` : 'O período de avaliação está fechado. Você pode apenas consultar sua resposta.'}</Alert></div>}
      {windowOpen && !released && <div className="mb-6"><Alert tone="pending" title="Aguardando a apresentação">Este projeto ainda não foi liberado para avaliação. Assista à apresentação da equipe: o servidor libera a avaliação logo depois. {readOnly ? '' : liveError ? 'Atualize a página depois da liberação.' : 'O formulário é liberado aqui sozinho, sem recarregar a página.'}</Alert></div>}
      {windowOpen && released && submitted && !cycle.settings.allowEvaluationEditing && <div className="mb-6"><Alert tone="info">Este ciclo não permite editar avaliações enviadas.</Alert></div>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        {/* No celular o projeto fica recolhido para os critérios aparecerem antes; no desktop, fixo ao lado. */}
        <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6">
            <button type="button" className="flex w-full items-center justify-between gap-2 text-left lg:pointer-events-none" aria-expanded={showProject} onClick={() => setShowProject(!showProject)}>
              <h2 className="text-lg font-semibold">Sobre o projeto</h2>
              <ChevronDown className={cx('size-5 text-slate-500 transition-transform lg:hidden', showProject && 'rotate-180')} aria-hidden />
            </button>
            <div className={cx('mt-3', showProject ? 'block' : 'hidden lg:block')}>
              {project.imageUrl && <img src={project.imageUrl} alt="" className="mb-3 max-h-48 w-full rounded-lg object-cover" referrerPolicy="no-referrer" />}
              {project.description && <p className="whitespace-pre-wrap text-sm">{project.description}</p>}
              {project.instructions && <><h3 className="mt-3 text-sm font-semibold">Instruções</h3><p className="whitespace-pre-wrap text-sm">{project.instructions}</p></>}
              {links.length > 0 && (
                <div className="mt-3 flex flex-col gap-1 text-sm">
                  {links.map(([label, url]) => (
                    <a key={label} className="inline-flex items-center gap-1 text-brand-700 hover:underline" href={url} target="_blank" rel="noreferrer">{label} <ExternalLink className="size-3" aria-hidden /></a>
                  ))}
                </div>
              )}
            </div>
          </section>
        </aside>
        <form onSubmit={(event) => { event.preventDefault(); void persist(true) }} className="min-w-0 space-y-6">
          <Card title="Notas por critério" help={ajudaAluno.notasPorCriterio} helpNote={!allowDraft ? undefined : cycle.settings.allowEvaluationEditing ? 'Neste ciclo, uma avaliação enviada pode ser alterada até o prazo.' : 'Neste ciclo, o envio é definitivo: confira as notas antes de enviar.'}>
            <p className="-mt-2 mb-4 text-sm text-slate-600">Arraste o marcador, toque no trilho, use − e + ou digite a nota.</p>
            <div className="space-y-4">
              {criteria.map((criterion) => (
                <ScoreInput
                  key={criterion.id}
                  criterion={criterion}
                  raw={form.scores[criterion.id] ?? ''}
                  value={parsed.scores[criterion.id]}
                  error={parsed.errors[criterion.id]}
                  scale={cycle.settings.scoreScale}
                  rubric={cycle.rubric}
                  disabled={!editable}
                  onChange={changeScore}
                />
              ))}
            </div>
          </Card>
          {cycle.settings.allowComments && (
            <Card title="Feedback para a equipe" help={ajudaAluno.feedback}>
              <p className="mb-3 text-sm text-slate-600">Os comentários são divulgados sem identificar você. Seja respeitoso e específico.</p>
              <Fieldset disabled={!editable} className="space-y-4">
                <Field label={`Pontos positivos${cycle.settings.requirePositiveFeedback ? ' *' : ''}`} hint={`${form.strengths.length}/${MAX_FEEDBACK_LENGTH}`}>
                  {(id, d) => <Textarea id={id} aria-describedby={d} rows={4} maxLength={MAX_FEEDBACK_LENGTH} value={form.strengths} onChange={(e) => update({ strengths: e.target.value })} placeholder="O que foi bem desenvolvido no projeto?" />}
                </Field>
                <Field label={`Sugestões de melhoria${cycle.settings.requireImprovementFeedback ? ' *' : ''}`} hint={`${form.improvements.length}/${MAX_FEEDBACK_LENGTH}`}>
                  {(id, d) => <Textarea id={id} aria-describedby={d} rows={4} maxLength={MAX_FEEDBACK_LENGTH} value={form.improvements} onChange={(e) => update({ improvements: e.target.value })} placeholder="O que poderia ser aperfeiçoado?" />}
                </Field>
              </Fieldset>
            </Card>
          )}
          {action.error && <Alert tone="danger" title="Não foi salvo">{action.error} Suas respostas continuam neste formulário e neste navegador.</Alert>}
          {action.notice && <Alert tone="success">{action.notice}</Alert>}
          {editable && (
            /* Barra fixa: progresso, nota estimada e ações sempre à mão, com altura constante. */
            <div className="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white/95 px-4 pt-3 shadow-[0_-4px_12px_rgb(15_23_42/0.06)] backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:px-4" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold tabular-nums">{answered}/{cycle.criteria.length} critérios · nota {formatScore(preview)}</p>
                  <p className="truncate text-xs text-slate-500" aria-live="polite">{status}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {allowDraft && !submitted && <Button variant="secondary" busy={action.busy === 'draft'} disabled={hasErrors} onClick={() => void persist(false)}>Rascunho</Button>}
                  <Button type="submit" busy={action.busy === 'submit'} disabled={!complete || hasErrors || feedbackMissing}>{submitted ? 'Salvar' : 'Enviar'}</Button>
                </div>
              </div>
            </div>
          )}
        </form>
      </div>
    </>
  )
}

/** Avaliação obrigatória de um aluno da turma. */
const EvaluatePage = () => {
  const { classId = '', cycleId = '', projectId = '' } = useParams()
  const actor = useActor()
  const navigate = useNavigate()
  const data = useStudentCycle(classId, cycleId)
  const { cycle, liveError } = useLiveCycle(classId, cycleId, data.data?.cycle)
  const assignmentId = assignmentIdFor(projectId, actor.email)

  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data || !cycle) return <Alert tone="danger">{data.error ?? 'Ciclo não encontrado.'}</Alert>
  const assignment = data.data.assignments.find((item) => item.id === assignmentId)
  const evaluation = data.data.evaluations.find((item) => item.id === assignmentId)
  const project = data.data.projects.find((item) => item.id === projectId)
  if (!project || !assignment || assignment.status !== 'pending') {
    return <Alert tone="danger" title="Avaliação indisponível">Este projeto não está entre as suas avaliações obrigatórias neste ciclo (ou a avaliação foi dispensada). <Link className="underline" to={`/aluno/turmas/${classId}/ciclos/${cycleId}`}>Voltar ao painel</Link></Alert>
  }
  return (
    <EvaluationScreen
      storageId={assignmentId}
      cycle={cycle}
      project={project}
      evaluation={evaluation}
      crumbs={[{ label: 'Minhas turmas', to: '/aluno' }, { label: cycle.title, to: `/aluno/turmas/${classId}/ciclos/${cycleId}` }, { label: project.title }]}
      allowDraft
      released={isProjectReleased(cycle, projectId)}
      liveError={liveError}
      save={(input) => saveEvaluation(db, actor, classId, cycleId, assignmentId, input)}
      afterSubmit={() => navigate(`/aluno/turmas/${classId}/ciclos/${cycleId}`)}
      reload={data.refresh}
      invalidates={[]}
    />
  )
}

/** Voto opcional do público geral. Alunos da turma são levados à avaliação obrigatória. */
const PublicEvaluatePage = () => {
  const { classId = '', cycleId = '', projectId = '' } = useParams()
  const actor = useActor()
  const navigate = useNavigate()
  const data = useAsync(() => loadPublicCycleCached(actor, classId, cycleId), [classId, cycleId, actor.email])
  const { cycle, liveError } = useLiveCycle(classId, cycleId, data.data && !data.data.member ? data.data.cycle : undefined)
  const backTo = `/aluno/publico/${classId}/${cycleId}`

  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data) return <Alert tone="danger" title="Ciclo indisponível">{data.error ?? 'Ciclo não encontrado.'} Este link só funciona quando o servidor libera a votação para o público geral.</Alert>
  if (data.data.member) return <Navigate to={`/aluno/turmas/${classId}/ciclos/${cycleId}/avaliar/${projectId}`} replace />
  if (!cycle) return <Spinner />
  const project = data.data.projects.find((item) => item.id === projectId)
  const id = publicEvaluationId(projectId, actor.email)
  const evaluation = data.data.evaluations.find((item) => item.id === id)
  if (!project) return <Alert tone="danger" title="Projeto não encontrado">Este projeto não está disponível para votação. <Link className="underline" to={backTo}>Ver os projetos</Link></Alert>
  return (
    <EvaluationScreen
      storageId={id}
      cycle={cycle}
      project={project}
      evaluation={evaluation}
      crumbs={[{ label: cycle.title, to: backTo }, { label: project.title }]}
      allowDraft={false}
      released={isProjectReleased(cycle, projectId)}
      liveError={liveError}
      note="Você está avaliando como público geral. Seu voto é opcional e anônimo para a equipe. Integrantes do projeto não podem votar nele."
      save={(input) => savePublicEvaluation(db, actor, classId, cycleId, projectId, input)}
      afterSubmit={() => navigate(backTo)}
      reload={data.reload}
      invalidates={[publicCycleKey(actor, classId, cycleId)]}
    />
  )
}

export default EvaluatePage
export { PublicEvaluatePage, EvaluationScreen }
