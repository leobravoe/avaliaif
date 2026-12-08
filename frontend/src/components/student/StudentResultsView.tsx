import type { ReactNode } from 'react'
import { type Criterion, type PublishedBoardEntry, type PublishedOverview, type PublishedProjectResult, pickAudience, pickOverview } from '@avaliaif/shared'
import { useAction } from '../../hooks/useAsync.ts'
import { exportPdf } from '../../utils/exporters.ts'
import { projectReportSections } from '../../utils/projectReport.ts'
import { PageHeader } from '../layout/Shell.tsx'
import { Alert, Empty, Tabs } from '../ui/index.tsx'
import { AUDIENCE_LABELS, type AudienceFilter, AudienceSelect, PublishedResults } from '../results/ResultView.tsx'
import { ClassBoard } from '../results/ClassBoard.tsx'
import { crumbTo, type StudentNav } from './nav.tsx'
import { CertificateList } from '../certificates/CertificateList.tsx'
import type { CertificateView } from '../../certificates/view.ts'

type ResultsTab = 'mine' | 'all'

interface StudentResultsViewProps {
  turmaName: string
  cycleTitle: string
  publication: { version: number; criteria: Criterion[]; scoreScale: number }
  /** Resultados dos projetos de que o aluno é autor. */
  results: Array<PublishedProjectResult<unknown>>
  overview: PublishedOverview<unknown> | null
  board: Array<PublishedBoardEntry<unknown>>
  audience: AudienceFilter
  onAudienceChange: (value: AudienceFilter) => void
  tab: ResultsTab
  onTabChange: (tab: ResultsTab) => void
  nav: StudentNav
  /** Selo ao lado do título (ex.: "Publicado · versão 2" ou "Prévia — não publicada"). */
  badge: ReactNode
  /** Acrescentado ao subtítulo do PDF (ex.: "prévia não publicada"). */
  pdfNote?: string
  /** Certificados de colocação do aluno neste ciclo. */
  certificates?: CertificateView[]
}

/** Página de resultados como o aluno a vê: o próprio projeto e, no modo aberto, todos os projetos. */
const StudentResultsView = ({ turmaName, cycleTitle, publication, results, overview, board, audience, onAudienceChange, tab, onTabChange, nav, badge, pdfNote, certificates = [] }: StudentResultsViewProps) => {
  const action = useAction()
  const hasBoard = board.length > 0
  const hasAudiences = results.some((result) => result.byAudience) || board.some((entry) => entry.byAudience) || Boolean(overview?.byAudience)
  const activeTab: ResultsTab = hasBoard ? tab : 'mine'

  return (
    <>
      <PageHeader
        crumbs={[crumbTo(nav, 'Minhas turmas', { screen: 'home' }), crumbTo(nav, cycleTitle, { screen: 'cycle' }), { label: 'Resultados' }]}
        title={hasBoard ? 'Resultados da turma' : 'Meus resultados'}
        subtitle={<>{cycleTitle} — {turmaName} {badge}</>}
      />
      {hasBoard && (
        <div className="mb-4">
          <Alert tone="info">Neste ciclo, os resultados de todos os projetos estão abertos à turma. Quem avaliou nunca é identificado.</Alert>
        </div>
      )}
      <div className="space-y-6">
        {hasAudiences && <AudienceSelect value={audience} onChange={onAudienceChange} />}
        {hasBoard && <Tabs items={[{ id: 'mine', label: 'Meu projeto' }, { id: 'all', label: 'Todos os projetos' }]} active={activeTab} onChange={(id) => onTabChange(id as ResultsTab)} />}
        {activeTab === 'mine' && (
          <>
            <CertificateList certificates={certificates} />
            {results.length === 0 && <Empty title="Nenhum resultado para você">Você não integra nenhum projeto avaliado neste ciclo.{hasBoard ? ' Veja os resultados da turma em "Todos os projetos".' : ''}</Empty>}
            <PublishedResults
              results={results}
              overview={overview}
              criteria={publication.criteria}
              scale={publication.scoreScale}
              audience={audience}
              onAudienceChange={onAudienceChange}
              downloading={action.busy}
              onDownloadPdf={(result, chosen) => void action.run(result.projectId, () =>
                exportPdf(
                  result.projectTitle,
                  `${cycleTitle} · ${turmaName} · publicação v${publication.version}${chosen === 'all' ? '' : ` · ${AUDIENCE_LABELS[chosen]}`}${pdfNote ? ` · ${pdfNote}` : ''}`,
                  projectReportSections({ ...result, ...pickAudience(result, chosen) }, pickOverview(overview, chosen), publication.criteria, publication.scoreScale, []),
                  `${result.projectTitle}-resultado`,
                ))}
            />
          </>
        )}
        {activeTab === 'all' && (
          <ClassBoard
            entries={board}
            ownProjectIds={results.map((result) => result.projectId)}
            criteria={publication.criteria}
            scale={publication.scoreScale}
            overview={pickOverview(overview, audience)}
            audience={audience}
          />
        )}
      </div>
      {action.error && <div className="mt-4"><Alert tone="danger">{action.error}</Alert></div>}
    </>
  )
}

export { StudentResultsView }
export type { ResultsTab }
