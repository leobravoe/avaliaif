import { useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  type Criterion,
  type CycleSettings,
  type RubricBand,
  MAX_CRITERIA,
  VISIBILITY_LABELS,
  VISIBILITY_SUMMARIES,
  planOpening,
  planReopen,
  withDefaultDescriptions,
  slugify,
  validateCycleConfig,
} from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useActor } from '../../../contexts/AuthContext.tsx'
import { useAction } from '../../../hooks/useAsync.ts'
import { cancelOpening, extendDeadline, listAssignments, listEvaluations, openCycle, saveTemplate, startEditing, updateCycleConfig } from '../../../services/operations.ts'
import { useAsync } from '../../../hooks/useAsync.ts'
import { Alert, Button, Card, Checkbox, Field, Fieldset, Input, Modal, Select, Textarea } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import { fromLocalInput, toLocalInput } from '../../../utils/format.ts'
import { criterionGuides, cycleGuides } from '../../../utils/fieldGuides.ts'
import { deadlineQuotaHint } from '../../../services/quota.ts'
import type { CycleContext } from './types.ts'
import { CertificateSettingsFields } from './CertificatesPanel.tsx'

const visibilityHint = (value: CycleSettings['resultsVisibility']) => `${VISIBILITY_LABELS[value]}: ${VISIBILITY_SUMMARIES[value]}`

