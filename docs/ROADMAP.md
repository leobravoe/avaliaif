# Estado do projeto

**30/11/2026 · Etapas 1 a 10 implementadas e verificadas nos emuladores.** O front-end vai para o GitHub Pages. A etapa 11 (homologação e implantação real) depende de configurar o console do Firebase e o repositório.

| Etapa | Entrega | Verificação |
| --- | --- | --- |
| 1 | Monorepo npm (`shared`, `frontend`, `tests`) com versões travadas; React 19, TypeScript, Vite, Tailwind; emuladores de Authentication e Firestore. | `npm ci`, `npm run build` gera `frontend/dist`; os testes usam somente emuladores (`demo-avaliaif`). |
| 2 | Modelo e regras sem backend: participantes, atribuições, avaliações privadas, dispensas, publicações versionadas. Apuração e troca de versão pelo servidor. | `tests/security`: aluno não altera obrigações nem contadores; publicação parcial invisível; envio disputando o encerramento sem perda; custos medidos em [ARQUITETURA](ARQUITETURA.md). |
| 3 | Login Google, perfil por domínio exato e e-mail verificado; matrícula por e-mail; isolamento de turmas. | Domínio externo, semelhante, não verificado, outro provedor e acesso direto por ID negados. |
| 4 | Turmas: cadastro, edição, arquivamento, duplicação; alunos individual, por colagem e CSV com prévia. | Reimportação sem duplicatas e com vínculos preservados; turma alterada não muda o ciclo aberto. |
| 5 | Ciclos, projetos, critérios ponderados, rubricas, modelos, visibilidade; validação e abertura retomável. | 120 atribuições exatas; abertura interrompida e repetida sem duplicar; configuração bloqueada após abrir. |
| 6 | Painel do aluno, progresso, rascunho (servidor e navegador), envio, edição, feedback positivo e sugestões. | Rascunho não conta; reenvio conta uma vez; notas inválidas, próprio projeto, fora do prazo e após encerramento recusados; falha preserva a entrada localmente. |
| 7 | Matriz de participação com filtros, dispensa justificada, encerramento, revisão privada, médias ponderadas normalizadas. | Ciclo completo com ausência e dispensa auditada; encerramento recusado com pendência; critério com outra escala testado na unidade. |
| 8 | Publicação completa com troca única, histórico, revogação, republicação e reabertura auditadas; moderação; visibilidade privada, comparativa e compartilhada. | Falha intermediária mantém a última versão; aluno só lê o próprio resultado e os campos liberados; os dados recebidos não têm identificação de avaliadores. |
| 9 | Painéis com gráficos acessíveis (tabela alternativa), estatísticas por critério, distribuição, comparativo radar, divergências e nota acadêmica opcional. | Exemplo 8,68 e composição 9,18 da proposta conferidos; teste manual no navegador com a turma fictícia, inclusive em 375 px. |
| 10 | CSV, Excel e PDF no navegador (versões do servidor e da equipe), QR Code por projeto, duplicação de ciclos e turmas, modelos reutilizáveis. | PDF gerado e conferido no teste unitário, apenas com campos publicados; exportações usam as mesmas consultas protegidas. |

## Complementos da seção 22

| Item | Situação |
| --- | --- |
| Rascunhos, critérios e rubricas, bloqueio da autoavaliação, matriz, liberação manual, gráficos, dispensa, histórico | Entregues |
| CSV, Excel e PDF, QR Code, modelos, duplicação de ciclos, moderação | Entregues |
| Composição da nota acadêmica | Entregue (opcional por ciclo) |
| Notificações no sistema | Adiada: exigiria leituras extras por visita; reavaliar com a cota medida |
| Inclusão tardia de aluno em ciclo aberto | Resolvida pela pausa e reabertura do ciclo; o aceite de pedido de inclusão avisa quando há ciclo aberto (04/12/2026) |
| Compartilhamento de turmas entre servidores | Entregue em 01/12/2026: co-servidores por e-mail, sem gerenciar a lista nem arquivar |
| E-mail, bancas, SIGAA, entre turmas, certificados, IA | Futuras, conforme a proposta |

## Ensaio e prévia (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| `npm run ensaio` e `ensaio:simulado`: turma real dos CSVs locais nos emuladores, com avaliações simuladas pelas regras reais e um aluno reservado | Executado com 31 alunos e 8 projetos: 217 atribuições, 210 envios simulados; aluno reservado vê 7 pendências e o próprio projeto dispensado |
| Aba **Visão do aluno**: painel e formulário de qualquer aluno, somente leitura, antes e depois da abertura | Conferida no navegador; o servidor continua sem permissão para gravar avaliações (testes de regras) |
| Aba **Prévia ilustrativa**: apuração e publicação em memória, com avaliações simuladas ou reais, teste de visibilidade e PDF de exemplo | Testes unitários (determinismo, escalas, anonimato, visibilidade, pendências) e conferência no navegador nos dois modos |

## Pendências por ausência (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Dispensa em lote na Participação, com atalho para quem não enviou nenhuma avaliação | Testes nos emuladores (8 dispensas, 8 registros de auditoria) e no navegador (5 avaliações de 2 alunos de uma vez) |
| "Permitir encerrar com pendências" com justificativa auditada | Testes: aluno e justificativa vazia recusados, outras configurações bloqueadas, encerramento e publicação com 21 avaliações válidas |

## Edição de ciclo aberto (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| "Pausar avaliações e editar" na Configuração; reabertura com prévia do que é mantido, criado e removido | Teste nos emuladores: envios, rascunho e dispensa preservados; aluno bloqueado durante a edição; critérios fixos com envios; projeto excluído e aluno incluído; cancelamento volta à edição; apuração final sem inconsistências. No navegador: pausa, aluno vê "Avaliações pausadas" com o rascunho intacto, reabertura mantém 115 envios |

## Descrições dos critérios padrão (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Critérios padrão com "Descrição para o aluno" preenchida; descrições vazias de critérios padrão são completadas ao editar e exibidas ao aluno, sem sobrescrever texto do servidor | Teste unitário; o ciclo real (4 critérios, aberto) teve as quatro descrições preenchidas no Firestore, sem alterar ids, pesos, notas máximas, estado ou contadores |

## Votação do público geral (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Opção do ciclo para aceitar votos de qualquer aluno IFSC, com link e QR Code; página pública sem e-mails; filtro "Todos / Turma / Público geral" nos resultados, prévia, relatórios e página do aluno | Testes nos emuladores (acesso negado sem a opção, um voto por projeto, recusa de nota inválida, de voto em nome de outro, de aluno da turma, de servidor e de quem integra o projeto, encerramento, publicação com recortes 24/3 e sem dados de avaliadores) e unitários. No navegador: login pelo link volta à votação, voto registrado, aluno da turma redirecionado, filtro com 115/1/116 |

## Formulário de avaliação (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Controle de nota com trilho de largura constante, área de toque de 44 px, marcador de 28–32 px, marcas da escala e faixas da rubrica, estado "sem nota", botões − e +; barra fixa com progresso e ações; projeto recolhível no celular; cópia local gravada com atraso | Varredura de 0 a 10 em 360, 375, 768, 1024 e 1280 px: largura do trilho, altura do bloco e posição do critério seguinte constantes, sem rolagem horizontal; toque no trilho vazio, teclado e envio completo testados. Antes: trilho variava 162–219 px no celular e a linha alternava 38/70 px |

## Resultados abertos à turma (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Modo "Aberto à turma": aba "Todos os projetos" com médias de todos os projetos, tabela ordenável por critério, comparação em radar com até dois projetos e detalhes de cada trabalho; opções de classificação e de comentários dos outros; troca de visibilidade auditada sem reabrir o ciclo; seção equivalente na prévia | Testes nos emuladores (painel lido pela turma sem nota acadêmica nem avaliadores, recusado a quem é de fora e a aluno removido, imutável; sem comentários quando desligado; ausente nos outros modos; aluno não muda a visibilidade; mudança não carrega outras configurações; vale na republicação) e unitários. No navegador, desktop e 375 px: abas, destaque do próprio projeto, radar e detalhes, sem rolagem horizontal da página |

Ajuste: com o ciclo publicado, salvar a visibilidade pede confirmação (de → para, número da nova versão, aviso de privacidade) e republica na hora; havendo divergência entre o ciclo e a versão visível, a tela oferece "Aplicar aos alunos agora". Verificado nos emuladores: v1 compartilhada, troca para aberto à turma, confirmação, v2 visível e aba "Todos os projetos" para o aluno.

Próxima pendência: escolher a visibilidade do ciclo real antes de publicar e avisar a turma nas orientações, caso use o modo aberto.

## Importar do SIGAA (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Cartão "Importar do SIGAA" na aba Alunos da turma, com o passo a passo (Participantes → selecionar tudo → imprimir o selecionado → salvar em PDF → importar). O PDF é lido no navegador; cada aluno vira `usuário@aluno.ifsc.edu.br` com nome e matrícula, e segue pela mesma prévia e sincronização do CSV | Testes unitários com cartões fictícios (duas colunas, nome quebrado, usuário na linha seguinte, cartão que continua na outra página, professores e e-mails pessoais ignorados, repetidos, sem usuário). Com o PDF real da turma, fora do repositório: 31 de 31 alunos, e-mails, nomes e matrículas iguais aos já importados. No navegador, com emuladores: PDF fictício gerado na página, prévia, importação e mensagem para PDF que não é do SIGAA |

