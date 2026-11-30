# T221 — E-mail do sistema

**Data:** 30/11/2026 · **Estado:** implementada na branch `codex/t221-email` (commits locais, sem PR).

## Objetivo

Enviar e-mail transacional por SMTP e ligar as funcionalidades que hoje ficam "aguardando e-mail".

## Decisões

- **D1 — Escopo:** núcleo (SMTP, fila e registro de envios, recuperação de senha) mais as ligações
  disponíveis hoje: Pesquisas, lembrete do PDI e aviso de publicação da Escala. Portal do colaborador,
  admissão digital e avisos de férias ficam para os respectivos módulos.
- **D2 — Configuração (revista em 30/11):** duas origens, nunca misturadas. (1) A tela
  **Administração do Sistema › E-mail** (servidor, porta, segurança SSL/TLS ou STARTTLS, usuário,
  senha, remetente — nome e endereço —, endereço do sistema, lista permitida e limite em 24 h),
  gravada na tabela `configuracao_email`; (2) sem servidor preenchido na tela, as variáveis
  `SMTP_HOST`, `SMTP_PORT`, `SMTP_USUARIO`, `SMTP_SENHA`, `EMAIL_REMETENTE`, `EMAIL_URL_DO_SISTEMA`,
  `EMAIL_DESTINOS_PERMITIDOS` e `EMAIL_LIMITE_24H`. **A tela tem precedência.** A senha da tela só se
  escreve: é cifrada com AES-256-GCM pela chave `EVOLLI_CHAVE_SEGREDOS` (Base64 de 32 bytes, só no
  ambiente) e a API devolve apenas "definida em dd/mm". Sem a chave, a tela não aceita senha (422
  `chave_de_segredos_ausente`) e avisa. Sem configuração completa, nada é enviado: tudo fica pendente
  na fila, com o aviso do que falta. A senha nunca vai para Git, log, auditoria ou resposta da API.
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
| R-12 | Administração do Sistema › E-mail (só `master_tecnico`): configuração, estado e envio de teste.         |

## Fora de escopo

Portal do colaborador, admissão digital, avisos de férias, marketing e caixa de entrada.

## Decisões acrescentadas durante a entrega (30/11/2026)

- **D6 — Administração do Sistema (R-12 revisto):** área exclusiva do `master_tecnico` (menu e rotas
  ocultos para os demais; no servidor, `SomenteMasterTecnicoGuard` em todas as rotas `/v1/sistema/*`,
  403 para `admin_tecnico`, RH, DP, gestor, financeiro, colaborador, auditor e DPO, com a negação na
  trilha). Seções: **Integrações** (Secullum e outras APIs: "Em desenvolvimento", sem botão),
  **E-mail** (D2), **Armazenamento** (R2: só os nomes das variáveis, presentes ou ausentes),
  **Operação** (versão, ambiente e estado de API, banco, e-mail, armazenamento e antivírus, sem
  segredo) e **Contas internas** (lista somente leitura das contas master). Salvar a configuração e o
  envio de teste vão para a trilha (`sistema.email.configuracao_alterada`,
  `sistema.email.teste_enviado`), só com ids. A estrutura (`apps/api/src/sistema`,
  `apps/web/src/screens/sistema`) recebe novas integrações como seções.
