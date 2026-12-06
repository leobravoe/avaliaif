import { useLocation } from 'react-router-dom'
import { Dices, Eye, Monitor, Smartphone } from 'lucide-react'
import { formatScore, planOpening } from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useAsync } from '../../../hooks/useAsync.ts'
import { listParticipants } from '../../../services/operations.ts'
import { ScoreBars } from '../../../components/charts/index.tsx'
import { Alert, Button, Card, Field, Select, Spinner, Stat, cx } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { useQueryParam } from '../../../utils/routes.ts'
import { storeViewAs } from '../../../utils/viewAs.ts'
import { entryHref } from '../../../routing.ts'
import { StudentScreen, hasPublication, useStage, type Stage } from './StudentScreen.tsx'
import { VISIBILITY_LABELS, type Visibility, usePreviewData, usePreviewOptions } from './previewData.ts'
import type { CycleContext } from './types.ts'

const STAGE_LABELS: Record<Stage, string> = {
  avaliacao: 'Avaliação',
  publicado: 'Resultados publicados',
  previa: 'Prévia dos resultados',
}

/** Botões lado a lado com um só selecionado. */
const Segmented = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: string; icon?: React.ReactNode; disabled?: boolean; title?: string }>; onChange: (value: T) => void }) => (
  <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-white p-0.5">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        aria-pressed={value === option.value}
        disabled={option.disabled}
        title={option.title}
        onClick={() => onChange(option.value)}
        className={cx(
          'inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40',
          value === option.value ? 'bg-brand-700 text-white' : 'text-slate-700 hover:bg-slate-100',
        )}
      >
        {option.icon}{option.label}
      </button>
    ))}
  </div>
)

/**
 * "Visão do aluno": a tela do aluno escolhido, com os mesmos componentes do site do aluno, em três
 * etapas (avaliação, resultados publicados e prévia dos resultados) e no computador ou no celular.
 */