Ajuste: o passo a passo agora pede a seleção só da lista do meio (de "Professores" ao último aluno) e a impressão pelo botão direito; o cartão traz um vídeo de 37 s gravado no SIGAA com nomes, fotos, e-mails, usuários e matrículas borrados antes da captura. O menu do botão direito e a janela de impressão são ilustrações, porque a extensão não captura janelas nativas do Chrome.

## Colar grupos de planilha (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| "Importar projetos" com passo a passo para copiar de Google Planilhas, Excel ou LibreOffice e vídeo de 36 s (planilha real com nomes borrados; parte do AvaliaIF no ambiente de teste). A colagem ignora a linha de títulos ("Grupos") e linhas reservadas sem título nem nomes ("Grupo I"), aceita nomes numa célula, em células lado a lado ou abaixo do grupo mesclado, avisa grupo sem integrantes e mostra "na planilha" e "na turma" quando o nome digitado difere do cadastro | Testes unitários com nomes fictícios nos quatro formatos. Com a colagem real da turma, fora do repositório: 8 projetos, 31 de 31 alunos associados, nenhum erro e 7 nomes digitados diferentes do cadastro, apontados para correção. No navegador, com emuladores: colagem, prévia e importação dos 8 projetos |

Ajuste: os nomes colados precisam ser iguais ao cadastro, desconsiderando só acentos, maiúsculas, pontuação e espaços; um nome diferente é erro e mostra o nome cadastrado como sugestão. Com a planilha corrigida, fora do repositório: 8 projetos, 31 de 31 alunos, sem erros nem avisos.

Próxima pendência: importar os projetos no ciclo real com a planilha corrigida.

## Categorias de projetos (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Campo Categoria no projeto (cadastro, cartões, avaliação, páginas do aluno e do público, relatórios e CSV); coluna "Categoria" na colagem "Grupo \| Nome \| Categoria"; projetos antigos em "Projetos"; filtro por categoria e posição dentro da categoria nos resultados do servidor, na prévia e para os alunos; figura e vídeo da importação atualizados | Unitários (colagem com categoria e grupo mesclado, CSV relido, posição por categoria e "Projetos" como padrão), regras nos emuladores (categoria guardada, recusa acima de 60 caracteres, painel com categoria e posição 1..n em cada categoria; 47 testes). Com a planilha real, fora do repositório: 8 projetos, 4 Jogos e 4 Sistemas, 31 alunos, sem erros. No navegador: filtro "Jogos/Sistemas" no servidor e no painel do aluno, média da categoria em "Meu projeto" |

Próxima pendência: no ciclo real, pausar para edição (se estiver aberto), reimportar a planilha com a coluna Categoria e reabrir.

## Lista do SIGAA colada (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Importar do SIGAA por cópia: selecionar a lista do meio da página Participantes, Ctrl + C e Ctrl + V no campo do cartão; placeholders explicativos nos campos de alunos e de projetos; vídeo novo com o mouse animado (seleção arrastada de "Professores" ao último aluno, cópia, colagem e confirmação); PDF e `pdfjs-dist` removidos | Unitários com texto fictício no formato copiado (dois cartões por linha, texto da foto, situação entre parênteses, rótulo e valor em células separadas, repetido, sem usuário). Com a cópia real da turma, fora do repositório: 31 de 31 alunos, total 31 conferido, e-mails, nomes e matrículas iguais ao cadastro. No navegador, com emuladores: colagem, prévia e importação de 8 alunos fictícios |

Ajuste: o vídeo de "Importar projetos" também foi regravado com o mouse animado (clique em "Grupo", seleção arrastada até a última categoria, cópia, colagem, prévia e importação), com os nomes da planilha borrados e alunos fictícios no AvaliaIF.

## Visão do aluno reformulada (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| "Visão do aluno" e "Prévia ilustrativa" unidas numa aba com as etapas Avaliação, Resultados publicados e Prévia dos resultados; telas do aluno extraídas para componentes compartilhados com o site do aluno; moldura com a barra do aluno e navegação interna (início, ciclo, avaliação somente leitura, resultados); modo Celular por iframe de 390 px; opções da prévia e etapa na URL; resumo do servidor recolhido; `/previa` redireciona | Unitários (`resultsForStudent`: autor, maiúsculas, quem não integra projeto, aluno em dois projetos, painel só no modo aberto). No navegador, com emuladores: texto da página real do aluno e da Visão do aluno idêntico em "Meu projeto" (3.655 caracteres) e "Todos os projetos" (2.071); formulário sem envio; trilha navegando dentro da moldura; prévia com abas no modo aberto; iframe com o layout de celular; páginas do aluno inalteradas |

## Vídeos da Visão do aluno e visibilidade padrão (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Dois vídeos com o mouse animado na aba Visão do aluno, recolhidos conforme a etapa: "como o aluno avalia" (35 s: ciclo, Avaliar, nota por critério, feedback e envio) e "como o aluno confere os resultados" (36 s: Meu projeto, gráficos, comentários, Todos os projetos, categoria, tabela e comparação). Gravados no site do aluno, com as mesmas telas da Visão do aluno, porque a visão do servidor é somente leitura. Ciclos novos sem modelo começam com a visibilidade "Aberto à turma" | No navegador, com emuladores e contas fictícias: avaliação enviada por um aluno e resultados publicados conferidos por outro; ciclo novo com a visibilidade "Aberto à turma" já selecionada. Testes de regras ajustados para fixar o modo comparativo onde ele é o assunto do teste |

Ajuste: os vídeos saíram da aba do servidor e foram para a página do ciclo do aluno (que também aparece na Visão do aluno). Abaixo de "Orientações", o cartão "Como avaliar" traz cinco passos ajustados às regras do ciclo (autoavaliação, comentários obrigatórios, edição até o prazo) e o vídeo recolhido; o cartão fica aberto enquanto há avaliações pendentes e recolhido depois. Em "Resultados da avaliação", os passos para conferir os resultados mudam conforme a visibilidade (só "Aberto à turma" cita "Todos os projetos") e vêm com o vídeo. Verificado no navegador, com emuladores e aluno fictício, no computador e no celular (375 px, sem rolagem lateral). A versão publicada do cartão foi conferida só no código.

## Início do servidor revisado (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| "Como funciona" reescrito com o fluxo atual (turma e co-servidores, alunos pelo SIGAA, ciclo e projetos pela planilha com categoria, prévia e QR Codes, pendências, resultados por categoria e republicação); vídeo de 27 s com o mouse animado criando a turma, preenchendo os dados e adicionando um colega em Dados da turma; aviso de e-mail inválido do colega só ao sair do campo | No navegador, com emuladores e dados fictícios: criação da turma, endereço `/dados`, inclusão do colega e mensagem de confirmação; digitação parcial sem aviso de erro; typecheck e build |

## Endereços limpos e abas na URL (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Rotas sem `#`, abas da turma, do ciclo e dos resultados do aluno no caminho, filtros na query string, Visão do aluno guardada no navegador, volta ao mesmo endereço (com filtros) após o login, links e QR Codes antigos convertidos, 404.html para o GitHub Pages | No navegador, com emuladores: F5 em aba e com filtro, Voltar/Avançar entre abas, aba inexistente redirecionada, link com `#/` convertido, login devolvendo `…/resultados?categoria=Sistemas`. Build servido como no GitHub Pages: caminho profundo (status 404) abre o app, e o QR Code antigo vai à votação após o login |


## Teste de intrusão: e-mails no documento do ciclo (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Rodada de pentest registrada em [SEGURANCA](SEGURANCA.md). Achado SEG-01 (média): `lastSubmission` e `lastWaiver` do ciclo guardavam ids `projeto__e-mail`, lidos por toda a turma e, com votação aberta, por qualquer aluno IFSC. Agora guardam o projeto e o id da auditoria; as regras reconstroem o id da avaliação com o e-mail do token. O servidor limpa ciclos antigos ao abrir a página do ciclo | Teste com marcador falhando nas regras antigas e passando nas novas; regras nos emuladores (50 testes), unitários, typecheck e build. Sondagens com dois servidores, co-servidor, aluno removido e visitante: 13 acessos negados como esperado. No navegador, com emuladores: ciclo com valores antigos limpo ao abrir, contadores intactos |

Próxima pendência: publicar as regras (`npx firebase deploy --only firestore`) e conferir no console os itens listados em "Lacunas residuais" de SEGURANCA.

