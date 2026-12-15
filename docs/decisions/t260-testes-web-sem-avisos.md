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

## Como ficou

- `apps/web/src/test/itAssentado.ts`: `assentar()` espera, dentro do `act()`, o que ficou pendente, e
  um `it` que roda o corpo igual e assenta no fim. Os arquivos que tinham avisos importam esse `it`.
- Auxiliares de teste que terminavam em clique passam a assentar antes de devolver; `vi.waitFor` virou
  o `waitFor` da Testing Library, que conhece o `act()`; foco dado pelo teste vai dentro do `act()`.
- `definirLarguraDaJanela` avisa os ouvintes já dentro do `act()`.
- O radio "Novo no cargo" do assistente do PDI passa a ser esperado: a verificação é a mesma, mas a
  marca entra num efeito logo depois do texto, e o teste dependia da sorte.

## Resultado (suíte completa da web, 15/12/2026)

431 arquivos e 8.053 testes passando, antes e depois, no mesmo tempo (cerca de 590 s).

| Aviso                                       | Antes | Depois |
| ------------------------------------------- | ----- | ------ |
| Atualização do React fora do `act()`        | 1.061 | 0      |
| `window.scrollTo` não implementado no jsdom | 41    | 0      |
| Ambiente não configurado para `act()`       | 12    | 0      |
| Navegação não implementada no jsdom         | 2     | 0      |
| Lista sem `key`                             | 1     | 1      |
| Erro provocado pelo próprio teste           | 2     | 2      |

Os três que ficam:

- **Lista sem `key`**, em `EditorDePolitica` (políticas de férias): é da tela, não do teste. Fica
  relatado para correção em tarefa própria.
- **Erro não tratado**, em `DesenvolvimentoModulo.pdi.test.tsx`: o teste quebra a tela para provar que
  o restante do sistema continua de pé; o jsdom relata o erro provocado.
