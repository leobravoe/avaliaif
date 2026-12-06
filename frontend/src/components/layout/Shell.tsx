import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, LogOut, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext.tsx'
import { useEmulators } from '../../config/firebase.ts'
import { Alert, Modal } from '../ui/index.tsx'
import { formatQuotaReset, useQuotaExhausted } from '../../services/quota.ts'

interface Crumb {
  label: string
  to?: string
  /** Alternativa a `to` para navegar sem trocar de página (ex.: tela do aluno vista pelo servidor). */
  onClick?: () => void
}

const Shell = ({ children }: { children: ReactNode }) => {
  const { user, role, signOutUser } = useAuth()
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">Ir para o conteúdo</a>
      <header className="no-print border-b border-brand-800 bg-brand-700 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold">
            <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-white/15">✓</span>
            AvaliaIF
          </Link>
          {user && (
            <div className="flex items-center gap-3 text-sm">
              <span className="hidden text-right sm:block">
                <span className="block font-medium">{user.displayName || user.email}</span>
                <span className="block text-xs text-brand-100">{role === 'staff' ? 'Servidor' : 'Aluno'} · {user.email}</span>
              </span>
              <button type="button" onClick={() => void signOutUser()} className="flex items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-white/10">
                <LogOut className="size-4" aria-hidden /> Sair
              </button>
            </div>
          )}
        </div>
        {useEmulators && <p className="bg-amber-400 px-4 py-1 text-center text-xs font-semibold text-amber-950">Emuladores locais — dados fictícios</p>}
      </header>
      <main id="conteudo" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <QuotaNotice staff={role === 'staff'} />
        {children}
      </main>
      <AppFooter />
    </div>
  )
}

/**
 * Aviso geral quando a cota diária gratuita do Firestore acaba (qualquer operação recusada com
 * `resource-exhausted` nesta aba). Some sozinho depois da renovação, ao recarregar a página.
 */
const QuotaNotice = ({ staff }: { staff: boolean }) => {
  const until = useQuotaExhausted()
  if (until === null) return null
  const time = formatQuotaReset(new Date(until))
  return (
    <div className="no-print mb-6">
      <Alert tone="pending" title="Limite diário de uso atingido">
        {staff
          ? `O AvaliaIF usou toda a cota gratuita diária do Firebase (plano Spark). Nenhum dado foi perdido: leituras e gravações voltam a funcionar por volta das ${time}. O consumo aparece no console do Firebase, em Firestore › Uso. Se acontecer com frequência, avise o responsável pelo AvaliaIF.`
          : `O AvaliaIF atingiu o limite diário gratuito de uso. Não é um problema da sua conta: avaliações que não foram enviadas ficam guardadas neste navegador. Volte depois das ${time} e envie de novo.`}
      </Alert>
    </div>
  )
}

/**
 * Rodapé das páginas com login. Discreto de propósito: o cabeçalho já carrega a cor da marca, e a
 * barra fixa de envio da página de avaliação não pode disputar atenção com ele.
 */
const AppFooter = () => {
  const [privacyOpen, setPrivacyOpen] = useState(false)
  return (
    <footer className="no-print border-t border-slate-200 bg-white text-xs text-slate-600" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 py-4 text-center sm:flex-row sm:justify-between sm:text-left">
        <div className="flex items-center gap-2">
          <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-md bg-brand-600 text-[0.7rem] font-bold text-white">✓</span>
          <p>
            <span className="font-semibold text-ink">AvaliaIF</span> · Avaliação de projetos acadêmicos entre pares · IFSC
          </p>
        </div>
        <div className="flex flex-col items-center sm:items-end">
          <p className="flex flex-wrap items-center justify-center gap-x-2">
            <button type="button" onClick={() => setPrivacyOpen(true)} className="inline-flex items-center gap-1 rounded font-medium text-brand-700 hover:underline">
              <ShieldCheck className="size-3.5" aria-hidden /> Privacidade e dados
            </button>
            <span aria-hidden>·</span>
            <span title={`Commit ${__APP_COMMIT__}`}>Versão {__APP_VERSION__} ({__APP_COMMIT__})</span>
          </p>
        </div>
      </div>
      <PrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </footer>
  )
}

/** Resumo da política de guarda dos dados (docs/DECISIONS.md, 03/12/2026), em linguagem simples. */
const PrivacyModal = ({ open, onClose }: { open: boolean; onClose: () => void }) => (
  <Modal title="Privacidade e dados" open={open} onClose={onClose}>
    <div className="space-y-3 text-sm text-slate-700">
      <p>O AvaliaIF guarda só o necessário para a avaliação entre pares e pelo menor tempo possível.</p>
      <ul className="list-disc space-y-2 pl-5">
        <li><strong>Acesso:</strong> entrada com a conta institucional do Google; o perfil (servidor ou aluno) vem do domínio do e-mail.</li>
        <li><strong>Avaliações:</strong> os resultados publicados não identificam quem avaliou. Cada aluno vê só o próprio resultado e o que o servidor liberar.</li>
        <li><strong>Exportações:</strong> CSV, Excel e PDF são gerados no seu navegador, e o sistema não guarda cópia. Apague o arquivo depois de usá-lo.</li>
        <li><strong>Ciclos publicados:</strong> os registros de quem enviou ou foi dispensado são limpos pelo próprio sistema.</li>
        <li><strong>Turmas arquivadas e contas sem uso:</strong> excluídas dois anos depois do arquivamento ou do último acesso.</li>
      </ul>
      <p className="text-xs text-slate-600">Política inicial, sujeita às normas do IFSC sobre a Lei Geral de Proteção de Dados (LGPD).</p>
    </div>
  </Modal>
)

const PageHeader = ({ crumbs, title, subtitle, actions }: { crumbs?: Crumb[]; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) => (
  <div className="mb-6">
    {crumbs && crumbs.length > 0 && (
      <nav aria-label="Trilha" className="no-print mb-2 flex flex-wrap items-center gap-1 text-sm text-slate-600">
        {crumbs.map((crumb, index) => (
          <span key={`${crumb.label}-${index}`} className="flex items-center gap-1">
            {index > 0 && <ChevronRight className="size-3.5" aria-hidden />}
            {crumb.to
              ? <Link to={crumb.to} className="hover:text-brand-700 hover:underline">{crumb.label}</Link>
              : crumb.onClick
                ? <button type="button" onClick={crumb.onClick} className="hover:text-brand-700 hover:underline">{crumb.label}</button>
                : <span>{crumb.label}</span>}
          </span>
        ))}
      </nav>
    )}
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-slate-600">{subtitle}</div>}
      </div>
      {actions && <div className="no-print flex flex-wrap gap-2">{actions}</div>}
    </div>
  </div>
)

export { Shell, PageHeader }
export type { Crumb }