const StudentViewTab = ({ context, initialEmail, onSelect }: { context: CycleContext; initialEmail?: string; onSelect?: (email: string) => void }) => {
  const { classId, cycleId, cycle, projects, members } = context
  const location = useLocation()
  const opened = !['draft', 'opening'].includes(cycle.status)
  const [stage, setStage] = useStage(cycle)
  const [rawDevice, setDevice] = useQueryParam('tela')
  const device = rawDevice === 'celular' ? 'phone' : 'desktop'
  const previewOptions = usePreviewOptions(cycle)
  const { options } = previewOptions
  const summary = usePreviewData(context, options, stage === 'previa')

  const people = useAsync(async () => {
    if (!opened) {
      return planOpening(members.filter((member) => member.status === 'active'), projects, cycle.settings.allowSelfEvaluation).participants
        .map((person) => ({ email: person.email, name: person.name }))
    }
    return (await listParticipants(db, classId, cycleId)).map((person) => ({ email: person.email, name: person.name }))
  }, [opened, classId, cycleId, members, projects, cycle.settings.allowSelfEvaluation])
  const chosen = people.data?.find((item) => item.email === initialEmail) ?? people.data?.[0]
  // A tela do celular (iframe) lê o aluno escolhido do armazenamento da sessão.
  if (chosen) storeViewAs(cycleId, chosen.email)

  if (people.loading && !people.data) return <Spinner />
  if (people.error) return <Alert tone="danger">{people.error}</Alert>
  if (!chosen) return <Alert tone="info">Cadastre alunos ativos e projetos para ver a tela do aluno.</Alert>

  const ownProject = projects.find((project) => project.memberEmails.includes(chosen.email))
  const phoneSrc = entryHref(`/servidor/turmas/${classId}/ciclos/${cycleId}/tela-do-aluno${location.search}`)
  const review = summary.preview?.review
  const ranked = review ? [...review.projects].sort((a, b) => (b.statistics?.average ?? -1) - (a.statistics?.average ?? -1)) : []

  return (
    <div className="space-y-6">
      <Card>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
          <Field label="Ver como" help={ajudaCiclo.visaoAluno} hint={ownProject ? `Integra "${ownProject.title}".` : 'Não integra nenhum projeto deste ciclo.'}>{(id, d) => (
            <Select id={id} aria-describedby={d} value={chosen.email} onChange={(e) => onSelect?.(e.target.value)}>
              {people.data!.map((item) => <option key={item.email} value={item.email}>{item.name || item.email} — {item.email}</option>)}
            </Select>
          )}</Field>
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-700">Tela</p>
            <Segmented label="Tela" value={device} onChange={(value) => setDevice(value === 'phone' ? 'celular' : null)} options={[
              { value: 'desktop', label: 'Computador', icon: <Monitor className="size-4" aria-hidden /> },
              { value: 'phone', label: 'Celular', icon: <Smartphone className="size-4" aria-hidden /> },
            ]} />
          </div>
        </div>
        <div className="mt-4 space-y-1">
          <p className="text-sm font-medium text-slate-700">Etapa</p>
          <Segmented label="Etapa" value={stage} onChange={setStage} options={[
            { value: 'avaliacao', label: STAGE_LABELS.avaliacao },
            { value: 'publicado', label: STAGE_LABELS.publicado, disabled: !hasPublication(cycle), title: hasPublication(cycle) ? undefined : 'Ainda não há resultados publicados.' },
            { value: 'previa', label: STAGE_LABELS.previa },
          ]} />
        </div>
        {stage === 'previa' && (
          <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Dados" help={ajudaCiclo.previaDados}>{(id) => (
              <Select id={id} value={options.source} onChange={(e) => previewOptions.setSource(e.target.value as 'simulated' | 'real')}>
                <option value="simulated">Simulados</option>
                <option value="real" disabled={!previewOptions.opened}>Reais recebidos{previewOptions.opened ? '' : ' (após abrir o ciclo)'}</option>
              </Select>
            )}</Field>
            {options.source === 'simulated' && (
              <Field label="Participação simulada">{(id) => (
                <Select id={id} value={options.completion} onChange={(e) => previewOptions.setCompletion(e.target.value as '100' | '85' | '50')}>
                  <option value="100">100% das avaliações</option>
                  <option value="85">85% das avaliações</option>
                  <option value="50">50% das avaliações</option>
                </Select>
              )}</Field>
            )}
            <Field label="Testar visibilidade" help={ajudaCiclo.testarVisibilidade} hint={options.visibility === cycle.settings.resultsVisibility ? 'Configuração atual do ciclo.' : 'Apenas nesta prévia.'}>{(id, d) => (
              <Select id={id} aria-describedby={d} value={options.visibility} onChange={(e) => previewOptions.setVisibility(e.target.value as Visibility)}>
                {Object.entries(VISIBILITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            )}</Field>
            {options.source === 'simulated' && (
              <div className="flex items-end"><Button variant="secondary" icon={<Dices className="size-4" aria-hidden />} onClick={previewOptions.nextSeed}>Gerar outra simulação</Button></div>
            )}
          </div>
        )}
      </Card>

      <Alert tone={stage === 'previa' ? 'pending' : 'info'} title={stage === 'avaliacao' ? 'Somente leitura' : stage === 'publicado' ? 'Exatamente o que o aluno vê agora' : options.source === 'simulated' ? 'Simulação — dados fictícios' : 'Prévia com as avaliações recebidas até agora'}>
        {stage === 'avaliacao' && <>A tela de {chosen.name || chosen.email}{opened ? '' : ' quando o ciclo for aberto'}. Navegue como o aluno: início, ciclo e cada avaliação. Nada pode ser alterado: as regras impedem que o servidor grave avaliações.</>}
        {stage === 'publicado' && <>A publicação ativa recortada para {chosen.name || chosen.email}: o resultado do projeto dele e, conforme a visibilidade, a média da turma e os demais projetos. Quem avaliou nunca aparece.</>}
        {stage === 'previa' && <>Calculada em memória com o mesmo código da publicação, como o aluno a verá. Nada é gravado nem mostrado aos alunos.{options.source === 'simulated' ? ' As notas e comentários são gerados só para ilustrar.' : ''}</>}
      </Alert>

      <section aria-label={`Tela do aluno ${chosen.name || chosen.email}`}>
        <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-sky-800"><Eye className="size-4" aria-hidden /> Tela de {chosen.name || chosen.email} · {STAGE_LABELS[stage]}</p>
        {device === 'desktop' ? (
          <div className="overflow-hidden rounded-2xl border-4 border-slate-300 shadow-sm">
            <StudentScreen key={chosen.email} context={context} email={chosen.email} />
          </div>
        ) : (
          <div className="flex justify-center">
            {/* Iframe com a largura de um celular: o layout responsivo é o mesmo do aparelho do aluno. */}
            <iframe
              key={`${chosen.email}${location.search}`}
              title={`Tela do aluno no celular — ${chosen.name || chosen.email}`}
              src={phoneSrc}
              className="h-[780px] w-[412px] max-w-full rounded-[2rem] border-[10px] border-slate-800 bg-white shadow-lg"
            />
          </div>
        )}
      </section>

      {stage === 'previa' && review && (
        <details className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <summary className="cursor-pointer px-4 py-3 font-semibold text-brand-700">Resumo para o servidor (todas as equipes)</summary>
          <div className="space-y-4 border-t border-slate-100 p-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Nota média geral" value={formatScore(review.classStatistics?.average)} hint="Média entre projetos" />
              <Stat label="Maior média" value={formatScore(ranked[0]?.statistics?.average)} hint={ranked[0]?.statistics ? ranked[0].title : undefined} />
              <Stat label="Projetos avaliados" value={review.projects.filter((project) => project.statistics).length} hint={`de ${review.projects.length}`} />
              <Stat label="Avaliações da turma" value={`${summary.preview!.counters.submitted}/${summary.preview!.counters.expected}`} hint={review.publicEvaluations ? `+ ${review.publicEvaluations} votos do público geral` : undefined} />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <ScoreBars title="Desempenho dos projetos" description={`Média ponderada de cada projeto, escala 0 a ${cycle.settings.scoreScale}.`} max={cycle.settings.scoreScale} data={ranked.map((project) => ({ label: project.title, value: project.statistics?.average ?? null }))} />
              <ScoreBars title="Desempenho médio por critério" description="Média da turma em cada critério." max={cycle.settings.scoreScale} data={cycle.criteria.map((criterion) => ({ label: criterion.name, value: review.classCriterionAverages[criterion.id] ?? null }))} />
            </div>
            {options.source === 'real' && review.issues.length > 0 && <Alert tone="info" title="Situação da apuração"><ul className="list-disc pl-4">{review.issues.map((issue) => <li key={issue.code + issue.message}>{issue.message}</li>)}</ul></Alert>}
          </div>
        </details>
      )}
    </div>
  )
}

export default StudentViewTab
