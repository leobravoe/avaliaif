import type { Criterion, CycleSettings, RubricBand } from './types.ts'

const STAFF_DOMAIN = 'ifsc.edu.br'
const STUDENT_DOMAIN = 'aluno.ifsc.edu.br'

/** Limite de critérios por ciclo. As regras do Firestore validam até este número sem laços. */
const MAX_CRITERIA = 10
const MAX_FEEDBACK_LENGTH = 2000
const MAX_PROJECT_MEMBERS = 20
/** Categoria dos projetos sem categoria informada (inclusive os cadastrados antes do campo existir). */
const DEFAULT_PROJECT_CATEGORY = 'Projetos'
const MAX_CATEGORY_LENGTH = 60
/** Categoria exibida de um projeto: a informada ou a genérica. */
const projectCategory = (project: { category?: string | null }): string => project.category?.trim() || DEFAULT_PROJECT_CATEGORY
/** Operações por lote de escrita. O Firestore aceita 500; a margem cobre documentos auxiliares. */
const WRITE_BATCH_LIMIT = 450
/**
 * Projetos distintos por lote de escrita quando a regra de cada documento lê o projeto (atribuições
 * e cópia pública). As regras aceitam 20 acessos a documentos por lote; acima de uns 8 projetos no
 * mesmo lote, a abertura falhava (SEG-04).
 */
const PROJECTS_PER_RULES_BATCH = 4
const MIN_WAIVER_REASON = 5
/** Limite de co-servidores por turma; as regras validam até este número sem laços. */
const MAX_CLASS_EDITORS = 10
/** Mensagem opcional do aluno no pedido de inclusão em uma turma. */
const MAX_JOIN_MESSAGE_LENGTH = 300

/*
 * Limites contra o consumo da cota diária do Spark (20 mil escritas). Sem servidor próprio, só as
 * regras do Firestore limitam quanto um usuário logado grava. Os números são repetidos em
 * `firestore.rules`; o teste `quota.test.ts` confere as duas listas.
 */
/** Gravações (rascunhos e envios) por avaliação obrigatória. Uma avaliação real usa poucas. */
const MAX_EVALUATION_WRITES = 50
/** Rascunhos param antes: as últimas gravações ficam reservadas para enviar a avaliação. */
const MAX_EVALUATION_DRAFT_WRITES = 40
/** Gravações de um voto do público geral (envio e edições). */
const MAX_PUBLIC_VOTE_WRITES = 20
/** Pedidos de inclusão do mesmo aluno na mesma turma (o primeiro e os renovados após cancelar). */
const MAX_JOIN_REQUESTS = 10
/**
 * Turmas devolvidas por consulta ao diretório. As regras recusam consulta sem limite ou maior: uma
 * leitura em laço gasta no máximo isto por chamada, em vez de uma leitura por turma visível.
 */
const MAX_DIRECTORY_RESULTS = 100
/** Intervalo mínimo, nas regras, entre duas atualizações do perfil (último acesso). */
const PROFILE_WRITE_INTERVAL_MINUTES = 10
/**
 * O navegador só regrava o último acesso depois deste intervalo. É maior que o das regras para
 * tolerar relógio adiantado no computador do usuário.
 */
const PROFILE_REFRESH_MINUTES = 60

/**
 * Cores das turmas, no estilo das cores de eventos do Google Agenda. O banco guarda só o `id`,
 * então um tom pode mudar sem migração. A lista de ids é repetida em `firestore.rules`
 * (`validClass`); um teste unitário confere as duas. A primeira, Branco, é o padrão: a turma
 * aparece como antes das cores existirem, sem faixa nem ponto colorido.
 */
