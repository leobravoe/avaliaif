import { useEffect, useMemo, useState } from 'react'
import { Download, ExternalLink, Pencil, Plus, QrCode, Trash2, Upload } from 'lucide-react'
import { DEFAULT_PROJECT_CATEGORY, MAX_CATEGORY_LENGTH, parseProjects, planProjectSync, projectCategory, projectsToCsv } from '@avaliaif/shared'
import { db } from '../../../config/firebase.ts'
import { useAction } from '../../../hooks/useAsync.ts'
import { type ProjectInput, deleteProject, importProjects, saveProject } from '../../../services/operations.ts'
import { Alert, Badge, Button, Card, Checkbox, Empty, Field, HelpButton, Input, Modal, Textarea, cx } from '../../../components/ui/index.tsx'
import { ajudaCiclo } from '../../../help/ciclo.ts'
import type { CycleContext } from './types.ts'
import { ReleasePanel } from './ReleasePanel.tsx'
import { entryUrl } from '../../../routing.ts'
import { HelpVideo } from '../../../components/ui/HelpVideo.tsx'
import { projectGuides } from '../../../utils/fieldGuides.ts'

const emptyProject = (order: number): ProjectInput => ({
  title: '',
  description: '',
  teamName: '',
  category: DEFAULT_PROJECT_CATEGORY,
  memberEmails: [],
  memberNames: [],
  imageUrl: '',
  repositoryUrl: '',
  applicationUrl: '',
  videoUrl: '',
  instructions: '',
  order,
})

const validUrl = (value: string) => !value || /^https:\/\/\S+$/.test(value)

/**
 * Link do QR Code de um projeto. Com votação do público geral, aponta para a página pública, que
 * leva os alunos da turma à avaliação obrigatória deles; sem ela, vai direto à avaliação da turma.
 */
const evaluationLink = (classId: string, cycleId: string, projectId: string, publicVoting: boolean) =>
  publicVoting
    ? entryUrl(`/aluno/publico/${classId}/${cycleId}/avaliar/${projectId}`)
    : entryUrl(`/aluno/turmas/${classId}/ciclos/${cycleId}/avaliar/${projectId}`)

const publicCycleLink = (classId: string, cycleId: string) => entryUrl(`/aluno/publico/${classId}/${cycleId}`)

const QrModal = ({ url, title, onClose }: { url: string | null; title: string; onClose: () => void }) => {
  const [image, setImage] = useState<string | null>(null)
  useEffect(() => {
    if (!url) return
    let active = true
    void import('qrcode').then((qr) => qr.toDataURL(url, { width: 512, margin: 2, errorCorrectionLevel: 'M' })).then((data) => active && setImage(data))
    return () => { active = false }
  }, [url])
  return (
    <Modal title={`QR Code — ${title}`} help={ajudaCiclo.qrCode} open={url !== null} onClose={onClose} footer={
      <>
        {image && <a className="inline-flex min-h-10 items-center rounded-lg px-4 text-sm font-semibold text-brand-700 hover:bg-brand-50" href={image} download={`qrcode-${title}.png`}>Baixar PNG</a>}
        <Button onClick={() => window.print()}>Imprimir</Button>
      </>
    }>
      <div className="text-center">
        {image ? <img src={image} alt={`QR Code para avaliar ${title}`} className="mx-auto size-64" /> : <p>Gerando…</p>}
        <p className="mt-2 text-lg font-semibold">{title}</p>
        <p className="break-all text-xs text-slate-500">{url}</p>
        <p className="mt-2 text-xs text-slate-600">O link exige login institucional e só abre o formulário para alunos com essa atribuição.</p>
      </div>
    </Modal>
  )
}

