import {
  DEFAULT_CERTIFICATE_SETTINGS,
  MAX_CERTIFICATE_SIGNATURES,
  MAX_CERTIFICATE_TOP_N,
  DEFAULT_CRITERIA,
  DEFAULT_PROJECT_CATEGORY,
  DEFAULT_RUBRIC,
  DEFAULT_SETTINGS,
  MAX_CRITERIA,
  MAX_FEEDBACK_LENGTH,
  MAX_PROJECT_MEMBERS,
  MIN_WAIVER_REASON,
  PHASE_LABELS,
  RESULTS_VISIBILITY,
  VISIBILITY_LABELS,
  VISIBILITY_SUMMARIES,
} from '@avaliaif/shared'
import type { HelpTopic } from './types.ts'

/**
 * Ajuda da página do ciclo e do modal "Novo ciclo". Números e padrões vêm das constantes de
 * `shared`, para o texto não ficar diferente do comportamento quando elas mudarem.
 */

const marcada = (value: boolean) => (value ? 'marcada' : 'desmarcada')
const percent = (value: number) => `${Math.round(value * 100)}%`
const defaults = DEFAULT_SETTINGS

// ---------------------------------------------------------------- Visão geral e criação

const cicloVisaoGeral: HelpTopic = {
  title: 'Como funciona um ciclo de avaliação',
  summary: 'Um ciclo é uma rodada de avaliação entre pares: os alunos da turma avaliam os projetos dos colegas com os critérios que você definir, e você publica os resultados quando quiser.',
  blocks: [
    {
      heading: 'Etapas',
      items: [
        'Rascunho: configure critérios, regras e prazos e cadastre os projetos. Os alunos ainda não veem o ciclo.',
        'Abertura: "Validar e abrir ciclo" confere a configuração e gera as avaliações obrigatórias de cada aluno. A partir daí, critérios, projetos e regras ficam travados.',
        'Avaliação: entre a abertura e o prazo, os alunos avaliam. Você acompanha na aba Participação.',
        'Encerramento: na aba Publicação, você encerra e revisa os resultados, que só você vê.',
        'Publicação: os resultados ficam visíveis aos alunos conforme a visibilidade escolhida.',
      ],
    },
    { text: 'Tudo o que é preenchido ao criar o ciclo pode ser ajustado depois, na aba Configuração, enquanto ele for rascunho.' },
  ],
  video: { id: 'criar-ciclo', label: 'Vídeo: como criar um ciclo pelo botão Novo ciclo: título, modelo de critérios, abertura e encerramento. Ambiente de teste com dados fictícios.' },
  related: () => [modeloCriterios, abertura, prazo, fase],
}

const configurarCiclo: HelpTopic = {
  title: 'Como configurar o ciclo',
  summary: 'Enquanto o ciclo for rascunho, esta aba pode ser alterada e salva quantas vezes for preciso. Os alunos só veem o ciclo depois de "Validar e abrir ciclo".',
  blocks: [
    {
      heading: 'Passo a passo',
      items: [
        'Dados do ciclo: título, orientações para os alunos, abertura e prazo de encerramento.',
        'Critérios: nome, descrição para o aluno, peso relativo e nota máxima. "Adicionar critério" inclui outro; a lixeira remove.',
        'Rubrica: as faixas que traduzem a nota em classificação, mostradas ao aluno ao avaliar.',
        'Regras: escala, mínimo para divulgar, edição de avaliações enviadas, autoavaliação e exigência de todas as avaliações.',
        'Liberação, comentários, visibilidade dos resultados e, se precisar, a nota acadêmica.',
        'Clique em "Salvar rascunho". O aviso "Configuração salva." aparece no topo da aba.',
        'Se quiser reutilizar, salve critérios, rubrica e regras como modelo.',
        'Depois, cadastre os projetos na aba Projetos e use "Validar e abrir ciclo".',
      ],
    },
  ],
  video: { id: 'configurar-ciclo', label: 'Vídeo: como configurar um ciclo já criado na aba Configuração: orientações, critérios, rubrica, regras, visibilidade, nota acadêmica e modelo. Ambiente de teste com dados fictícios.' },
  related: () => [cicloVisaoGeral, criterios, visibilidade, validarAbrir],
}

const modeloCriterios: HelpTopic = {
  title: 'Modelo de critérios',
  summary: 'Um modelo guarda os critérios, a rubrica e as regras de um ciclo para você reaproveitar em outros, sem configurar tudo de novo.',
  blocks: [
    {
      heading: 'Critérios padrão',
      text: 'Sem modelo, o ciclo começa com os critérios da proposta do AvaliaIF:',
      items: DEFAULT_CRITERIA.map((criterion) => `${criterion.name}: peso ${criterion.weight}, nota máxima ${criterion.maxScore}`),
    },
    { heading: 'Como criar um modelo', text: 'Na aba Configuração de um ciclo, use "Salvar critérios, rubrica e regras como modelo", no fim da página. O modelo passa a aparecer aqui, nos próximos ciclos.' },
    { heading: 'O que não vem do modelo', text: 'Título, orientações, prazos e projetos são de cada ciclo. Para copiar também essas informações, use "Duplicar" na lista de ciclos.' },
  ],
  related: () => [criterios, visibilidade],
}

const abertura: HelpTopic = {
  title: 'Abertura',
  summary: 'Data e hora a partir das quais os alunos podem enviar avaliações.',
  blocks: [
    { text: 'O ciclo não abre sozinho nesse horário: ele continua em rascunho até você usar "Validar e abrir ciclo" na aba Configuração. Se abrir antes do horário, os alunos já veem o ciclo, mas o envio só é aceito a partir dele (fase "Agendado").' },
    { heading: 'Quando pode mudar', text: 'No rascunho e durante a edição de um ciclo pausado.' },
  ],
  related: () => [prazo, validarAbrir],
}

