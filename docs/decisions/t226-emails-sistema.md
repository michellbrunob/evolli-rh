# T226 — E-mails do sistema (paridade com a referência)

**Data:** 03/12/2026 · **Estado:** em andamento na branch `codex/t226-emails` (sem PR).

## Objetivo

Completar os e-mails do sistema na ordem do mapa de e-mails (referência × Evolli): acesso,
aprovações, engajamento e o restante que já tem módulo no Evolli. Todo e-mail passa pela fila da
T221 ([t221-email-sistema.md](t221-email-sistema.md)): cota de 100 envios em 24 h contínuas, lista
permitida fora da produção, novas tentativas e conteúdo apagado ao fim.

## Regras gerais

- Modelos próprios: sem nome, marca, link ou texto literal da referência. A referência serve só para
  saber **quais** e-mails existem, **quando** saem e **para quem** vão.
- pt-BR com plural pela quantidade ("1 comentário", "3 comentários").
- Sem dados sensíveis no corpo nem no log: nada de CPF, valores, banco, agência, conta ou chave Pix;
  o corpo leva no máximo o primeiro nome de quem recebe e o nome de quem é citado. Os logs levam só
  ids e códigos.
- Sem duplicar: o e-mail que nasce de um evento com origem (`origem` + `origemId`) não entra duas
  vezes na fila para o mesmo destinatário.

## Decisões da proprietária (03/12/2026)

- **D1 — Senha:** o link de redefinição vale **30 minutos**, é de uso único e só o mais novo vale.
- **D2 — Conta bancária pelo Portal:** grava **na hora** (sai do fluxo de aprovação do RH) e avisa
  por e-mail o colaborador e o RH/DP.
- **D3 — Comunicado de férias:** ao registrar férias pelo RH/DP, uma janela pergunta "Enviar o
  comunicado por e-mail ao colaborador?" (Enviar / Não enviar); a escolha fica na trilha. O mesmo
  vale para a decisão de férias (aprovar ou recusar), qualquer que seja a origem do pedido.

## Decisões da entrega

- **D4 — Assunto do convite do Portal:** mesma ordem da referência (primeiro nome, empresa,
  Portal), com texto próprio: "{Nome}, a {Empresa} liberou seu acesso ao Portal do Colaborador".
- **D5 — Rodapé do convite:** bloco do Evolli (o que é o sistema, botão para acessar, dados tratados
  conforme a LGPD), a linha "Enviado pelo Evolli em nome da {Empresa}", o motivo do recebimento e o
  ano. Sem redes sociais, telefone ou selos de terceiros.
- **D6 — Convite de usuário do painel:** "Nova conta" passa a ter duas formas: **Enviar convite por
  e-mail** (padrão) — a conta nasce sem senha utilizável e a pessoa recebe o link para criar a
  própria senha (7 dias, uso único) — ou **Definir a senha agora** (como antes; a API continua
  aceitando `password`). O link do convite usa a mesma tela de senha (`#/redefinir-senha`), com o
  título "Criar sua senha".
- **D7 — Gestor no pedido de férias:** quando o pedido do Portal nasce "aguardando o gestor", o
  gestor direto do contrato recebe o aviso (e-mail do cadastro de contatos), além do RH/DP.
- **D8 — Comentários da 1:1 ao gestor:** comentário em entregável ou entregável concluído por outra
  conta que não a do gestor da 1:1 gera um aviso ao gestor; os eventos de uma janela de **30
  minutos** (contada do primeiro) saem num e-mail só, com as contagens.
- **D9 — PDI:** o lembrete automático sai **2 dias antes** de cada conversa prevista, para quem o PDI
  escolheu (colaborador, gestor e/ou RH); com "RH" marcado, o RH também recebe o aviso de conversa
  sem registro 7 dias depois. Avisos novos: ativação (colaborador e gestor), conferência do
  entregável (concluído ou ajuste pedido, ao colaborador) e remarcação de conversa prevista
  (colaborador e gestor).
- **D10 — Avaliação 90°/180°:** o lembrete diz o que falta: a autoavaliação, a avaliação do time ou
  as duas (assunto próprio para cada caso).

## Requisitos

