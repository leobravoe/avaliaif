# Protocolo dos vídeos de ajuda

Os vídeos de passo a passo do AvaliaIF são gerados por scripts versionados em `scripts/videos/`. Toda gravação segue este protocolo, para que qualquer pessoa consiga regravar um vídeo quando a interface mudar e para que nenhum dado real de aluno chegue ao repositório.

## Vídeos e onde aparecem

| Vídeo (`id`) | Página | Partes |
| --- | --- | --- |
| `criar-turma` | Minhas turmas, cartão "Como funciona" | AvaliaIF |
| `criar-ciclo` | Turma › Ciclos, cartão "Como criar um ciclo", e ajuda "?" do modal Novo ciclo | AvaliaIF |
| `configurar-ciclo` | Turma › Ciclos, cartão "Como criar um ciclo", e ajuda "?" do card Dados do ciclo (aba Configuração) | AvaliaIF |
| `sigaa-participantes` | Turma › Alunos, cartão "Importar do SIGAA" | SIGAA (externo) + AvaliaIF |
| `projetos-planilha` | Ciclo › Projetos › Importar projetos | Planilha (externo) + AvaliaIF |
| `aluno-avaliar` | Página do ciclo do aluno, cartão "Como avaliar" | AvaliaIF |
| `aluno-resultados` | Página do ciclo do aluno, "Resultados da avaliação" | AvaliaIF |

Cada vídeo tem duas versões, em `frontend/src/assets/videos/<id>-computador.mp4` e `<id>-celular.mp4`. O componente `HelpVideo` (`frontend/src/components/ui/HelpVideo.tsx`) mostra a versão de celular quando a tela tem menos de 640 px de largura (breakpoint `sm` do Tailwind) e troca de versão se a janela mudar de tamanho.

## Arquivos

| Arquivo | Conteúdo |
| --- | --- |
| `scripts/videos/videos.json` | Configuração: tamanhos, escala, cores, fontes, taxa de quadros, qualidade, títulos e cartões de resumo de cada vídeo |
| `scripts/videos/roteiros/<id>.mjs` | Roteiro da parte do AvaliaIF: preparação dos dados, cliques, digitação e legendas |
| `scripts/videos/roteiros/<id>.externo.json` | Roteiro da parte em site externo (SIGAA, planilha): imagens, legendas e posições do mouse |
| `scripts/videos/roteiros/alunos-ficticios.mjs` | Alunos e grupos inventados usados nas importações |
| `scripts/videos/capturar.mjs` | Captura automática do AvaliaIF com o Playwright e o Chrome instalado |
| `scripts/videos/montar.py` | Montagem: mouse, toque, legendas, atalhos, transições, cartões e codificação em MP4 |
| `dados-locais/videos/` | Telas capturadas (fora do Git). As capturas de sites externos ficam só aqui |

## Padrões visuais

- **Computador:** janela de 1280 × 720 com escala 1,5 (vídeo de 1920 × 1200, com a faixa de legenda). O mouse segue uma trajetória levemente curva com aceleração suave; o clique mostra o cursor pressionado e um anel que se expande.
- **Celular:** tela de 390 × 620 com escala 2, toque e layout de celular (vídeo de 780 × 1490). O toque aparece como um círculo no ponto tocado, com o mesmo anel, e some ao levantar o dedo.
- **Partes em sites externos:** SIGAA e planilha são usados no computador. A tela capturada é ajustada pela altura e um enquadramento acompanha o mouse quando a página é mais larga que o vídeo. No celular, essa parte mostra a tela do computador ampliada, com o mouse; a parte do AvaliaIF volta ao layout de celular, com o toque.
- **Legenda:** faixa verde com o número do passo e uma frase no imperativo. À direita (ou acima, no celular), a nota sobre os dados: "Ambiente de teste, dados fictícios" ou "Nomes dos alunos borrados".
- **Atalhos:** teclas desenhadas no centro da tela (Ctrl + V); no celular, um balão com o nome da ação.
- **Transições:** 0,3 s entre telas; cartão de abertura com o título e cartão final com o resumo do caminho.
- **Duração:** de 30 s a 60 s; vídeos que percorrem uma tela longa, como `configurar-ciclo`, até 90 s. Um passo por frase; 1 a 2 s de pausa para ler cada mudança.