const prazo: HelpTopic = {
  title: 'Prazo de encerramento',
  summary: 'Até quando os alunos podem enviar e, se permitido, editar avaliações.',
  blocks: [
    { text: 'Depois do prazo, novos envios são recusados, mas o ciclo não encerra sozinho. Se faltar alguma avaliação, ele fica em "Aguardando pendências"; o encerramento é sempre feito por você, na aba Publicação.' },
    { heading: 'Mudar o prazo', text: 'No rascunho, altere aqui. Com o ciclo aberto, use "Prorrogar prazo": o novo prazo precisa ser posterior ao atual e a justificativa fica na auditoria. Depois do encerramento, "Reabrir avaliações" define um novo prazo.' },
    { heading: 'Limite diário do banco de dados', text: 'O AvaliaIF usa a cota gratuita do Firebase, renovada todo dia de madrugada no horário de Brasília. Se ela acabar perto do prazo, os alunos ficam sem acesso até a renovação. Por isso, um aviso aparece quando o prazo fica muitas horas depois dela.' },
  ],
  related: () => [abertura, exigirTodas],
}

const prorrogar: HelpTopic = {
  title: 'Prorrogar prazo',
  summary: 'Dá mais tempo aos alunos sem pausar nem reabrir o ciclo.',
  blocks: [
    { text: 'O novo prazo precisa ser posterior ao atual. A justificativa é obrigatória e fica registrada na aba Auditoria, com seu nome e a data.' },
    { text: 'Se o ciclo já foi encerrado, use "Reabrir avaliações" na aba Publicação.' },
  ],
  related: () => [prazo],
}

// ---------------------------------------------------------------- Configuração

const descricao: HelpTopic = {
  title: 'Descrição e orientações',
  summary: 'Texto exibido aos alunos no topo do ciclo, no card "Orientações".',
  blocks: [
    {
      heading: 'O que costuma entrar',
      items: [
        'Como avaliar: o que observar em cada apresentação e o tom esperado nos comentários.',
        'Datas e ordem das apresentações.',
        'Quem verá os resultados, principalmente se a visibilidade for "Aberto à turma".',
      ],
    },
  ],
  related: () => [visibilidade],
}

const criterios: HelpTopic = {
  title: 'Critérios de avaliação',
  summary: `Cada critério é um aspecto do projeto que o aluno avalia com uma nota, como "Qualidade técnica". Um ciclo pode ter até ${MAX_CRITERIA} critérios.`,
  blocks: [
    { heading: 'Como a nota é calculada', text: 'A nota de cada avaliação é a média ponderada dos critérios, depois de cada nota ser convertida para a escala do ciclo. A nota do projeto é a média das avaliações válidas.' },
    { heading: 'Exemplo', text: 'Com pesos 30, 20 e 50 e notas 8, 6 e 9: (8 × 30 + 6 × 20 + 9 × 50) ÷ 100 = 8,1.' },
    { heading: 'Quando pode mudar', text: 'No rascunho, tudo. Com o ciclo pausado para edição e avaliações já enviadas, não é possível incluir ou remover critérios nem mudar a nota máxima, para as notas continuarem comparáveis; nomes, descrições e pesos podem mudar.' },
  ],
  related: () => [peso, notaMaxima, criterioDescricao, escala],
}

const criterioDescricao: HelpTopic = {
  title: 'Descrição para o aluno',
  summary: 'Explica ao aluno o que observar nesse critério. Aparece no formulário de avaliação, junto da nota.',
  blocks: [
    { text: 'Os critérios padrão já trazem uma descrição. Uma descrição clara reduz notas dadas por critérios diferentes entre os alunos.' },
  ],
  related: () => [criterios],
}

const peso: HelpTopic = {
  title: 'Peso do critério',
  summary: 'Quanto o critério conta na nota final, em relação aos outros. Os pesos são relativos: não precisam somar 100.',
  blocks: [
    { text: 'O percentual mostrado abaixo do campo é o peso dividido pela soma de todos os pesos. Pesos 2, 2 e 4 equivalem a 25%, 25% e 50%, assim como 20, 20 e 40.' },
    { text: 'O peso deve ser maior que zero.' },
  ],
  related: () => [criterios, notaMaxima],
}

const notaMaxima: HelpTopic = {
  title: 'Nota máxima do critério',
  summary: 'A maior nota que o aluno pode dar nesse critério. Pode ser diferente da escala do ciclo.',
  blocks: [
    { heading: 'Exemplo', text: 'Com escala 10 e um critério de nota máxima 5, a nota 4 nesse critério vale 8 no cálculo, porque é convertida para a escala antes da média ponderada.' },
    { text: 'Deve estar entre 1 e 1000. Fica travada quando o ciclo pausado já tem avaliações enviadas.' },
  ],
  related: () => [escala, peso],
}

const rubrica: HelpTopic = {
  title: 'Rubrica',
  summary: 'Faixas que dão um nome à nota, em percentual da escala. Os alunos veem a faixa enquanto escolhem a nota, e os resultados mostram a classificação de cada projeto.',
  blocks: [
    { heading: 'Faixas padrão', items: DEFAULT_RUBRIC.map((band) => `${percent(band.min)} a ${percent(band.max)}: ${band.label}`) },
    { text: 'Cada faixa precisa de um nome, e o início deve ser menor que o fim, entre 0% e 100%. Com escala 10, a faixa de 80% a 100% vai de 8 a 10.' },
  ],
  related: () => [escala],
}

