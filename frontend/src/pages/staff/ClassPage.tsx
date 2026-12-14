import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Copy, Plus, Upload } from 'lucide-react'
import {
  DEFAULT_CRITERIA,
  withDefaultDescriptions,
  DEFAULT_RUBRIC,
  DEFAULT_SETTINGS,
  PHASE_LABELS,
  type RosterEntry,
  derivePhase,
  isStudentEmail,
  normalizeEmail,
  isStaffEmail,
  MAX_CLASS_EDITORS,
  classColor,
  hasClassColor,
  parseRoster,
  planRosterSync,
  parseSigaaText,
  looksLikeSigaa,
  sigaaRosterEntries,
} from '@avaliaif/shared'
import { db } from '../../config/firebase.ts'
import { useActor } from '../../contexts/AuthContext.tsx'
import { useAction, useAsync } from '../../hooks/useAsync.ts'
import {
  type ImportSummary,
  createCycle,
  duplicateClass,
  duplicateCycle,
  importMembers,
  countPendingJoinRequests,
  isClassListed,
  setClassListed,
  listCycles,
  setMemberStatus,
  setClassEditors,
  leaveClass,
  updateClass,
} from '../../services/operations.ts'
import { getClassCached, listMembersCached, listOwnClassesCached, listTemplatesCached } from '../../services/cachedReads.ts'
import { PageHeader } from '../../components/layout/Shell.tsx'
import { Alert, Badge, Button, Card, Checkbox, ColorDot, Empty, Field, Input, Modal, Select, Spinner, Tabs, Textarea } from '../../components/ui/index.tsx'
import { ClassForm } from './ClassForm.tsx'
import { JoinRequestsTab } from './JoinRequestsTab.tsx'
import { phaseTone, toLocalInput, fromLocalInput, formatDateTime } from '../../utils/format.ts'
import { deadlineQuotaHint } from '../../services/quota.ts'
import { CLASS_TABS, classPath, useRouteTab } from '../../utils/routes.ts'
import { classGuides, cycleGuides, studentGuides } from '../../utils/fieldGuides.ts'
import { HelpVideo } from '../../components/ui/HelpVideo.tsx'
import { ajudaCiclo } from '../../help/ciclo.ts'
import { ajudaTurma } from '../../help/turma.ts'

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000)

