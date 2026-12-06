import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { EvaluationAudience } from '@avaliaif/shared'

/** Abas com endereço próprio: id interno → trecho da URL. */
const CLASS_TABS = { cycles: 'ciclos', members: 'alunos', requests: 'pedidos', settings: 'dados' } as const
const CYCLE_TABS = {
  config: 'configuracao',
  projects: 'projetos',
  participation: 'participacao',
  evaluations: 'avaliacoes',
  results: 'resultados',
  publication: 'publicacao',
  reports: 'relatorios',
  audit: 'auditoria',
  'student-view': 'visao-do-aluno',
  preview: 'previa',
} as const
const RESULT_TABS = { mine: 'meu-projeto', all: 'todos' } as const

type TabSlugs = Record<string, string>

const classPath = (classId: string) => `/servidor/turmas/${classId}`
const cyclePath = (classId: string, cycleId: string) => `${classPath(classId)}/ciclos/${cycleId}`
const studentResultsPath = (classId: string, cycleId: string) => `/aluno/turmas/${classId}/ciclos/${cycleId}/resultados`

/**
 * Aba ativa lida do parâmetro `:tab` da rota. Sem aba no endereço vale a padrão; um trecho
 * desconhecido fica `invalid`, para a página redirecionar à aba padrão. Com `keepSearch`, os
 * filtros da URL continuam ao trocar de aba (quando eles ficam fora das abas).
 */
const useRouteTab = <S extends TabSlugs>(slugs: S, fallback: keyof S & string, basePath: string, keepSearch = false) => {
  const { tab: slug } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const found = (Object.keys(slugs) as Array<keyof S & string>).find((id) => slugs[id] === slug)
  return {
    tab: found ?? fallback,
    invalid: slug !== undefined && found === undefined,
    /** Endereço de uma aba, sem filtros (cada aba tem os seus). */
    pathOf: (id: keyof S & string) => `${basePath}/${slugs[id]}`,
    select: (id: keyof S & string) => navigate({ pathname: `${basePath}/${slugs[id]}`, search: keepSearch ? location.search : '' }),
  }
}

/**
 * Valor guardado na query string (`?chave=valor`). Mudar substitui o endereço atual, sem criar
 * uma entrada no histórico; `null` ou vazio remove a chave.
 */
const useQueryParam = (key: string): [string | null, (value: string | null) => void] => {
  const [params, setParams] = useSearchParams()
  const set = (value: string | null) => setParams((previous) => {
    const next = new URLSearchParams(previous)
    if (value === null || value === '') next.delete(key)
    else next.set(key, value)
    return next
  }, { replace: true })
  return [params.get(key), set]
}

type AudienceFilter = EvaluationAudience | 'all'
const AUDIENCE_SLUGS: Record<EvaluationAudience, string> = { class: 'turma', public: 'geral' }

/** Filtro de público na URL: `?publico=turma` ou `?publico=geral`; ausente = todos. */
const useAudienceParam = (): [AudienceFilter, (value: AudienceFilter) => void] => {
  const [raw, set] = useQueryParam('publico')
  const value = (Object.keys(AUDIENCE_SLUGS) as EvaluationAudience[]).find((key) => AUDIENCE_SLUGS[key] === raw) ?? 'all'
  return [value, (next) => set(next === 'all' ? null : AUDIENCE_SLUGS[next])]
}

/** Filtro de categoria na URL (`?categoria=Jogos`); uma categoria que não existe vale "Todas". */
const useCategoryParam = (available: Array<{ name: string }>): [string | null, (value: string | null) => void] => {
  const [raw, set] = useQueryParam('categoria')
  return [raw !== null && available.some((item) => item.name === raw) ? raw : null, set]
}

export {
  CLASS_TABS,
  CYCLE_TABS,
  RESULT_TABS,
  classPath,
  cyclePath,
  studentResultsPath,
  useRouteTab,
  useQueryParam,
  useAudienceParam,
  useCategoryParam,
}
export type { AudienceFilter }