const escala: HelpTopic = {
  title: 'Escala da nota',
  summary: `A nota máxima do resultado final. Com escala ${defaults.scoreScale} (padrão), as médias dos projetos vão de 0 a ${defaults.scoreScale}.`,
  blocks: [
    { text: 'As notas de cada critério são convertidas para essa escala antes da média. Ela também é a base da rubrica e da nota do servidor, quando a nota acadêmica está ligada.' },
    { text: 'Deve estar entre 1 e 1000.' },
  ],
  related: () => [notaMaxima, rubrica],
}

const minimoDivulgar: HelpTopic = {
  title: 'Mínimo para divulgar',
  summary: `Quantidade mínima de avaliações válidas que um projeto precisa ter para que a distribuição das notas e os comentários sejam publicados. O padrão é ${defaults.minEvaluationsForDisclosure}.`,
  blocks: [
    { heading: 'Por quê', text: 'Com poucas avaliações, a equipe poderia deduzir quem deu cada nota ou escreveu cada comentário. Abaixo do mínimo, os alunos veem a média e as notas por critério, mas não a distribuição nem os comentários.' },
    { text: 'Com votação do público geral, se a turma ou o público geral ficar abaixo do mínimo num projeto, a distribuição e os comentários desse projeto são retidos em todos os recortes, para que um não seja descoberto pela diferença entre os outros.' },
  ],
  related: () => [visibilidade, comentarios],
}

const edicaoEnviadas: HelpTopic = {
  title: 'Permitir edição de avaliações enviadas',
  summary: 'Marcada, o aluno pode alterar uma avaliação já enviada até o prazo. Desmarcada, o envio é definitivo.',
  blocks: [
    { text: 'Uma avaliação editada continua contando uma vez só, com a versão mais recente. Rascunhos podem ser alterados de qualquer forma até o envio.' },
    { heading: 'Padrão', text: `${marcada(defaults.allowEvaluationEditing)[0].toUpperCase()}${marcada(defaults.allowEvaluationEditing).slice(1)}.` },
  ],
}

const autoavaliacao: HelpTopic = {
  title: 'Permitir autoavaliação',
  summary: 'Marcada, os integrantes também avaliam o próprio projeto. Desmarcada, cada aluno avalia todos os projetos, menos o seu.',
  blocks: [
    { text: 'A opção muda a quantidade de avaliações obrigatórias, calculadas na abertura. Num ciclo pausado para edição, a mudança vale ao reabrir: as atribuições novas são criadas e as que deixam de existir são removidas.' },
    { heading: 'Padrão', text: `${marcada(defaults.allowSelfEvaluation)[0].toUpperCase()}${marcada(defaults.allowSelfEvaluation).slice(1)}.` },
  ],
  related: () => [validarAbrir],
}

const exigirTodas: HelpTopic = {
  title: 'Exigir todas as avaliações para encerrar',
  summary: 'Marcada, o ciclo só pode ser encerrado quando cada avaliação obrigatória tiver sido enviada ou dispensada com justificativa.',
  blocks: [
    { text: 'Desmarcada, você pode encerrar a qualquer momento; as avaliações não feitas não entram nas médias e continuam nos relatórios de pendências.' },
    { heading: 'Se alguém faltar', text: 'Dispense o aluno na aba Participação, com o motivo, ou use "Permitir encerrar com pendências" na aba Publicação. As duas decisões ficam na auditoria.' },
  ],
  related: () => [dispensa, encerrarComPendencias],
}

const liberacao: HelpTopic = {
  title: 'Liberação das avaliações',
  summary: 'Define quando cada projeto pode ser avaliado.',
  blocks: [
    {
      items: [
        'Todos os projetos na abertura (padrão): os alunos avaliam qualquer projeto assim que o ciclo abre.',
        'Por projeto, conforme as apresentações: os projetos começam bloqueados e você libera cada um na aba Projetos, logo depois da apresentação da equipe. A tela dos alunos se atualiza sozinha. "Liberar todos" libera o restante de uma vez, se não der para acompanhar.',
      ],
    },
    { text: 'Bloquear um projeto de novo não apaga envios nem rascunhos.' },
  ],
  related: () => [liberacaoPorProjeto],
}

const publicoGeral: HelpTopic = {
  title: 'Votação do público geral',
  summary: 'Permite que qualquer aluno com e-mail @aluno.ifsc.edu.br, mesmo de fora da turma, vote nos projetos pelo link ou pelo QR Code do ciclo.',
  blocks: [
    {
      items: [
        'O voto é opcional e não gera pendências.',
        'Cada pessoa vota uma vez por projeto. Quem integra o projeto não vota nele.',
        'Alunos da turma que abrem o link são levados às próprias avaliações obrigatórias.',
        'Nos resultados, os números podem ser filtrados: todos, só a turma ou só o público geral.',
      ],
    },
    { text: 'O link e o QR Code aparecem na aba Projetos. A página pública não mostra e-mails de alunos.' },
  ],
  related: () => [minimoDivulgar],
}

const comentarios: HelpTopic = {
  title: 'Comentários',
  summary: `Com "Permitir comentários", o formulário traz os campos "Pontos positivos" e "Sugestões de melhoria", com até ${MAX_FEEDBACK_LENGTH} caracteres cada.`,
  blocks: [
    { text: '"Exigir pontos positivos" e "Exigir sugestões de melhoria" tornam o campo obrigatório para enviar a avaliação.' },
    { text: 'Os comentários chegam à equipe sem identificar quem escreveu. Depois do encerramento, você pode ocultar um comentário impróprio na aba Avaliações; o texto original é preservado.' },
  ],
  related: () => [minimoDivulgar, moderacao],
}

