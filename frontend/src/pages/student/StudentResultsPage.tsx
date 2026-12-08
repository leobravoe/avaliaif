import { Navigate, useParams } from 'react-router-dom'
import { db } from '../../config/firebase.ts'
import { useActor } from '../../contexts/AuthContext.tsx'
import { useAsync } from '../../hooks/useAsync.ts'
import { getClass, getCycle, listMyCertificates, loadPublishedResults } from '../../services/operations.ts'
import { certificateView } from '../../certificates/view.ts'
import { MINUTE, cachedRead } from '../../services/readCache.ts'
import { PageHeader } from '../../components/layout/Shell.tsx'
import { Alert, Badge, Empty, Spinner } from '../../components/ui/index.tsx'
import { StudentResultsView } from '../../components/student/StudentResultsView.tsx'
import { studentRoutes } from '../../components/student/nav.tsx'
import { RESULT_TABS, studentResultsPath, useAudienceParam, useRouteTab } from '../../utils/routes.ts'

const StudentResultsPage = () => {
  const { classId = '', cycleId = '' } = useParams()
  const actor = useActor()
  // Aba e público ficam na URL: o F5 mantém a mesma visão.
  const [audience, setAudience] = useAudienceParam()
  const { tab, invalid, pathOf, select } = useRouteTab(RESULT_TABS, 'mine', studentResultsPath(classId, cycleId), true)
  const data = useAsync(async () => {
    const [turma, cycle] = await Promise.all([cachedRead(`turma/${classId}`, 10 * MINUTE, () => getClass(db, classId)), getCycle(db, classId, cycleId)])
    const publicationId = cycle.activePublicationId
    if (!publicationId) return { turma, cycle, published: null }
    // Uma versão publicada não muda; o ciclo, lido a cada visita, diz qual versão está ativa.
    const published = await cachedRead(`aluno/resultados/${classId}/${cycleId}/${publicationId}/${actor.email}`, 10 * MINUTE,
      () => loadPublishedResults(db, actor, classId, cycleId, publicationId))
    // Certificados só existem quando a versão publicada os prevê; a lista muda quando o servidor emite.
    const certificates = published.publication.certificates?.enabled
      ? (await listMyCertificates(db, actor, classId, cycleId)).map(certificateView)
      : []
    return { turma, cycle, published, certificates }
  }, [classId, cycleId, actor.email])

  if (invalid) return <Navigate to={pathOf('mine')} replace />
  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data) return <Alert tone="danger">{data.error}</Alert>
  const { turma, cycle, published, certificates } = data.data
  if (!published) {
    return (
      <>
        <PageHeader crumbs={[{ label: 'Minhas turmas', to: '/aluno' }, { label: cycle.title, to: `/aluno/turmas/${classId}/ciclos/${cycleId}` }, { label: 'Resultados' }]} title="Resultados" />
        <Empty title="Resultados ainda não publicados">As notas estarão disponíveis após a publicação pelo servidor.</Empty>
      </>
    )
  }
  return (
    <StudentResultsView
      turmaName={turma.name}
      cycleTitle={cycle.title}
      publication={published.publication}
      results={published.results}
      overview={published.overview}
      board={published.board}
      audience={audience}
      onAudienceChange={setAudience}
      tab={tab}
      onTabChange={select}
      nav={studentRoutes(classId, cycleId)}
      badge={<Badge tone="success">Publicado · versão {published.publication.version}</Badge>}
      certificates={certificates}
    />
  )
}

export default StudentResultsPage