const ConfigTab = ({ context }: { context: CycleContext }) => {
  const actor = useActor()
  const { cycle, classId, cycleId } = context
  const editing = cycle.status === 'editing'
  const editable = cycle.status === 'draft' || editing
  /** Com avaliações já enviadas, critérios e notas máximas não mudam (as notas continuam comparáveis). */
  const lockedCriteria = editing && cycle.counters.submitted > 0
  const [pause, setPause] = useState<{ reason: string } | null>(null)
  const action = useAction()
  const [form, setForm] = useState(() => ({
    title: cycle.title,
    description: cycle.description,
    startAt: toLocalInput(cycle.startAt),
    endAt: toLocalInput(cycle.endAt),
    settings: cycle.settings,
    // Critérios padrão sem descrição recebem o texto padrão; salvar grava a descrição.
    criteria: editable ? withDefaultDescriptions(cycle.criteria) : cycle.criteria,
    rubric: cycle.rubric,
  }))
  const [templateName, setTemplateName] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [extend, setExtend] = useState({ open: false, endAt: toLocalInput(new Date(cycle.endAt.toMillis() + 86_400_000)), reason: '' })

  const setSettings = <K extends keyof CycleSettings>(key: K, value: CycleSettings[K]) =>
    setForm((current) => ({ ...current, settings: { ...current.settings, [key]: value } }))
  const setCriterion = (index: number, patch: Partial<Criterion>) =>
    setForm((current) => ({ ...current, criteria: current.criteria.map((item, i) => (i === index ? { ...item, ...patch } : item)) }))
  const setBand = (index: number, patch: Partial<RubricBand>) =>
    setForm((current) => ({ ...current, rubric: current.rubric.map((item, i) => (i === index ? { ...item, ...patch } : item)) }))

  const configInput = { ...form, startAt: fromLocalInput(form.startAt), endAt: fromLocalInput(form.endAt) }
  const errors = validateCycleConfig(configInput)
  const totalWeight = form.criteria.reduce((sum, item) => sum + (item.weight || 0), 0)
  const activeMembers = context.members.filter((member) => member.status === 'active')
  const plan = useMemo(
    () => planOpening(activeMembers, context.projects, form.settings.allowSelfEvaluation),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [context.members, context.projects, form.settings.allowSelfEvaluation],
  )

  const reopenPreview = useAsync(async () => {
    if (!confirmOpen || !cycle.openedAt) return null
    const [assignments, evaluations] = await Promise.all([listAssignments(db, classId, cycleId), listEvaluations(db, classId, cycleId)])
    return planReopen(assignments, evaluations.map((item) => ({ id: item.id, status: item.status })), plan)
  }, [confirmOpen, cycle.openedAt, classId, cycleId, plan])

  // Situação dos campos travados, mostrada no topo da ajuda de cada um.
  const lockNote = editable ? undefined : cycle.status === 'open'
    ? 'Neste ciclo, a configuração está bloqueada porque ele já foi aberto. Para corrigir algo, use "Pausar avaliações e editar".'
    : 'Neste ciclo, a configuração está bloqueada desde a abertura.'
  const criteriaNote = lockedCriteria
    ? `Neste ciclo, ${cycle.counters.submitted} avaliações já foram enviadas: não é possível incluir ou remover critérios nem mudar a nota máxima.`
    : lockNote

  const save = () => action.run('save', async () => {
    await updateCycleConfig(db, classId, cycleId, configInput)
    await context.reload()
  }, 'Configuração salva.')

  return (
    <div className="space-y-6">
      {!editable && cycle.status !== 'opening' && (
        <Alert tone="info" title="Configuração bloqueada">
          Critérios, pesos, escalas e regras foram fixados na abertura para que todos sejam avaliados pelas mesmas regras.
          {cycle.status === 'open' ? ' Para corrigir algo, pause as avaliações e edite: o que os alunos já salvaram é preservado.' : ' Para mudanças substanciais, duplique o ciclo como nova versão.'}
          {cycle.status === 'open' && <div className="mt-2"><Button variant="secondary" onClick={() => setPause({ reason: '' })}>Pausar avaliações e editar…</Button></div>}
        </Alert>
      )}
      {editing && (
        <Alert tone="pending" title="Ciclo em edição — avaliações pausadas">
          Os alunos não conseguem avaliar enquanto você edita. {cycle.counters.submitted} avaliações enviadas, os rascunhos e {cycle.counters.waived} dispensas estão preservados.
          {lockedCriteria && ' Como já há avaliações enviadas, não é possível incluir ou remover critérios nem mudar notas máximas; nomes, descrições, pesos, rubrica, prazos e regras podem ser alterados.'}
          {' '}Ao terminar, use "Validar e reabrir avaliações" no fim da página.
        </Alert>
      )}
      {cycle.status === 'opening' && (
        <Alert tone="pending" title="Abertura interrompida">
          A configuração já está congelada. Retome a abertura para concluir a geração das atribuições ou cancele para voltar {cycle.openedAt ? 'à edição' : 'ao rascunho'}. Retomar não duplica atribuições nem apaga avaliações.
          <div className="mt-2 flex gap-2">
            <Button busy={action.busy === 'open'} onClick={() => void action.run('open', async () => { await openCycle(db, actor, classId, cycleId); await context.reload() })}>Retomar abertura</Button>
            <Button variant="secondary" busy={action.busy === 'cancel'} onClick={() => void action.run('cancel', async () => { await cancelOpening(db, classId, cycleId); await context.reload() })}>Cancelar abertura</Button>
          </div>
        </Alert>
      )}
      {action.error && <Alert tone="danger">{action.error}</Alert>}
      {action.notice && <Alert tone="success">{action.notice}</Alert>}

      <Card title="Dados do ciclo" help={ajudaCiclo.configurarCiclo}>
        <Fieldset disabled={!editable} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Título *" hint={cycleGuides.title.hint}>{(id, d) => <Input id={id} aria-describedby={d} value={form.title} maxLength={200} placeholder={cycleGuides.title.placeholder} onChange={(e) => setForm({ ...form, title: e.target.value })} />}</Field></div>
          <div className="sm:col-span-2"><Field label="Descrição e orientações" help={ajudaCiclo.descricao} helpNote={lockNote}>{(id) => <Textarea id={id} rows={4} value={form.description} maxLength={5000} placeholder={cycleGuides.description.placeholder} onChange={(e) => setForm({ ...form, description: e.target.value })} />}</Field></div>
          <Field label="Abertura" help={ajudaCiclo.abertura} helpNote={lockNote}>{(id) => <Input id={id} type="datetime-local" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} />}</Field>
          <Field label="Prazo de encerramento" help={ajudaCiclo.prazo} helpNote={lockNote} hint={deadlineQuotaHint(form.endAt)}>{(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} />}</Field>
        </Fieldset>
        {cycle.status === 'open' && (
          <div className="mt-4"><Button variant="secondary" onClick={() => setExtend({ ...extend, open: true })}>Prorrogar prazo</Button></div>
        )}
      </Card>

      <Card title={`Critérios (${form.criteria.length}/${MAX_CRITERIA})`} help={ajudaCiclo.criterios} helpNote={criteriaNote} actions={editable && !lockedCriteria && form.criteria.length < MAX_CRITERIA && (
        <Button variant="secondary" icon={<Plus className="size-4" aria-hidden />} onClick={() => setForm({ ...form, criteria: [...form.criteria, { id: `criterio-${form.criteria.length + 1}`, name: '', description: '', weight: 10, maxScore: form.settings.scoreScale }] })}>Adicionar critério</Button>
      )}>
        <p className="mb-3 text-sm text-slate-600">Os pesos são relativos (soma atual: {totalWeight}). Notas de critérios com outra nota máxima são normalizadas para a escala do ciclo antes da média ponderada.</p>
        <Fieldset disabled={!editable} className="space-y-3">
          {form.criteria.map((criterion, index) => (
            <div key={index} className="grid gap-3 rounded-lg border border-slate-200 p-3 md:grid-cols-[2fr_1fr_1fr_auto]">
              <div className="space-y-2">
                <Field label={`Critério ${index + 1}`}>{(id) => <Input id={id} value={criterion.name} maxLength={120} placeholder={criterionGuides.name} onChange={(e) => {
                  const name = e.target.value
                  setCriterion(index, editable && !lockedCriteria && cycle.criteria.every((item) => item.id !== criterion.id) ? { name, id: slugify(name) } : { name })
                }} />}</Field>
                <Field label="Descrição para o aluno" help={index === 0 ? ajudaCiclo.criterioDescricao : undefined}>{(id) => <Textarea id={id} rows={2} value={criterion.description} maxLength={1000} placeholder={criterionGuides.description} onChange={(e) => setCriterion(index, { description: e.target.value })} />}</Field>
              </div>
              <Field label="Peso" help={index === 0 ? ajudaCiclo.peso : undefined} hint={totalWeight ? `${((criterion.weight / totalWeight) * 100).toFixed(0)}% do total` : undefined}>{(id, d) => <Input id={id} aria-describedby={d} type="number" min={0} step="any" value={criterion.weight} onChange={(e) => setCriterion(index, { weight: Number(e.target.value) })} />}</Field>
              <Field label="Nota máxima" help={index === 0 ? ajudaCiclo.notaMaxima : undefined} helpNote={criteriaNote}>{(id) => <Input id={id} type="number" min={1} step="any" disabled={lockedCriteria} value={criterion.maxScore} onChange={(e) => setCriterion(index, { maxScore: Number(e.target.value) })} />}</Field>
              {editable && !lockedCriteria && (
                <div className="flex items-end">
                  <Button variant="ghost" aria-label={`Remover ${criterion.name || 'critério'}`} onClick={() => setForm({ ...form, criteria: form.criteria.filter((_, i) => i !== index) })}><Trash2 className="size-4" aria-hidden /></Button>
                </div>
              )}
            </div>
          ))}
        </Fieldset>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Rubrica" help={ajudaCiclo.rubrica} helpNote={lockNote}>
          <p className="mb-3 text-sm text-slate-600">Classificação por faixa da escala (em %). Exibida aos alunos durante a avaliação.</p>
          <Fieldset disabled={!editable} className="space-y-2">
            {form.rubric.map((band, index) => (
              <div key={index} className="grid grid-cols-[1fr_1fr_2fr] gap-2">
                <Input aria-label="Início da faixa (%)" type="number" min={0} max={100} value={Math.round(band.min * 100)} onChange={(e) => setBand(index, { min: Number(e.target.value) / 100 })} />
                <Input aria-label="Fim da faixa (%)" type="number" min={0} max={100} value={Math.round(band.max * 100)} onChange={(e) => setBand(index, { max: Number(e.target.value) / 100 })} />
                <Input aria-label="Classificação" value={band.label} maxLength={60} placeholder={criterionGuides.bandLabel} onChange={(e) => setBand(index, { label: e.target.value })} />
              </div>
            ))}
          </Fieldset>
        </Card>

        <Card title="Regras e visibilidade">
          <Fieldset disabled={!editable} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Escala da nota" help={ajudaCiclo.escala} helpNote={lockNote}>{(id) => <Input id={id} type="number" min={1} value={form.settings.scoreScale} onChange={(e) => setSettings('scoreScale', Number(e.target.value))} />}</Field>
              <Field label="Mínimo para divulgar" help={ajudaCiclo.minimoDivulgar} helpNote={lockNote} hint="Avaliações mínimas para exibir distribuição e comentários.">{(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} step={1} value={form.settings.minEvaluationsForDisclosure} onChange={(e) => setSettings('minEvaluationsForDisclosure', Math.max(1, Math.round(Number(e.target.value))))} />}</Field>
            </div>
            <Checkbox label="Permitir edição de avaliações enviadas" help={ajudaCiclo.edicaoEnviadas} helpNote={lockNote} checked={form.settings.allowEvaluationEditing} onChange={(v) => setSettings('allowEvaluationEditing', v)} />
            <Checkbox label="Permitir autoavaliação" help={ajudaCiclo.autoavaliacao} helpNote={lockNote} checked={form.settings.allowSelfEvaluation} onChange={(v) => setSettings('allowSelfEvaluation', v)} />
            <Checkbox label="Exigir todas as avaliações para encerrar" help={ajudaCiclo.exigirTodas} helpNote={lockNote} hint="Pendências só são resolvidas por envio ou dispensa justificada." checked={form.settings.requireAllEvaluations} onChange={(v) => setSettings('requireAllEvaluations', v)} />
            <Field label="Liberação das avaliações" help={ajudaCiclo.liberacao} helpNote={lockNote} hint={form.settings.projectRelease === 'manual'
              ? 'Os projetos começam bloqueados. Libere cada um na aba Projetos, logo depois da apresentação da equipe. Um botão libera todos de uma vez, se não der para acompanhar.'
              : 'Os alunos podem avaliar todos os projetos assim que o ciclo abre.'}>
              {(id, d) => (
                <Select id={id} aria-describedby={d} value={form.settings.projectRelease === 'manual' ? 'manual' : 'all'} onChange={(e) => setSettings('projectRelease', e.target.value as NonNullable<CycleSettings['projectRelease']>)}>
                  <option value="all">Todos os projetos na abertura</option>
                  <option value="manual">Por projeto, conforme as apresentações</option>
                </Select>
              )}
            </Field>
            <Checkbox label="Permitir que qualquer aluno @aluno.ifsc.edu.br avalie (público geral)" help={ajudaCiclo.publicoGeral} helpNote={lockNote} hint="Além dos alunos da turma, quem receber o link ou ler o QR Code pode votar. O voto é opcional, não gera pendências e os resultados podem ser filtrados por público." checked={form.settings.publicVoting === true} onChange={(v) => setSettings('publicVoting', v)} />
            <Checkbox label="Permitir comentários" help={ajudaCiclo.comentarios} helpNote={lockNote} checked={form.settings.allowComments} onChange={(v) => setSettings('allowComments', v)} />
            <Checkbox label="Exigir pontos positivos" disabled={!form.settings.allowComments} checked={form.settings.requirePositiveFeedback} onChange={(v) => setSettings('requirePositiveFeedback', v)} />
            <Checkbox label="Exigir sugestões de melhoria" disabled={!form.settings.allowComments} checked={form.settings.requireImprovementFeedback} onChange={(v) => setSettings('requireImprovementFeedback', v)} />
            <Field label="Visibilidade dos resultados" help={ajudaCiclo.visibilidade} helpNote={editable ? undefined : 'Com o ciclo aberto, a visibilidade pode ser trocada na aba Publicação, sem reabrir as avaliações.'} hint={visibilityHint(form.settings.resultsVisibility)}>
              {(id, d) => (
                <Select id={id} aria-describedby={d} value={form.settings.resultsVisibility} onChange={(e) => setSettings('resultsVisibility', e.target.value as CycleSettings['resultsVisibility'])}>
                  <option value="private">Privado</option>
                  <option value="comparative">Comparativo</option>
                  <option value="shared">Compartilhado</option>
                  <option value="open">Aberto à turma</option>
                </Select>
              )}
            </Field>
            {(form.settings.resultsVisibility === 'shared' || form.settings.resultsVisibility === 'open') && <Checkbox label="Mostrar classificação entre projetos" help={ajudaCiclo.classificacao} checked={form.settings.showRanking} onChange={(v) => setSettings('showRanking', v)} />}
            {form.settings.resultsVisibility === 'open' && (
              <>
                <Checkbox label="Mostrar os comentários recebidos pelos outros projetos" help={ajudaCiclo.comentariosOutros} hint="Com moderação e mínimo de avaliações aplicados. Desmarcado, a turma vê notas, critérios e distribuição, mas só a própria equipe lê seus comentários." checked={form.settings.showOtherComments !== false} onChange={(v) => setSettings('showOtherComments', v)} />
                <Alert tone="pending">Privacidade: as notas{form.settings.showOtherComments !== false ? ' e os comentários' : ''} de cada equipe ficarão visíveis aos colegas da turma (nunca quem avaliou, nem a nota acadêmica). Avise os alunos nas orientações do ciclo.</Alert>
              </>
            )}
            <p className="text-xs text-slate-500">A identidade dos avaliadores nunca é divulgada aos autores, e a publicação é sempre manual.</p>
            <hr className="border-slate-200" />
            <CertificateSettingsFields value={form.settings.certificates} onChange={(value) => setSettings('certificates', value)}
              helpNote={editable ? undefined : 'Com o ciclo aberto, os certificados podem ser ligados ou ajustados na aba Publicação, sem reabrir as avaliações.'} />
            <hr className="border-slate-200" />
            <Checkbox label="Compor nota acadêmica com a nota do servidor" help={ajudaCiclo.notaAcademica} helpNote={lockNote} hint="A nota entre pares continua separada da nota acadêmica." checked={form.settings.academicComposition.enabled} onChange={(v) => setSettings('academicComposition', { ...form.settings.academicComposition, enabled: v })} />
            {form.settings.academicComposition.enabled && (
              <div className="grid gap-3 pl-6">
                <Field label="Peso dos alunos (%)">{(id) => <Input id={id} type="number" min={0} max={100} value={Math.round(form.settings.academicComposition.peerWeight * 100)} onChange={(e) => setSettings('academicComposition', { ...form.settings.academicComposition, peerWeight: Number(e.target.value) / 100 })} />}</Field>
                <Checkbox label="Divulgar a nota acadêmica aos alunos" help={ajudaCiclo.divulgarAcademica} checked={form.settings.academicComposition.publishToStudents} onChange={(v) => setSettings('academicComposition', { ...form.settings.academicComposition, publishToStudents: v })} />
              </div>
            )}
          </Fieldset>
        </Card>
      </div>

      {editable && (
        <Card title={editing ? 'Salvar e reabrir' : 'Salvar e abrir'} help={editing ? ajudaCiclo.pausar : ajudaCiclo.validarAbrir}>
          {errors.length > 0 && (
            <div className="mb-3"><Alert tone="pending" title="Pendências da configuração"><ul className="list-disc pl-4">{errors.map((error) => <li key={error}>{error}</li>)}</ul></Alert></div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button busy={action.busy === 'save'} disabled={!form.title.trim()} onClick={() => void save()}>{editing ? 'Salvar alterações' : 'Salvar rascunho'}</Button>
            <Button variant={editing ? 'primary' : 'secondary'} disabled={errors.length > 0} onClick={() => setConfirmOpen(true)}>{editing ? 'Validar e reabrir avaliações…' : 'Validar e abrir ciclo…'}</Button>
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-200 pt-4">
            <Field label="Salvar critérios, rubrica e regras como modelo" help={ajudaCiclo.salvarModelo}>{(id) => <Input id={id} value={templateName} maxLength={120} placeholder="Ex.: Projeto Integrador – apresentação final" onChange={(e) => setTemplateName(e.target.value)} />}</Field>
            <Button variant="ghost" busy={action.busy === 'template'} disabled={!templateName.trim()} onClick={() => void action.run('template', async () => {
              await saveTemplate(db, actor, { name: templateName.trim(), criteria: form.criteria, rubric: form.rubric, settings: form.settings })
              setTemplateName('')
            }, 'Modelo salvo. Ele aparecerá ao criar novos ciclos.')}>Salvar modelo</Button>
          </div>
        </Card>
      )}

      <Modal title={editing ? 'Reabrir avaliações' : 'Abrir ciclo de avaliação'} help={editing ? ajudaCiclo.pausar : ajudaCiclo.validarAbrir} open={confirmOpen} onClose={() => setConfirmOpen(false)} busy={action.busy === 'open'} footer={
        <>
          <Button variant="secondary" onClick={() => setConfirmOpen(false)}>Voltar</Button>
          <Button busy={action.busy === 'open'} disabled={plan.errors.length > 0} onClick={() => void action.run('open', async () => {
            await updateCycleConfig(db, classId, cycleId, configInput)
            await openCycle(db, actor, classId, cycleId)
            setConfirmOpen(false)
            await context.reload()
          }, editing ? 'Avaliações reabertas. O que estava salvo foi preservado.' : 'Ciclo aberto. As atribuições foram geradas.')}>{editing ? 'Reabrir avaliações' : 'Abrir ciclo'}</Button>
        </>
      }>
        <div className="space-y-3 text-sm">
          <p>{editing ? 'Ao reabrir, a configuração volta a ficar bloqueada e os alunos podem avaliar de novo.' : 'Ao abrir, critérios, pesos, escalas, projetos e regras ficam bloqueados e o retrato dos participantes é fixado.'}</p>
          {editing && reopenPreview.data && (
            <ul className="list-disc rounded-lg bg-slate-50 py-2 pl-8">
              <li><strong>{reopenPreview.data.keep.length}</strong> atribuições mantidas, com <strong>{reopenPreview.data.counters.submitted}</strong> avaliações enviadas e <strong>{reopenPreview.data.counters.waived}</strong> dispensas preservadas</li>
              <li><strong>{reopenPreview.data.create.length}</strong> atribuições novas (projetos ou alunos incluídos)</li>
              <li><strong>{reopenPreview.data.remove.length}</strong> atribuições removidas (projetos excluídos ou alunos fora da turma)</li>
            </ul>
          )}
          {editing && reopenPreview.data && (reopenPreview.data.ignoredSubmitted > 0 || reopenPreview.data.ignoredDrafts > 0) && (
            <Alert tone="pending">
              {reopenPreview.data.ignoredSubmitted} avaliação(ões) enviada(s) e {reopenPreview.data.ignoredDrafts} rascunho(s) pertencem a atribuições removidas. Eles ficam guardados, mas não contam nos resultados.
            </Alert>
          )}
          <ul className="list-disc pl-5">
            <li><strong>{plan.participants.length}</strong> participantes</li>
            <li><strong>{context.projects.length}</strong> projetos</li>
            <li><strong>{plan.assignments.length}</strong> avaliações obrigatórias</li>
          </ul>
          {plan.errors.length > 0 && <Alert tone="danger"><ul className="list-disc pl-4">{plan.errors.map((item) => <li key={item}>{item}</li>)}</ul></Alert>}
          {plan.warnings.length > 0 && <Alert tone="pending" title="Atenção"><ul className="list-disc pl-4">{plan.warnings.slice(0, 15).map((item) => <li key={item}>{item}</li>)}</ul></Alert>}
          {action.error && <Alert tone="danger">{action.error}</Alert>}
        </div>
      </Modal>

      <Modal title="Pausar avaliações e editar" help={ajudaCiclo.pausar} open={pause !== null} onClose={() => setPause(null)} busy={action.busy === 'pause'} dirty={(pause?.reason.trim() ?? '') !== ''} footer={
        <Button busy={action.busy === 'pause'} onClick={() => pause && void action.run('pause', async () => {
          await startEditing(db, actor, classId, cycleId, pause.reason)
          setPause(null)
          await context.reload()
        }, 'Avaliações pausadas. Faça os ajustes e reabra quando terminar.')}>Pausar e editar</Button>
      }>
        {pause && (
          <div className="space-y-3 text-sm">
            <p>Enquanto o ciclo estiver em edição, os alunos não conseguem enviar nem alterar avaliações; eles verão que as avaliações estão pausadas.</p>
            <p>Avaliações enviadas, rascunhos e dispensas ficam preservados. Você poderá ajustar textos, prazos, pesos, rubrica, regras e projetos e depois reabrir.</p>
            <Field label="Motivo (opcional, registrado na auditoria)">{(id) => <Textarea id={id} value={pause.reason} maxLength={1000} onChange={(e) => setPause({ reason: e.target.value })} placeholder="Ex.: corrigir integrantes do Grupo B" />}</Field>
            {action.error && <Alert tone="danger">{action.error}</Alert>}
          </div>
        )}
      </Modal>

      <Modal title="Prorrogar prazo" help={ajudaCiclo.prorrogar} open={extend.open} onClose={() => setExtend({ ...extend, open: false })} busy={action.busy === 'extend'} dirty={extend.reason.trim() !== ''} footer={
        <Button busy={action.busy === 'extend'} disabled={extend.reason.trim().length < 5} onClick={() => void action.run('extend', async () => {
          await extendDeadline(db, actor, classId, cycleId, fromLocalInput(extend.endAt), extend.reason.trim())
          setExtend({ ...extend, open: false })
          await context.reload()
        }, 'Prazo prorrogado.')}>Prorrogar</Button>
      }>
        <div className="space-y-3">
          <Field label="Novo prazo" hint={deadlineQuotaHint(extend.endAt)}>{(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" value={extend.endAt} onChange={(e) => setExtend({ ...extend, endAt: e.target.value })} />}</Field>
          <Field label="Justificativa (registrada na auditoria)">{(id) => <Textarea id={id} value={extend.reason} placeholder="Ex.: apresentações adiadas por causa do feriado" onChange={(e) => setExtend({ ...extend, reason: e.target.value })} />}</Field>
          {action.error && <Alert tone="danger">{action.error}</Alert>}
        </div>
      </Modal>
    </div>
  )
}

export default ConfigTab