const visibilidade: HelpTopic = {
  title: 'Visibilidade dos resultados',
  summary: 'Define o que os alunos veem quando os resultados são publicados.',
  blocks: [
    { items: RESULTS_VISIBILITY.map((key) => `${VISIBILITY_LABELS[key]}: ${VISIBILITY_SUMMARIES[key]}`) },
    { heading: 'Em qualquer visibilidade', text: 'Quem avaliou nunca é identificado. A nota acadêmica só aparece se "Divulgar a nota acadêmica aos alunos" estiver marcada. Nada é publicado sem a sua confirmação.' },
    { heading: 'Mudar depois', text: 'A visibilidade pode ser trocada na aba Publicação sem reabrir as avaliações. Com resultados já publicados, a troca gera uma nova versão, e os alunos a veem na hora.' },
    { heading: 'Padrão', text: `${VISIBILITY_LABELS[defaults.resultsVisibility]}. Nesse modo, avise os alunos nas orientações do ciclo.` },
  ],
  related: () => [classificacao, comentariosOutros, minimoDivulgar],
}

const classificacao: HelpTopic = {
  title: 'Mostrar classificação entre projetos',
  summary: 'Mostra a posição de cada projeto pela nota média, no geral e dentro da categoria.',
  blocks: [
    { text: 'Só existe nas visibilidades Compartilhado e Aberto à turma, em que os alunos veem as notas dos outros projetos.' },
  ],
  related: () => [visibilidade],
}

const comentariosOutros: HelpTopic = {
  title: 'Comentários dos outros projetos',
  summary: 'No modo Aberto à turma, decide se os alunos leem também os comentários recebidos pelas outras equipes.',
  blocks: [
    { text: 'Desmarcada, a turma vê notas, critérios e distribuição de todos, mas cada equipe lê só os próprios comentários. Marcada, a moderação e o mínimo para divulgar continuam valendo.' },
  ],
  related: () => [visibilidade, moderacao],
}

const notaAcademica: HelpTopic = {
  title: 'Nota acadêmica',
  summary: 'Combina a nota dos colegas com uma nota dada por você a cada projeto. A nota entre pares continua existindo separada; a acadêmica é uma informação a mais.',
  blocks: [
    { heading: 'Como é calculada', text: 'Nota acadêmica = nota dos alunos × peso dos alunos + nota do servidor × (100% − peso dos alunos).' },
    { heading: 'Exemplo', text: 'Com peso dos alunos 40%, nota dos alunos 8,5 e nota do servidor 9,5: 0,4 × 8,5 + 0,6 × 9,5 = 9,1.' },
    { text: `A nota do servidor é lançada na aba Resultados e fica fixa a partir da publicação. O peso padrão dos alunos é ${percent(defaults.academicComposition.peerWeight)}.` },
  ],
  related: () => [divulgarAcademica, notaServidor],
}

const divulgarAcademica: HelpTopic = {
  title: 'Divulgar a nota acadêmica aos alunos',
  summary: 'Marcada, cada equipe vê a própria nota acadêmica nos resultados publicados. Desmarcada, só você a vê.',
  blocks: [{ text: 'A nota acadêmica de um projeto nunca é mostrada às outras equipes, em nenhuma visibilidade.' }],
  related: () => [notaAcademica],
}

const salvarModelo: HelpTopic = {
  title: 'Salvar como modelo',
  summary: 'Guarda os critérios, a rubrica e as regras deste ciclo com um nome, para usar ao criar outros ciclos.',
  blocks: [{ text: 'O modelo é seu e aparece em "Modelo de critérios", no modal "Novo ciclo", em todas as suas turmas. Título, orientações, prazos e projetos não fazem parte dele.' }],
  related: () => [modeloCriterios],
}

const validarAbrir: HelpTopic = {
  title: 'Validar e abrir ciclo',
  summary: 'Confere a configuração e gera as avaliações obrigatórias: cada aluno ativo da turma avalia cada projeto, menos o próprio (a não ser que a autoavaliação esteja marcada).',
  blocks: [
    {
      heading: 'Ao abrir',
      items: [
        'Critérios, pesos, escalas, regras e projetos ficam travados, para todos serem avaliados pelas mesmas regras.',
        'A lista de participantes é fixada: alunos incluídos na turma depois não entram no ciclo automaticamente.',
        'Os alunos passam a ver o ciclo e podem avaliar a partir da abertura.',
      ],
    },
    { text: 'O resumo antes de confirmar mostra participantes, projetos e avaliações obrigatórias, com os avisos encontrados. Para corrigir algo depois, use "Pausar avaliações e editar".' },
  ],
  related: () => [pausar, autoavaliacao],
}

const pausar: HelpTopic = {
  title: 'Pausar avaliações e editar',
  summary: 'Libera a configuração de um ciclo aberto para correções. Enquanto isso, os alunos não conseguem enviar nem alterar avaliações.',
  blocks: [
    { text: 'Avaliações enviadas, rascunhos e dispensas ficam preservados. Ao reabrir, um resumo mostra as avaliações mantidas, criadas (projetos ou alunos incluídos) e removidas.' },
    { text: 'Com avaliações já enviadas, não é possível incluir ou remover critérios nem mudar notas máximas. O motivo da pausa fica na auditoria.' },
  ],
  related: () => [validarAbrir],
}

// ---------------------------------------------------------------- Cabeçalho

