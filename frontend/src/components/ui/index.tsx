import { type ButtonHTMLAttributes, type InputHTMLAttributes, type KeyboardEvent, type MouseEvent, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, createContext, useContext, useEffect, useId, useRef } from 'react'
import { AlertTriangle, Check, CheckCircle2, Info, Loader2, X } from 'lucide-react'
import { cx } from './cx.ts'
import { HelpButton, HelpProvider, type HelpTopic } from './Help.tsx'

/**
 * Bloqueio de um grupo de campos. Substitui o `<fieldset disabled>`, que desativaria também os
 * botões de ajuda: a explicação de um campo travado continua acessível.
 */
const LockedContext = createContext(false)

const Fieldset = ({ disabled = false, className, children }: { disabled?: boolean; className?: string; children: ReactNode }) => (
  <fieldset className={className} aria-disabled={disabled || undefined}>
    <LockedContext.Provider value={disabled}>{children}</LockedContext.Provider>
  </fieldset>
)

/** Ajuda opcional de um componente: o tópico e, se houver, a situação do campo nesta tela. */
interface HelpProps {
  help?: HelpTopic
  helpNote?: string
}

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'

const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-slate-300',
  secondary: 'bg-white text-ink ring-1 ring-slate-300 hover:bg-slate-50 disabled:text-slate-400',
  danger: 'bg-danger text-white hover:bg-red-700 disabled:bg-slate-300',
  ghost: 'text-brand-700 hover:bg-brand-50 disabled:text-slate-400',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  busy?: boolean
  icon?: ReactNode
}

/** Classes de botão para links de navegação (evita botão dentro de link). */
const buttonClass = (variant: Variant = 'primary', className?: string) =>
  cx('inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition', variants[variant], className)

const Button = ({ variant = 'primary', busy, icon, className, children, disabled, type = 'button', ...rest }: ButtonProps) => {
  const locked = useContext(LockedContext)
  return (
    <button
      type={type}
      className={cx('inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed', variants[variant], className)}
      disabled={disabled || busy || locked}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
}

const Card = ({ title, actions, children, className, help, helpNote }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string } & HelpProps) => (
  <section className={cx('rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6', className)}>
    {(title || actions) && (
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        {title && (
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 className="text-lg font-semibold">{title}</h2>
            {help && <HelpButton topic={help} note={helpNote} />}
          </div>
        )}
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
    )}
    {children}
  </section>
)

/** Rótulo de campo com o botão "?" ao lado, fora do `<label>` (o clique não foca o campo). */
const LabelRow = ({ help, helpNote, children }: { children: ReactNode } & HelpProps) =>
  help ? <div className="flex items-center gap-1.5">{children}<HelpButton topic={help} note={helpNote} /></div> : <>{children}</>

const Field = ({ label, hint, error, help, helpNote, children }: { label: string; hint?: string; error?: string; children: (id: string, describedBy?: string) => ReactNode } & HelpProps) => {
  const id = useId()
  const hintId = hint || error ? `${id}-hint` : undefined
  return (
    <div className="flex flex-col gap-1">
      <LabelRow help={help} helpNote={helpNote}><label htmlFor={id} className="text-sm font-medium text-slate-700">{label}</label></LabelRow>
      {children(id, hintId)}
      {(hint || error) && <p id={hintId} className={cx('text-xs', error ? 'text-danger' : 'text-slate-500')}>{error ?? hint}</p>}
    </div>
  )
}

const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-ink disabled:bg-slate-100 disabled:text-slate-500'

// Todo campo leva um id (o do Field, ou um gerado): o Chrome aponta campos sem id nem name
// ("A form field element should have an id or name attribute") porque atrapalham o preenchimento automático.
const Input = (props: InputHTMLAttributes<HTMLInputElement>) => {
  const fallback = useId()
  const locked = useContext(LockedContext)
  return <input {...props} id={props.id ?? fallback} disabled={props.disabled || locked} className={cx(inputClass, props.className)} />
}
const Textarea = (props: TextareaHTMLAttributes<HTMLTextAreaElement>) => {
  const fallback = useId()
  const locked = useContext(LockedContext)
  return <textarea rows={3} {...props} id={props.id ?? fallback} disabled={props.disabled || locked} className={cx(inputClass, props.className)} />
}
const Select = (props: SelectHTMLAttributes<HTMLSelectElement>) => {
  const fallback = useId()
  const locked = useContext(LockedContext)
  return <select {...props} id={props.id ?? fallback} disabled={props.disabled || locked} className={cx(inputClass, props.className)} />
}

