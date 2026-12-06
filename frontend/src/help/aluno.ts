import type { HelpTopic } from './types.ts'

/** Ajuda das telas do aluno: formulário de avaliação e resultados publicados. */

const notasPorCriterio: HelpTopic = {
  title: 'Como dar as notas',
  summary: 'Dê uma nota a cada critério, pensando só naquele aspecto do projeto. A descrição abaixo do nome do critério diz o que observar.',
  blocks: [
    { text: 'A faixa que aparece junto da nota (por exemplo, "Bom") ajuda a manter o mesmo padrão entre os projetos. A nota final do projeto é calculada com os pesos definidos pelo servidor.' },
    {
      heading: 'Salvar e enviar',
      items: [
        '"Rascunho" guarda o que você preencheu, mas a avaliação continua pendente.',
        '"Enviar" conclui a avaliação. Ela só conta depois de enviada.',
      ],
    },
    { heading: 'Anonimato', text: 'A equipe avaliada nunca sabe quem deu cada nota. Só o servidor da turma vê as respostas individuais.' },
  ],
  related: () => [feedback],
}

const feedback: HelpTopic = {
  title: 'Feedback para a equipe',
  summary: 'Comentários que ajudam a equipe a melhorar: o que ficou bom e o que pode ser aperfeiçoado.',
  blocks: [
    { text: 'Seja específico e respeitoso: cite partes do projeto e sugira caminhos. Os comentários chegam à equipe sem o seu nome e só depois da publicação dos resultados.' },
    { text: 'O servidor pode ocultar comentários ofensivos. Campos com * são obrigatórios neste ciclo.' },
  ],
}

const notaPares: HelpTopic = {
  title: 'Nota da avaliação entre pares',
  summary: 'Média das avaliações válidas que o seu projeto recebeu dos colegas, já com os pesos de cada critério.',
  blocks: [{ text: 'Quem avaliou nunca é identificado. Com poucas avaliações, a distribuição das notas e os comentários podem não ser mostrados, para proteger o anonimato.' }],
}

const notaAcademicaAluno: HelpTopic = {
  title: 'Nota acadêmica do projeto',
  summary: 'Combina a nota dos colegas com a nota dada pelo servidor, nos pesos indicados abaixo do número.',
  blocks: [{ text: 'Ela é diferente da nota entre pares e é mostrada só à sua equipe.' }],
}

const comparacaoTurma: HelpTopic = {
  title: 'Comparação com a turma',
  summary: '"Média da turma" é a média das notas de todos os projetos. "Seu desempenho" é a diferença entre a nota do seu projeto e essa média: positiva, acima; negativa, abaixo.',
}

const ajudaAluno = {
  notasPorCriterio,
  feedback,
  notaPares,
  notaAcademicaAluno,
  comparacaoTurma,
} satisfies Record<string, HelpTopic>

export { ajudaAluno }
