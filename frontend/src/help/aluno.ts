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

const certificadoAluno: HelpTopic = {
  title: 'Seu certificado de colocação',
  summary: 'O servidor emitiu certificados para os projetos mais bem colocados neste ciclo. Baixe o PDF e guarde ou envie para quem precisar.',
  blocks: [
    {
      items: [
        'O certificado traz um código de verificação e um QR Code. Quem os tiver pode conferir, no site do AvaliaIF e sem login, se o certificado é autêntico e continua válido.',
        'A página de validação mostra seu nome, a posição, o projeto, o ciclo e quem assinou. Seu e-mail não aparece.',
        'Se o nome estiver errado, fale com o servidor: ele corrige o cadastro e emite um novo certificado; o anterior passa a constar como revogado.',
      ],
    },
  ],
}

const ajudaAluno = {
  certificadoAluno,
  notasPorCriterio,
  feedback,
  notaPares,
  notaAcademicaAluno,
  comparacaoTurma,
} satisfies Record<string, HelpTopic>

export { ajudaAluno }