const Checkbox = ({ label, checked, onChange, disabled, hint, help, helpNote }: { label: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean; hint?: string } & HelpProps) => {
  const id = useId()
  const locked = useContext(LockedContext)
  const off = disabled || locked
  const box = (
    <label htmlFor={id} className={cx('flex items-start gap-2 text-sm', off && 'text-slate-500')}>
      <input id={id} type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={checked} disabled={off} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}{hint && <span className="block text-xs text-slate-500">{hint}</span>}</span>
    </label>
  )
  // O "?" fica fora do <label>: dentro dele, o clique marcaria a caixa e o nome do campo incluiria "Ajuda".
  return help ? <div className="flex items-start gap-1.5">{box}<HelpButton topic={help} note={helpNote} /></div> : box
}

type Tone = 'success' | 'pending' | 'danger' | 'neutral' | 'info'

const tones: Record<Tone, string> = {
  success: 'bg-brand-100 text-brand-800',
  pending: 'bg-amber-100 text-amber-900',
  danger: 'bg-red-100 text-red-800',
  neutral: 'bg-slate-200 text-slate-800',
  info: 'bg-sky-100 text-sky-900',
}

const Badge = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone])}>{children}</span>
)

const alertIcons = { success: CheckCircle2, pending: AlertTriangle, danger: AlertTriangle, neutral: Info, info: Info }

const Alert = ({ tone = 'info', title, children }: { tone?: Tone; title?: string; children?: ReactNode }) => {
  const Icon = alertIcons[tone]
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex gap-3 rounded-lg p-3 text-sm', tones[tone])}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  )
}

const Spinner = ({ label = 'Carregando…' }: { label?: string }) => (
  <div role="status" className="flex items-center gap-2 p-6 text-sm text-slate-600">
    <Loader2 className="size-5 animate-spin" aria-hidden /> {label}
  </div>
)

const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
    <p className="font-semibold text-ink">{title}</p>
    {children}
  </div>
)