- **D7 — Acesso total do `master_tecnico`:** decisão da proprietária. No avaliador central
  (`rbac.evaluator.ts`), o `master_tecnico` passa a ter acesso a todos os recursos de todas as
  empresas (inclusive documentos, salários e dados pessoais), para manutenção e rastreamento. Ficam
  com a regra de antes só os recursos de conta: `user_role` (regra da T030 — ninguém vira master pelas
  rotas comuns), `own_account`, `mfa` (nunca o próprio) e `access_log` (só leitura). Toda leitura
  sensível dele (documentos, contrato/salários, dados pessoais, contatos, ausências) gera
  `master.leitura_sensivel` na trilha, com o tipo do recurso e o id do colaborador. O `admin_tecnico`
  não mudou. **Rodada 2 (30/11):** as travas de escrita por papel nos serviços também foram
  abertas (documentos, ponto, contrato e salários, férias e ausências, escala, benefícios,
  dependentes, pesquisas, avaliação, onboarding, PDI, horários, solicitações, desativação). Sem
  empresa ativa, a escrita do master acontece na empresa do próprio registro (o guard resolve pela
  rota: colaborador, vínculo, PDI, pesquisa, benefício, ausência, ponto, política, movimentação,
  escala, solicitação, ou pelo `empresaId`/`vinculoId` do corpo) em vez de 404. Toda escrita dele
  gera `master.escrita` na trilha (tipo do recurso, empresa e id; desfecho real `success` ou
  `failure`, gravado antes da resposta). No web, o master tem os mesmos módulos, botões e ações do
  RH e do DP, mais a Administração do Sistema.
- **D8 — Contas master ocultas:** quem não é `master_tecnico` não vê contas master na listagem de
  usuários e recebe 404 (não 403) em qualquer rota `/users/:id`. A autoria já registrada
  (comentários, trilha) continua com o nome.
- **D9 — Provisionamento do master (ADR 0012):** só pelo comando de servidor
  `pnpm --filter @evolli/api provisionar:master -- --email <nominal> [--nome <nome>] [--confirmar]`,
  com `DATABASE_URL` exportada no shell. Cria a conta com senha aleatória mostrada **uma vez** no
  terminal (troca recomendada no primeiro acesso) ou promove uma conta existente (senha mantida,
  sessões encerradas). Recusa e-mails genéricos (admin@, root@, suporte@ etc.) e, com
  `NODE_ENV=production`, exige `--confirmar`. Trilha: `master.conta_provisionada`, só o id. A senha
  nunca vai para log, arquivo ou auditoria. Não foi executado em nenhum banco real ou da prévia.

- **D10 — Armazenamento pela tela:** endpoint, região, bucket, ID da chave de acesso e chave
  secreta (só de escrita, cifrada com `EVOLLI_CHAVE_SEGREDOS`, a tela mostra só "definida em dd/mm").
  A tela vale sobre as variáveis `R2_*`; sem nada salvo, vale o ambiente como antes. Ao salvar,
  entra em uso sem reiniciar (esta instância na hora; as demais ao subir e a cada minuto). "Testar
  conexão" faz um HeadBucket só quando clicado. Salvar e testar ficam na trilha, só com ids.
- **D11 — Antivírus (ClamAV) pela tela:** habilitado, host, porta e tempo limite; "Testar conexão"
  manda PING ao clamd só quando clicado. A tela vale sobre `EVOLLI_DOCUMENTOS_VERIFICADOR` e
  `CLAMAV_*`; sem nada salvo, nada muda; "Voltar à configuração do servidor" apaga a da tela.
  Desligar pede confirmação explícita (API: `confirmarDesabilitar`, senão 422
  `confirmacao_necessaria`), mostra o aviso fixo "Arquivos enviados sem verificação de vírus" e vai
  para a trilha. Desligado, o documento do colaborador entra e fica "em verificação" (não
  verificado; o download segue bloqueado), com o evento `pessoas.documento_colaborador.nao_verificado`.
- **D12 — Cores do onboarding:** no modelo "personalizado", a cor principal (faixa e botão, com
  texto legível) e a cor de fundo entram no e-mail. Só `#RRGGBB`; qualquer outro valor é ignorado.
- **D13 — Formulários da Administração do Sistema:** uma página com `PaginaComSecoes` (Integrações,
  E-mail, Teste de e-mail, Armazenamento, Antivírus, Operação, Contas internas), linhas de
  formulário, rodapé fixo com Cancelar e Salvar e a guarda de edição não salva; cada seção tem rota
  própria (`#/sistema/<secao>`).

## O que foi feito

