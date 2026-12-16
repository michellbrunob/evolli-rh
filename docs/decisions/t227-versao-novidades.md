# T227 — Versão e novidades

**Data:** 04/12/2026 · **Estado:** em andamento na branch `codex/t227-versao-novidades` (sem PR).

## Objetivo

Dizer a cada pessoa qual versão do Evolli ela está usando, avisar dentro do sistema quando uma
versão nova for publicada e mostrar, no próprio Evolli, o que mudou — sem interromper uma edição,
importação ou envio de arquivo em andamento. Parte do
[planejamento de versões e novidades](planejamento-operacao-versoes-e-novidades.md); quando este
documento diverge do planejamento, vale este (decisões da proprietária de 04/12/2026).

## Decisões da proprietária (04/12/2026)

- **D1 — Versão inicial v1.0.0**, discreta no rodapé do menu lateral e na tela de acesso e na de
  indisponibilidade ("Não foi possível carregar seu acesso").
- **D2 — Sobre o Evolli** no menu da conta: versão, data de publicação e identificador da release
  (versão + SHA curto), para o suporte.
- **D3 — Configurações › Novidades:** histórico de versões com data, resumo e impactos práticos,
  mantido como conteúdo versionado no repositório (um arquivo TS). Sem editor administrativo.
- **D4 — Aviso de versão nova** dentro do sistema, com **Atualizar agora**, **Depois** e **Ver
  novidades**. Nunca recarrega sozinho. Uma release só avisa uma vez por sessão.
- **D5 — Atualizar agora passa pela guarda de saída da T200:** com edição, importação ou upload
  pendente (ou salvamento em andamento), não recarrega e explica onde está a pendência.
- **D6 — Depois** esconde o aviso, que fica acessível (botão discreto "Nova versão disponível") até
  a pessoa atualizar.
- **D7 — Detecção pela solução mais simples e confiável:** conferência periódica de um endpoint
  público só com metadados. SSE e webhook de publicação ficam fora agora.
- **D8 — Cache:** a página de entrada sem cache longo; ativos com hash com cache longo.
- **Data de publicação da v1.0.0:** 10/11/2026 (definida pela proprietária; é a data mostrada em
  Novidades).

## Decisões da entrega

- **D9 — Identidade da release:** o bundle web leva `{ versao, releaseId, publicadaEm }` injetados
  no build (`define` do Vite), nunca editáveis pelo navegador. A versão vem do `package.json` do
  web; o `releaseId` vem de `EVOLLI_RELEASE_ID` ou, sem ela, de `v<versão>+<SHA curto>` (git) ou
  `v<versão>+local`; a data, de `EVOLLI_RELEASE_DATE` (sem ela, a data do build, em UTC).
- **D10 — Endpoint público `GET /v1/versao`:** devolve só `versao`, `releaseId` e `publicadaEm`,
  lidos do ambiente da API (`APP_VERSION`, `EVOLLI_RELEASE_ID`, `EVOLLI_RELEASE_DATE`), com
  `Cache-Control: no-store`. Sem sessão, sem banco, sem segredo. Sem `EVOLLI_RELEASE_ID` na API, o
  `releaseId` vem `null` e nenhum aviso aparece (falha segura: configuração incompleta não gera
  aviso falso).
- **D11 — Quando conferir:** ao abrir a sessão, ao voltar o foco ou a visibilidade da aba e ao
  trocar de rota (com intervalo mínimo de 60 s entre essas conferências) e a cada 5 min. Uma
  conferência por vez. Falha de rede, resposta fora do formato ou status diferente de 200 são
  ignorados em silêncio.
- **D12 — "Uma vez por sessão" em memória:** as releases já avisadas ficam na memória da página,
  como o registro de edições (T189): sem `localStorage` nem `sessionStorage`. Depois de atualizar,
  o bundle novo já é a release do servidor, e não há o que avisar.
- **D13 — Onde o aviso aparece:** na sessão autenticada (shell do RH e Portal do colaborador). "Ver
  novidades" leva a `#/configuracoes/novidades` e só aparece no shell do RH; o Portal mostra
  Atualizar agora e Depois.
- **D14 — Novidades para todo papel com shell:** destino `configuracoes-novidades`, na navegação
  interna de Configurações (grupo "Evolli"), fora do Hub, como Aparência.
- **D15 — Aviso no fluxo, acima do shell:** não é camada fixa, para não cobrir rodapé fixo nem a ação
  de salvar e caber em 375 px. Por estar no topo, os botões do aviso vêm antes do "Pular para o
  conteúdo" na ordem do Tab enquanto ele está na tela. A chegada é anunciada por região de status;
  o foco não é roubado. "Depois" põe o foco no acesso discreto; reabrir, no título do aviso.