## Dados e privacidade

1. A parte do AvaliaIF é sempre gravada nos emuladores, com o seed (`prof@ifsc.edu.br`, `aluno01` a `aluno30`) e os alunos de `alunos-ficticios.mjs`.
2. Em sites externos com dados reais (SIGAA, planilha da turma), os dados pessoais são borrados **na própria página, antes da captura**, com os trechos de `scripts/videos/externo/`. Confira cada tela capturada antes de usar: nenhum nome, foto, e-mail, usuário ou matrícula pode estar legível.
3. As capturas de sites externos ficam em `dados-locais/videos/<id>/externo/`, ignorada pelo Git. Só o MP4 final, com os dados borrados, entra no repositório.

## Como regravar

1. Ligue os emuladores (`npm run emulators`) e o front-end com emuladores (`npm run dev:emulators`).
2. Capture o AvaliaIF. O script apaga os dados dos emuladores e roda o seed antes de começar:

   ```
   npm run videos:capturar -- computador
   npm run videos:capturar -- celular
   ```

   Para um só vídeo: `npm run videos:capturar -- computador aluno-avaliar`. A ordem importa quando os vídeos dividem dados (a avaliação do aluno30 vem antes da publicação usada em `aluno-resultados`), por isso a captura completa segue a ordem de `videos.json`.
3. Se a interface do SIGAA ou da planilha mudou, recapture a parte externa (seção abaixo).
4. Monte os vídeos (Python 3 com Pillow e ffmpeg no PATH):

   ```
   npm run videos:montar
   ```

   Para um só vídeo ou dispositivo: `npm run videos:montar -- celular aluno-avaliar`.
5. Assista às duas versões inteiras. Confira legendas, posição do mouse e do toque, telas sem dados reais e o cartão final.
6. Registre no roteiro (`docs/ROADMAP.md`) o que foi regravado e por quê.

## Parte externa (SIGAA e planilha)

As telas de sites externos não podem ser automatizadas com os dados fictícios, por isso são capturadas no Chrome do servidor, já conectado ao SIGAA ou à planilha:

1. Maximize a janela. A área da página deve ter cerca de 1920 px de largura na resolução real da tela (as telas atuais têm 1920 × 841 a 1920 × 912); a montagem ajusta pela altura.
2. Cole no console da página o trecho de `scripts/videos/externo/borrar-sigaa.js` ou `borrar-planilha.js` (no SIGAA, de novo a cada página) e confira que tudo que identifica pessoas ficou borrado. Na planilha, ajuste a posição da camada à coluna Nome.
3. Tire o mouse de cima da área usada, para que o cursor do sistema não apareça; o vídeo desenha o próprio cursor.
4. Capture cada tela do roteiro (`<id>.externo.json`) em PNG, na resolução real (sem a redução de capturas de tela de extensões), e salve com o nome indicado em `dados-locais/videos/<id>/externo/`. Seleções longas, como a da página Participantes, são capturadas em etapas: rolagem e seleção avançam juntas.
5. Ajuste no JSON as posições do mouse (`to`, em pixels da imagem) se a página mudou de lugar. A ação `press` segura o botão e `release` solta; `jump` posiciona o mouse sem animar. Se algo ficou legível, a lista `borrar` de cada cena (`[x0, y0, x1, y1]`) borra a região na montagem.

## Quando regravar

- Mudou o texto, a ordem ou a posição de algo que aparece no vídeo.
- Mudou um passo do fluxo (novo campo, botão renomeado, nova confirmação).
- O SIGAA ou o modelo da planilha mudou.

Ao mudar uma tela que aparece num vídeo, procure o `id` na tabela acima e regrave as duas versões no mesmo pull request.