const IMPORT_EXAMPLE = [
  'Clique aqui e cole (Ctrl + V) as células copiadas da planilha,',
  'da linha de títulos (Grupo, Nome, Categoria) até o último grupo.',
  '',
  'Cada grupo vira um projeto, por exemplo:',
  'Grupo A - Old Kiri → equipe "Grupo A", projeto "Old Kiri"',
  'Nome → os integrantes, um por linha na mesma célula',
  'Categoria → Jogos, Sistemas… (opcional)',
].join('\n')

const downloadText = (content: string, fileName: string) => {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const SHEET_EXAMPLE = [
  { group: 'Grupo A - Old Kiri', names: ['Ana Souza', 'Bruno Lima', 'Carla Prado'], category: 'Jogos' },
  { group: 'Grupo B - Nextage', names: ['Daniel Rocha', 'Elisa Martins', 'Felipe Costa'], category: 'Sistemas' },
]

/** Como a planilha deve estar organizada, no estilo de um editor de planilhas, com nomes fictícios. */
const SheetExample = () => {
  const head = 'border border-slate-300 bg-slate-100 px-2 py-0.5 text-center text-[11px] font-normal text-slate-500'
  const cell = 'border border-slate-300 px-2 py-1 align-bottom'
  const selected = 'border-sky-400 bg-sky-100'
  return (
    <figure className="mt-2">
      <div className="overflow-x-auto rounded-md border border-slate-300 bg-white">
        <table className="w-full min-w-[22rem] border-collapse text-xs text-slate-800" aria-describedby="planilha-exemplo-legenda">
          <thead>
            <tr><th className={cx(head, 'w-8')} aria-hidden /><th className={head}>A</th><th className={head}>B</th><th className={head}>C</th></tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row" className={head}>1</th>
              <td className={cx(cell, selected, 'text-center font-semibold')}>Grupo</td>
              <td className={cx(cell, selected, 'text-center font-semibold')}>Nome</td>
              <td className={cx(cell, selected, 'text-center font-semibold')}>Categoria</td>
            </tr>
            {SHEET_EXAMPLE.map((row, index) => (
              <tr key={row.group}>
                <th scope="row" className={head}>{index + 2}</th>
                <td className={cx(cell, selected)}>{row.group}</td>
                <td className={cx(cell, selected)}>{row.names.map((name) => <span key={name} className="block">{name}</span>)}</td>
                <td className={cx(cell, selected)}>{row.category}</td>
              </tr>
            ))}
            <tr>
              <th scope="row" className={head}>4</th>
              <td className={cell}>Grupo C - …</td>
              <td className={cell}>…</td>
              <td className={cell}>…</td>
            </tr>
          </tbody>
        </table>
      </div>
      <figcaption id="planilha-exemplo-legenda" className="mt-1 text-xs text-slate-600">
        Exemplo com nomes fictícios. <strong>Coluna A</strong>: "Grupo A - Título do trabalho". <strong>Coluna B</strong>: os integrantes, um por linha na mesma célula. <strong>Coluna C</strong> (opcional): a categoria, como Jogos ou Sistemas; sem ela, o projeto fica em "Projetos". A linha de títulos (Grupo, Nome, Categoria) indica qual coluna é qual. Para quebrar a linha dentro da célula, use <kbd className="rounded border border-slate-300 bg-white px-1">Alt</kbd> + <kbd className="rounded border border-slate-300 bg-white px-1">Enter</kbd> no Google Planilhas e no Excel, ou <kbd className="rounded border border-slate-300 bg-white px-1">Ctrl</kbd> + <kbd className="rounded border border-slate-300 bg-white px-1">Enter</kbd> no LibreOffice. Em azul, a área a selecionar: dos títulos até a última categoria.
      </figcaption>
    </figure>
  )
}

const ImportProjectsModal = ({ context, open, onClose }: { context: CycleContext; open: boolean; onClose: () => void }) => {
  const { classId, cycleId, members, projects } = context
  const action = useAction()
  const [text, setText] = useState('')
  const roster = useMemo(() => members.filter((member) => member.status === 'active').map((member) => ({ email: member.email, name: member.name || member.email })), [members])
  const result = useMemo(() => (text.trim() ? parseProjects(text, roster, projects.map((project) => project.id)) : null), [text, roster, projects])
  const errors = result?.issues.filter((issue) => issue.severity === 'error') ?? []
  const warnings = result?.issues.filter((issue) => issue.severity === 'warning') ?? []
  const [removeMissing, setRemoveMissing] = useState(true)
  const plan = useMemo(() => (result ? planProjectSync(projects, result.projects) : null), [result, projects])
  const assigned = new Set(result?.projects.flatMap((project) => project.members.map((member) => member.email)) ?? [])
  const leftOut = roster.filter((person) => !assigned.has(person.email))

  return (
    <Modal title="Importar projetos" help={ajudaCiclo.importarProjetos} open={open} onClose={onClose} busy={action.busy === 'import'} dirty={text.trim() !== ''} footer={
      <>
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button busy={action.busy === 'import'} disabled={!result || result.projects.length === 0 || errors.length > 0} onClick={() => result && void action.run('import', async () => {
          await importProjects(db, classId, cycleId, result.projects, { removeMissing })
          setText('')
          onClose()
          await context.reload()
        })}>Importar {result?.projects.length ?? 0} projeto(s)</Button>
      </>
    }>
      <div className="space-y-3 text-sm">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="font-semibold">Copiar da planilha (Google Planilhas, Excel ou LibreOffice)</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            <li>Abra a aba com os grupos. Use uma coluna com <em>Grupo A - Título do trabalho</em>; ao lado, os nomes dos integrantes e, se quiser, a categoria. Organize assim:<SheetExample /></li>
            <li>Selecione com o mouse da linha de títulos até o último grupo. Os títulos "Grupo", "Nome" e "Categoria" indicam o conteúdo de cada coluna.</li>
            <li>Copie com <kbd className="rounded border border-slate-300 bg-white px-1 text-xs">Ctrl</kbd> + <kbd className="rounded border border-slate-300 bg-white px-1 text-xs">C</kbd> e cole no campo abaixo com <kbd className="rounded border border-slate-300 bg-white px-1 text-xs">Ctrl</kbd> + <kbd className="rounded border border-slate-300 bg-white px-1 text-xs">V</kbd>.</li>
            <li>Confira a prévia: cada grupo vira um projeto, e os nomes são ligados aos alunos da turma. Os nomes devem ser iguais ao cadastro; só acentos e maiúsculas são desconsiderados. Um nome diferente aparece como erro, com o nome cadastrado, para você corrigir na planilha.</li>
          </ol>
          <p className="mt-1 text-xs text-slate-600">Os nomes podem estar numa só célula (um por linha), em células lado a lado ou em linhas abaixo do grupo, quando a célula do grupo é mesclada.</p>
          <details className="mt-2">
            <summary className="cursor-pointer font-semibold text-brand-700">Ver o passo a passo em vídeo</summary>
            <HelpVideo id="projetos-planilha" className="mt-2 rounded-lg" label="Vídeo: como copiar os grupos de uma planilha e colar no AvaliaIF. Os nomes dos alunos aparecem borrados." />
          </details>
        </div>
        <p className="text-slate-600">
          Também aceita CSV com cabeçalho <code>titulo, equipe, categoria, ordem, integrantes</code> e, opcionalmente, <code>descricao, repositorio, aplicacao, video</code>, com integrantes por nome ou e-mail.
          Reimportar a lista corrigida atualiza os projetos de mesmo título (ou da mesma equipe) e, se marcado, exclui os que não estão mais nela.
        </p>
        <Field label="Cole aqui os grupos">{(id) => <Textarea id={id} rows={7} value={text} placeholder={IMPORT_EXAMPLE} onChange={(e) => setText(e.target.value)} />}</Field>
        <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-brand-700">
          <Upload className="size-4" aria-hidden /> Escolher arquivo CSV
          <input type="file" name="arquivo-projetos" accept=".csv,.tsv,.txt,text/csv,text/plain" className="sr-only" onChange={async (event) => {
            const file = event.target.files?.[0]
            if (file) setText(await file.text())
            event.target.value = ''
          }} />
        </label>
        {errors.length > 0 && <Alert tone="danger" title="Corrija antes de importar"><ul className="list-disc pl-4">{errors.map((issue, i) => <li key={i}>Linha {issue.line}: {issue.message}</li>)}</ul></Alert>}
        {warnings.length > 0 && <Alert tone="pending" title="Confira"><ul className="list-disc pl-4">{warnings.map((issue, i) => <li key={i}>Linha {issue.line}: {issue.message}</li>)}</ul></Alert>}
        {result && result.projects.length > 0 && (
          <div className="overflow-x-auto">
            {/* No celular, um cartão por projeto: a tabela espremia os nomes dos integrantes. */}
            <ul className="divide-y divide-slate-100 sm:hidden">
              {result.projects.map((project, index) => (
                <li key={project.id} className="py-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium">{project.order}. {project.title}</p>
                    <Badge tone={plan?.targets[index]?.existing ? 'pending' : 'success'}>{plan?.targets[index]?.existing ? 'Atualizar' : 'Novo'}</Badge>
                  </div>
                  <p className="text-slate-600">
                    {project.teamName || 'Sem equipe'} · {project.category || <span className="text-slate-500">{plan?.targets[index]?.existing ? 'mantém a categoria atual' : DEFAULT_PROJECT_CATEGORY}</span>}
                  </p>
                  <p className="text-slate-600">Integrantes: {project.members.map((member) => member.name).join(', ') || 'nenhum'}</p>
                </li>
              ))}
            </ul>
            <table className="hidden w-full text-left sm:table">
              <thead><tr className="text-slate-600"><th className="py-1 pr-2">Projeto</th><th className="pr-2">Equipe</th><th className="pr-2">Categoria</th><th className="pr-2">Integrantes</th><th>Ação</th></tr></thead>
              <tbody>
                {result.projects.map((project, index) => (
                  <tr key={project.id} className="border-t border-slate-100 align-top">
                    <td className="py-1 pr-2 font-medium">{project.order}. {project.title}</td>
                    <td className="pr-2">{project.teamName || '—'}</td>
                    <td className="pr-2">{project.category || <span className="text-slate-500">{plan?.targets[index]?.existing ? 'mantém a atual' : DEFAULT_PROJECT_CATEGORY}</span>}</td>
                    <td className="pr-2">{project.members.map((member) => <span key={member.email} className="block">{member.name}</span>)}</td>
                    <td><Badge tone={plan?.targets[index]?.existing ? 'pending' : 'success'}>{plan?.targets[index]?.existing ? 'Atualizar' : 'Novo'}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {plan && plan.missing.length > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3">
            <Checkbox label={`Excluir ${plan.missing.length} projeto(s) do ciclo que não estão na lista`} hint="Deixa o ciclo exatamente igual à planilha." help={ajudaCiclo.excluirAusentes} checked={removeMissing} onChange={setRemoveMissing} />
            <p className="mt-1 text-xs text-red-800">{plan.missing.map((project) => project.title).join(', ')}</p>
          </div>
        )}
        {result && leftOut.length > 0 && <Alert tone="info" title={`${leftOut.length} alunos ativos sem projeto nesta lista`}>{leftOut.map((person) => person.name).join(', ')}</Alert>}
        {action.error && <Alert tone="danger">{action.error}</Alert>}
      </div>
    </Modal>
  )
}

const ProjectsTab = ({ context }: { context: CycleContext }) => {
  const { classId, cycleId, cycle, projects, members } = context
  const editable = cycle.status === 'draft' || cycle.status === 'editing'
  const action = useAction()
  const [editing, setEditing] = useState<{ id: string | null; form: ProjectInput; original?: string } | null>(null)
  const [memberFilter, setMemberFilter] = useState('')
  const [qr, setQr] = useState<{ url: string; title: string } | null>(null)
  const [importing, setImporting] = useState(false)
  const activeMembers = members.filter((member) => member.status === 'active')
  const nameOf = new Map(members.map((member) => [member.email, member.name || member.email]))
  const takenBy = new Map(projects.flatMap((project) => project.memberEmails.map((email) => [email, project] as const)))
  const unassigned = activeMembers.filter((member) => !takenBy.has(member.email))

  const toggleMember = (email: string) => {
    if (!editing) return
    const has = editing.form.memberEmails.includes(email)
    const memberEmails = has ? editing.form.memberEmails.filter((item) => item !== email) : [...editing.form.memberEmails, email]
    setEditing({ ...editing, form: { ...editing.form, memberEmails, memberNames: memberEmails.map((item) => nameOf.get(item) ?? item) } })
  }
  const urlFields = ['repositoryUrl', 'applicationUrl', 'videoUrl', 'imageUrl'] as const
  const formValid = editing && editing.form.title.trim() && urlFields.every((key) => validUrl(editing.form[key]))

  return (
    <div className="space-y-4">
      <ReleasePanel context={context} />
      {cycle.settings.publicVoting === true && (
        <Card title="Votação do público geral" help={ajudaCiclo.linkPublico}>
          <p className="text-sm text-slate-600">Qualquer aluno @aluno.ifsc.edu.br com este link pode votar nos projetos{editable ? ', depois que o ciclo for aberto' : ''}. Alunos da turma que usarem o link são levados às próprias avaliações obrigatórias. Os QR Codes dos projetos também levam à votação.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="max-w-full break-all rounded bg-slate-100 px-2 py-1 text-xs">{publicCycleLink(classId, cycleId)}</code>
            <Button variant="secondary" className="min-h-8" onClick={() => void navigator.clipboard?.writeText(publicCycleLink(classId, cycleId))}>Copiar link</Button>
            {!editable && <Button variant="ghost" className="min-h-8" icon={<QrCode className="size-4" aria-hidden />} onClick={() => setQr({ url: publicCycleLink(classId, cycleId), title: `${cycle.title} — público geral` })}>QR Code do ciclo</Button>}
          </div>
        </Card>
      )}
      {!editable && <Alert tone="info">Projetos e integrantes ficam fixos após a abertura do ciclo.{cycle.status === 'open' ? ' Para alterá-los, pause as avaliações na aba Configuração.' : ''}</Alert>}
      {cycle.status === 'editing' && <Alert tone="pending">Ciclo em edição. Mudanças em projetos e integrantes valem ao reabrir as avaliações; avaliações de um projeto excluído ficam guardadas, mas deixam de contar.</Alert>}
      {editable && unassigned.length > 0 && projects.length > 0 && (
        <Alert tone="pending" title={`${unassigned.length} alunos ativos sem projeto`}>{unassigned.slice(0, 8).map((m) => m.name || m.email).join(', ')}{unassigned.length > 8 ? '…' : ''}</Alert>
      )}
      {action.error && <Alert tone="danger">{action.error}</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        {projects.length > 0 && (
          <Button variant="ghost" icon={<Download className="size-4" aria-hidden />} onClick={() => downloadText(projectsToCsv(projects), 'projetos.csv')}>Exportar CSV</Button>
        )}
        {editable && <Button variant="secondary" icon={<Upload className="size-4" aria-hidden />} onClick={() => setImporting(true)}>Importar projetos</Button>}
        {editable && <Button icon={<Plus className="size-4" aria-hidden />} onClick={() => { const form = emptyProject(projects.length + 1); setEditing({ id: null, form, original: JSON.stringify(form) }) }}>Novo projeto</Button>}
      </div>
      {projects.length === 0 ? <Empty title="Nenhum projeto cadastrado">Cadastre os projetos e selecione os integrantes entre os alunos da turma.</Empty> : (
        <ul className="grid gap-4 md:grid-cols-2">
          {projects.map((project) => (
            <li key={project.id}>
              <Card title={<span>{project.order ? `${project.order}. ` : ''}{project.title}</span>} actions={
                <>
                  {!editable && <Button variant="ghost" className="min-h-8 px-2" aria-label={`QR Code de ${project.title}`} onClick={() => setQr({ url: evaluationLink(classId, cycleId, project.id, cycle.settings.publicVoting === true), title: project.title })}><QrCode className="size-4" aria-hidden /></Button>}
                  {editable && (
                    <>
                      <Button variant="ghost" className="min-h-8 px-2" aria-label={`Editar ${project.title}`} onClick={() => {
                        const { id, createdAt: _c, updatedAt: _u, ...form } = project
                        setEditing({ id, form, original: JSON.stringify(form) })
                      }}><Pencil className="size-4" aria-hidden /></Button>
                      <Button variant="ghost" className="min-h-8 px-2" aria-label={`Excluir ${project.title}`} busy={action.busy === project.id} onClick={() => {
                        if (window.confirm(`Excluir o projeto "${project.title}"?`)) void action.run(project.id, async () => { await deleteProject(db, classId, cycleId, project.id); await context.reload() })
                      }}><Trash2 className="size-4" aria-hidden /></Button>
                    </>
                  )}
                </>
              }>
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-700">{project.teamName}<Badge tone="info">{projectCategory(project)}</Badge></p>
                {project.description && <p className="mt-1 line-clamp-3 text-sm text-slate-600">{project.description}</p>}
                <p className="mt-2 text-xs text-slate-500">Integrantes ({project.memberEmails.length}): {project.memberNames.join(', ') || 'nenhum'}</p>
                <div className="mt-2 flex flex-wrap gap-3 text-sm">
                  {project.repositoryUrl && <a className="inline-flex items-center gap-1 text-brand-700 hover:underline" href={project.repositoryUrl} target="_blank" rel="noreferrer">Repositório <ExternalLink className="size-3" aria-hidden /></a>}
                  {project.applicationUrl && <a className="inline-flex items-center gap-1 text-brand-700 hover:underline" href={project.applicationUrl} target="_blank" rel="noreferrer">Aplicação <ExternalLink className="size-3" aria-hidden /></a>}
                  {project.videoUrl && <a className="inline-flex items-center gap-1 text-brand-700 hover:underline" href={project.videoUrl} target="_blank" rel="noreferrer">Vídeo <ExternalLink className="size-3" aria-hidden /></a>}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Modal title={editing?.id ? 'Editar projeto' : 'Novo projeto'} open={editing !== null} onClose={() => setEditing(null)} busy={action.busy === 'save'} dirty={editing !== null && JSON.stringify(editing.form) !== editing.original} footer={
        <Button busy={action.busy === 'save'} disabled={!formValid} onClick={() => editing && void action.run('save', async () => {
          await saveProject(db, classId, cycleId, editing.id, { ...editing.form, title: editing.form.title.trim() })
          setEditing(null)
          await context.reload()
        })}>Salvar projeto</Button>
      }>
        {editing && (
          <div className="space-y-3">
            {action.error && <Alert tone="danger">{action.error}</Alert>}
            <Field label="Título *" hint={projectGuides.title.hint}>{(id, d) => <Input id={id} aria-describedby={d} value={editing.form.title} maxLength={200} placeholder={projectGuides.title.placeholder} onChange={(e) => setEditing({ ...editing, form: { ...editing.form, title: e.target.value } })} />}</Field>
            <Field label="Categoria" help={ajudaCiclo.categoria} hint={'Agrupa e compara os projetos nos resultados, como "Jogos" ou "Sistemas".'}>{(id) => (
              <>
                <Input id={id} list="categorias-ciclo" value={editing.form.category ?? ''} maxLength={MAX_CATEGORY_LENGTH} placeholder={DEFAULT_PROJECT_CATEGORY} onChange={(e) => setEditing({ ...editing, form: { ...editing.form, category: e.target.value } })} />
                <datalist id="categorias-ciclo">{[...new Set([DEFAULT_PROJECT_CATEGORY, ...projects.map(projectCategory)])].map((category) => <option key={category} value={category} />)}</datalist>
              </>
            )}</Field>
            <div className="grid grid-cols-[2fr_1fr] gap-3">
              <Field label="Nome da equipe" hint={projectGuides.teamName.hint}>{(id, d) => <Input id={id} aria-describedby={d} value={editing.form.teamName} maxLength={120} placeholder={projectGuides.teamName.placeholder} onChange={(e) => setEditing({ ...editing, form: { ...editing.form, teamName: e.target.value } })} />}</Field>
              <Field label="Ordem" help={ajudaCiclo.ordem}>{(id) => <Input id={id} type="number" value={editing.form.order} onChange={(e) => setEditing({ ...editing, form: { ...editing.form, order: Math.round(Number(e.target.value)) } })} />}</Field>
            </div>
            <Field label="Descrição">{(id) => <Textarea id={id} value={editing.form.description} maxLength={5000} placeholder={projectGuides.description.placeholder} onChange={(e) => setEditing({ ...editing, form: { ...editing.form, description: e.target.value } })} />}</Field>
            {urlFields.map((key) => (
              <Field key={key} label={{ repositoryUrl: 'Link do repositório', applicationUrl: 'Link da aplicação', videoUrl: 'Link do vídeo', imageUrl: 'Imagem de apresentação (URL)' }[key]} error={validUrl(editing.form[key]) ? undefined : 'Use um endereço https://'}>
                {(id, d) => <Input id={id} aria-describedby={d} type="url" placeholder={projectGuides.urls[key]} value={editing.form[key]} onChange={(e) => setEditing({ ...editing, form: { ...editing.form, [key]: e.target.value.trim() } })} />}
              </Field>
            ))}
            <Field label="Instruções complementares">{(id) => <Textarea id={id} value={editing.form.instructions} maxLength={5000} placeholder={projectGuides.instructions.placeholder} onChange={(e) => setEditing({ ...editing, form: { ...editing.form, instructions: e.target.value } })} />}</Field>
            <fieldset>
              <legend className="sr-only">Integrantes ({editing.form.memberEmails.length})</legend>
              {/* Rótulo visível fora da legenda: o "?" dentro dela entraria no nome do grupo. */}
              <div className="mb-1 flex items-center gap-1.5">
                <span className="text-sm font-medium text-slate-700" aria-hidden>Integrantes ({editing.form.memberEmails.length})</span>
                <HelpButton topic={ajudaCiclo.integrantes} />
              </div>
              <Input aria-label="Filtrar alunos" placeholder="Filtrar alunos" value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)} />
              <div className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {activeMembers.filter((member) => !memberFilter || `${member.name} ${member.email}`.toLowerCase().includes(memberFilter.toLowerCase())).map((member) => {
                  const other = takenBy.get(member.email)
                  const inOther = other && other.id !== editing.id
                  return (
                    <div key={member.email} className="flex items-center justify-between gap-2">
                      <Checkbox label={member.name || member.email} hint={member.name ? member.email : undefined} checked={editing.form.memberEmails.includes(member.email)} onChange={() => toggleMember(member.email)} />
                      {inOther && <Badge tone="pending">{other.title}</Badge>}
                    </div>
                  )
                })}
              </div>
            </fieldset>
          </div>
        )}
      </Modal>
      <ImportProjectsModal context={context} open={importing} onClose={() => setImporting(false)} />
      <QrModal url={qr?.url ?? null} title={qr?.title ?? ''} onClose={() => setQr(null)} />
    </div>
  )
}

export default ProjectsTab