const fase: HelpTopic = {
  title: 'Fase do ciclo',
  summary: 'Situação atual do ciclo, calculada a partir do estado gravado e do relógio.',
  blocks: [
    {
      items: [
        `${PHASE_LABELS.draft}: em configuração; os alunos não veem o ciclo.`,
        `${PHASE_LABELS.opening}: a abertura começou e não terminou; retome ou cancele na Configuração.`,
        `${PHASE_LABELS.scheduled}: aberto, mas antes do horário de abertura.`,
        `${PHASE_LABELS.evaluating}: os alunos podem avaliar.`,
        `${PHASE_LABELS.editing}: você está corrigindo a configuração.`,
        `${PHASE_LABELS.awaiting}: o prazo passou e ainda há pendências.`,
        `${PHASE_LABELS.ready}: todas as avaliações foram enviadas ou dispensadas.`,
        `${PHASE_LABELS.review}: encerrado; os resultados estão visíveis só para você.`,
        `${PHASE_LABELS.published}: os alunos veem os resultados.`,
        `${PHASE_LABELS.archived}: não aceita mais alterações.`,
      ],
    },
  ],
  related: () => [cicloVisaoGeral],
}

const avaliacoesEsperadas: HelpTopic = {
  title: 'Avaliações esperadas',
  summary: 'Total de avaliações obrigatórias geradas na abertura: cada participante avalia cada projeto, menos o próprio, salvo autoavaliação.',
  blocks: [{ text: 'Votos do público geral não entram nessa conta, porque são opcionais.' }],
  related: () => [pendentes, conclusao],
}

const recebidas: HelpTopic = {
  title: 'Avaliações recebidas',
  summary: 'Avaliações obrigatórias enviadas pelos alunos. Rascunhos não contam.',
  blocks: [{ text: 'As dispensadas aparecem abaixo do número, à parte: não são recebidas, mas deixam de ser pendência.' }],
  related: () => [pendentes, dispensa],
}

const pendentes: HelpTopic = {
  title: 'Avaliações pendentes',
  summary: 'Avaliações obrigatórias ainda não enviadas nem dispensadas. Um rascunho salvo continua pendente até o envio.',
  blocks: [{ text: 'A aba Participação mostra quem deve cada uma. Com "Exigir todas as avaliações para encerrar", o ciclo só encerra sem pendências.' }],
  related: () => [exigirTodas, dispensa],
}

const conclusao: HelpTopic = {
  title: 'Conclusão geral',
  summary: 'Percentual das avaliações esperadas já resolvidas: recebidas mais dispensadas, divididas pelas esperadas.',
  related: () => [avaliacoesEsperadas],
}

// ---------------------------------------------------------------- Projetos

const categoria: HelpTopic = {
  title: 'Categoria do projeto',
  summary: 'Agrupa projetos parecidos, como "Jogos" ou "Sistemas". Nos resultados, é possível filtrar por categoria e comparar cada projeto com a média da categoria.',
  blocks: [{ text: `Sem categoria, o projeto fica em "${DEFAULT_PROJECT_CATEGORY}". Com a classificação ligada, aparece também a posição dentro da categoria.` }],
}

const ordem: HelpTopic = {
  title: 'Ordem',
  summary: 'Posição do projeto nas listas, normalmente a ordem das apresentações. Na aba Participação, os projetos aparecem como P1, P2… por essa ordem.',
}

const integrantes: HelpTopic = {
  title: 'Integrantes',
  summary: 'Alunos da turma que fizeram o projeto. Eles não avaliam o próprio projeto (salvo autoavaliação) e veem os resultados dele.',
  blocks: [
    { text: `Um projeto pode ter até ${MAX_PROJECT_MEMBERS} integrantes. Um selo indica o aluno que já está em outro projeto; a abertura avisa quem está em mais de um projeto ou em nenhum.` },
    { text: 'Aluno sem projeto avalia todos os projetos normalmente.' },
  ],
  related: () => [autoavaliacao],
}

const importarProjetos: HelpTopic = {
  title: 'Importar projetos',
  summary: 'Cria os projetos de uma vez a partir das células copiadas de uma planilha ou de um arquivo CSV.',
  blocks: [
    { text: 'Cada grupo vira um projeto, e os nomes são ligados aos alunos da turma. Reimportar a lista corrigida atualiza os projetos de mesmo título ou da mesma equipe, sem duplicar.' },
    { text: 'A prévia mostra o que será criado e atualizado antes de confirmar.' },
  ],
  video: { id: 'projetos-planilha', label: 'Vídeo: como copiar os grupos de uma planilha e colar no AvaliaIF. Os nomes dos alunos aparecem borrados.' },
  related: () => [integrantes, categoria],
}

const excluirAusentes: HelpTopic = {
  title: 'Excluir projetos que não estão na lista',
  summary: 'Deixa o ciclo exatamente igual à planilha: os projetos cadastrados que não aparecem na lista colada são excluídos.',
  blocks: [{ text: 'Desmarcada, a importação só cria e atualiza. Num ciclo pausado para edição, avaliações de um projeto excluído ficam guardadas, mas deixam de contar.' }],
}

const liberacaoPorProjeto: HelpTopic = {
  title: 'Liberação por projeto',
  summary: 'Neste ciclo, cada projeto só pode ser avaliado depois que você o libera, normalmente logo após a apresentação da equipe.',
  blocks: [
    { text: 'Os alunos veem "Aguardando apresentação" nos projetos bloqueados, e a tela deles mostra a liberação sozinha. Bloquear de novo não apaga o que já foi salvo.' },
    { text: '"Liberar todos" não pode ser desfeito de uma vez: use-o quando não der para acompanhar as apresentações. Cada liberação fica na auditoria.' },
  ],
  related: () => [liberacao],
}

