import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import type { Timestamp } from 'firebase/firestore'
import { type CycleDoc, PHASE_LABELS, type ProjectDoc, derivePhase, pendingCount } from '@avaliaif/shared'
import { db } from '../../config/firebase.ts'
import { useAsync } from '../../hooks/useAsync.ts'
import { type WithId, backfillProjectCopies, clearCycleIdentifiers, getCycle } from '../../services/operations.ts'
import { getClassCached, listMembersCached, staffCycleReads } from '../../services/cachedReads.ts'
import { PageHeader } from '../../components/layout/Shell.tsx'
import { Alert, Badge, HelpButton, Spinner, Stat, Tabs } from '../../components/ui/index.tsx'
import { ajudaCiclo } from '../../help/ciclo.ts'
import { formatDateTime, formatPercent, phaseTone } from '../../utils/format.ts'
import ConfigTab from './cycle/ConfigTab.tsx'
import ProjectsTab from './cycle/ProjectsTab.tsx'
import ParticipationTab from './cycle/ParticipationTab.tsx'
import EvaluationsTab from './cycle/EvaluationsTab.tsx'
import ResultsTab from './cycle/ResultsTab.tsx'
import PublicationTab from './cycle/PublicationTab.tsx'
import ReportsTab from './cycle/ReportsTab.tsx'
import AuditTab from './cycle/AuditTab.tsx'
import StudentViewTab from './cycle/StudentViewTab.tsx'
import type { CycleContext } from './cycle/types.ts'
import { CYCLE_TABS, cyclePath, useRouteTab } from '../../utils/routes.ts'
import { readViewAs, storeViewAs } from '../../utils/viewAs.ts'

/** Ciclos (e situações) já conferidos nesta aba: a manutenção abaixo lê as cópias dos projetos. */
const maintained = new Set<string>()

/**
 * Manutenção de ciclos antigos, uma vez por ciclo e situação em cada aba: cada visita à página não
 * relê as cópias dos projetos. Falhas são refeitas na próxima visita.
 */
const maintainCycle = async (classId: string, cycleId: string, cycle: CycleDoc<Timestamp>, projects: Array<WithId<ProjectDoc<Timestamp>>>) => {
  const key = `${classId}/${cycleId}/${cycle.status}/${projects.length}`
  if (maintained.has(key)) return
  // Ciclos antigos podem guardar e-mails de alunos em campos lidos pela turma (SEG-01).
  const cleared = await clearCycleIdentifiers(db, classId, cycleId, cycle).then(() => true, () => false)
  // Ciclos abertos antes do SEG-03 podem não ter a cópia dos projetos que a turma passou a ler.
  const copied = await backfillProjectCopies(db, classId, cycleId, cycle, projects).then(() => true, () => false)
  if (cleared && copied) maintained.add(key)
}

const CyclePage = () => {
  const { classId = '', cycleId = '' } = useParams()
  const data = useAsync(async () => {
    // Situação e contadores do ciclo vêm sempre do servidor; turma, membros e projetos, do cache.
    const [turma, cycle, projects, members] = await Promise.all([
      getClassCached(classId),
      getCycle(db, classId, cycleId),
      staffCycleReads(classId, cycleId).projects(),
      listMembersCached(classId),
    ])
    await maintainCycle(classId, cycleId, cycle, projects)
    return { turma, cycle, projects, members }
  }, [classId, cycleId])
  const { tab, invalid, pathOf, select } = useRouteTab(CYCLE_TABS, 'config', cyclePath(classId, cycleId))
  const [viewAsEmail, setViewAsEmail] = useState<string | undefined>(() => readViewAs(cycleId))

  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data) return <Alert tone="danger">{data.error ?? 'Ciclo não encontrado.'}</Alert>
  const { turma, cycle } = data.data
  const phase = derivePhase(cycle.status, cycle.counters, cycle.startAt.toMillis(), cycle.endAt.toMillis(), Date.now())
  const context: CycleContext = { classId, cycleId, ...data.data, reload: data.reload, viewAs: (email) => { setViewAsEmail(email); storeViewAs(cycleId, email); select('student-view') } }
  const opened = !['draft', 'opening'].includes(cycle.status)
  const done = cycle.counters.submitted + cycle.counters.waived
  const tabs = [
    { id: 'config', label: 'Configuração' },
    { id: 'projects', label: 'Projetos' },
    ...(opened ? [
      { id: 'participation', label: 'Participação' },
      { id: 'evaluations', label: 'Avaliações' },
      { id: 'results', label: 'Resultados' },
      { id: 'publication', label: 'Publicação' },
      { id: 'reports', label: 'Relatórios' },
      { id: 'audit', label: 'Auditoria' },
    ] : []),
    { id: 'student-view', label: 'Visão do aluno' },
  ]
  // A antiga aba "Prévia ilustrativa" virou a etapa "Prévia dos resultados" da Visão do aluno.
  if (tab === 'preview') return <Navigate to={{ pathname: pathOf('student-view'), search: '?etapa=previa' }} replace />
  // Aba inexistente ou ainda indisponível (ex.: Resultados no rascunho) volta para Configuração.
  if (invalid || !tabs.some((item) => item.id === tab)) return <Navigate to={pathOf('config')} replace />

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Minhas turmas', to: '/servidor' }, { label: turma.name, to: `/servidor/turmas/${classId}` }, { label: cycle.title }]}
        title={cycle.title}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone={phaseTone(phase)}>{PHASE_LABELS[phase]}</Badge><HelpButton topic={ajudaCiclo.fase} /> {formatDateTime(cycle.startAt)} → {formatDateTime(cycle.endAt)}</span>}
      />
      {opened && (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Avaliações esperadas" value={cycle.counters.expected} help={ajudaCiclo.avaliacoesEsperadas} />
          <Stat label="Recebidas" help={ajudaCiclo.recebidas} value={cycle.counters.submitted} hint={cycle.counters.waived ? `${cycle.counters.waived} dispensadas` : undefined} tone="success" />
          <Stat label="Pendentes" help={ajudaCiclo.pendentes} value={pendingCount(cycle.counters)} tone={pendingCount(cycle.counters) ? 'pending' : 'success'} />
          <Stat label="Conclusão geral" help={ajudaCiclo.conclusao} value={formatPercent(cycle.counters.expected ? (done / cycle.counters.expected) * 100 : 0)} />
        </div>
      )}
      <Tabs items={tabs} active={tab} onChange={(id) => select(id as keyof typeof CYCLE_TABS)} />
      <div className="mt-6">
        {tab === 'config' && <ConfigTab context={context} />}
        {tab === 'projects' && <ProjectsTab context={context} />}
        {opened && tab === 'participation' && <ParticipationTab context={context} />}
        {opened && tab === 'evaluations' && <EvaluationsTab context={context} />}
        {opened && tab === 'results' && <ResultsTab context={context} />}
        {opened && tab === 'publication' && <PublicationTab context={context} />}
        {opened && tab === 'reports' && <ReportsTab context={context} />}
        {opened && tab === 'audit' && <AuditTab context={context} />}
        {tab === 'student-view' && <StudentViewTab context={context} initialEmail={viewAsEmail} onSelect={(email) => { setViewAsEmail(email); storeViewAs(cycleId, email) }} />}
      </div>
    </>
  )
}

export default CyclePage