## Teste de intrusão: auditoria vinculada à transição (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Segunda rodada de pentest registrada em [SEGURANCA](SEGURANCA.md). Achado SEG-02 (baixa): dono ou co-servidor gravava em `auditLogs` registros avulsos, como uma revogação que não aconteceu. Agora todo registro exige que o ciclo aponte para ele na mesma escrita (`lastAuditId` ou `lastWaiver`); `evaluation.moderate`, sem uso, saiu da lista | Teste com marcador falhando nas regras antigas e passando nas novas; regras nos emuladores (52 testes), unitários (46), typecheck e build. Sondagens: 16 acessos indevidos negados, entre eles servidor de outra turma, co-servidor removido, versão substituída e escritas de aluno em perfil, matrícula e auditoria |

Próxima pendência: decidir se a moderação de comentários precisa de histórico auditado (RN31) e publicar as regras com SEG-01 e SEG-02.

## Dependências e actions endurecidas (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| `overrides` do npm força `@grpc/grpc-js` 1.14.7 no `@firebase/firestore` (que fixava ~1.9.0, afetada por GHSA-m9gg-hp2v-232j e GHSA-f596-whhp-79r4), sem rebaixar o `firebase`; `npm audit fix` sem `--force` nas ferramentas; actions dos workflows fixadas por SHA da versão maior em uso. Quadro "Acompanhamento das lacunas" em [SEGURANCA](SEGURANCA.md) | `npm audit --omit=dev` sem vulnerabilidades; `npm ls` só com grpc-js 1.14.7; typecheck, unitários (46), regras nos emuladores (52, com o SDK do Firestore usando o grpc-js novo) e build; CI do PR com as actions fixadas |

Próxima pendência: auditar a moderação de comentários (lacuna aberta em SEGURANCA).

## Moderação com histórico (01/12/2026)

| Entrega | Verificação |
| --- | --- |
| Cada moderação de comentário grava um registro `evaluation.moderate` na auditoria, na mesma escrita, com o que ficou oculto e o motivo; `moderation/{evalId}` guarda `auditId`. As regras recusam moderação sem registro, registro sem moderação e registro de outra avaliação. O histórico da aba Publicação mostra "Comentário moderado". Fecha a lacuna aberta na segunda rodada de [SEGURANCA](SEGURANCA.md) | Teste falhando antes (gravação direta aceita) e passando depois: duas moderações deixam dois registros, gravação direta e vínculo forjado recusados, aluno e servidor de outra turma recusados; regras (53), unitários (46), typecheck e build. No navegador, com emuladores: moderação na aba Avaliações e registro "Pontos positivos ocultos. Motivo: …" no histórico |

Próxima pendência: publicar as regras e conferir o console (itens abertos em "Acompanhamento das lacunas" de SEGURANCA).

## Console conferido (02/12/2026)

| Entrega | Verificação |
| --- | --- |
| Conferência do Firebase e do Google Cloud registrada no quadro de lacunas de [SEGURANCA](SEGURANCA.md): só Google como provedor, proteção contra enumeração ligada, domínios autorizados revisados e API key restrita ao GitHub Pages e ao domínio de login, com 3 APIs (Identity Toolkit, Token Service e Cloud Firestore) | Lida no console: provedores, ações do usuário e domínios. Lista de credenciais mostrando "Referenciadores HTTP, 3 APIs" depois de salvar. Login real no site com a conta institucional confirmado pelo responsável em 02/12/2026, já com a chave restrita |

Próxima pendência: publicar as regras (`npx firebase deploy --only firestore`) e homologar o ciclo completo com contas reais.

## Terceira rodada de pentest (02/12/2026)

| Entrega | Verificação |
| --- | --- |
| Rodada registrada em [SEGURANCA](SEGURANCA.md), sem achados. Teste novo da proteção do CSV contra fórmulas (`tests/unit/exporters.test.ts`, com `csvCell` exportado). Co-servidor ampliando `audienceEmails` registrado como pista dentro do modelo de confiança | Sondagens nos emuladores: forjamentos da moderação auditada, moderação com ciclo aberto e por outro servidor, e isolamento entre turmas com e-mails distintos, todos negados. O teste do CSV falha com a proteção retirada e passa com ela. Unitários (48), regras (53), typecheck e build |

Próxima pendência: publicar as regras e homologar o ciclo completo com contas reais.

## Cores das turmas e modais (02/12/2026)

| Entrega | Verificação |
| --- | --- |
| Cor da turma com 12 opções no estilo do Google Agenda, escolhida em "Nova turma" e em "Dados da turma"; Branco é o padrão e mantém a aparência anterior, inclusive nas turmas antigas, sem migração; as outras cores marcam o cartão em "Minhas turmas" e o cabeçalho da turma; a duplicação copia a cor | Testes de regras (55 de 55): cor padrão, ids fora da paleta recusados, co-servidor troca, aluno não, turma sem o campo editável e arquivável, cópia com a mesma cor. Unitários: padrão, unicidade da paleta, lista das regras igual à paleta. No navegador, com emuladores: criação com Pavão pelo teclado (setas), troca para Uva em Dados da turma, cartão e cabeçalho coloridos, turma Branco inalterada, 375 px sem rolagem lateral |
| Modais fecham ao clicar no fundo; com conteúdo digitado, o fundo e o Esc pedem confirmação; durante uma gravação, não fecham | No navegador: formulário vazio fecha com clique e com toque em 375 px; com nome digitado, o fundo e o Esc pedem confirmação e mantêm o texto; clique dentro e seleção arrastada para fora não fecham |

Regras publicadas em 02/12/2026, antes do merge, porque o front-end passa a enviar `color` ao criar e editar turmas.

Próxima pendência: homologar o ciclo completo com contas reais.

## Quarta rodada de pentest (02/12/2026)

| Entrega | Verificação |
| --- | --- |
| Rodada registrada em [SEGURANCA](SEGURANCA.md), sem achados. Foco no que mudou desde a terceira rodada (cor das turmas e modais) e nas superfícies compartilhadas menos escaneadas. Teste de regressão novo que estende a conferência de `@` da decisão de 01/12 ao panorama (`overview`) e à cópia pública dos projetos (`publicProjects`), além do ciclo e do `board` já cobertos | Sondagens nos emuladores: vetores de burla do campo `color` (id fora da paleta, tipos inesperados, co-servidor embutindo `status`/`editorEmails`), e-mail de aluno em `overview`/`publicProjects` e isolamento entre turmas com e-mails distintos, todos negados ou limpos. A pista do e-mail dentro de comentário de texto livre foi descartada. `test:rules` (56), `test:unit` (53), typecheck, build e `npm audit --omit=dev` (0) verdes |

Próxima pendência: homologar o ciclo completo com contas reais.

## Integrantes na tela de avaliação (02/12/2026)

| Entrega | Verificação |
| --- | --- |
| A tela de avaliação mostra "Integrantes: …" abaixo da equipe e da categoria, para o aluno da turma, a visão do aluno do servidor e o público geral. `publicProjects` passa a levar `memberNames` (até 20, nas regras), sem as entradas em que o projeto guardou o e-mail no lugar do nome. Decisão registrada em [DECISIONS](DECISIONS.md) | `test:rules` (57 de 57), com dois testes: a cópia pública traz os nomes da equipe e descarta um e-mail guardado como nome, sem nenhum `@`. `test:unit` (53) e typecheck. No navegador, com emuladores: aluno da turma no computador e aluno de fora (público geral) em 375 px veem os seis nomes, sem rolagem lateral |

| As listas de projetos do ciclo (aluno da turma e público geral) também mostram "Integrantes: …" abaixo da equipe e da categoria; projeto sem equipe deixa de exibir "· Projetos" com o ponto sobrando | Typecheck. No navegador, com emuladores: lista da turma no computador e lista do público geral em 375 px com os nomes de cada projeto, projeto sem equipe só com a categoria, sem rolagem lateral |
| Os cartões das duas listas seguem um só layout, decidido pela largura da lista (consulta de contêiner, a partir de 42rem), e não pelo tamanho do texto: todos com selo e botão à direita, ou todos empilhados. Antes, um cartão com nomes longos descia sozinho para a linha de baixo | No navegador, com emuladores e um projeto de nomes longos: lista de 1120 px e 728 px com os 5 cartões lado a lado (o texto longo quebra na própria coluna); 668 px e 343 px com os 5 empilhados; sem rolagem lateral. Typecheck |

Ciclos já abertos só passam a mostrar os nomes ao público geral depois de uma reabertura, porque a cópia pública é gravada nesse momento. Regras publicadas antes do merge, porque o front-end passa a enviar `memberNames` na cópia pública.

Próxima pendência: homologar o ciclo completo com contas reais.

## Vídeos regravados, com versão de celular (02/12/2026)

