# T260 — Testes da web sem avisos do React e do jsdom

**Data:** 15/12/2026 · **Estado:** em andamento na branch `claude/t260-testes-web-sem-avisos`, a
partir do squash da T247 em `main` (`2aa81161`, PR #246). Sem PR; push, PR e merge só com
autorização da proprietária.

## Contexto

Quarta etapa da melhoria técnica (E4). A suíte da web passa (431 arquivos, 8.053 testes), mas o log
traz, na medição de 15/12/2026 sobre a `main`:

| Aviso                                       | Quantidade |
| ------------------------------------------- | ---------- |
| Atualização do React fora do `act()`        | 1.061      |
| `window.scrollTo` não implementado no jsdom | 41         |
| Ambiente não configurado para `act()`       | 12         |
| Navegação não implementada no jsdom         | 2          |
| Erro não tratado, lista sem `key`           | 3          |

A causa dos avisos de `act()` é uma só: a resposta simulada da API chega depois da última linha do
teste (ou entre um clique e a espera seguinte), e a tela se atualiza sem ninguém esperando. Dois
pontos concentram a maior parte: a leitura das áreas ao escolher o departamento, na Nova admissão,
e a listagem de Colaboradores aberta dentro dos testes do `App`.

## Decisão

- O teste **espera** o que a tela ainda carrega, dentro do `act()`. O console não é silenciado e
  nenhum aviso é filtrado: um aviso novo continua aparecendo.
- Nenhuma verificação muda, sai ou fica mais frouxa, e o número de testes é o mesmo.
- O que o jsdom não tem (`window.scrollTo`) ganha substituto no `setup.ts`, ao lado dos que já
  existem lá.
- Nenhum arquivo de produção muda. Se um aviso apontar defeito real de tela, ele é relatado, não
  corrigido aqui.