const linkPublico: HelpTopic = {
  title: 'Link da votação do público geral',
  summary: 'Endereço que qualquer aluno @aluno.ifsc.edu.br pode abrir para votar nos projetos, depois que o ciclo for aberto.',
  blocks: [{ text: 'Divulgue o link ou o QR Code do ciclo. Os QR Codes de cada projeto também levam à votação. O acesso exige login institucional.' }],
  related: () => [publicoGeral, qrCode],
}

const qrCode: HelpTopic = {
  title: 'QR Code',
  summary: 'Leva direto ao formulário de avaliação do projeto. Imprima ou mostre na apresentação para os alunos avaliarem pelo celular.',
  blocks: [{ text: 'O link exige login institucional e só abre o formulário para quem tem essa avaliação. Com votação do público geral, leva à página pública, que encaminha os alunos da turma às avaliações deles.' }],
}

// ---------------------------------------------------------------- Participação e avaliações

const matriz: HelpTopic = {
  title: 'Matriz de participação',
  summary: 'Mostra, para cada aluno (linhas), a situação da avaliação de cada projeto (colunas).',
  blocks: [
    {
      items: [
        '✓ Concluída: avaliação enviada.',
        '• Pendente: ainda não começou.',
        'R Rascunho: salva, mas não enviada; continua pendente.',
        'D Dispensada: deixou de ser obrigatória, com motivo registrado.',
        '— Não se aplica: o próprio projeto do aluno.',
      ],
    },
    { text: 'Clique no nome de um aluno para ver o detalhe, dispensar ou abrir a tela dele. Os dados são lidos ao abrir a aba; use "Atualizar" para ver envios recentes.' },
  ],
  related: () => [dispensa],
}

const dispensa: HelpTopic = {
  title: 'Dispensa justificada',
  summary: 'Tira a obrigação de uma avaliação pendente, por exemplo de um aluno que desistiu ou faltou à apresentação.',
  blocks: [
    { text: `O motivo é obrigatório (ao menos ${MIN_WAIVER_REASON} caracteres) e fica nos relatórios e na auditoria, com o responsável e a data. Avaliações já enviadas não podem ser dispensadas.` },
    { text: 'Para vários alunos, marque-os na primeira coluna da matriz e dispense tudo de uma vez.' },
  ],
  related: () => [exigirTodas, encerrarComPendencias],
}

const origem: HelpTopic = {
  title: 'Origem da avaliação',
  summary: 'Separa as avaliações dos alunos da turma dos votos do público geral.',
  related: () => [publicoGeral],
}

const situacaoAvaliacao: HelpTopic = {
  title: 'Enviadas e rascunhos',
  summary: 'Uma avaliação enviada conta nos resultados. Um rascunho foi salvo pelo aluno, mas não enviado: não conta e continua pendente.',
}

const moderacao: HelpTopic = {
  title: 'Moderação de comentários',
  summary: 'Oculta dos alunos um comentário impróprio. O texto original é preservado e continua visível para você e nos relatórios do servidor.',
  blocks: [{ text: 'Fica disponível depois do encerramento. O motivo e cada alteração ficam na auditoria. A nota da avaliação não muda.' }],
}

// ---------------------------------------------------------------- Resultados

const publicoConsiderado: HelpTopic = {
  title: 'Avaliações consideradas',
  summary: 'Escolhe quais avaliações entram nos números desta tela: todas, só as da turma ou só os votos do público geral.',
  blocks: [{ text: 'Pendências e inconsistências são sempre conferidas pela apuração completa.' }],
  related: () => [publicoGeral],
}

const notaMediaGeral: HelpTopic = {
  title: 'Nota média geral',
  summary: 'Média das notas médias dos projetos. Cada projeto pesa igual, independentemente de quantas avaliações recebeu.',
  blocks: [{ text: 'Projetos sem avaliações válidas ficam de fora; eles não recebem nota zero automaticamente.' }],
}

const avaliacoesValidas: HelpTopic = {
  title: 'Avaliações válidas',
  summary: 'Avaliações enviadas, com todos os critérios preenchidos, de atribuições que continuam valendo. Rascunhos e avaliações de alunos ou projetos removidos do ciclo não contam.',
  related: () => [minimoDivulgar],
}

const estatisticas: HelpTopic = {
  title: 'Estatísticas do projeto',
  summary: 'Resumo das notas ponderadas das avaliações válidas do projeto.',
  blocks: [
    {
      items: [
        'Média: a nota do projeto.',
        'Mediana: a nota do meio, menos sensível a notas extremas.',
        'Desvio padrão: quanto as notas se espalham em torno da média.',
        'Mínima e máxima: a menor e a maior nota recebidas.',
      ],
    },
    { heading: 'Avaliações divergentes', text: 'Uma avaliação é marcada como muito divergente quando se afasta da média do projeto mais que 2 desvios padrão ou 30% da escala. Nada é alterado automaticamente; revise na aba Avaliações.' },
  ],
}

const notaServidor: HelpTopic = {
  title: 'Nota do servidor',
  summary: 'Sua nota para o projeto, na escala do ciclo. Entra na nota acadêmica junto com a nota dos alunos.',
  blocks: [{ text: 'Pode ser lançada e corrigida até a publicação. Depois, fica fixa: para corrigir, revogue a publicação com justificativa e publique de novo.' }],
  related: () => [notaAcademica],
}

// ---------------------------------------------------------------- Publicação