| Entrega | Verificação |
| --- | --- |
| Protocolo dos vídeos em [VIDEOS](VIDEOS.md). Os cinco vídeos de ajuda (criar turma, importar do SIGAA, importar projetos da planilha, avaliar e conferir os resultados) foram regravados com a interface atual, por scripts versionados em `scripts/videos/`: configuração (`videos.json`), roteiros com legendas, captura automática do AvaliaIF nos emuladores (`npm run videos:capturar`) e montagem com mouse animado, toque, atalhos, transições e cartões (`npm run videos:montar`) | Captura das duas versões nos emuladores com o seed e alunos fictícios. Folhas de contato de cada vídeo conferidas: legendas, ponto do clique e do toque, cartões. Telas do SIGAA e da planilha conferidas uma a uma, sem nome, foto, matrícula, usuário ou e-mail legível |
| Cada vídeo tem versão de computador (1920 × 1200) e de celular (780 × 1490, layout de celular com toque). O componente `HelpVideo` troca para a versão de celular abaixo de 640 px. No SIGAA e na planilha, o celular mostra a tela do computador ampliada, e a parte do AvaliaIF volta ao layout de celular | No navegador: em 1280 px a página carrega `*-computador.mp4`; em 375 px, `*-celular.mp4`, sem rolagem lateral. Typecheck, testes e build |
| No celular, as prévias de importação (alunos do SIGAA e projetos da planilha) viram uma lista empilhada: nome e e-mail do aluno, ou projeto, equipe, categoria e integrantes, com o selo da ação ao lado. A tabela continua a partir de 640 px. Antes, a coluna dos nomes ficava espremida e quebrava palavra por palavra. Vídeos `sigaa-participantes` e `projetos-planilha` regravados | Capturas nos emuladores em 390 px e 1280 px: lista no celular, tabela no computador. Typecheck, testes e build |

Próxima pendência: homologar o ciclo completo com contas reais.

## Pentest atualizado para ameaças de 2026 (03/12/2026)

| Entrega | Verificação |
| --- | --- |
| Pesquisa sobre o alerta da NSA de 02/12/2026 (criptografia pós-quântica), ataques com IA, cadeia de suprimentos e novidades do Firebase, resumida em "Panorama de ameaças" de [SEGURANCA](SEGURANCA.md). O [prompt de pentest](prompts/PENTEST.md) passa a usar a OWASP Top 10 de 2025 e a cobrir cadeia de suprimentos e GitHub Actions, arquivos que instruem agentes de IA, transporte e criptografia, agregações e regras que falham abertas, CSP com Trusted Types, login por popup e o bundle publicado | Leitura das fontes e das notas da pesquisa; conferência do repositório com `npm audit signatures`, `npm query` de scripts de instalação, `npm ls` de pacotes RSC, busca de caracteres invisíveis e de sourcemaps no build |
| `scripts/seguranca/tls-pq.mjs`: confere, só com handshakes, troca de chaves `X25519MLKEM768`, versões de TLS e chave do certificado dos hosts do app | Rodado em 03/12/2026: os oito hosts negociam `X25519MLKEM768`; `github.com`, de controle, falha como esperado |
| Workflows: `pages: write` e `id-token: write` saem do job `build` (que roda `npm ci`) e ficam só no `deploy`; contexto do GitHub passado por `env:` em vez de interpolado em `run:` | `zizmor` 1.33.1: 5 achados altos antes, nenhum depois. CI do PR; o deploy se confirma no primeiro push na `main` |

| Actions dos workflows atualizadas para as versões que rodam em Node 24, ainda fixadas por SHA com a versão em comentário: `setup-node` v7.2.0, `setup-java` v6.3.0, `configure-pages` v6.0.0, `upload-pages-artifact` v5.0.0 (que usa `upload-artifact` v7) e `deploy-pages` v5.0.1. O GitHub avisava que as anteriores visavam o Node 20, em descontinuação | Notas de versão conferidas: o cache automático do `setup-node` v5+ não muda nada aqui, que já usa `cache: npm`; o `upload-pages-artifact` v4+ ignora arquivos ocultos, e `frontend/dist` não tem nenhum. `zizmor` sem achados; CI do PR e deploy do Pages na `main` sem o aviso de Node 20 |

Próxima pendência: homologar o ciclo completo com contas reais; na próxima rodada de pentest, executar as frentes novas do prompt.

## Quinta rodada de pentest (03/12/2026)

| Entrega | Verificação |
| --- | --- |
| Rodada registrada em [SEGURANCA](SEGURANCA.md), a primeira com o prompt atualizado. **SEG-03 (média):** `projects`, lido por toda a turma, entregava os e-mails de todos os colegas. Agora só o servidor lê `projects`; a turma lê a cópia sem e-mails (`publicProjects`, gravada em toda abertura) e o aluno lê o próprio retrato em `participants` para saber qual é o seu projeto. A página do ciclo do servidor cria as cópias que faltam em ciclos já abertos | Sonda: o aluno 01 obtinha 29 e-mails de colegas. Teste novo falhando nas regras antigas (`Expected request to fail`) e passando nas novas, com painel sem `@`, retrato alheio negado, aluno removido e visitante negados e cópias criadas uma vez. No navegador, com emuladores e seed: painel do aluno, avaliação e "Visão do aluno" com "Seu projeto" na equipe certa, sem erros no console |
| **SEG-04 (baixa, impacto operacional alto):** um ciclo com uns 10 projetos ou mais não abria, porque cada lote de atribuições lia projetos demais nas regras (limite de 20 acessos por lote). `chunkByKey` limita os lotes a 4 projetos distintos na abertura, na reabertura e na cópia dos projetos | Sonda: 8 projetos abriam e 11 falhavam; 10 equipes de 3 e 15 de 2 falhavam. Teste novo falhando com o agrupamento desligado e passando com ele: 15 equipes abrem (420 atribuições) e reabrem com um 16º projeto (450). Unitários do agrupamento |
| Frentes novas do prompt sem achados: agregações `count()` negadas em nove consultas, regras sem padrão permissivo, cadeia de suprimentos, CI (zizmor), arquivos de agentes, transporte e bundle | `test:unit` (55), `test:rules` (60), typecheck, build, `npm audit --omit=dev` (0), `npm audit signatures`, `tls-pq.mjs` |

Regras publicadas antes do merge, porque o painel do aluno passa a ler `publicProjects` e `participants`. Depois da publicação, abrir como servidor a página de cada ciclo já aberto para criar as cópias dos projetos.

Próxima pendência: homologar o ciclo completo com contas reais.

## Sexta rodada de pentest (03/12/2026)

| Entrega | Verificação |
| --- | --- |
| Rodada registrada em [SEGURANCA](SEGURANCA.md), sobre o código do SEG-03 e do SEG-04 e superfícies vizinhas. **SEG-05 (baixa):** aluno de fora com `__` no e-mail não votava como público geral, porque a regra do voto dividia o id em exatamente três partes. A regra passa a reconstruir o id esperado com o e-mail do token. O prompt ganhou os itens "lotes que leem um documento por item" e "ids compostos com e-mail", e o aviso sobre emuladores presos no Windows | Teste novo falhando nas regras antigas (`evaluation error at L748`) e passando nas novas, com ids forjados recusados. Sondas negadas: cópias criadas por papel indevido, com campo extra ou sobrescritas com o ciclo aberto; visitante depois de desligar a votação. Publicação com 15 projetos concluída. `test:unit` (55), `test:rules` (61), typecheck e build |

Regras publicadas antes do merge.

Próxima pendência: homologar o ciclo completo com contas reais.

## Consoles conferidos e GitHub endurecido (03/12/2026)

