import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { STUDENT_VISIBLE_CYCLE_STATUSES, certificateSettingsOf, isProjectReleased, normalizeEmail, planOpening, resultsForStudent } from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useAuth } from '../../../contexts/AuthContext.tsx'
import { useAsync } from '../../../hooks/useAsync.ts'
import { certificateView, previewCertificateViews } from '../../../certificates/view.ts'
import { getClass, getCycle, listAssignments, listEvaluations, listMembers, listProjects, listStudentCertificates, loadPublishedResults } from '../../../services/operations.ts'
import { PageHeader } from '../../../components/layout/Shell.tsx'
import { Alert, Badge, Empty, Spinner } from '../../../components/ui/index.tsx'
import { StudentHomeView } from '../../../components/student/StudentHomeView.tsx'
import { StudentCycleView } from '../../../components/student/StudentCycleView.tsx'
import { StudentResultsView, type ResultsTab } from '../../../components/student/StudentResultsView.tsx'
import { crumbTo, type StudentNav, type StudentTarget } from '../../../components/student/nav.tsx'
import { EvaluationScreen } from '../../student/EvaluatePage.tsx'
import { useAudienceParam, useQueryParam } from '../../../utils/routes.ts'
import { readViewAs } from '../../../utils/viewAs.ts'
import { VISIBILITY_LABELS, usePreviewData, usePreviewOptions } from './previewData.ts'
import type { CycleContext } from './types.ts'

/** Etapas da visão do aluno: avaliando, resultados publicados ou prévia dos resultados. */
type Stage = 'avaliacao' | 'publicado' | 'previa'
const STAGES: Stage[] = ['avaliacao', 'publicado', 'previa']

const hasPublication = (cycle: CycleContext['cycle']) => Boolean(cycle.activePublicationId) && ['published', 'archived'].includes(cycle.status)

/** Etapa lida da URL (?etapa=…); sem ela, resultados publicados se houver, senão a avaliação. */
const useStage = (cycle: CycleContext['cycle']): [Stage, (stage: Stage) => void] => {
  const [raw, set] = useQueryParam('etapa')
  const fallback: Stage = hasPublication(cycle) ? 'publicado' : 'avaliacao'
  const stage = STAGES.includes(raw as Stage) && !(raw === 'publicado' && !hasPublication(cycle)) ? (raw as Stage) : fallback
  return [stage, (next) => set(next)]
}

/** Aba dos resultados na URL (?aba=todos); a rota da página já é usada pela aba do ciclo. */
const useResultsTab = (): [ResultsTab, (tab: ResultsTab) => void] => {
  const [raw, set] = useQueryParam('aba')
  return [raw === 'todos' ? 'all' : 'mine', (tab) => set(tab === 'all' ? 'todos' : null)]
}

type ScreenContext = Pick<CycleContext, 'classId' | 'cycleId' | 'turma' | 'cycle' | 'projects' | 'members'>

/**
 * A tela do aluno escolhido, montada com os mesmos componentes do site do aluno e navegável como
 * ele navega (início, ciclo, avaliação, resultados), mas sem sair da página do servidor e sem
 * gravar nada. Usada na aba "Visão do aluno" e, no modo celular, dentro de um iframe.
 */
