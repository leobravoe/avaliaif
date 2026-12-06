import { useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { db } from '../../../config/firebase.ts'
import { useActor } from '../../../contexts/AuthContext.tsx'
import { useAction, useAsync } from '../../../hooks/useAsync.ts'
import { waiveAssignment } from '../../../services/operations.ts'
import { staffCycleReads } from '../../../services/cachedReads.ts'
import { Alert, Badge, Button, Checkbox, Field, HelpButton, Input, Modal, Spinner, Textarea } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { formatDateTime } from '../../../utils/format.ts'
import type { CycleContext } from './types.ts'

type CellState = 'submitted' | 'draft' | 'pending' | 'waived' | 'none'

const cellView: Record<CellState, { symbol: string; label: string; className: string }> = {
  submitted: { symbol: '✓', label: 'Concluída', className: 'bg-brand-100 text-brand-800' },
  draft: { symbol: 'R', label: 'Rascunho (pendente)', className: 'bg-amber-50 text-amber-900 ring-1 ring-amber-300' },
  pending: { symbol: '•', label: 'Pendente', className: 'bg-amber-100 text-amber-900' },
  waived: { symbol: 'D', label: 'Dispensada', className: 'bg-slate-200 text-slate-700' },
  none: { symbol: '—', label: 'Não se aplica', className: 'text-slate-400' },
}

/**
 * Carrega a matriz sob demanda (sem listeners), para economizar leituras do plano gratuito. As listas
 * ficam 2 minutos no cache compartilhado com as outras abas; "Atualizar" lê tudo de novo.
 */
const useParticipation = (classId: string, cycleId: string) =>
  useAsync(async () => {
    const reads = staffCycleReads(classId, cycleId)
    const [participants, assignments, evaluations, publicEvaluations] = await Promise.all([
      reads.participants(),
      reads.assignments(),
      reads.evaluations(),
      reads.publicEvaluations(),
    ])
    return { participants, assignments, evaluations, publicEvaluations }
  }, [classId, cycleId])

const ParticipationTab = ({ context }: { context: CycleContext }) => {
  const actor = useActor()
  const { classId, cycleId, cycle, projects } = context
  const data = useParticipation(classId, cycleId)
  const action = useAction()
  const [onlyPending, setOnlyPending] = useState(false)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [waiver, setWaiver] = useState<{ ids: string[]; reason: string; students: number } | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const canWaive = cycle.status === 'open'
  const [refreshing, setRefreshing] = useState(false)
  // Em sequência: o ciclo relê (e esvazia o cache), depois a matriz relê e fica guardada para as outras abas.
  const refreshAll = async () => {
    setRefreshing(true)
    try {
      await context.reload()
      await data.refresh()
    } finally {
      setRefreshing(false)
    }
  }

  const matrix = useMemo(() => {
    if (!data.data) return []
    const evaluations = new Map(data.data.evaluations.map((item) => [item.id, item]))
    return data.data.participants.map((participant) => {
      const cells = new Map<string, { state: CellState; assignmentId?: string }>()
      for (const assignment of data.data!.assignments.filter((item) => item.participantEmail === participant.email)) {
        const evaluation = evaluations.get(assignment.id)
        const state: CellState = assignment.status === 'waived' ? 'waived' : evaluation?.status === 'submitted' ? 'submitted' : evaluation ? 'draft' : 'pending'
        cells.set(assignment.projectId, { state, assignmentId: assignment.id })
      }
      const values = [...cells.values()]
      const required = values.length
      const resolved = values.filter((cell) => cell.state === 'submitted' || cell.state === 'waived').length
      return { participant, cells, required, resolved, pending: required - resolved }
    })
  }, [data.data])

  const rows = matrix.filter((row) =>
    (!onlyPending || row.pending > 0)
    && (!search || `${row.participant.name} ${row.participant.email}`.toLowerCase().includes(search.toLowerCase())))
  const detail = matrix.find((row) => row.participant.email === selected)
  const evaluationsById = new Map((data.data?.evaluations ?? []).map((item) => [item.id, item]))
  const assignmentsById = new Map((data.data?.assignments ?? []).map((item) => [item.id, item]))

  const pendingIds = (row: (typeof matrix)[number]) =>
    [...row.cells.values()].filter((cell) => cell.state === 'pending' || cell.state === 'draft').map((cell) => cell.assignmentId!)
  const chosenRows = matrix.filter((row) => chosen.has(row.participant.email) && row.pending > 0)
  const toggle = (email: string, value: boolean) => setChosen((current) => {
    const next = new Set(current)
    if (value) next.add(email)
    else next.delete(email)
    return next
  })

  const submitWaiver = () => waiver && action.run('waive', async () => {
    for (const id of waiver.ids) await waiveAssignment(db, actor, classId, cycleId, id, waiver.reason)
    setWaiver(null)
    setChosen(new Set())
    await refreshAll()
  }, 'Dispensa registrada com auditoria.')

  if (data.loading && !data.data) return <Spinner />
  return (
    <div className="space-y-4">
      {data.error && <Alert tone="danger">{data.error}</Alert>}
      {action.error && <Alert tone="danger">{action.error}</Alert>}
      {action.notice && <Alert tone="success">{action.notice}</Alert>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Buscar aluno">{(id) => <Input id={id} value={search} onChange={(e) => setSearch(e.target.value)} />}</Field>
          <Checkbox label="Somente alunos com pendências" checked={onlyPending} onChange={setOnlyPending} />
        </div>
        <Button variant="secondary" icon={<RefreshCw className="size-4" aria-hidden />} busy={data.loading || refreshing} onClick={() => void refreshAll()}>Atualizar</Button>
      </div>
      {canWaive && matrix.some((row) => row.pending > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <span className="flex items-center gap-1.5 text-slate-700">Alunos ausentes ou desistentes: marque-os na primeira coluna e dispense as pendências de uma vez.<HelpButton topic={ajudaCiclo.dispensa} /></span>
          <Button variant="ghost" className="min-h-8 px-2 text-xs" onClick={() => setChosen(new Set(matrix.filter((row) => row.resolved === 0 && row.required > 0).map((row) => row.participant.email)))}>Marcar quem não enviou nenhuma</Button>
          {chosen.size > 0 && <Button variant="ghost" className="min-h-8 px-2 text-xs" onClick={() => setChosen(new Set())}>Limpar seleção</Button>}
          <Button variant="secondary" className="min-h-8" disabled={chosenRows.length === 0} onClick={() => setWaiver({ ids: chosenRows.flatMap(pendingIds), reason: '', students: chosenRows.length })}>
            Dispensar pendências de {chosenRows.length} aluno(s)…
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <div className="flex flex-wrap gap-3" role="group" aria-label="Legenda">
          {(['submitted', 'pending', 'draft', 'waived', 'none'] as CellState[]).map((state) => (
            <span key={state} className="flex items-center gap-1"><span className={`grid size-6 place-items-center rounded font-bold ${cellView[state].className}`}>{cellView[state].symbol}</span>{cellView[state].label}</span>
          ))}
        </div>
        <HelpButton topic={ajudaCiclo.matriz} />
      </div>
      <div className="overflow-x-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <table className="w-full text-sm">
          <caption className="sr-only">Matriz de participação: alunos nas linhas, projetos nas colunas.</caption>
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              {canWaive && <th scope="col" className="w-8 px-2 py-2"><span className="sr-only">Selecionar</span></th>}
              <th scope="col" className="sticky left-0 bg-slate-50 px-3 py-2">Aluno</th>
              {projects.map((project, index) => <th key={project.id} scope="col" className="px-2 py-2 text-center" title={project.title}>P{project.order || index + 1}</th>)}
              <th scope="col" className="px-3 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.participant.email} className="border-t border-slate-100">
                {canWaive && (
                  <td className="px-2 py-1.5 text-center">
                    {row.pending > 0 && <input type="checkbox" name="selecionados" value={row.participant.email} className="size-4 accent-brand-600" aria-label={`Selecionar ${row.participant.name || row.participant.email}`} checked={chosen.has(row.participant.email)} onChange={(e) => toggle(row.participant.email, e.target.checked)} />}
                  </td>
                )}
                <th scope="row" className="sticky left-0 bg-white px-3 py-1.5 text-left font-normal">
                  <button type="button" className="text-left hover:text-brand-700 hover:underline" onClick={() => setSelected(row.participant.email)}>
                    {row.participant.name || row.participant.email}
                  </button>
                </th>
                {projects.map((project) => {
                  const cell = row.cells.get(project.id) ?? { state: 'none' as CellState }
                  const view = cellView[cell.state]
                  return <td key={project.id} className="px-2 py-1.5 text-center"><span className={`mx-auto grid size-7 place-items-center rounded font-bold ${view.className}`} title={`${project.title}: ${view.label}`}><span aria-hidden>{view.symbol}</span><span className="sr-only">{view.label}</span></span></td>
                })}
                <td className={`px-3 py-1.5 text-right tabular-nums ${row.pending ? 'font-semibold text-pending' : ''}`}>{row.resolved}/{row.required}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="text-xs text-slate-600">
        {projects.map((project, index) => <li key={project.id}>P{project.order || index + 1}: {project.title}</li>)}
      </ul>
      {(cycle.settings.publicVoting === true || (data.data?.publicEvaluations.length ?? 0) > 0) && (
        <div className="rounded-xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-200">
          <p className="font-semibold">Votos do público geral: {data.data?.publicEvaluations.length ?? 0}</p>
          <p className="text-xs text-slate-500">Votos opcionais de alunos de fora da turma. Não geram pendências.</p>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2">
            {projects.map((project) => <li key={project.id}>{project.title}: <strong>{(data.data?.publicEvaluations ?? []).filter((item) => item.projectId === project.id).length}</strong></li>)}
          </ul>
        </div>
      )}

      <Modal title={detail?.participant.name || detail?.participant.email || ''} open={detail !== undefined} onClose={() => setSelected(null)} footer={
        detail ? (
          <>
            <Button variant="ghost" onClick={() => context.viewAs(detail.participant.email)}>Ver como este aluno</Button>
            {cycle.status === 'open' && detail.pending > 0 && (
              <Button variant="secondary" onClick={() => setWaiver({ ids: pendingIds(detail), reason: '', students: 1 })}>Dispensar todas as pendências…</Button>
            )}
          </>
        ) : undefined
      }>
        {detail && (
          <ul className="divide-y divide-slate-100">
            {projects.filter((project) => detail.cells.has(project.id)).map((project) => {
              const cell = detail.cells.get(project.id)!
              const evaluation = evaluationsById.get(cell.assignmentId!)
              const assignment = assignmentsById.get(cell.assignmentId!)
              return (
                <li key={project.id} className="py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{project.title}</span>
                    <Badge tone={cell.state === 'submitted' ? 'success' : cell.state === 'waived' ? 'neutral' : 'pending'}>{cellView[cell.state].label}</Badge>
                  </div>
                  {evaluation?.submittedAt && <p className="text-xs text-slate-500">Enviada em {formatDateTime(evaluation.submittedAt)} · revisão {evaluation.revision}</p>}
                  {assignment?.status === 'waived' && <p className="text-xs text-slate-500">Dispensa em {formatDateTime(assignment.waivedAt)}: {assignment.waiverReason}</p>}
                  {cycle.status === 'open' && (cell.state === 'pending' || cell.state === 'draft') && (
                    <Button variant="ghost" className="mt-1 min-h-8 px-2 text-xs" onClick={() => setWaiver({ ids: [cell.assignmentId!], reason: '', students: 1 })}>Dispensar…</Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Modal>

      <Modal title="Dispensa justificada" help={ajudaCiclo.dispensa} open={waiver !== null} onClose={() => setWaiver(null)} busy={action.busy === 'waive'} dirty={(waiver?.reason.trim() ?? '') !== ''} footer={
        <Button busy={action.busy === 'waive'} disabled={!waiver || waiver.reason.trim().length < 5} onClick={() => void submitWaiver()}>Registrar dispensa ({waiver?.ids.length ?? 0})</Button>
      }>
        {waiver && (
          <div className="space-y-3">
            <p className="text-sm font-medium">{waiver.ids.length} avaliação(ões) de {waiver.students} aluno(s).</p>
            <p className="text-sm text-slate-600">A avaliação deixa de ser obrigatória, mas continua nos relatórios de auditoria com o motivo, o responsável e a data. Avaliações já enviadas não podem ser dispensadas.</p>
            <Field label="Motivo *">{(id) => <Textarea id={id} value={waiver.reason} maxLength={500} placeholder="Ex.: matrícula cancelada em 10/11" onChange={(e) => setWaiver({ ...waiver, reason: e.target.value })} />}</Field>
            {action.error && <Alert tone="danger">{action.error}</Alert>}
          </div>
        )}
      </Modal>
    </div>
  )
}

export default ParticipationTab
export { useParticipation }