| Entrega | Verificação |
| --- | --- |
| Conferência dos itens que só o console mostra, registrada em [SEGURANCA](SEGURANCA.md#acompanhamento-das-lacunas). Firebase e Google Cloud já estavam restritos; `localhost` saiu dos domínios autorizados. No GitHub: só actions `actions/*` fixadas por SHA, aprovação de todo colaborador externo em fork, ruleset da `main` com PR e checks obrigatórios, Dependabot, secret scanning com push protection e reporte privado ligados | Leitura das telas no navegador; configurações do GitHub relidas pela API (`actions/permissions`, `selected-actions`, `fork-pr-contributor-approval`, `rulesets`, `security_and_analysis`). Este PR foi o primeiro a passar pelo ruleset |

Próxima pendência: homologar o ciclo completo com contas reais.

## Sétima rodada de pentest (03/12/2026)

| Entrega | Verificação |
| --- | --- |
| Rodada registrada em [SEGURANCA](SEGURANCA.md), nas superfícies menos cobertas: agregações `count()`, co-servidor imposto, valores numéricos extremos, público depois da publicação e nota do servidor. **SEG-06 (baixa):** a nota do servidor mudava depois da publicação, sem auditoria, e o relatório lia o valor novo. A regra passa a aceitar a nota só com o ciclo aberto, em edição ou encerrado; a correção depois da publicação passa pela revogação justificada. A aba Resultados desabilita o campo | Teste novo falhando nas regras antigas e passando nas novas. Sondas negadas: contagens fora do que cada papel lista, `NaN` e `Infinity`, visitante lendo a publicação, aluno trocando o papel. No navegador, com os emuladores e o seed, o ciclo publicado mostra os campos desabilitados. `test:unit` (55), `test:rules` (62), typecheck e build |

Regras publicadas antes do merge.

Próxima pendência: homologar o ciclo completo com contas reais.

## Pentest confere os consoles pelo Chrome (03/12/2026)

| Entrega | Verificação |
| --- | --- |
| O [prompt de pentest](prompts/PENTEST.md) ganhou o passo 6, "Confira os consoles pelo Chrome". Ele lista o que conferir no Firebase, no Google Cloud e no GitHub, o que pode mudar com o "sim" do responsável e o que nunca muda. A conferência pelo navegador entra como exceção à regra "Só emuladores", sem abrir dados de produção. O comando `/pentest` passa a ir do passo 0 ao 8 | Revisão do texto contra a auditoria dos consoles feita no mesmo dia |

Próxima pendência: homologar o ciclo completo com contas reais.

## Oitava rodada de pentest (03/12/2026)

| Entrega | Verificação |
| --- | --- |
| [SEG-07](SEGURANCA.md#seg-07): com votos do público geral, um recorte abaixo do mínimo de divulgação era reconstruído subtraindo o outro recorte do resultado principal. Agora todos os recortes do projeto ficam retidos juntos. Sondas negadas em modelos de avaliação e perfis; consoles conferidos pelo Chrome, sem mudança na configuração | Teste novo falhou antes da correção e passa depois; `test:unit` 58, `test:rules` 62, typecheck e build verdes |

Próxima pendência: homologar o ciclo completo com contas reais.

## Melhorias recomendadas pelas rodadas de pentest (03/12/2026)

| Entrega | Verificação |
| --- | --- |
| CSP por `<meta http-equiv>` no build (`frontend/vite.config.ts`) | Build com os emuladores: login, resultados com filtro por público e PDF sem violações no console; meta presente no `index.html` e no `404.html` |
| Co-servidor deixa a turma sozinho ("Deixar a turma") | `test:rules`: só o próprio e-mail sai; trocar a lista, retirar outro, mudar outro campo junto e voltar sozinho são recusados |
| Nota do servidor guarda quem gravou, conferido pelas regras; a aba Resultados mostra e-mail e data | `test:rules`: autor ausente, de outro servidor ou com e-mail diferente do token é recusado |
| Turma fictícia (`npm run seed`) com votos do público geral: um voto de fora no projeto p1 e três no p2 | Seed nos emuladores; no navegador, o filtro "Turma" do p1 mostra a distribuição e os comentários retidos ([SEG-07](SEGURANCA.md#seg-07)) |
| `.github/dependabot.yml` com espera de 7 dias | `zizmor .github` sem achados |
| 19 alertas do Dependabot (`tar`, `minimatch`, `uuid`) registrados como risco aceito | Só no `firebase-tools`; o `tar` só no deploy do App Hosting; nenhuma versão do `firebase-tools` sai do `tar` 7 |
| Ciclos reais abertos como servidor (cópias dos projetos do SEG-03); nenhum ciclo publicado teve votos do público geral, então nenhum precisou republicar | Conferido no site, nas duas turmas |
| Decisões: App Check fora, médias por público mantidas, política de guarda dos dados | [DECISIONS](DECISIONS.md) |

Bateria: `test:unit` 58, `test:rules` 64, typecheck e build verdes.

Conferido depois da publicação: no site, com a conta real, o login pela janela do Google e as páginas do servidor funcionam sem violações de CSP no console. Conta do GitHub: apps OAuth sem uso revogados, token expirado excluído e app Render restrito a outro repositório, sem acesso ao AvaliaIF.

Próxima pendência: acompanhar os ciclos reais e repetir o `/pentest` a cada mudança relevante.

## Console sem erros em produção (04/12/2026)

| Entrega | Verificação |
| --- | --- |
| Auditoria no Chrome em produção, com a conta do servidor: turmas, abas da turma, abas do ciclo, Visão do aluno (computador e celular, três etapas). Só carregamentos diretos de caminhos profundos (404 do Pages) e o login por popup (avisos de COOP) geravam mensagens | `performance` da página: 404 em `/avaliaif/servidor` e no iframe `tela-do-aluno`; navegação por cliques sem erros |
| `entrar.html`, `servidor.html` e `aluno.html` no build; QR Codes, links de votação e iframe do celular via `?rota=` (`frontend/src/routing.ts`) | `routing.test.ts` (ida e volta, destinos externos recusados); build servido como no Pages: `/avaliaif/entrar` e `/avaliaif/servidor` com 200, `?rota=/aluno/publico/…` leva ao login guardando o destino, `?rota=//outro-site` fica no site |
| Login pelo botão do Google Identity Services com `VITE_GOOGLE_CLIENT_ID`; popup do Firebase como reserva | Build local com o Client ID: botão renderizado sob a CSP, sem erros na página |

Bateria: `test:unit` 61, typecheck e build verdes.

Ativação (04/12/2026): variável `VITE_GOOGLE_CLIENT_ID` criada no repositório, origem `https://leobravoe.github.io` adicionada às origens JavaScript do Client ID Web no Google Cloud e site republicado. Em produção: `/entrar`, `/servidor` e `/aluno` com 200, Client ID presente no bundle e iframe do modo celular com 200 mostrando a tela do aluno.

Service worker contra o 404 no F5 (`frontend/public/sw.js`), depois de pesquisa na web (o Pages não reescreve rotas; o `404.html` sempre responde 404). Verificação: build servido como no Pages, num Chrome via Playwright: depois da primeira visita, caminho profundo, F5 e link de votação respondem 200 pelo worker, sem mensagens no console; arquivo inexistente com extensão continua 404.

Próxima pendência: o responsável sai e entra pelo botão do Google em produção e confere que o console fica sem avisos de Cross-Origin-Opener-Policy.

## Console e Issues sem mensagens: regra e auditoria (04/12/2026)

| Entrega | Verificação |
| --- | --- |
| Campos sem `id` nem `name` corrigidos: `Input`, `Select`, `Textarea` e `Checkbox` geram id com `useId`; `ScoreInput`, campos de arquivo (alunos e projetos) e seleção da Participação ganharam `id`/`name` | `form-fields.test.ts` acusava 9 pontos antes da correção e passa depois |
| Issue `DocumentCookie` do Firebase eliminada (`config/firebaseDefaults.ts`) | Auditoria antes: 178 issues de campo + 1 `DocumentCookie`; depois: nenhuma |
| CSP do build `--mode emulators` passa a liberar os emuladores (`loadEnv` no `vite.config.ts`); o build de produção continua sem eles | `connect-src` conferido nos dois builds |
| Regra 7 no [AGENTS](../AGENTS.md), teste estático `form-fields.test.ts` no CI e `npm run auditar:console` (`scripts/console/auditar.mjs`): issues do Chrome pelo protocolo DevTools, console, HTTP 4xx/5xx e campos sem `id`/`name`, como servidor, aluno da turma e aluno de fora | Emuladores + seed: zero achados no `dev:emulators` e no build de produção servido como no Pages |

Bateria: `test:unit` 62, typecheck e build verdes.

Conferido depois da publicação, num Chrome via Playwright: páginas públicas com 200, sem campos sem `id`/`name` e sem mensagens no console. Sobra a issue `DocumentCookie` do script do botão do Google, aceita como exceção ([DECISIONS](DECISIONS.md)).

Próxima pendência: rodar `npm run auditar:console` a cada mudança no front-end e conferir à mão os botões que gravam, que a varredura pula.

## Rodapé nas páginas com login (04/12/2026)

| Entrega | Verificação |
| --- | --- |
| Rodapé no `Shell` (todas as páginas com login; a "Tela do aluno" em iframe fica sem): marca, "Avaliação de projetos acadêmicos entre pares · IFSC", "Privacidade e dados" e versão com commit curto (`__APP_VERSION__`/`__APP_COMMIT__` no `vite.config.ts`) | No navegador, como servidor e aluno, em 375 px e no computador: fixo no fim da tela em página curta, empilhado no celular, abaixo da barra de envio da avaliação, `no-print` |
| Modal "Privacidade e dados" com o resumo da política de guarda | Aberto e fechado no navegador; sem campos de formulário |

Bateria: `test:unit` 62, typecheck, build e `auditar:console` (servidor 15 páginas, aluno 7, aluno de fora 2) sem achados.

Próxima pendência: ajustar o texto do modal de privacidade quando houver norma do IFSC sobre a LGPD.

## Atualização de dependências e ambiente (04/12/2026)

| Entrega | Verificação |
| --- | --- |
| CI e Pages passam ao Node 26 (LTS ativo desde 28/10/2026) e os emuladores do CI ao Java 25 (LTS); `@types/node` 26.6.11 nos testes. `websocket-driver` 0.8.3 (correção de duas falhas altas, via `npm audit fix`). As dependências diretas já estavam na versão mais nova publicada há pelo menos 7 dias, a espera do Dependabot | `npm ci`, typecheck, `test:unit` (62), `test:rules` (64, com Java 25) e build locais; CI do PR. Datas de publicação conferidas no registro do npm |
| Ficaram de fora, por falta de tempo de uso: `firebase-tools` 15.38.x, `lucide-react` > 1.84, `recharts` > 3.11.3, `vite` 8.4.1 e `@vitejs/plugin-react` 6.3.1 (todas com menos de 7 dias). As falhas restantes do `firebase-tools` (`tar`, `glob`, `minimatch`, `uuid`, `@opentelemetry/core`) só se resolvem com versões maiores que ele não aceita; o `tar` 8 saiu em 28/11/2026 e teve dez versões em seis dias | `npm audit`: 15 restantes, todas sob `firebase-tools`, fora do site publicado; `npm audit --omit=dev` sem vulnerabilidades |

Próxima pendência: a partir de 11/12/2026, aceitar o PR semanal do Dependabot com `firebase-tools`, `vite` e os demais; conferir se alguma versão do `firebase-tools` passa a aceitar o `tar` 8.

## Scripts de instalação negados (04/12/2026)

| Entrega | Verificação |
| --- | --- |
| `allowScripts` no `package.json` nega os scripts de instalação de `core-js`, `protobufjs`, `re2` e `@firebase/util`; `.npmrc` com `strict-allow-scripts=true`; `engines` exige npm 11.20. Ferramentas locais atualizadas pelo winget (Node 26.13.1, JDK 25.0.5.1 como `JAVA_HOME`, Git 2.56.1, GitHub CLI 2.106.0, FFmpeg 9.1, Python 3.13.17 e 3.14.10), respeitando a espera de 7 dias | Antes: `npm ci` com npm 11.20 ainda rodava o script do `re2` (binário baixado de novo). Depois: `npm install-scripts ls` sem pendências, binário ausente, typecheck, `test:unit` (62), `test:rules` (64) e build verdes; CI do PR |

Próxima pendência: revisar cada pacote com script que o `npm ci` acusar nos PRs do Dependabot.

## Pedidos de inclusão e liberação por projeto (04/12/2026)

| Entrega | Verificação |
| --- | --- |
| **Liberação por projeto:** opção "Liberação das avaliações" no ciclo (todos na abertura, padrão, ou por projeto). No modo por projeto, a aba Projetos tem o painel de liberação (Liberar, Bloquear, Liberar todos), com auditoria `project.release`, `project.unrelease` e `cycle.releaseAll`. O aluno e o público geral veem "Aguardando apresentação", e a tela se atualiza sozinha (um ouvinte só no documento do ciclo, só nesse modo) | 9 testes de regras: avaliação, rascunho e voto recusados antes da liberação, inclusive montados à mão; aluno e outro servidor não liberam; liberação sem auditoria, com dois projetos, de projeto inexistente, com horário forjado ou auditoria trocada recusada; bloquear preserva envios e rascunhos; "Liberar todos" de mão única; ciclo sem `@`; ciclos antigos liberam tudo. No navegador: liberação no emulador aparece na tela do aluno sem recarregar; formulário bloqueado no projeto não liberado |
| **Diretório e pedidos de inclusão:** "Pedidos de inclusão" em Dados da turma deixa a turma em `classDirectory` (cópia conferida campo a campo, sem e-mail de aluno). O aluno procura em "Encontrar turmas" (`/aluno/encontrar-turmas`), pede com mensagem opcional e cancela; o servidor aceita (matrícula criada ou reativada na mesma escrita) ou recusa, um a um ou em lote, na aba Pedidos; "Minhas turmas" mostra os pedidos pendentes de cada turma | 9 testes de regras: pedido em nome de outro, com nome diferente do token, campos extras, já decidido, turma fora do diretório ou arquivada, membro ativo e servidor recusados; aluno não aceita o próprio pedido nem lê o dos outros; outro servidor não lê nem decide; aceite sem matrícula recusado; recusado não volta a pendente pelo aluno; aceito e removido pode pedir de novo; co-servidor decide. No navegador: pedido de fora01, aceite pelo servidor e aviso do ciclo aberto |

Bateria: `test:unit` 63, `test:rules` 82, typecheck, build e `auditar:console` (servidor 25 páginas, aluno 11, aluno de fora 5) sem achados. O seed traz a turma visível, dois pedidos pendentes e o ciclo "Feira de projetos" com liberação por projeto.

Próxima pendência: rodar o `/pentest` sobre `classDirectory` e `joinRequests`, a primeira coleção que um aluno grava fora das turmas em que está.

## Nona rodada de pentest (04/12/2026)

| Entrega | Verificação |
| --- | --- |
| [Rodada de 04/12/2026](SEGURANCA.md#rodada-de-04122026) sobre o diretório de turmas, os pedidos de inclusão e a liberação por projeto: nenhum achado. 64 sondas negadas ou aceitas como previsto, inclusive `count()` e consultas de grupo, autoaprovação, auditoria forjada e aceite de 240 pedidos de uma vez (sem estourar o limite de acessos das regras) | Teste novo de aceite de 30 pedidos num lote e asserções de contagem e consulta de grupo; `test:unit` 63, `test:rules` 83, typecheck e build verdes; `npm audit --omit=dev`, assinaturas e `zizmor` sem achados |

Próxima pendência: conferir pelo Chrome os consoles do Firebase e do Google Cloud, que ficaram de fora desta rodada, e dispensar o alerta do Dependabot do `glob` no `firebase-tools`.

## Proteção da cota do Spark (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| **Limites nas regras:** avaliação com `writes` (rascunhos até 40, total 50), voto público até a revisão 20, pedido de inclusão com `asks` até 10 por turma, perfil regravado no máximo a cada 10 min (o navegador espera 60). Documentos antigos sem os campos continuam editáveis | `tests/security/cota.test.ts` (7 testes): teto de rascunhos com espaço para enviar, teto total, contador omitido, repetido, pulado ou adiantado recusado, avaliação antiga sem o campo, voto público, perfil em sequência, laço de cancelar e pedir. Testes antigos ajustados para gravar `writes` e `asks` |
| **Cota esgotada:** aviso geral no topo (`QuotaNotice` no `Shell`), com a hora local da renovação e texto para servidor e aluno; some com a primeira gravação confirmada. Envio não confirmado marcado na cópia local: "Enviar agora" no formulário e "Envio não concluído" no painel | `quota.test.ts`: meia-noite do Pacífico com e sem horário de verão e nas duas trocas de 2026. No navegador (emuladores, aluno07): aviso com "05:00", selo no painel, "Enviar agora" desabilitado com critérios faltando e, completo, enviado; cópia local e aviso limpos |
| **Cache de leituras em memória** (`services/readCache.ts`, `services/cachedReads.ts`): painel e formulário do aluno, início do aluno, resultados publicados, votação pública, Encontrar turmas, lista de turmas e modelos do servidor. `reload()` e `useAction` esvaziam o cache; troca de conta também | `quota.test.ts` (reaproveita, expira, esvazia, não guarda falha). No navegador: editar e reenviar uma avaliação volta ao painel com o estado novo |

Contagens: os pontos que só precisavam do total já usavam `getCountFromServer` (pedidos pendentes); as demais listagens usam os documentos, não só a quantidade.

Bateria: `test:unit` 68, `test:rules` 89, typecheck, build, seed e `auditar:console` (servidor 25 páginas, aluno 10, aluno de fora 3) sem achados.

Próxima pendência: no modo de liberação por projeto, cada envio regrava o documento do ciclo e cada aluno com a tela aberta paga uma leitura por envio da turma (com 30 alunos e 120 envios, até cerca de 3.600 leituras numa apresentação). Separar a liberação num documento próprio, ouvido no lugar do ciclo, eliminaria esse custo.

## F5 depois de uma publicação (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| O service worker busca a raiz com `cache: 'no-cache'`. O Pages manda guardar o HTML por 10 minutos (`max-age=600`), e o F5 numa página profunda logo depois da publicação do PR #36 recebia o `index` antigo, que pedia módulos já apagados (404 em `CyclePage`, `EvaluatePage` e outros) | Build servido como no Pages (HTML com `max-age=600` e 404.html), num Chrome via Playwright: versão A publicada, página profunda visitada, troca para a versão B e F5. Worker antigo: continuou no `index` de A. Worker novo: carregou o `index` de B, sem 404 |
| Aba aberta antes de uma publicação: ao abrir uma página ainda não carregada, uma falha de módulo (`vite:preloadError`) recarrega a página uma vez; uma segunda falha em menos de um minuto deixa o erro aparecer, sem laço | Conferido no build que as importações dinâmicas passam pelo auxiliar que dispara o evento; o caminho completo depende de uma publicação real |

Bateria: `test:unit` 68, typecheck, build e `auditar:console` sem achados.

Verificado em 06/12/2026, logo depois da publicação do PR #39: F5 na página de um ciclo real carregou a versão nova (`d2f2a38`), sem mensagens no console nem recursos com erro.

## Menos releituras no envio (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| O envio não relê o formulário antes de voltar ao painel; o rascunho relê mantendo o cache (`useAsync().refresh`) | Log de depuração do SDK no navegador (aluno14, emuladores): abrir o formulário vindo do painel, 5 leituras; salvar a edição e voltar ao painel, 8 (3 da operação, 5 do painel). Envio completo: 13 leituras, contra 51 sem cache e 40 com o cache do #36 |
| `useAction().run(..., { invalidate })` e `invalidateReads(prefixos)`: a ação diz o que mudou e só essas chaves saem do cache. A avaliação da turma passa `[]`; o voto do público geral, a chave da votação do ciclo. Sem a opção, continua esvaziando tudo | `quota.test.ts` (descarte por prefixo); no navegador, o voto aparece na lista logo depois do envio ("1 de 5", "Avaliado") e o painel do aluno mostra a avaliação atualizada |

Bateria: `test:unit` 69, typecheck, build e `auditar:console` sem achados.

Próxima pendência: separar a liberação por projeto num documento próprio, para que os envios da turma não gerem uma leitura por aluno com a tela aberta.

## Espelho da liberação e cache do servidor (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| **Espelho `release/state`:** igual ao ciclo depois da gravação, conferido nas regras; gravado pela liberação, recolhimento, "Liberar todos", pausa, encerramento, reabertura e abertura no modo por projeto. A tela do aluno ouve o espelho em vez do ciclo e para de ouvir quando não há mais o que avaliar | 5 testes de regras: espelho igual ao ciclo, inalterado por envios, leitura da turma e do público com votação, recusa para quem está de fora, outro servidor e aluno, espelho divergente recusado (mapa, modo, situação, horário, campo extra, outro id, lote com liberação), transições regravam, modo padrão sem espelho. No navegador (emuladores, aluno07): 5 envios simulados no ciclo, 0 leitura; cada liberação, 1 leitura e o botão Avaliar aparece sozinho |
| **Cache das abas do ciclo do servidor:** listas compartilhadas por 2 minutos; turma e membros compartilhados com a página da turma; manutenção de ciclos antigos uma vez por aba; "Atualizar" relê em sequência | No navegador (prof): Participação 150 leituras na primeira abertura, Avaliações e volta à Participação 0 (antes, 150 a cada volta) |
| **Perfil e início do aluno:** perfil conferido no máximo a cada 60 min por aba, mesmo com F5; ciclos do início do aluno 2 min | `quota.test.ts` (geração do cache); typecheck |

Bateria: `test:unit` 70, `test:rules` 94, typecheck, build e `auditar:console`.

Próxima pendência: App Check com reCAPTCHA Enterprise, para dificultar leituras e gravações por scripts fora do site.

## App Check (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| reCAPTCHA Enterprise API ativada e chave Web `AvaliaIF Web (App Check)` criada no Google Cloud, restrita a `leobravoe.github.io`, sem faturamento; app Web registrado no App Check com token de 12 horas | Console: app "Registrado", projeto no Spark |
| `initializeAppCheck` com `ReCaptchaEnterpriseProvider` quando há `VITE_APP_CHECK_SITE_KEY` (variável do repositório e `pages.yml`); desligado nos emuladores; token de depuração opcional em `localhost` | typecheck, build com e sem a chave (CSP só com a chave), `auditar:console` nos emuladores |
| CSP com o reCAPTCHA e a troca de token, só com a chave | Conferida no `dist/index.html` |

Depois da publicação (PR #40), o site publicado mostrou 403 na troca do token: a API key Web não liberava a Firebase App Check API. Com ela incluída na restrição da chave, o navegador recebeu um token de 12 horas e o carregamento ficou sem mensagens no console.

Próxima pendência: acompanhar por alguns dias, na aba APIs do App Check, a proporção de pedidos verificados ao Firestore; perto de 100%, aplicar o App Check ao Firestore.

## Décima rodada de pentest (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| [Rodada de 06/12/2026](SEGURANCA.md#rodada-de-06122026) sobre o espelho `release/state`, os limites de cota (`writes`, `revision`, `asks` e perfil), o diretório e os pedidos de inclusão, e o App Check: nenhum achado | Testes novos do espelho (papéis, ciclo inexistente, tipos, rascunho, lote do aluno) e do contador e do perfil; `test:unit` 70, `test:rules` 99, typecheck e build verdes; `npm audit --omit=dev`, assinaturas e `zizmor` sem achados; `tls-pq.mjs` com os hosts do App Check |
| Consoles conferidos pelo Chrome, só leitura: Authentication, App Check, API key, chave do reCAPTCHA, contas de serviço e IAM; GitHub por `gh api` | Sem mudança indevida; detalhes em "Acompanhamento das lacunas" |

Próxima pendência: aplicar o App Check ao Firestore quando a aba APIs mostrar perto de 100% de pedidos verificados, e dispensar o alerta do Dependabot do `glob` no `firebase-tools`.

## Riscos residuais da cota (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| Consulta ao diretório de turmas com limite de até 100 nas regras e no cliente, com aviso ao aluno quando há mais | `pedidos-e-liberacao.test.ts` (sem limite, 101 e `count()` recusados; 100 aceito); `quota.test.ts` confere o número nas regras |
| Aviso nos campos de prazo (criar ciclo, configuração, prorrogação e reabertura) quando o prazo fica a mais de 8 horas da renovação da cota | `quota.test.ts` (`deadlineQuotaHint`) |
| Token do App Check com 5 dias; registros de leitura do Firestore ligados no Google Cloud; alerta do `glob` dispensado | Console conferido depois de salvar; `gh api` |

Próxima pendência: acompanhar o uso do reCAPTCHA no mês e a proporção de pedidos verificados; aplicar o App Check ao Firestore só com o uso bem abaixo de 10 mil.

## Aba Auditoria do ciclo (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| A "Auditoria do ciclo" saiu da aba Publicação e virou a aba **Auditoria** (`/auditoria`), depois de Relatórios. Ela lê o histórico só quando é aberta, e a Publicação passou a fazer uma consulta a menos | `routes.test.ts`, typecheck, build e `npm run auditar:console` sem mensagens; conferida no navegador com o seed |
| Rótulos para a liberação e o recolhimento de projetos, com o nome do projeto | No navegador: "Projeto liberado para avaliação: Aplicativo educacional" |

| Filtro "Tipo de ação" na aba Auditoria, com as ações presentes no ciclo e a contagem de cada uma; a escolha fica na URL (`?acao=liberacao`) | No navegador com o seed: "Todas (3)", "Ciclo aberto (1)", "Projeto liberado para avaliação (2)"; o filtro e o endereço direto mostram só os registros escolhidos |
| "Validar e reabrir avaliações…" passa a ser o botão verde (principal) durante a edição do ciclo aberto | No navegador: fundo `rgb(21, 128, 61)` com o ciclo pausado |

Próxima pendência: acompanhar se a aba Auditoria precisa de paginação quando os ciclos reais acumularem muitos registros.

## Ajuda contextual (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| Botão "?" ao lado de campos, cards, indicadores e modais, que abre um diálogo explicativo com "Veja também" e "Voltar". Cobre o modal "Novo ciclo", o cabeçalho e as nove abas do ciclo, as páginas de turma (SIGAA, lista, pedidos, servidores, duplicar, arquivar, nova turma) e, para o aluno, o formulário de avaliação e os resultados. Campos travados mostram o motivo do bloqueio no topo da ajuda | No navegador (emuladores): ajuda aberta sobre o "Novo ciclo" preenchido; Esc fecha só a ajuda, o título continua digitado e o foco volta ao "?"; "Veja também" e "Voltar"; os 28 "?" da Configuração de um ciclo aberto funcionam com 45 campos bloqueados; Peso e Nota máxima continuam alinhados; 375 px sem rolagem horizontal |
| Infraestrutura: `HelpProvider` na raiz, `HelpButton`, prop `help`/`helpNote` em `Field`, `Checkbox`, `Card`, `Stat` e `Modal`; `Fieldset` no lugar de `<fieldset disabled>`; `aria-labelledby` nos modais; tópicos em `frontend/src/help/` com números das constantes de `shared`; `VISIBILITY_LABELS` e `VISIBILITY_SUMMARIES` em `shared` | `help.test.ts` (texto, títulos únicos, relacionados, sem e-mail nem valor quebrado, todo tópico usado); build com os textos nos chunks `ciclo`, `turma` e `aluno` |
| `auditar:console` abre um "?" por página e testa a ajuda dentro do "Novo ciclo": Esc fecha só a ajuda e o Esc seguinte pede confirmação de descarte | Executado sem achados |

Bateria: `test:unit` 75, typecheck, build e `auditar:console` (servidor 27 páginas, aluno 10, aluno de fora 3) sem achados.

Próxima pendência: revisar os textos da ajuda com quem usa o sistema nos ciclos reais e ajustar os tópicos que gerarem dúvida.

## Vídeos de criar e configurar ciclo (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| Vídeo `criar-ciclo` (46 s no computador, 48 s no celular): aba Ciclos, Novo ciclo, título, modelo de critérios, abertura, encerramento, folga das 13:00, botão "?", Criar ciclo e o rascunho | Capturado nos emuladores com o seed; quadros conferidos nas duas versões |
| Vídeo `configurar-ciclo` (81 s no computador, 85 s no celular): orientações, datas, critérios (peso relativo, adicionar e remover), rubrica, regras, liberação por apresentação, comentários, visibilidade, nota acadêmica, salvar modelo, Salvar rascunho e o aviso no topo | Idem; `capturar.mjs` ganhou `rec.select` para campos `<select>` |
| Cartão "Como criar um ciclo" na aba Ciclos da turma, com cinco passos e os dois vídeos; vídeo de criar na ajuda do modal Novo ciclo; tópico "Como configurar o ciclo" no card Dados do ciclo, com o vídeo de configurar | `test:unit`, typecheck, build e `auditar:console` |

Próxima pendência: o aviso "Configuração salva." aparece no topo da aba, longe do botão Salvar rascunho; avaliar mostrá-lo também junto do botão.

## Integrantes nas notas consolidadas (06/12/2026)

| Entrega | Verificação |
| --- | --- |
| O relatório "Notas consolidadas dos projetos" (aba Relatórios do ciclo) ganha a coluna "Integrantes", depois de "Equipe", com os nomes gravados no projeto, como na aba Projetos; projeto sem a lista usa o nome do aluno ou, na falta dele, o e-mail. Vale para Excel, CSV e PDF desse relatório e para a tabela do relatório geral do ciclo (PDF e Excel). A montagem da tabela saiu de `ReportsTab.tsx` para `frontend/src/utils/consolidatedReport.ts`, sem mudar contratos de `shared/` | `test:unit` (78), com `consolidatedReport.test.ts`: coluna na posição certa, nomes do projeto, nome ou e-mail na falta da lista, colunas opcionais alinhadas e nome iniciado por `=` protegido no CSV. Typecheck, build e `auditar:console` sem achados |

Próxima pendência: o aviso "Configuração salva." aparece no topo da aba, longe do botão Salvar rascunho; avaliar mostrá-lo também junto do botão.

## Certificados de colocação (07/12/2026)

| Entrega | Verificação |
| --- | --- |
| Opção "Emitir certificados de colocação" na configuração do ciclo e no card de visibilidade da publicação (geral ou por categoria, até a posição 1 a 10), com ajuda "?". Empates com posição de competição (1, 1, 3) | `tests/unit/certificates.test.ts`: empates, código, configuração, plano de emissão, posições na publicação e texto |
| Painel "Certificados de colocação" na aba Publicação: assinar e emitir, coassinar, emitir os que faltam, revogar um ou todos, baixar PDF. Republicar ou revogar a publicação revoga a emissão antes | `tests/security/certificados.test.ts` (7 testes): fluxo completo com validação sem login, falsificação recusada (outra posição, não autor, outro nome, listagem), coassinatura, revogação e reemissão; suíte completa de regras |
| PDF em A4 paisagem no modelo do IFSC (faixa verde, marca, medalha, texto, assinaturas, QR Code e código), gerado no navegador; card do certificado nos resultados do aluno | Conferido nos emuladores com o seed (terceiro ciclo, "Mostra de protótipos (certificados)"): aluno 15 baixa o certificado de 3º lugar, com cerca de 50 KB |
| Página pública `/validar` (válido, revogado, não encontrado), com segunda via | Conferida sem login; `auditar:console` passa por `/validar` com código válido, inválido e inexistente |

| Ajustes do modelo (07/12/2026): faixa verde lisa, texto centrado na área branca, medalha em roseta (louros, estrelas, número gravado, fitas) acima da marca, com ouro, prata, bronze e azul-aço do 4º lugar em diante. O card "Certificados de colocação" aparece antes da publicação quando o ciclo prevê certificados, avisando que a assinatura fica disponível depois de publicar | Prévias do PDF do 1º ao 4º lugar aprovadas pelo responsável; card conferido nos emuladores num ciclo aberto; `auditar:console` |
| Certificados na Visão do aluno (07/12/2026): na etapa publicada, o card mostra os certificados emitidos para o aluno escolhido, com PDF e link de validação; na prévia, mostra o certificado que ele receberia com os resultados simulados ou reais, com PDF marcado "PRÉVIA", sem código nem QR Code. A prévia da publicação passa a calcular as posições quando o ciclo prevê certificados, como a publicação real | `certificates.test.ts` (prévia só do aluno escolhido, sem código válido, nada fora das posições ou com certificados desligados); conferido nos emuladores nas duas etapas; `auditar:console` |
| Assinantes dos certificados (07/12/2026): na emissão, quem emite escolhe de 1 a 3 servidores da turma para assinar; só os escolhidos coassinam e só as assinaturas feitas aparecem no PDF. O responsável ou quem emitiu altera a lista ("Alterar assinantes…", com auditoria `certificates.signers`); desmarcar quem assinou retira a assinatura. Aviso "Certificados aguardando sua assinatura" em Minhas turmas e no ciclo; cargo lembrado no navegador. PDF com layout adaptável (fonte de 12,5 a 9 pt, nome e cargo em até 2 linhas com "…") | `certificatePdf.test.ts` (18 testes: 1, 2 e 3 assinaturas, nome de 200 e cargo de 120 caracteres, todos os campos no limite, 10º lugar por categoria, revogado, prévia e nome sem espaços, sem sobreposição nem texto fora da área); `certificados.test.ts` ("assinantes escolhidos", 4 testes); seed com coprof pendente; conferido nos emuladores (aviso, coassinatura, troca de assinantes) e prévias do pior caso; `auditar:console` |
| Carimbo de assinatura (09/12/2026): acima da linha de cada assinatura, carimbo no modelo dos documentos assinados do IFSC (quadro com símbolo e sigla, selo com fitas, "Documento assinado eletronicamente", login, data com segundos e fuso, endereço de validação com link); abaixo da linha ficam nome e cargo. Prévia com carimbo cinza sem data nem link; motivo da revogação abaixo do título. A página `/validar` mostra o mesmo carimbo em SVG | `certificatePdf.test.ts` (22 testes: carimbo de cada assinatura entre a data e a linha, sem encostar em texto nem em outro carimbo, dentro da área branca, com login, data e endereço inteiro, link para a validação e prévia sem data nem link); `certificates.test.ts` (`stampDateTime` perto da meia-noite UTC e `signerLogin`); PDFs de 1, 2 e 3 assinaturas, prévia e revogado comparados com o carimbo de referência; `/validar` conferida nos emuladores com o seed; `auditar:console` |
| Símbolo do carimbo e título (09/12/2026): o símbolo do IFSC no carimbo passa a seguir as proporções do arquivo oficial (quadrado 47, espaço 9, círculo 51) com quadrado de 2,3 mm, para não parecer colado na tela a 100%. O título "CERTIFICADO" estava 7,6 mm à direita do centro da área branca, porque o jsPDF centra sem contar o espaçamento entre letras; agora é posicionado pela largura real | Espaços medidos nos pixels a 72, 96, 120 e 144 dpi para quadrados de 1,45 a 2,6 mm; centro do título medido na tinta (184,09 mm para 184,00 mm). `stampGeometry.test.ts` (proporções, espaço acima de 1,6 px a 96 dpi, selo sem tocar símbolo nem sigla) e teste do título em `certificatePdf.test.ts`, que falha sem a correção; o teste de layout passou a reproduzir o alinhamento do jsPDF; `/validar` conferida nos emuladores; `auditar:console` |
| Exemplos e dicas dos campos (13/12/2026): nome, câmpus, curso, disciplina e semestre da turma, título do ciclo, título e equipe do projeto, nome do aluno e cargo de quem assina ganham exemplo e dica de uma linha dizendo o que não repetir, porque o certificado monta a frase com cada campo em seu lugar (um certificado saiu com "turma Projeto Integrador II - Técnico em Informática… - 2026/2 (2026/2)"). Critérios, rubrica, descrições, links e motivos ganharam exemplos. Textos centralizados em `frontend/src/utils/fieldGuides.ts` | `npm run typecheck`; `npm run test:unit`; formulários "Nova turma" e "Novo ciclo" conferidos nos emuladores com o seed (dicas em uma linha); `auditar:console` |
| Texto do certificado sem repetição (14/12/2026): `certificateContext` tira do nome da turma a disciplina, o curso e o período que a frase já cita e omite o "(ano/semestre)" quando o nome já o traz; normaliza "Curso …", "Disciplina: …" e "2º semestre". Vale para o PDF e para `/validar`, inclusive em emissões antigas, porque o texto é montado na hora | `certificates.test.ts` (caso do certificado real e limpeza do nome, curso, disciplina e semestre); `npm run test:unit`; `/validar` conferida nos emuladores com o nome da turma no formato "Disciplina - Curso - 2026/2"; `auditar:console` |

Próxima pendência: emitir os certificados de um ciclo real com co-servidores e conferir a impressão.

## Etapa 11 — implantação

| Item | Situação |
| --- | --- |
| App Web registrado, login Google ativo, domínio `leobravoe.github.io` autorizado | Feito em 30/11/2026 |
| Firestore padrão em `southamerica-east1`, edição Standard, modo fechado | Feito em 30/11/2026 |
| Variáveis `VITE_FIREBASE_*` no repositório; repositório público; Pages com origem GitHub Actions | Feito; site em https://leobravoe.github.io/avaliaif/ |
| Regras e índices publicados (`npx firebase deploy --only firestore`) | Feito em 02/12/2026, com as cores das turmas, SEG-01 e SEG-02 |
| Homologação com contas institucionais reais de servidor e aluno | Feita pelo responsável em 03/12/2026: dois ciclos avaliados em duas turmas |

Próxima tarefa: acompanhar os ciclos reais e repetir o `/pentest` a cada mudança relevante.