const CLASS_COLORS = [
  { id: 'branco', label: 'Branco', hex: '#FFFFFF' },
  { id: 'pavao', label: 'Pavão', hex: '#039BE5' },
  { id: 'tomate', label: 'Tomate', hex: '#D50000' },
  { id: 'flamingo', label: 'Flamingo', hex: '#E67C73' },
  { id: 'tangerina', label: 'Tangerina', hex: '#F4511E' },
  { id: 'banana', label: 'Banana', hex: '#F6BF26' },
  { id: 'salvia', label: 'Sálvia', hex: '#33B679' },
  { id: 'manjericao', label: 'Manjericão', hex: '#0B8043' },
  { id: 'mirtilo', label: 'Mirtilo', hex: '#3F51B5' },
  { id: 'lavanda', label: 'Lavanda', hex: '#7986CB' },
  { id: 'uva', label: 'Uva', hex: '#8E24AA' },
  { id: 'grafite', label: 'Grafite', hex: '#616161' },
] as const

type ClassColorId = (typeof CLASS_COLORS)[number]['id']
type ClassColor = (typeof CLASS_COLORS)[number]

/** Cor das turmas sem cor informada, inclusive as cadastradas antes do campo existir. */
const DEFAULT_CLASS_COLOR: ClassColorId = CLASS_COLORS[0].id

const isClassColorId = (value: unknown): value is ClassColorId => CLASS_COLORS.some((color) => color.id === value)

/** Cor exibida de uma turma: a cadastrada ou, se ausente ou desconhecida, Branco. */
const classColor = (value: unknown): ClassColor => CLASS_COLORS.find((color) => color.id === value) ?? CLASS_COLORS[0]

/** Verdadeiro quando a turma tem uma cor além do Branco padrão (só então a interface a destaca). */
const hasClassColor = (value: unknown) => classColor(value).id !== DEFAULT_CLASS_COLOR

const CYCLE_STATUSES = ['draft', 'opening', 'open', 'editing', 'closed', 'published', 'archived'] as const
const STUDENT_VISIBLE_CYCLE_STATUSES = ['open', 'editing', 'closed', 'published', 'archived'] as const
/** Estados em que configuração e projetos podem ser alterados. */
const EDITABLE_CYCLE_STATUSES = ['draft', 'editing'] as const
const RESULTS_VISIBILITY = ['private', 'comparative', 'shared', 'open'] as const

/** Ações aceitas pelas regras; cada uma acompanha a operação registrada (SEG-02). */
const AUDIT_ACTIONS = [
  'cycle.open',
  'cycle.extend',
  'cycle.close',
  'cycle.reopen',
  'cycle.publish',
  'cycle.republish',
  'cycle.revoke',
  'cycle.archive',
  'cycle.relax',
  'cycle.edit',
  'cycle.visibility',
  'cycle.releaseAll',
  'project.release',
  'project.unrelease',
  'certificates.issue',
  'certificates.revoke',
  'certificates.signers',
  'assignment.waive',
  'evaluation.moderate',
] as const

const DEFAULT_SETTINGS: CycleSettings = {
  allowSelfEvaluation: false,
  allowEvaluationEditing: true,
  requireAllEvaluations: true,
  allowComments: true,
  requirePositiveFeedback: false,
  requireImprovementFeedback: false,
  anonymousFeedback: true,
  resultsVisibility: 'open',
  showRanking: false,
  publicationMode: 'manual',
  scoreScale: 10,
  minEvaluationsForDisclosure: 3,
  academicComposition: { enabled: false, peerWeight: 0.4, publishToStudents: false },
  publicVoting: false,
  showOtherComments: true,
  projectRelease: 'all',
}

/** Orientação exibida ao aluno em cada critério padrão (campo "Descrição para o aluno"). */
const DEFAULT_CRITERION_DESCRIPTIONS: Record<string, string> = {
  criatividade: 'Avalie se o projeto traz ideias originais, soluções diferentes das óbvias ou uma abordagem nova para o problema, e se usa as tecnologias e os recursos de forma criativa.',
  qualidade: 'Avalie se o projeto funciona corretamente e sem erros aparentes, e se demonstra boa organização técnica: código, estrutura, desempenho e uso adequado das tecnologias escolhidas.',
  usabilidade: 'Avalie se o projeto é fácil de usar: interface clara, navegação intuitiva, mensagens que ajudam o usuário e bom funcionamento em diferentes dispositivos.',
  apresentacao: 'Avalie a apresentação da equipe: clareza ao explicar o projeto, organização, domínio do conteúdo, uso do tempo e respostas às perguntas.',
  relevancia: 'Avalie a importância do problema tratado e o quanto o projeto pode ser útil para seus usuários, para a comunidade ou para a área de estudo.',
}

