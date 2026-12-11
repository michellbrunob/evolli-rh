# T248 — Animação própria no painel da tela de entrada

**Data:** 10/12/2026 · **Estado:** em andamento na branch `claude/t248-animacao-entrada`, a partir
do squash da T246 em `main` (`3963f23d`, PR #237). Sem PR.

## Objetivo

Trocar o fundo abstrato do painel lateral da entrada do painel (T160) por uma animação própria do
Evolli, ligada ao produto: os dias de um mês acendendo devagar, como a escala da equipe ganhando
vida. O formulário, as mensagens e o contrato de entrada não mudam.

## Decisão da proprietária (10/12/2026)

- **D1.** Três variações foram mostradas na conversa — A "calendário do mês", B "equipe" e C
  "escala semanal". A escolhida foi a **A**. Só ela entra no código; as outras não vão para o
  repositório.
- **D2.** O conceito veio de um efeito visto em outro produto, mas nada dele é copiado: código,
  estilo, imagem, texto, marca, cor e composição são do Evolli.
- **D3.** Perguntada depois da 1ª entrega, a proprietária aprovou (11/12/2026) a mesma linguagem
  na redefinição de senha (e no convite de conta, que usa a mesma tela), na ativação do Portal e
  no primeiro acesso ao Portal. A entrada do Portal já é a mesma tela de entrada do painel.

## Regras

- **A1.** Grade de 7 colunas com os dias de um mês, inclinada, sobre o marinho do painel. Os dias
  acendem em ondas na diagonal com o verde-água da marca e, em alguns pontos, com a cor de ação
  do tema da conta (funciona nos quatro temas de Aparência). Fim de semana em tom mais fundo.
- **A2.** Abaixo, um ícone e uma frase em destaque que se alterna a cada 6 segundos, entre três
  frases do Evolli. Pontinhos de navegação (um botão por frase, com "Frase N de 3" e a atual
  marcada) e um botão quadrado de pausar e retomar, que para a grade e a troca de frases.
- **A3.** Movimento reduzido (`prefers-reduced-motion: reduce`): nada se move nem troca sozinho;
  alguns dias ficam acesos, fixos, e os pontinhos continuam trocando a frase.
- **A4.** Só CSS (`opacity` e `transform`) e o desenho em React; nenhuma biblioteca, vídeo, imagem
  ou recurso externo. A grade é decorativa (`aria-hidden`).
- **A5.** Abaixo de 900 px o painel continua fora da tela: no celular, só o formulário.
- **A6.** A frase troca sem anúncio automático ao leitor de tela; o anúncio acontece só quando a
  pessoa escolhe a frase pelos pontinhos. Com a pausa, a animação em laço atende à WCAG 2.2.2.
- **A7.** Um componente só (`apps/web/src/app/painelEntrada/`): `PainelDaEntrada` nas telas que
  já têm a grade da entrada e `EntradaComPainel` nas do Portal, sempre depois do conteúdo da tela
  (leitura e foco), com as mesmas frases.