- **Núcleo (R-01 a R-04):** `apps/api/src/email/` — regras puras (`regras-email.ts`), cifra
  (`cifra-de-segredos.ts`), configuração efetiva (`configuracao-email.service.ts`), modelo visual
  único (`modelo-email.ts`: empresa, título, texto, botão e rodapé automático, sem imagem),
  transporte SMTP (nodemailer; nos testes, `TransporteFalso`) e a fila persistente
  (`fila-de-email.service.ts`, tabela `email_envio`): prioridade senha/teste → convites →
  lembretes/avisos, janela contínua de 24 h, até 5 tentativas com espera de 1, 5, 15 e 60 min, envio
  fora da requisição (agendador a cada 1 min, `EMAIL_AGENDADOR_INTERVALO_MS`; desligado nos testes),
  conteúdo apagado ao fim, só o código do erro guardado, logs só com ids. Fora da produção, quem não
  está na lista permitida fica `bloqueado_teste` (na entrada e de novo no envio).
- **R-05:** "Esqueci minha senha" no login (resposta neutra) e a tela `#/redefinir-senha` (o token
  sai do endereço ao abrir). O e-mail de senha vence junto com o token (20 min).
- **R-06/R-08:** convites e lembretes do onboarding e da avaliação 90°/180° pela fila; o convite fica
  "aguardando e-mail" até o desfecho, que volta para `pesquisa_envio` (enviado, falhou ou bloqueado).
- **R-07:** "Enviar teste para mim" ligado (texto da etapa E-mail, para o e-mail da conta). Funil com
  enviados, **clicaram** (D5: `c=<id>` no link, `pesquisa_envio.clicado_em`, sem imagem) e não
  saíram.
- **R-09:** pesquisas comuns — "Enviar convite por e-mail" na tela final e "Enviar por e-mail ›
  Convite/Lembrete" nos resultados (anônima: ativos da empresa; demais: participantes; lembrete só a
  quem não respondeu).
- **R-10:** lembrete do PDI em andamento — no menu da linha e em massa na barra da seleção; vai ao
  colaborador e ao gestor responsável conforme as escolhas do PDI; trilha
  `desenvolvimento.pdi.lembrete_enviado`.
- **R-11:** ao publicar a escala com "avisar", cada pessoa com mudança e com e-mail recebe o aviso.
- **Migrations (aditivas):** `20261201100000_email_do_sistema` (`email_envio`,
  `configuracao_email`, `pesquisa_envio.clicado_em` e os valores de `AuditAction`) e
  `20261201110000_master_escrita_e_armazenamento` (`master.escrita`, `configuracao_armazenamento`,
  `configuracao_antivirus` e os valores de auditoria delas).

## Limitações

- `EMAIL_URL_DO_SISTEMA` (ou "Endereço do sistema" na tela) é obrigatório para enviar: os botões dos
  e-mails precisam do endereço absoluto, que não pode vir do cabeçalho da requisição.
- Enquanto um e-mail está pendente, o conteúdo (inclusive o link de senha) fica no banco; é apagado
  ao fim do envio. O limite de 24 h conta só os enviados.
- O lembrete automático do PDI (dois dias antes de cada conversa) e a opção "RH" dos lembretes não
  foram ligados; o lembrete manual vai ao colaborador e ao gestor.
- Acesso total do master: ele passa a ler respostas individuais de pesquisas, nomes de documentos e
  motivos de reprovação (decisão D7). Pessoa com vínculo em mais de uma empresa: sem empresa ativa,
  a escrita dele não tem empresa única e é recusada (409/404, como antes).
- Antivírus desligado vale para os documentos do colaborador; os anexos do PDI e as evidências das
  pesquisas continuam exigindo verificação (recusados com 503 enquanto desligado).
- Com várias instâncias da API, a configuração salva de armazenamento e antivírus chega às demais em
  até 1 minuto.
- Portal do colaborador, avisos de férias e admissão digital seguem fora (D1).
