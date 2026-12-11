# T252 — Animações de espera (abertura, barra no topo, esqueleto, botões e progresso)

**Data:** 11/12/2026 · **Estado:** em andamento na branch `claude/t252-animacoes-de-espera`, a
partir do squash da T249 em `main` (`cc7ea917`, PR #239). Sem PR.

## Objetivo

Trocar as esperas paradas do sistema ("Verificando sessão…", "Carregando…", "Salvando…") pelos
padrões que o mercado usa para espera, verificação e carregamento, com as cores e a marca do
Evolli. Nenhuma regra, texto ou fluxo das telas muda.

## Decisão da proprietária (11/12/2026)

- **D1.** Três ideias para a tela de abertura foram mostradas na conversa. A proprietária pediu as
  animações que o mercado usa. Foram mostrados seis padrões: anel girando, pontinhos, barra contínua
  no topo, barra de progresso, marca pulsando e esqueleto.
- **D2.** Aprovado **o conjunto**, cada padrão no seu lugar:
  - abertura: marca pulsando e barra contínua no topo;
  - telas abrindo: barra no topo;
  - listas e fichas carregando: esqueleto;
  - botões em ação: anel pequeno;
  - importação: barra de progresso.

## Regras

- **E1. Abertura.** A tela de abertura ("Verificando sessão…", "Carregando seu acesso…",
  "Abrindo o Portal…") mostra a assinatura do Evolli pulsando de leve (escala e opacidade) e a
  barra contínua no topo da tela. A mensagem continua sendo a região `status`.
- **E2. Barra no topo.** Uma faixa fina, na cor de ação do tema, corre da esquerda para a direita
  em laço (`transform`). Ela aparece:
  - na abertura;
  - enquanto o código de uma tela pública chega;
  - enquanto houver um esqueleto na tela (`:has`, só CSS).

  É decorativa (`aria-hidden`) quando outra região já anuncia a espera. Entra com um atraso curto,
  para não piscar em esperas rápidas.

- **E3. Esqueleto.** O esqueleto que já existe (T215) ganha o brilho que atravessa as linhas
  (`transform`) no lugar do pulso. As esperas de conteúdo que eram só texto ("Carregando
  colaboradores…") passam a usar o esqueleto, com o mesmo texto para o leitor de tela. Esperas
  dentro de campo, lista de escolha ou botão continuam como estão.
- **E4. Botões em ação.** Botão com `aria-busy="true"` mostra um anel pequeno girando antes do
  texto ("Salvando…", "Enviando…"). O texto e o bloqueio do botão continuam como estão.
- **E5. Progresso.** A barra de progresso nativa (`<progress>`, como na importação "Importando X de
  Y…") ganha o desenho do sistema: trilho neutro, preenchimento na cor de ação, cantos
  arredondados.
- **E6. Movimento reduzido.** Com `prefers-reduced-motion: reduce` nada gira, corre, pulsa ou
  brilha. A barra do topo fica parcial e parada, o anel fica um arco parado e o esqueleto fica
  liso. Os textos para leitor de tela continuam.
- **E7. Leveza.** Só CSS (`transform` e `opacity`) e componentes React pequenos. Nenhuma biblioteca
  nova, vídeo, imagem ou recurso externo. Cores só por token, nos quatro temas de Aparência.
