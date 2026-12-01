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
- **D6** — Exportar Excel da lista. **Revisto em 01/12/2026 (decisão da usuária):** o PDF passa a valer, gerado
  no servidor: o do PDI (individual, dos selecionados no Exportar e na barra de ações em massa) e o da 1:1, sempre
  sem a nota privada, com o nome da empresa no topo e o mesmo escopo da tela (o gestor só exporta o próprio time).
- **D7** — Portal do colaborador ainda não existe: a visão do colaborador fica para o módulo do Portal, a próxima
  tarefa. **Revisto em 01/12/2026:** os textos que dizem o que o colaborador vê no Portal ficam, como na referência
  ("o colaborador vê no Portal", "acompanha no Portal").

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
| R-24 | Mais ações: PDF sem a nota privada (D6, revisto) e excluir; sem cancelar nem rascunho.                                 |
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
  contagens, PDF sem a nota privada); histórico por pessoa; lembrete aos gestores com prévia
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
- A visão do colaborador fica para o Portal (D7); sem calendário (D1, R-33).
- O PDF usa o gerador simples do projeto (Helvetica, sem imagens): o layout leva o nome da empresa, não o
  logotipo.
- Comentário de entregável é texto simples (até 2.000 caracteres), sem edição nem exclusão.

## Revisão lado a lado (01/12/2026)

Decisões da usuária: o PDI com IA fica fora da v1 (sem item, botão ou opção, nem desabilitados); o PDF passa a
valer (D6 revisto); os textos do Portal ficam (D7 revisto).

### PDI

