import { MAX_CLASS_EDITORS } from '@avaliaif/shared'
import type { HelpTopic } from './types.ts'

/** Ajuda das páginas "Minhas turmas" e da turma (alunos, pedidos, dados e ciclos). */

const turma: HelpTopic = {
  title: 'Turma',
  summary: 'Reúne os alunos de uma disciplina e os ciclos de avaliação deles. Os alunos só veem as turmas em que estão matriculados.',
  blocks: [
    { text: 'Só o nome e o ano são obrigatórios. Campus, curso e disciplina ajudam a reconhecer a turma e aparecem para os alunos quando ela fica visível em "Encontrar turmas".' },
    { heading: 'Cor', text: 'Marca a turma nas listas, para achá-la mais rápido. Branco é o padrão e não muda a aparência.' },
  ],
  video: { id: 'criar-turma', label: 'Vídeo: como criar uma turma, preencher os dados e adicionar outro servidor com acesso. Ambiente de teste com dados fictícios.' },
  related: () => [servidoresAcesso],
}

const importarSigaa: HelpTopic = {
  title: 'Importar do SIGAA',
  summary: 'Cadastra todos os alunos de uma vez, com nome, matrícula e e-mail institucional, a partir da página Participantes da turma virtual no SIGAA.',
  blocks: [
    { text: 'O e-mail de cada aluno é o usuário do SIGAA com @aluno.ifsc.edu.br. Alunos sem usuário no SIGAA são listados à parte e não entram.' },
    { text: 'O texto colado é lido no seu navegador. Nada é gravado antes de você conferir a prévia e confirmar.' },
  ],
  video: { id: 'sigaa-participantes', label: 'Vídeo: como copiar a lista de participantes do SIGAA e colar no AvaliaIF. Os dados pessoais aparecem borrados.' },
  related: () => [colarLista, removerAusentes],
}

const colarLista: HelpTopic = {
  title: 'Colar lista ou importar CSV',
  summary: 'Aceita um e-mail institucional por linha, ou um CSV com cabeçalho contendo email e, opcionalmente, nome e matricula.',
  blocks: [{ text: 'Reimportar a lista corrigida atualiza nomes e matrículas e inclui quem falta, sem criar duplicatas. A prévia mostra o que é novo, atualizado ou reativado.' }],
  related: () => [removerAusentes],
}

const removerAusentes: HelpTopic = {
  title: 'Remover quem não está na lista',
  summary: 'Marca como removidos os alunos da turma que não aparecem na lista importada, para a turma ficar igual a ela.',
  blocks: [{ text: 'O registro do aluno é mantido e pode ser reativado. Ciclos já abertos não mudam: cada um guarda a própria lista de participantes desde a abertura.' }],
}

const alunosTurma: HelpTopic = {
  title: 'Alunos da turma',
  summary: 'Os alunos ativos participam dos próximos ciclos abertos nesta turma.',
  blocks: [{ text: 'Incluir ou remover alunos não altera um ciclo já aberto. Para incluir alguém num ciclo em andamento, pause as avaliações na Configuração do ciclo e reabra: as avaliações dele são criadas e o que os outros já fizeram é preservado.' }],
}

const pedidosInclusao: HelpTopic = {
  title: 'Pedidos de inclusão',
  summary: 'Com a turma visível, qualquer aluno @aluno.ifsc.edu.br a encontra em "Encontrar turmas" e pede para entrar. Você aceita ou recusa na aba Pedidos.',
  blocks: [
    { text: 'Os alunos veem nome, disciplina, curso, câmpus, período e o e-mail do responsável. A lista de alunos continua visível só para os servidores da turma.' },
    { text: 'Ocultar a turma não apaga os pedidos já feitos. Turmas arquivadas nunca aparecem.' },
  ],
}

const servidoresAcesso: HelpTopic = {
  title: 'Servidores com acesso',
  summary: 'Co-servidores gerenciam alunos, ciclos, projetos, apuração e publicação desta turma, como o responsável.',
  blocks: [{ text: `Só o responsável altera esta lista e arquiva a turma. São até ${MAX_CLASS_EDITORS} co-servidores, com e-mail @ifsc.edu.br. Um co-servidor pode deixar a turma; só o responsável pode incluí-lo de novo.` }],
}

const duplicarTurma: HelpTopic = {
  title: 'Duplicar turma',
  summary: 'Cria outra turma com os mesmos dados e, se marcado, com os alunos ativos. Útil para uma nova turma da mesma disciplina.',
  blocks: [{ text: 'Ciclos, pedidos e servidores com acesso não são copiados. Os ciclos podem ser duplicados um a um, na lista de ciclos.' }],
}

const arquivarTurma: HelpTopic = {
  title: 'Arquivar turma',
  summary: 'Guarda uma turma encerrada: ela não aceita novos ciclos nem avaliações e deixa de aparecer para pedidos de inclusão.',
  blocks: [{ text: 'Os resultados publicados continuam disponíveis aos alunos. A turma pode ser reativada pelo responsável.' }],
}

const duplicarCiclo: HelpTopic = {
  title: 'Duplicar ciclo',
  summary: 'Cria um ciclo em rascunho com o título, as orientações, os critérios, a rubrica e as opções de outro ciclo.',
  blocks: [
    { text: 'Avaliações e resultados não são copiados. Os projetos são copiados se a opção estiver marcada; em outra turma, os integrantes ficam em branco, porque os alunos são outros.' },
    { text: 'Também é o caminho para fazer uma nova versão de um ciclo já fechado.' },
  ],
}

const ajudaTurma = {
  turma,
  importarSigaa,
  colarLista,
  removerAusentes,
  alunosTurma,
  pedidosInclusao,
  servidoresAcesso,
  duplicarTurma,
  arquivarTurma,
  duplicarCiclo,
} satisfies Record<string, HelpTopic>

export { ajudaTurma }