| ID   | Requisito                                                                                                   |
| ---- | ----------------------------------------------------------------------------------------------------------- |
| R-01 | Convite do Portal com o assunto de D4 e o rodapé de D5.                                                     |
| R-02 | Link de senha: 30 min (D1), uso único mesmo com dois envios simultâneos, e um pedido novo anula os antigos. |
| R-03 | Convite de usuário do painel por e-mail (D6), compatível com a criação com senha.                           |
| R-04 | Conta bancária do Portal gravada na hora, com aviso ao colaborador e ao RH/DP (D2), sem dados da conta.     |
| R-05 | Registro de férias: comunicado por e-mail só com "Enviar"; a escolha vai para a trilha (D3).                |
| R-06 | Decisão de férias: a mesma escolha (D3); sem a escolha (cliente antigo), vale a regra da T224.              |
| R-07 | Pedido de férias pelo Portal: aviso ao gestor direto quando o pedido aguarda o gestor (D7).                 |
| R-08 | Lembrete da avaliação 90°/180° com o assunto pelo que falta (D10).                                          |
| R-09 | 1:1: aviso agrupado ao gestor, janela de 30 min (D8).                                                       |
| R-10 | PDI: lembrete automático 2 dias antes e "sem registro" ao RH, sem duplicar (D9).                            |
| R-11 | PDI: avisos de ativação, conferência de entregável e remarcação (D9).                                       |
| R-12 | Fila: pedido "único" por origem e destinatário e pedido agrupado com envio adiado.                          |

## Pendentes (e por quê)

- **Código de 2 etapas por e-mail (A8):** o Evolli usa MFA por aplicativo (TOTP); o código por
  e-mail é outra decisão de segurança. Fica para uma tarefa própria.
- **Lembrete da política de férias e aviso antes do prazo concessivo (B3):** o mapa não descreve a
  regra (quantos dias antes, para quem, com que conteúdo). Fica até a regra ser definida.
- **Sugestão/remarcação de data de férias (B4):** não observada na referência.
- **Admissão digital (B8), holerite disponível (D2) e resumo diário de prazos (D3):** dependem de
  módulos que o Evolli ainda não tem. Ligar na entrega de cada módulo.
- **Código de acesso da pesquisa identificada (C4):** fora do escopo desta entrega.
- **PDI — entregável enviado pelo colaborador (parte de C8):** o Portal ainda não tem "entregar";
  quando tiver, o RH recebe o aviso.
- **Confirmação de cadastro, boas-vindas e marketing (A6, A9):** fora de escopo (sem auto-cadastro,
  sem marketing).

## Etapa 4 — o restante do mapa

- **Escala publicada (D1 do mapa):** já existe (T221 R-11) e segue igual.
- **Mural (C1):** integrado pela T225 (aviso ao time por publicação); sem mudança aqui.
- **Pesquisas, 1:1 e decisões do Portal (C2, C5, C6, B5, B6):** já existiam; sem mudança.
- **Aniversários, Documentos e Benefícios (D5, D6):** a referência não manda e-mail.
- **Holerite (D2), resumo diário de prazos (D3) e admissão digital (B8):** sem módulo no Evolli;
  ficam pendentes (ver acima).

## O que foi feito

- **Etapa 1 — acesso:** senha em 30 min, consumo condicional (uso único com usos simultâneos) e
  anulação dos links anteriores ao pedir um novo (`auth.service.ts`); convite de conta do painel
  (`POST /v1/users` sem `password`, `notifyAccountInvitation`, tela "Nova conta" com "Enviar
  convite por e-mail" ou "Definir a senha agora", tela de senha com "Criar sua senha" pelo
  `&convite=1`); convite do Portal com assunto e rodapé novos; fila com pedido único e aviso
  agrupado (`fila-de-email.service.ts`). Migration `20261206100000_convite_de_conta`.
- **Etapa 2 — aprovações:** conta bancária gravada na hora com avisos (`portal-pedidos.service.ts`,
  `portal-avisos.service.ts`); `comunicarPorEmail` no registro e na decisão de férias, com a janela
  `PerguntaDoComunicado` na gaveta de registro e em "Responder solicitação"; aviso ao gestor direto
  no pedido do Portal. Migration `20261206110000_emails_aprovacoes`.
- **Etapa 3 — engajamento:** assunto do lembrete da avaliação pelo que falta; aviso agrupado ao
  gestor da 1:1; `PdiAvisosService` (agendador `PDI_LEMBRETES_INTERVALO_MS`, padrão 15 min,
  desligado nos testes) com lembrete automático, ativação, conferência e remarcação.
- **Prévias:** cada modelo gerado em HTML local e conferido em 600 px e 375 px, sem rolagem
  horizontal; o modelo único ganhou `meta viewport`.
- **Testes:** unitários das regras (fila, senha, convite, avisos, PDI, avaliação, 1:1) com prova
  por mutação (validade de 30 min, uso único, anulação, escolha da janela, gestor certo, janela de
  30 min, pedido único, lista permitida) e o e2e `test/emails-sistema.e2e-spec.ts`.