const centralPublicacao: HelpTopic = {
  title: 'Encerrar e publicar',
  summary: 'O caminho dos resultados até os alunos: encerrar, revisar e publicar. Encerrar não publica.',
  blocks: [
    {
      items: [
        '"Encerrar e revisar resultados" fecha as avaliações e calcula a apuração, que só você vê.',
        '"Recalcular apuração" refaz o cálculo quando ele fica desatualizado em relação às avaliações recebidas.',
        '"Publicar resultados" libera tudo de uma vez aos alunos, conforme a visibilidade. A versão publicada não muda.',
        '"Republicar nova versão" gera outra versão completa e troca a visível numa única operação; a anterior fica no histórico.',
        '"Revogar publicação" esconde os resultados dos alunos, com justificativa.',
        '"Reabrir avaliações" volta a aceitar envios, com novo prazo e justificativa.',
        '"Arquivar ciclo" impede novas alterações; os resultados publicados continuam disponíveis.',
      ],
    },
    { heading: 'Requisitos', text: 'A publicação exige critérios configurados, abertura concluída, pendências resolvidas (ou permitidas) e uma apuração atualizada sem inconsistências.' },
  ],
  related: () => [encerrarComPendencias, versoes, visibilidade],
}

const encerrarComPendencias: HelpTopic = {
  title: 'Permitir encerrar com pendências',
  summary: 'Desliga a exigência de todas as avaliações para este ciclo, com justificativa registrada na auditoria.',
  blocks: [
    { text: 'Até o encerramento, os alunos continuam podendo avaliar dentro do prazo. As avaliações não feitas não entram nas médias e continuam nos relatórios de participação e de pendências.' },
    { text: 'Se poucos alunos faltaram, prefira dispensá-los individualmente na aba Participação.' },
  ],
  related: () => [dispensa, exigirTodas],
}

const versoes: HelpTopic = {
  title: 'Histórico de publicações',
  summary: 'Cada publicação gera uma versão numerada e imutável. Só uma fica visível aos alunos por vez.',
  blocks: [
    {
      items: [
        'Visível: a versão que os alunos veem agora.',
        'Substituída: trocada por uma versão mais nova.',
        'Revogada: retirada dos alunos, com justificativa.',
        'Em preparo: gravação em andamento, ainda não visível.',
      ],
    },
  ],
}

// ---------------------------------------------------------------- Relatórios, auditoria e visão do aluno

const relatoriosTurma: HelpTopic = {
  title: 'Relatórios da turma',
  summary: 'Planilhas e PDFs gerados no seu navegador, a partir dos mesmos dados das abas do ciclo.',
  blocks: [{ text: 'Eles contêm dados pessoais e respostas individuais, com quem avaliou: guarde-os com cuidado e não os repasse aos alunos (LGPD).' }],
}

const relatorioProjeto: HelpTopic = {
  title: 'Relatório individual do projeto',
  summary: 'PDF de um projeto, em duas versões.',
  blocks: [
    {
      items: [
        'Versão para a equipe: só o que a publicação ativa mostra, como os alunos veem. Pode ser entregue à equipe.',
        'Versão do servidor: inclui todos os comentários, inclusive os moderados. É só para você.',
      ],
    },
  ],
}

const auditoria: HelpTopic = {
  title: 'Auditoria do ciclo',
  summary: 'Registro das decisões tomadas no ciclo: abertura, pausas, prorrogações, dispensas, moderação, liberações e publicações, com responsável, data e justificativa.',
  blocks: [{ text: 'Os registros são gravados junto com a operação e não podem ser apagados. Use o filtro para ver um tipo de ação.' }],
}

const visaoAluno: HelpTopic = {
  title: 'Visão do aluno',
  summary: 'Mostra a tela de qualquer aluno do ciclo, como ele a vê, só para leitura. Serve para conferir o ciclo antes e depois de abrir.',
  blocks: [
    {
      heading: 'Etapas',
      items: [
        'Avaliação: o início, o ciclo e os formulários do aluno. As regras impedem que o servidor grave avaliações.',
        'Publicado: a publicação ativa recortada para o aluno.',
        'Prévia dos resultados: como os resultados vão ficar, sem publicar nada.',
      ],
    },
  ],
  related: () => [previaDados, testarVisibilidade],
}

const previaDados: HelpTopic = {
  title: 'Dados da prévia',
  summary: 'Simulados: avaliações fictícias geradas no navegador, na participação escolhida, para ver o formato dos resultados antes de abrir. Reais: as avaliações recebidas até agora.',
  blocks: [{ text: 'Nada da prévia é gravado nem mostrado aos alunos. "Gerar outra simulação" sorteia novas notas.' }],
}

const testarVisibilidade: HelpTopic = {
  title: 'Testar visibilidade',
  summary: 'Mostra a prévia com outra visibilidade sem mudar a configuração do ciclo.',
  related: () => [visibilidade],
}

// ---------------------------------------------------------------- Certificados de colocação

