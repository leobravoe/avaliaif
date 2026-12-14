/**
 * Exemplos e dicas dos campos que entram no texto do certificado e nos relatórios.
 *
 * O certificado monta a frase com cada campo em seu lugar ("na unidade curricular <disciplina>
 * do curso <curso>, turma <nome> (<ano>/<semestre>) ... Câmpus <campus>"). Um campo que repete
 * outro aparece duas vezes no PDF; por isso cada dica diz o que não escrever ali.
 */
const classGuides = {
  name: { placeholder: 'Ex.: 2º ano A', hint: 'Só o que distingue a turma, sem curso, disciplina nem ano.' },
  campus: { placeholder: 'Ex.: Gaspar', hint: 'Sem a palavra "Câmpus".' },
  course: { placeholder: 'Ex.: Técnico em Informática', hint: 'Sem turma, disciplina nem ano.' },
  subject: { placeholder: 'Ex.: Projeto Integrador II', hint: 'Sem curso nem turma.' },
  semester: { placeholder: 'Ex.: 2', hint: '1 ou 2, ou vazio.' },
  description: { placeholder: 'Ex.: horário e sala dos encontros (não vai para o certificado)' },
}

const cycleGuides = {
  title: { placeholder: 'Ex.: Apresentação dos projetos finais', hint: 'Só o nome do evento, sem disciplina, turma nem ano.' },
  description: { placeholder: 'Ex.: cada equipe tem 10 minutos; avalie ao fim de cada apresentação.' },
}

const projectGuides = {
  title: { placeholder: 'Ex.: Old Kiri', hint: 'Só o nome do projeto, sem aspas, equipe nem categoria.' },
  teamName: { placeholder: 'Ex.: Grupo A', hint: 'Não repita o título do projeto.' },
  description: { placeholder: 'Ex.: jogo de plataforma para ensinar lógica de programação.' },
  instructions: { placeholder: 'Ex.: entre com o usuário "visitante" para testar.' },
  urls: {
    repositoryUrl: 'https://github.com/usuario/projeto',
    applicationUrl: 'https://usuario.github.io/projeto',
    videoUrl: 'https://youtu.be/…',
    imageUrl: 'https://… (endereço direto da imagem)',
  },
}

const studentGuides = {
  name: { placeholder: 'Nome completo, como no SIGAA', hint: 'Sai assim no certificado; confira acentos e sobrenomes.' },
}

const certificateGuides = {
  role: { placeholder: 'Ex.: Professor de Informática', hint: 'Só o cargo; seu nome já aparece acima.' },
  revokeReason: 'Ex.: nome do aluno com grafia errada; certificado reemitido.',
  signersReason: 'Ex.: inclusão da coordenadora do curso',
}

const criterionGuides = {
  name: 'Ex.: Criatividade',
  description: 'O que o avaliador deve observar neste critério.',
  bandLabel: 'Ex.: Bom',
}

export { classGuides, cycleGuides, projectGuides, studentGuides, certificateGuides, criterionGuides }