- **D16 — "Atualizar agora" com pendência não abre o "Sair sem salvar":** a guarda é consultada
  (`exigeConfirmacao`) e, havendo pendência, o aviso só explica, listando as telas; sem pendência, a
  recarga passa por `solicitarSaida`. Assim o aviso nunca descarta nada nem dispara o aviso nativo
  do navegador.
- **D17 — Troca de rota no shell:** como `pushState` não dispara `hashchange`, o shell sinaliza a
  troca de destino (`sinalizarTrocaDeRota`); o Portal e a rota digitada usam `hashchange` e
  `popstate`.
- **D18 — Versão e SHA curto são públicos:** a tela de acesso já mostra a versão e o endpoint não
  exige sessão; o identificador não revela nada além do commit publicado.

## Requisitos

| ID   | Requisito                                                                                        |
| ---- | ------------------------------------------------------------------------------------------------ |
| R-01 | Versão no rodapé do menu lateral, na tela de acesso e na de indisponibilidade (D1).              |
| R-02 | Sobre o Evolli no menu da conta, com versão, data de publicação e identificador da release (D2). |
| R-03 | Configurações › Novidades com o histórico do arquivo versionado; a 1ª entrada é a versão atual.  |
| R-04 | `GET /v1/versao` público, só com os três metadados, sem cache e sem segredo (D10).               |
| R-05 | Conferência no foco, na visibilidade, na troca de rota (intervalo mínimo) e a cada 5 min (D11).  |
| R-06 | Falha de rede ou resposta inválida nunca trava nem mostra erro (D11).                            |
| R-07 | Aviso com Atualizar agora, Depois e Ver novidades; nunca recarrega sozinho (D4).                 |
| R-08 | Uma release avisa uma vez por sessão; Depois deixa o aviso acessível até atualizar (D6, D12).    |
| R-09 | Atualizar agora respeita a guarda de saída: com pendência, não recarrega e explica (D5).         |
| R-10 | Acessibilidade: foco visível, `role`/`aria-live`, teclado, movimento reduzido e 375 px.          |

## Publicação na VPS (o que a infraestrutura precisa)

> **Atualizado pela [T261](t261-aviso-nova-versao.md):** o aviso lê o `versao.json` gerado pelo build.
> As variáveis da release nos passos 1 e 2 deixam de ser necessárias para ele. A regra de publicação
> em produção também está lá.

O repositório não tem configuração de servidor estático (nginx, Caddy ou similar). A VPS precisa:

0. **Versão:** subir o `version` de `apps/web/package.json` e acrescentar a entrada no topo de
   `apps/web/src/versao/novidades.ts` (um teste confere que as duas batem).
1. **Build do web** com as variáveis da release:
   `EVOLLI_RELEASE_ID=v<versão>+<sha-curto> EVOLLI_RELEASE_DATE=<AAAA-MM-DD> pnpm --filter @evolli/web build`.
2. **API** com as mesmas variáveis no ambiente do processo: `APP_VERSION=<versão do package.json>`,
   `EVOLLI_RELEASE_ID=<o mesmo do build>`, `EVOLLI_RELEASE_DATE=<a mesma data>`. A API só deve
   passar a responder com o `releaseId` novo depois que o `dist` novo estiver publicado (trocar o
   `dist` antes de reiniciar a API).
3. **Cache no servidor estático:**
   - `index.html` (e qualquer resposta de navegação): `Cache-Control: no-cache` (ou `no-store`);
   - `/assets/*` (nomes com hash do Vite): `Cache-Control: public, max-age=31536000, immutable`;
   - `/v1/versao` já sai da API com `no-store`; o proxy não deve guardá-lo.
4. **Reversão:** publicar o build anterior com um `releaseId` próprio (o SHA dele); o navegador vê
   um `releaseId` diferente e avisa da mesma forma.

Exemplo de nginx (referência, ajustar ao servidor real):

```nginx
location = /index.html { add_header Cache-Control "no-cache"; }
location /assets/      { add_header Cache-Control "public, max-age=31536000, immutable"; }
location /             { try_files $uri /index.html; add_header Cache-Control "no-cache"; }
```

## Pendentes (e por quê)

- **SSE e webhook de publicação:** fora agora (D7); a conferência periódica cobre o aviso com até
  5 min de atraso.
- **Novidades no Portal do colaborador:** o Portal não tem Configurações; o aviso aparece lá sem
  "Ver novidades" (D13).
- **Sobre o Evolli no Portal do colaborador:** o menu da conta do Portal é outro componente; a
  versão aparece no acesso (login), e "Sobre o Evolli" fica para quando o Portal for revisto.
- **Telas que enviam arquivo sem declarar pendência no registro da T189** (ex.: compositor do Mural,
  documentos do Portal): a guarda só conhece o que é declarado; ligar quando cada tela for revista.
