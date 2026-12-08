# Segurança

Registro dos testes de intrusão do AvaliaIF: o que foi testado, o que foi encontrado, como foi corrigido e o que continua em aberto. Cada achado tem um teste em `tests/security` ou `tests/unit` que falhava antes da correção e passa depois.

Para uma nova rodada, use o prompt em [prompts/PENTEST](prompts/PENTEST.md) (no Claude Code: `/pentest [foco]`).

## Rodada de 01/12/2026

**Escopo:** `firestore.rules`, operações do front-end (`frontend/src/services/operations.ts`), exportações, rotas, workflows do GitHub Actions e dependências. Os testes rodaram só nos emuladores (`demo-avaliaif`), com dados fictícios. O projeto de produção não foi acessado e nenhuma regra foi publicada.

**Papéis usados nas sondagens:** dois servidores com turmas distintas; um co-servidor (`editorEmails`); alunos ativos; um aluno removido da turma; um aluno IFSC de fora da turma (público geral).

**Bateria base antes da rodada:** `npm run typecheck`, `npm run test:unit` (46), `npm run test:rules` (47) e `npm run build`, todos verdes. `test:rules` exige Java 21 ou superior.

### Mapa de ataque

| Classe (OWASP API 2023 / Top 10 2021) | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| API1 BOLA: acesso por id direto | turmas, ciclos, publicações e painel de outro servidor; avaliação de colega pelo id | Negado (sondagem e suíte existente) |
| API3 BOPLA: exposição de propriedade | campos do documento do ciclo lidos pela turma e pelo público geral | **SEG-01, corrigido** |
| API3 BOPLA: atribuição em massa | `hasOnly` e `affectedKeys` em turma, ciclo, avaliação, voto público, moderação e publicação | Coberto: campos extras recusados |
| API5 BFLA: função de outro papel | co-servidor alterando `editorEmails` ou arquivando a turma; aluno mudando estado, contadores e atribuições | Negado |
| Consulta (`list`) contra leitura por id (`get`) | `members` por grupo de coleção com e-mail de outro aluno; listagem de membros, auditoria, notas docentes e participantes | Negado |
| A07 Falhas de identificação | domínio externo ou semelhante, e-mail não verificado, outro provedor, maiúsculas | Coberto pela suíte; o regex só aceita ASCII minúsculo após `lower()` |
| Corrida entre envio e encerramento | contador do ciclo e `increment` | Coberto pela suíte de concorrência |
| Forjamento de auditoria | `auditedNow` com id novo, ação e ciclo esperados | Coberto; novos testes para a dispensa |
| API4 Consumo de recursos | um documento por atribuição e por voto público; limites de tamanho em textos e listas | Sem achado |
| A03 Injeção (XSS) | links e imagem do projeto renderizados pelo React 19, que bloqueia URLs `javascript:` | Sem achado; os URLs são gravados só pelo servidor |
| A03 Injeção de fórmula | `exportCsv` prefixa `'` em `= + - @`, tabulação e retorno; o XLSX grava texto como texto | Sem achado |
| Redirecionamento aberto | retorno após o login vem do estado interno do roteador, não da URL | Sem achado |
| A06 Componentes vulneráveis | `npm audit --omit=dev`: `@grpc/grpc-js` dentro de `@firebase/firestore` | Não explorável no navegador; ver lacunas |
| A08 Integridade de CI | workflows com `permissions` mínimas, sem `pull_request_target`, sem segredos (só variáveis públicas `VITE_FIREBASE_*`) | Sem achado; ver lacunas |

### SEG-01

**E-mails de alunos expostos no documento do ciclo**

| | |
| --- | --- |
| Severidade | Média |
| CWE / OWASP | CWE-359 (exposição de informação pessoal privada), CWE-200; API3:2023 Broken Object Property Level Authorization |
| Afetados | `firestore.rules` (`studentSubmission`, `writable`, ramo de dispensa de `staffEdit`, `validWaiver`); `operations.ts` (`saveEvaluation`, `waiveAssignment`) |
| Teste | `tests/security/rules.test.ts`, bloco "identificadores no documento do ciclo" |

**Causa raiz.** O documento do ciclo guardava em `lastSubmission` o id da avaliação enviada e em `lastWaiver` o id da atribuição dispensada. Os dois ids têm a forma `projeto__e-mail`. As regras liberam o ciclo inteiro para todos os alunos ativos da turma e, quando `settings.publicVoting` está ligado, para qualquer aluno `@aluno.ifsc.edu.br`. As regras do Firestore não filtram campos. Por isso o documento entregava o e-mail de quem acabou de avaliar cada projeto e de quem foi dispensado, embora `assignments` restrinja cada atribuição ao próprio aluno.

**Exploração.** Um visitante abre o link de votação pública e escuta o documento do ciclo com `onSnapshot`. A cada envio, ele recebe o par projeto–avaliador e o horário. Ao fim do ciclo, ele terá montado a matriz de quem avaliou quem e a lista de dispensados (ausências e desistências). Um colega da turma obtém o mesmo sem votação pública.

**Evidência de vazamento (antes).** Cenário com marcador: o aluno 07 envia uma avaliação, e o servidor dispensa o aluno 13. O visitante e o aluno 01 leem o ciclo:

```text
visitante lê ciclo  LEU {"lastSubmission":"p1__aluno07@aluno.ifsc.edu.br","lastWaiver":"p1__aluno13@aluno.ifsc.edu.br"}
colega lê ciclo     LEU {"lastSubmission":"p1__aluno07@aluno.ifsc.edu.br","lastWaiver":"p1__aluno13@aluno.ifsc.edu.br"}
servidor B lê ciclo NEGADO
```

O teste novo falhou nas regras antigas com `expected '{…"lastSubmission":"p1__aluno07@aluno.ifsc.edu.br"…}' not to contain '@'`.

**Correção.**

- `lastSubmission` guarda só o id do projeto. As regras reconstroem o id da avaliação com o e-mail do próprio token (`projeto + '__' + myEmail()`). Assim o aluno continua sem poder apontar para a avaliação de outro, e um valor com `@` é recusado.
- `lastWaiver` guarda o id da auditoria da dispensa, que só o servidor lê. A regra do ciclo encontra a atribuição pelo `target` da auditoria e exige que `waiverAuditId` da atribuição seja a mesma auditoria. A regra da atribuição exige `lastWaiver == waiverAuditId`.
- Ciclos antigos: as regras aceitam uma transição do servidor que só troca `lastSubmission` e `lastWaiver` por `null`. A página do ciclo do servidor chama `clearCycleIdentifiers` ao abrir, reaproveitando o ciclo já lido, e só grava quando encontra `@`.

**Evidência de não vazamento (depois).** O visitante e o colega leem o ciclo sem nenhum `@`, com os contadores corretos (`submitted: 1`, `waived: 1`). O servidor continua rastreando a dispensa pela atribuição e pela auditoria. Também ficaram recusados:

- o envio que aponta `lastSubmission` para outro projeto;
- a dispensa cuja auditoria aponta para outra atribuição;
- a limpeza feita por aluno;
- a troca, pelo servidor, por um valor diferente de `null` ou junto com os contadores.

No navegador, com os emuladores, um ciclo semeado recebeu valores antigos com e-mail. Ao abrir a página do ciclo como servidor, os dois campos viraram `null`, os contadores ficaram intactos (115 de 120) e o console não mostrou erros.

**Resíduo aceito.** `lastSubmission` ainda revela o projeto avaliado por último e o horário. O contador já revelava o ritmo de envios, e o projeto sozinho não identifica o avaliador. Ainda assim, um membro da equipe que observe o ciclo em tempo real e saiba quem está avaliando naquele instante pode correlacionar.

### Pistas descartadas

- **Aluno de outra turma lendo o painel:** nas sondagens, as duas turmas fictícias usavam os mesmos 30 e-mails. O "aluno de B" que leu o painel de A também era membro ativo de A. Não é falha.
- **Ordem dos comentários publicados:** a avaliação tem id `projeto__e-mail`, mas `buildPublication` ordena os comentários alfabeticamente antes de gravar. A ordem não revela o avaliador.
- **Estatísticas abaixo do mínimo de divulgação:** com `withheld`, a distribuição e os comentários são retidos, mas média e médias por critério continuam publicadas. Com uma única avaliação num recorte, elas coincidem com as notas dessa pessoa. É o comportamento documentado em DECISIONS, sem identificação do avaliador. Fica registrado como ponto de atenção, não como achado.

### Lacunas residuais

Itens que as regras e o repositório não cobrem, ou que exigem o console:

- **Console do Firebase e do Google Cloud** (conferência manual):
  - domínios autorizados do Authentication (só `leobravoe.github.io` e `localhost`);
  - restrição da API key Web aos referenciadores `https://leobravoe.github.io/*` e às APIs Identity Toolkit, Token Service, Firestore e Firebase App Check (esta desde 06/12/2026, para a troca do token do App Check);
  - provedores ativos (só Google);
  - App Check com reCAPTCHA Enterprise (Fraud Defense), desde 06/12/2026: app Web registrado, chave restrita a `leobravoe.github.io`, token de 5 dias (12 horas até a revisão de 06/12/2026); conferir na aba APIs a proporção de pedidos verificados antes de aplicar ao Firestore ([DECISIONS](DECISIONS.md), 06/12/2026).
