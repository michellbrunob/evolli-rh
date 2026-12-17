# T263 — Quadro de colaboradores: totais no tamanho certo

Pedido da proprietária em 17/12/2026: no card Quadro de colaboradores do Dashboard, o bloco de
Entradas, Saídas e Saldo ficava grande demais.

## Problema

O topo do card dividia a largura em 1 para 1,4, sem limite. O bloco ficava com 58% do card e
esticava com o monitor: três números curtos muito afastados, e a barra de proporção com peso de
divisor do card.

## Decisão

- A partir de 56rem de tela, o bloco tem no máximo 29,5rem (472 px) e encosta na borda direita do
  card, alinhado ao gráfico. Em card estreito, continua com no máximo 58% da largura, para não
  espremer o número principal.
- Abaixo de 56rem nada muda: o bloco usa a largura toda.
- Textos, cores, números e tamanhos de letra continuam iguais.

## Teste da troca de empresa

O teste "trocar de empresa no menu", de Meu perfil, procurava o botão "Empresa ativa" antes de o menu
terminar de montar e derrubou uma execução da CI. Agora ele espera o botão. O sistema não mudou.
