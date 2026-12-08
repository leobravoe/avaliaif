import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { classColor, hasClassColor } from '@avaliaif/shared'
import { db } from '../../config/firebase.ts'
import { useActor } from '../../contexts/AuthContext.tsx'
import { useAction, useAsync } from '../../hooks/useAsync.ts'
import { countPendingJoinRequests, createClass, listPendingSignatures } from '../../services/operations.ts'
import { listOwnClassesCached } from '../../services/cachedReads.ts'
import { PageHeader } from '../../components/layout/Shell.tsx'
import { Alert, Badge, Button, Card, Checkbox, ColorDot, Empty, Modal, Spinner, cx } from '../../components/ui/index.tsx'
import { ClassForm } from './ClassForm.tsx'
import { HelpVideo } from '../../components/ui/HelpVideo.tsx'
import { ajudaTurma } from '../../help/turma.ts'

const ClassesPage = () => {
  const actor = useActor()
  const navigate = useNavigate()
  const classes = useAsync(() => listOwnClassesCached(actor), [actor.uid])
  // Pedidos de inclusão pendentes, por turma ativa (uma leitura de contagem cada). Uma contagem que
  // falhar só deixa o cartão sem o selo; a aba Pedidos da turma mostra o erro.
  const pending = useAsync(async () => {
    const active = (classes.data ?? []).filter((item) => item.status === 'active')
    const counts = await Promise.allSettled(active.map((item) => countPendingJoinRequests(db, item.id)))
    return new Map(active.map((item, index) => [item.id, counts[index]!.status === 'fulfilled' ? (counts[index] as PromiseFulfilledResult<number>).value : 0]))
  }, [classes.data])
  // Certificados que esperam a assinatura deste servidor (uma consulta por turma ativa).
  const signatures = useAsync(async () => (classes.data ? listPendingSignatures(db, actor, classes.data) : []), [classes.data])
  const action = useAction()
  const [creating, setCreating] = useState(false)
  const [createDirty, setCreateDirty] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const visible = (classes.data ?? [])
    .filter((item) => showArchived || item.status === 'active')
    .sort((a, b) => b.year - a.year || a.name.localeCompare(b.name, 'pt-BR'))

  return (
    <>
      <PageHeader
        title="Minhas turmas"
        subtitle="Turmas sob sua responsabilidade e as compartilhadas com você. Somente servidores adicionados pelo responsável têm acesso."
        actions={<Button icon={<Plus className="size-4" aria-hidden />} onClick={() => setCreating(true)}>Nova turma</Button>}
      />
      {classes.error && <Alert tone="danger">{classes.error}</Alert>}
      {signatures.error && <div className="mb-4"><Alert tone="danger">{signatures.error}</Alert></div>}
      {(signatures.data?.length ?? 0) > 0 && (
        <div className="mb-4">
          <Alert tone="pending" title="Certificados aguardando sua assinatura">
            <ul className="mt-1 space-y-0.5">
              {signatures.data!.map((item) => (
                <li key={`${item.classId}/${item.cycleId}`}>
                  <Link className="font-semibold text-brand-700 underline" to={`/servidor/turmas/${item.classId}/ciclos/${item.cycleId}/publicacao`}>{item.cycleTitle}</Link>
                  <span className="text-slate-600"> — {item.className}</span>
                </li>
              ))}
            </ul>
          </Alert>
        </div>
      )}
      <div className="mb-4"><Checkbox label="Mostrar turmas arquivadas" checked={showArchived} onChange={setShowArchived} /></div>
      {classes.loading ? <Spinner /> : visible.length === 0 ? (
        <Empty title="Nenhuma turma ainda">Crie uma turma e importe a lista de alunos para começar.</Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => {
            // Branco (padrão) mantém o cartão como antes; as outras cores ganham faixa e ponto.
            const color = hasClassColor(item.color) ? classColor(item.color) : null
            return (
            <li key={item.id}>
              <Link
                to={`/servidor/turmas/${item.id}`}
                className={cx('block h-full rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:ring-brand-600', color && 'border-l-8')}
                style={color ? { borderLeftColor: color.hex } : undefined}
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-semibold">{color && <ColorDot hex={color.hex} />}{item.name}</h2>
                  <span className="flex shrink-0 gap-1">
                    {(pending.data?.get(item.id) ?? 0) > 0 && <Badge tone="pending">{pending.data!.get(item.id)} pedido{pending.data!.get(item.id)! > 1 ? 's' : ''}</Badge>}
                    {item.ownerUid !== actor.uid && <Badge tone="info">Compartilhada</Badge>}
                    {item.status === 'archived' && <Badge>Arquivada</Badge>}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-600">{[item.subject, item.course, item.campus].filter(Boolean).join(' · ') || 'Sem detalhes'}</p>
                <p className="mt-2 text-xs text-slate-500">{item.year}{item.semester ? `/${item.semester}` : ''}{item.ownerUid !== actor.uid ? ` · responsável: ${item.ownerEmail}` : ''}</p>
              </Link>
            </li>
            )
          })}
        </ul>
      )}
      <Modal title="Nova turma" help={ajudaTurma.turma} open={creating} onClose={() => { setCreating(false); setCreateDirty(false) }} busy={action.busy === 'create'} dirty={createDirty}>
        {action.error && <div className="mb-3"><Alert tone="danger">{action.error}</Alert></div>}
        <ClassForm
          submitLabel="Criar turma"
          busy={action.busy === 'create'}
          onDirtyChange={setCreateDirty}
          onSubmit={(input) => void action.run('create', async () => {
            const id = await createClass(db, actor, input)
            navigate(`/servidor/turmas/${id}`)
          })}
        />
      </Modal>
      <Card className="mt-8" title="Como funciona">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li><strong>Crie a turma</strong> em "Nova turma". Se outro servidor vai ajudar, adicione o e-mail dele na aba <strong>Dados da turma</strong>, em "Servidores com acesso".</li>
          <li><strong>Cadastre os alunos</strong> na aba Alunos: copie a lista de Participantes do SIGAA e cole em "Importar do SIGAA" (também aceita e-mails ou CSV). Se preferir, deixe a turma visível em <strong>Dados da turma</strong>: os alunos pedem para entrar e você aceita na aba <strong>Pedidos</strong>.</li>
          <li><strong>Crie um ciclo de avaliação</strong> com critérios, pesos, prazos e a visibilidade dos resultados. Em Projetos, cole os grupos da planilha (Grupo, Nome e Categoria).</li>
          <li><strong>Confira e abra o ciclo</strong>: a aba Visão do aluno mostra a tela de cada aluno e, na etapa "Prévia dos resultados", como os resultados vão ficar; ao abrir, cada aluno recebe as avaliações que deve fazer, e os QR Codes levam a cada projeto.</li>
          <li><strong>Acompanhe a participação</strong>. Dispense ausentes com justificativa (ou permita encerrar com pendências) e encerre o ciclo.</li>
          <li><strong>Revise os resultados</strong>, também por categoria, e publique quando quiser. A visibilidade pode mudar depois, com uma nova versão.</li>
        </ol>
        <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50 text-sm">
          <summary className="cursor-pointer px-3 py-2 font-semibold text-brand-700">Ver em vídeo: criar a turma e adicionar outro servidor</summary>
          <HelpVideo id="criar-turma" className="rounded-b-lg" label="Vídeo: como criar uma turma, preencher os dados e adicionar outro servidor com acesso. Ambiente de teste com dados fictícios." />
        </details>
      </Card>
    </>
  )
}

export default ClassesPage
