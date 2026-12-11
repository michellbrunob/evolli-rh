# T250 — Módulo Auditoria: consulta da trilha

**Data:** 11/12/2026 · **Estado:** em andamento na própria branch, sem PR.

## Objetivo

Dar tela à trilha de auditoria que a API já grava (ADR 0004): quem fez, com qual perfil, em qual
empresa, a ação, o recurso, o dia e o horário, o IP, o navegador e o resultado, com filtros e
exportação. É a R-234 da [T242](t242-perfis-e-parametrizacao-de-acesso.md) e o diferencial
"trilha de auditoria visível" aprovado em 29/11/2026.

## Ponto de partida

- A consulta já existe: `GET /v1/audit/events` (paginada, filtros por período, ator, ação,
  recurso e empresa) e `GET /v1/audit/events/:eventId`. Só leitura; toda consulta grava, ela
  mesma, um evento `audit_log_read`, e sem esse evento a consulta não responde (fail-closed).
- Quem lê hoje (`evaluateAccessLog`): `master_tecnico` (todas as empresas), `auditor` e `dpo`
  (papéis que existem no banco mas não são atribuíveis; ADR 0010 e ADR 0012).
- A trilha não grava valores (ADR 0004 §5 e T215): só metadados fechados. Os testes e2e do
  contrato e do cadastro garantem que salário e auxílios não vão para a trilha.
- Não havia tela, nem exportação, nem filtro por colaborador.

## Decisões da proprietária (11/12/2026)

- **D1. Quem vê: só o master técnico, agora.** A tela fica em Segurança › Registros de
  auditoria, visível só ao `master_tecnico`, com todas as empresas. A API já fica pronta para
  limitar por empresa: qualquer outro papel que leia a trilha vê só a própria empresa, qualquer
  que seja o filtro pedido. Quando a fatia 2 da T242 criar o **Responsável pela conta** e o
  **Auditoria/DPO**, eles entram vendo só a própria empresa (R-234), sem mudar esta tela.
- **D2. Antes → depois com valores (opção c).** A trilha passa a guardar os valores antigos e
  novos das alterações, numa área protegida, visível só ao master técnico. Opções apresentadas e
  impacto de privacidade (LGPD):
  - (a) manter sem valores — nenhum dado pessoal novo; não responde "o que mudou";
  - (b) só os nomes dos campos — revela que mudou, nunca o valor; risco baixo;
  - (c) antes/depois com valores — cria cópia de dado pessoal e de dado financeiro (salário,
    auxílios, conta bancária, CPF); exige finalidade declarada, prazo de retenção, acesso
    restrito e registro de cada abertura; a trilha é só de acréscimo, então a cópia não pode ser
    corrigida, só expirar. **Escolhida.**
- **D3. Retenção dos valores: 5 anos.** Depois disso os valores antigos e novos são apagados
  automaticamente; o registro de que houve a alteração (quem, quando, ação, registro) continua,
  como hoje, sem prazo de exclusão.
- **D4. Valores inteiros ao master técnico.** Sem máscara: salário, auxílios, CPF, conta
  bancária e PIX aparecem completos. Senha, hash, token, cookie e segredo nunca são gravados.
- **D5. Entrega em duas tarefas.** Esta (T250) entrega a consulta: tela, filtros, filtro por
  colaborador e exportação. O antes → depois com valores (D2 a D4) é a tarefa seguinte, a
  começar pelo contrato (salário e auxílios) e pelo cadastro do colaborador; até lá, os testes
  que garantem a ausência de valores na trilha continuam valendo.

## Regras desta entrega (T250)

- **A1.** `GET /v1/audit/events` ganha os filtros `resourceId` (registro exato) e
  `colaboradorId`: este traz os eventos do próprio colaborador e dos registros ligados a ele
  (vínculos e contrato, documentos, ausências, dependentes, escala, PDI, 1:1, comentários,
  Portal e demais tabelas com o colaborador como dono). A resposta inclui, por evento, o nome de
  exibição (ou o e-mail) de quem fez e o nome da empresa, sem nenhum outro dado.
- **A2.** Escopo: o `master_tecnico` consulta todas as empresas e filtra por qualquer uma; os
  demais papéis que leem a trilha ficam presos à própria empresa — o filtro `companyId` do
  cliente é ignorado para eles.
- **A3.** Exportação: `GET /v1/audit/events/export` devolve CSV (UTF-8 com BOM, separador `;`,
  datas no fuso de Brasília) com os mesmos filtros da tela, no máximo 10.000 eventos, os mais
  recentes primeiro. Grava `exportacao_registrada` com o recurso `exportacao_auditoria` antes de
  responder; sem esse evento, nada sai (fail-closed).
- **A4.** A tela segue os padrões do sistema (PaginaComSecoes, botões quadrados, seletores sem
  texto de escolha, plural por quantidade): filtros de período, pessoa que fez, ação, empresa,
  colaborador e resultado; lista paginada; detalhe do evento (IP, navegador, request id).

## Fora do escopo

- O antes → depois com valores (D2 a D4): tarefa seguinte.
- Os perfis Responsável pela conta e Auditoria/DPO (fatia 2 da T242).
- Qualquer alteração ou exclusão de evento: a trilha continua só de acréscimo.