- **Domínio do Google Workspace:** as regras confiam em `email_verified` e no provedor `google.com`. O token do Firebase não traz o claim `hd`. Uma conta Google pessoal criada com endereço `@ifsc.edu.br` só passa se o endereço tiver sido verificado, o que exige acesso à caixa de correio.
- **Limite de requisições:** sem servidor próprio, não há limite de taxa por usuário. Desde 06/12/2026 as regras limitam o total de gravações de cada aluno: 50 por avaliação (rascunhos até 40), 20 por voto do público geral, 10 pedidos de inclusão por turma e uma regravação do perfil a cada 10 minutos ([DECISIONS](DECISIONS.md), 06/12/2026). Continuam sem limite as leituras do que o usuário pode ver e a soma de muitas contas, que ainda podem esgotar a cota diária do Spark. O App Check, depois de aplicado ao Firestore, recusa pedidos sem token do site (scripts que usam a configuração pública fora dele), mas não limita quem usa o próprio site.
- **Política de conteúdo (CSP):** o GitHub Pages não permite cabeçalhos. Uma CSP por `<meta>` precisaria liberar os scripts e o iframe do login do Google. Ela não foi adotada porque o login real não pode ser validado nos emuladores. Recomenda-se testá-la na homologação com contas reais.
- **Dependências:** `npm audit --omit=dev` aponta `@grpc/grpc-js` ≤ 1.13.5 (GHSA-m9gg-hp2v-232j, GHSA-f596-whhp-79r4) dentro de `@firebase/firestore`. O pacote só é usado pelo SDK no Node (testes); o bundle do navegador usa WebChannel. A correção sugerida rebaixaria o `firebase` para 9.x, por isso foi mantida a versão atual.
- **Actions por tag:** `actions/setup-node`, `setup-java`, `configure-pages`, `upload-pages-artifact` e `deploy-pages` estão fixadas por versão maior, não por SHA.
- **Regras publicadas:** a correção só vale em produção depois de `npx firebase deploy --only firestore`, feito pelo responsável.

### Como reproduzir

```powershell
npm run test:rules
```

O bloco "identificadores no documento do ciclo" contém os três cenários do SEG-01.

## Rodada de 01/12/2026 (segunda)

**Escopo:** sem foco definido. Desde a rodada anterior, só mudou a correção do SEG-01. A rodada foi às superfícies menos sondadas:

- auditoria e transições do servidor;
- co-servidor removido;
- consultas de grupo feitas por servidores;
- versões substituídas de publicações;
- escritas indevidas de aluno (perfil, matrícula e auditoria);
- login fictício no build de produção;
- URLs de projeto.

Feita nos emuladores, com dados fictícios, sobre a branch do PR do SEG-01.

**Papéis:** dois servidores com turmas distintas, co-servidor (depois removido), alunos ativos e autor de projeto.

**Bateria base:** typecheck, `test:unit` (46), `test:rules` (50) e build verdes. Depois da rodada: 46 e 52.

### Mapa de ataque

| Classe | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| A09 / RN31: integridade do histórico | `auditLogs` criado sem a transição correspondente | **SEG-02, corrigido** |
| API1 BOLA | servidor B gravando auditoria na turma A; autor lendo resultado de versão substituída; aluno listando publicações | Negado |
| API5 BFLA | aluno gravando auditoria, a própria matrícula, perfil de outro uid ou perfil com papel `staff`; dono trocando `ownerUid` | Negado |
| Revogação de acesso | co-servidor removido de `editorEmails` lendo o ciclo e gravando nota docente | Negado |
| Consulta de grupo | servidores (dono e outro) consultando `members` por e-mail de aluno; aluno consultando `assignments` por grupo | Negado; só o próprio aluno lê as próprias matrículas |
| A07 Identificação | formulário "conta fictícia" e `signInEmulator` | Só existem com `VITE_USE_EMULATORS=true`; no build de produção a função retorna sem fazer nada |
| A03 XSS | URLs de projeto em `href` | O React 19 de produção substitui URLs `javascript:` (mensagem "React has blocked a javascript: URL" no bundle do `react-dom`) |

### SEG-02

**Registros de auditoria sem a operação correspondente**

| | |
| --- | --- |
| Severidade | Baixa |
| CWE / OWASP | CWE-345 (verificação insuficiente da autenticidade dos dados); A09:2021 Security Logging and Monitoring Failures; RN31 da proposta |
| Afetados | `firestore.rules` (`auditLogs`), `shared/src/constants.ts` (`AUDIT_ACTIONS`) |
| Teste | `tests/security/rules.test.ts`, bloco "auditoria vinculada à transição" |

**Causa raiz.** As transições exigiam um registro novo de auditoria (`auditedNow`), mas o inverso não valia. A regra de criação de `auditLogs` conferia só o papel, os campos e o autor. Qualquer dono ou co-servidor podia gravar um registro avulso, com qualquer ação da lista, para qualquer `cycleId`, inclusive inexistente. A lista ainda aceitava `evaluation.moderate`, ação que nenhuma operação grava.

**Exploração.** Um co-servidor grava "cycle.revoke" com um motivo inventado. O histórico da aba Publicação passa a mostrar uma revogação que não aconteceu. O registro sai no nome real de quem o gravou, e notas, atribuições e publicações não mudam. Por isso a severidade é baixa.

**Evidência de vazamento (antes).** Sonda com marcadores:

```text
co-servidor grava cycle.revoke avulso          => PERMITIDO
dono grava assignment.waive avulso             => PERMITIDO
dono grava auditoria de ciclo inexistente      => PERMITIDO
histórico visto pelo dono [["assignment.waive","prof.a@…","DISPENSA-FALSA"],["cycle.revoke","co@…","REVOGACAO-FALSA"],["cycle.open",…]]
estado real do ciclo open dispensas 0
```

O teste novo falhou nas regras antigas com `Expected request to fail, but it succeeded`.

**Correção.**

- O registro só é aceito se o ciclo, depois da mesma escrita, apontar para ele:
  - `lastAuditId == logId` nas transições do ciclo;
  - `lastWaiver == logId` nas dispensas, que guarda o id da auditoria desde o SEG-01.
- Ciclo inexistente faz o `getAfter` falhar, e o registro é recusado.
- `evaluation.moderate` saiu da lista das regras e de `AUDIT_ACTIONS`.
- As transições já gravavam auditoria e ciclo juntos, por isso o front-end não muda.

**Evidência de não vazamento (depois).** Ficam recusados:

- revogação avulsa;
- dispensa avulsa;
- registro para ciclo inexistente;
- `evaluation.moderate`;
- registro de dispensa apontado como `lastAuditId` de uma prorrogação.

O histórico mostra só `cycle.open`. Prorrogação, dispensa, flexibilização e encerramento reais continuam gravando os cinco registros esperados, e as 50 regras anteriores seguem verdes.

**Resíduo aceito.** O dono ou o co-servidor ainda escolhe o texto do motivo e o `target` das transições de ciclo; as regras conferem o `target` só na dispensa. O registro continua atribuído ao autor real.

### Pistas descartadas

- **Contadores fixados pelo servidor na reabertura:** na passagem `opening → open` de um ciclo reaberto, o servidor informa `counters.submitted` e `counters.waived`, desde que a soma não passe de `expected`. Um servidor pode inflar os contadores na própria turma para encerrar com pendências. Isso está dentro do modelo de confiança documentado: contra erros do servidor na própria turma, a proteção é a conferência de consistência da apuração (RN33), que recusa a publicação. Além disso, a flexibilização auditada já permite encerrar com pendências.

### Lacunas residuais

As da rodada anterior continuam valendo. Acrescenta-se:

- **Moderação sem histórico:** `moderation/{evalId}` guarda só o estado atual (quem moderou, motivo e horário), e uma nova moderação sobrescreve a anterior. Se a moderação for considerada operação crítica (RN31), precisa de uma transição auditada própria. Fica como decisão de produto.

### Como reproduzir

```powershell
npm run test:rules
```

O bloco "auditoria vinculada à transição" contém os dois cenários do SEG-02.

## Rodada de 02/12/2026

**Escopo:** sem foco definido. Desde a segunda rodada, mudaram:

- a moderação auditada (regras de `moderation` e de `auditLogs`, `moderateEvaluation`, `ModerationDoc`);
- o override do `@grpc/grpc-js`;
- as actions fixadas por SHA;
- a configuração do console.

A rodada foi a esse código novo, ao isolamento entre turmas com e-mails realmente distintos e à proteção do CSV contra fórmulas, que não tinha teste. Feita nos emuladores, com dados fictícios.

**Papéis:** dois servidores com turmas distintas, co-servidor, alunos ativos e um aluno matriculado só na turma B (e-mail que não existe na turma A).

**Bateria base:** typecheck, `test:unit` (46), `test:rules` (53) e build verdes; `npm audit --omit=dev` sem vulnerabilidades, com `@grpc/grpc-js` 1.14.7. Depois da rodada: 48 e 53.

### Mapa de ataque

| Classe | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| A09 / RN31: forjamento da auditoria da moderação | `target` com barras (caminho injetado em `moderationPath`), um registro para duas moderações, registro de outro ciclo da mesma turma, `auditId` reaproveitado | Negado nos quatro casos |
| API5 BFLA | moderar com o ciclo aberto; servidor de outra turma moderando | Negado |
| API1 BOLA entre turmas | aluno só da turma B lendo a turma, os ciclos e os projetos de A; aluno de A lendo ciclo e matrículas de B; `listMyClasses` | Negado; o aluno de B vê só a turma B |
| API3 BOPLA | co-servidor gravando resultado com `audienceEmails` ampliado | Permitido, dentro do modelo de confiança (ver pistas) |
| A03 Injeção de fórmula | `csvCell` em `frontend/src/utils/exporters.ts`; XLSX pelo `write-excel-file` | Proteção correta (prefixo `'` em `= + - @`, tabulação e retorno, como recomenda a OWASP); XLSX só gera fórmula com `type: 'Formula'`, que o app não usa. Faltava teste: acrescentado em `tests/unit/exporters.test.ts`, que falha se a proteção for retirada |
| A06 Dependências | `npm audit --omit=dev`, `npm ls @grpc/grpc-js` | Sem vulnerabilidades; só a 1.14.7 instalada |

### Achados

Nenhum. Um resultado limpo: as sondagens acima foram negadas ou se mostraram comportamento previsto.

### Pistas descartadas

- **Co-servidor ampliando o público de um resultado:** as regras de `results/{projectId}` não conferem `audienceEmails` contra os integrantes do projeto. Um dono ou co-servidor pode, na própria turma, publicar o resultado de uma equipe (nota acadêmica e comentários) para outros alunos. Isso está dentro do modelo de confiança: quem publica é um servidor autorizado, e a conferência de consistência (RN33) roda na sessão dele. Endurecer pelas regras exigiria um `get()` do projeto por resultado; como a publicação grava em lotes de 100 e as regras aceitam 20 acessos a documentos por requisição em lote, a publicação de turmas com mais de cerca de 15 projetos passaria a falhar.
- **Isolamento aparente entre turmas nas rodadas anteriores:** desta vez as turmas usaram e-mails distintos, como pede o prompt, e o isolamento se confirmou.

