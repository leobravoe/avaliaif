# Decisões do projeto

| Data | Decisão | Motivo e consequência |
| --- | --- | --- |
| 30/11/2026 | Centralizar front-end e back-end em leobravoe/AvaliaIF. | Contratos, regras de acesso e telas podem evoluir no mesmo commit. |
| 30/11/2026 | Reservar frontend/, functions/ e shared/ conforme a seção 20 da proposta. | O código Firebase terá um destino conhecido desde o primeiro incremento. |
| 30/11/2026 | Reservar coautoria para colaboradores humanos. | Conferir mensagens localmente e validar os commits no GitHub. |

Para uma nova decisão, registre a data, o motivo, as áreas afetadas e a decisão anterior que ela substitui, quando houver.

## 30/11/2026 — Operação no plano Spark

O console confirmou a mudança para Spark em `avaliaif-516321`. Esta decisão substitui o uso de Cloud Functions na proposta. Usar hospedagem estática e uma única base Firestore padrão. A expiração de créditos deixa de ser uma dependência. Tratar operações recusadas por cota sem perder o rascunho nem indicar envio concluído.

O aluno escreve apenas a avaliação autorizada. A apuração e a publicação devem partir de uma sessão de servidor docente autorizado, com regras do Firestore protegendo os dados privados. Validar o controle de pendências, a integridade das notas e a publicação consistente antes de disponibilizar essas funções. A interface isoladamente não garante essas propriedades.

## 30/11/2026 — Front-end no GitHub Pages

Substitui o Firebase Hosting da decisão anterior. O build estático de `frontend/dist` é publicado pelo workflow `pages.yml`, com `base` `/AvaliaIF/` e `HashRouter`, porque o Pages não reescreve rotas. O Firebase fica só com Authentication e Firestore. Consequências: `firebase.json` deixa de declarar hosting; `leobravoe.github.io` precisa estar nos domínios autorizados do Authentication; a configuração Web entra no build pelas variáveis do repositório `VITE_FIREBASE_*`, que são públicas.

## 30/11/2026 — Integridade só com regras do Firestore

Sem Cloud Functions, as garantias ficam em `firestore.rules`, demonstradas em `tests/security`. São elas:

- O aluno não grava atribuições, contadores além do próprio envio, estados do ciclo, apuração nem publicações.
- O contador de envios é cruzado com a avaliação gravada na mesma requisição e usa `increment`.
- Cada transição crítica exige um registro de auditoria novo na mesma requisição.
- O encerramento exige `submitted + waived == expected`.
- A versão visível só muda para uma publicação `complete`, na mesma escrita.

O navegador do servidor calcula e publica. Antes de publicar, recalcula a partir dos dados e recusa inconsistências. Consequência: as regras não impedem um erro do próprio servidor dentro da turma dele, por exemplo um total esperado incorreto. Esse caso é coberto pela conferência de consistência (RN33).

## 30/11/2026 — Critérios embutidos no ciclo

Os critérios ficam no documento do ciclo (no máximo 10), com `criteriaIds` e `criteriaMax`. As regras validam cada nota sem laços e congelam a configuração ao sair do rascunho. Mudanças substanciais exigem duplicar o ciclo.

## 01/12/2026 — Co-servidores por turma

A turma ganha `editorEmails`, com até 10 e-mails `@ifsc.edu.br` cadastrados pelo responsável. Nas regras, `isOwner` passa a aceitar o responsável ou um desses e-mails verificados. Os co-servidores gerenciam alunos, ciclos, projetos, apuração e publicação. Somente o responsável altera a lista e arquiva ou reativa a turma, e `ownerUid` não muda. O cadastro por e-mail permite incluir quem ainda não entrou no sistema. Consequências: a lista "Minhas turmas" faz duas consultas (próprias e `editorEmails array-contains`); remover um co-servidor retira o acesso imediatamente; a auditoria registra o e-mail de quem executou cada ação crítica.

## 01/12/2026 — Pendências por ausência ou desistência

Exigir 100% das avaliações bloqueava o encerramento quando um aluno faltava ou abandonava o curso. Esta decisão flexibiliza a anterior "não há botão para ignorar pendências" (seção 10.2 da proposta) e cria dois caminhos auditados:

1. **Dispensa em lote:** na aba Participação, marcar os alunos (há um atalho para quem não enviou nenhuma avaliação) e registrar o motivo uma vez. Cada avaliação dispensada continua tendo a própria auditoria.
2. **Flexibilização justificada:** na Central de publicação, "Permitir encerrar com pendências" muda `requireAllEvaluations` para falso com auditoria `cycle.relax` e justificativa obrigatória.

As avaliações não realizadas não entram nas médias e continuam nos relatórios de participação e pendências. A mudança é de mão única durante o ciclo.

## 01/12/2026 — Edição de ciclo aberto

Um ciclo em avaliação pode ser pausado para edição (estado `editing`, auditoria `cycle.edit`). Isso flexibiliza a regra da proposta de bloquear critérios e projetos após a abertura (RN08), para corrigir erros sem perder o que os alunos já salvaram. As garantias são:

- as regras recusam avaliações fora de `open`, então nada é enviado durante a edição;
- havendo avaliações enviadas, critérios e notas máximas não mudam, para que todas as notas continuem comparáveis; nomes, pesos, rubrica, prazos, regras e projetos podem mudar;
- a reabertura mantém intactas as atribuições que continuam valendo, com avaliações, rascunhos e dispensas, cria as novas e remove as que deixaram de existir.

Consequência: avaliações de atribuições removidas (projeto excluído, aluno fora da turma) ficam guardadas, mas a apuração as ignora e informa a quantidade, em vez de apontar inconsistência. Mudanças de peso valem para todas as avaliações, porque a nota ponderada é calculada na apuração.

## 02/12/2026 — Integrantes na tela de avaliação, inclusive para o público geral

Pedido do responsável: a tela de avaliação mostra, abaixo da equipe e da categoria, os nomes dos integrantes do projeto. Vale para o aluno da turma, para a visão do aluno do servidor e para o público geral. Isso muda a privacidade definida em "Votação do público geral" (01/12/2026): `publicProjects` passa a levar `memberNames`, e qualquer aluno `@aluno.ifsc.edu.br` que vote como público geral vê o nome completo dos integrantes. Os e-mails continuam fora. As consequências:

- **E-mail no lugar do nome:** quando falta o nome cadastrado, o projeto guarda o e-mail em `memberNames`; a cópia pública descarta essas entradas, e um teste confere que nenhum `@` chega ao público.
- **Regras:** `publicProjects` aceita `memberNames`, uma lista de até 20 itens, como nos projetos.
- **Ciclos já abertos:** a cópia pública é gravada na abertura e na reabertura. Até lá, a tela do público geral segue sem os nomes, sem erro.

## 01/12/2026 — Repositório em minúsculas

O repositório passou a se chamar `leobravoe/avaliaif`, para o site ficar em https://leobravoe.github.io/avaliaif/ (o GitHub Pages usa o nome exato do repositório no caminho). O GitHub redireciona os endereços antigos do repositório, mas não o do site: `/AvaliaIF/` deixou de funcionar. O build usa `base` `/avaliaif/`, e o workflow do Pages segue o nome do repositório. As referências ao repositório em AGENTS.md e no README foram atualizadas.

## 01/12/2026 — Votação do público geral

O ciclo pode aceitar votos de qualquer aluno `@aluno.ifsc.edu.br` (`settings.publicVoting`, desligado por padrão). A participação externa vem por link ou QR Code e é registrada em `publicEvaluations`, separada das avaliações obrigatórias da turma. As consequências:

