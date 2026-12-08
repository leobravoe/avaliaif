# Arquitetura no plano Spark

Front-end estático no **GitHub Pages**. Back-end no Firebase, limitado a **Authentication com Google** e **Firestore padrão**. Não há Cloud Functions nem servidor próprio. Toda garantia de integridade contra alunos e contra outros servidores está em [firestore.rules](../firestore.rules), e a suíte [tests/security](../tests/security/rules.test.ts) a demonstra nos emuladores.

Nas tabelas abaixo, "dono" inclui os co-servidores da turma: a função `isOwner` das regras aceita o responsável ou um e-mail de `editorEmails`. Só o responsável altera essa lista e arquiva a turma.

O servidor responsável executa a apuração e a publicação no próprio navegador. As regras impedem que essa sessão publique dados incompletos ou altere respostas. Contra erros do próprio servidor dentro da turma dele, a proteção é a conferência de consistência antes da publicação (RN33).

## Coleções

| Caminho | Quem grava | Quem lê | Observação |
| --- | --- | --- | --- |
| `users/{uid}` | o próprio usuário | o próprio usuário | O papel deve coincidir com o domínio do token. Serve só como perfil; a autorização vem do token. |
| `evaluationTemplates/{id}` | servidor dono | servidor dono | Critérios, rubrica e regras reutilizáveis. |
| `classes/{classId}` | servidor dono; co-servidores (exceto `editorEmails` e `status`; podem só retirar o próprio e-mail de `editorEmails` para deixar a turma) | dono e co-servidores; aluno com matrícula ativa | Sem exclusão. Arquivamento por `status`, só pelo dono. `editorEmails` lista até 10 servidores `@ifsc.edu.br` que gerenciam a turma. |
| `classDirectory/{classId}` | servidor dono, com a turma ativa | qualquer aluno IFSC; dono | Turma visível para pedidos de inclusão: cópia de nome, disciplina, curso, câmpus, período, cor e e-mail do responsável, conferida campo a campo com a turma. Sem e-mail de aluno. Apagada ao esconder ou arquivar. |
| `classes/{c}/joinRequests/{email}` | o próprio aluno (pede, cancela, pede de novo); dono (aceita com a matrícula na mesma escrita, ou recusa) | o próprio aluno (também por consulta de grupo); dono | Um por aluno e turma. Nome conferido com o token Google. Recusado, só o servidor reconsidera. |
| `classes/{c}/members/{email}` | servidor dono | dono; o próprio aluno | O id é o e-mail normalizado. Reimportar não duplica. O aluno encontra as turmas por consulta de grupo `members where email == eu`. |
| `classes/{c}/auditLogs/{id}` | servidor dono, só inclusão, junto da transição | dono | Toda transição crítica exige um registro novo na mesma requisição, e todo registro exige que o ciclo aponte para ele (`lastAuditId` ou `lastWaiver`) na mesma escrita ([SEG-02](SEGURANCA.md#seg-02)). |
| `classes/{c}/cycles/{cycleId}` | servidor (transições); aluno (só o contador de envios) | dono; aluno, exceto em rascunho e abertura | Critérios embutidos com `criteriaIds` e `criteriaMax` para validação sem laços. Limite de 10 critérios. |
| `…/projects/{id}` | dono, só em rascunho | dono | Integrantes escolhidos entre os alunos da turma; guarda os e-mails deles, por isso o aluno lê a cópia em `publicProjects` (SEG-03). `category` (até 60 caracteres) agrupa os projetos nos resultados; ausente vale "Projetos". |
| `…/participants/{email}` | dono, só durante a abertura | dono; o próprio aluno | Retrato fixo da turma (RN34). `projectIds` diz ao aluno de que projetos participa. |
| `…/assignments/{projeto__email}` | dono, só durante a abertura; dispensa durante a avaliação | dono; o próprio aluno | Id determinístico. O aluno nunca grava. |
| `…/evaluations/{assignmentId}` | o aluno da atribuição | o próprio aluno; dono | Uma por atribuição (RN10). O servidor não grava (RN19). |
| `…/publicProjects/{projectId}` | dono, durante a abertura; depois, só cria a que faltar | dono; alunos ativos da turma; qualquer aluno IFSC, se o ciclo aceita o público geral | Cópia dos projetos com os nomes dos integrantes, sem os e-mails, gravada em toda abertura (SEG-03). |
| `…/publicEvaluations/pub__{projeto}__{email}` | o próprio aluno de fora da turma | o próprio aluno; dono | Voto opcional do público geral: um por projeto, nunca no próprio projeto, só com o ciclo aberto e no prazo; não altera contadores nem pendências. |
| `…/moderation/{evalId}`, `…/staffGrades/{projectId}`, `…/review/summary` | dono | dono | Moderação (também de votos do público geral), nota docente e apuração preliminar (RN22). Cada moderação grava junto um registro `evaluation.moderate` na auditoria, apontado por `auditId`. A nota docente só é gravada com o ciclo aberto, em edição ou encerrado; depois da publicação, a correção passa pela revogação justificada (SEG-06). Cada gravação da nota guarda quem gravou (`updatedBy` e `updatedByEmail`, conferidos com o token). |
| `…/publications/{pubId}` | dono | dono; aluno, somente a versão ativa | `preparing` → `complete` → `superseded` ou `revoked`. |
| `…/publications/{p}/results/{projectId}` | dono, só em `preparing` | dono; autores do projeto (`audienceEmails`) | Imutável. A lista de campos permitidos não inclui dados de avaliadores. |
| `…/publications/{p}/overview/class` | dono, só em `preparing` | alunos da turma, exceto no modo privado | Média da turma; nos modos compartilhado e aberto, notas de todos os projetos. |
| `…/publications/{p}/board/{projectId}` | dono, só em `preparing` e no modo aberto | dono; alunos ativos da turma, se a publicação for a ativa e o modo for aberto | Imutável. Resultado de cada projeto para comparação, sem nota acadêmica, e-mails ou avaliadores; comentários só com `showOtherComments`. Traz `category` e `categoryRank` (posição entre os projetos da mesma categoria, só com classificação ligada). |
| `…/certificateHolders/{código}` | dono, na emissão, junto do certificado | dono; o aluno do e-mail | Liga o código ao e-mail do aluno. Fica fora do registro público para que a validação não exponha e-mails. |
| `certificateIssues/{issueId}` | dono da turma (emite, coassina, revoga) | qualquer pessoa, por id (inclusive sem login); listagem só pelo dono | Emissão de certificados de um ciclo: publicação, alcance, posição máxima, dados da turma copiados e assinaturas eletrônicas (mapa por uid, até 3, nome e e-mail do token). |
| `certificates/{código}` | dono, na emissão; revogação individual | qualquer pessoa, por código (inclusive sem login); listagem negada | Certificado com nome do aluno, projeto, equipe, categoria e colocação, sem e-mail. O código tem 16 caracteres em base32 de Crockford (80 bits). Não é apagado com a turma. |

## Estados do ciclo

`draft` → `opening` → `open` → `closed` → `published` → `archived`, com o desvio `open` → `editing` → `opening` → `open` para corrigir um ciclo em andamento. As fases "Agendado", "Aguardando pendências" e "Pronto para encerramento" são derivadas do relógio e dos contadores por `derivePhase` em [shared/src/cycle.ts](../shared/src/cycle.ts).

| Transição | Condição verificada pelas regras |
| --- | --- |
| rascunho → abrindo | A configuração fica congelada a partir daqui. |
| abrindo → aberto | `counters.expected > 0`, contadores zerados, auditoria `cycle.open`. |
| aberto → aberto (prazo) | Novo `endAt` posterior ao atual, auditoria `cycle.extend`. |
| aberto → aberto (dispensa) | +1 em `waived`, atribuição pendente passa a dispensada na mesma requisição, justificativa com 5+ caracteres, sem avaliação enviada, auditoria `assignment.waive`. |
| aberto → aberto (flexibilização) | Só `settings.requireAllEvaluations` muda, de verdadeiro para falso, com auditoria `cycle.relax` e justificativa com 5+ caracteres. |
| aberto → em edição | Só o estado muda, com auditoria `cycle.edit`. As avaliações dos alunos passam a ser recusadas (exigem `open`). |
| aberto → aberto (liberação por projeto) | Modo `manual`; `releasedProjects` muda só na entrada `lastRelease` (projeto existente), com `request.time` ao liberar, e auditoria `project.release` ou `project.unrelease` para esse projeto. Avaliações e votos exigem o projeto liberado. |
| aberto → aberto (liberar todos) | Só `settings.projectRelease` muda, de `manual` para `all`, com auditoria `cycle.releaseAll`. |
| aberto, encerrado ou publicado → mesmo estado (visibilidade) | Só `resultsVisibility`, `showRanking` e `showOtherComments` mudam em `settings`, com auditoria `cycle.visibility`. |
| em edição → em edição ou abrindo | Configuração e projetos editáveis como no rascunho; com envios, `criteriaIds`, `criteriaMax` e `criteriaVersion` não mudam. |
| abrindo → aberto (reabertura) | Se o ciclo já foi aberto (`openedAt`), os contadores preservam envios e dispensas válidos (`submitted + waived <= expected`), conferidos na apuração. Cancelar volta à edição sem apagar nada. |
| aberto → encerrado | `submitted + waived == expected` quando o ciclo exige todas as avaliações; auditoria `cycle.close`. |
| encerrado → aberto | Sem publicação ativa, novo prazo futuro, auditoria `cycle.reopen`. |
| encerrado → publicado | A publicação apontada ficou `complete` na mesma requisição, com versão +1, auditoria `cycle.publish`. |
| publicado → publicado | Republicação: a anterior passa a `superseded`, auditoria `cycle.republish`. |
| publicado → encerrado | Revogação: a publicação passa a `revoked` com justificativa, auditoria `cycle.revoke`. |

## Contador de envios

O aluno grava a avaliação e, no mesmo lote, atualiza o ciclo com `counters.submitted: increment(n)`, `lastSubmission` e `lastSubmissionAt`. As regras cruzam os dois documentos:

- A avaliação enviada exige que o ciclo, depois da escrita, aponte para o projeto dela com `lastSubmissionAt == request.time`.
- O ciclo só aceita o incremento quando a avaliação `lastSubmission + '__' + e-mail do token` foi gravada na mesma requisição pelo mesmo aluno. O incremento deve ser 1 no primeiro envio e 0 nos reenvios.
- O documento do ciclo é lido pela turma e, com votação aberta, pelo público geral. Por isso `lastSubmission` guarda só o projeto e `lastWaiver` guarda o id da auditoria da dispensa, nunca o id de uma atribuição, que contém o e-mail do aluno ([SEG-01](SEGURANCA.md#seg-01)).

O uso de `increment` faz as regras compararem com o valor atual do servidor. Envios simultâneos não falham por leitura defasada. Todo envio escreve no documento do ciclo, e as regras exigem `status == 'open'` e o prazo vigente no momento da gravação. Por isso, envio e encerramento ficam serializados. A suíte cobre envios disputando o encerramento: todo envio confirmado está armazenado, todo envio recusado não deixou resíduo, e o contador final coincide com as avaliações enviadas.

O Firestore recomenda cerca de uma escrita por segundo por documento em regime sustentado. Turmas de 30 a 40 alunos ficam bem abaixo disso. Picos são absorvidos pelas novas tentativas do SDK.

## Abertura retomável

A abertura ocorre em três fases: congelar (`opening`), gravar participantes e atribuições em lotes de até 450 com ids determinísticos, e então passar a `open` com o total esperado. Se for interrompida, repetir a operação remove resíduos de outro retrato e regrava os mesmos ids. O teste interrompe após dois lotes e confirma 120 atribuições ao final.

## Publicação consistente

1. O navegador do servidor recalcula a apuração a partir dos documentos armazenados. Qualquer inconsistência de contadores, atribuições, versões de critério ou pendências bloqueia a publicação.
2. Grava a publicação como `preparing`. Enquanto isso, nenhum aluno lê a publicação nem seus resultados.
3. Grava resultados e panorama já filtrados pela visibilidade, moderação e mínimo de avaliações, com os comentários em ordem alfabética. Se um recorte por público de um projeto fica abaixo do mínimo, todos os recortes desse projeto retêm distribuição e comentários, para que o retido não seja reconstruído por diferença ([SEG-07](SEGURANCA.md#seg-07)).
4. Num único lote: publicação `complete`, ciclo apontando para ela e auditoria. Uma falha antes deste passo deixa a última versão completa visível, ou nenhuma.

## Limites e custos medidos

| Item | Valor |
| --- | --- |
| Critérios por ciclo | 10 |
| Integrantes por projeto | 20 |
| Comentários | 2.000 caracteres por campo |
| Escritas por lote | 450 |
| Leituras do painel do aluno (turma de 30) | ≈ 13 por visita |
| Leituras da matriz de participação (turma de 30) | ≈ 150 na primeira abertura; trocar de aba e voltar, 0 (cache de 2 min) |
| Leituras da apuração ou publicação | ≈ 130 + 1 por projeto |

Cota diária do Spark: 50 mil leituras e 20 mil escritas. Um ciclo completo de 30 alunos consome cerca de 300 escritas (abertura 152, envios 120, publicação ~10). As telas carregam sob demanda, sem listeners globais, e oferecem o botão "Atualizar". As medições vêm do teste "custos de leitura" e da contagem das consultas das telas.

Proteção da cota ([DECISIONS](DECISIONS.md), 06/12/2026):

| Item | Valor |
| --- | --- |
| Gravações por avaliação (`writes`) | 50; rascunhos até 40 |
| Gravações por voto do público geral (`revision`) | 20 |
| Pedidos de inclusão por aluno e turma (`asks`) | 10 |
| Regravação do perfil | a cada 10 min nas regras; 60 min no navegador |
| Cache de leituras na aba (`services/readCache.ts`) | aluno: turma e projetos 10 min, atribuições 5 min, ciclos do início e votação pública 2 min; servidor: turma 10 min, membros 5 min, listas do ciclo 2 min; esvaziado por "Atualizar", F5, saída e por ações que não dizem o que mudaram; o envio de uma avaliação descarta só o que muda |
| Liberação por projeto ao vivo | a tela do aluno ouve o espelho `release/state`: 0 leitura por envio da turma, 1 por liberação |
| Perfil | conferido no máximo a cada 60 min por aba, inclusive depois do F5 |

Leituras medidas no navegador (log de depuração do SDK, turma fictícia de 30, aluno com 4 avaliações):

| Passo | Sem cache | Com cache e descarte seletivo |
| --- | --- | --- |
| Primeira abertura do painel | 16 | 16 |
| Abrir o formulário vindo do painel | 16 | 5 |
| Salvar ou enviar (a própria operação lê atribuição, ciclo e avaliação anterior) | 3 | 3 |
| Releitura do formulário depois de enviar | 16 | não há (a tela sai para o painel) |
| Painel depois do envio | 16 | 5 |
| **Envio, do painel ao painel** | **51** | **13** |

Ciclo e avaliações do aluno nunca ficam no cache; turma, projetos e atribuições não mudam com o envio, então o envio da turma não descarta nada (`invalidate: []`). O voto do público geral descarta só a chave da votação daquele ciclo. Os números das regras são repetidos em `shared/src/constants.ts` e conferidos pelo teste `quota.test.ts`.

## Certificados de colocação

Quando o ciclo marca "Emitir certificados de colocação" (`settings.certificates`: alcance geral ou por categoria, até a posição 1 a 10), a publicação guarda essa escolha e os resultados levam `rank` e `categoryRank`, com posição de competição (1, 1, 3) sobre as médias arredondadas a duas casas, como aparecem na tela.

1. Depois de publicar, o servidor escolhe quem assina (`signers`: de 1 a 3 e-mails entre o responsável e os co-servidores, incluindo quem emite), assina com nome (do token Google) e função e emite. O lote cria `certificateIssues/{id}` com a primeira assinatura e aponta `cycle.certificateIssueId` para ela, com auditoria `certificates.issue`.
2. Os certificados vão em lotes de 4 (certificado e titular por aluno). As regras conferem, com `getAfter`, que o titular existe, que o e-mail está em `audienceEmails` do resultado, que o nome é o da matrícula, que título, equipe e categoria são os do resultado e que a posição é a do alcance escolhido, entre 1 e o limite. A emissão é retomável: "Emitir os que faltam" cria só os que não existem.
3. Os demais servidores da lista coassinam, cada um com a própria conta; só quem está em `signers` assina, e o PDF mostra só as assinaturas feitas, na ordem da lista. O responsável pela turma ou quem emitiu pode trocar a lista: a transição grava `signers`, `signatures` (só retira as de quem saiu da lista) e `signersAuditId`, que aponta para a auditoria `certificates.signers` do mesmo lote. Emissões sem `signers` (anteriores) aceitam qualquer servidor da turma, até 3. A assinatura é eletrônica e simples: nome e e-mail do token, função e hora do servidor; não é ICP-Brasil. Em Minhas turmas e no ciclo, o servidor vê os certificados que aguardam a assinatura dele.
4. Republicar ou revogar a publicação revoga antes, num lote próprio, a emissão inteira (`certificates.revoke`) e zera `certificateIssueId`. Um lote só não cabe no limite de 1000 expressões das regras. A revogação individual registra motivo e mantém o documento, que a validação mostra como revogado.

O PDF é gerado no navegador (jsPDF e qrcode, carregados só ao baixar), em A4 paisagem, com a faixa verde e a marca do IFSC, o texto, as assinaturas e, no rodapé, o QR Code e o código. O layout se adapta ao tamanho dos textos: reduz a fonte do texto (de 12,5 a 9 pt), aproxima data e assinaturas e sobe o texto até tudo caber acima do rodapé; nome e cargo de quem assina ficam em até 2 linhas, com "…". `renderCertificate` desenha sem carregar arquivos, e `tests/unit/certificatePdf.test.ts` confere, no Node, que nenhum texto se sobrepõe a outro, a linhas ou imagens nem sai da sua área. A página pública `/validar?codigo=…` lê o certificado, a emissão e as assinaturas sem login e permite baixar a segunda via.

## Hospedagem

O build do Vite usa `base: /avaliaif/` e `BrowserRouter` com endereços limpos. Como o GitHub Pages não reescreve rotas, o build publica cópias do `index.html` como `entrar.html`, `servidor.html`, `aluno.html` e `validar.html` (status 200 nas rotas fixas) e como `404.html` (qualquer outro caminho carrega o app, com status 404). Links gerados pelo app para abrir de fora (QR Codes, links de votação, iframe do modo celular) usam `?rota=/caminho` na raiz, convertido ao abrir (`frontend/src/routing.ts`). Depois da primeira visita, um service worker (`frontend/public/sw.js`) responde às navegações para caminhos profundos com a raiz do site, então o F5 não recebe 404. Ele revalida a raiz a cada navegação (`cache: 'no-cache'`), para não servir o `index` de uma publicação anterior, e o `main.tsx` recarrega a página uma vez quando um módulo de outra versão falha (`vite:preloadError`). Links antigos com `#/` são convertidos ao abrir o site. O workflow [pages.yml](../.github/workflows/pages.yml) publica `frontend/dist` a cada push em `main`. A configuração Web do Firebase vem das variáveis do repositório `VITE_FIREBASE_*`; `VITE_GOOGLE_CLIENT_ID` ativa o botão do Google Identity Services no login. São valores públicos: a proteção está nas regras. O domínio `leobravoe.github.io` precisa constar nos domínios autorizados do Authentication.

### Rotas

| Endereço (após `/avaliaif`) | Página |
| --- | --- |
| `/servidor/turmas/:turma/{ciclos,alunos,pedidos,dados}` | Turma, com a aba no último trecho |
| `/servidor/turmas/:turma/ciclos/:ciclo/{configuracao,projetos,participacao,avaliacoes,resultados,publicacao,relatorios,auditoria,visao-do-aluno}` | Ciclo do servidor (`/previa` antigo leva a `visao-do-aluno?etapa=previa`) |
| `/servidor/turmas/:turma/ciclos/:ciclo/tela-do-aluno` | Só a tela do aluno, sem cabeçalho, aberta num iframe com largura de celular pela Visão do aluno |
| `/aluno/turmas/:turma/ciclos/:ciclo/resultados/{meu-projeto,todos}` | Resultados do aluno |
| `/aluno/encontrar-turmas` | Diretório de turmas visíveis e pedidos de inclusão do aluno |
| `/validar?codigo=…` | Validação pública de certificados, sem login |

A Visão do aluno usa ainda `etapa=avaliacao|publicado|previa`, `aba=todos`, `tela=celular` e, na prévia, `fonte`, `participacao`, `semente` e `visibilidade`. As telas do aluno (`components/student`) são as mesmas no site do aluno e na visão do servidor; só a navegação muda (endereços ou troca de tela dentro da moldura). Sem a aba, abre a padrão; aba desconhecida ou indisponível redireciona para ela. Filtros ficam na query string (`categoria`, `publico=turma|geral`, `projeto`, `situacao`, `origem`) e são substituídos sem criar histórico; trocar de aba cria. O aluno escolhido na Visão do aluno fica no `sessionStorage`, para o e-mail não ir à URL.
