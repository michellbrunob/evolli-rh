# T251 — Fila de e-mail: testes determinísticos (um relógio só)

**Data:** 11/12/2026 · **Estado:** em andamento na branch `claude/t251-fila-email-e2e`, a partir
do squash da T249 em `main` (`cc7ea917`, PR #239). Sem PR.

## Pedido

Na bateria completa da T249 apareceram falhas da fila de e-mail sem relação com a entrega. Antes
da produção, os testes precisam ser verdes e confiáveis. Corrigir a causa, sem mudar regra de
negócio.

## Sintomas

- **Local (Windows):** em `test/administracao-sistema.e2e-spec.ts`, bloco "E-mail: a fila", D3,
  D4 e R-01 falhavam sempre na mesma máquina: logo depois de `fila.processar()`, nada tinha saído
  (`transporte.enviadas` vazio). Na CI passavam.
- **CI (run 48839375253, PR #239), uma vez:** em `test/emails-sistema.e2e-spec.ts`, "dois eventos
  ao mesmo tempo geram um e-mail só, com os dois" recebeu "1 comentário novo em entregável" em vez
  de "2 comentários novos em entregáveis". Passou ao rodar de novo.

## Causas

### C1 — dois relógios na fila

`proximaTentativaEm` (a hora em que o e-mail pode sair) vinha do `@default(now())` do schema.
O Prisma preenche esse valor no próprio motor (Rust), com o relógio dele (conferido no log da
consulta: o `INSERT` já leva o valor). A rodada da fila compara com `new Date()` do Node. Entre
gravar e chamar `processar()` passam 0 a 2 ms (medido). Basta o motor arredondar o instante para
cima, ou o relógio do V8 no Windows estar um pouco atrás do relógio preciso do sistema, para o
e-mail recém-pedido parecer "ainda não na hora" e ficar de fora da rodada.

Só falhavam os testes que chamam `processar()` logo depois de pedir (D3, D4, R-01). O R-02 passa
porque soma 1 s, e o R-05 passa porque a requisição HTTP já dá a folga.

**Prova:** com o `Date` do Node atrasado 3 s de propósito (só no teste), o código anterior falha
D3, D4 e R-01, e também o R-02 (3 s é mais que a folga dele), o R-05 e o envio de teste. Com a
correção, os 33 testes passam.

### C2 — a janela do aviso agrupado contava de quem pegou a trava primeiro

Um comentário no entregável guarda o instante da ação (`desde`) e abre ou atualiza o aviso
agrupado ao gestor. A trava por origem, id e destinatário (revisão da T226) põe os eventos em
fila, mas na ordem em que chegam à trava, não na ordem em que aconteceram. Quando o evento B
acontece antes de A, mas A pega a trava primeiro, A abre a janela com início em `desde(A)`. B
conta os comentários desde esse início, e o comentário dele (anterior a `desde(A)`) fica de fora:
resultado "1 comentário". Além disso, o `criadoEm` do comentário vinha do relógio do motor, e o
início da janela vinha do relógio do Node (C1 de novo).

## Correção (sem mudar regra)

| Item     | O que mudou                                                                                                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-251-01 | `enfileirar` grava `proximaTentativaEm` com o relógio da API (`enviarApos` ou `new Date()`), o mesmo que a rodada usa. A regra continua: o e-mail pode sair a partir de quando foi pedido.                                   |
| R-251-02 | No aviso agrupado, se o evento que chega à trava aconteceu antes do início da janela aberta, a janela passa a contar dele: a contagem começa nele e o envio vai para 30 min depois dele. "Contada do primeiro" vale de fato. |
| R-251-03 | O comentário do entregável grava `criadoEm` com o mesmo instante (`desde`) que abre ou recua a janela, como a conclusão já fazia com `concluidoEm`.                                                                          |
| R-251-04 | Teste de unidade novo: evento que pega a trava depois, mas aconteceu antes, recua o início da janela, e o envio também.                                                                                                      |

## O que não muda

- Prioridade, limite de 24 h, lista permitida, novas tentativas, validade e a janela de 30 min.
- O banco continua com o mesmo valor padrão das colunas; não há migration.