const DEFAULT_CRITERIA: Criterion[] = [
  { id: 'criatividade', name: 'Criatividade e inovação', description: DEFAULT_CRITERION_DESCRIPTIONS.criatividade!, weight: 20, maxScore: 10 },
  { id: 'qualidade', name: 'Qualidade técnica', description: DEFAULT_CRITERION_DESCRIPTIONS.qualidade!, weight: 30, maxScore: 10 },
  { id: 'usabilidade', name: 'Usabilidade', description: DEFAULT_CRITERION_DESCRIPTIONS.usabilidade!, weight: 20, maxScore: 10 },
  { id: 'apresentacao', name: 'Apresentação', description: DEFAULT_CRITERION_DESCRIPTIONS.apresentacao!, weight: 20, maxScore: 10 },
  { id: 'relevancia', name: 'Relevância do projeto', description: DEFAULT_CRITERION_DESCRIPTIONS.relevancia!, weight: 10, maxScore: 10 },
]

/**
 * Preenche a descrição vazia de critérios padrão (reconhecidos pelo identificador) com o texto
 * padrão. Descrições já escritas pelo servidor nunca são substituídas.
 */
const withDefaultDescriptions = (criteria: Criterion[]): Criterion[] =>
  criteria.map((criterion) => (criterion.description.trim() || !DEFAULT_CRITERION_DESCRIPTIONS[criterion.id]
    ? criterion
    : { ...criterion, description: DEFAULT_CRITERION_DESCRIPTIONS[criterion.id]! }))

/** Faixas expressas como fração da escala: 0–20%, 20–40% etc. */
const DEFAULT_RUBRIC: RubricBand[] = [
  { min: 0, max: 0.2, label: 'Insuficiente' },
  { min: 0.2, max: 0.4, label: 'Abaixo do esperado' },
  { min: 0.4, max: 0.6, label: 'Regular' },
  { min: 0.6, max: 0.8, label: 'Bom' },
  { min: 0.8, max: 1, label: 'Excelente' },
]

/** Faixas da distribuição publicada, em fração da escala (seção 15.6 da proposta). */
const DISTRIBUTION_BANDS: ReadonlyArray<readonly [number, number]> = [
  [0, 0.2],
  [0.2, 0.4],
  [0.4, 0.6],
  [0.6, 0.8],
  [0.8, 0.9],
  [0.9, 1],
]

export {
  STAFF_DOMAIN,
  STUDENT_DOMAIN,
  MAX_CRITERIA,
  MAX_FEEDBACK_LENGTH,
  MAX_PROJECT_MEMBERS,
  DEFAULT_PROJECT_CATEGORY,
  MAX_CATEGORY_LENGTH,
  projectCategory,
  WRITE_BATCH_LIMIT,
  PROJECTS_PER_RULES_BATCH,
  MIN_WAIVER_REASON,
  MAX_CLASS_EDITORS,
  MAX_JOIN_MESSAGE_LENGTH,
  MAX_EVALUATION_WRITES,
  MAX_EVALUATION_DRAFT_WRITES,
  MAX_PUBLIC_VOTE_WRITES,
  MAX_JOIN_REQUESTS,
  MAX_DIRECTORY_RESULTS,
  PROFILE_WRITE_INTERVAL_MINUTES,
  PROFILE_REFRESH_MINUTES,
  CLASS_COLORS,
  DEFAULT_CLASS_COLOR,
  isClassColorId,
  classColor,
  hasClassColor,
  CYCLE_STATUSES,
  STUDENT_VISIBLE_CYCLE_STATUSES,
  EDITABLE_CYCLE_STATUSES,
  RESULTS_VISIBILITY,
  AUDIT_ACTIONS,
  DEFAULT_SETTINGS,
  DEFAULT_CRITERIA,
  DEFAULT_CRITERION_DESCRIPTIONS,
  withDefaultDescriptions,
  DEFAULT_RUBRIC,
  DISTRIBUTION_BANDS,
}
export type { ClassColorId, ClassColor }
