import { useState } from 'react'
import { Search } from 'lucide-react'
import { type ClassDirectoryDoc, type JoinRequestDoc, MAX_DIRECTORY_RESULTS, MAX_JOIN_MESSAGE_LENGTH, classColor, hasClassColor } from '@avaliaif/shared'
import type { Timestamp } from 'firebase/firestore'
import { auth, db } from '../../config/firebase.ts'
import { useActor } from '../../contexts/AuthContext.tsx'
import { useAction, useAsync } from '../../hooks/useAsync.ts'
import { type WithId, cancelJoinRequest, listClassDirectory, listMyClasses, listMyJoinRequests, requestToJoin } from '../../services/operations.ts'
import { MINUTE, cachedRead } from '../../services/readCache.ts'
import { PageHeader } from '../../components/layout/Shell.tsx'
import { Alert, Badge, Button, Card, ColorDot, Empty, Field, Input, Modal, Spinner, Textarea, type Tone } from '../../components/ui/index.tsx'

type Entry = WithId<ClassDirectoryDoc<Timestamp>>

/** Nome da conta Google como está no token: é o valor que as regras conferem no pedido. */
const tokenName = async () => {
  const user = auth.currentUser
  if (!user) return ''
  const claims = (await user.getIdTokenResult()).claims
  return typeof claims.name === 'string' ? claims.name : ''
}

const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const situation = (member: boolean, request: JoinRequestDoc<Timestamp> | undefined): { label: string; tone: Tone } | null => {
  if (member) return { label: 'Você já está nesta turma', tone: 'success' }
  if (request?.status === 'pending') return { label: 'Pedido enviado — aguardando o servidor', tone: 'pending' }
  if (request?.status === 'rejected') return { label: 'Pedido recusado', tone: 'danger' }
  return null
}

/**
 * "Encontrar turmas": turmas que o servidor deixou visíveis. O aluno pede inclusão e acompanha o
 * pedido; a turma aparece em "Minhas turmas" depois que o servidor aceita.
 */
