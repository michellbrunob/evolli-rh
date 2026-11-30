# T221 — E-mail do sistema

**Data:** 30/11/2026 · **Estado:** em andamento (branch `codex/t221-email`).

## Objetivo

Enviar e-mail transacional por SMTP e ligar as funcionalidades que hoje ficam "aguardando e-mail".

## Decisões

- **D1 — Escopo:** núcleo (SMTP, fila e registro de envios, recuperação de senha) mais as ligações
  disponíveis hoje: Pesquisas, lembrete do PDI e aviso de publicação da Escala. Portal do colaborador,
  admissão digital e avisos de férias ficam para os respectivos módulos.
- **D2 — Configuração:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USUARIO`, `SMTP_SENHA`, `EMAIL_REMETENTE`
  só em variáveis de ambiente. Sem configuração, nada é enviado e o envio fica pendente, com aviso.
  A senha nunca vai para Git, log, auditoria ou resposta da API.
- **D3 — Lista permitida:** fora da produção, só os endereços de `EMAIL_DESTINOS_PERMITIDOS`
  recebem; os demais ficam registrados como "bloqueado pelo modo de teste".
- **D4 — Ritmo:** no máximo 100 e-mails em qualquer janela contínua de 24 horas (limite do
  provedor, configurável por `EMAIL_LIMITE_24H`). O excedente espera na fila, com prioridade:
  recuperação de senha → convites → lembretes e avisos.
- **D5 — Funil:** só clique, pelo próprio link do convite. Sem imagem rastreadora.

## Requisitos

| ID   | Requisito                                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------- |
| R-01 | Serviço de envio SMTP com fila persistente, novas tentativas com espera crescente e registro por envio. |
| R-02 | Limite de 100 envios em 24 h contínuas, com prioridade (D4).                                            |
| R-03 | Lista permitida fora da produção (D3).                                                                  |
| R-04 | Modelo visual único: nome da empresa, texto, botão de ação e rodapé de e-mail automático.               |
| R-05 | Login: "Esqueci minha senha" e tela de redefinição pelo link (token já existente), resposta neutra.     |
| R-06 | Pesquisas: convites e lembretes de todos os modelos saem por e-mail; estados enviado/falhou/sem e-mail. |
| R-07 | Onboarding: "Enviar teste para mim" habilitado; clique no funil.                                        |
| R-08 | Avaliação 90°/180°: convites e lembretes agendados (7 e 3 dias antes, no dia, depois) enviados.         |
| R-09 | Pesquisas comuns: botão para enviar convite e lembrete aos participantes, além de "Copiar link".        |
| R-10 | PDI: lembrete (individual e em massa) habilitado.                                                       |
| R-11 | Escala: aviso por e-mail ao publicar, quando "avisar" estiver marcado.                                  |
| R-12 | Configurações: estado do e-mail (configurado ou não, modo de teste, uso nas 24 h) e envio de teste.     |

## Fora de escopo

Portal do colaborador, admissão digital, avisos de férias, marketing e caixa de entrada.
