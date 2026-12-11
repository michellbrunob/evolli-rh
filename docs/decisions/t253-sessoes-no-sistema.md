# T253 — Sessões no sistema: quem está conectado agora

**Data:** 11/12/2026 · **Estado:** em andamento na própria branch, sem PR, a partir da branch da T250 (que segue em andamento).

## Objetivo

Responder à pergunta da proprietária "dá para ver quem está logado em tempo real?". Até aqui:
Segurança › Registros de auditoria (T250) mostra o histórico de entradas e saídas, Sessões
ativas mostra só as sessões da própria conta e Permissões de acesso mostra o último acesso.

## Ponto de partida (lido no código)

- `access_session.last_seen_at` é gravado a **cada requisição autenticada** (`SessionGuard` →
  `SessionService.validateAndTouch`). Não há token de atualização: a sessão é um cookie opaco
  com hash no banco. A conferência de versão (`GET /v1/versao`, a cada 5 min) é pública e **não**
  toca a sessão, então uma aba aberta e parada não parece ativa.
- Uma sessão vale enquanto: não foi encerrada (`revoked_at` nulo), não passou do teto absoluto
  de 8 h (`expires_at`) e não ficou mais de 30 min sem atividade. A expiração por inatividade é
  aplicada na próxima requisição; até lá a linha continua sem `revoked_at`, por isso a consulta
  aplica as três condições, e não só `revoked_at`.
- "Tempo real" aqui quer dizer: a última ação de cada pessoa, com precisão de uma requisição.
  Não há canal aberto (WebSocket) nem batimento; quem só lê uma tela sem clicar fica parado.
- `DELETE /v1/auth/sessions/:id` já encerra a sessão de outra conta quando o RBAC permite
  `other_account:manage` (hoje: `master_tecnico`), com evento `session_revoked`.

## Decisões da proprietária (11/12/2026)

- **D1. Online = atividade nos últimos 5 minutos.** Entre 5 e 30 min a sessão aparece como
  "ausente", com o tempo parado ("há 12 min"). Depois de 30 min ela deixa de valer e sai da
  lista.
- **D2. Encerrar a sessão de outra pessoa: sim, com confirmação.** Um botão por linha abre uma
  janela de confirmação. A pessoa é desconectada na próxima ação. A sessão em uso pelo próprio
  master não pode ser encerrada por esta tela (para isso há "Sair"). O encerramento usa o motivo
  `revoked_by_admin` e grava `session_revoked` na auditoria, na mesma transação (além do
  `master.escrita` que toda escrita do master já gera).
- **D3. Atualização automática a cada 30 s** enquanto a aba está visível; para quando a aba fica
  em segundo plano e volta a atualizar ao retornar. Há também o botão "Atualizar".

## Regras desta entrega

- **S1. Quem vê: só o `master_tecnico`**, todas as empresas (mesmo critério da T250, D1). A API
  usa `@RequirePermission("sessoes_sistema", "read")` e `("sessoes_sistema", "manage")`, recurso
  novo do avaliador concedido só ao `master_tecnico`; os demais papéis recebem 403.
- **S2. O que mostra, por sessão:** nome de exibição (ou nome do usuário) e e-mail, perfil,
  empresa (a ativa da sessão, ou a da conta), início, última atividade, tempo sem atividade, IP,
  navegador (o texto do agente, resumido na tela) e o indicador online/ausente. Nunca o token,
  o hash ou o CSRF. Ordem: última atividade mais recente primeiro. Paginado (25 por página,
  máximo 100).
- **S3. A leitura é auditada** com o evento novo `acesso.sessoes.consultadas` (recurso
  `access_session`, sem id, rótulo "Sessões no sistema consultadas"). Para a atualização automática não encher a trilha (120 eventos por hora),
  o evento é gravado **no máximo uma vez a cada 5 minutos por conta**: uma leitura logo depois
  de outra da mesma pessoa não gera evento novo. A primeira leitura de cada janela é
  fail-closed: se o evento não puder ser gravado, a lista não sai (como na T250).
- **S4. Encerramento** pelo novo `DELETE /v1/sistema/sessoes/:sessaoId` (só master, CSRF):
  404 se a sessão não existe ou já não vale; 409 se for a própria sessão em uso; sucesso grava
  `session_revoked` (resourceId = id da sessão) na mesma transação.
- **S5. Tela** em Segurança › Empresa, ao lado de "Registros de auditoria", com o nome
  "Sessões no sistema".

## Como ficou

- API: `GET /v1/sistema/sessoes?page=&pageSize=` devolve `items`, `total`, `online` (quantas das
  válidas estão online, em todas as páginas), `page` e `pageSize`; cada item traz `conta` (nome,
  e-mail, perfil), `empresa` (a ativa da sessão, ou a da conta; nula para o master sem empresa),
  `iniciadaEm`, `ultimaAtividadeEm`, `expiraEm`, `inativaHaSegundos`, `online`, `ip`,
  `navegador` e `atual`. `DELETE /v1/sistema/sessoes/:sessaoId` encerra (204, 404, 409).
- Migration `20261220100000_sessoes_no_sistema`: só acrescenta o valor
  `acesso.sessoes.consultadas` ao enum de ações da trilha.
- Web: rota `#/seguranca/sessoes-no-sistema`, item "Sessões no sistema" no grupo Empresa de
  Segurança (só para o master), navegador resumido ("Chrome no Windows", com o texto completo
  ao passar o mouse) e tempo parado ("agora", "há 12 min").