- **Pendências:** o voto é opcional e não entra nos contadores, então não muda pendências nem o encerramento.
- **Canal da turma:** alunos ativos da turma são recusados no canal público e levados às próprias atribuições.
- **Privacidade:** o público geral vê só `publicProjects`, uma cópia dos projetos sem e-mails (com os nomes dos integrantes desde 02/12/2026), gravada na abertura ou reabertura. Os projetos completos e a turma continuam restritos.
- **Resultados:** a apuração soma os dois públicos, e a publicação guarda os recortes `byAudience` (turma e público geral), com anonimato, moderação e mínimo de divulgação em cada um. O filtro "Todos / Turma / Público geral" aparece no painel do servidor, na prévia, nos relatórios e nos resultados do aluno.

Ligar ou desligar a opção num ciclo aberto exige pausá-lo para edição.

## 01/12/2026 — Visão do aluno com as mesmas telas do aluno

A antiga "Prévia ilustrativa" e a "Visão do aluno" viraram uma só aba, com três etapas: Avaliação, Resultados publicados e Prévia dos resultados. As telas do aluno (início, ciclo, avaliação e resultados) passaram a ser componentes compartilhados entre o site do aluno e a visão do servidor, que muda apenas a navegação. Assim o servidor vê exatamente o que cada aluno vê, e uma mudança na tela do aluno vale nos dois lugares. As consequências:

- **Recorte por aluno:** os resultados exibidos são os da publicação ativa (ou da prévia) filtrados por `audienceEmails`, o mesmo critério das regras.
- **Celular:** o modo celular abre a rota `tela-do-aluno` num iframe de 390 px. Como é a mesma origem, o iframe usa a sessão do servidor e lê o aluno escolhido do armazenamento da sessão, sem e-mail na URL.
- **Somente leitura:** a tela de avaliação ganhou o modo `readOnly`, que não grava nada nem usa a cópia local do navegador.
- **Endereço antigo:** `/previa` continua funcionando e abre a etapa de prévia.

## 01/12/2026 — Lista do SIGAA colada em vez de PDF

A importação de alunos deixou de usar o PDF impresso da página Participantes: o servidor seleciona a lista do meio (de "Professores" ao último aluno), copia e cola no campo "Cole aqui a lista do SIGAA". O texto copiado traz cada cartão com rótulos (Curso, Matrícula, Usuário) e dois cartões por linha separados por tabulação, além do texto da foto ("Usuário Off-Line no SIGAA") antes do nome e da situação entre parênteses depois dele; a leitura descarta esses acréscimos. O e-mail continua sendo o Usuário com `@aluno.ifsc.edu.br`, e o total "Alunos (N)" é conferido. A dependência `pdfjs-dist` saiu do projeto. Colar a lista do SIGAA no campo de lista comum também funciona.

## 01/12/2026 — Endereços limpos e abas na URL

O site passou de `HashRouter` (`/avaliaif/#/servidor/...`) para `BrowserRouter` (`/avaliaif/servidor/...`), e cada aba e filtro passou a ter endereço, para que o F5 e um link copiado abram exatamente a mesma tela. As consequências:

- **GitHub Pages:** o build copia o `index.html` para `404.html`. Um link direto responde com status 404, mas o navegador mostra o app normalmente; não há servidor nem serviço novo, e o plano Spark não muda. Revisto em 04/12/2026 ("Console sem erros").
- **Links antigos:** endereços e QR Codes com `#/` continuam válidos, porque são convertidos ao carregar.
- **Privacidade:** o aluno escolhido na Visão do aluno não vai para a URL; fica só no navegador.

## 01/12/2026 — Categorias de projetos

Cada projeto tem uma categoria (`category`), como "Jogos" ou "Sistemas", informada no cadastro ou na coluna "Categoria" da planilha colada. Projetos sem categoria, inclusive os cadastrados antes do campo existir, valem "Projetos", sem migração no banco: a leitura usa `projectCategory`. As consequências:

- **Importação:** o cabeçalho "Grupo | Nome | Categoria" é reconhecido. Categoria vazia na reimportação mantém a atual do projeto.
- **Resultados:** a posição geral continua; a publicação acrescenta `categoryRank`, a posição dentro da categoria, também por público. Servidor, prévia e alunos têm o filtro "Todas / categoria", com médias e comparações da categoria escolhida.
- **Regras:** `category` é aceita em projetos, cópias públicas, resultados e painel; `categoryRank` só no painel. Nada muda na nota de cada projeto.

## 01/12/2026 — Nomes dos integrantes iguais ao cadastro

Na importação de projetos, um integrante informado pelo nome só é aceito se o nome for igual ao de um aluno ativo da turma, desconsiderando acentos, maiúsculas, pontuação e espaços extras. Antes, nomes parecidos eram associados por semelhança, o que poderia ligar a pessoa errada sem que ninguém percebesse. Agora um nome diferente bloqueia a importação, e a mensagem mostra o nome cadastrado para corrigir na planilha. Nomes repetidos na turma exigem o e-mail institucional.

## 01/12/2026 — Importação da lista de participantes do SIGAA

O servidor importa os alunos a partir do PDF da página Participantes do SIGAA (impressão do conteúdo selecionado). O e-mail institucional é montado com o Usuário do SIGAA e o domínio de alunos, `@aluno.ifsc.edu.br`, porque é com ele que os alunos entram com Google e que as regras reconhecem o perfil de aluno; `@ifsc.edu.br` identifica servidores. O e-mail pessoal do cartão é descartado. O PDF é lido no navegador com `pdfjs-dist`, carregado só quando usado, sem enviar o arquivo a servidores nem adicionar serviços ao Firebase. A leitura confere o total "Alunos (N)" informado pelo SIGAA e avisa quando ele diverge.

## 01/12/2026 — "Aberto à turma" como visibilidade padrão

Pedido do responsável: ciclos novos começam com `resultsVisibility: 'open'` em `DEFAULT_SETTINGS`. Motivo: a comparação entre todos os projetos é o uso esperado nas turmas. Consequência: ciclos criados a partir de um modelo mantêm a visibilidade do modelo; ciclos existentes não mudam; o servidor ainda pode escolher outro modo antes ou depois de publicar.

## 01/12/2026 — Resultados abertos à turma

A seção 12.3 da proposta prevê os modos privado, comparativo e compartilhado. Foi acrescentado o modo "Aberto à turma" (`resultsVisibility: 'open'`) para que cada aluno veja e compare os resultados de todos os projetos. A publicação passa a gravar `board/{projectId}`, uma entrada por projeto legível por qualquer aluno ativo da turma. As consequências:

- **O que a turma vê:** médias, critérios, distribuição, posição (se `showRanking`) e, se `showOtherComments` (padrão ligado), os comentários já moderados, com o mínimo de divulgação aplicado.
- **O que fica restrito:** quem avaliou, e-mails dos autores e a nota acadêmica. Esses dados continuam só em `results/{projectId}`, lido pela própria equipe.
- **Público geral:** não lê o painel.
- **Mudança de visibilidade:** pode ser feita com o ciclo aberto, encerrado ou publicado, sem pausar nem reabrir, com auditoria `cycle.visibility`. Só `resultsVisibility`, `showRanking` e `showOtherComments` mudam. Publicações já feitas são imutáveis. Por isso, com o ciclo publicado, salvar a nova visibilidade abre uma confirmação e gera em seguida uma nova versão: os alunos veem a mudança na hora, e a versão anterior fica no histórico. Se a visibilidade do ciclo divergir da versão visível, a tela avisa e oferece aplicá-la.

## 01/12/2026 — Nenhum e-mail de aluno em documentos lidos pela turma ou pelo público