const StudentScreen = ({ context, email }: { context: ScreenContext; email: string }) => {
  const { classId, cycleId, turma, cycle, projects, members } = context
  const [stage, setStage] = useStage(cycle)
  const [tab, setTab] = useResultsTab()
  const [audience, setAudience] = useAudienceParam()
  const { options } = usePreviewOptions(cycle)
  const [screen, setScreen] = useState<StudentTarget>(stage === 'avaliacao' ? { screen: 'cycle' } : { screen: 'results' })
  // Trocar de etapa leva à tela correspondente.
  useEffect(() => { setScreen(stage === 'avaliacao' ? { screen: 'cycle' } : { screen: 'results' }) }, [stage, email])
  const opened = !['draft', 'opening'].includes(cycle.status)
  const visible = (STUDENT_VISIBLE_CYCLE_STATUSES as readonly string[]).includes(cycle.status)
  const nav: StudentNav = (target) => ({ onClick: () => setScreen(target) })
  const person = members.find((member) => member.email === email)

  const work = useAsync(async () => {
    if (!opened) {
      const plan = planOpening(members.filter((member) => member.status === 'active'), projects, cycle.settings.allowSelfEvaluation)
      return {
        assignments: plan.assignments.filter((item) => item.participantEmail === email).map((item) => ({ id: item.id, projectId: item.projectId, status: 'pending' as const })),
        evaluations: [] as Awaited<ReturnType<typeof listEvaluations>>,
      }
    }
    const [assignments, evaluations] = await Promise.all([listAssignments(db, classId, cycleId), listEvaluations(db, classId, cycleId)])
    const mine = assignments.filter((item) => item.participantEmail === email)
    const ids = new Set(mine.map((item) => item.id))
    return { assignments: mine.map((item) => ({ id: item.id, projectId: item.projectId, status: item.status })), evaluations: evaluations.filter((item) => ids.has(item.id)) }
  }, [opened, classId, cycleId, email, members, projects, cycle.settings.allowSelfEvaluation])
  const published = useAsync(
    async () => (hasPublication(cycle) ? loadPublishedResults(db, null, classId, cycleId, cycle.activePublicationId!) : null),
    [classId, cycleId, cycle.activePublicationId, cycle.status],
  )
  const preview = usePreviewData(context, options, stage === 'previa')
  const { user } = useAuth()
  // Certificados: os emitidos para este aluno, na etapa publicada; os que ele receberia, na prévia.
  const issued = useAsync(
    async () => (stage === 'publicado' && hasPublication(cycle) ? (await listStudentCertificates(db, classId, cycleId, email)).map(certificateView) : []),
    [stage, classId, cycleId, email, cycle.certificateIssueId, cycle.status],
  )
  const simulated = useMemo(() => {
    if (stage !== 'previa' || !preview.preview) return []
    return previewCertificateViews({
      results: preview.preview.results,
      members,
      settings: certificateSettingsOf(cycle.settings),
      email,
      version: cycle.publicationVersion + 1,
      cycle: { title: cycle.title, startAt: cycle.startAt.toDate(), endAt: cycle.endAt.toDate() },
      turma,
      signer: { name: user?.displayName?.trim() || 'Servidor responsável', role: 'Cargo informado na emissão' },
    })
  }, [stage, preview.preview, members, cycle, email, turma, user])

  const chrome = (content: React.ReactNode) => (
    <div className="min-h-full bg-slate-50">
      {/* Barra superior igual à do aluno; "Sair" só ilustra. */}
      <div className="border-b border-brand-800 bg-brand-700 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <span className="flex items-center gap-2 text-lg font-bold"><span aria-hidden className="grid size-8 place-items-center rounded-lg bg-white/15">✓</span>AvaliaIF</span>
          <span className="flex items-center gap-3 text-sm">
            <span className="hidden text-right sm:block">
              <span className="block font-medium">{person?.name || email}</span>
              <span className="block text-xs text-brand-100">Aluno · {email}</span>
            </span>
            <span className="flex items-center gap-1 rounded-lg px-2 py-1.5 opacity-80"><LogOut className="size-4" aria-hidden /> Sair</span>
          </span>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 py-6">{content}</div>
    </div>
  )

  if (screen.screen === 'home') {
    return chrome(<StudentHomeView email={email} classes={[{ turma: { ...turma, id: classId }, cycles: visible ? [{ ...cycle, id: cycleId }] : [], nav: () => nav }]} />)
  }

  if (screen.screen === 'evaluate') {
    const assignment = work.data?.assignments.find((item) => item.projectId === screen.projectId)
    const evaluation = work.data?.evaluations.find((item) => item.id === assignment?.id)
    const project = projects.find((item) => item.id === screen.projectId)
    if (!project) return chrome(<Alert tone="danger">Projeto não encontrado.</Alert>)
    return chrome(
      <EvaluationScreen
        key={`${email}-${screen.projectId}`}
        storageId={`visao-servidor-${assignment?.id ?? screen.projectId}`}
        cycle={cycle}
        project={project}
        evaluation={evaluation}
        crumbs={[crumbTo(nav, 'Minhas turmas', { screen: 'home' }), crumbTo(nav, cycle.title, { screen: 'cycle' }), { label: project.title }]}
        allowDraft
        readOnly
        released={isProjectReleased(cycle, project.id)}
        note={evaluation ? `Visão do servidor: respostas atuais do aluno (${evaluation.status === 'submitted' ? 'enviadas' : 'rascunho'}), sem edição.` : 'Visão do servidor: formulário sem edição. O aluno ainda não respondeu.'}
        save={async () => undefined}
        afterSubmit={() => undefined}
        reload={async () => undefined}
      />,
    )
  }

  if (screen.screen === 'cycle') {
    if (work.loading && !work.data) return chrome(<Spinner />)
    if (work.error || !work.data) return chrome(<Alert tone="danger">{work.error}</Alert>)
    return chrome(
      <>
        {!visible && (
          <div className="mb-6"><Alert tone="pending" title="O aluno ainda não vê este ciclo">Ele aparece para o aluno depois que você abrir as avaliações. Abaixo, as avaliações que ele vai receber.</Alert></div>
        )}
        {/* Como o aluno vê: a cópia dos projetos, sem e-mail no lugar de nome (SEG-03). */}
        <StudentCycleView
          turma={turma}
          cycle={cycle}
          projects={projects.map((project) => ({ ...project, memberNames: project.memberNames.filter((name) => name && !name.includes('@')) }))}
          ownProjectIds={projects.filter((project) => project.memberEmails.includes(normalizeEmail(email))).map((project) => project.id)}
          assignments={work.data.assignments}
          evaluations={work.data.evaluations}
          nav={nav}
        />
      </>,
    )
  }

  // Resultados: prévia calculada em memória ou a publicação ativa, sempre recortada para este aluno.
  if (stage === 'previa') {
    if (preview.error) return chrome(<Alert tone="danger">{preview.error}</Alert>)
    if (!preview.preview) return chrome(<Spinner />)
    if (projects.length === 0) return chrome(<Alert tone="info">Cadastre projetos para ver a prévia.</Alert>)
    return chrome(
      <StudentResultsView
        turmaName={turma.name}
        cycleTitle={cycle.title}
        publication={{ version: cycle.publicationVersion + 1, criteria: cycle.criteria, scoreScale: cycle.settings.scoreScale }}
        results={resultsForStudent(preview.preview.results, email)}
        overview={preview.preview.overview}
        board={preview.preview.board}
        audience={audience}
        onAudienceChange={setAudience}
        tab={tab}
        onTabChange={setTab}
        nav={nav}
        badge={<Badge tone="pending">Prévia — não publicada · {VISIBILITY_LABELS[options.visibility]}</Badge>}
        pdfNote={options.source === 'simulated' ? 'SIMULAÇÃO — dados fictícios' : 'prévia não publicada'}
        certificates={simulated}
      />,
    )
  }
  if (published.loading && !published.data) return chrome(<Spinner />)
  if (published.error) return chrome(<Alert tone="danger">{published.error}</Alert>)
  if (!published.data) {
    return chrome(
      <>
        <PageHeader crumbs={[crumbTo(nav, 'Minhas turmas', { screen: 'home' }), crumbTo(nav, cycle.title, { screen: 'cycle' }), { label: 'Resultados' }]} title="Resultados" />
        <Empty title="Resultados ainda não publicados">As notas estarão disponíveis após a publicação pelo servidor.</Empty>
        <p className="mt-4 text-center text-sm"><button type="button" className="font-semibold text-brand-700 underline" onClick={() => setStage('previa')}>Visão do servidor: ver como ficará (prévia)</button></p>
      </>,
    )
  }
  return chrome(
    <StudentResultsView
      turmaName={turma.name}
      cycleTitle={cycle.title}
      publication={published.data.publication}
      results={resultsForStudent(published.data.results, email)}
      overview={published.data.overview}
      board={published.data.board}
      audience={audience}
      onAudienceChange={setAudience}
      tab={tab}
      onTabChange={setTab}
      nav={nav}
      badge={<Badge tone="success">Publicado · versão {published.data.publication.version}</Badge>}
      certificates={issued.data ?? []}
    />,
  )
}

/**
 * Página só com a tela do aluno, aberta num iframe com a largura de um celular: assim o layout
 * responsivo é exatamente o do celular do aluno. O aluno escolhido vem do armazenamento da sessão.
 */
const StudentScreenPage = () => {
  const { classId = '', cycleId = '' } = useParams()
  const data = useAsync(async () => {
    const [turma, cycle, projects, members] = await Promise.all([getClass(db, classId), getCycle(db, classId, cycleId), listProjects(db, classId, cycleId), listMembers(db, classId)])
    return { turma, cycle, projects, members }
  }, [classId, cycleId])
  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data) return <Alert tone="danger">{data.error ?? 'Ciclo não encontrado.'}</Alert>
  const email = readViewAs(cycleId) ?? data.data.members.find((member) => member.status === 'active')?.email ?? ''
  return <StudentScreen context={{ classId, cycleId, ...data.data }} email={email} />
}

export { StudentScreen, useStage, hasPublication }
export type { Stage }
export default StudentScreenPage
