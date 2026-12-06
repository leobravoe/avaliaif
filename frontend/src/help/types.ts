/** Vídeos de ajuda em `assets/videos` (gerados por scripts/videos; docs/VIDEOS.md). */
type HelpVideoId = 'criar-turma' | 'criar-ciclo' | 'configurar-ciclo' | 'sigaa-participantes' | 'projetos-planilha' | 'aluno-avaliar' | 'aluno-resultados'

/** Trecho de um tópico: um título opcional, um parágrafo e/ou uma lista. */
interface HelpBlock {
  heading?: string
  text?: string
  items?: string[]
}

/**
 * Explicação aberta pelo botão "?" ao lado de um campo, card, indicador ou modal (DECISIONS,
 * 06/12/2026). Cada página importa só os tópicos que usa, para os textos ficarem no chunk dela.
 */
interface HelpTopic {
  title: string
  /** Primeiro parágrafo: o que é, em uma ou duas frases. */
  summary: string
  blocks?: HelpBlock[]
  video?: { id: HelpVideoId; label: string }
  /** Tópicos relacionados, abertos no mesmo diálogo. Função para permitir referências cruzadas. */
  related?: () => HelpTopic[]
}

export type { HelpBlock, HelpTopic, HelpVideoId }