As regras do Firestore liberam documentos inteiros, não campos. Todo documento lido por mais de uma pessoa (ciclo, `publicProjects`, `board`, `overview`) não pode conter e-mail de aluno nem id que o embuta, como `projeto__e-mail`. No ciclo, `lastSubmission` guarda o projeto e `lastWaiver` guarda o id da auditoria da dispensa; as regras reconstroem o id da avaliação com o e-mail do token. Consequência: novos campos de controle em documentos compartilhados precisam de ids opacos, e um teste deve afirmar a ausência de `@` no documento lido pelo papel com menos acesso. Ver [SEG-01](SEGURANCA.md#seg-01).

## 01/12/2026 — Auditoria só junto da operação registrada

Complementa a decisão "Integridade só com regras do Firestore". Além de cada transição exigir um registro novo, cada registro de `auditLogs` exige que o ciclo aponte para ele na mesma escrita: `lastAuditId` nas transições e `lastWaiver` nas dispensas. Motivo: o histórico deve refletir operações reais (RN31), e não aceitar registros avulsos ([SEG-02](SEGURANCA.md#seg-02)). Consequência: uma nova ação auditada precisa de um campo no ciclo (ou em outro documento verificado pela regra) que aponte para o registro. A ação `evaluation.moderate` foi retirada até a moderação ganhar uma transição própria.

## 01/12/2026 — Dependências transitivas corrigidas por override e actions por SHA

Quando uma dependência transitiva vulnerável estiver presa por um pacote direto e a correção sugerida rebaixar esse pacote, usar `overrides` no `package.json` da raiz com a versão corrigida, desde que a bateria completa passe. O primeiro caso é `@grpc/grpc-js` 1.14.7 sob `@firebase/firestore`. Consequência: revisar e retirar o override a cada atualização do `firebase`. As actions dos workflows ficam fixadas por SHA, com a tag em comentário; para atualizar, troque o SHA pelo da nova tag e confira o CI.

## 01/12/2026 — Moderação auditada

Substitui a retirada de `evaluation.moderate` da decisão "Auditoria só junto da operação registrada". A moderação de comentários decide o que os alunos leem nas publicações, por isso entra no histórico (RN31). Cada moderação grava um registro `evaluation.moderate`, com a avaliação em `target` e o novo estado e o motivo em `reason`. O documento `moderation/{evalId}` guarda o estado atual e o `auditId` do registro. Consequência: moderações antigas, sem `auditId`, continuam válidas para leitura, mas qualquer mudança nelas passa a gerar registro.

## 02/12/2026 — Cor da turma, com Branco como padrão

Cada turma pode ter uma cor, escolhida entre 12 opções no estilo das cores de evento do Google Agenda (`CLASS_COLORS` em `shared/src/constants.ts`), em "Nova turma" e em "Dados da turma". A primeira, Branco, é o padrão. Uma turma branca aparece como antes de as cores existirem. As outras cores são adicionais e marcam o cartão com uma faixa e um ponto, e o cabeçalho da turma com um ponto. Consequências:

- **Sem migração:** o banco guarda só o id (`color`). Turmas sem o campo, inclusive as cadastradas antes dele, valem Branco na leitura (`classColor`). Turmas novas gravam `branco` quando nenhuma cor é escolhida, e a duplicação copia a cor.
- **Regras:** `validClass` aceita `color` ausente ou um id da lista fechada. Responsável e co-servidores mudam a cor; o aluno não. Um teste unitário compara a lista das regras com a paleta, para as duas não divergirem.
- **Implantação:** as regras precisam ser publicadas antes do front-end. Sem isso, criar ou editar turma é recusado em produção, porque o novo campo é enviado.

## 02/12/2026 — Modal fecha ao clicar fora, com proteção do conteúdo

Todo `Modal` fecha com um clique no fundo escurecido, além do Esc e do X. O clique precisa começar e terminar no fundo, então arrastar uma seleção de texto para fora não fecha. Para não perder o que foi digitado, o modal recebe duas propriedades:

- `busy`: com uma gravação em andamento, o fundo e o Esc não fecham.
- `dirty`: com conteúdo digitado, o fundo e o Esc pedem "Descartar o que foi preenchido?". Está nos modais de formulário: nova turma, novo ciclo, importar projetos, editar projeto, dispensa, pausa, prorrogação e as justificativas da publicação.

O X e os botões Cancelar continuam fechando direto, porque são escolhas explícitas.

## 02/12/2026 — Vídeos de ajuda gerados por scripts, com versão de celular

Os vídeos de passo a passo deixam de ser gravações manuais. Roteiros e configuração ficam no repositório (`scripts/videos/`) e o protocolo em [VIDEOS](VIDEOS.md). Motivo: a interface muda com frequência, e um vídeo desatualizado ensina o caminho errado. Consequências:

- **Regravar é rodar dois comandos:** a parte do AvaliaIF é capturada nos emuladores, com dados fictícios; só as telas de sites externos (SIGAA, planilha) precisam de captura manual.
- **Duas versões por vídeo:** computador e celular. O `HelpVideo` escolhe pela largura da tela, então quem usa o celular vê os botões onde eles estão no layout de celular.
- **Dados reais só borrados:** nas telas externas, nomes, fotos, matrículas, usuários e e-mails são borrados na própria página antes da captura. As capturas ficam fora do Git (`dados-locais/`); só o MP4 final entra no repositório.
- **Ferramentas de desenvolvimento:** `playwright-core` (com o Chrome instalado) para a captura; Python com Pillow e ffmpeg para a montagem. Nada disso vai para o front-end publicado.

## 03/12/2026 — Criptografia pós-quântica fica com os provedores; o pentest mede

O AvaliaIF não implementa criptografia: TLS, certificados e assinatura dos tokens são do GitHub (Fastly) e do Google. Depois do alerta da NSA de 02/12/2026, a decisão é não acrescentar criptografia própria (por exemplo, cifrar campos no cliente) e acompanhar o estado dos provedores a cada rodada de pentest. Motivo: em 03/12/2026 todos os hosts do app já negociam troca de chaves híbrida `X25519MLKEM768`, o resultado que motivou o alerta é teórico, e cifrar no cliente sem servidor exigiria gerir chaves no navegador, com perda de usabilidade e risco maior que o ganho. Consequências:

- **Medição a cada rodada:** `scripts/seguranca/tls-pq.mjs` e os cabeçalhos do site entram no prompt de pentest. Essas verificações passivas de transporte são a única exceção à regra de sondar só os emuladores; nenhuma lê ou grava dados do projeto.
- **O que cabe ao dono:** guardar menos dados e por menos tempo (e-mails só onde necessários, ciclos antigos apagados no prazo), que reduz o efeito de "colher agora, decifrar depois" e de qualquer vazamento futuro.
- **Riscos aceitos do provedor:** certificados e tokens clássicos (RSA e ECDSA), falta de HSTS no `github.io` e TLS 1.0 e 1.1 aceitos pelo Google para clientes antigos ficam no quadro de lacunas de SEGURANCA.

## 03/12/2026 — A turma lê a cópia dos projetos, não o projeto

Complementa "Nenhum e-mail de aluno em documentos lidos pela turma ou pelo público" (01/12/2026), que não listava `projects`. Os documentos de `projects` guardam os e-mails dos integrantes e passam a ser lidos só pelo servidor. A turma e o público geral leem `publicProjects`, a cópia com os nomes e sem os e-mails, agora gravada em toda abertura e reabertura. O aluno descobre o próprio projeto pelo próprio documento em `participants` (`projectIds`). Motivo: [SEG-03](SEGURANCA.md#seg-03). Consequências:

- **Lista de conferência:** a ausência de `@` vale também para `projects` do ponto de vista do aluno, e a lista de documentos compartilhados passa a ser: ciclo, `publicProjects`, `board`, `overview` e o próprio `participants`.
- **Projeto alterado depois da abertura:** a cópia acompanha o projeto só na abertura e na reabertura, como as atribuições. Depois disso, as regras só deixam criar a cópia que faltar.
- **Lotes que leem projetos nas regras:** limitados a 4 projetos distintos (`PROJECTS_PER_RULES_BATCH`, [SEG-04](SEGURANCA.md#seg-04)). Uma nova escrita em lote cuja regra leia outro documento por item deve usar `chunkByKey`.

## 03/12/2026 — A `main` só muda por PR com CI verde

O ruleset "Proteção da main" proíbe push direto, force push e exclusão da `main` e exige os checks `testes` e `validar` antes do merge. Não exige aprovação, porque o projeto tem um só mantenedor, e não tem lista de exceção. O repositório só aceita actions do próprio GitHub (`actions/*`) fixadas por SHA completo. Motivo: até aqui, só o hábito impedia publicar no Pages um commit sem testes ou com autoria indevida. Consequências:

- **Correção urgente:** também passa por branch e PR. Desligar o ruleset é a saída de emergência e deve ser registrado.
- **Check novo ou renomeado:** atualize a lista do ruleset na mesma alteração, senão os PRs ficam esperando um check que não existe.
- **Action de terceiro:** só entra depois de liberada em Settings → Actions, com SHA completo.

## 03/12/2026 — A nota do servidor fica fixa a partir da publicação

A nota do servidor (`staffGrades`) só é gravada com o ciclo aberto, em edição ou encerrado. Para corrigi-la depois da publicação, o servidor revoga a publicação com justificativa, corrige e publica de novo; as duas transições ficam na auditoria. Motivo: [SEG-06](SEGURANCA.md#seg-06). A aba Resultados e o relatório leem a nota ao vivo, e a troca silenciosa fazia o relatório divergir da versão publicada, contra o que a proposta pede para notas publicadas. Consequências:

- **Correção depois da publicação:** os alunos deixam de ver os resultados entre a revogação e a nova publicação.
- **Ciclo arquivado:** a nota não muda mais.
- **Nova informação que componha a nota:** deve seguir a mesma regra, fixa a partir da publicação.

## 03/12/2026 — CSP por meta no build

O build grava uma `<meta http-equiv="Content-Security-Policy">` no `index.html` e no `404.html` (`frontend/vite.config.ts`). Ela libera só o próprio site, `apis.google.com` (script do login), o `authDomain` e `accounts.google.com` (iframes do login), os serviços do Firestore e do Authentication, imagens `https:` (imagem do projeto) e estilos inline (gráficos). Motivo: o GitHub Pages não envia cabeçalhos, e a homologação com contas reais foi concluída. Consequências:

- **Sem `frame-ancestors` nem relatórios:** a meta não os aceita.
- **Servidor de desenvolvimento:** fica sem a política, porque o Vite injeta scripts inline.
- **Nova origem externa:** precisa entrar na lista do `vite.config.ts`, ou o navegador a bloqueia.

## 03/12/2026 — App Check fora do projeto

(Revista em 06/12/2026: o App Check foi adotado; ver a decisão daquele dia.)

O App Check não será adotado agora. Motivo: [AGENTS](../AGENTS.md) limita o Firebase a Authentication com Google e Firestore, e o App Check exige outro produto (reCAPTCHA) e mais uma origem liberada na CSP. A proteção dos dados continua nas regras. Consequência: a lacuna "Limite de requisições" segue aceita; rever se houver abuso de cota.

## 03/12/2026 — Co-servidor pode deixar a turma

Complementa "Co-servidores por turma" (01/12/2026). Um co-servidor retira o próprio e-mail de `editorEmails` pelo botão "Deixar a turma", na aba Dados da turma. As regras aceitam só essa mudança: nenhum outro e-mail sai ou entra, e nenhum outro campo muda junto. Motivo: lacuna "Co-servidor sem aceite e sem saída própria" da rodada de 03/12/2026. Consequências:

- **Sem aceite prévio:** a inclusão continua imediata; quem não deveria ter acesso sai sozinho.
- **Volta:** só o responsável inclui de novo.

## 03/12/2026 — Autor da nota do servidor

A nota do servidor guarda quem gravou por último (`updatedBy` e `updatedByEmail`), conferido pelas regras com o token, e a aba Resultados mostra o e-mail e a data. Motivo: resíduo do SEG-06, a nota antes da publicação não tinha registro de autor. Consequências:

- **Notas antigas:** ficam sem autor até a próxima gravação.
- **Histórico:** só a última gravação fica registrada; a auditoria continua cobrindo a publicação e a revogação.

## 03/12/2026 — Médias por público continuam publicadas

Decisão do responsável: as médias e as médias por critério de um recorte por público continuam visíveis mesmo abaixo do mínimo de divulgação, como no resultado principal. Com um único voto de fora, a média do recorte é a nota dessa pessoa. Distribuição e comentários seguem retidos ([SEG-07](SEGURANCA.md#seg-07)).

## 03/12/2026 — Política de guarda dos dados

Proposta inicial; ajuste às normas do IFSC quando houver. Motivo: guardar menos e por menos tempo é o que cabe ao responsável contra vazamentos futuros, inclusive o risco de "colher agora, decifrar depois" (Panorama de ameaças em SEGURANCA).

- **Exportações (CSV, Excel, PDF):** geradas no navegador; o sistema não guarda cópia. Quem baixa apaga o arquivo depois de lançar as notas no SIGAA.
- **Ciclos publicados:** os identificadores de envio e dispensa do ciclo são limpos pelo próprio app (SEG-01).
- **Turmas arquivadas:** revisadas a cada semestre. Dois anos depois do arquivamento, o responsável exporta o que precisar guardar e exclui a turma pelo console do Firebase, porque as regras não permitem exclusão pelo app.
- **Contas do Authentication:** contas sem acesso há dois anos são excluídas pelo console.
- **Dados de ensaio:** `dados-locais/` continua fora do Git e é apagado ao fim de cada ensaio.

## 03/12/2026 — Dependabot com espera mínima

`.github/dependabot.yml` propõe, toda segunda-feira, as atualizações das actions e das dependências npm, agrupadas, com espera de 7 dias para versões novas (30 para versões maiores, que ficam de fora das propostas automáticas). Os PRs passam pelo ruleset da `main`. Motivo: atualizar os SHAs das actions sem depender de memória e evitar versões recém-publicadas, a janela em que pacotes comprometidos costumam ser retirados.

## 03/12/2026 — Recortes por público retidos juntos

Complementa "Votação do público geral" (01/12/2026), que aplicava o mínimo de divulgação a cada recorte separadamente. Quando um recorte de um projeto (turma ou público geral) tem avaliações abaixo do mínimo, todos os recortes desse projeto retêm a distribuição e os comentários. O resultado principal mantém o próprio mínimo. Motivo: [SEG-07](SEGURANCA.md#seg-07), a subtração do recorte maior do resultado principal revelava o retido. Consequências:

- **Equipe com poucos votos de fora:** vê os comentários no filtro "Todos", mas não no filtro "Turma" nem no "Público geral".
- **Médias:** continuam publicadas em todos os recortes, como no resultado principal.
- **Publicações antigas:** só mudam ao republicar.

## 03/12/2026 — O pentest confere os consoles pelo Chrome

A cada rodada, o agente confere as configurações do Firebase, do Google Cloud e do GitHub no Chrome do responsável (Claude in Chrome), onde ele já está conectado. Ler é livre. Ajustes que endurecem e podem ser desfeitos vão numa lista única, aprovada pelo responsável no chat antes de aplicar. Faturamento, credenciais novas, exclusões, mudança de dono ou de papéis, desligar proteções e dados de produção ficam de fora. Motivo: a auditoria de 03/12/2026 mostrou que parte da segurança (domínios do login, chave de API, ruleset, actions permitidas, alertas) só existe nos consoles. Consequências:

- **Extensão desconectada:** os itens ficam como não conferidos no relatório, sem trocar de navegador.
- **Confirmação de identidade:** passkey, códigos e "sudo mode" ficam com o responsável.
- **Configuração esperada:** um item fora dela é achado, com `SEG-NN`.

## 04/12/2026 — Console sem erros: rotas fixas, `?rota=` e botão do Google

Decisão do responsável: o site não deve registrar erros no console. Duas causas foram corrigidas:

- **404 do GitHub Pages:** o build passa a copiar o `index.html` também para `entrar.html`, `servidor.html` e `aluno.html`, que o Pages serve com status 200 em `/avaliaif/entrar` etc. QR Codes, links de votação copiados e o iframe do modo celular da Visão do aluno apontam para a raiz com `?rota=/caminho` (`frontend/src/routing.ts`), e o app troca o endereço pelo caminho limpo antes do roteador. Só caminhos internos são aceitos. Continua com 404 o F5 ou um endereço colado de uma página profunda (turma, ciclo) e os QR Codes gerados antes desta mudança; o `404.html` segue abrindo o app nesses casos. Endereços com `#` foram descartados para manter as URLs limpas.
- **Avisos de Cross-Origin-Opener-Policy no login:** vinham do `signInWithPopup`, que consulta `window.closed` da janela do Google. Com `VITE_GOOGLE_CLIENT_ID` (Client ID Web do OAuth, público), o login usa o botão do Google Identity Services, que devolve um ID token trocado por sessão com `signInWithCredential`. Sem a variável e nos emuladores, o popup continua. Consequências: a CSP libera `accounts.google.com/gsi/` (script, estilo e conexão); a origem `https://leobravoe.github.io` precisa estar nas "Origens JavaScript autorizadas" desse Client ID no Google Cloud; nada muda no plano Spark.

## 04/12/2026 — Service worker contra o 404 no F5

Complementa "Console sem erros" (04/12/2026). O build publica `sw.js` (`frontend/public/sw.js`), registrado no escopo `/avaliaif/`. Em navegações dentro do site para caminhos sem extensão, ele busca a raiz `/avaliaif/` (status 200), e o roteador mostra a página do endereço. Motivo: pela pesquisa, o GitHub Pages não tem reescrita de rotas, e o `404.html`, inclusive com o redirecionamento do spa-github-pages, sempre responde 404. Consequências:

- **F5 e endereços colados:** sem 404 depois da primeira visita ao site naquele navegador. A primeira abertura de um endereço profundo ainda recebe 404 (o worker não existe ainda); os links gerados pelo app usam `?rota=`.
- **Sem cache:** a raiz vem sempre da rede; uma publicação nova vale no próximo carregamento. Arquivos com extensão e a raiz seguem direto para a rede.
- **Recarregamento forçado (Ctrl+Shift+R):** ignora o worker e mostra o 404, como em qualquer site.
- **Plano Spark:** nada muda; é um arquivo estático no Pages, permitido pela CSP (`worker-src 'self'`).

## 04/12/2026 — Regra: console e Issues do navegador sem mensagens

Decisão do responsável: nenhuma página ou ação do site deve gerar erro, aviso ou issue no console do navegador (item 7 do [AGENTS](../AGENTS.md)). Duas verificações sustentam a regra:

- **`tests/unit/form-fields.test.ts`** (roda no CI com `test:unit`): todo `<input>`, `<select>` e `<textarea>` escrito no JSX precisa de `id` ou `name`. Os componentes `Input`, `Select`, `Textarea` e `Checkbox` geram um id com `useId` quando a página não passa um.
- **`npm run auditar:console`** (`scripts/console/auditar.mjs`, manual, com emuladores, seed e `dev:emulators`): entra como servidor, aluno da turma e aluno de fora, percorre links, abas e botões que só abrem telas, e falha com issues do Chrome (protocolo DevTools, domínio Audits), mensagens de erro ou aviso, respostas 4xx/5xx e campos sem `id`/`name`.

Para auditar o build de produção, gere-o com `vite build --mode emulators`, sirva `frontend/dist` em `/avaliaif/` e use `AUDIT_BASE_URL=http://localhost:5000/avaliaif`.

Motivo: o Chrome apontou 16 campos sem `id` nem `name` no painel Issues. A primeira auditoria achou ainda a issue de desempenho `DocumentCookie`, do Firebase lendo `document.cookie` em busca de `__FIREBASE_DEFAULTS__`; `config/firebaseDefaults.ts` define o objeto vazio antes do Firebase e encerra a busca. Consequências: a auditoria não roda no CI, porque precisa do Chrome e de minutos de navegação; quem muda o front-end a roda antes de entregar. Botões que gravam, publicam ou excluem ficam fora da varredura automática e são conferidos à mão quando mudam.

## 04/12/2026 — Exceção: `DocumentCookie` do botão do Google

Decisão do responsável: a issue de desempenho `DocumentCookie` que o script do Google Identity Services (`accounts.google.com/gsi/client`) gera ao ler `document.cookie` fica aceita como exceção à regra 7 do [AGENTS](../AGENTS.md). Motivo: é código do Google, carregado enquanto o botão de login está na página, e a alternativa (voltar ao `signInWithPopup`) traria de volta os avisos de Cross-Origin-Opener-Policy no console. Consequências: a exceção vale só para essa issue e essa origem; qualquer outra issue, inclusive `DocumentCookie` do nosso código ou do Firebase, continua proibida. A auditoria nos emuladores não a mostra, porque lá o login não usa o botão do Google; em produção ela aparece só pelo protocolo DevTools, sem erro no console.

## 04/12/2026 — Rodapé discreto nas páginas com login

O rodapé fica no `Shell`, com fundo branco, linha fina e texto pequeno em `slate-600`, alinhado à coluna do conteúdo. Motivo: o cabeçalho já carrega o verde da marca, e uma segunda faixa colorida competiria com páginas densas e com a barra fixa de envio da avaliação; `slate-500` ficaria abaixo do contraste AA no fundo cinza. Conteúdo só do que serve a quem usa: marca e IFSC, o resumo da política de guarda em modal (sem nova rota no Pages) e a versão com o commit, que ajuda no suporte porque o site atualiza sem aviso. Frases por perfil (anonimato para o aluno, exportações para o servidor) foram retiradas por decisão do responsável. Consequências: sem contato de suporte até haver um endereço oficial; o rodapé some na impressão (`no-print`), como o cabeçalho; mudanças na política de guarda precisam atualizar o modal em `Shell.tsx`.

## 04/12/2026 — Node e Java em versões LTS ativas, versões novas só depois da espera

Decisão do responsável: manter o sistema o mais atual possível, sem adotar o que não tem segurança comprovada. O CI e o Pages usam a linha LTS ativa do Node (26) e os emuladores a LTS mais recente do Java (25). Pacotes seguem a espera do Dependabot: 7 dias para versões novas e 30 para versões maiores; uma falha que só se corrige com versão maior de uma dependência transitiva entra por `overrides` (decisão de 01/12/2026) apenas quando essa versão já cumpriu a espera e a bateria completa passa. Motivo: versões recém-publicadas são a janela em que pacotes comprometidos ou com regressões costumam ser retirados, como mostram as dez versões do `tar` 8 em seis dias. Consequências:

- **Troca de LTS:** quando uma nova linha do Node virar LTS ativa (em outubro), atualizar `node-version` nos dois workflows e `@types/node` juntos.
- **`engines`:** continua `>=22.12.0`, o mínimo para rodar localmente; o README segue pedindo Java 21 ou superior.
- **Máquina de quem desenvolve:** deve acompanhar as versões do CI; diferenças só aparecem no CI.

## 04/12/2026 — Scripts de instalação de dependências negados por padrão

O `package.json` da raiz lista em `allowScripts` os pacotes com scripts de instalação, e o `.npmrc` liga `strict-allow-scripts`. Os quatro atuais ficam negados: `core-js` (só propaganda), `protobufjs` (só aviso de versão), `@firebase/util` (configuração automática do App Hosting, que o projeto não usa) e `re2` (baixa ou compila um binário nativo para o emulador do Hosting, que cai na expressão regular comum sem ele). Motivo: no npm 11.20, scripts não revisados ainda rodam, só com aviso, e são o caminho usual de pacotes comprometidos para executar código na máquina e no CI. Consequências:

- **Dependência nova com script:** o `npm ci` falha, local e no CI (inclusive nos PRs do Dependabot), até alguém ler o script e rodar `npm install-scripts deny <pacote>` ou, se ele for necessário, `npm install-scripts approve <pacote>` (entrada fixada na versão).
- **npm 11.20 ou superior:** exigido em `engines`; versões anteriores ignoram a lista e rodam todos os scripts.
- **Limpeza:** `npm install-scripts prune` retira entradas de pacotes que saíram da árvore.

## 04/12/2026 — Liberação das avaliações por projeto

Alunos avaliaram projetos que ainda não tinham sido apresentados. O ciclo ganhou `settings.projectRelease`: `all` (padrão; ausente também vale `all`, sem migração) ou `manual`. No modo `manual`, o documento do ciclo guarda `releasedProjects` (projeto → horário da liberação) e `lastRelease`. As regras exigem o projeto liberado para gravar avaliação, rascunho ou voto do público geral, sem leituras extras, porque o ciclo já é lido. As consequências:

- **Uma liberação por escrita:** o mapa muda exatamente na entrada `lastRelease`, com `request.time` ao liberar, e a auditoria `project.release` ou `project.unrelease` aponta para o projeto. Os ids de projeto não têm `@`, então o ciclo continua sem e-mails (SEG-01).
- **Liberar todos:** passa o modo para `all`, com auditoria `cycle.releaseAll`, e não volta a `manual` com o ciclo aberto. Para voltar, pausar para edição.
- **Bloquear de novo:** impede novos envios e rascunhos; o que já foi enviado continua valendo e entra na apuração.
- **Atualização na tela:** só no modo `manual` e com o ciclo aberto, a tela do aluno ouve o documento do ciclo (`onSnapshot`), para o botão Avaliar aparecer sem recarregar. Custa uma leitura por liberação para cada aluno com a tela aberta. Isso é uma exceção à regra de não usar ouvintes. (Em 06/12/2026, o ouvinte passou para o espelho `release/state`; ver a decisão daquele dia.)
- **Avaliações antecipadas já enviadas:** continuam valendo. O servidor não grava avaliações (RN19); anulá-las exigiria uma transição própria, que fica fora desta decisão.

## 04/12/2026 — Diretório de turmas e pedidos de inclusão

O aluno pode encontrar uma turma e pedir para entrar, em vez de esperar a importação. A turma só aparece quando o servidor a marca como visível. Nesse caso, `classDirectory/{classId}` recebe uma cópia mínima: nome, disciplina, curso, câmpus, período, cor e e-mail do responsável. As regras conferem cada campo com a turma na mesma escrita e só aceitam a cópia com a turma ativa. Arquivar ou esconder a turma apaga a cópia. A turma em si continua legível só por quem a gerencia e pelos membros ativos. As consequências:

- **Pedido:** `classes/{c}/joinRequests/{email}` tem o e-mail do token como id, então há um pedido por aluno e turma. O nome é o do token Google (`request.auth.token.name`), não um texto livre, e a mensagem tem no máximo 300 caracteres. Só um aluno `@aluno.ifsc.edu.br` que não seja membro ativo pede, e só com a turma no diretório.
- **Decisão:** o responsável ou um co-servidor aceita ou recusa, com `decidedBy` e `decidedByEmail` conferidos com o token. Aceitar exige a matrícula ativa na mesma escrita, criada ou reativada com a data de inclusão preservada. Recusado, só o servidor reconsidera; cancelado, ou aceito e depois removido, o aluno pode pedir de novo.
- **Leitura:** o aluno lê só os próprios pedidos (consulta de grupo por `email`, com o índice declarado em `firestore.indexes.json`); a turma lê os dela. O diretório não tem e-mail de aluno.
- **Ciclos abertos:** continuam com o retrato da abertura (RN34). Ao aceitar com ciclo aberto, a tela indica pausar e reabrir o ciclo para incluir o aluno.
- **Implantação:** as regras e o índice precisam ser publicados antes do front-end, porque o ciclo novo grava `releasedProjects` e a edição da turma lê o diretório.

## 06/12/2026 — Limites de gravação, aviso de cota e cache de leituras

Sem servidor próprio, a única barreira contra um usuário logado que grave em laço era a cota diária do Spark (20 mil escritas): um script esgotaria a cota e deixaria o sistema fora do ar para todos até a renovação, sem custo e sem perda de dados. A decisão mantém o Spark e o Firebase e põe o limite nas regras, onde o navegador não o contorna.

- **Teto por documento, não intervalo de tempo:** um intervalo mínimo entre gravações bloquearia "Rascunho" seguido de "Enviar" e ainda deixaria um script gravar dezenas de milhares de vezes por dia em vários documentos. Um contador com teto limita o total. A avaliação ganhou `writes` (sobe 1 a cada gravação; rascunhos até 40, envios até 50, então sempre sobra espaço para enviar). O voto do público geral já sobe `revision` a cada gravação e para em 20. O pedido de inclusão ganhou `asks` (até 10 pedidos do mesmo aluno na mesma turma). Documentos antigos, sem o campo, contam do zero (ou de 1, nos pedidos).
- **Perfil:** o último acesso é regravado no máximo a cada 10 minutos nas regras; o navegador só tenta depois de 60, para tolerar relógio adiantado.
- **Cota esgotada:** qualquer operação recusada com `resource-exhausted` mostra um aviso geral no topo das páginas com a hora local da renovação (meia-noite do Pacífico), com texto próprio para servidor e aluno; o aviso some com a primeira gravação confirmada. Um envio sem confirmação fica marcado na cópia local da avaliação: o formulário oferece "Enviar agora" e o painel mostra "Envio não concluído".
- **Cache de leituras em memória:** turma, projetos, atribuições, turmas do usuário, diretório e modelos ficam guardados na aba por 2 a 10 minutos. Estado do ciclo, contadores e avaliações continuam lidos a cada visita. O "Atualizar" e as ações esvaziam o cache, que também some no F5 e ao sair. Uma ação que sabe o que mudou descarta só essas chaves: o envio de uma avaliação da turma não descarta nada, porque turma, projetos e atribuições não mudam e ciclo e avaliações nunca ficam guardados. Nada vai para o armazenamento do navegador.
- **Limite aceito:** leituras não têm teto possível nas regras (um usuário pode reler o que tem direito de ver), e os tetos valem por conta; muitas contas juntas ainda esgotam a cota. Se isso acontecer, as alternativas são o App Check ou o plano Blaze com alerta de orçamento, que exigem rever a decisão de 30/11/2026.
- **Implantação:** regras e front-end mudam juntos (o front-end novo grava `writes` e `asks`, que as regras antigas recusam, e vice-versa). Publicar as regras logo depois que o Pages publicar o build novo; uma aba aberta com a versão anterior recebe "Acesso negado" ao gravar até recarregar, com as respostas preservadas no navegador.

## 06/12/2026 — Espelho da liberação e cache das abas do servidor

O ouvinte da liberação por projeto escutava o documento do ciclo, que muda a cada envio da turma (contadores e `lastSubmission`). Numa apresentação de 30 alunos com 120 envios, isso dava até cerca de 3.600 leituras só para manter o botão Avaliar em dia. As consequências:

- **Espelho, não mudança de lugar:** `cycles/{id}/release/state` guarda `releasedProjects`, `mode`, `status` e `updatedAt`. As regras só aceitam gravá-lo pelo servidor e igual ao ciclo depois da gravação (`getAfter`), então ele nunca diverge. A liberação continua no ciclo, e as regras das avaliações não ganham um `get()` a mais por envio.
- **Quem grava:** a liberação, o recolhimento, "Liberar todos", a pausa para edição, o encerramento, a reabertura e a abertura, no mesmo lote do ciclo, só no modo `manual`. Nos ciclos já abertos antes do espelho, ele nasce na próxima liberação; até lá, a tela fica com o ciclo carregado.
- **Quem ouve:** a tela do aluno ouve o espelho com o ciclo aberto ou em edição. O espelho só vale se não for mais antigo que o ciclo carregado (`updatedAt`), porque outras mudanças do servidor não o regravam. O painel deixa de ouvir quando o aluno já enviou todas as avaliações; a votação pública, quando o visitante já votou em todos os projetos.
- **Custo:** um envio da turma passa a custar zero leitura para quem está com a tela aberta; cada liberação custa uma por tela (medido nos emuladores).
- **Abas do servidor:** participação, avaliações, resultados e relatórios compartilham as listas do ciclo num cache de 2 minutos; trocar de aba não relê. Turma e membros ficam 10 e 5 minutos, compartilhados com a página da turma. A manutenção de ciclos antigos (SEG-01 e SEG-03) roda uma vez por ciclo e situação em cada aba. Uma ação que relê a tela depois de gravar mantém o que releu (`cacheGeneration`).
- **Perfil e início do aluno:** o perfil conferido fica marcado na sessionStorage por 60 minutos, então o F5 não o relê; os ciclos de cada turma no início do aluno ficam 2 minutos.
- **Implantação:** publicar as regras antes do front-end, porque o front-end novo grava o espelho junto da liberação e as regras antigas recusam o lote.

## 06/12/2026 — App Check com reCAPTCHA Enterprise, sem faturamento

Revê a decisão de 03/12/2026 e amplia a de 30/11/2026: o projeto passa a usar o App Check, além de Authentication e Firestore. Motivo: as regras limitam gravações por documento, mas não leituras nem o uso da configuração pública por scripts fora do site, que podem esgotar a cota diária do Spark para todos. O App Check faz cada pedido ao Firestore levar um token que atesta que veio do site.

- **Provedor:** reCAPTCHA Enterprise (Fraud Defense), sem desafio visível. A API foi ativada e a chave criada no Google Cloud sem conta de faturamento; o nível sem custo cobre 10 mil avaliações por mês. O projeto continua no Spark. Acima da cota, o reCAPTCHA recusa (HTTP 429) em vez de cobrar.
- **Avaliações por mês:** cada token vale 12 horas (5 dias desde a revisão abaixo, no mesmo dia) e fica guardado no navegador, então um usuário gera cerca de uma ou duas avaliações por dia de uso. Uma turma de 30 alunos com servidor fica bem abaixo de 10 mil.
- **Chave:** pública (vai no HTML), restrita ao domínio `leobravoe.github.io`, na variável do repositório `VITE_APP_CHECK_SITE_KEY`. Nos emuladores e sem a chave, o App Check fica desligado. Em `localhost` contra o projeto real, usa-se um token de depuração registrado no console e guardado só no `.env.local`.
- **API key Web:** a restrição de APIs da chave passou a incluir a Firebase App Check API. Sem ela, a troca do token respondia 403 e o SDK deixava de tentar por um dia, com avisos no console (visto no site publicado logo depois do PR #40).
- **CSP:** libera o script e o iframe do reCAPTCHA (`www.google.com/recaptcha/`, `www.gstatic.com/recaptcha/`, `recaptcha.google.com/recaptcha/`) e a troca do token (`content-firebaseappcheck.googleapis.com`), só quando há chave.
- **Aplicação em duas etapas:** primeiro o site publica os tokens e o console mostra a proporção de pedidos verificados; só depois o App Check é aplicado ao Firestore. Aplicar antes recusaria as abas abertas com a versão anterior do site.
- **Risco aceito:** se o reCAPTCHA esgotar a cota mensal ou sair do ar com o App Check aplicado, o site para até a renovação ou até desligar a aplicação no console, o que se desfaz em minutos. O console do navegador precisa continuar limpo (regra 7 de [AGENTS](../AGENTS.md)); qualquer aviso do script do reCAPTCHA é avaliado na publicação.

## 06/12/2026 — Riscos residuais da cota: diretório com limite, prazos, token de 5 dias e registro de leituras

Depois da rodada de pentest de 06/12/2026 (ver [SEGURANCA](SEGURANCA.md#riscos-residuais-da-cota-06122026)). Motivo: sem servidor, nenhuma regra limita quantas leituras uma conta faz, e o App Check aplicado ao Firestore depende da cota mensal do reCAPTCHA, que é por organização e, sem faturamento, recusa toda troca de token depois de 10 mil avaliações até o dia 1º.

- **Diretório com limite:** a consulta a `classDirectory` precisa de `limit` de até 100 (`MAX_DIRECTORY_RESULTS`); o aluno vê as 100 turmas atualizadas mais recentemente e um aviso quando há mais. Consequência: uma leitura em laço do diretório gasta no máximo 100 leituras por chamada. As demais listagens abertas a alunos são do próprio aluno ou limitadas pelo tamanho do ciclo e ficam como estão.
- **Prazos:** o campo de prazo avisa quando o prazo fica a mais de 8 horas da renovação da cota daquele dia (05:00 em Brasília no inverno dos EUA, 04:00 no verão). Se a cota acabar nessa janela, o site só volta depois do prazo e o servidor precisa reabrir o ciclo. É um aviso, não um bloqueio.
- **Token do App Check com 5 dias:** antes, 12 horas. Corta as avaliações do reCAPTCHA por navegador em até 10 vezes e dá folga contra o esgotamento. Consequência: um token copiado do navegador vale por até 5 dias; ele só atesta o site e não dá acesso a dados sem o login.
- **Registro das leituras:** os registros de auditoria de acesso a dados do Firestore ("Leitura de dados") foram ligados no Google Cloud. Cada leitura registra o token do Firebase Authentication de quem leu (e-mail e uid), por 30 dias, visível só a quem administra o projeto. Consequência: dá para saber qual conta gastou a cota. Sem conta de faturamento, não há cobrança; acima do nível gratuito do Cloud Logging, os registros deixam de ser gravados. As gravações já ficam na auditoria do próprio app.
- **Aplicação do App Check ao Firestore:** só com o uso do reCAPTCHA do mês bem abaixo de 10 mil (console do Google Cloud, Segurança, reCAPTCHA) e com a volta conhecida: desligar a aplicação no console do Firebase.

## 06/12/2026 — Ajuda contextual com "?" ao lado dos campos

Os campos, cards, indicadores e modais com regra não óbvia ganham um botão "?" que abre uma explicação: o que é, o efeito para os alunos, quando pode mudar, o padrão e um exemplo. A dica curta continua abaixo do campo, com no máximo uma linha; os alertas (privacidade, "Encerrar não publica") continuam visíveis na tela. Motivo: a página do ciclo concentra decisões que mudam notas, obrigações e privacidade, e os textos longos espalhados pelos cards não cobriam escala, nota máxima, rubrica, autoavaliação nem a nota acadêmica. Consequências:

- **Um diálogo, na raiz:** o `HelpProvider` fica no `App`, acima das rotas, e monta um único diálogo de ajuda. No React, os eventos `close` e `cancel` de um `<dialog>` sobem pela árvore de componentes; uma ajuda montada dentro de "Novo ciclo" fecharia o formulário com ela.
- **Esc nativo na ajuda:** o diálogo de ajuda não chama `preventDefault` no `cancel`. O Chrome só deixa cancelar o Esc uma vez por ativação do usuário; se a ajuda gastasse essa vez, o Esc seguinte fecharia o modal de baixo sem perguntar "Descartar o que foi preenchido?". O `auditar:console` confere esse caminho no "Novo ciclo".
- **`Fieldset` no lugar de `<fieldset disabled>`:** o atributo desativava também os botões "?"; o componente passa o bloqueio por contexto a `Input`, `Select`, `Textarea`, `Checkbox` e `Button`, e a ajuda de um campo travado continua acessível. Ela mostra, no topo, o motivo do bloqueio nesta tela (`helpNote`).
- **Textos por área, perto das telas:** os tópicos ficam em `frontend/src/help/` (ciclo, turma, aluno) e cada página importa os seus, então os textos vão para o chunk dela e não para o do login. Números e padrões vêm das constantes de `shared`; nomes e resumos das visibilidades passaram a `VISIBILITY_LABELS` e `VISIBILITY_SUMMARIES`, antes repetidos em quatro arquivos. O teste `help.test.ts` exige texto, títulos únicos, relacionados existentes, nenhum e-mail ou valor quebrado e o uso de cada tópico em alguma tela.
- **Sem custo de cota:** os textos são estáticos; abrir a ajuda não lê nem grava no Firestore.

## 14/12/2026 — Texto do certificado sem repetir os dados da turma

Ao montar a frase do certificado e a linha "Unidade curricular" de `/validar`, `certificateContext` (em `shared/src/certificates.ts`) tira do nome da turma os trechos que repetem a disciplina, o curso ou o período. Também omite o "(ano/semestre)" quando o nome já traz o período. Além disso, retira os prefixos "Curso", "Disciplina" e "Unidade curricular" e converte semestres como "2º semestre" em "2".

Motivo: um certificado saiu com "turma Projeto Integrador II - Técnico em Informática Integrado ao Ensino Médio - 2026/2 (2026/2)", porque o nome da turma repetia campos que a frase já cita. As dicas dos formulários evitam o erro em dados novos, e esta limpeza corrige os dados já gravados.

Consequência: a emissão guarda os dados, e não a frase, por isso o PDF baixado de novo e a página de validação de emissões antigas passam a sair sem a repetição. Nenhum dado gravado muda, e o código continua válido. Um trecho do nome que não repete exatamente outro campo (por exemplo, "Informática 2º ano") continua aparecendo.

## 09/12/2026 — Carimbo de assinatura nos certificados, no modelo dos documentos do IFSC

Cada assinatura do certificado ganha, acima da linha, um carimbo no formato dos documentos assinados do IFSC: quadro com o símbolo e a sigla IFSC, selo com fitas e cinco linhas de texto ("Documento assinado eletronicamente", login, data com segundos e fuso, "Verifique as assinaturas em" e o endereço de validação). Motivo: dar ao certificado a aparência já familiar dos documentos assinados da instituição, pedida pelo responsável. Consequências:

- **Assinatura eletrônica, não digital:** o texto diz "assinado eletronicamente" e aponta para a validação do AvaliaIF, nunca para `v.ifsc.edu.br`. O carimbo do IFSC diz "digitalmente" porque vem do sistema de assinatura da instituição; o AvaliaIF faz assinatura eletrônica simples (07/12/2026), e copiar o texto faria o certificado parecer conferido por um sistema que não o conhece.
- **Sem CPF:** o AvaliaIF não coleta CPF. A segunda linha é o login (parte do e-mail antes do @), já público na página de validação; a data vem de `signedAt` (`request.time`), com o deslocamento do fuso de Brasília calculado pelo `Intl`.
- **Abaixo da linha, só nome e cargo:** a frase "Assinado eletronicamente em…" saiu, porque a data está no carimbo. O layout reserva entre a data e a linha a altura do carimbo e uma folga de 4 mm; com três assinaturas, o carimbo cabe na coluna de 60 mm. O motivo da revogação passou para baixo do título, onde não encontra os carimbos.
- **Desenho vetorial:** símbolo, quadro e selo são desenhados pelo jsPDF, sem imagem nova. As duas últimas linhas são um link para a validação do certificado.
- **Símbolo maior que no carimbo de referência (revisto no mesmo dia):** com o quadrado de 1,45 mm, o espaço entre os quadrados (0,3 mm) virava cerca de 1 pixel na tela a 100% de zoom e sumia na suavização do Acrobat; o símbolo parecia uma mancha. Abrir os espaços distorceria a marca, então o símbolo segue as proporções do arquivo oficial (quadrado 47, espaço 9 e círculo 51) e cresce até o quadrado de 2,3 mm, com espaço de 0,44 mm. Medido na renderização a 96 dpi, é o menor tamanho em que todo espaço tem um pixel branco; 2,6 mm não melhora. Consequência: o ícone fica com cerca de 16 × 19 mm, maior que o do carimbo de referência, e o selo, a sigla e o texto se ajustam a ele. A geometria fica em `frontend/src/certificates/stampGeometry.ts`, usada pelo PDF e pela página de validação, e `stampGeometry.test.ts` trava as proporções e o espaço mínimo.
- **Prévia:** carimbo em cinza, sem login, data nem link, com "Prévia sem validade".
- **Validação:** a página `/validar` mostra o mesmo carimbo em SVG para cada assinatura, com nome, cargo e e-mail.

## 07/12/2026 — Assinantes dos certificados escolhidos na emissão, até 3

Quem emite escolhe de 1 a 3 servidores da turma (responsável e co-servidores) para assinar, incluindo a si mesmo. Motivo: o certificado deve trazer quem de fato orientou a turma, e o controle de quem aparece fica com quem emite, não com qualquer co-servidor. O limite de 3 mantém as assinaturas legíveis no A4 paisagem, conferido pelo teste de sobreposição do PDF. Consequências:

- **Só os escolhidos assinam:** as regras recusam a coassinatura de quem não está em `signers`. O PDF mostra só as assinaturas feitas, na ordem da lista; uma assinatura pendente não aparece.
- **Troca da lista:** o responsável pela turma ou quem emitiu pode mudar os assinantes, com auditoria `certificates.signers` (motivo opcional). Desmarcar quem já assinou retira a assinatura dos PDFs baixados dali em diante; a troca nunca acrescenta assinatura de outra pessoa.
- **Compatibilidade:** emissões anteriores, sem `signers`, continuam aceitando qualquer servidor da turma, até 3.
- **Pendências visíveis:** Minhas turmas e o ciclo avisam o servidor que tem certificados aguardando a assinatura dele. O cargo digitado fica guardado no navegador para a próxima assinatura.

## 07/12/2026 — Certificados de colocação gerados no navegador e validados no site

Os ciclos podem emitir certificados aos autores dos projetos mais bem colocados (geral ou por categoria, até a posição escolhida, de 1 a 10). Motivo: reconhecer o desempenho sem sair do plano Spark. Não há Cloud Functions, Storage nem chave privada no servidor. O modelo visual segue os certificados do IFSC (faixa verde com a marca, título, texto, local e data, assinaturas) e a regra da instituição de conferir a autenticidade por endereço e código. Consequências:

- **Registro público, sem e-mail:** `certificates/{código}` e `certificateIssues/{id}` permitem `get` a qualquer pessoa, inclusive sem login, e negam listagem. O e-mail do aluno fica só em `certificateHolders`, dentro do ciclo. Quem tem o código vê nome, projeto, colocação, turma e assinaturas, o mesmo que está no papel.
- **Código de 80 bits:** 16 caracteres em base32 de Crockford, gerados com `crypto.getRandomValues`. Adivinhar um código válido por tentativa não é viável, e a listagem é negada.
- **Integridade pelas regras:** cada certificado é conferido com o resultado publicado (e-mail em `audienceEmails`, nome da matrícula, título, equipe, categoria e posição). O servidor da turma não emite certificado com colocação inventada nem para quem não é autor.
- **Empates:** posição de competição (1, 1, 3) sobre médias arredondadas a duas casas. Projetos empatados recebem a mesma colocação, e a classificação da turma passou a usar a mesma regra.
- **Assinatura eletrônica simples:** cada assinatura é uma entrada de um mapa por uid, com nome e e-mail do token e `request.time`. O mapa é necessário porque `serverTimestamp()` não é aceito dentro de listas. Não é assinatura ICP-Brasil nem substitui certificados do SIGAA; a página de validação diz isso.
- **Revogação em lote separado:** republicar ou revogar a publicação revoga antes a emissão, num lote próprio e auditado. Validar a emissão e a republicação na mesma requisição passava do limite de 1000 expressões das regras. As regras recusam a republicação enquanto o ciclo aponta para uma emissão ativa.
- **Retenção:** os certificados não são apagados com a turma, para continuarem verificáveis.