const FindClassesPage = () => {
  const actor = useActor()
  const action = useAction()
  const data = useAsync(async () => {
    // Diretório e turmas do aluno ficam no cache da aba (pedir ou cancelar esvazia); os pedidos são lidos sempre.
    const [directory, requests, mine] = await Promise.all([
      cachedRead('diretorio', 5 * MINUTE, () => listClassDirectory(db)),
      listMyJoinRequests(db, actor),
      cachedRead(`aluno/turmas/${actor.email}`, 10 * MINUTE, () => listMyClasses(db, actor)),
    ])
    return { directory, requests, memberOf: new Set(mine.map((item) => item.id)) }
  }, [actor.email])
  const [filter, setFilter] = useState('')
  const [asking, setAsking] = useState<Entry | null>(null)
  const [message, setMessage] = useState('')

  if (data.loading && !data.data) return <Spinner />
  if (data.error || !data.data) return <Alert tone="danger">{data.error ?? 'Não foi possível carregar as turmas.'}</Alert>
  const { directory, requests, memberOf } = data.data
  const requestOf = new Map(requests.map((item) => [item.classId, item]))
  const terms = normalize(filter).split(/\s+/).filter(Boolean)
  const shown = directory.filter((item) => {
    const text = normalize([item.name, item.subject, item.course, item.campus, String(item.year), item.semester, item.ownerEmail].join(' '))
    return terms.every((term) => text.includes(term))
  })

  const send = () => {
    if (!asking) return
    void action.run('ask', async () => {
      await requestToJoin(db, actor, asking.id, { name: await tokenName(), message })
      setAsking(null)
      setMessage('')
      await data.reload()
    }, 'Pedido enviado. A turma aparece em "Minhas turmas" quando o servidor aceitar.')
  }

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'Minhas turmas', to: '/aluno' }, { label: 'Encontrar turmas' }]}
        title="Encontrar turmas"
        subtitle="Turmas que os servidores deixaram visíveis. Peça para entrar e aguarde a aprovação do servidor responsável."
      />
      {action.error && !asking && <div className="mb-4"><Alert tone="danger">{action.error}</Alert></div>}
      {action.notice && <div className="mb-4"><Alert tone="success">{action.notice}</Alert></div>}
      <div className="mb-4 max-w-md">
        <Field label="Buscar turma">
          {(id) => (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <Input id={id} className="pl-9" type="search" placeholder="Nome, disciplina, curso, câmpus ou ano" value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
          )}
        </Field>
      </div>
      {directory.length === 0 ? (
        <Empty title="Nenhuma turma visível no momento">Se você deveria participar de uma turma, peça ao servidor que deixe a turma visível ou inclua seu e-mail institucional ({actor.email}).</Empty>
      ) : shown.length === 0 ? (
        <Empty title="Nenhuma turma encontrada">Tente outros termos de busca.</Empty>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {shown.map((item) => {
            const request = requestOf.get(item.id)
            const member = memberOf.has(item.id)
            const state = situation(member, request)
            const color = hasClassColor(item.color) ? classColor(item.color) : null
            return (
              <li key={item.id} className="flex flex-col gap-3 rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200" style={color ? { borderLeft: `8px solid ${color.hex}` } : undefined}>
                <div>
                  <h2 className="flex items-center gap-2 font-semibold">{color && <ColorDot hex={color.hex} />}{item.name}</h2>
                  <p className="mt-1 text-sm text-slate-600">{[item.subject, item.course, item.campus].filter(Boolean).join(' · ') || 'Sem detalhes'}</p>
                  <p className="mt-1 text-xs text-slate-500">{item.year}{item.semester ? `/${item.semester}` : ''} · responsável: {item.ownerEmail}</p>
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-2">
                  {state && <Badge tone={state.tone}>{state.label}</Badge>}
                  {!member && request?.status === 'pending' && (
                    <Button variant="ghost" className="min-h-8 px-2 text-xs" busy={action.busy === item.id} onClick={() => {
                      if (window.confirm(`Cancelar o pedido para "${item.name}"?`)) void action.run(item.id, async () => { await cancelJoinRequest(db, actor, item.id); await data.reload() }, 'Pedido cancelado.')
                    }}>Cancelar pedido<span className="sr-only"> para {item.name}</span></Button>
                  )}
                  {!member && request?.status !== 'pending' && request?.status !== 'rejected' && (
                    <Button className="min-h-9" onClick={() => { action.setError(null); action.setNotice(null); setMessage(''); setAsking(item) }}>Pedir para entrar<span className="sr-only"> em {item.name}</span></Button>
                  )}
                </div>
                {request?.status === 'rejected' && !member && <p className="text-xs text-slate-600">Se achar que houve engano, fale com o servidor responsável. Ele ainda pode aceitar seu pedido.</p>}
              </li>
            )
          })}
        </ul>
      )}
      {directory.length >= MAX_DIRECTORY_RESULTS && (
        <p className="mt-4 text-sm text-slate-600">Mostrando as {MAX_DIRECTORY_RESULTS} turmas atualizadas mais recentemente. Se a sua não aparece, peça ao servidor que inclua seu e-mail institucional ({actor.email}).</p>
      )}
      <Card className="mt-8" title="Como funciona">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>O servidor vê seu nome da conta Google, seu e-mail institucional e a mensagem, se você escrever uma.</li>
          <li>Depois de aceito, a turma aparece em "Minhas turmas". Se uma avaliação já estiver em andamento, o servidor pode precisar reabri-la para incluir você.</li>
          <li>Você pode cancelar um pedido pendente e pedir de novo depois.</li>
        </ul>
      </Card>
      <Modal title={asking ? `Pedir para entrar em ${asking.name}` : 'Pedir para entrar'} open={asking !== null} onClose={() => setAsking(null)} busy={action.busy === 'ask'} dirty={message.trim() !== ''} footer={
        <Button busy={action.busy === 'ask'} disabled={message.length > MAX_JOIN_MESSAGE_LENGTH} onClick={send}>Enviar pedido</Button>
      }>
        <div className="space-y-3">
          {action.error && <Alert tone="danger">{action.error}</Alert>}
          <p className="text-sm text-slate-600">O servidor responsável ({asking?.ownerEmail}) vai ver seu nome da conta Google e seu e-mail ({actor.email}).</p>
          <Field label="Mensagem para o servidor (opcional)" hint={`${message.length}/${MAX_JOIN_MESSAGE_LENGTH} caracteres. Por exemplo: sua turma ou matrícula.`} error={message.length > MAX_JOIN_MESSAGE_LENGTH ? 'Mensagem longa demais.' : undefined}>
            {(id, d) => <Textarea id={id} aria-describedby={d} rows={3} maxLength={MAX_JOIN_MESSAGE_LENGTH} value={message} onChange={(e) => setMessage(e.target.value)} />}
          </Field>
        </div>
      </Modal>
    </>
  )
}

export default FindClassesPage
