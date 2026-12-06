import { type MouseEvent, type ReactNode, createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import { ArrowLeft, CircleQuestionMark, X } from 'lucide-react'
import type { HelpTopic } from '../../help/types.ts'
import { HelpVideo } from './HelpVideo.tsx'
import { cx } from './cx.ts'

/**
 * Ajuda contextual (DECISIONS, 06/12/2026): o botão "?" ao lado de um campo abre um diálogo
 * explicativo. Há um único diálogo, montado na raiz do app pelo `HelpProvider`, fora de qualquer
 * `Modal`: no React, os eventos `close` e `cancel` de um `<dialog>` sobem pela árvore de componentes,
 * e uma ajuda aberta dentro de "Novo ciclo" fecharia o formulário junto com ela.
 */

interface HelpEntry {
  topic: HelpTopic
  /** Situação do campo nesta tela (ex.: por que está travado), mostrada antes da explicação. */
  note?: string
}

interface HelpState {
  current: HelpEntry
  /** Tópicos abertos antes, para o "Voltar" depois de seguir um "Veja também". */
  back: HelpEntry[]
}

type OpenHelp = (topic: HelpTopic, note?: string) => void

const HelpContext = createContext<OpenHelp | null>(null)

const isOutside = (dialog: HTMLDialogElement, event: MouseEvent<HTMLDialogElement>) => {
  const box = dialog.getBoundingClientRect()
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

interface HelpDialogProps {
  state: HelpState | null
  onClose: () => void
  onFollow: (topic: HelpTopic) => void
  onBack: () => void
}

const HelpDialog = ({ state, onClose, onFollow, onBack }: HelpDialogProps) => {
  const ref = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const pressedOutside = useRef(false)
  const titleId = useId()
  const open = state !== null
  const entry = state?.current
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  // Ao seguir um "Veja também" ou voltar, o texto novo começa do topo.
  useEffect(() => { body.current?.scrollTo?.({ top: 0 }) }, [entry])
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => event.target === event.currentTarget && isOutside(event.currentTarget, event)
  const related = entry?.topic.related?.() ?? []
  return (
    // Sem `onCancel` com preventDefault: o Esc fecha a ajuda pelo próprio navegador. O Chrome só deixa
    // cancelar o Esc uma vez por ativação do usuário; se a ajuda gastasse essa vez, o Esc seguinte
    // fecharia o modal de baixo sem perguntar se o que foi preenchido deve ser descartado.
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onMouseDown={(event) => { pressedOutside.current = onBackdrop(event) }}
      onClick={(event) => {
        if (pressedOutside.current && onBackdrop(event)) onClose()
        pressedOutside.current = false
      }}
      className="no-print m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl p-0 shadow-xl backdrop:bg-slate-900/50"
    >
      {entry && (
        <>
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3">
            {state.back.length > 0 && (
              <button type="button" onClick={onBack} className="-ml-1 rounded p-1 text-slate-500 hover:bg-slate-100" aria-label={`Voltar para ${state.back.at(-1)!.topic.title}`}><ArrowLeft className="size-5" aria-hidden /></button>
            )}
            <h2 id={titleId} className="min-w-0 flex-1 text-base font-semibold">{entry.topic.title}</h2>
            <button type="button" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Fechar ajuda"><X className="size-5" aria-hidden /></button>
          </div>
          <div ref={body} className="max-h-[70vh] space-y-3 overflow-y-auto px-5 py-4 text-sm text-slate-700">
            {entry.note && <p className="rounded-lg bg-amber-50 p-3 text-amber-900 ring-1 ring-amber-200">{entry.note}</p>}
            <p>{entry.topic.summary}</p>
            {entry.topic.blocks?.map((block, index) => (
              <section key={index} className="space-y-1">
                {block.heading && <h3 className="font-semibold text-ink">{block.heading}</h3>}
                {block.text && <p>{block.text}</p>}
                {block.items && <ul className="list-disc space-y-1 pl-5">{block.items.map((item) => <li key={item}>{item}</li>)}</ul>}
              </section>
            ))}
            {entry.topic.video && <HelpVideo id={entry.topic.video.id} label={entry.topic.video.label} className="rounded-lg" />}
            {related.length > 0 && (
              <section className="border-t border-slate-200 pt-3">
                <h3 className="font-semibold text-ink">Veja também</h3>
                <ul className="mt-1 space-y-1">
                  {related.map((topic) => (
                    <li key={topic.title}><button type="button" className="text-left font-medium text-brand-700 underline-offset-2 hover:underline" onClick={() => onFollow(topic)}>{topic.title}</button></li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      )}
    </dialog>
  )
}

/** Fornece a ajuda às telas e monta o diálogo único. Fica na raiz do app, acima de todas as rotas. */
const HelpProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<HelpState | null>(null)
  const open = useCallback<OpenHelp>((topic, note) => setState({ current: { topic, note }, back: [] }), [])
  const close = useCallback(() => setState(null), [])
  const follow = useCallback((topic: HelpTopic) => setState((current) => current && { current: { topic }, back: [...current.back, current.current] }), [])
  const back = useCallback(() => setState((current) => (current && current.back.length > 0 ? { current: current.back.at(-1)!, back: current.back.slice(0, -1) } : current)), [])
  return (
    <HelpContext.Provider value={open}>
      {children}
      <HelpDialog state={state} onClose={close} onFollow={follow} onBack={back} />
    </HelpContext.Provider>
  )
}

/**
 * Botão "?" que abre um tópico de ajuda. O ícone tem 20 px, e a área de toque é ampliada por um
 * pseudo-elemento, sem aumentar a altura da linha do rótulo (que desalinharia campos lado a lado).
 */
const HelpButton = ({ topic, note, className }: { topic: HelpTopic; note?: string; className?: string }) => {
  const open = useContext(HelpContext)
  if (!open) return null
  return (
    <button
      type="button"
      aria-label={`Ajuda: ${topic.title}`}
      aria-haspopup="dialog"
      title={`Ajuda: ${topic.title}`}
      onClick={(event) => {
        event.stopPropagation()
        open(topic, note)
      }}
      className={cx(
        "no-print relative inline-grid size-5 shrink-0 place-items-center rounded-full align-middle text-slate-400 transition hover:text-brand-700 focus-visible:text-brand-700 before:absolute before:-inset-x-3 before:-inset-y-1.5 before:content-['']",
        className,
      )}
    >
      <CircleQuestionMark className="size-[18px]" aria-hidden />
    </button>
  )
}

export { HelpProvider, HelpButton }
export type { HelpTopic }