const MembersTab = ({ classId }: { classId: string }) => {
  const members = useAsync(() => listMembersCached(classId), [classId])
  const action = useAction()
  const [single, setSingle] = useState({ email: '', name: '' })
  const [text, setText] = useState('')
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [filter, setFilter] = useState('')
  const [removeMissing, setRemoveMissing] = useState(true)
  const [sigaaText, setSigaaText] = useState('')
  const [sigaa, setSigaa] = useState<{ found: number; declared: number | null; withoutUser: string[] } | null>(null)
  /** Lista colada do SIGAA: vira a prévia comum (CSV com e-mail, nome e matrícula). */
  const pasteSigaa = (value: string) => {
    setSigaaText(value)
    setSummary(null)
    const result = value.trim() ? parseSigaaText(value) : null
    if (!result || result.students.length === 0) {
      setSigaa(null)
      if (sigaa) setText('')
      return
    }
    const quote = (cell: string) => (/[",;]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)
    const rows = sigaaRosterEntries(result.students).map((entry) => [entry.email, entry.name, entry.studentNumber].map(quote).join(','))
    setText(['email,nome,matricula', ...rows].join('\n'))
    setSigaa({ found: result.students.length, declared: result.declaredCount, withoutUser: result.withoutUser })
  }
  const preview = useMemo(() => (text.trim() ? parseRoster(text) : null), [text])
  const plan = useMemo(() => (preview ? planRosterSync(members.data ?? [], preview.entries) : null), [preview, members.data])
  const classify = (entry: RosterEntry) => {
    if (plan?.added.some((item) => item.email === entry.email)) return { label: 'Novo', tone: 'success' as const }
    if (plan?.reactivated.some((item) => item.email === entry.email)) return { label: 'Reativar', tone: 'info' as const }
    if (plan?.updated.some((item) => item.email === entry.email)) return { label: 'Atualizar', tone: 'pending' as const }
    return { label: 'Sem alteração', tone: 'neutral' as const }
  }
  const runImport = (entries: RosterEntry[], sync = false) => action.run('import', async () => {
    const result = await importMembers(db, classId, entries, { removeMissing: sync })
    setSummary(result)
    setText('')
    setSigaa(null)
    setSigaaText('')
    setSingle({ email: '', name: '' })
    await members.reload()
  })
  const shown = (members.data ?? []).filter((member) => !filter || `${member.name} ${member.email} ${member.studentNumber}`.toLowerCase().includes(filter.toLowerCase()))
  const singleEmail = normalizeEmail(single.email)

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <div className="space-y-6">
        <Card title="Importar do SIGAA" help={ajudaTurma.importarSigaa}>
          <p className="-mt-2 mb-3 text-sm text-slate-600">Traz nome, matrícula e e-mail institucional de todos os alunos da turma a partir da lista de participantes do SIGAA.</p>
          <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm">
            <li>Entre no <a className="font-semibold text-brand-700 underline" href="https://sigaa.ifsc.edu.br/" target="_blank" rel="noreferrer">SIGAA</a> e abra a turma virtual da disciplina.</li>
            <li>No menu da turma, clique em <strong>Participantes</strong>.</li>
            <li>Na parte do meio da página, clique antes de <strong>"Professores"</strong> e arraste o mouse até o fim do <strong>último aluno</strong>, sem o menu da esquerda nem a coluna da direita.</li>
            <li>Copie a seleção com <kbd className="rounded border border-slate-300 bg-white px-1 text-xs">Ctrl</kbd> + <kbd className="rounded border border-slate-300 bg-white px-1 text-xs">C</kbd>.</li>
            <li>Clique no campo abaixo e cole com <kbd className="rounded border border-slate-300 bg-white px-1 text-xs">Ctrl</kbd> + <kbd className="rounded border border-slate-300 bg-white px-1 text-xs">V</kbd>. Confira a prévia e confirme.</li>
          </ol>
          <details className="mb-3 rounded-lg border border-slate-200 bg-slate-50 text-sm">
            <summary className="cursor-pointer px-3 py-2 font-semibold text-brand-700">Ver o passo a passo em vídeo</summary>
            <HelpVideo id="sigaa-participantes" className="rounded-b-lg" label="Vídeo: como copiar a lista de participantes do SIGAA e colar no AvaliaIF. Os dados pessoais aparecem borrados." />
          </details>
          <Field label="Cole aqui a lista do SIGAA" error={sigaaText.trim() && !sigaa ? 'Nenhum aluno encontrado. Copie a parte do meio da página Participantes, de "Professores" até o último aluno.' : undefined}>
            {(id, d) => <Textarea id={id} aria-describedby={d} rows={5} value={sigaaText} onChange={(e) => pasteSigaa(e.target.value)} placeholder={'Clique aqui e cole (Ctrl + V) a lista copiada da página Participantes do SIGAA. Ela começa assim:\n\nProfessores (1)\nFULANA DE TAL\nDepartamento: …\n\nAlunos (31)\nANA PAULA SOUZA\nCurso: TÉCNICO EM INFORMÁTICA\nMatrícula: …\nUsuário: …'} />}
          </Field>
          <p className="mt-2 text-xs text-slate-500">O e-mail de cada aluno é o usuário do SIGAA com @aluno.ifsc.edu.br; e-mails pessoais do SIGAA são ignorados. O texto é lido no seu navegador e não é enviado a nenhum servidor.</p>
          {sigaa && (
            <div className="mt-3 space-y-2">
              <Alert tone={sigaa.declared !== null && sigaa.declared !== sigaa.found ? 'pending' : 'success'}>
                {sigaa.found} aluno(s) lido(s) da lista do SIGAA
                {sigaa.declared !== null && (sigaa.declared === sigaa.found ? `, o mesmo total informado pelo SIGAA (${sigaa.declared}).` : `, mas o SIGAA informa ${sigaa.declared}. Confira se a seleção foi até o último aluno.`)}
                {sigaa.declared === null && '.'} Confira a prévia abaixo e confirme.
              </Alert>
              {sigaa.withoutUser.length > 0 && <Alert tone="pending" title="Sem usuário no SIGAA (não importados)">{sigaa.withoutUser.join(', ')}</Alert>}
            </div>
          )}
        </Card>
        <Card title="Incluir aluno">
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault()
            if (isStudentEmail(singleEmail)) void runImport([{ email: singleEmail, name: single.name.trim(), studentNumber: '' }])
          }}>
            <Field label="E-mail institucional" error={single.email && !isStudentEmail(singleEmail) ? 'Use um e-mail @aluno.ifsc.edu.br.' : undefined}>
              {(id, d) => <Input id={id} aria-describedby={d} type="email" value={single.email} onChange={(e) => setSingle({ ...single, email: e.target.value })} placeholder="nome@aluno.ifsc.edu.br" />}
            </Field>
            <Field label="Nome" hint={studentGuides.name.hint}>{(id, d) => <Input id={id} aria-describedby={d} placeholder={studentGuides.name.placeholder} value={single.name} onChange={(e) => setSingle({ ...single, name: e.target.value })} />}</Field>
            <Button type="submit" busy={action.busy === 'import'} disabled={!isStudentEmail(singleEmail)}>Incluir</Button>
          </form>
        </Card>
        <Card title="Colar lista ou importar CSV" help={ajudaTurma.colarLista}>
          <p className="mb-3 text-sm text-slate-600">Um e-mail por linha, ou CSV com cabeçalho contendo <code>email</code> e, opcionalmente, <code>nome</code> e <code>matricula</code>. Reimportar a lista corrigida atualiza nomes e matrículas, inclui quem falta e, se marcado, remove quem saiu — sem criar duplicatas.</p>
          <Field label="Lista">{(id) => <Textarea id={id} rows={6} value={text} onChange={(e) => (looksLikeSigaa(e.target.value) ? pasteSigaa(e.target.value) : setText(e.target.value))} placeholder={'Um e-mail institucional por linha:\nana.souza@aluno.ifsc.edu.br\nbruno.lima@aluno.ifsc.edu.br\n\nou um CSV com cabeçalho:\nemail,nome,matricula\nana.souza@aluno.ifsc.edu.br,Ana Souza,2026001'} />}</Field>
          <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-brand-700">
            <Upload className="size-4" aria-hidden /> Escolher arquivo CSV
            <input type="file" name="arquivo-alunos" accept=".csv,text/csv,text/plain" className="sr-only" onChange={async (event) => {
              const file = event.target.files?.[0]
              if (file) setText(await file.text())
              event.target.value = ''
            }} />
          </label>
        </Card>
        {preview && (
          <Card title="Prévia da importação">
            <p className="mb-2 text-sm">{preview.entries.length} válidos · {preview.invalid.length} inválidos · {preview.duplicates.length} repetidos na lista</p>
            {preview.invalid.length > 0 && (
              <Alert tone="pending" title="Linhas ignoradas">
                <ul className="list-disc pl-4">{preview.invalid.slice(0, 10).map((item) => <li key={item.line}>Linha {item.line}: {item.value} — {item.reason}</li>)}</ul>
              </Alert>
            )}
            <div className="mt-3 max-h-64 overflow-auto">
              {/* No celular, nome e e-mail empilhados: a tabela espremia os nomes. */}
              <ul className="divide-y divide-slate-100 text-sm sm:hidden">
                {preview.entries.map((entry) => {
                  const status = classify(entry)
                  return (
                    <li key={entry.email} className="flex items-start justify-between gap-2 py-1.5">
                      <span className="min-w-0"><span className="block font-medium">{entry.name || '—'}</span><span className="block break-all text-xs text-slate-600">{entry.email}</span></span>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </li>
                  )
                })}
              </ul>
              <table className="hidden w-full text-left text-sm sm:table">
                <thead><tr className="text-slate-600"><th className="py-1">E-mail</th><th>Nome</th><th>Situação</th></tr></thead>
                <tbody>
                  {preview.entries.map((entry) => {
                    const status = classify(entry)
                    return <tr key={entry.email} className="border-t border-slate-100"><td className="py-1 pr-2">{entry.email}</td><td className="pr-2">{entry.name || '—'}</td><td><Badge tone={status.tone}>{status.label}</Badge></td></tr>
                  })}
                </tbody>
              </table>
            </div>
            {plan && plan.missing.length > 0 && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
                <Checkbox label={`Remover da turma ${plan.missing.length} aluno(s) que não estão na lista`} hint="O registro é mantido e pode ser reativado. Ciclos já abertos não mudam." help={ajudaTurma.removerAusentes} checked={removeMissing} onChange={setRemoveMissing} />
                <p className="mt-1 text-xs text-red-800">{plan.missing.map((member) => member.name || member.email).join(', ')}</p>
              </div>
            )}
            <div className="mt-3 flex gap-2">
              <Button busy={action.busy === 'import'} disabled={preview.entries.length === 0} onClick={() => void runImport(preview.entries, removeMissing)}>Confirmar importação</Button>
              <Button variant="secondary" onClick={() => { setText(''); setSigaa(null); setSigaaText('') }}>Descartar</Button>
            </div>
          </Card>
        )}
        {action.error && <Alert tone="danger">{action.error}</Alert>}
        {summary && (
          <Alert tone="success" title="Importação concluída">
            {summary.added.length} incluídos, {summary.updated.length} atualizados, {summary.reactivated.length} reativados, {summary.removed.length} removidos, {summary.unchanged.length} sem alteração.
          </Alert>
        )}
      </div>
      <Card title={`Alunos (${(members.data ?? []).filter((m) => m.status === 'active').length} ativos)`} help={ajudaTurma.alunosTurma}>
        <p className="mb-3 text-xs text-slate-500">Alterações aqui não modificam ciclos já abertos: cada ciclo guarda o próprio retrato de participantes.</p>
        <div className="mb-3"><Input aria-label="Filtrar alunos" placeholder="Filtrar por nome, e-mail ou matrícula" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
        {members.loading ? <Spinner /> : shown.length === 0 ? <Empty title="Nenhum aluno cadastrado" /> : (
          <ul className="divide-y divide-slate-100">
            {shown.map((member) => (
              <li key={member.email} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{member.name || member.email}</p>
                  <p className="truncate text-xs text-slate-500">{member.email}{member.studentNumber ? ` · ${member.studentNumber}` : ''}</p>
                </div>
                <div className="flex items-center gap-2">
                  {member.status === 'removed' && <Badge>Removido</Badge>}
                  <Button variant="ghost" className="min-h-8 px-2 text-xs" busy={action.busy === member.email} onClick={() => void action.run(member.email, async () => {
                    await setMemberStatus(db, classId, member.email, member.status === 'active' ? 'removed' : 'active')
                    await members.reload()
                  })}>{member.status === 'active' ? 'Remover' : 'Reativar'}</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

const CyclesTab = ({ classId, classActive }: { classId: string; classActive: boolean }) => {
  const actor = useActor()
  const navigate = useNavigate()
  const cycles = useAsync(() => listCycles(db, classId, false), [classId])
  const templates = useAsync(() => listTemplatesCached(actor), [actor.uid])
  const classes = useAsync(() => listOwnClassesCached(actor), [actor.uid])
  const action = useAction()
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({ title: '', templateId: '', startAt: toLocalInput(new Date()), endAt: toLocalInput(inDays(7)) })
  const [duplicating, setDuplicating] = useState<string | null>(null)
  const [dup, setDup] = useState({ title: '', targetClassId: classId, copyProjects: true })
  const now = Date.now()

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button icon={<Plus className="size-4" aria-hidden />} disabled={!classActive} onClick={() => setCreating(true)}>Novo ciclo</Button>
      </div>
      {cycles.error && <Alert tone="danger">{cycles.error}</Alert>}
      {cycles.loading ? <Spinner /> : (cycles.data ?? []).length === 0 ? <Empty title="Nenhum ciclo de avaliação">Crie um ciclo para cadastrar projetos e critérios.</Empty> : (
        <ul className="grid gap-3">
          {(cycles.data ?? []).map((cycle) => {
            const phase = derivePhase(cycle.status, cycle.counters, cycle.startAt.toMillis(), cycle.endAt.toMillis(), now)
            const done = cycle.counters.submitted + cycle.counters.waived
            return (
              <li key={cycle.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <Link to={`/servidor/turmas/${classId}/ciclos/${cycle.id}`} className="min-w-0 flex-1">
                  <p className="font-semibold hover:text-brand-700">{cycle.title}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(cycle.startAt)} → {formatDateTime(cycle.endAt)}{cycle.counters.expected > 0 && ` · ${done}/${cycle.counters.expected} avaliações resolvidas`}</p>
                </Link>
                <div className="flex items-center gap-2">
                  <Badge tone={phaseTone(phase)}>{PHASE_LABELS[phase]}</Badge>
                  <Button variant="ghost" className="min-h-8 px-2 text-xs" icon={<Copy className="size-3.5" aria-hidden />} onClick={() => {
                    setDup({ title: `${cycle.title} (cópia)`, targetClassId: classId, copyProjects: true })
                    setDuplicating(cycle.id)
                  }}>Duplicar</Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <Card className="mt-6" title="Como criar um ciclo" help={ajudaCiclo.cicloVisaoGeral}>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li>Clique em <strong>Novo ciclo</strong>, dê um título e escolha um modelo de critérios ou deixe os critérios padrão.</li>
          <li>Confira a <strong>abertura</strong> e o <strong>encerramento</strong> e clique em <strong>Criar ciclo</strong>.</li>
          <li>O ciclo nasce como <strong>rascunho</strong>, que os alunos ainda não veem, e abre na aba Configuração.</li>
          <li>Na Configuração, escreva as orientações e ajuste critérios, rubrica, regras, liberação, comentários e visibilidade. Clique em <strong>Salvar rascunho</strong> quantas vezes quiser.</li>
          <li>Cadastre os projetos na aba <strong>Projetos</strong>. Com tudo pronto, use <strong>Validar e abrir ciclo</strong>.</li>
        </ol>
        <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50 text-sm">
          <summary className="cursor-pointer px-3 py-2 font-semibold text-brand-700">Ver em vídeo: criar um ciclo</summary>
          <HelpVideo id="criar-ciclo" className="rounded-b-lg" label="Vídeo: como criar um ciclo pelo botão Novo ciclo: título, modelo de critérios, abertura e encerramento. Ambiente de teste com dados fictícios." />
        </details>
        <details className="mt-2 rounded-lg border border-slate-200 bg-slate-50 text-sm">
          <summary className="cursor-pointer px-3 py-2 font-semibold text-brand-700">Ver em vídeo: configurar um ciclo já criado</summary>
          <HelpVideo id="configurar-ciclo" className="rounded-b-lg" label="Vídeo: como configurar um ciclo já criado na aba Configuração: orientações, critérios, rubrica, regras, visibilidade, nota acadêmica e modelo. Ambiente de teste com dados fictícios." />
        </details>
      </Card>
      <Modal title="Novo ciclo de avaliação" help={ajudaCiclo.cicloVisaoGeral} open={creating} onClose={() => setCreating(false)} busy={action.busy === 'create'} dirty={form.title.trim() !== ''} footer={
        <Button busy={action.busy === 'create'} disabled={!form.title.trim()} onClick={() => void action.run('create', async () => {
          const template = (templates.data ?? []).find((item) => item.id === form.templateId)
          const id = await createCycle(db, classId, {
            title: form.title.trim(),
            description: '',
            settings: template?.settings ?? DEFAULT_SETTINGS,
            criteria: template ? withDefaultDescriptions(template.criteria) : DEFAULT_CRITERIA,
            rubric: template?.rubric ?? DEFAULT_RUBRIC,
            startAt: fromLocalInput(form.startAt),
            endAt: fromLocalInput(form.endAt),
          })
          navigate(`/servidor/turmas/${classId}/ciclos/${id}`)
        })}>Criar ciclo</Button>
      }>
        <div className="space-y-3">
          {action.error && <Alert tone="danger">{action.error}</Alert>}
          <Field label="Título *" hint={cycleGuides.title.hint}>{(id, d) => <Input id={id} aria-describedby={d} value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={cycleGuides.title.placeholder} />}</Field>
          <Field label="Modelo de critérios" help={ajudaCiclo.modeloCriterios} hint="Os critérios padrão seguem a proposta: criatividade, qualidade técnica, usabilidade, apresentação e relevância.">
            {(id, d) => (
              <Select id={id} aria-describedby={d} value={form.templateId} onChange={(e) => setForm({ ...form, templateId: e.target.value })}>
                <option value="">Critérios padrão</option>
                {(templates.data ?? []).map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
              </Select>
            )}
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Abertura" help={ajudaCiclo.abertura}>{(id) => <Input id={id} type="datetime-local" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} />}</Field>
            <Field label="Encerramento" help={ajudaCiclo.prazo} hint={deadlineQuotaHint(form.endAt)}>{(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} />}</Field>
          </div>
        </div>
      </Modal>
      <Modal title="Duplicar ciclo" help={ajudaTurma.duplicarCiclo} open={duplicating !== null} onClose={() => setDuplicating(null)} busy={action.busy === 'dup'} footer={
        <Button busy={action.busy === 'dup'} disabled={!dup.title.trim()} onClick={() => void action.run('dup', async () => {
          const id = await duplicateCycle(db, classId, duplicating!, { classId: dup.targetClassId, title: dup.title.trim(), startAt: new Date(), endAt: inDays(7), copyProjects: dup.copyProjects })
          navigate(`/servidor/turmas/${dup.targetClassId}/ciclos/${id}`)
        })}>Duplicar como rascunho</Button>
      }>
        <div className="space-y-3">
          {action.error && <Alert tone="danger">{action.error}</Alert>}
          <p className="text-sm text-slate-600">Copia título, orientações, critérios, rubrica e opções. Avaliações e resultados não são copiados.</p>
          <Field label="Título" hint={cycleGuides.title.hint}>{(id, d) => <Input id={id} aria-describedby={d} maxLength={200} placeholder={cycleGuides.title.placeholder} value={dup.title} onChange={(e) => setDup({ ...dup, title: e.target.value })} />}</Field>
          <Field label="Turma de destino">{(id) => (
            <Select id={id} value={dup.targetClassId} onChange={(e) => setDup({ ...dup, targetClassId: e.target.value })}>
              {(classes.data ?? []).filter((item) => item.status === 'active').map((item) => <option key={item.id} value={item.id}>{item.name} ({item.year})</option>)}
            </Select>
          )}</Field>
          <Checkbox label="Copiar projetos" hint="Em outra turma, os integrantes ficam em branco." checked={dup.copyProjects} onChange={(value) => setDup({ ...dup, copyProjects: value })} />
        </div>
      </Modal>
    </>
  )
}

/** Turma visível no diretório "Encontrar turmas": qualquer aluno IFSC vê os dados básicos e pede inclusão. */
const ListingCard = ({ classId, active, onChange }: { classId: string; active: boolean; onChange: () => void }) => {
  const listed = useAsync(() => isClassListed(db, classId), [classId])
  const action = useAction()
  return (
    <Card title="Pedidos de inclusão" help={ajudaTurma.pedidosInclusao}>
      <p className="mb-3 text-sm text-slate-600">
        Visível, a turma aparece em "Encontrar turmas" para qualquer aluno @aluno.ifsc.edu.br, com nome, disciplina, curso, câmpus, período e o e-mail do responsável. Os alunos pedem para entrar e você aceita ou recusa na aba Pedidos. A lista de alunos continua visível só para os servidores da turma.
      </p>
      {listed.loading && listed.data === undefined ? <Spinner /> : (
        <Checkbox
          label="Visível para os alunos pedirem inclusão"
          hint={active ? undefined : 'Turmas arquivadas não aparecem para os alunos.'}
          disabled={!active || action.busy !== null}
          checked={listed.data === true}
          onChange={(value) => void action.run('listing', async () => {
            await setClassListed(db, classId, value)
            await listed.reload()
            onChange()
          }, value ? 'A turma aparece para os alunos em "Encontrar turmas".' : 'A turma não aparece mais para os alunos. Os pedidos já feitos continuam na aba Pedidos.')}
        />
      )}
      {(action.error || listed.error) && <div className="mt-3"><Alert tone="danger">{action.error ?? listed.error}</Alert></div>}
      {action.notice && <div className="mt-3"><Alert tone="success">{action.notice}</Alert></div>}
    </Card>
  )
}

const EditorsCard = ({ classId, ownerEmail, editors, isOwner, onChange }: { classId: string; ownerEmail: string; editors: string[]; isOwner: boolean; onChange: () => Promise<void> }) => {
  const actor = useActor()
  const action = useAction()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  // O aviso de formato só aparece ao sair do campo, para não acusar erro enquanto o e-mail é digitado.
  const [checked, setChecked] = useState(false)
  const normalized = normalizeEmail(email)
  const invalid = Boolean(email) && !isStaffEmail(normalized)
  const duplicate = normalized === normalizeEmail(ownerEmail) || editors.includes(normalized)
  const error = invalid && checked
    ? 'Use um e-mail institucional de servidor (@ifsc.edu.br).'
    : duplicate ? 'Este servidor já tem acesso.' : undefined
  const save = (next: string[], success: string) => action.run('editors', async () => {
    await setClassEditors(db, actor, classId, next)
    setEmail('')
    await onChange()
  }, success)

  return (
    <Card title="Servidores com acesso" help={ajudaTurma.servidoresAcesso}>
      <p className="mb-3 text-sm text-slate-600">
        Co-servidores gerenciam alunos, ciclos, projetos, apuração e publicação desta turma como o responsável. Somente o responsável altera esta lista e arquiva a turma.
      </p>
      <ul className="mb-3 divide-y divide-slate-100 text-sm">
        <li className="flex items-center justify-between gap-2 py-2"><span className="truncate">{ownerEmail}</span><Badge tone="success">Responsável</Badge></li>
        {editors.map((item) => (
          <li key={item} className="flex items-center justify-between gap-2 py-2">
            <span className="truncate">{item}</span>
            {isOwner
              ? <Button variant="ghost" className="min-h-8 px-2 text-xs" busy={action.busy === 'editors'} onClick={() => {
                  if (window.confirm(`Remover o acesso de ${item} a esta turma?`)) void save(editors.filter((value) => value !== item), 'Acesso removido.')
                }}>Remover<span className="sr-only"> {item}</span></Button>
              : <Badge tone="info">Co-servidor</Badge>}
          </li>
        ))}
      </ul>
      {isOwner ? (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault()
          if (normalized && !invalid && !duplicate) void save([...editors, normalized], 'Servidor adicionado. Ele verá a turma em "Minhas turmas" ao entrar.')
        }}>
          <div className="min-w-56 flex-1">
            <Field label="Adicionar servidor" error={error}>{(id, d) => <Input id={id} aria-describedby={d} type="email" placeholder="colega@ifsc.edu.br" value={email} onBlur={() => setChecked(true)} onChange={(e) => { setEmail(e.target.value); setChecked(false) }} />}</Field>
          </div>
          <Button type="submit" busy={action.busy === 'editors'} disabled={!normalized || invalid || duplicate || editors.length >= MAX_CLASS_EDITORS}>Adicionar</Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">Você acessa esta turma como co-servidor. Se não deveria ter acesso, saia da turma; só o responsável pode incluí-lo de novo.</p>
          <Button variant="ghost" className="min-h-8 px-2 text-xs" busy={action.busy === 'leave'} onClick={() => {
            if (window.confirm('Deixar esta turma? Ela some de "Minhas turmas" e só o responsável pode incluí-lo de novo.')) {
              void action.run('leave', async () => {
                await leaveClass(db, actor, classId)
                navigate('/servidor')
              })
            }
          }}>Deixar a turma</Button>
        </div>
      )}
      {editors.length >= MAX_CLASS_EDITORS && <p className="mt-2 text-xs text-slate-500">Limite de {MAX_CLASS_EDITORS} co-servidores atingido.</p>}
      {action.error && <div className="mt-3"><Alert tone="danger">{action.error}</Alert></div>}
      {action.notice && <div className="mt-3"><Alert tone="success">{action.notice}</Alert></div>}
    </Card>
  )
}

const ClassPage = () => {
  const { classId = '' } = useParams()
  const actor = useActor()
  const navigate = useNavigate()
  const turma = useAsync(() => getClassCached(classId), [classId])
  const action = useAction()
  const { tab, invalid, pathOf, select } = useRouteTab(CLASS_TABS, 'cycles', classPath(classId))
  const [dupOpen, setDupOpen] = useState(false)
  const [dupForm, setDupForm] = useState({ name: '', copyMembers: true })
  const pendingRequests = useAsync(() => countPendingJoinRequests(db, classId), [classId])

  if (invalid) return <Navigate to={pathOf('cycles')} replace />
  if (turma.loading && !turma.data) return <Spinner />
  if (turma.error || !turma.data) return <Alert tone="danger">{turma.error ?? 'Turma não encontrada.'}</Alert>
  const data = turma.data

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Minhas turmas', to: '/servidor' }, { label: data.name }]}
        title={hasClassColor(data.color) ? <span className="flex items-center gap-3"><ColorDot hex={classColor(data.color).hex} className="size-4" />{data.name}</span> : data.name}
        subtitle={<>{[data.subject, data.course, data.campus].filter(Boolean).join(' · ')} {data.year}{data.semester ? `/${data.semester}` : ''} {data.status === 'archived' && <Badge>Arquivada</Badge>}</>}
      />
      <Tabs items={[
        { id: 'cycles', label: 'Ciclos de avaliação' },
        { id: 'members', label: 'Alunos' },
        { id: 'requests', label: pendingRequests.data ? `Pedidos (${pendingRequests.data})` : 'Pedidos' },
        { id: 'settings', label: 'Dados da turma' },
      ]} active={tab} onChange={(id) => select(id as keyof typeof CLASS_TABS)} />
      <div className="mt-6">
        {tab === 'cycles' && <CyclesTab classId={classId} classActive={data.status === 'active'} />}
        {tab === 'members' && <MembersTab classId={classId} />}
        {tab === 'requests' && <JoinRequestsTab classId={classId} onChange={() => void pendingRequests.reload()} />}
        {tab === 'settings' && (
          <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
            <Card title="Editar turma" help={ajudaTurma.turma}>
              {action.error && <div className="mb-3"><Alert tone="danger">{action.error}</Alert></div>}
              {action.notice && <div className="mb-3"><Alert tone="success">{action.notice}</Alert></div>}
              <ClassForm initial={data} submitLabel="Salvar" busy={action.busy === 'save'} onSubmit={(input) => void action.run('save', async () => {
                await updateClass(db, classId, input)
                await turma.reload()
              }, 'Turma atualizada.')} />
            </Card>
            <div className="space-y-6">
              <Card title="Duplicar" help={ajudaTurma.duplicarTurma}>
                <p className="mb-3 text-sm text-slate-600">Cria outra turma com a mesma estrutura, opcionalmente com os alunos ativos.</p>
                <Button variant="secondary" onClick={() => { setDupForm({ name: `${data.name} (cópia)`, copyMembers: true }); setDupOpen(true) }}>Duplicar turma</Button>
              </Card>
              <ListingCard key={data.status} classId={classId} active={data.status === 'active'} onChange={() => void pendingRequests.reload()} />
              <EditorsCard classId={classId} ownerEmail={data.ownerEmail} editors={data.editorEmails ?? []} isOwner={data.ownerUid === actor.uid} onChange={turma.reload} />
              {data.ownerUid === actor.uid && (
                <Card title="Arquivar" help={ajudaTurma.arquivarTurma}>
                  <p className="mb-3 text-sm text-slate-600">Turmas arquivadas não aceitam novos ciclos nem avaliações e deixam de aparecer para os alunos pedirem inclusão. Resultados publicados continuam disponíveis.</p>
                  <Button variant={data.status === 'active' ? 'danger' : 'secondary'} busy={action.busy === 'archive'} onClick={() => void action.run('archive', async () => {
                    await updateClass(db, classId, { ...data, status: data.status === 'active' ? 'archived' : 'active' })
                    await turma.reload()
                  })}>{data.status === 'active' ? 'Arquivar turma' : 'Reativar turma'}</Button>
                </Card>
              )}
            </div>
          </div>
        )}
      </div>
      <Modal title="Duplicar turma" help={ajudaTurma.duplicarTurma} open={dupOpen} onClose={() => setDupOpen(false)} busy={action.busy === 'dup'} footer={
        <Button busy={action.busy === 'dup'} disabled={!dupForm.name.trim()} onClick={() => void action.run('dup', async () => {
          const id = await duplicateClass(db, actor, classId, { name: dupForm.name.trim(), copyMembers: dupForm.copyMembers })
          setDupOpen(false)
          navigate(`/servidor/turmas/${id}`)
        })}>Duplicar</Button>
      }>
        <div className="space-y-3">
          <Field label="Nome da nova turma" hint={classGuides.name.hint}>{(id, d) => <Input id={id} aria-describedby={d} maxLength={120} placeholder={classGuides.name.placeholder} value={dupForm.name} onChange={(e) => setDupForm({ ...dupForm, name: e.target.value })} />}</Field>
          <Checkbox label="Copiar alunos ativos" checked={dupForm.copyMembers} onChange={(value) => setDupForm({ ...dupForm, copyMembers: value })} />
        </div>
      </Modal>
    </>
  )
}

export default ClassPage