1. Vazio de primeiro uso com título próprio, "Usar um modelo" (com exemplos e "Ver modelos"), "Do zero" ("Criar
   do zero") e a contagem de ativos; "nenhum encontrado / limpe os filtros" só com filtro.
2. No vazio, o cabeçalho tem só Modelos e Novo PDI; Exportar só com PDI.
3. "Sem pontos" só para PDI em andamento (alerta do servidor, pílula e contagem do filtro).
4. Filtros de Gestor (com "Sem gestor") e Unidade (lotação vigente).
5. Coluna PDI só com o título.
6. Novo PDI: o Gestor começa em "Escolha o gestor" e o cadastro preenche ao escolher a pessoa.
7. Sem "Excluir rascunho" no assistente (só pelo ⋯ da lista).
8. O foco ajuda a sugerir o título e as competências.
9. Modelos do sistema: "Primeiros 90 dias no cargo" (4 categorias) e "Rumo à liderança".

### 1:1

10. "Registrar 1:1" abre a escolha de quem: abas Meu time / Todos da empresa, contadores, filtros de Gestor,
    Departamento e Situação, ordem por mais tempo sem 1:1, colunas Gestor, Última 1:1, Entregáveis, PDI e Situação
    e "Registrar" por linha.
11. Etapa 1: campo "Gestor" do cadastro; com gestor, o aviso de que a 1:1 é com ele e "Enviar lembrete de 1:1"
    (o lembrete existente, só para esse gestor e essa pessoa: `colaborador_ids` no `lembrete_1a1`); sem gestor, o
    RH com o aviso.
12. Etapa 2: resumo (pessoa e gestor · data · cargo) com Alterar; nota privada recolhida com "Adicionar";
    entregáveis começando em 0.
13. Vazio da aba com os chips Nota privada, Entregáveis com prazo e "N gestores com time".
14. Lembrar gestores: indicadores "Com 1:1 em 30 dias" e "Lembretes no mês"; "sem e-mail" como aviso na linha;
    filtros Departamento e Situação; colunas Time, Com 1:1 em 30 dias, Última 1:1, Último lembrete e Situação;
    legenda da situação no rodapé.

### PDF

- `GET /v1/pdis/:id/pdf`, `GET /v1/pdis/pdf?ids=…` (até 50, um por página) e `GET /v1/reunioes-1a1/:id/pdf`.
- Gerado no servidor pelo mesmo gerador sem dependência do web (`apps/api/src/common/pdf`); a nota privada nunca
  entra (os tipos de entrada nem têm o campo; testes de conteúdo e e2e).
- Escopo igual ao da página: fora do alcance, 404; papéis sem acesso, 403.

## Revisão dos menus (01/12/2026)

1. **Desarquivar** o PDI arquivado (volta ao estado de antes, concluído ou cancelado): `POST /v1/pdis/:id/desarquivar`
   (RH, DP e master), no ⋯ da linha e do detalhe, com evento na linha do tempo e trilha
   `desenvolvimento.pdi.desarquivado` (migration aditiva `20261202120000_pdi_desarquivado`).
2. "Cancelar PDI" em vermelho, com separador antes, e o ícone de círculo com X (lista e detalhe).
3. Menus Novo PDI, Exportar e Nova 1:1: seta › nos itens que abrem fluxo, descrição em segunda linha, separador e
   rodapé com o que o colaborador vê no Portal; "Usar um modelo" com "Da biblioteca ou criado pela empresa".
4. "PDF dos PDIs selecionados" desabilitado sem seleção, com o motivo.
5. ⋯ do modelo: "Ver prévia" em 1º lugar (a página do modelo, sem criar nada) e a descrição de "Duplicar para a
   empresa".
6. ⋯ da linha do PDI por status: em andamento (Abrir, Exportar PDF, Enviar lembrete, Duplicar, separador, Pausar,
   Concluir, Cancelar), pausado (Retomar no lugar de Pausar), arquivado (Abrir, Exportar PDF, Duplicar,
   Desarquivar). "Concluir" abre o PDI com a janela de concluir (`?concluir=1`).
7. 1:1: ⋯ por linha (Ver 1:1 da pessoa, Registrar 1:1, Abrir cadastro), Exportar como menu, separador antes de
   "Excluir 1:1" e ⋯ no histórico (Registrar 1:1, Abrir cadastro).
8. Escolha de quem: ordenação "Mais tempo sem 1:1" ou "Nome A–Z".
9. Ponto e entregável: as ações num ⋯ (anexar, editar no plano, excluir ponto em vermelho com separador; no
   entregável, concluir/reabrir, pedir ajuste, comentar e anexar ao ponto). O entregável não tem exclusão própria:
   sai pelo editor do plano.

## Rodada final dos menus (01/12/2026)

Os menus seguem a simulação real na referência:

1. ⋯ da linha por status: em andamento (Abrir PDI, Registrar acompanhamento, Enviar lembrete, Exportar PDF,
   Duplicar | Pausar PDI, Cancelar PDI); pausado (Abrir, Exportar PDF, Duplicar | Retomar PDI, Cancelar PDI);
   concluído (Abrir, Exportar PDF, Duplicar | Arquivar); arquivado (Abrir, Exportar PDF | Desarquivar, sem
   Duplicar); rascunho (Continuar rascunho | Cancelar PDI e Excluir rascunho, em vermelho). Concluir saiu da linha.
   "Registrar acompanhamento" abre o PDI com o registro da conversa (`?abrir=acompanhamento`).
2. ⋯ do detalhe: Editar PDI, Duplicar, Baixar PDF, Trocar gestor | Pausar (ou Retomar), Concluir | Cancelar (vermelho)
   e Arquivar (desabilitado com o motivo quando não cabe; no arquivado, Desarquivar).
3. Desfeito o ⋯ do ponto e do entregável (a referência não tem): voltam os ícones soltos e as ações do entregável
   dentro do detalhe. Sem "Excluir" no entregável.
4. Pausar pede o motivo (Afastamento, Licença, Outro motivo), com observação obrigatória em "Outro motivo";
   Excluir rascunho confirma que não dá para desfazer (o Evolli ainda não tem backup). Concluir por ponto, o próximo PDI com os pontos
   não atingidos e os arquivados ocultos por padrão ("Arquivados: Mostrar na lista") já estavam assim.