### Lacunas residuais

Sem lacunas novas. A situação das anteriores está em "Acompanhamento das lacunas".

### Como reproduzir

```powershell
npm run test:unit
```

```powershell
npm run test:rules
```

O arquivo `tests/unit/exporters.test.ts` cobre a proteção do CSV; os blocos "auditoria vinculada à transição" e "moderação" de `tests/security/rules.test.ts` cobrem a auditoria.

## Rodada de 02/12/2026 (segunda)

**Escopo:** sem foco definido. Desde a terceira rodada, a única mudança foi a cor das turmas (campo `color` em `classes`, `validClass`, `CLASS_COLORS`) e o fechamento dos modais ao clicar fora. A rodada foi a esse código novo e, em seguida, às superfícies compartilhadas menos escaneadas (`overview` e `publicProjects`), completando a conferência campo a campo de `@` que a decisão de 01/12 exige em todo documento lido pela turma ou pelo público. Feita nos emuladores (`demo-avaliaif`), com dados fictícios. Nenhuma regra foi publicada.

**Papéis:** dois servidores, um co-servidor, alunos ativos, um aluno removido (público geral), um visitante de fora e um aluno com e-mail que não existe na turma (isolamento).

**Bateria base antes da rodada:** typecheck, `test:unit` (53), `test:rules` (55) e `build` verdes; `npm audit --omit=dev` sem vulnerabilidades, com `@grpc/grpc-js` 1.14.7. Depois da rodada: `test:unit` (53) e `test:rules` (56).

### Mapa de ataque

| Classe (OWASP API 2023 / Top 10 2021) | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| API3 BOPLA: atribuição em massa no campo novo | `color` da turma: id fora da paleta, tipos inesperados (null, mapa, lista, booleano) e co-servidor embutindo `status` ou `editorEmails` junto da cor | Negado (sondagem e suíte); a lista é fechada e `d.get('color','branco') in [...]` recusa não-strings |
| API5 BFLA: função de outro papel | aluno gravando a cor da turma | Negado: só `isStaff` (dono ou co-servidor) grava a turma |
| A01 / decisão de 01/12: e-mail de aluno em documento compartilhado | `overview` e `publicProjects` conferidos campo a campo (o ciclo e o `board` já eram) | Sem achado; teste de regressão acrescentado |
| API1 BOLA entre turmas (e-mails distintos) | aluno só da turma B lendo ciclo, `board` e `overview` da turma A | Negado |
| A03 Injeção / UI | modal "fecha ao clicar fora": `window.confirm` com texto constante, sem dado do usuário na mensagem | Sem achado; mudança só de interface, sem superfície de dados |
| A06 Dependências | `npm audit --omit=dev`, `npm ls @grpc/grpc-js` | Sem vulnerabilidades; só a 1.14.7 instalada |

### Achados

Nenhum. O recurso de cores é guardado nas regras (lista fechada, sem confusão de tipo) e em `operations.ts` (`isClassColorId`), e os documentos compartilhados não carregam e-mail de aluno em nenhum campo estrutural.

### Pistas descartadas

- **Comentário com e-mail no `board` ou no resultado:** uma sonda que escreveu um e-mail dentro do texto de "pontos positivos" fez esse texto aparecer no `board` lido pela turma. Não é falha das regras: os campos `strengths` e `improvements` são texto livre do próprio aluno, exibidos literalmente e sem atribuição de autoria. Um aluno que escreve o próprio e-mail se autoidentifica; o sistema não embute identificador nem revela quem avaliou. Por isso a conferência de `@` incide sobre os campos estruturais, não sobre o texto dos comentários (como o teste do `board` já fazia).
- **Cor como vetor de burla:** a paleta fechada e a recusa de tipos não-string tornam o campo `color` inócuo; o co-servidor não consegue, com a cor, mexer em `status` nem em `editorEmails`.

### Lacunas residuais

Sem lacunas novas. As anteriores continuam em "Acompanhamento das lacunas".

### Como reproduzir

```powershell
npm run test:rules
```

O bloco "turmas e matrículas" cobre a cor da turma; no bloco "identificadores no documento do ciclo", o teste "panorama e cópia pública dos projetos... não contêm e-mail de aluno" cobre `overview` e `publicProjects`.

## Panorama de ameaças (03/12/2026)

Pesquisa feita depois do alerta da NSA, da CISA e do ONCD de 02/12/2026 sobre criptografia pós-quântica, para atualizar o [prompt de pentest](prompts/PENTEST.md). Não é uma rodada: nenhuma regra ou código do app foi sondado.

**O alerta.** A NSA pede que as organizações acelerem a migração para criptografia pós-quântica, porque laboratórios de IA relataram descobertas sobre os problemas matemáticos que a sustentam. O texto conjunto diz que não há ameaça imediata nem generalizada. O resultado que motivou o alerta é teórico: um algoritmo quântico para certos casos de Module-LWE e Ring-LWE, a família do ML-KEM e do ML-DSA, que o próprio repositório da descoberta e o grupo de revisão externo consideram impraticável nos parâmetros padronizados. A recomendação dos especialistas é continuar a migração, com esquemas híbridos e agilidade criptográfica. As páginas da NSA recusaram acesso automatizado; o resumo acima vem da imprensa e do repositório público.

**Medição do transporte**, com `node scripts/seguranca/tls-pq.mjs` (Node 24.11.1, OpenSSL 3.5.4), feita do Brasil:

| Host | Troca de chaves pós-quântica | TLS aceito | Chave do certificado |
| --- | --- | --- | --- |
| `leobravoe.github.io` (Fastly) | X25519MLKEM768 | 1.3 e 1.2 | RSA 2048 |
| `avaliaif-516321.firebaseapp.com` | X25519MLKEM768 | 1.3 e 1.2 | EC P-256 |
| `firestore`, `identitytoolkit` e `securetoken.googleapis.com`, `accounts.google.com`, `apis.google.com`, `www.gstatic.com` | X25519MLKEM768 | 1.3 a 1.0 | EC P-256 |

- Navegadores atuais (Chrome e Edge 131+, Firefox 132+ no computador, Safari 26+) negociam X25519MLKEM768 por padrão. Tráfego de navegadores mais antigos cai para X25519 clássico.
- A autenticação continua clássica: certificados RSA e ECDSA, e ID tokens do Firebase assinados com RS256. Falsificá-los exigiria um computador quântico capaz de quebrar RSA; gravar o tráfego hoje não ajuda contra tokens que expiram em cerca de uma hora.
- O site não envia `Strict-Transport-Security`, CSP nem `X-Frame-Options`; `http://` redireciona com 301. O GitHub Pages não permite configurar cabeçalhos, e `github.io` não está na lista de preload de HSTS.

**O que muda no pentest.** O prompt passou a tratar o atacante como alguém com agente de IA, a OWASP Top 10 de 2025 (com A03 Cadeia de suprimentos e A10 Falhar aberto) e três frentes novas: cadeia de suprimentos e GitHub Actions (zizmor, interpolação de `${{ }}` em `run:`, scripts de instalação, `npm audit signatures`), arquivos que instruem agentes de IA (`AGENTS.md`, `.claude/`, caracteres invisíveis) e transporte (o script acima, cabeçalhos e algoritmo dos tokens).

**Conferência inicial do repositório**, sem sondar o app:

- `npm audit signatures`: 849 pacotes com assinatura do registro verificada, 140 com atestação de proveniência.
- Pacotes com scripts de instalação: `@firebase/util`, `core-js` e `protobufjs`.
- Nenhum pacote de React Server Components; Vite 8.4.0.
- `frontend/dist` sem sourcemaps nem token de depuração do App Check.
- Nenhum caractere invisível em `AGENTS.md`, `CLAUDE.md`, `.claude/` e `docs/prompts/`.
- Corrigido nesta mesma alteração, nos workflows:
  - **Permissão de publicar no job errado.** `pages.yml` dava `pages: write` e `id-token: write` ao workflow inteiro, então o job `build`, que roda `npm ci` com scripts de instalação de terceiros, podia publicar o site. Uma dependência comprometida trocaria o AvaliaIF de todos. Agora o `build` tem só `contents: read` e `pages: read`, e as duas permissões ficam no job `deploy`, que só baixa o artefato e publica.
  - **Injeção de template.** Os três workflows interpolavam `${{ github.ref }}`, `github.repository` e `github.sha` dentro de `run:`. Um nome de branch é texto de quem faz o push e pode conter `$(...)`. Como só quem tem escrita no repositório cria branches nele, e os forks rodam no próprio contexto, o impacto era baixo; ainda assim, os valores passam agora por `env:`.
  - **Evidência:** `uvx zizmor --offline .github/workflows` (zizmor 1.33.1) apontava 5 achados de alta severidade (`template-injection`) antes e nenhum depois. O efeito das permissões só se confirma no primeiro deploy da `main` depois do merge.

## Rodada de 03/12/2026

**Escopo:** sem foco definido, já com o prompt atualizado no mesmo dia. Desde a quarta rodada, mudaram os nomes dos integrantes em `publicProjects` (`memberNames`), as listas e prévias da interface, os vídeos e os workflows. A rodada fez a conferência campo a campo de `@` nos documentos lidos pela turma que ainda não tinham sido conferidos, testou as agregações e as regras que falham abertas, e passou pelas frentes novas do prompt: cadeia de suprimentos, CI, arquivos de agentes, transporte e bundle. Feita nos emuladores (`demo-avaliaif`), com dados fictícios; as verificações de transporte foram só handshakes e cabeçalhos.

**Papéis:** servidor, alunos ativos de equipes diferentes, aluno removido (pela operação real `setMemberStatus`), visitante de fora da turma e um ciclo de 30 alunos com 8 a 25 projetos.

**Bateria base antes da rodada:** typecheck e build verdes, `test:unit` (53), `test:rules` (57) e `npm audit --omit=dev` sem vulnerabilidades. Depois da rodada: `test:unit` (55) e `test:rules` (60).

### Mapa de ataque

