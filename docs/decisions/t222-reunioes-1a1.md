# T222 — Reuniões 1:1

**Data:** 01/12/2026 · **Estado:** implementada na branch `codex/t222-reunioes` (empilhada sobre a T221), commits locais, sem PR.

## Objetivo

Registrar as conversas 1:1 entre gestor e colaborador no módulo Desenvolvimento, acompanhar a cobertura
e os entregáveis combinados e lembrar os gestores.

## Decisões

- **D1** — A 1:1 é o registro de uma conversa que já aconteceu: sem agendamento, recorrência ou calendário.
- **D2** — Aviso por e-mail ao colaborador marcado por padrão, pela fila da T221; também a cada comentário
  de entregável. Sem SMTP configurado, a opção fica desabilitada com o motivo.
- **D3** — Na ficha, aba Desenvolvimento: cartão com a última 1:1 e a situação, com atalho para o histórico.
- **D4** — Entregável não vira item de PDI; a ligação com o PDI é só informativa ("PDI em andamento").
- **D5** — Lembrete aos gestores nesta entrega (agendado, com reenvio).
- **D6** — Exportar Excel da lista agora; PDF da 1:1 desabilitado com o motivo (junto com o PDF do PDI).
- **D7** — Portal do colaborador ainda não existe: a visão do colaborador fica para o módulo do Portal.

## Requisitos

| ID   | Requisito                                                                                                              |
| ---- | ---------------------------------------------------------------------------------------------------------------------- |
| R-01 | Aba "Reuniões 1:1" no Desenvolvimento, ao lado do PDI; botão de nova 1:1 com as opções registrar e lembrar gestores.   |
| R-02 | Estado vazio explicando o recurso, com chamadas para registrar e para lembrar gestores e as contagens da empresa.      |
| R-03 | Indicadores: cobertura (% de ativos com 1:1 em 30 dias), feitas no mês, pessoas sem 1:1, entregáveis abertos.          |
| R-04 | Tabela: colaborador e cargo, gestor, última 1:1 (data e há quantos dias), total, entregáveis abertos, situação, ações. |
| R-05 | Situação da pessoa: em dia (até 30 dias), atenção (31 a 44), sem 1:1 (45 ou mais, ou nunca).                           |
| R-06 | Busca por colaborador ou gestor; filtros com contagem por situação, gestor (inclui sem gestor) e departamento.         |
| R-07 | Ordenação por mais tempo sem 1:1 (padrão) ou nome; exportar Excel respeitando busca e filtros.                         |
| R-08 | Seletor de quem registrar: meu time ou todos da empresa (RH), contadores, filtros e coluna de PDI.                     |
| R-09 | Registro em 2 etapas; etapa 1: colaborador, gestor que conduziu, data obrigatória e horário opcional.                  |
| R-10 | Gestor sugerido pelo cadastro; sem gestor, quem registra é o RH, com aviso; pode trocar por outro colaborador.         |
| R-11 | Data vazia é erro e data futura é bloqueada.                                                                           |
| R-12 | Mais de uma 1:1 na mesma data é permitida.                                                                             |
| R-13 | Etapa 2: comentários em texto rico (negrito, itálico, listas, link), visíveis ao colaborador.                          |
| R-14 | Nota privada opcional em texto rico: só o gestor da 1:1 e o RH leem e editam; fora de e-mail, exportação e Portal.     |
| R-15 | Entregáveis 0..N: título, responsável (colaborador ou gestor), prazo opcional, "levar para a próxima" marcado.         |
| R-16 | Entregável sem título é ignorado ao salvar; prazo passado é aceito.                                                    |
| R-17 | Na 1:1 seguinte aparecem os entregáveis abertos anteriores (origem e prazo) para marcar como feitos.                   |
| R-18 | Pode salvar sem texto; opção de avisar o colaborador por e-mail (D2).                                                  |
| R-19 | Página da 1:1: data, participantes, dia da semana, quem registrou e quando; anterior/próxima; abas Conversa e Nota.    |
| R-20 | Edição: data e hora em janela; comentários no lugar; nota privada salva sozinha com indicador.                         |
| R-21 | Entregável salvo: concluir (data e autor), reabrir, editar (título obrigatório), excluir e comentar.                   |
| R-22 | Comentário de entregável avisa o colaborador por e-mail (D2); prazo vencido destacado.                                 |
| R-23 | Depois de salva, a 1:1 não recebe entregáveis novos.                                                                   |
| R-24 | Mais ações: PDF (D6) e excluir; sem cancelar nem rascunho.                                                             |
| R-25 | Excluir com confirmação mostrando data, participantes e contagens; apaga entregáveis, comentários e nota.              |
| R-26 | Histórico por pessoa: situação, cargo, gestor; cartões (última, total e desde quando, abertos, PDI); linha do tempo.   |
| R-27 | Histórico vazio com chamada para registrar; atalho ao cadastro da pessoa.                                              |
| R-28 | Lembrete aos gestores, etapa 1: indicadores, filtro todos/atenção, busca e seleção múltipla.                           |
| R-29 | Situação do gestor: em dia com 80% ou mais do time com 1:1 em 30 dias; atenção abaixo; sem 1:1 se ninguém teve.        |
| R-30 | Etapa 2: cada gestor recebe só o próprio time; enviar agora ou agendar; prazo de 1 a 4 semanas; reenvio automático.    |
| R-31 | E-mail do lembrete com a identidade da empresa, prévia (computador e celular) e "enviar teste para mim".               |
| R-32 | Visibilidade: RH e master veem todos; gestor vê o próprio time; colaborador fica para o Portal (D7).                   |
| R-33 | Sem integração de calendário; PDI só informativo (D4).                                                                 |