const Stat = ({ label, value, hint, tone, help, helpNote }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone } & HelpProps) => (
  <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
    <LabelRow help={help} helpNote={helpNote}><p className="text-sm text-slate-600">{label}</p></LabelRow>
    <p className={cx('mt-1 text-2xl font-bold tabular-nums', tone === 'pending' && 'text-pending', tone === 'danger' && 'text-danger', tone === 'success' && 'text-brand-700')}>{value}</p>
    {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
  </div>
)

interface TabItem {
  id: string
  label: string
}

const Tabs = ({ items, active, onChange }: { items: TabItem[]; active: string; onChange: (id: string) => void }) => (
  <div role="tablist" aria-label="Seções" className="no-print -mx-1 flex gap-1 overflow-x-auto border-b border-slate-200 px-1">
    {items.map((item) => (
      <button
        key={item.id}
        role="tab"
        type="button"
        aria-selected={active === item.id}
        onClick={() => onChange(item.id)}
        className={cx('whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium', active === item.id ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-600 hover:text-ink')}
      >
        {item.label}
      </button>
    ))}
  </div>
)

/** Confirmação exibida ao fechar, pelo fundo ou pelo Esc, um modal com conteúdo preenchido. */
const DISCARD_MESSAGE = 'Descartar o que foi preenchido?'

/** Verdadeiro quando o ponto está fora do retângulo do diálogo, isto é, sobre o fundo escurecido. */
const isOutside = (dialog: HTMLDialogElement, event: MouseEvent<HTMLDialogElement>) => {
  const box = dialog.getBoundingClientRect()
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom
}

interface ModalProps extends HelpProps {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  /** Gravação em andamento: o clique no fundo e o Esc não fecham. */
  busy?: boolean
  /** Conteúdo digitado: o clique no fundo e o Esc pedem confirmação antes de descartar. */
  dirty?: boolean
}

const Modal = ({ title, open, onClose, children, footer, busy, dirty, help, helpNote }: ModalProps) => {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  // Só fecha se o clique começou e terminou no fundo: arrastar uma seleção de texto para fora não fecha.
  const pressedOutside = useRef(false)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  const dismiss = () => {
    if (busy) return
    if (dirty && !window.confirm(DISCARD_MESSAGE)) return
    onClose()
  }
  const onBackdrop = (event: MouseEvent<HTMLDialogElement>) => event.target === event.currentTarget && isOutside(event.currentTarget, event)
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => { event.preventDefault(); dismiss() }}
      onMouseDown={(event) => { pressedOutside.current = onBackdrop(event) }}
      onClick={(event) => {
        if (pressedOutside.current && onBackdrop(event)) dismiss()
        pressedOutside.current = false
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-xl p-0 shadow-xl backdrop:bg-slate-900/50"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          {help && <HelpButton topic={help} note={helpNote} />}
        </div>
        <button type="button" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Fechar"><X className="size-5" /></button>
      </div>
      <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{open && children}</div>
      {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</div>}
    </dialog>
  )
}

interface ColorOption {
  id: string
  label: string
  hex: string
}

/** Luminância relativa (WCAG) de uma cor #RRGGBB, para escolher a cor do ícone sobre ela. */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Ponto colorido decorativo; o nome da cor fica no rótulo do controle que a escolhe. */
const ColorDot = ({ hex, className }: { hex: string; className?: string }) => (
  <span aria-hidden className={cx('inline-block size-3 shrink-0 rounded-full', className)} style={{ backgroundColor: hex }} />
)

/** Seletor de cor em grupo de opções: as setas mudam a escolha e só a escolhida recebe o Tab. */
const ColorPicker = ({ label, options, value, onChange }: { label: string; options: readonly ColorOption[]; value: string; onChange: (id: string) => void }) => {
  const labelId = useId()
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const current = Math.max(0, options.findIndex((option) => option.id === value))
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const steps: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
    const step = steps[event.key]
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : step === undefined ? null : (index + step + options.length) % options.length
    if (target === null) return
    event.preventDefault()
    onChange(options[target].id)
    refs.current[target]?.focus()
  }
  return (
    <div className="flex flex-col gap-1">
      <span id={labelId} className="text-sm font-medium text-slate-700">{label}: <span className="font-normal text-slate-600">{options[current]?.label}</span></span>
      <div role="radiogroup" aria-labelledby={labelId} className="-mx-1.5 flex flex-wrap">
        {options.map((option, index) => {
          const selected = index === current
          const light = luminance(option.hex) > 0.4
          return (
            <button
              key={option.id}
              ref={(element) => { refs.current[index] = element }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={option.label}
              title={option.label}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(option.id)}
              onKeyDown={(event) => move(event, index)}
              className="group grid size-11 place-items-center rounded-full"
            >
              <span
                className={cx(
                  'grid size-8 place-items-center rounded-full transition',
                  light && 'ring-1 ring-inset ring-slate-300',
                  selected ? 'outline-2 outline-offset-2 outline-slate-900' : 'group-hover:scale-110',
                )}
                style={{ backgroundColor: option.hex }}
              >
                {selected && <Check className={cx('size-4', light ? 'text-ink' : 'text-white')} strokeWidth={3} aria-hidden />}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

const ProgressBar = ({ value, label }: { value: number; label: string }) => (
  <div>
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
      <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  </div>
)

export { cx, buttonClass, Button, Card, Field, Fieldset, Input, Textarea, Select, Checkbox, Badge, Alert, Spinner, Empty, Stat, Tabs, Modal, ColorDot, ColorPicker, ProgressBar, HelpButton, HelpProvider }
export type { Tone, TabItem, ColorOption, HelpTopic }