| Classe (OWASP API 2023 / Top 10 2025) | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| API3 BOPLA / decisão de 01/12: e-mail de aluno em documento compartilhado | `projects`, lido por toda a turma, conferido campo a campo | **SEG-03, corrigido** |
| A10:2025 Condições excepcionais: limite de acessos das regras | abertura e reabertura com 8, 10, 11, 14, 15, 16 e 25 projetos; cópia dos projetos | **SEG-04, corrigido** |
| API1 BOLA / agregações | `count()` sem filtro em `assignments`, `evaluations`, `participants`, `members` (grupo), `publicEvaluations`, `projects`, `cycles` e `auditLogs`, por aluno e por visitante; `count()` das atribuições de um colega | Negado nos nove casos |
| A10:2025 Falhar aberto | `get(campo, padrão)` com padrão permissivo, `exists()` de documento ausente, `match /{document=**}` | Sem achado: os padrões (`editorEmails` vazio, cor `branco`, `showOtherComments` igual ao do ciclo) não liberam acesso, e não há curinga recursivo além da consulta de grupo de `members`, restrita ao próprio e-mail |
| A01 / papéis | aluno removido e visitante lendo `projects` e a cópia sem votação pública | Negado |
| A03:2025 Cadeia de suprimentos | `npm audit signatures` (849 assinaturas e 140 atestações verificadas), scripts de instalação (`@firebase/util`, `core-js`, `protobufjs`, os mesmos da conferência anterior), pacotes RSC ausentes, Vite 8.4.0 | Sem achado |
| A08 Integridade de CI | `zizmor --offline` | Sem achados (corrigidos no PR #15) |
| Agentes de IA | `AGENTS.md`, `CLAUDE.md`, `.claude/`, nada sensível versionado, busca de caracteres invisíveis no repositório | Sem achado (ver pistas) |
| Transporte | `tls-pq.mjs` e cabeçalhos do site | Igual a 03/12: `X25519MLKEM768` nos oito hosts; sem HSTS (provedor) |
| Bundle publicado | `frontend/dist`: sourcemaps, token de depuração do App Check, e-mails | Sem achado (ver pistas) |

### SEG-03

**E-mails de todos os alunos da turma expostos em `projects`**

| | |
| --- | --- |
| Severidade | Média |
| CWE / OWASP | CWE-359 (exposição de informação pessoal privada), CWE-200; API3:2023 Broken Object Property Level Authorization; A01:2025 |
| Afetados | `firestore.rules` (`projects`, `participants`, `publicProjects`); `operations.ts` (`syncPublicProjects`, `listStudentProjects`, `backfillProjectCopies`); `StudentCyclePage`, `StudentCycleView`, `StudentScreen`, `CyclePage` |
| Teste | `tests/security/rules.test.ts`, bloco "e-mails dos integrantes nos projetos" |

**Causa raiz.** O documento do projeto guarda `memberEmails` (e, quando o aluno não tem nome cadastrado, o e-mail também em `memberNames`). As regras liberavam `projects` a todo aluno ativo da turma, porque o painel do aluno listava os projetos e marcava o próprio com `memberEmails.includes(eu)`. A decisão de 01/12 veda e-mail de aluno em documento lido por mais de uma pessoa, mas `projects` não estava na lista conferida (ciclo, `publicProjects`, `board`, `overview`).

**Exploração.** Qualquer aluno da turma lista os projetos do ciclo e obtém o e-mail institucional de todos os colegas que integram uma equipe, com a composição de cada equipe. É o rol de e-mails que as regras escondem em `members`, onde cada aluno só lê a própria matrícula.

**Evidência de vazamento (antes).** Sonda com o aluno 01 da turma fictícia:

```text
P1 aluno01 lê projects: e-mails de colegas       29
P1 exemplo                                       [ 'aluno13@aluno.ifsc.edu.br', 'aluno14@aluno.ifsc.edu.br' ]
P1 aluno01 lê members/aluno20                    NEGADO
```

Com as regras antigas, o teste novo falhou com `Expected request to fail, but it succeeded.` na leitura de `projects` pelo aluno.

**Correção.**

- `projects` passa a ser lido só pelo servidor (dono e co-servidores). As regras continuam consultando `memberEmails` com `get()` para impedir a avaliação do próprio projeto.
- A cópia sem e-mails (`publicProjects`) é gravada em toda abertura e reabertura, e não só com a votação do público geral. Os alunos ativos da turma a leem; com a votação aberta, o público geral também. O e-mail guardado no lugar de um nome não entra na cópia.
- O aluno lê o próprio documento de `participants`, cujo `projectIds` indica de que projetos participa. O painel marca "Seu projeto" por ele.
- **Ciclos antigos:** depois da abertura, as regras só permitem *criar* a cópia que faltar, nunca alterá-la com o ciclo aberto. A página do ciclo do servidor chama `backfillProjectCopies` ao abrir e cria as que faltam.

**Evidência de não vazamento (depois).** O aluno 01 recebe negado em `projects` (lista e id) e no retrato de um colega. O painel dele é montado com cinco cópias sem nenhum `@`, e `ownProjectIds` vale `['p1']`. Aluno removido e visitante sem votação pública não leem a cópia. Num ciclo sem cópias, o servidor cria as cinco, e uma segunda chamada cria zero. A cópia existente não aceita alteração com o ciclo aberto, e o aluno não grava cópias. No navegador, com os emuladores e o seed, o painel do aluno 01, a tela de avaliação e a "Visão do aluno" do servidor mostram os projetos, os integrantes e "Seu projeto — avaliação dispensada" na equipe certa, sem erros no console.

**Resíduo aceito.** A cópia mostra os nomes dos integrantes, por decisão de 02/12. **Implantação:** até o servidor abrir a página de um ciclo já aberto, os alunos dele não veem a lista de projetos, porque a cópia ainda não existe.

### SEG-04

**Ciclo com uns 10 projetos ou mais não abria**

| | |
| --- | --- |
| Severidade | Baixa (sem perda de sigilo ou integridade; impacto operacional alto) |
| CWE / OWASP | CWE-703 (tratamento inadequado de condições excepcionais); A10:2025 Mishandling of Exceptional Conditions |
| Afetados | `operations.ts` (`openCycle`, `reopenEditedCycle`, `syncPublicProjects`); `shared/src/cycle.ts` (`chunkByKey`); `shared/src/constants.ts` (`PROJECTS_PER_RULES_BATCH`) |
| Teste | `tests/security/rules.test.ts`, bloco "abertura com muitos projetos"; `tests/unit/shared.test.ts`, bloco "lotes por projeto (SEG-04)" |

**Causa raiz.** A abertura grava participantes e atribuições em lotes de até 450 operações. A regra de cada atribuição lê o projeto (`exists()` e `get()`), e as regras aceitam 20 acessos a documentos por lote. Com as atribuições de muitos projetos no mesmo lote, o limite estourava e o lote inteiro era recusado. A suíte usava só 5 projetos e não pegava o caso.

**Exploração.** Não há atacante: o servidor de uma turma com equipes pequenas, ou com projetos individuais, simplesmente não consegue abrir o ciclo. A mensagem é um `permission-denied` genérico.

**Evidência (antes).** Sonda com 30 alunos:

```text
P4 abrir 8 projetos      OK 210
P4 abrir 11 projetos     FALHOU permission-denied: evaluation error at L571:36 for 'create'
P5 10 equipes de 3       FALHOU permission-denied
P5 15 equipes de 2       FALHOU permission-denied
```

Com o agrupamento desligado, o teste novo falhou com `7 PERMISSION_DENIED`.

**Correção.** `chunkByKey` monta lotes com no máximo 4 projetos distintos (`PROJECTS_PER_RULES_BATCH`). A abertura ordena as atribuições por projeto antes de dividir; a reabertura e a cópia dos projetos usam o mesmo agrupamento.

**Evidência (depois).** Um ciclo de 30 alunos em 15 equipes de 2 abre com 420 atribuições e as 15 cópias, e reabre com um 16º projeto (450 atribuições). Os testes unitários conferem o limite de chaves por lote, a ordem e o tamanho máximo.

**Resíduo aceito.** Mais lotes por abertura: uma turma com 30 projetos individuais faz cerca de 8 lotes de atribuições, em vez de 2.

### Pistas descartadas

- **Aluno removido lendo `projects`:** a primeira sonda tentou remover o aluno por `importMembers`, que não muda a situação de quem já está na turma. Com `setMemberStatus`, a leitura foi negada.
- **Caracteres invisíveis:** a busca encontrou só o BOM (`U+FEFF`) que o código remove das colagens e põe no CSV exportado, de propósito (`shared/src/emails.ts`, `shared/src/projects.ts`, `frontend/src/utils/exporters.ts`).
- **E-mails no bundle:** `ana.souza@…` e `bruno.lima@…` são exemplos fictícios do placeholder da importação de alunos (`ClassPage.tsx`).

### Lacunas residuais

Sem lacunas novas além do aviso de implantação do SEG-03. As anteriores continuam em "Acompanhamento das lacunas".

### Como reproduzir

```powershell
npm run test:rules
```

```powershell
npm run test:unit
```

Os blocos "e-mails dos integrantes nos projetos" e "abertura com muitos projetos" de `tests/security/rules.test.ts` cobrem o SEG-03 e o SEG-04; "lotes por projeto (SEG-04)" de `tests/unit/shared.test.ts` cobre o agrupamento.

## Rodada de 03/12/2026 (segunda)

**Escopo:** sem foco definido. Desde a rodada anterior, só mudaram as correções do SEG-03 e do SEG-04: a cópia dos projetos lida pela turma, a criação de cópias faltantes depois da abertura, a leitura do próprio `participants` e os lotes agrupados por projeto. A rodada foi a esse código e a duas superfícies vizinhas, pouco cobertas: outras operações em lote que poderiam bater no limite de acessos das regras, e ids compostos com e-mail. Feita nos emuladores (`demo-avaliaif`), com dados fictícios.

**Papéis:** dono, co-servidor, servidor de outra turma, alunos ativos, aluno da turma e visitante com `__` no e-mail, e um ciclo de 30 alunos em 15 equipes.

**Bateria base antes da rodada:** typecheck e build verdes, `test:unit` (55), `test:rules` (60) e `npm audit --omit=dev` sem vulnerabilidades. Depois da rodada: `test:unit` (55) e `test:rules` (61).

### Mapa de ataque

| Classe (OWASP API 2023 / Top 10 2025) | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| API5 BFLA / API3 BOPLA no código novo | cópia criada por servidor de outra turma, por aluno, para projeto inexistente, com `memberEmails` embutido; co-servidor sobrescrevendo cópia com o ciclo aberto | Negado nos cinco casos |
| A01 / votação desligada na edição | visitante lendo e contando as cópias e lendo o ciclo depois que a votação pública é desligada numa reabertura; colega continua lendo | Negado ao visitante; colega lê as 5 cópias |
| A10:2025 Limite de acessos em outros lotes | publicação com 15 projetos e painel aberto; dispensas em massa; importação e duplicação de projetos | Sem achado: a publicação lê sempre o mesmo documento por item, e as dispensas usam uma transação por atribuição |
| A10:2025 / A07 Ids compostos com e-mail | aluno da turma e visitante com `__` no e-mail | **SEG-05, corrigido** (o aluno da turma não era afetado) |
| A03:2025, A08, agentes, transporte | `npm audit signatures`, scripts de instalação, `zizmor`, arquivos versionados, `tls-pq.mjs` | Sem mudança desde a rodada anterior |

### SEG-05

**Aluno de fora com "__" no e-mail não votava como público geral**

| | |
| --- | --- |
| Severidade | Baixa (sem perda de sigilo ou integridade) |
| CWE / OWASP | CWE-1286 (validação inadequada da estrutura sintática da entrada); A10:2025 Mishandling of Exceptional Conditions |
| Afetados | `firestore.rules` (`publicEvaluations`, `allow get`) |
| Teste | `tests/security/rules.test.ts`, bloco 'e-mail com "__" no voto do público geral' |

**Causa raiz.** Antes de votar, `savePublicEvaluation` lê o próprio voto, que ainda não existe, pelo id `pub__projeto__e-mail`. A regra conferia que o id se dividisse em exatamente três partes por `__` e que a terceira fosse o e-mail do token. As regras aceitam `_` no e-mail institucional, e um e-mail com `__` gera uma quarta parte.

**Exploração.** Não há atacante: um aluno IFSC de fora da turma com e-mail como `maria__souza@aluno.ifsc.edu.br` abre o ciclo público e recebe "permissão negada" ao votar. O aluno da turma com o mesmo formato avalia normalmente, porque as regras das avaliações reconstroem o id em vez de dividi-lo.

**Evidência (antes).** O teste novo falhou com `evaluation error at L748:25 for 'get'`. Na sonda, o membro com `__` enviou a avaliação, e o visitante com `__` teve negados o voto e a leitura do próprio voto.

**Correção.** A regra reconstrói o id esperado: `evalId == 'pub__' + evalId.split('__')[1] + '__' + myEmail()`. O id do projeto não contém `_` (as regras de `projects` exigem `[a-z0-9-]`), então a segunda parte é sempre o projeto, e o resto precisa ser exatamente o e-mail do token.

**Evidência (depois).** O visitante com `__` vota, relê o próprio voto inexistente de outro projeto, e o servidor vê um voto dele. Outro aluno não lê esse voto, nem pelo id legítimo nem por um id forjado que embute parte do e-mail (`pub__p2__maria__souza@…`, lido por `souza@…`).

**Resíduo aceito.** Nenhum.

### Pistas descartadas

- **Publicação com muitos projetos:** a regra de `results`, `board` e `overview` lê a publicação e o ciclo, os mesmos documentos para todos os itens. Com 15 projetos, a publicação concluiu e o aluno carregou o painel com 15 projetos.
- **Dispensa de vários alunos:** `waiveStudents` grava uma transação por atribuição, cada uma com a própria auditoria, e não acumula acessos.

### Lacunas residuais

Sem lacunas novas. O prompt ganhou dois itens de superfície (lotes que leem um documento por item e ids compostos com e-mail) e um aviso sobre emuladores presos no Windows.

### Como reproduzir

```powershell
npm run test:rules
```

O bloco 'e-mail com "__" no voto do público geral' de `tests/security/rules.test.ts` cobre o SEG-05.

## Rodada de 03/12/2026 (terceira)

**Escopo:** sem foco definido. O código não mudou desde a rodada anterior; mudaram as configurações do GitHub e do Firebase (ver "Acompanhamento das lacunas"). A rodada foi às superfícies menos cobertas: agregações `count()` por papel, co-servidor imposto na criação da turma, valores numéricos extremos, o que o público geral vê depois da publicação e a nota do servidor depois da publicação. Feita nos emuladores (`demo-avaliaif`), com dados fictícios.

**Papéis:** dono, co-servidor, servidor de outra turma, servidor incluído como co-servidor sem pedir, alunos ativos, aluno removido e visitante de fora.

**Bateria base antes da rodada:** typecheck e build verdes, `test:unit` (55), `test:rules` (61) e `npm audit --omit=dev` sem vulnerabilidades. Depois da rodada: `test:unit` (55) e `test:rules` (62).

### Mapa de ataque

| Classe (OWASP API 2023 / Top 10 2025) | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| API3 / agregações `count()` | `publicEvaluations`, `publicProjects`, `assignments`, `evaluations`, `participants`, `members` (coleção e grupo) e `cycles`, por visitante, aluno ativo, aluno removido e servidor de outra turma | Só contam o que já podem listar: o próprio voto, a própria matrícula e as cópias dos projetos com a votação aberta. Os demais foram negados |
| API5 BFLA / co-servidor | servidor cria turma com outro servidor em `editorEmails` | Permitido por desenho (ver pistas) |
| API8 / tipos e limites | notas `NaN` e `Infinity` na avaliação e na nota do servidor; `-0` e `1e-300` | `NaN` e `Infinity` negados; `-0` e `1e-300` aceitos, dentro da escala |
| A01 / público depois da publicação | visitante lendo a publicação ativa e o painel | Negado |
| A04 / A09 Integridade e registro | nota do servidor alterada pelo dono ou co-servidor depois da publicação e no arquivamento | **SEG-06, corrigido** |
| A02 / perfis | aluno trocando `role` para `staff` | Negado |
| A03:2025, A08, agentes, transporte | `npm audit signatures` (849 assinaturas e 140 atestações), scripts de instalação (`@firebase/util`, `core-js`, `protobufjs`), pacotes RSC ausentes, Vite 8.4.0, `zizmor` sem achados, caracteres invisíveis só onde esperado, `tls-pq.mjs` | Sem mudança desde a rodada anterior |

### SEG-06

**Nota do servidor alterável depois da publicação, sem auditoria**

| | |
| --- | --- |
| Severidade | Baixa (papel com gestão legítima; a versão publicada não muda) |
| CWE / OWASP | CWE-778 (registro insuficiente) e CWE-284 (controle de acesso inadequado); A09:2025 Falhas de registro e alerta, A01:2025 |
| Afetados | `firestore.rules` (`staffGrades`), `frontend/src/pages/staff/cycle/ResultsTab.tsx` |
| Teste | `tests/security/rules.test.ts`, bloco "nota do servidor depois da publicação" |

**Causa raiz.** A regra de `staffGrades` aceitava a gravação do dono e dos co-servidores em qualquer situação do ciclo, sem registro de quem mudou. A aba Resultados mostrava o campo editável também com o ciclo publicado ou arquivado.

**Exploração.** Depois da publicação, um co-servidor troca a nota do servidor de um projeto. A publicação guarda a nota antiga, mas a aba Resultados e o relatório "Notas consolidadas" (exportado em CSV, Excel e PDF) leem `staffGrades` ao vivo e passam a mostrar a nova, sem registro na auditoria. A proposta pede que notas publicadas não sejam alteradas em silêncio e que operações críticas fiquem na auditoria (RN31).

**Evidência (antes).** Na sonda, o co-servidor gravou a nota com o ciclo publicado e com o ciclo arquivado. O teste novo falhou nas regras antigas com "Expected request to fail, but it succeeded" na primeira tentativa do co-servidor depois da publicação (`rules.test.ts:1046`).

**Correção.** A nota do servidor só é gravada com o ciclo aberto, em edição ou encerrado. Para corrigi-la depois da publicação, o servidor revoga a publicação com justificativa, o que fica na auditoria (`cycle.revoke`), corrige a nota e publica de novo (`cycle.publish`). Na aba Resultados, o campo fica desabilitado depois da publicação, com essa orientação.

**Evidência (depois).** O teste passa: dono e co-servidor gravam com o ciclo aberto e encerrado; depois da publicação, os dois recebem negado; depois da revogação, o co-servidor corrige; a nova publicação traz a nota corrigida; com o ciclo arquivado, a gravação é negada. No navegador, com os emuladores e o seed, o ciclo publicado mostra os cinco campos desabilitados e a orientação.

**Resíduo aceito.** Antes da publicação, a nota continua sem registro de quem a gravou, como as demais configurações do servidor. As notas já gravadas em ciclos publicados ficam como estão; só deixam de mudar.

### Pistas descartadas

- **Co-servidor imposto na criação da turma:** um servidor pode criar uma turma com outro servidor em `editorEmails`, e ela aparece no painel do incluído. É o mesmo poder que o dono já tem ao incluir co-servidores, sem aceite. A tela mostra a etiqueta "Compartilhada" e o e-mail do responsável, e o incluído não perde acesso a nada.
- **Aluno removido lendo as cópias dos projetos:** com a votação pública ligada, ele é público geral, como registrado nas rodadas de 02/12/2026.
- **E-mails no bundle e caracteres invisíveis:** os exemplos fictícios do placeholder e o BOM das colagens e do CSV, já conhecidos; o BOM aparece também no teste de colagem acrescentado no SEG-03.

### Lacunas residuais

- **Co-servidor sem aceite e sem saída própria:** o incluído não confirma a inclusão nem se retira da turma; só o responsável altera a lista. Fica como decisão de produto.

### Como reproduzir

```powershell
npm run test:rules
```

O bloco "nota do servidor depois da publicação" de `tests/security/rules.test.ts` cobre o SEG-06.

## Rodada de 03/12/2026 (quarta)

**Escopo:** sem foco definido. O código das regras não mudou desde a rodada anterior. A rodada foi às superfícies que nenhuma rodada tinha coberto: os recortes por público da publicação (turma e público geral) frente ao mínimo de divulgação, os modelos de avaliação (`evaluationTemplates`) e os perfis (`users`). Feita nos emuladores (`demo-avaliaif`) e em testes de unidade, com dados fictícios.

**Papéis:** dois servidores, aluno, conta externa, conta com e-mail em maiúsculas no token e, na publicação, uma equipe que recebe três avaliações da turma e um único voto do público geral.

**Bateria base antes da rodada:** typecheck e build verdes, `test:unit` (55), `test:rules` (62) e `npm audit --omit=dev` sem vulnerabilidades. Depois da rodada: `test:unit` (58) e `test:rules` (62).

### Mapa de ataque

| Classe (OWASP API 2023 / Top 10 2025) | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| API3 / A01: inferência por diferença | `buildPublication` em `shared/src/publication.ts`: resultado principal e recortes `byAudience` em `results` e `board` | **SEG-07, corrigido** |
| API1 BOLA / modelos | servidor lendo, listando, alterando, regravando com o próprio `ownerUid` e excluindo o modelo de outro; aluno criando modelo; modelo criado em nome de outro; dono transferindo o modelo | Negado em todos os casos |
| API1 / API3 perfis | aluno lendo o perfil do servidor; servidor listando `users`; conta externa criando perfil; perfil em uid alheio; e-mail do perfil em maiúsculas; aluno com `role: staff` | Negado em todos os casos |
| A03:2025, A08, agentes | `npm audit signatures` (849 assinaturas e 140 atestações), scripts de instalação (`@firebase/util`, `core-js`, `protobufjs`), pacotes RSC ausentes, Vite 8.4.0, `zizmor` sem achados, nenhum caractere invisível novo, arquivos de agentes sem mudança fora dos PRs revisados, `frontend/dist` sem sourcemaps nem token de depuração | Sem mudança desde a rodada anterior |
| Transporte | `tls-pq.mjs`, `curl -I` do site | Sem mudança: X25519MLKEM768 nos oito hosts; `github.io` só TLS 1.2 e 1.3; serviços do Google ainda aceitam 1.0 e 1.1; `http://` redireciona com 301; sem HSTS |
| Consoles | Firebase, Google Cloud e GitHub, pelo Chrome e por `gh api` | Sem mudança na configuração; recomendações sobre a conta do GitHub (ver "Acompanhamento das lacunas") |

### SEG-07

**Recorte retido reconstruído por diferença entre o resultado principal e o outro recorte**

| | |
| --- | --- |
| Severidade | Média (anula o mínimo de divulgação, que protege o anonimato, para quem já lê o resultado: a equipe e, no modo aberto, a turma) |
| CWE / OWASP | CWE-202 (exposição de dados sensíveis por consultas de dados) e CWE-359 (exposição de informação privada); API3:2023, A01:2025 |
| Afetados | `shared/src/publication.ts` (`buildPublication`), `frontend/src/utils/projectReport.ts` (texto) |
| Teste | `tests/unit/shared.test.ts`, bloco "recortes por público abaixo do mínimo" |

**Causa raiz.** Com votos do público geral, a publicação guarda o resultado principal (todas as avaliações) e os recortes "turma" e "público geral". Cada um aplicava o mínimo de divulgação sozinho. Se um recorte ficava abaixo do mínimo e o outro não, o principal e o recorte maior mostravam os comentários e a distribuição, e a diferença entre os dois era exatamente o recorte retido.

**Exploração.** Com mínimo 3, a equipe recebe três avaliações da turma e um voto do público geral. O resultado principal (4 avaliações) mostra quatro comentários; o recorte da turma (3) mostra três; o recorte do público geral aparece retido. A equipe subtrai as listas e lê o comentário do único voto de fora, sabendo que veio de uma única pessoa. No modo aberto, o painel (`board`) repete os recortes e a turma inteira faz a mesma conta para todos os projetos. O mesmo vale para a distribuição das notas e para o caso inverso (poucos votos da turma e muitos de fora).

**Evidência (antes).** O teste novo falhou no código anterior, no resultado do projeto e no painel, com o comentário do voto de fora recuperado pela subtração: "Expected [] / Received ['comentário do único voto de fora']".

**Correção.** Quando algum recorte de um projeto tem avaliações abaixo do mínimo, todos os recortes desse projeto retêm a distribuição e os comentários. O resultado principal continua com o próprio mínimo. Com todos os recortes acima do mínimo, nada muda. O texto do relatório por projeto passou a dizer que a retenção pode vir de outro recorte.

**Evidência (depois).** O teste passa: o resultado e o painel não permitem recuperar o comentário por diferença, a distribuição do recorte da turma fica vazia, e com três votos de cada público os dois recortes continuam divulgados.

**Resíduo aceito.**

- **Médias por recorte:** as estatísticas e as médias por critério continuam publicadas mesmo abaixo do mínimo, como no resultado principal (decisão anterior). Com um único voto de fora, a média do recorte é a nota dessa pessoa.
- **Publicações já gravadas:** os documentos publicados são imutáveis. Uma publicação feita antes da correção, com votos do público geral, continua com os recortes antigos até ser republicada.
- **Tela:** a mudança não foi conferida no navegador, porque o `seed` não tem votos do público geral. A tela usa o mesmo indicador `withheld`, já exibido para grupos pequenos.

### Pistas descartadas

- **"Visão do aluno" guardando o e-mail do aluno:** fica no `sessionStorage` do navegador do próprio servidor, por aba, e some ao fechá-la.
- **Conteúdo livre em `publicProjects` e nos modelos:** só o servidor grava (nomes, descrições, critérios), dentro do modelo de confiança; o documento tem o limite de 1 MiB do Firestore.
- **E-mail com caracteres Unicode que viram ASCII com `lower()`:** as contas institucionais são geridas pelo IFSC, e o e-mail do perfil e da matrícula precisa casar com a expressão `[a-z0-9._%+-]`.

### Lacunas residuais

- **Escopo do app Render na conta do GitHub:** conferido depois, com a passkey do responsável: acesso só a outro repositório.

### Como reproduzir

```powershell
npm run test:unit
```

O bloco "recortes por público abaixo do mínimo" de `tests/unit/shared.test.ts` cobre o SEG-07.

## Rodada de 04/12/2026

**Escopo:** as mudanças do PR leobravoe/avaliaif#34: o diretório de turmas visíveis (`classDirectory`), os pedidos de inclusão (`joinRequests`, inclusive a consulta de grupo do aluno) e a liberação por projeto (`releasedProjects`, `lastRelease`, `cycle.releaseAll`, `project.release` e `project.unrelease`). É a primeira coleção que um aluno grava fora das turmas em que está. Feita nos emuladores (`demo-avaliaif`), com dados fictícios.

**Papéis:** dois servidores com uma turma cada, co-servidor e ex-co-servidor, aluno ativo, aluno removido, alunos de fora (até 240), conta sem e-mail verificado e conta por senha.

**Bateria base antes da rodada:** typecheck e build verdes, `test:unit` (63), `test:rules` (82) e `npm audit --omit=dev` sem vulnerabilidades. Depois da rodada: `test:unit` (63) e `test:rules` (83).

**Resultado:** nenhum achado. 64 sondas, todas com o resultado esperado; as que valem como regressão entraram em `tests/security/pedidos-e-liberacao.test.ts`.

### Mapa de ataque

| Classe (OWASP API 2023 / Top 10 2025) | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| API1 BOLA / pedidos | pedido com id de outro aluno; leitura e listagem de pedidos alheios; outro servidor e ex-co-servidor listando ou decidindo; consulta de grupo sem filtro, com e-mail alheio e do servidor por `classId` | Negado em todos os casos; a consulta do próprio aluno funciona |
| API3 / agregações | `count()` de pedidos da turma pelo aluno e da consulta de grupo com e-mail alheio | Negado |
| API3 mass assignment / API6 fluxo | aluno se autoaprova, cria a própria matrícula, apaga ou cancela pedido recusado, reenvia recusado; servidor aceita sem matrícula, com `decidedBy` de outro ou troca o e-mail do pedido; nome diferente do token; mensagem de 301 caracteres; membro ativo pedindo; turma fora do diretório ou arquivada | Negado em todos os casos; aceito e removido pode pedir de novo, como previsto |
| API1 / SEG-01 diretório | campos lidos pelo aluno (só os nove da turma, sem e-mail de aluno); entrada com nome diferente da turma, campo extra, de turma alheia, gravada ou apagada por outro servidor ou ex-co-servidor; regravada com a turma arquivada; leitura por conta não verificada | Negado; o aluno lê só a cópia mínima |
| API5 / SEG-02 liberação | aluno ou outro servidor liberando; liberação sem auditoria, de dois projetos, de projeto inexistente, com horário forjado, com auditoria de alvo ou ação trocada; `lastRelease` com `@`; "Liberar todos" sem auditoria, mudando outra configuração, voltando de `all` para `manual` ou com valor inválido; avaliação antes da liberação | Negado; a avaliação passa depois da liberação |
| A10:2025 limite de acessos (SEG-04) | aceite em lote: cada pedido lê a matrícula com `getAfter()`; 40, 120 e 240 pedidos de uma vez (o lote vai até 225 pares); recusa de 20 e 60 | Aceitos sem erro: os acessos a documentos do próprio lote não contaram para o limite de 20 no emulador |
| A03:2025, A08, agentes | `npm audit signatures` (859 assinaturas e 146 atestações), scripts de instalação (os mesmos quatro, negados), `uvx zizmor --offline` sem achados, caracteres invisíveis só nos BOM esperados, bundle sem sourcemaps nem dados do emulador | Sem mudança; o `npm audit` de desenvolvimento ganhou um aviso alto do `tar` (até 8.0.1) e um alerta do Dependabot (`glob`), ambos só no `firebase-tools` |
| Transporte | `tls-pq.mjs`, `curl -I` do site | Sem mudança: X25519MLKEM768 nos oito hosts; `http://` redireciona com 301; sem HSTS |
| Consoles | GitHub por `gh api`; Firebase e Google Cloud pelo Chrome | GitHub sem mudança (ruleset ativo, actions só por SHA, `GITHUB_TOKEN` só leitura, sem segredos nem deploy keys). Firebase e Google Cloud não conferidos: o Claude in Chrome não estava conectado |

### Pistas descartadas

- **Diretório desatualizado:** a cópia em `classDirectory` é mantida pelo cliente (`updateClass` grava a turma e a entrada no mesmo lote); as regras conferem a entrada quando ela é gravada, não quando a turma muda. Uma turma renomeada ou arquivada por outro caminho continua no diretório com os dados anteriores. Só aparecem dados que o próprio servidor escolheu, e o pedido para turma arquivada é recusado (`classActive`). O servidor apaga a entrada em "Pedidos de inclusão".
- **E-mail do servidor no diretório:** `ownerEmail` é institucional de servidor e aparece por decisão do PR #34, para o aluno saber a quem pedir.
- **Pedidos repetidos:** cancelar e pedir de novo grava sempre o mesmo documento. O volume de gravações de um aluno é a lacuna "Limite de requisições", já aceita.
- **Mensagem do aluno:** texto livre de até 300 caracteres, exibido ao servidor como texto pelo React, sem `dangerouslySetInnerHTML`.
- **Horários em `releasedProjects`:** o aluno vê quando cada projeto foi liberado; não há e-mail nem dado de outro aluno no mapa.

### Lacunas residuais

- **Limite de acessos em produção:** o aceite de 240 pedidos foi confirmado só no emulador, que no SEG-04 reproduziu o limite de produção. O teste novo aceita 30 pedidos num lote e falha se os `getAfter()` passarem a contar.
- **Consoles do Firebase e do Google Cloud:** não conferidos nesta rodada (Chrome desconectado). As regras e o índice de `joinRequests` foram publicados antes do merge do PR #34.

### Como reproduzir

```powershell
npm run test:rules
```

Os blocos "diretório de turmas", "pedidos de inclusão" e "liberação por projeto" de `tests/security/pedidos-e-liberacao.test.ts` cobrem esta rodada.

## Rodada de 06/12/2026

**Escopo:** o espelho da liberação `classes/{c}/cycles/{cy}/release/state` (PR leobravoe/avaliaif#39), os limites que protegem a cota (`writes` da avaliação, `revision` do voto público, `asks` dos pedidos e intervalo do perfil, PR leobravoe/avaliaif#36), `classDirectory` e `joinRequests` revistos depois desses PRs, e o App Check com reCAPTCHA Enterprise (PR leobravoe/avaliaif#40). Feita nos emuladores (`demo-avaliaif`), com dados fictícios; o site publicado e os consoles só foram lidos.

**Papéis:** dono da turma, outro servidor com turma própria, co-servidor e ex-co-servidor, aluno ativo, aluno removido, aluno de fora com e sem votação pública, conta sem e-mail verificado e conta `gmail.com`.

**Bateria base antes da rodada:** typecheck e build verdes, `test:unit` (70), `test:rules` (94) e `npm audit --omit=dev` sem vulnerabilidades. Depois da rodada: `test:unit` (70) e `test:rules` (99).

**Resultado:** nenhum achado. Todas as sondas tiveram o resultado esperado; as que valem como regressão entraram em `tests/security/pedidos-e-liberacao.test.ts` (espelho) e `tests/security/cota.test.ts` (contador e perfil).

### Mapa de ataque

| Classe (OWASP API 2023 / Top 10 2025) | Onde no AvaliaIF | Resultado |
| --- | --- | --- |
| API1 BOLA / espelho | leitura e gravação do `release/state` por outro servidor, ex-co-servidor, aluno removido, conta não verificada e conta externa; listagem e `count()` da subcoleção; outro id de documento | Negado; o co-servidor grava enquanto está na turma |
| API3 mass assignment / espelho | mapa com projeto a mais ou a menos, modo ou status diferentes do ciclo, horário do cliente, campo extra, tipos errados (`releasedProjects` como texto, `mode` nulo), ciclo inexistente, exclusão | Negado; só a cópia fiel do ciclo depois do lote é aceita |
| API5 / API6 fluxo | aluno gravando o ciclo e o espelho no mesmo lote para se liberar; servidor liberando no ciclo com espelho divergente; ciclo em rascunho | Negado; no rascunho o servidor pode espelhar e o aluno não lê |
| A10:2025 / API4 cota | contador `writes` omitido numa regravação inteira, reiniciado em 1, como texto, documento apagado, avaliação nova para projeto não atribuído; perfil apagado, recriado ou regravado dentro do intervalo; `asks` e `revision` (já cobertos em `cota.test.ts`) | Negado em todos os casos |
| API1 / diretório e pedidos | os blocos "diretório de turmas" e "pedidos de inclusão" rodados de novo sobre as regras com os limites de cota | Sem mudança |
| API8 / App Check | bundle publicado (chave do site pública, sem token de depuração nem sourcemaps), CSP com o reCAPTCHA só quando há chave, token de depuração só em `localhost` | Sem achado; ver "Pistas descartadas" |
| A03:2025, A08, agentes | `npm audit signatures` (859 assinaturas e 146 atestações), scripts de instalação (os mesmos quatro, negados), `uvx zizmor --offline` sem achados, sem caracteres invisíveis, pacotes RSC ausentes | Sem mudança; `npm audit` de desenvolvimento com 15 avisos, todos no `firebase-tools` |
| Transporte | `tls-pq.mjs` com os dois hosts novos do App Check (`content-firebaseappcheck.googleapis.com` e `www.google.com`), `curl -I` do site | X25519MLKEM768 nos dez hosts; GitHub só TLS 1.2 e 1.3; `http://` redireciona com 301; sem HSTS |
| Consoles | GitHub por `gh api`; Firebase e Google Cloud pelo Chrome, só leitura | Sem mudança indevida; ver "Acompanhamento das lacunas" |

### Pistas descartadas

- **Espelho desatualizado:** se o espelho ficar para trás (gravado por uma versão antiga do site, por exemplo), só a tela do aluno mostra o estado anterior. As regras da avaliação continuam lendo o documento do ciclo, e a tela só aceita o espelho com `updatedAt` igual ou mais novo que o ciclo carregado.
- **Token de depuração do App Check no bundle:** o código do SDK que lê `FIREBASE_APPCHECK_DEBUG_TOKEN` vem no bundle, mas o site só o liga em desenvolvimento e nenhum valor é publicado. A chave do site do reCAPTCHA é pública por natureza e restrita a `leobravoe.github.io`.
- **Mudança na regra 6 do AGENTS.md:** a inclusão do App Check foi pedida pelo responsável e registrada em DECISIONS (06/12/2026), sem faturamento.
- **Papel novo na conta de serviço:** `firebase-adminsdk` ganhou "Administrador do Firebase App Check" ao registrar o app no App Check. A conta continua sem chaves.

### Lacunas residuais

- **App Check não aplicado ao Firestore:** está em monitoramento. Até a aplicação, um script com a API key e uma conta institucional válida continua lendo e gravando dentro das regras.
- **Cota do reCAPTCHA Enterprise:** 10.000 avaliações por mês sem custo. Com token de 12 horas, cada navegador gasta cerca de duas por dia; um uso muito maior que o previsto faria a troca do token falhar, e com o App Check aplicado isso bloquearia o site.
- **Leituras de usuários legítimos:** continuam sem teto nas regras; os limites desta fase são de gravação (lacuna "Limite de requisições").
- **Alerta do Dependabot do `glob`:** só no `firebase-tools`; dispensado no mesmo dia, depois desta rodada (ver "Riscos residuais da cota").

### Como reproduzir

```powershell
npm run test:rules
```

```powershell
node scripts/seguranca/tls-pq.mjs
```

O bloco "espelho da liberação (release/state)" de `tests/security/pedidos-e-liberacao.test.ts` e os blocos de `tests/security/cota.test.ts` cobrem esta rodada.

## Acompanhamento das lacunas

Situação atual das lacunas residuais das rodadas acima. Ao fechar uma, atualize a linha e registre no ROADMAP.

| Lacuna | Situação |
| --- | --- |
| `@grpc/grpc-js` vulnerável dentro de `@firebase/firestore` | Fechada em 01/12/2026: `overrides` do npm força a 1.14.7. `npm audit --omit=dev` sem vulnerabilidades. Retire o override quando o `firebase` passar a exigir uma versão corrigida |
| Dependências de desenvolvimento (`firebase-tools`) | Aceita em 03/12/2026: restam `@opentelemetry/core`, `glob`, `minimatch`, `tar` e `uuid`, só no `firebase-tools`, fora do site estático. Nenhuma versão do `firebase-tools`, nem a 15.38.0, sai do `tar` 7, e ele só usa o `tar` no deploy do App Hosting, que o projeto não usa. Os 19 alertas do Dependabot foram dispensados com o motivo (16 de `tar` como código não usado; 2 de `minimatch` e 1 de `uuid` como risco tolerável). O Dependabot propõe atualizações semanais com espera de 7 dias (`.github/dependabot.yml`). Revista em 04/12/2026: `websocket-driver` corrigido (0.8.3); a correção do `tar` agora existe no `tar` 8, publicado em 28/11/2026, mas o `firebase-tools` (até a 15.38.1) ainda exige o `tar` 7, e forçar a versão maior por override, sem uso comprovado, fica de fora. Revista em 04/12/2026, na rodada da tarde: novo aviso alto do `tar` (até 8.0.1) e um alerta aberto do Dependabot (`glob`, GHSA-c6wh-w8c3-cv3g), ambos só no `firebase-tools`; o alerta espera a dispensa pelo responsável, com o mesmo motivo dos anteriores |
| Actions fixadas por tag | Fechada em 01/12/2026: `setup-node`, `setup-java`, `configure-pages`, `upload-pages-artifact` e `deploy-pages` fixadas por SHA da mesma versão maior, com a tag em comentário. Em 03/12/2026, atualizadas para as versões que rodam em Node 24 (`setup-node` v7.2.0, `setup-java` v6.3.0, `configure-pages` v6.0.0, `upload-pages-artifact` v5.0.0, `deploy-pages` v5.0.1), ainda por SHA. Quem atualiza: o responsável, conferindo as notas de versão |
| Moderação sem histórico | Fechada em 01/12/2026: cada moderação grava `evaluation.moderate` na auditoria, na mesma escrita, e `moderation/{evalId}.auditId` aponta para o registro; as regras exigem o vínculo nos dois sentidos. O histórico da aba Publicação mostra o que ficou oculto e o motivo |
| CSP | Fechada em 03/12/2026: `<meta http-equiv>` gerada no build por `frontend/vite.config.ts`, testada no build com os emuladores (login, resultados, PDF) e no site publicado, com a conta real (login pela janela do Google e páginas do servidor sem violações). Sem `frame-ancestors` nem relatórios, que a meta não aceita |
| Limite de requisições | Aceita: o plano Spark não tem servidor para aplicá-lo. Reduzida em 06/12/2026: consulta ao diretório limitada a 100 turmas, aviso de prazo longe da renovação da cota e registro das leituras no Cloud Logging, que identifica a conta (ver "Riscos residuais da cota") |
| Domínio do Google Workspace (`hd`) | Aceita: o token do Firebase não traz o claim; o e-mail verificado exige acesso à caixa institucional |
| Console do Firebase e do Google Cloud | Conferida em 02/12/2026 e de novo em 03/12/2026. Provedores: só Google. Ações do usuário: proteção contra enumeração de e-mails ligada; inscrição e exclusão ligadas (o login Google cria a conta no primeiro acesso). Domínios autorizados: `avaliaif-516321.firebaseapp.com`, `leobravoe.github.io` e `avaliaif-516321.web.app` (padrão, o console não permite remover; sem Hosting, nada é servido nele). `localhost` removido em 03/12/2026: o desenvolvimento usa os emuladores, e a chave já recusava chamadas de `localhost`. API key "Browser key": restrita aos referenciadores `https://leobravoe.github.io/*` e `https://avaliaif-516321.firebaseapp.com/*` e às APIs Identity Toolkit, Token Service e Cloud Firestore. Cliente OAuth: origens e redirecionamento padrão do Firebase. Conta de serviço `firebase-adminsdk` sem chaves; IAM só com o responsável e essa conta. App Check: não adotado, por decisão de 03/12/2026 (AGENTS limita o Firebase a Authentication e Firestore). Conferida de novo pelo Chrome na quarta rodada de 03/12/2026, sem mudança. Não conferida na rodada de 04/12/2026 (Chrome desconectado). Conferida pelo Chrome em 06/12/2026, depois do App Check: provedores, domínios e ações do usuário sem mudança; API key "Browser key" com os dois referenciadores e quatro APIs (Identity Toolkit, Token Service, Cloud Firestore e Firebase App Check); chave do reCAPTCHA Enterprise "AvaliaIF Web (App Check)" restrita a `leobravoe.github.io`; App Check com Authentication em monitoramento (100% verificados) e Firestore "Não aplicado"; conta de serviço `firebase-adminsdk` sem chaves, agora também com "Administrador do Firebase App Check"; IAM só com o responsável e essa conta. Ao registrar o app no App Check, foi aceito o aviso de termos do Google Cloud, com autorização do responsável; o projeto continua no Spark |
| Configurações do GitHub | Conferidas e ajustadas em 03/12/2026. Pages: origem GitHub Actions, "Enforce HTTPS" obrigatório no domínio padrão, sem domínio próprio. Ambiente `github-pages`: só a `main` publica. Actions: `GITHUB_TOKEN` só leitura por padrão, Actions sem permissão de aprovar PR, sem segredos nem deploy keys. Ajustado: só actions do GitHub (`actions/*`) e com SHA completo obrigatório; aprovação para todo colaborador externo em PR de fork; ruleset "Proteção da main" (sem exclusão nem force push, PR obrigatório sem aprovação mínima, checks `testes` e `validar` verdes, sem lista de exceção); grafo de dependências, alertas do Dependabot, secret scanning com push protection e reporte privado de vulnerabilidades ligados. Conta com passkey e app autenticador. App instalado: ChatGPT Codex Connector, mantido por decisão do responsável. Na quarta rodada de 03/12/2026, a configuração do repositório estava igual. Na conta: uma chave SSH ("SSH laptop", leitura e escrita), nenhum token clássico, um token granular já expirado, os apps instalados ChatGPT Codex Connector e Render, e seis apps OAuth autorizados, dos quais ChatGPT Verification e Cursor nunca usados e JetBrains e Visual Studio Code sem uso há dois anos. Em 03/12/2026, com aprovação do responsável: revogados os apps OAuth ChatGPT Verification, Cursor, JetBrains e Visual Studio Code (ficaram Git Credential Manager e GitHub CLI); token expirado excluído pelo responsável; app Render conferido, com acesso só a outro repositório (`MedCli`), sem acesso ao AvaliaIF. Em 06/12/2026, por `gh api`: ruleset ativo, actions só por SHA, `GITHUB_TOKEN` só leitura, sem segredos, deploy keys nem webhooks, HTTPS obrigatório, secret scanning com push protection e reporte privado ligados; um alerta aberto do Dependabot (`glob`, desenvolvimento) |
| Regras em produção | Publicadas pelo responsável depois de cada correção; a última publicação inclui a saída do co-servidor e o autor da nota (03/12/2026). As cópias dos projetos do SEG-03 foram criadas abrindo como servidor os três ciclos reais em 03/12/2026 |
| Criptografia pós-quântica no transporte | Do provedor. Em 03/12/2026, troca de chaves X25519MLKEM768 em todos os hosts do app; certificados e tokens ainda clássicos. Repetir `tls-pq.mjs` a cada rodada. Em 06/12/2026, o script passou a incluir os hosts do App Check; X25519MLKEM768 nos dez |
| HSTS e cabeçalhos no GitHub Pages | Aceita: o Pages não permite cabeçalhos; HTTPS por redirecionamento 301 e "Enforce HTTPS" |
| TLS 1.0 e 1.1 nos serviços do Google | Do provedor: aceitos para clientes antigos; navegadores atuais não os negociam |
| Co-servidor sem aceite e sem saída própria | Fechada em 03/12/2026: o co-servidor deixa a turma sozinho; a inclusão continua sem aceite prévio, por decisão do responsável |
| Scripts de instalação de dependências | Fechada em 04/12/2026: `allowScripts` no `package.json` nega os quatro (`core-js`, `protobufjs`, `re2` e `@firebase/util`), nenhum necessário ao projeto, e `.npmrc` liga `strict-allow-scripts`: um pacote novo com script faz o `npm ci` falhar até ser revisado. Vale com npm 11.20 ou superior (`engines`) |

## Riscos residuais da cota (06/12/2026)

Análise feita depois da rodada de pentest de 06/12/2026. Nenhum dos riscos abaixo expõe ou altera dados além do que as regras permitem, e o plano Spark não gera cobrança; o que resta é disponibilidade.

| Risco | Impacto | Tratamento |
| --- | --- | --- |
| Leituras em laço por uma conta institucional válida (50 mil por dia) | Site fora do ar para todos até a renovação da cota (05:00 em Brasília no inverno dos EUA, 04:00 no verão); um prazo nesse intervalo exige reabrir o ciclo | Consulta ao diretório limitada a 100 turmas (`request.query.limit`); aviso no campo de prazo quando ele fica a mais de 8 horas da renovação; registro das leituras no Cloud Logging, que identifica a conta |
| App Check aplicado e cota do reCAPTCHA (10 mil avaliações por mês, por organização, sem faturamento) | Esgotada, toda troca de token falha até o dia 1º; com o App Check aplicado ao Firestore, o site para até desligar a aplicação no console. Um script num navegador automatizado no domínio do site pode gastar a cota | Token com 5 dias (antes, 12 horas); App Check ainda só em monitoramento; aplicar apenas com o uso do mês bem abaixo do limite |
| Token do App Check copiado do navegador | Um aluno decidido reaproveita o token por até 5 dias em um script; o App Check só barra quem nunca abriu o site | Aceito: o token não dá acesso sem o login, e as regras continuam valendo |
| Falha de configuração com o App Check aplicado | Depois de um 403 na troca do token, o SDK fica um dia sem tentar naquele navegador | Conferir a API key e a chave do reCAPTCHA antes de aplicar; a volta é desligar a aplicação |
| Sem HSTS no GitHub Pages | Só para quem digita `http://` numa rede hostil | Aceito; divulgar sempre o link com `https://` |
| Alerta do Dependabot do `glob` (GHSA-c6wh-w8c3-cv3g) | Nenhum no site: só no `firebase-tools` | Dispensado em 06/12/2026 como risco tolerável |

O registro das leituras guarda o e-mail e o uid de quem leu por 30 dias, no projeto do responsável. Para achar a conta que gastou a cota, no Logs Explorer: `protoPayload.serviceName="firestore.googleapis.com"` e `logName:"data_access"`, agrupando por `protoPayload.authenticationInfo.thirdPartyPrincipal`.

## Certificados de colocação (07/12/2026)

A emissão de certificados abre a primeira leitura sem login do projeto. Superfície e defesas:

| Ameaça | Defesa | Teste |
| --- | --- | --- |
| Enumerar certificados ou emissões | `list` negado em `certificates`; em `certificateIssues`, só o dono da turma lista. Código de 80 bits aleatório | `certificados.test.ts`: listagem sem login recusada |
| Descobrir e-mails de alunos pela validação | O e-mail fica só em `certificateHolders`, legível pelo dono e pelo próprio aluno | Idem: validação sem login não recebe e-mail |
| Servidor forjar colocação, nome ou autor | O certificado é cruzado com o resultado publicado e a matrícula (`getAfter` do titular, `audienceEmails`, `rank` ou `categoryRank`, limite `topN`) | Idem: outra posição, não autor e outro nome recusados |
| Assinar em nome de outra pessoa | Cada assinatura só grava a chave do próprio uid, com nome e e-mail iguais aos do token e `request.time` | Idem: coassinatura |
| Co-servidor assinar sem ter sido escolhido ou mudar quem assina | Só e-mails de `signers` coassinam; a lista (1 a 3 servidores da turma, sem repetição, com quem emite) só muda pelo responsável ou por quem emitiu, com auditoria `certificates.signers` ligada à transição, e a troca só retira assinaturas, nunca acrescenta | `certificados.test.ts`, "assinantes escolhidos": não escolhido recusado, lista forjada recusada, troca auditada, limite de 3, emissão antiga sem lista |
| Certificado continuar válido depois de mudar a nota | Republicar ou revogar exige que a emissão já esteja revogada; a interface revoga antes, com auditoria | Idem: republicação e revogação |

Lacuna residual: um PDF pode ser editado por quem o recebe. Por isso a autenticidade vale pela página de validação, não pelo arquivo, e o rodapé do certificado diz isso.