const certificados: HelpTopic = {
  title: 'Certificados de colocação',
  summary: 'Ligados, os alunos dos projetos mais bem colocados podem baixar um certificado em PDF com a posição, assinado eletronicamente por você e conferível por qualquer pessoa no site.',
  blocks: [
    {
      heading: 'Como funciona',
      items: [
        'Depois de publicar, você assina e emite os certificados na aba Publicação. Cada autor dos projetos colocados de 1º até a posição escolhida recebe um certificado com o próprio nome.',
        'Empates: projetos com a mesma média (nas duas casas decimais exibidas) recebem a mesma posição, e todos os empatados ganham certificado.',
        'Classificação geral usa a posição entre todos os projetos; "dentro da categoria" usa a posição entre os projetos da mesma categoria, e o certificado cita a categoria.',
      ],
    },
    {
      heading: 'Privacidade',
      items: [
        'Cada certificado tem um código de verificação. Quem tiver o código (ou ler o QR Code) vê, sem login, o nome do aluno, a posição, o projeto, o ciclo e quem assinou. O e-mail do aluno nunca aparece.',
        'O código é aleatório e não pode ser adivinhado; só o aluno, os servidores da turma e quem receber o certificado o conhecem. Avise a turma nas orientações do ciclo.',
      ],
    },
    { text: `Pode ser alterado até a publicação, inclusive com o ciclo aberto, na aba Publicação. Padrão: desligado; ao ligar, vale até o ${DEFAULT_CERTIFICATE_SETTINGS.topN}º lugar (máximo de ${MAX_CERTIFICATE_TOP_N}). Com resultados já publicados, salvar gera uma nova versão.` },
  ],
  related: () => [emitirCertificados, classificacao, visibilidade],
}

const emitirCertificados: HelpTopic = {
  title: 'Assinar e emitir os certificados',
  summary: 'A emissão grava um registro assinado com a sua conta Google e um certificado por aluno colocado. Os alunos baixam o PDF na tela de resultados.',
  blocks: [
    {
      heading: 'Assinatura',
      items: [
        'Seu nome vem da conta Google; o cargo ou a função (ex.: "Professor da unidade curricular") é o que você digitar.',
        `Ao emitir, você escolhe até ${MAX_CERTIFICATE_SIGNATURES} servidores da turma para assinar, contando você. Os escolhidos assinam depois, cada um com a própria conta; os PDFs baixados a partir daí já trazem as assinaturas feitas.`,
        'O sistema confere cada certificado com a versão publicada: posição, projeto e autoria não podem ser alterados, nem por você.',
      ],
    },
    {
      heading: 'Correções',
      items: [
        'Aluno sem nome no cadastro da turma fica sem certificado. Preencha o nome em Alunos e clique em "Emitir os que faltam".',
        'Revogar um certificado (ex.: nome errado) ou a emissão inteira mantém o registro, mas a validação passa a mostrar "Revogado" com o motivo.',
        'Republicar ou revogar a publicação revoga os certificados da versão anterior. Depois de republicar, emita de novo.',
      ],
    },
    { text: 'O certificado é um reconhecimento da atividade na unidade curricular, emitido pelo AvaliaIF; não substitui certificados do SIGAA nem registros acadêmicos.' },
  ],
  related: () => [assinantesCertificados, certificados, centralPublicacao],
}

const assinantesCertificados: HelpTopic = {
  title: 'Quem assina os certificados',
  summary: `Até ${MAX_CERTIFICATE_SIGNATURES} servidores da turma (o responsável e os co-servidores) assinam os certificados. Só quem foi escolhido pode assinar, e só as assinaturas feitas aparecem no PDF.`,
  blocks: [
    {
      heading: 'Escolha',
      items: [
        'Quem emite sempre assina. Marque os outros servidores que devem assinar; a lista vem do responsável e dos co-servidores cadastrados em Dados da turma.',
        'Cada escolhido assina com a própria conta Google: o nome vem da conta e o cargo é o que ele digitar. Ninguém assina por outra pessoa.',
        'Enquanto alguém não assina, a assinatura dele fica pendente e não aparece no PDF. Ele vê o aviso "Certificados aguardando sua assinatura" em Minhas turmas.',
      ],
    },
    {
      heading: 'Alterar depois',
      items: [
        'O responsável pela turma e quem emitiu podem trocar os assinantes em "Alterar assinantes…", com registro na auditoria.',
        'Retirar alguém que já assinou remove a assinatura dele dos PDFs baixados daí em diante. Os certificados continuam válidos, com o mesmo código.',
      ],
    },
    { text: 'Exemplo: ao emitir, marque você e a coordenadora do curso. Ela vê o aviso, assina, e os PDFs passam a ter as duas assinaturas.' },
  ],
  related: () => [emitirCertificados],
}

const ajudaCiclo = {
  cicloVisaoGeral,
  configurarCiclo,
  modeloCriterios,
  abertura,
  prazo,
  prorrogar,
  descricao,
  criterios,
  criterioDescricao,
  peso,
  notaMaxima,
  rubrica,
  escala,
  minimoDivulgar,
  edicaoEnviadas,
  autoavaliacao,
  exigirTodas,
  liberacao,
  publicoGeral,
  comentarios,
  visibilidade,
  classificacao,
  comentariosOutros,
  notaAcademica,
  divulgarAcademica,
  salvarModelo,
  validarAbrir,
  pausar,
  fase,
  avaliacoesEsperadas,
  recebidas,
  pendentes,
  conclusao,
  categoria,
  ordem,
  integrantes,
  importarProjetos,
  excluirAusentes,
  liberacaoPorProjeto,
  linkPublico,
  qrCode,
  matriz,
  dispensa,
  origem,
  situacaoAvaliacao,
  moderacao,
  publicoConsiderado,
  notaMediaGeral,
  avaliacoesValidas,
  estatisticas,
  notaServidor,
  centralPublicacao,
  encerrarComPendencias,
  versoes,
  relatoriosTurma,
  relatorioProjeto,
  auditoria,
  visaoAluno,
  previaDados,
  testarVisibilidade,
  certificados,
  emitirCertificados,
  assinantesCertificados,
} satisfies Record<string, HelpTopic>

export { ajudaCiclo }