## O que foi feito

### API (`apps/api/src/desenvolvimento/reunioes`)

- Migration aditiva `20261202100000_reunioes_1a1`: `reuniao_1a1` (gestor nulo = o RH conduziu),
  `reuniao_1a1_entregavel`, `reuniao_1a1_comentario` (UPDATE e DELETE revogados da aplicação) e
  `lembrete_1a1`; ações de trilha `desenvolvimento.reuniao.*`, só com ids.
- RBAC: `reuniao_1a1` (ler, registrar, alterar: RH, DP, gestor e master), `nota_privada_1a1` (RH, gestor e
  master; o service exige o gestor da própria 1:1) e `lembrete_1a1` (RH, DP e master). Os demais papéis: 403.
  O gestor só alcança o time (`alcanceDoGestor`) e as 1:1 que conduziu; fora disso, 404 com trilha `denied`.
- Regras puras em `regras-reunioes.ts`: situação da pessoa (até 30 dias em dia; 31 a 44 atenção; 45 ou mais,
  ou nunca, sem 1:1), situação do gestor (80% do time em dia), data obrigatória e nunca futura, horário
  `HH:MM`, entregável sem título ignorado, quem lê a nota privada e o escopo do gestor.
- Texto rico (comentários e nota) pela lista branca da T219, agora com listas (`ul`, `ol`, `li`) só quando o
  chamador pede; o comentário da ficha segue sem listas.
- Rotas: `GET/POST /reunioes-1a1`, `/exportacao`, `/pessoas`, `/preparo`, `/:id` (GET, PATCH, DELETE),
  `/:id/nota` (PUT), `/:id/entregaveis/:e` (concluir, reabrir, PATCH, DELETE, comentários),
  `/colaboradores/:id/reunioes-1a1` e `/reunioes-1a1/lembretes` (gestores, prévia, teste, criar, cancelar).
- E-mail pela fila da T221: aviso ao colaborador (categoria `aviso`) ao registrar e a cada comentário de
  entregável; lembrete aos gestores (categoria `lembrete`), cada um só com o próprio time, agora ou agendado,
  prazo de 1 a 4 semanas e reenvio no fim do prazo a quem não está em dia. O agendador roda a cada
  `LEMBRETE_1A1_INTERVALO_MS` (padrão 15 min; desligado nos testes). Sem SMTP, nada é enfileirado e a tela
  desabilita as opções com o motivo.

### Web

- Abas PDI e Reuniões 1:1 no Desenvolvimento (`#/desenvolvimento/1a1`), lista por pessoa com estado vazio,
  indicadores, busca, filtros com contagem (situação, gestor com "Sem gestor", departamento), ordenação e
  Excel da lista (sem nota nem conversa).
- Registrar 1:1 em 2 etapas (`CadastroEmEtapas`), seletor "Meu time"/"Todos da empresa" com contadores e PDI,
  gestor sugerido e troca, entregáveis anteriores para marcar como feitos e os novos.
- Página da 1:1 (anterior/próxima, abas Conversa e Nota privada, data e hora em janela, comentários no lugar,
  nota que salva sozinha, entregáveis com concluir, reabrir, editar, excluir e comentar, exclusão com
  contagens, PDF desabilitado com o motivo); histórico por pessoa; lembrete aos gestores com prévia
  (computador e celular) e "enviar teste para mim".
- Ficha › Desenvolvimento: cartão da última 1:1 e da situação, com atalho ao histórico e a registrar (D3).
- Conferido a 375 px (lista em cartões com rótulos, sem rolagem horizontal).

### Testes

- Jest: regras puras (22 casos) com prova por mutação (30/44 dias, 80%, data futura, nota privada, escopo do
  gestor, entregável sem título: todas as mutações mortas), texto rico, lista e lembrete; RBAC.
- E2E (`test/reunioes-1a1.e2e-spec.ts`, 21 casos, `--runInBand`): RBAC, escopo, nota, registro, entregáveis,
  exclusão em cascata, histórico, lembrete com e sem SMTP e o agendador.
- Vitest: regras da tela, Excel, lista, assistente, página, histórico e o cartão da ficha.

## Limitações

- O "gestor" do lembrete e da coluna Gestor é o gestor direto do cadastro (contrato do vínculo); o escopo de
  quem entra como gestor continua sendo o das equipes (ADR 0015). Se os dois divergirem, a lista do gestor
  mostra o time das equipes e o lembrete agrupa pelo cadastro.
- O e-mail do lembrete e o aviso usam o modelo visual da T221 (nome da empresa, sem logotipo nem cores
  próprias por empresa).
- Lembrete agendado: um envio que falhe no meio fica em `enviando`/`reenviando` e não é retomado sozinho.
- PDF da 1:1 desabilitado (D6); visão do colaborador fica para o Portal (D7); sem calendário (D1, R-33).
- Comentário de entregável é texto simples (até 2.000 caracteres), sem edição nem exclusão.
