# Estado de execução do Spec Kit — Evolli RH

**Última convergência:** 2026-11-30

**Base Git verificada:** `origin/main` em `8c3d8c3` (T140 e T142 integradas)

**Plataforma-base:** Evolli, por decisão de 2026-10-01
([ADR 0014](../docs/adr/0014-evolli-plataforma-base-e-encerramento-do-frappe.md)). O Frappe HR está
encerrado como candidato e permanece apenas como referência conceitual e visual.

**Constituição:** v1.4.0

**Finalidade:** manter a diferença explícita entre planejado, investigado, implementado, integrado,
bloqueado e cancelado.

Este ledger complementa `tasks.md`; não substitui o histórico do Git, os ADRs nem as decisões
versionadas. A condição de integração é comprovada por `main`, não por relato de chat ou por PR aberta.

## Legenda

- **Integrada:** código/documentação presente em `main` e validado pela CI correspondente.
- **Implementada:** entrega existe em branch/PR, mas ainda não está em `main`.
- **Investigada:** análise concluída sem alteração de código; resultado registrado aqui ou em documento.
- **Bloqueada:** pré-condição humana, contratual, de segurança ou infraestrutura ainda ausente.
- **Cancelada:** tarefa retirada formalmente do escopo.
- **Demonstrativa:** superfície visual sem capacidade operacional real.

**Como ler `sync-state.json` quando as integrações chegam fora de ordem.** `lastIntegratedTask` é o
**maior identificador no estado “Integrada”**, isto é, presente em `main` — não o último número
registrado. Uma tarefa de número menor que ainda não entrou fica em `openDeliveries`, com a sua PR,
e **não** puxa o campo para baixo: é o caso da T141, aberta na PR #133 enquanto a T142 já está em
`main`. Uma tarefa “Investigada” (a T143) conta em `lastRecordedTask`, mas não em
`lastIntegratedTask`, porque a legenda a distingue de “Integrada”. `lastRecordedTask` é o maior
identificador registrado em qualquer estado. O verificador só exige `lastRecordedTask ≥
lastIntegratedTask` e a presença literal dos identificadores citados na mudança.

## Marco integrado anterior — T001 a T049

O planejamento detalhado permanece em `tasks.md`, e a evidência técnica está no histórico Git e nos
ADRs/documentos indicados por cada tarefa. T020–T023 estão canceladas porque “Reserva Fiscal” é o nome
da empresa/projeto, não um módulo. T032 alinhou repositório, Spec Kit e PRD ao estado real, e é a
tarefa que manteve o arquivo de referência visual externa intacto (removido em 2026-11-25; fonte
oficial atual: `docs/DESIGN-SYSTEM-EVOLLI.md`). T049 encerra o
primeiro caderno de homologação de jornada e Banco de Horas.

> **Por que esta seção nomeia tarefas que uma faixa já cobre.** `pnpm spec:check` procura cada
> `T###` citado na mudança por **texto literal** neste arquivo (`scripts/check-spec-kit-sync.mjs`);
> uma faixa como “T001 a T049” não o satisfaz. Em Pull Request o contexto é só o título, mas no push
> para `main` é a mensagem inteira do commit de squash, que concatena os commits da branch — por
> isso T032, T065 e T066 derrubaram a CI de `main` sem nada de errado no código. A regra não foi
> alterada (T144): quem citar um identificador aqui não coberto nominalmente deve nomeá-lo antes.
>
> **Nota histórica — orientação superada pela T149.** O parágrafo acima descreve a regra que
> vigorou até a T148 e a instrução que a T144 deixou. Ambas estão **obsoletas**: desde a T149 o
> verificador fiscaliza a janela de entrega declarada em `sync-state.json`, e **citar um
> identificador em prosa não exige mais nomeá-lo aqui**. O texto permanece por ser o registro
> fiel do que se decidiu na época; não o siga como instrução. Ver a seção da T149.

## Execução integrada — T050 a T073

| Faixa     | Estado    | Resultado convergido                                                                                                                                                                                                                                                                                          |
| --------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T050–T060 | Integrada | Motor puro de jornada/Banco de Horas, contratos de extrato/compensação/fechamento, fila Verificar folhas e orquestrador puro de Ponto, sempre limitados às regras homologadas e a dados sintéticos.                                                                                                           |
| T061–T062 | Integrada | Panorama de prontidão operacional e contrato de persistência/auditoria futura de Ponto.                                                                                                                                                                                                                       |
| T063–T070 | Integrada | Superfícies demonstrativas de Ponto, Portal, Central de Solicitações, Banco de Horas e Repositório documental; não equivalem a operações reais. Inclui o contrato conceitual (T065) e o núcleo puro (T066) da Central de Solicitações de Pessoas, depois reconciliados com `PD-SOL-01` e `PD-SOL-03` na T139. |
| T071      | Integrada | Rate limit efetivo na recuperação de senha. Canal real de entrega do token continua fora do contrato operacional.                                                                                                                                                                                             |
| T072–T073 | Integrada | Superfícies demonstrativas de Colaboradores e Estrutura organizacional.                                                                                                                                                                                                                                       |

## Execução integrada — T074 a T103

| Faixa     | Estado                   | Resultado convergido                                                                                                               |
| --------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| T074      | Integrada                | Mapa de capacidades e roteiro seguro de implantação do Ponto V1.                                                                   |
| T075–T081 | Integrada, demonstrativa | Relatórios > Exceções, Calendário, Ajustes, Políticas de Banco de Horas, Fechamento/Espelho, Funções/Cargos e Motivos de ausência. |
| T082      | Integrada                | Direcionamentos de RH sobre documentos e solicitações; não criou backend genérico de solicitações.                                 |
| T083–T103 | Integrada, demonstrativa | Ampliação visual de Cadastros, Pessoas, Ponto e Relatórios, com limites explícitos de não persistência e ausência de dados reais.  |

## Fundação funcional integrada — T104 a T117

| Tarefa    | Estado    | Resultado principal                                                                                                                    |
| --------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| T104–T109 | Integrada | Estrutura organizacional, cargos, departamentos, áreas, equipes e centros de custo funcionais, com escopo de empresa e testes de IDOR. |
| T110      | Integrada | Tabelas de horário funcionais.                                                                                                         |
| T111      | Integrada | Colaboradores funcionais dentro dos contratos existentes.                                                                              |
| T112      | Integrada | Vínculo de horário por vigência.                                                                                                       |
| T113      | Integrada | Marcações e ajustes aditivos de Ponto em Visão do período.                                                                             |
| T114      | Integrada | Horário de referência somente leitura em Ponto, com proteção contra respostas obsoletas.                                               |
| T115      | Integrada | Histórico funcional real: registrar, efetivar, cancelar e retificar movimentações permitidas.                                          |
| T116      | Integrada | Autenticação web real por e-mail/senha e portão de sessão.                                                                             |
| T117      | Integrada | Painel de sessões ativas e revogação de sessão.                                                                                        |

## Segurança de contas e MFA — T118 a T132

| Tarefa    | Estado      | Resultado principal                                                                                                                             |
| --------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| T118      | Investigada | Recuperação de senha analisada; fluxo não é utilizável sem canal real de entrega. Gestão de contas foi indicada como próxima capacidade segura. |
| T119      | Investigada | Contrato de segurança da gestão de contas; identificou a necessidade de `GET /v1/users` paginado e escopado.                                    |
| T120      | Integrada   | API de listagem segura de contas de acesso.                                                                                                     |
| T121      | Integrada   | Interface funcional de Contas de acesso.                                                                                                        |
| T122      | Investigada | Arquitetura de MFA TOTP, recovery codes, criptografia, RBAC e rollout analisada.                                                                |
| T123      | Investigada | Especificação operacional de cofre e break-glass; distinguiu `DS-SEC-*` de `DS-OPS-01`.                                                         |
| T124      | Investigada | Inventário confirmou ausência de cofre/deploy gerenciado e aptidão apenas de dev/CI naquele marco.                                              |
| T125      | Integrada   | Núcleo backend de MFA TOTP e hardening concorrente de recovery code.                                                                            |
| T126      | Integrada   | Interface web do segundo fator, enrollment e reset administrativo.                                                                              |
| T127–T130 | Integrada   | Runbook, decisão de rollout, formulário de evidências e sincronização documental dos gates de MFA.                                              |
| T131      | Integrada   | `MFA_ENABLED` controlado pelo servidor, padrão desativado, com anti-bypass para fator já ativo.                                                 |
| T132      | Integrada   | Aceitação de risco: lançamento inicial sem MFA obrigatório; alvo universal preservado e ativação condicionada aos gates operacionais.           |

## Pessoas — T133 a T134

| Tarefa | Estado    | Resultado principal                                                                                              |
| ------ | --------- | ---------------------------------------------------------------------------------------------------------------- |
| T133   | Integrada | Pessoas > Documentos funcional para metadados e solicitações documentais, sem upload/download inventado.         |
| T134   | Integrada | Pessoas > Dados contratuais somente leitura, com guardas determinísticas contra respostas assíncronas obsoletas. |

## Solicitações gerais de Pessoas e convergência — T135 a T141

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                                                                                                    |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T135   | Investigada/bloqueada                     | Não existe controller, persistência Prisma nem RBAC real para Solicitações gerais. Nenhum código foi criado.                                                                                                                                                                           |
| T136   | Integrada                                 | `PD-SOL-01..05` aprovadas; ADR 0013 define Cloudflare R2 como provedor privado futuro sem habilitar upload.                                                                                                                                                                            |
| T137   | Não iniciada; substituída                 | Identificador histórico da fundação, substituído pela T139 após a convergência T138; nenhum código funcional foi criado.                                                                                                                                                               |
| T138   | Integrada                                 | Spec Kit versionado, protegido por gate na CI e reconciliado sobre `main` com T136, decisões aprovadas e ADR 0013.                                                                                                                                                                     |
| T139   | Integrada                                 | Fundação backend da Central: módulo NestJS, Prisma/migration, cinco endpoints, RBAC deny-by-default, CSRF, auditoria transacional e E2E. A revisão adversarial achou uma corrida de transições concorrentes, corrigida com lock de linha antes da integração.                          |
| T140   | Integrada                                 | Interface web funcional de Pessoas > Solicitações sobre os cinco endpoints da T139. Cliente tipado, guarda contra respostas obsoletas e RBAC refletido na experiência. Nenhum contrato de backend alterado. Três bloqueios achados em revisão adversarial e corrigidos antes do merge. |
| T141   | **Integrada** (PR #133, squash `8e3c15c`) | Ambiente local de demonstração e guia visual de acompanhamento. **Não é capacidade de RH**: é forma de olhar o que já existe, com dados sintéticos, numa máquina local.                                                                                                                |

## Limites da T139 e da T140 (implementados como limite, não como pendência esquecida)

- **Sem ESS.** Não existe vínculo autenticado `AccessUser <-> Colaborador`
  (`DP-23`, deliberadamente não materializado). O RH registra em nome do colaborador, como já ocorre em
  `solicitacoes-documento`; autoatendimento do colaborador depende de `DP-23` e não foi simulado.
- **Gestor sem capacidade de RBAC.** `PD-SOL-01` o definiu como consultivo, e consultivo não é uma
  capacidade: enquanto o escopo de equipe não for decidido, ele permanece negado por padrão.
- **Sem anexo, upload ou R2.** Continuam bloqueados pelos portões de conteúdo; a ADR 0013 aprovou o
  provedor privado futuro, nunca o upload.
- **Sem efeito automático.** Nada em ponto, férias, cadastro, vínculo, benefícios, Banco de Horas,
  Folha, fechamento ou "Verificar folhas"; sem bloqueio automático de fechamento.
- **Sem cronômetro de SLA.** Só marcos de acompanhamento (`enviada_em`, `primeira_revisao_em`).
- **Catálogo de motivos a validar com RH.** O mecanismo (código fechado, sem texto livre) é o que está
  aprovado; o conteúdo da lista é extensível de forma aditiva, como em `MotivoMovimentacao`.
- **Sem ESS na interface.** A T140 consome a mesma fundação: o RH registra em nome do
  colaborador e continua sendo o ator auditado. Nenhum login de colaborador é simulado.
- **A interface não é autoridade de segurança.** Ela esconde o que o servidor recusaria, por
  usabilidade; RBAC, escopo, CSRF e anti-enumeração continuam decididos no backend.
- **Sem anexo na tela.** Nenhum campo de arquivo, URL, conteúdo ou informação clínica é
  renderizado ou coletado — nem para `atestado`.
- **Sem prazo no navegador.** A tela exibe os marcos que o servidor gravou; não conta tempo,
  não calcula prazo e não promete conclusão.
- **Telas demonstrativas vizinhas preservadas.** T067 (Portal) e T068 (Central do RH) seguem
  demonstrativas e fora deste escopo, com teste de não regressão.

## Qualidade visual — T142 (integrada; expansão liberada)

| Tarefa | Estado                                                                                                               | Resultado principal                                                                                                                                                                                                                                                                                                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T142   | **Integrada** (PR #134, squash `8c3d8c3`); padrão visual B + modais aprovado; expansão **liberada de forma gradual** | Direção visual aprovada: alternativa B com modais. Piloto de `Pessoas › Colaboradores` **integrado em `main`**; a validação do proprietário segue tela a tela. A condição arquitetural caiu em 01/10/2026 (T143, ADR 0014): a expansão é agora **tela por tela, com validação visual antes de ampliar**. **Nada foi expandido até aqui**, e a correção compartilhada do `DataTable` segue fora de escopo. |

**Apoio externo:** skill `ui-ux-pro-max` (MIT, 2.13.0, commit `09170eec`), instalada localmente e
fora do versionamento, usada como **checklist consultivo**. A fonte de verdade de design é
`docs/DESIGN-SYSTEM-EVOLLI.md` + `tokens.css` + `src/components/` (desde 2026-11-25; antes, um arquivo
de referência externa, já removido); nenhuma regra divergente foi criada.

**Limites explícitos:** concluir o piloto **não** significa que o ecossistema foi revisado ou
corrigido. O diagnóstico cobriu as telas funcionais; as demonstrativas não foram avaliadas como
produto. Cada tela da expansão recebe identificador próprio e validação própria; liberar a expansão
não a conclui.

## Decisão arquitetural — T143 (investigada, concluída)

| Tarefa | Estado                      | Resultado principal                                                                                                                                                                                                                                                                                                                          |
| ------ | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T143   | **Investigada — concluída** | Avaliação do Frappe HR como possível plataforma-base, em ambiente descartável fora do repositório e só com dados sintéticos. **Decisão do proprietário em 01/10/2026 (ADR 0014):** o Evolli permanece como plataforma-base; o Frappe HR está encerrado como candidato e fica só como referência de fluxos, portal, aprovações e experiência. |

**Versões examinadas:** Frappe Framework 16.35.0 (MIT), ERPNext 16.36.0 (GPL-3.0), Frappe HR 16.20.0
(GPL-3.0, tag `v16.20.0` = `c0a04b80eeb7214…d0da041`), construção pelo `frappe_docker` em `f09126b`.
Base do Evolli na comparação: `origin/main` em `f2c1014`.

**Evidência determinante:** uma conta com vários vínculos exige **extensão relevante**; a regra de
"Employee único por conta" aparece em diversos pontos do HRMS e do ERPNext; no protótipo descartável,
10 de 58 tipos de registro ficaram com contexto de vínculo e 48 não; relatórios, compartilhamentos,
notificações e cinco endpoints do portal ainda exigiriam adaptação. Isolamento de queixas e
autoaprovação são corrigíveis, mas não resolvem o ponto estrutural. Estimativa medida para o mesmo
escopo de piloto sobre o Frappe: **≈ 30–50 dias**.

**Limites explícitos:** a decisão **não** afirma que o Frappe é inseguro ou inadequado em geral —
afirma que o custo de adaptação ao modelo do Evolli não compensa neste projeto. **Nenhuma migração**
de dados ou módulos será feita. **Proibido copiar ou adaptar código GPL** (ERPNext e HRMS) sem
análise específica de licença. Nenhum código do Evolli foi alterado nesta investigação, e nada foi
copiado para este repositório. As evidências ficam em `C:/MB/Sistema RH/frappe-prova/`, fora do
versionamento, por tamanho e por conterem um ambiente de execução. O ambiente de prova foi encerrado
operacionalmente em 01/10/2026, com volumes, imagens e evidências preservados.

## Hardening e convergência — T144 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                                                                                                                                                       |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T144   | **Integrada** (PR #135, squash `0699e3d`) | Quita as quatro pendências não bloqueantes da T142 (R1, R2, R3 e O1), fixadas pelo proprietário como **pré-condição da expansão visual**, e converge o ledger para T032, T065 e T066, restaurando a CI de `main`. Nenhuma tela nova recebeu o padrão; a regra do verificador do Spec Kit **não** foi alterada. Base: `main` em `8c3d8c3`. |

**O que mudou.** O `Modal` de detalhe de Colaboradores passou a declarar alteração pendente e
bloqueio durante a gravação, encerrando o descarte silencioso do nome (R1). A confirmação de
descarte virou um `alertdialog` nomeado pelo próprio texto, que recebe o foco ao aparecer e o
devolve a quem editava ao continuar (R2). O comentário que prometia `inert` foi substituído pela
descrição dos três mecanismos reais que deixam o fundo fora de alcance — camada fixa, foco preso e
`aria-modal` (R3). O texto que afirmava ordem inalterada na navegação foi corrigido: a ordem
relativa muda pelo agrupamento, sem perder destino nem permissão (O1).

**Contenção de foco.** A revisão da PR #135 achou que a confirmação declarava `aria-modal` mas deixava
o `Tab` alcançar os campos atrás dela. Enquanto está aberta, o escopo do foco passa a ser só o
`alertdialog`, que abre direto em “Continuar editando”; `Escape` e “Continuar editando” fecham só a
confirmação e devolvem o foco ao elemento anterior.

**Por que a CI de `main` caía.** `pnpm spec:check` procura cada `T###` citado na mudança por texto
literal no ledger. Em Pull Request o contexto é o título; no push para `main` é a mensagem inteira
do commit de squash, que concatena os commits da branch. Três pushes seguidos falharam assim — T065
e T066 na T139, T066 na T140, T032 na T142 — sem nenhum defeito de código. Os três agora são
nomeados nas faixas que já os cobriam.

**Limites explícitos:** a T144 não inicia a expansão visual, não toca a PR #133 nem a branch da
T141, e não trata as observações O2–O5 das revisões, que seguem registradas.

## Hardening pós-T141 — T145 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                                                                                                                                                        |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T145   | **Integrada** (PR #136, squash `bbb7942`) | Quita as duas ressalvas não bloqueantes que a revisão final da PR #133 registrou e que entraram em `main` sem correção: o Spec Kit autocontraditório sobre T141/T144 e o prazo declarado que não era o prazo real. Não toca API, web, Prisma, migrations, seed, credenciais, dependências nem a direção visual. Base: `main` em `8e3c15c`. |

**Prazo de parede.** Os laços de espera contavam ITERAÇÕES, não segundos. Como cada volta gastava
até `MS_TIMEOUT_TENTATIVA_HTTP` (3s) na requisição mais 1s de intervalo, o número anunciado valia
até quatro vezes mais: "180s" da API chegavam a 720s, "90s" da web a 360s e a janela de 10s do
passo 8/8 a 39s — e a mensagem de falha anunciava o prazo menor, o que atrapalhava o diagnóstico.
Agora o orçamento é tempo real: a tentativa HTTP recebe `min(timeout, o que resta)`, o intervalo
sai do mesmo orçamento, nenhuma tentativa nova começa sem orçamento, a morte do processo segue
interrompendo a espera na hora, e um teto de voltas impede que um relógio que não anda vire espera
infinita. `esperar`, `confirmarProntoWeb` e o laço do `pg_isready` passam a compartilhar um único
`aguardarComPrazo`.

**Relógio monotônico e injetável.** O relógio entra por `deps.agora`, com padrão
`performance.now()`: `Date.now()` pode recuar num ajuste de NTP e esticar ou encurtar uma espera de
180s já em curso. A injeção é o que torna o teste determinístico — nenhum milissegundo real é
gasto para provar um orçamento de 180s.

**Tolerância do passo 8/8 recalibrada.** `SEGUNDOS_CONFIRMACAO_FINAL_WEB` passa de 10 para 30: o
número mudou de unidade, não de intenção. O Vite frio aceita a conexão e a segura enquanto
transforma o módulo, então cada tentativa custava o timeout inteiro e as 10 voltas antigas davam
até 39s de tolerância real; mantido em 10, o prazo de parede reprovaria ambiente que antes subia.

**Limites explícitos:** a T145 não reabre T141–T144, não inicia a expansão visual e não trata as
observações O2–O7 e O11 das revisões anteriores, que seguem registradas.

## Arquitetura modular e protótipo do shell — T146 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                                                                                                                                                                        |
| ------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T146   | **Integrada** (PR #137, squash `2e55837`) | Mapa modular do ecossistema e protótipo navegável do shell, isolados em `docs/prototipos/t146/`. **Não é capacidade de RH e não altera tela funcional alguma**: só documentação e protótipo estático. O proprietário aprovou a evolução visual e congelou a fundação (ver decisão abaixo); a prioridade passa a ser a implementação de módulos funcionais. |

**O que a tarefa é — e o que não é.** A T146 organiza **arquitetura da informação**: quais módulos
existem, como a navegação os agrupa, o que cada workspace mostra e onde entram atalhos, pendências e
listas. Nenhuma tela funcional foi redesenhada, nenhum contrato mudou e nenhuma dependência entrou.
O protótipo é estático: não fala com a API, não grava nada e se identifica permanentemente como
sintético.

**Referência ao Frappe, nos limites da ADR 0014.** Dele vieram **somente conceitos** de arquitetura
da informação — workspace por módulo, agrupamento da navegação, atalhos, listas com filtros, fila de
pendências e visão geral do ecossistema. Nenhum código, HTML, CSS, componente, texto, ícone, imagem
ou ativo foi copiado, e nenhuma dependência foi adicionada. A decisão de plataforma **não** foi
reaberta: o Evolli segue como plataforma-base.

**Inventário real, derivado do código.** O protótipo mostra o estado verdadeiro de cada tela, não
uma promessa. Contado nesta tarefa a partir de `apps/web/src/screens/` e da navegação, não
reaproveitado de texto anterior: **45 telas folha** hoje — **11 funcionais** (leem e gravam pela
API), **1 parcial** (`Pessoas › Dados contratuais`, consulta real sem escrita) e **33
demonstrativas** (dados de exemplo no próprio código). Os módulos do mapa que ainda não têm tela
aparecem como **planejados**. Nenhum indicador sugere produção ou homologação.

**Tela real e capacidade são escalas distintas, e o protótipo nomeia cada uma.** Tela real é
arquivo de tela-folha em `apps/web/src/screens/` — a escala da manchete, com os seis contêineres
de abas descontados. Capacidade é item do mapa proposto: pode ser fluxo dentro de outra tela
(admissão vive dentro de Colaboradores; as marcações, dentro da Visão do período), aparência sem
código atrás, ou plano. Uma capacidade que aponta para uma tela real herda o estado dela, e a
contagem tem fonte única em `docs/prototipos/t146/dados.js` — foi a mistura silenciosa das duas
escalas que fez a 1ª versão anunciar 11 telas funcionais acima de uma lista com 13 nomes.

**Folha, eSocial e obrigações fiscais** aparecem somente numa seção de evolução futura, fora da
navegação operacional, justamente para não serem lidos como capacidade existente.

**Limites explícitos:** a T146 não inicia a expansão do padrão B para outro módulo, não implementa
folha, eSocial, férias, benefícios nem clima, não altera `apps/api`, Prisma, migrations, contratos,
RBAC ou dados, e não toca nas telas funcionais de `apps/web`.

**Decisão do proprietário — aprovação visual e congelamento da fundação.** _"Aprovo a evolução
visual da T146, porém devemos focar agora na entrega dos módulos funcionais e testados, deixando o
acabamento visual final para o fim."_ Interpretação vinculante, registrada por extenso em
[`docs/decisions/t146-arquitetura-modular-shell.md`](../docs/decisions/t146-arquitetura-modular-shell.md):
a arquitetura modular, o shell, os tokens, o padrão B, a sidebar e os modais ficam aprovados como
**fundação visual**, e essa fundação fica **congelada** — sem expansão ou redesenho amplo agora.
Durante a implementação dos módulos, só correção necessária de usabilidade, acessibilidade,
responsividade ou bloqueio operacional pode alterar a interface; refinamento estético e acabamento
visual final ficam para uma etapa posterior. A prioridade passa a ser entregar **módulos
funcionais, testados e homologáveis com dados sintéticos**. A aprovação foi visual; a integração
veio depois, pela PR #137 (squash `2e55837`), com a CI de `main` verde.

## Homologação funcional da Admissão — T147 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                                                                         |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T147   | **Integrada** (PR #138, squash `1d7531c`) | Primeira fatia funcional depois do congelamento da fundação visual: homologou a **admissão** (colaborador, vínculo e referência organizacional inicial) de ponta a ponta, com prova de coerência em Colaboradores, Dados contratuais e Histórico funcional. |

**O que a tarefa é.** A T147 não inventa capacidade: ela **endurece e homologa** o fluxo de
admissão sobre os contratos que já existem em `apps/api` e nas telas funcionais de `apps/web`.
O critério de pronto é um cenário sintético completo, provado por teste e verificado em navegador
real — não a existência de código.

**Limites explícitos:** a T147 não implementa importação de ponto/AFD, REP, banco de horas, férias,
benefícios, clima, dependentes, folha, eSocial, obrigações fiscais, R2/anexos, MFA, ESS/MSS; não
redesenha a arquitetura visual; e não copia código ou ativo do Frappe.

**Nota de escopo — investigação anterior sob o mesmo identificador.** Houve uma investigação de
importação de marcações de ponto que **parou no gate técnico** e não produziu branch, commit nem
alteração de Spec Kit. Ela não é entrega e não ocupa o identificador: a importação AFD segue
bloqueada pela ADR 0008 (decisão 4 — origem única manual) e pelas pendências `DP-3J-07`,
`DP-3J-20`, `DP-3J-09`, `DP-3J-11` e `DS-OPS-01`.

**Ressalvas registradas na revisão final, não tratadas na T147:** o banco local de demonstração
ainda refletia o seed anterior (a efetivação só aparece depois de reexecutar `seed:demo`); o
`POST /v1/colaboradores` devolve apenas o colaborador, exigindo dois GETs para alcançar vínculo e
movimentação; e o formulário admite por **uma** referência organizacional, embora a API aceite as
seis.

## Integração de registros de ponto — T148 (pacote de decisão entregue)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                                                                                                                                                                                      |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T148   | **Integrada** (PR #139, squash `9521e32`) | Convergiu a T147 e avaliou a fundação para receber registros de ponto do sistema atual. A investigação confirmou que os contratos existentes não definem, sem invenção, chave de idempotência nem autenticação de ator não humano — por isso não há implementação: o resultado é um [pacote de decisão](../docs/decisions/pacote-decisao-integracao-registros-ponto.md). |

**Por que não houve implementação.** A regra da tarefa exige que origem, formato, autenticação,
idempotência, relação com empresa/colaborador/vínculo, duplicatas, preservação da marcação original,
auditoria e resposta a erro estejam definidos nos contratos existentes, sem invenção. Dois pontos
fecham o caminho de código, confirmados em código e documento: (1) o único `@@unique` de
`evento_ponto` é `(id, empresaId)` — não serve para deduplicar marcação externa, e o contrato do
lote AFD (T042 §7) proíbe inferir a chave natural; (2) não existe, em nenhuma rota do produto,
mecanismo de autenticação para um ator não humano — `evento_ponto.registrado_por_user_id` é
obrigatório e aponta para `AccessUser` humano, e o `CsrfGuard` exige sessão para emitir o token.
A origem automatizada também segue proibida pela ADR 0008, decisão 4, até ADR nova ou emenda formal.

**Limites explícitos:** a T148 não implementa folha, banco de horas, adicional noturno, DSR,
fechamento, transmissão fiscal, REP-P, PAdES, AEJ nem integração externa real sem contrato e
autorização próprios — nenhum desses limites foi tocado, porque nenhum código foi escrito.

## Verificador do Spec Kit — T149 (hardening da regra de identificadores)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                                                                             |
| ------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T149   | **Integrada** (PR #140, squash `078fde5`) | Corrigiu na origem o falso positivo que derrubou a CI de `main` quatro vezes. A regra deixa de exigir registro literal de todo `T###` citado em prosa e passa a fiscalizar a janela de entrega declarada em `sync-state.json`. Primeiros testes do verificador. |

**Prova em produção.** O próprio squash `078fde5` cita em prosa narrativa os identificadores que
derrubavam a CI — as duas referências ao parser AFD, além de T032, T065 e T066 — e a CI de `main`
passou **3/3** (run `37483858437`), com `pnpm spec:check` imprimindo _"Spec Kit sincronizado"_. O
primeiro push real de squash depois da correção é também a demonstração de que ela funciona.

**A decisão da T144 foi revertida, e isto é deliberado.** A T144 escolheu curar os identificadores
já queimados e registrou três vezes — ledger:190, `tasks.md`:677 e `tasks.md`:712 — que **a regra do
verificador não foi alterada**. Aquela escolha não segurou: duas referências históricas ao parser
AFD, citadas em prosa, derrubaram a CI de `main` no push do squash `9521e32` (T148) — a quarta
ocorrência, três integrações depois da advertência. A T149
muda a regra, com autorização explícita do proprietário no enunciado da tarefa, porque o defeito
estava no gerador e não nos identificadores.

**Causa raiz, confirmada em execução e não só por leitura.** Dois defeitos estruturais somados:

1. **Escopo.** `.github/workflows/ci.yml:34` define
   `SPEC_KIT_CHANGE_CONTEXT: ${{ github.event.pull_request.title || github.event.head_commit.message }}`.
   Em Pull Request isso é só o título; no push para `main` é a mensagem inteira do squash, que
   concatena os commits da branch. Toda prosa explicativa virava exigência de registro — citar uma
   tarefa antiga não é entregá-la. É por isso que a PR #139 passou 3/3 em `ea9cea6` e o mesmo
   conteúdo reprovou em `9521e32`.
2. **Busca.** A extração usava fronteira de palavra (`\b`), mas a verificação usava
   `String.includes`, que é substring. Numa faixa `T104–T109` a string `T104` existe e passa,
   `T105` não existe e reprova: **o extremo de uma faixa passava por acidente e o miolo nunca
   passava**. Medido com `String.includes` sobre os artefatos da base `9521e32`, estado em que a
   CI quebrou — e não sobre o head desta branch: **118 dos 149 identificadores reprovariam se
   citados**.

**A regra nova.** "Quais tarefas esta mudança entrega?" não é pergunta para texto livre — é o
próprio Spec Kit que responde, em `sync-state.json`:

- **Tarefas entregues** = a janela `(lastIntegratedTask, lastRecordedTask]`, lida e não inferida.
  Todas continuam obrigatórias nos dois artefatos. Suporta mais de uma entrega aberta e não presume
  que a de maior número seja a corrente.
- **Identificadores citados** no contexto respondem a uma única pergunta: são futuros
  (`> lastRecordedTask`)? Se sim, há trabalho citado e não registrado — reprova. Se não, são
  referência histórica legítima, cujo registro já foi fiscalizado quando aquela tarefa era a
  corrente.
- **Cobertura** passa a expandir faixas (`T104–T109`, `T001 a T049`) e a casar por fronteira de
  palavra — **mais estrito** que `includes`, não menos.
- **Contexto ausente é fail-closed.** Em `workflow_dispatch` os dois lados do `||` são nulos, o
  GitHub injeta `""`, e `??` não caía no fallback: o gate virava **no-op silencioso**. Fechado.

**Por que não enfraquece o gate.** A tarefa efetivamente entregue continua obrigatória nos dois
artefatos; citar tarefa futura continua reprovando; a busca ficou mais rígida. O que deixou de ser
fiscalizado — menção narrativa a tarefa antiga — nunca foi sinal de entrega. Nenhuma lista de
exceções e nenhum identificador tratado como caso especial: as duas referências históricas ao
parser AFD **não** ganharam entrada autônoma neste ledger, nem whitelist, nem qualquer mecanismo
de compatibilidade. Esta seção evita nomeá-las justamente para que o ledger não as registre como
efeito colateral da própria explicação.

**Prova.** `scripts/spec-kit-sync.core.test.mjs` reproduz literalmente a mensagem do squash
`9521e32` e inclui o caso `1b`, que reimplementa a regra anterior e prova que ela reprovava as duas
referências históricas no mesmo texto em que a regra nova passa — os identificadores aparecem lá,
como fixture de regressão, que é o lugar certo para eles. Os testes 2, 3 e 3b provam que tarefa
entregue ausente de um dos artefatos ainda reprova, nomeando o arquivo que falta.

**Estado malformado é fail-closed.** A primeira versão desta tarefa fechou o no-op do contexto e
abriu um equivalente no estado: sem validar `sync-state.json`, um `lastRecordedTask` ausente,
`NaN`, `Infinity`, decimal ou string não numérica fazia `tarefasEntregues` devolver lista vazia e
`numero > NaN` ser sempre falso — **os dois braços do gate desligavam**, e o verificador aprovava
com os dois artefatos vazios. A regra anterior à T149 falhava fechado por acidente, ao procurar o
literal `"Tundefined"`. `validarEstado` é a validação **única**, chamada pelo núcleo antes de
calcular a janela e pelo CLI antes de ler artefato: exige os dois campos, inteiros seguros e não
negativos, com `lastIntegratedTask <= lastRecordedTask`. A mensagem nomeia o campo e o tipo
recusado, nunca o conteúdo nem um stack, e o CLI encerra com código não zero. No caminho, o CLI
deixou de derrubar o processo diante de manifest ou artefato de governança ilegível — agora vira
diagnóstico.

**Limitações conhecidas, deliberadamente não tratadas:** identificador em caixa baixa (`t151`) e
caracteres zero-width entre as letras escapam da detecção de tarefa futura. Valem igualmente para
a regra anterior — nenhuma das duas é regressão desta tarefa.

**Limites explícitos:** a T149 não toca código funcional de RH, banco, seed, Prisma, migrations,
integração de ponto, autenticação, auditoria nem RBAC; não aprova nenhuma decisão do pacote da
T148; e não reescreve nenhuma mensagem de commit já integrada.

**Dívida registrada e não tratada aqui — convergência de atributos do seed.** O seed de
demonstração é idempotente **por existência**: `garantirColaborador` confere se o registro já
existe e, se existir, não aplica o payload declarado. Quando a T147 passou a enviar
`cargoId: analista.id` para `DEMO-A-0001`, o registro já existia de uma execução anterior e o
atributo nunca foi aplicado — a alocação vigente ficou sem cargo, silenciosamente divergente da
intenção do seed atual. Caso conhecido: `DEMO-A-0001` e `cargoId`. Precisa de tarefa própria para
decidir entre convergir atributos de registros preexistentes ou documentar a limitação; **não foi
corrigida na T149**.

## Gestor consultivo — T150 (pacote de decisão entregue)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                                                                                                                  |
| ------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T150   | **Integrada** (PR #141, squash `ba80157`) | Convergiu a T149 e avaliou a fundação para um Portal da Liderança somente leitura. O gate da própria tarefa reprovou a implementação: não existe contrato que determine a equipe de um gestor. Resultado: [pacote de decisão](../docs/decisions/pacote-decisao-escopo-do-gestor.md) reusando `DP-8`. |

**Por que não houve implementação.** A tarefa condiciona o código a já existir contrato seguro e
inequívoco para determinar a equipe do gestor, e proíbe derivá-la de cargo, nome, papel, e-mail,
empresa inteira ou heurística de lotação. Faltam **três elos independentes**, e a ausência de cada
um é decisão registrada, não lacuna:

1. **Nenhuma relação gestor/subordinado existe, nem estruturalmente** — ADR 0006, decisão 8,
   reafirmada nas ADRs 0007, 0008 e 0010 e em dois comentários do próprio schema
   (`schema.prisma:515` e `:765`). Varredura por `gestorId`, `responsavelId`, `liderId`,
   `managerId`, `supervisorId`, `chefeId`, `reportaA` e `parentId` em todo o schema e em todas as
   migrations: **zero campos**.
2. **Nenhum vínculo entre conta e pessoa** — `DP-23`, descrito no schema como "deliberadamente nao
   materializado". O sistema não sabe qual colaborador é o gestor autenticado.
3. **Estrutura não é fronteira de autorização** — `escopo.util.ts:8-9`: `empresaId` é a única
   fronteira. A ADR 0006 antecipou literalmente este caso e determinou que transformar departamento
   ou área em fronteira exige **ADR nova ou emenda formal, com migration própria**.

**O código já recusava, pelo mesmo motivo.** O avaliador RBAC nega o `gestor` em seis ramos,
nominalmente, registrando que "conceder exigiria escolher a fronteira (equipe? departamento?
direto ou indireto?) por conta própria". O RBAC contém **seis testes cujo título nomeia
explicitamente o gestor em cenários de negação** — um deles em um `describe` chamado
`"gestor: negado enquanto DP-8 nao for decidida"` — além de casos parametrizados que o incluem em
listas de papéis negados. **Não há concessão de capacidade ao gestor**: nenhum ramo `case "gestor"`
concessivo existe em `apps/api/src`. Implementar exigiria reverter testes escritos de propósito
para impedir exatamente isso.

**O campo que parece resolver e não resolve.** `AccessUser` tem `unit_id` e `team_id`, mas são
`TEXT` sem FK, aceitos por `@IsString()` sem validação contra a empresa, ausentes do
`AuthorizationSubject` (que tem só `userId`, `role`, `companyId`) e sem semântica definida —
"equipe que lidera" ou "equipe a que pertence" são opostos para efeito de escopo. Usá-los seria
inventar a relação e abrir vetor de vazamento entre empresas. **A ausência de FK é original e
deliberada:** a ADR 0003, decisão 8, a condicionou a _"até a Etapa 1 criar essas entidades de
fato"_. A condição já se cumpriu — `Equipe` e `UnidadeOrganizacional` existem desde as T104–T109 —
mas **a FK nunca foi adicionada**. Dívida de integridade referencial preexistente, registrada aqui
e **não tratada** por esta tarefa.

**Fato novo que a T150 registra.** A ADR 0006 classificou `P8.2` (o escopo do gestor tende a ser
por equipe?) como "genuinamente futura", condicionada a _"quando a entidade colaborador existir"_.
**Essa pré-condição foi satisfeita** — `Colaborador`, `VinculoFuncional` e `AlocacaoOrganizacional`
existem e são funcionais desde as T104–T117 e a T147. `DP-8` deixou de estar bloqueada por ausência
de modelo; está pendente apenas de **decisão de negócio**.

**Limites explícitos:** a T150 não cria endpoint, controller, model, migration, regra de RBAC, ação
de auditoria, alteração de seed nem tela; não afrouxa nenhuma negação vigente; não reinterpreta
campo existente; e não aprova nenhum item do pacote da T148.

## Gestor consultivo — T151 (fundação segura, decisão aprovada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                                                       |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T151   | **Integrada** (PR #142, squash `a356418`) | Formaliza a decisão do proprietário na [ADR 0015](../docs/adr/0015-escopo-do-gestor-consultivo-e-vinculo-conta-colaborador.md) e entrega a fundação: três tabelas, RBAC próprio, administração pelo RH e consulta consultiva pelo gestor. |

**A decisão, literalmente.** Em **06/10/2026** o proprietário aprovou:
_"Aprovo as recomendações 1 a 9 para o escopo do gestor e DP-23"_. A ADR 0015 registra as nove
decisões vinculantes; o [pacote da T150](../docs/decisions/pacote-decisao-escopo-do-gestor.md) passa
a **Aprovado**, com o texto original preservado como registro do raciocínio.

**`DP-8` e `DP-23` passam a RESOLVIDAS — e somente no recorte aprovado:** gestão por equipe,
múltiplas equipes por gestor, subordinados diretos, um principal e no máximo um substituto vigentes,
conta ligada explicitamente ao colaborador da mesma empresa, vigência e histórico auditável,
exceções só pelo RH com justificativa e prazo. **Continuam NÃO aprovados e não foram habilitados:**
gestão matricial permanente, departamento inteiro e empresa inteira.

**As invariantes vivem no banco, não na aplicação.** FK composta `(equipe_id, empresa_id)` contra
`equipe(id, empresa_id)`; EXCLUSION CONSTRAINT sobre `daterange` para sobreposição temporal —
inclusive `(equipe, papel, período)`, que é o que permite principal e substituto coexistirem sem
admitir dois principais; índices parciais únicos como complemento, para que a colisão concorrente
devolva 409 estável; CHECK de intervalo coerente e de justificativa não vazia; e CONSTRAINT TRIGGERS
de **duas portas** para o que atravessa tabelas — porque uma invariante entre tabelas só fica
garantida se toda porta capaz de quebrá-la disparar a verificação. Todas foram **provadas contra
PostgreSQL real antes de escrever a primeira linha de service**.

**O escopo nunca cai para "tudo".** A resolução é sessão → `access_user_colaborador` →
`atribuicao_gestor_equipe` → alocação vigente. Em qualquer passo que falhe, o resultado é **lista
vazia** — a função retorna antes de consultar, de modo que o fallback para a empresa inteira é
impossível por construção, não por cuidado no `where`.

**Fora desta entrega, por ausência de contrato seguro e não por esquecimento:** **resumo de jornada**
não existe como dado nem como rota (`DP-3J-12` segue pendente), e **andamento de solicitações** tem
modelo seguro mas `tipo`/`motivo` revelam condição de saúde por inferência — `PD-SOL-05` só autoriza
"informação operacional mínima", que ainda não está definida. Ambos para a **T152**, com decisão
própria. Criar consulta paralela sem contrato seria inventar a fronteira, que é o que a T150 recusou.

**Correções da revisão adversarial (mesma T151, segunda rodada).** A revisão encontrou dois
bloqueios e uma ressalva forte, todos fechados nesta branch:

- **A data de autorização vinha do cliente.** `GET /v1/gestor/equipe` aceitava `?dataReferencia=`, e
  o serviço resolvia com ela a ligação e as atribuições **do próprio ator** — `hoje()` era apenas o
  padrão, nunca um teto. Um gestor encerrado recuperava a equipe informando data da janela antiga, o
  que contradiz a decisão 8 da ADR 0015 (_"Decisões de acesso usam o estado vigente"_). O parâmetro
  foi **removido** das duas rotas consultivas; enviá-lo responde 400, e o dia civil passou a sair de
  `America/Sao_Paulo` em vez de UTC. O teste E2E que cristalizava o comportamento como correto foi
  substituído por cinco que provam o contrário, e eles falham no SHA anterior.
- **A equipe de demonstração estava vazia.** `matriculaNaEquipe` era recebida e nunca usada, nenhuma
  admissão do seed informava `equipeId`, e `gestor.alfa` via lista vazia enquanto o guia afirmava o
  contrário. Entrou `DEMO-A-0201`, único registro sintético com equipe, e o seed agora **confere** a
  composição ao final em vez de só executar os passos.
- **O histórico não era append-only de verdade.** A garantia se apoiava em "não há rota `DELETE`" —
  que protege o pai, não a linha. A migration `20261007120000` revoga `DELETE` de `evolli_app` nas
  três tabelas e adiciona gatilhos que limitam o `UPDATE` ao encerramento, uma vez só.
- **TOCTOU nos três encerramentos.** `findFirst` conferia e `update` escrevia por `id`: dois `PATCH`
  simultâneos sobrescreviam autor e data. O predicado passou para dentro do `updateMany`, o segundo
  recebe 409 genérico e a auditoria da perdedora reverte junto.

**Limites explícitos:** sem interface web; sem alteração na integração de ponto; sem gestão
matricial; sem liberar departamento ou empresa; sem folha, eSocial, benefícios ou documentos.

**Dívidas mantidas, não tratadas aqui:** a FK de `unit_id`/`team_id` que a ADR 0003 postergou
_"até a Etapa 1 criar essas entidades"_ — condição cumprida, FK nunca adicionada; a convergência de
atributos do seed (`DEMO-A-0001`/`cargoId`); as limitações de caixa baixa e zero-width no
verificador; e as decisões do pacote de integração de ponto (T148).

## Verificador do Spec Kit — T152 (hardening, declaração vs. citação)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                   |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| T152   | **Integrada** (PR #143, squash `3f73f4e`) | Separa **declaração de entrega** de **citação em prosa** no verificador, recuperando a CI de `main` sem afrouxar a detecção de tarefa não registrada. |

**Escopo, explicitamente.** A T152 é **somente** o hardening do verificador. O módulo funcional
antes cogitado sob este número — **resumo de jornada** (`DP-3J-12`) e **andamento de solicitações**
(`PD-SOL-05`) — **não foi iniciado**, continua sem contrato seguro e permanece fora.

**O que quebrou, provado por reprodução e não por hipótese.** O squash da T151 (`a356418`) entrou em
`main` com E2E e Migration smoke verdes, e Quality gates vermelho num ponto só: `spec:check` disse
_"T152 aparece na mudança, mas lastRecordedTask=151"_. O workflow injeta
`github.event.pull_request.title || github.event.head_commit.message`. Em Pull Request isso é **uma
linha**; no push para `main` é a **mensagem inteira** — 348 linhas. A regra (b) da T149 varria todo
o texto atrás de identificador futuro, e o corpo do squash cita a T152 exatamente para registrar que
ela **não foi iniciada**. Dizer "isto fica para a T152" virava "estou entregando a T152".

O mesmo commit recebia **três vereditos**: passava no PR, passava na execução local — o fallback do
CLI usa `git log -1 --pretty=%s`, só o assunto — e reprovava no push. Um portão que muda de resposta
conforme o evento não é mais rigoroso; é não determinístico.

**A regra por posição foi tentada e descartada.** A primeira versão tratava a "primeira linha com
identificador" como declaração. A revisão adversarial da PR #143 derrubou com um caso que não exige
má-fé nenhuma:

```
Retoma o critério da T151 e ajusta o verificador   <- 1ª linha, histórico

Esta mudança entrega a T153.                       <- entrega real
```

Com o ledger em T152, a T153 passava sem registro. Citar a tarefa anterior no assunto é padrão aqui
(`T145 — Hardening pós-T141`, `T148 — Convergência da T147`), então o bypass estava a um commit de
distância. **Posição é determinística, mas não é declaração:** "fica para a T153" e "entrega a T153"
ocupam a mesma posição e têm sentidos opostos, e nenhuma heurística de texto os separa.

**O protocolo que a substituiu.** O autor declara, em trailer estruturado e auditável:

```
Spec-Kit-Entrega: T152
Spec-Kit-Nao-Entrega: T153
```

Quando obrigatório: existe exatamente **uma declaração lógica** de entrega — um `Spec-Kit-Entrega`
não vazio, que pode listar uma ou mais tarefas; toda tarefa declarada existe nos **dois** artefatos e
não está acima de `lastRecordedTask`; **todo** identificador acima de `lastRecordedTask`, em
**qualquer** posição, está classificado num dos dois trailers; nenhum aparece nos dois; trailers
**idênticos após normalização em conjunto são idempotentes** (a mesma declaração repetida, não duas
decisões); e trailer **com conteúdo divergente**, vazio, malformado, ausente ou com o mesmo
identificador nas duas classificações **reprova**. O corpo volta a ser varrido inteiro — o bypass
some porque a menção deixa de ser julgada pelo lugar e passa a depender de o autor dizer o que ela é.
Esquecer de classificar falha **fechado**.

**Corte de adoção, objetivo e sem hash:** obrigatório quando `lastRecordedTask >= 152`
(`TAREFA_DE_ADOCAO_DO_PROTOCOLO`). Abaixo disso, **modo histórico** — só a regra (a), porque exigir
trailer de commit que já está em `main` seria exigir reescrita de histórico. Não há lista de hashes
nem exceção por identificador. A constante vive no **código**, não em `sync-state.json`: em estado,
a mesma mudança que deveria ser fiscalizada poderia baixar o corte e desligar o protocolo junto.

**Uma noção só de contexto.** O squash do GitHub monta a mensagem com o título da PR mais as
mensagens dos **commits** — não a descrição da PR; o evento `pull_request` entrega título e
descrição. Os trailers vão, portanto, **na mensagem de commit** e **na descrição da PR**. O workflow
passou a fornecer título + corpo no evento de PR, e o fallback local passou de `--pretty=%s` para
`--pretty=%B`: antes, o mesmo commit tinha veredito diferente local e na CI.

**Duplicidade é união idempotente, não duas decisões.** A mesma declaração chega por canais
diferentes — o evento de PR traz título e descrição; o push traz o squash, que concatena as
mensagens de **todos** os commits. Uma PR de três commits em que dois declaram
`Spec-Kit-Entrega: T152` produz duas linhas iguais, e isso não é contradição. A primeira versão
reprovava qualquer repetição, e isso deixava a PR verde e quebrava `main` no merge — o mesmo modo
de falha que a tarefa existe para eliminar. A regra compara **conjuntos normalizados**: equivalentes
se fundem (inclusive em ordem diferente), divergentes continuam sendo contradição.

**A CI da PR valida também a mensagem PREVISTA do squash.** Duas perguntas distintas, dois passos:
o contexto de revisão (título + descrição) e o texto que existirá depois do merge (título + todas as
mensagens de commit, lidas de `base..HEAD`). Qualquer um que falhe derruba o Quality gate antes do
merge. Título e número chegam por ambiente; o histórico é lido pelo próprio script com argumentos
fixos — conteúdo de PR nunca entra em comando de shell.

**O estado não recua.** O CLI real recusa `lastRecordedTask` abaixo da adoção: ele vive numa árvore
que já contém o protocolo, então um ledger abaixo do corte não é modo histórico, é estado
incoerente. Sem essa guarda, a mesma mudança que entrega uma tarefa nova poderia rebaixar o ledger
e desligar a fiscalização junto. O modo histórico permanece **só no núcleo puro**, para replay de
integrações anteriores à adoção em teste.

**Preso por mutação, nos cinco sentidos.** Voltar a reprovar duplicidade idêntica quebra o contexto
real do squash; aceitar divergência quebra outro; remover a validação do squash na PR quebra a
guarda do workflow; remover a guarda de rebaixamento quebra o teste do CLI; ignorar futura não
classificada quebra um quinto.

**Não tratado, e declarado:** caixa baixa (`t153`) e zero-width continuam escapando de
`IDENTIFICADOR`, exatamente como antes desta tarefa. É dívida anterior, já registrada, com teste
próprio que a torna explícita em vez de silenciosa.

**Proteções da T149 preservadas:** `validarEstado` (estado inválido falha fechado) e o fail-closed
de contexto ausente seguem intactos, com teste próprio nesta tarefa.

**Nada funcional foi tocado:** sem alteração em API de negócio, schema Prisma, migrations de
negócio, seed, Docker ou interface web.

## Interface web do Gestor Consultivo — T153 (somente leitura)

| Tarefa | Estado                                     | Resultado principal                                                                                                          |
| ------ | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| T153   | **Integrada** (PR #144, squash `94bdeded`) | Interface web consultiva do gestor sobre a fundação da T151: lista da equipe autorizada e detalhe em modal, somente leitura. |

**Escopo, explicitamente.** A T153 é **somente a interface web**. Consome os dois endpoints que a
T151 já integrou e **não altera** API, schema Prisma, migration, seed, RBAC, Docker, dependências
ou lockfile. Nenhuma capacidade nova é criada: a tela mostra o que o servidor já autoriza, e só.

**O bloqueio anterior caiu, e isto é registro, não atalho.** Até a T150 o Gestor consultivo estava
fora dos candidatos imediatos porque dependia de `DP-8` e `DP-23`. A T151 **resolveu as duas** pela
[ADR 0015](../docs/adr/0015-escopo-do-gestor-consultivo-e-vinculo-conta-colaborador.md), no recorte
aprovado literalmente pelo proprietário em 06/10/2026, e entregou a fundação com as invariantes no
banco. A seção "Próxima ação autorizável" abaixo ainda carregava a leitura anterior à T151 —
corrigida nesta convergência.

**Autorização não é decidida no frontend.** O escopo sai da sessão no servidor; a `dataReferencia`
vem na resposta e é **informativa**. A interface não oferece — e não pode oferecer — parâmetro de
data: a ADR 0015, decisão 8, fixa que decisões de acesso usam o estado vigente, e a rota responde
400 a qualquer query desconhecida. Esconder botão não é controle de acesso; a porta continua sendo
`gestor_equipe` `read` no RBAC. A tela **não infere subordinação** por e-mail, nome, `unit_id`,
`team_id` textual ou lotação: a lista é exatamente o que o servidor devolveu.

**Projeção fechada, sem invenção.** A tela exibe apenas os campos da decisão 7 que a API devolve.
Campo que a API não manda, a tela não mostra — e não preenche com placeholder.

**404 é indisponibilidade, nunca enumeração.** Fora do escopo a API responde 404 (não 403, que
confirmaria existência). A tela apresenta "não disponível", sem distinguir inexistente de alheio,
e **nunca** exibe corpo interno de erro.

**Concorrência por guarda monotônica por carregador.** Resposta obsoleta não atualiza dados, erro
nem carregamento. Troca rápida de vínculo descarta o detalhe anterior; fechar o detalhe invalida
sua requisição; nova tentativa mantém só a mais recente; troca de sessão limpa e invalida tudo.
O risco que isso fecha é concreto: uma resposta tardia fazendo o dado de uma pessoa reaparecer sob
o nome de outra.

**Capacidades ausentes continuam ausentes, e declaradas.** A API devolve `resumoJornada` e
`andamentoSolicitacoes` como `null` **de propósito**, para que o cliente não precise adivinhar se
a capacidade existe e falhou ou se nunca existiu. A interface honra isso: **não** desenha cartão
vazio nem dado fictício. O módulo funcional antes cogitado sob o número da T152 — **resumo de
jornada** (`DP-3J-12`) e **andamento de solicitações** (`PD-SOL-05`) — **não foi iniciado** e segue
sem contrato seguro.

**Contratos consumidos, conferidos na fonte.** `GET /v1/gestor/equipe` devolve
`{ dataReferencia, itens }`; cada item tem os dez campos de `comoItem`.
`GET /v1/gestor/equipe/vinculos/:vinculoId` devolve o item mais `horarioVigente`
e os dois campos declarados `null`. O prefixo `/v1` vem de `enableVersioning`
(URI, `defaultVersion: "1"`), não de `setGlobalPrefix` — detalhe que, errado,
daria 404 em produção e teste verde em jsdom. Datas chegam como ISO completo e
são exibidas por `formatarDia`, que corta os dez primeiros caracteres sem
recalcular fuso.

**Papéis, espelhando o avaliador e nada além dele.** O RBAC concede
`gestor_equipe`/`read` a **dois** papéis, ambos na própria empresa: `gestor` e
`rh`. Negar `rh` na interface seria inventar restrição que o contrato não tem;
conceder a `dp`, `colaborador`, `master_tecnico`, `admin_tecnico`,
`financeiro`, `auditor` ou `dpo` seria conveniência contra o contrato. A
constante `PAPEIS_COM_CONSULTA_DE_EQUIPE` é exportada justamente para que um
teste prenda a lista.

**Prova por mutação, cinco direções.** Remover a guarda monotônica do detalhe
mata `T153.15` e `T153.16`; removê-la da lista mata `T153.14`; liberar `dp`
mata `T153.11`, `T153.12` e `T153.A2`; parar de ocultar o destino condicional
mata `T153.A1` e `T153.A2`.

**A quinta mutação sobreviveu, e isso está registrado em vez de escondido.**
Remover `seqDetalhe.current += 1` de `fecharDetalhe` não quebra teste nenhum.
Investiguei a causa em vez de inventar um teste que a justificasse: com
`vinculoAberto` nulo o modal não renderiza, e **toda** abertura já incrementa o
contador, de modo que a resposta vencida seria descartada de qualquer forma. A
linha permanece como defesa em profundidade — ela é o que mantém a proteção
independente de `abrirDetalhe` continuar recarregando sempre, premissa que um
cache futuro quebraria em silêncio — e o código diz isso com todas as letras.

**375 px não tem teste automatizado, e a razão é do ambiente.** O Vitest roda
em jsdom com `css: false` (`apps/web/vite.config.ts`): não há motor de layout,
e nenhum teste do projeto pode medir largura, `scrollWidth` ou overflow. O que
o teste prende é o **contrato de CSS** que de fato impede o vazamento —
`min-width: 0` na raiz e nos filhos diretos, `position: relative` na tabela —
mais a semântica da região rolável. A medição real fica na verificação visual,
como o guia visual do projeto já estabelece.

**B1 — o papel autorizado aterrissava numa tela proibida.** Achado pela
revisão adversarial, medido em navegador: ao entrar, o `gestor` caía em
"Cadastros › Horários", uma tela rotulada **"Somente RH"**, e recebia dois
`403` em `GET /v1/horarios` antes de qualquer clique. No refresh a ordem era
pior — `/v1/horarios` saía **antes** de `/v1/users/me`, isto é, a requisição
proibida partia antes de o papel sequer ser conhecido.

A causa não era o destino padrão: era a **fronteira de autenticação**. O
`AutenticacaoApp` tinha três estados e tratava "sessão válida" como "pronto",
montando o shell na hora; a leitura do ator corria em paralelo, só para
alimentar `mfaDisponivel`. O shell montava no destino padrão e a tela dele
disparava a consulta antes de existir papel.

Corrigir só a aterrissagem não bastaria: o flash e o 403 já teriam
acontecido. A fronteira passou a ter **cinco estados explícitos** —
`verificando-sessao`, `login`, `resolvendo-ator`, `pronto`, `falha-ator` — e
`<App>` só existe em `pronto`. Enquanto o ator não é conhecido, nada
funcional monta; só um estado de carregamento acessível.

**Falha fechado.** Erro em `GET /v1/users/me` — ou resposta sem `role`
utilizável — não cai no shell com papel desconhecido: cai numa tela segura com
nova tentativa e saída, sem expor corpo interno da API. Papel desconhecido era
precisamente o estado que produzia o 403.

**Destino inicial por papel, síncrono.** Com o ator já resolvido no primeiro
render, `destinoInicialPara` é usado como inicializador de `useState`, não
como efeito: não há destino intermediário, não há correção posterior e,
portanto, não há flash nem requisição da tela errada. O mapa tem **uma
entrada** (`gestor → equipe`) e **não é autorização** — o RBAC decide cada
requisição e a tela reverifica o papel. `rh`, `dp`, `colaborador`,
`master_tecnico` e os demais permanecem em "Cadastros", sem alteração. A ordem
do menu não muda. Quem já navegou nunca é redirecionado, porque não existe
efeito que o faça; trocar de ator remonta o shell (chave por `id`) e recalcula.

**Prova de regressão:** 14 dos 19 testes novos falham na implementação
anterior e passam na corrigida. Os 5 que passam nos dois casos são justamente
os de **preservação** (`rh` e os quatro papéis sem a capacidade) — corretivos e
guardas separados por construção.

**Linha morta removida.** O `seqDetalhe.current += 1` de `fecharDetalhe` era
inobservável: duas rodadas de mutação mostraram que removê-lo não quebrava
nenhum teste, incluindo as sondas de fechar-e-reabrir. A invalidação real mora
em `carregarDetalhe`, que incrementa em toda abertura. Removido em vez de
justificado por teste fabricado — um guarda que não guarda nada cria confiança
falsa.

**Validação visual, em navegador real, contra a API real.** Ambiente local de
demonstração, banco existente reaproveitado — nenhum volume foi destruído ou
recriado. Com `gestor.alfa@evolli.local`: a lista traz **apenas**
`DEMO-A-0201` (Pessoa Demo Alfa Turno A). Estão **ausentes**, conferidos um a
um no DOM: `DEMO-A-0202` (outra equipe), `DEMO-A-0002` (sem equipe),
`DEMO-A-0001` (a pessoa do próprio gestor) e `DEMO-B-0001` (empresa Beta).
Detalhe abre em modal somente leitura; `Escape` fecha e o foco volta ao botão
que abriu. Rede: só `GET /v1/gestor/equipe` e
`GET /v1/gestor/equipe/vinculos/:id`, todas 200, **sem uma única query string**
e **sem uma única mutação**. Sem overflow horizontal da página em 1265 px
(`scrollWidth` 1265 = `clientWidth`) nem em 375 px (375 = 375), com e sem o
modal aberto; a tabela rola por dentro (`scrollWidth` 889 contra 339).

**O papel `rh` foi verificado no ambiente, e confirmou a leitura do contrato.**
Como o RBAC também lhe concede `gestor_equipe`/`read`, ele vê o destino e
recebe 200 — com lista vazia, porque não tem atribuição de equipe. A tela
mostra a explicação que a ADR 0015 exigiu, não "Sem permissão". Negar `rh` na
interface teria sido inventar uma restrição. Já `dp.alfa` vê **nove** destinos:
"Minha equipe" não aparece.

**Defeito próprio encontrado pela validação visual, e corrigido.** Os mapas de
rótulo tinham valores que **não existem** no schema (`efetivo`, `afastado`,
`desligado`), e a tela exibiu o enum cru `clt`. Os enums reais são
`SituacaoVinculo = previsto | ativo | encerrado` e
`TipoVinculo = clt | estagio | pj | temporario | outro_controlado`. Corrigido
contra a fonte, com teste (`T153.24`) que falha se alguém reintroduzir um
valor inventado — inventar rótulo é tão errado quanto exibir o código.

**Observação pré-existente, não tratada:** o shell abre em "Cadastros" para
todo mundo, e um `gestor` recebe 403 em `GET /v1/horarios` logo ao entrar.
É comportamento do shell anterior a esta tarefa; mudar o destino padrão
afetaria todos os papéis e não cabe aqui.

**Fora desta entrega, explicitamente:** banco de horas, espelho de ponto, atestado, diagnóstico,
CID ou qualquer informação de saúde, aprovações, alterações cadastrais, qualquer `POST`, `PATCH`,
`PUT` ou `DELETE`, visão por departamento ou empresa inteira, gestão matricial, exceções
administradas pela interface e ESS.

## Datas no padrão brasileiro — T154 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| T154   | **Integrada** (PR #145, squash `cd80ea9`) | Padroniza a apresentação de datas em `apps/web` para o formato brasileiro, sem tocar transporte nem armazenamento. |

**Escopo, explicitamente.** A T154 é **somente apresentação**, e somente em `apps/web`. Contratos
HTTP, banco e o `value` de `<input type="date">` continuam em ISO (`AAAA-MM-DD`). Nenhuma regra
trabalhista, cálculo, permissão ou migração é tocada.

**A regra vinculante.** Data completa `DD/MM/AAAA`; mês e ano `MM/AAAA`; data e hora
`DD/MM/AAAA às HH:mm` em relógio de **24 horas**; locale `pt-BR`; fuso de negócio
`America/Sao_Paulo` para instantes; ausente exibe `—`; inválido não quebra a tela nem mostra
`Invalid Date`.

**Por que a distinção entre data civil e instante não é cosmética.** `new Date("2026-10-08")` é
lido pela especificação como meia-noite **UTC**. A oeste de Greenwich — onde o Brasil inteiro
está — a mesma data renderizada por `toLocaleDateString` vira **07/10/2026**. Uma admissão, uma
vigência ou a `dataReferencia` que o servidor resolveu deslocam um dia. Isso não é um detalhe de
formatação: é informação funcional errada, na mesma classe do defeito que a T151 corrigiu no
servidor ao trocar `toISOString().slice(0, 10)` por `dataLocalDe` com `FUSO_COMPETENCIA`.

Por isso o utilitário separa os dois casos por **semântica do dado**, não por conveniência:

- **data civil** (`AAAA-MM-DD`, sem hora) — componentes lidos direto da string, sem `Date`;
- **instante** (ISO com hora ou offset) — `Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" })`,
  porque aqui converter é exatamente o correto;
- **mês de referência** — `MM/AAAA`.

**Um só ponto de formatação.** O `apps/web/src/format/dia.ts`, que já existia e já documentava a
armadilha do fuso, é consolidado e ampliado. `split`, `substring`, `slice` e formatadores próprios
saem das telas: formatação espalhada é como a mesma data chega a aparecer em dois formatos
diferentes em telas vizinhas.

**Guarda de regressão por saída visual.** Um teste recusa ISO cru onde a tela deveria formatar —
sem varredura global ingênua, que bloquearia campo técnico legítimo (`value` de `<input>`,
payload, `key`, `id`), todos os quais **continuam** em ISO por contrato.

**Pendências preservadas.** `DP-3J-12` e `PD-SOL-05` seguem **não iniciados** e sem contrato
seguro. As decisões de negócio e do RH já registradas permanecem abertas, e nada aqui as antecipa.

## Checklists de contratação e desligamento — T155 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                 |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T155   | **Integrada** (PR #147, squash `25ce087`) | Investigação e especificação preliminar do domínio de checklists de contratação e desligamento, mais o mapa funcional de Gestão de Talentos. Documental: nenhum código foi escrito. |

**Ponto de partida confirmado.** Admissão e desligamento já existem como atos de vida funcional:
admissão cria colaborador e vínculo previsto; sua efetivação ativa o vínculo; desligamento efetivado
encerra o vínculo. Não existe domínio, tabela, endpoint, permissão ou tela de checklist operacional.

**Fronteira da investigação.** Checklist é acompanhamento de tarefas do processo, e não condição
automática de validade do vínculo. A T155 não cria, efetiva, bloqueia, cancela ou retifica admissão ou
desligamento; não introduz conteúdo documental, upload, assinatura, folha, eSocial, benefício, saúde,
cálculo trabalhista ou integração externa.

**Gate humano.** Antes de código, RH precisa aprovar templates e itens, responsáveis, prazos,
estados, exceções, evidências permitidas, relação com a efetivação e visibilidade. A decisão será
registrada em documento próprio; enquanto ela faltar, a T155 permanece investigativa e não autoriza
migration, endpoint ou interface.

**Referência de produto registrada.** A navegação somente leitura de uma solução de mercado também
foi consolidada no [mapa funcional de Gestão de Talentos](../docs/decisions/t155-mapa-funcional-gestao-talentos-referencia-mercado.md).
O mapa separa o que foi observado de decisões pendentes e preserva a proibição de copiar código,
marca, interface, textos ou regras privadas. Ele não amplia o escopo implementável da T155.

## Matriz Evolli × referência de mercado — T156 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                                |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T156   | **Integrada** (PR #148, squash `92c5590`) | Matriz de 28 frentes classificadas contra referência de mercado, 13 lacunas com dependências e riscos, e uma única recomendação de próxima fatia funcional. Documental: nenhum código foi escrito. |

**O estado vem do código, não de texto anterior.** A classificação de cada frente foi derivada de
`apps/`, `packages/`, do schema Prisma e das migrations na base `cd80ea9`, e revalidada em
`25ce087` — o intervalo entre as duas bases alterou somente documentação e Spec Kit. Vocabulário:
**funcional**, **parcial**, **demonstrativo** e **planejado**, já vigentes na legenda deste ledger,
mais **bloqueado** para ausência que tem gate registrado.

**Fotografia que a matriz fixa.** 52 telas-folha: **13 ligadas à API**, **33 cascas com fixtures** e
6 contêineres de abas. Os quatro pacotes em `packages/` têm só `README.md`. Sete núcleos puros de
Ponto — apuração, banco de horas, compensação, fechamento, fila, orquestração e parser AFD — existem
testados e **não estão ligados a controller, persistência ou tela**.

**Correção de contagem registrada, não aplicada.** O inventário da T146 anuncia 45 telas-folha e não
inclui a `EquipeScreen` da T153. A fonte única `docs/prototipos/t146/dados.js` precisa convergir;
a T156 **não a corrige** e deixa a dívida registrada.

**Lacuna de governança achada.** Todas as frentes têm identificador de decisão (`DP-`, `BH-`, `PD-`,
`DS-`) — **exceto férias**, que não tem gate nomeado, não está no mapa de capacidades e não tem tela.
A ação imediata ali é de governança, não de engenharia.

**Recomendação única, independente das respostas pendentes do RH.** Interface de **Administração da
Liderança**: ligação conta↔colaborador e atribuição gestor↔equipe, sobre as nove rotas que a T151 já
entregou e que a ADR 0015 já governa. **Exceções de acesso ficam fora** enquanto dependerem do
catálogo de `motivoCodigo` a validar com RH. Hoje configurar um gestor exige HTTP cru ou o seed, e
por isso todo gestor real vê lista vazia — a capacidade das T151/T153 está entregue e inoperante.
A matriz fixa oito critérios mínimos de pronto para essa fatia.

**Referência funcional versionada junto.** `docs/decisions/referencia-funcional-solides-mapa-evolli.md`
sustenta a coluna de comparação e até aqui não estava versionado. Foi auditado antes de entrar: sem
código, captura, dado pessoal, credencial ou conteúdo proprietário copiado; só descrição funcional
própria e links públicos, mesmo padrão das referências de mercado já integradas.

**Limites explícitos:** a T156 não implementa código, UI, API, migration, seed, teste funcional nem
alteração visual; não toca Docker, banco, dependências ou lockfile; não altera ADR, gate ou decisão;
não aprova requisito novo; e **não inicia a T157** — a recomendação é insumo de decisão, e a
implementação depende de autorização própria sob identificador próprio.

## Administração da Liderança — T157 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                                                        |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T157   | **Integrada** (PR #149, squash `99e3363`) | Interface web de RH para ligação conta↔colaborador e atribuição gestor↔equipe, sobre as rotas administrativas que a T151 já entregou. Torna operável a capacidade que estava inalcançável. |

**O problema que a tarefa resolve.** A T151 entregou as tabelas, o RBAC e as rotas; a T153 entregou
a consulta do gestor. Faltava o elo: **configurar** quem é gestor de qual equipe só era possível por
chamada HTTP crua ou pelo seed de demonstração. Na prática, todo gestor real via lista vazia em
"Minha equipe". A T157 fecha esse elo e não acrescenta capacidade nova.

**Nenhum contrato novo.** As seis rotas usadas já existem e estão cobertas por E2E desde a T151:
`POST`/`GET` e `PATCH …/encerrar` para `ligacoes` e para `atribuicoes`. Nenhum endpoint, campo,
parâmetro de consulta, regra de autorização ou fluxo foi inventado. Backend, Prisma, migrations,
seed, RBAC e contratos HTTP **não foram tocados**.

**Exceções de acesso ficam fora, declaradamente.** As três rotas de `excecoes` existem e continuam
sem interface: o catálogo de `motivoCodigo` depende de validação com RH (ADR 0015, decisão 9), e
oferecer o formulário antes disso seria escolher conteúdo de catálogo por conta própria.

**Paginação: o que o contrato expõe e o que não expõe.** `GET …/ligacoes` e `GET …/atribuicoes`
devolvem **array simples**, sem envelope de paginação — não há página além da primeira, e portanto
nada fica oculto. Já os catálogos de apoio **são paginados** e a tela os consome **até o fim**:
contas por cursor (`nextCursor`), colaboradores e equipes por `pagina`/`tamanhoPagina`. Nenhum
parâmetro foi inventado onde o contrato não o oferece.

**Limites explícitos:** sem gestão matricial, departamento inteiro ou empresa inteira; sem ESS; sem
mutação pelo gestor, que permanece consultivo; sem ponto, férias, folha, saúde ou dado sensível; sem
alteração visual fora das telas desta tarefa, e sem ampliar a fundação congelada na T146.

## Ciclo de vida da estrutura organizacional — T158 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                         |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| T158   | **Integrada** (PR #150, squash `3755ae2`) | Expõe na interface as ações de inativar e reativar dos cadastros organizacionais que já têm rota, RBAC e E2E no backend desde as T104–T109. |

**A lacuna que a tarefa fecha.** A T156 registrou que existem rotas de inativação e
reativação para as entidades organizacionais e **nenhuma tela as expõe**. O efeito prático é
que o RH enxerga o filtro de inativos e não tem como colocar nem retirar registro desse
estado — três telas chegam a anunciar em texto que "não é possível excluir, apenas inativar"
sem oferecer o botão.

**Nenhum contrato novo.** As rotas, as capacidades de RBAC e a semântica de estado já
existem. Antes de qualquer código, cada entidade é conferida **na fonte**, uma a uma:
método, caminho, permissão exigida, forma da resposta, tratamento de item já no estado alvo
e eventuais restrições por referência. Semelhança de nome não é presunção de contrato igual.

**Exclusão física continua fora.** Não existe rota `DELETE` no produto, e a interface não
inventa uma. Inativar é transição de estado; o registro permanece.

**Limites explícitos:** sem backend, Prisma, migrations, seed, RBAC, contratos HTTP,
dependências ou lockfile; sem ação em massa; sem alterar regra de negócio. A **paginação
geral das telas existentes (L3) permanece dívida registrada e não é resolvida aqui** — a
tarefa não cria lista nova que a omita, e não inventa parâmetro onde o contrato não o
oferece. Ficam fora exceções de acesso do gestor, ESS, férias, ponto, folha, eSocial e
catálogo de motivos de desligamento. As ressalvas **R-A, R-B e R-C** da T157 seguem abertas
e não são tratadas aqui.

## Navegação modular e funcional — T159 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                    |
| ------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| T159   | **Integrada** (PR #151, squash `c849b01`) | Reorganiza a navegação global em módulos coerentes com a capacidade que de fato existe, sem prometer o que não existe. |

**A regra que governa a tarefa.** Menu é promessa: um item na navegação é lido como
capacidade disponível. Hoje 39 superfícies estáticas convivem com as funcionais na mesma
lista, sem distinção — quem navega não tem como saber o que grava e o que é maquete. A T159
separa as duas coisas na arquitetura de informação, **sem** tocar em nenhuma das telas.

**Inventário antes de qualquer menu.** Os destinos são classificados a partir do **código**
— cliente de API real contra `*.fixtures`, permissão exigida e estado. A matriz da T156 é
insumo; onde documento e código divergirem, vale o código, e a divergência fica registrada.

**Evolução visual aprovada em 13/10/2026, depois da primeira prévia.** O proprietário
reviu a navegação já reorganizada e autorizou recompor o shell: barra lateral branca,
estável e espaçosa com a marca própria do Evolli; módulos com ícone SVG **original**,
desenhado no projeto; hierarquia entre módulo, submenu e destino ativo por superfície,
borda indicadora, peso tipográfico e espaço — nunca só por cor; grupo **Demonstração** ao
pé da barra, visualmente secundário e com o aviso em texto; cabeçalho claro com **apenas
as ações que existem** (contexto do ator, Segurança quando o servidor informa MFA, Sessões
ativas e Sair); e, no mobile, **gaveta** com foco preso, `Escape` e botão de abertura
sempre alcançável. A decisão e seus limites estão em
[`docs/decisions/t159-direcao-visual-navegacao.md`](../docs/decisions/t159-direcao-visual-navegacao.md).

**A referência de mercado entra só como princípio.** Arquitetura de informação e composição
visual observadas, sim; marca, logotipo, texto, foto, ilustração, ícone proprietário, paleta
exata, código ou layout pixel a pixel, **nunca**. A identidade, os tokens, os componentes, o
padrão B e os modais continuam sendo do Evolli.

**A tela de login não faz parte desta tarefa.** Será fatia própria: painel institucional
original mais autenticação, sem CPF, captcha, cadastro, registro de ponto ou recuperação de
senha enquanto não houver contrato funcional para cada um.

**Limites explícitos:** sem alterar escopo funcional, regra de negócio, RBAC, rotas, API,
backend, Prisma, migrations, seed, Docker, dependências ou lockfile. Telas internas só mudam
no estritamente necessário para preservar roteamento, título, foco ou navegação. A entrada
direta do gestor em "Minha equipe" é preservada e não pode disparar rota proibida nem 403 na
inicialização — conferido no navegador: o gestor aterrissa em `Minha equipe`, e a única
chamada da aterrissagem é `GET /v1/gestor/equipe` → 200. A dívida **L3** não é iniciada nem
declarada resolvida, e seguem abertas **S-1 a S-4** (T158), **R-A, R-B e R-C** (T157) e o
registro `teste michell`.

## Login institucional — T160 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                 |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| T160   | **Integrada** (PR #152, squash `0db3d70`) | Renova a tela e o fluxo visual de login com uma experiência institucional própria do Evolli, sem tocar no contrato de autenticação. |

**A CI de `main` ficou 2/3 neste squash.** Quality gates e Migration smoke
verdes; E2E vermelho em **1 de 481** testes, no cenário de concorrência do
gestor — defeito pré-existente da T157, em nada causado pela T160, cujo diff
não toca um único arquivo de backend. Tratado pela T161.

**O que muda.** Só a composição visual da porta de entrada: cartão central,
fundo abstrato **original**, marca Evolli e layout moderno, responsivo e
acessível. A referência de mercado entra como **princípio de composição**;
marca, texto, ilustração, paleta exata, asset, ícone e layout pixel a pixel de
terceiros, nunca — mesma regra registrada na
[decisão visual da T159](../docs/decisions/t159-direcao-visual-navegacao.md).

**O que NÃO muda.** O contrato de autenticação por e-mail e senha, a segunda
etapa de MFA já existente, o comportamento de sessão e o redirecionamento
depois do login. Nada de CPF, CAPTCHA, "lembrar-me", cadastro, recuperação de
senha ou registro de ponto: nenhum desses tem contrato funcional, e oferecê-los
seria a promessa vazia que a T159 passou a tarefa inteira eliminando.

**Acessibilidade obrigatória:** teclado, foco visível, mensagens de erro
acessíveis, contraste, leitor de tela, `prefers-reduced-motion` e ausência de
rolagem horizontal em 375 px. Um `h1` por tela.

**Contrato de movimento da porta de entrada.** A tela tem uma entrada curta — a
marca, a frase e o aviso sobem alguns pixels, e as seis formas do fundo abstrato
entram escalonadas, dando profundidade. Cinco regras, fixadas em teste:

1. **uma execução por carga**, nunca laço — movimento perpétuo acima de cinco
   segundos cairia na WCAG 2.2.2 e exigiria controle de pausa;
2. **tudo atrás de `prefers-reduced-motion: no-preference`**; fora desse bloco
   não há `animation` nem `transform`, de modo que quem pede menos movimento vê
   o painel já no estado final;
3. **nenhum `opacity`, `visibility` ou `translateX`** em regra alguma. Medido no
   navegador: com `opacity: 0` no quadro inicial e `fill-mode: both`, uma
   animação que não avança prende o conteúdo em transparente — a marca some.
   Animando só o deslocamento vertical, o pior caso é alguns pixels de
   diferença em decoração;
4. **sem partícula, brilho pulsante, paralaxe de ponteiro ou reação a scroll**;
5. **sem gradiente, imagem externa, `@import` ou fonte de terceiro** — o fundo é
   SVG embutido, composto só de círculo, retângulo e caminho desenhados aqui.

**Limites:** sem alterar API, Prisma, migrations, seed, Docker, banco,
dependências ou lockfile. Se aparecer necessidade fora disso, a tarefa para e
reporta.

**Hub pós-login (T162): decisão registrada, implementação não autorizada.** Em
[`docs/decisions/t162-hub-pos-login.md`](../docs/decisions/t162-hub-pos-login.md):
empresa ativa e troca de empresa só com validação e autorização do servidor;
subsistemas exibidos conforme permissão real; produto funcional separado de
planejado e demonstrativo. Nada do Hub é implementado agora, e nenhuma
funcionalidade é reservada sem contrato.

**Dívidas preservadas, nenhuma tratada aqui:** **T1, T2 e T3** da revisão final
da T159 (precisão documental e de teste), **L3** (paginação), **S-1 a S-4**
(T158), **R-A, R-B e R-C** (T157) e o registro `teste michell`.

## Concorrência do gestor: diagnóstico antes de correção — T161 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                 |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| T161   | **Integrada** (PR #153, squash `07cdfca`) | Preserva a regra de conflito que já funciona e faz o erro que escapa dela se identificar no log, sem mascarar nada. |

**O que aconteceu.** No squash `0db3d70`, duas criações simultâneas de gestor
principal devolveram **um 201 e nenhum 409**. O log do runner trazia apenas
`errorName: "PrismaClientUnknownRequestError"` e `statusCode: 500`.

**O que a investigação descartou**, com PostgreSQL real e efêmero:

| Hipótese                                  | Medição                                               | Resultado        |
| ----------------------------------------- | ----------------------------------------------------- | ---------------- |
| Mapeamento de sobreposição ausente        | 23P01, 23505, P2002 e 23514 já viram 409 desde a T157 | **não procede**  |
| Expiração da transação por espera de lock | 9 s de contenção forçada pelo caminho real da API     | devolveu **409** |

**A causa raiz foi encontrada ainda nesta tarefa, pelo próprio diagnóstico
acrescentado:** o perdedor da corrida morre em **deadlock — SQLSTATE
`40P01`**, que chega como `PrismaClientUnknownRequestError` e portanto não é
reconhecido como conflito.

Reproduzido localmente com o cenário repetido: **2 falhas em 8 execuções** do
arquivo, e `40P01` aparece **exatamente** nas duas que falharam, em nenhuma
das seis verdes.

Uma medição intermediária quase descartou a causa certa e vale registro:
deadlock chega como `PrismaClientKnownRequestError` (P2010) **apenas no
caminho de consulta crua**. Pelo caminho tipado, que é o que o service usa,
chega como `Unknown`.

**O que fazer com o `40P01` é decisão de produto, e esta tarefa não a tem.**
Mapeá-lo para 409 é defensável — na disputa por esta invariante, o perdedor é
exatamente quem perdeu a corrida — e é também exatamente o que a decisão
vigente proíbe sem autorização nova. Fica aberto.

**A decisão do proprietário, registrada:** **nenhum SQLSTATE novo vira 409 sem
prova direta.** P2028, P2034, 40P01 e 23000 continuam **500**. Chamar lentidão
ou defeito de "já existe atribuição vigente" seria trocar um problema real por
uma resposta tranquilizadora — o oposto do que o repositório exige.

**O que a tarefa entrega**, então:

1. a regra de conflito **preservada**, extraída para função pura e exercitada
   diretamente;
2. **diagnóstico seguro** no `AllExceptionsFilter` — classe, código do Prisma,
   SQLSTATE e identificador de constraint/trigger. Mora ali, e não nos
   services, porque o E2E roda com `LOG_LEVEL=silent`: o `PinoLogger` não
   escreveria nada justamente na CI;
3. **E2E com diagnóstico**: o cenário concorrente repetido, e um conflito com
   contenção forçada. Quando falham, a mensagem traz status e corpo das duas
   respostas — antes dizia apenas "esperava 1, recebeu 0". O cenário repetido
   **reproduz o defeito fora da CI**, o que o cenário de uma rodada nunca
   fazia.

**Desfecho.** A decisão sobre o `40P01` veio: repetição **limitada a uma**,
só em `criarAtribuicao`, só com o SQLSTATE confirmado, e **sem** traduzir
`40P01` em 409 — na segunda tentativa o vencedor já commitou e o conflito volta
pela EXCLUSION, que o classificador já mapeava. A bateria que reprovava 2 em 8
passou 8 em 8, e a **CI de push em `main` ficou 3/3 verde** no squash
`07cdfca`.

**Ressalva aberta (S2):** o confinamento da repetição a `criarAtribuicao` é
garantido por inspeção — 6 `$transaction` no service, 1 envolvido —, **sem
teste próprio**. Nada impede que uma operação futura seja envolvida por
engano.

**Nunca sai no log:** mensagem do banco, `DETAIL` (que carrega os valores
enviados), parâmetros, conteúdo da requisição ou stack. A resposta HTTP não
muda: segue sem citar Prisma, PostgreSQL ou SQLSTATE.

**Planejados, não iniciados:** o **Hub pós-login (T162)** segue só como decisão
em
[`docs/decisions/t162-hub-pos-login.md`](../docs/decisions/t162-hub-pos-login.md)
— sem branch, sem PR e sem código;
**RH/DP** e **Gestão de Pessoas** seguem apenas planejados. Nenhum deles tem
implementação nesta tarefa.

**Dívidas preservadas:** **R1, R2 e R3** da revisão da T160, **L3**, **S-1 a
S-4** (T158), **R-A, R-B e R-C** (T157) e o registro `teste michell`.

## Hub pós-login — T162 (integrada)

| Tarefa | Estado                                     | Resultado principal                                                                                 |
| ------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| T162   | **Integrada** (PR #154, squash `61e5f900`) | Depois do login, a pessoa entra no Hub — que mostra só o que o servidor autoriza no contexto atual. |

**A regra é a da T159, um nível acima.** Menu é promessa, e cartão de produto
também. O Hub só oferece o que o papel do ator de fato consegue abrir, com
capacidade derivada do `rbac.evaluator` — nunca de lista escrita à mão — e com
produto funcional separado de superfície demonstrativa.

**Contratos levantados na fonte, antes de qualquer interface:**

| Pergunta                    | Contrato                                                                |
| --------------------------- | ----------------------------------------------------------------------- |
| Ator, papel e empresa atual | `GET /v1/users/me` → `id`, `email`, `role`, `companyId`, `mfaAvailable` |
| Empresas acessíveis         | `GET /v1/empresas`, sob `empresa:read` — escopo resolvido no servidor   |
| **Troca de empresa/escopo** | **não existe**                                                          |

**O bloqueio, declarado:** a empresa do ator é `access_user.companyId`, uma
coluna da conta, lida na sessão. Não há rota que troque o escopo, e o
controlador de autenticação tem apenas login, logout, CSRF, sessões e
redefinição de senha. Portanto a empresa aparece como **contexto não
editável** — sem seletor clicável, sem empresa fictícia, sem simulação de
troca. Implementar troca exigiria contrato de servidor que não existe.

**Segunda consequência de contrato:** `empresa:read` é concedido a `rh`, `dp`
e `master_tecnico`. Para `gestor` e `colaborador` **não há como ler o nome da
empresa** — e o Hub não inventa um.

**Limites:** sem alterar login, RBAC, schema, migrations, seed, Docker, banco,
dependências ou lockfile. O frontend não é autorização: cada requisição segue
decidida pelo servidor.

**Desfecho.** Entrou com a CI de push 3/3 verde no squash `61e5f900`. A
revisão adversarial confirmou, contra a API real e com as contas sintéticas:
`rh` vê seis produtos e o nome da própria empresa; `dp` vê três — **sem
Estrutura**, porque `tabela_horario` é exclusivo de RH; `gestor` vê um produto
e **nenhuma** requisição a `/v1/empresas`; `colaborador` vê o aviso de perfil
sem produto. **Zero 403 em toda a sessão.**

**Duas ressalvas ficaram abertas na entrega da T162. Uma delas já foi
resolvida pela T163; a outra continua aberta.**

- **R-2 — RESOLVIDA pela T163.** O que foi encontrado: o Hub lia
  `GET /v1/empresas` a cada montagem, inclusive a cada retorno pelo botão
  "Hub", e `EmpresaService.listar` chama `registrarConsultaAmpla` — um
  registro de auditoria por visita. Era leitura legítima do próprio escopo,
  não vazamento, mas ruído novo na trilha, proporcional à navegação.

  Como foi resolvida, e a evidência de cada parte:

  | O que mudou                                                   | Evidência                                                                            |
  | ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
  | O Hub **não chama mais** `/v1/empresas` ao montar             | `HubPosLogin.tsx` não importa `organizacaoClient`                                    |
  | A **empresa ativa** (nome e código) vem de `GET /v1/users/me` | campo `empresaAtiva`, leitura direta por id, sem consulta ampla                      |
  | **Teste-guarda** contra reincidência                          | varre o próprio módulo e reprova se `organizacaoClient` ou `listarEmpresas` voltarem |
  | Medição no navegador                                          | **zero** chamadas a `/v1/empresas` em toda a sessão                                  |

- **R-3 — CONTINUA ABERTA.** `dp` dentro de Jornada ainda pode esbarrar em
  `tabela_horario` por interação. O mount está limpo (medido: 13 requisições,
  todas 200), mas `buscarTabelaHorario` é alcançável dentro da tela. **Não foi
  introduzida pela T162**: o destino `ponto` já era incondicional na barra
  lateral desde a T159. A T163 **não** a tratou.

**Uma divergência registrada em vez de escondida:** a mensagem do squash em
`main` diz "1530 no web, 38 novos"; a contagem correta é **37** (28 + 7 + 2),
e é o que a descrição da PR #154 diz. A mensagem publicada não foi reescrita
por decisão do proprietário.

**Dívidas preservadas:** **S2** (T161), **R1, R2 e R3** (T160), **L3**, **S-1 a
S-4** (T158), **R-A a R-C** (T157) e o registro `teste michell`.

## Contexto empresarial ativo e troca segura — T163 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                    |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------- |
| T163   | **Integrada** (PR #155, squash `0da0950`) | A empresa de trabalho passa a ser contexto de sessão resolvido e auditado no servidor. |

**O que a T162 deixou explicitamente em aberto.** O Hub entrou sem troca de
empresa porque **não havia contrato**: a empresa era `access_user.companyId`,
coluna fixa da conta, e o controlador de autenticação só tinha login, logout,
CSRF, sessões e redefinição de senha. A T163 cria o contrato que faltava.

**A regra de negócio aprovada:**

| Quem                        | Pode                                                            |
| --------------------------- | --------------------------------------------------------------- |
| `rh` e `master_tecnico`     | escolher empresa **somente** entre as autorizadas pelo servidor |
| gestor, colaborador, demais | ficam na empresa do próprio vínculo — **não listam nem trocam** |

**Os princípios que a implementação tem de honrar:**

- a associação usuário–empresa é **de servidor e auditável**;
- a empresa ativa vive na **sessão**, nunca em `localStorage`, `sessionStorage`,
  query string, cookie escrito pelo frontend ou parâmetro livre de rota;
- `companyId` vindo do cliente **nunca amplia escopo**;
- toda leitura e toda mutação usam o contexto ativo, resolvido centralmente;
- troca valida autorização, atualiza a sessão e **produz evento de auditoria**;
- empresa não autorizada, inexistente ou revogada segue o padrão
  **anti-enumeração** já usado pelo produto;
- login novo começa em contexto seguro e previsível, e **sessões simultâneas
  mantêm contextos independentes**;
- empresas autorizadas **não são expostas** a perfil sem poder de seleção.

**Parada obrigatória:** se o contexto não puder ser aplicado centralmente sem
deixar rota funcional fora da proteção, a tarefa **para e reporta** antes de
publicar. Nada de seletor ou endpoint fingido.

**Limites:** sem novos módulos de RH/DP, sem cartão fictício, sem portal do
colaborador, sem transformar Demonstração em produto. A tela de login só muda
no estritamente necessário ao contrato de sessão.

**R-2 da T162: resolvida por esta tarefa**, com a evidência registrada na
seção da T162 — o Hub deixou de ler `/v1/empresas` ao montar, a empresa ativa
passou a vir de `/v1/users/me`, há teste-guarda contra o retorno de
`organizacaoClient` e a medição de navegador contou **zero** chamadas à rota.

**Dívidas preservadas, nenhuma tratada aqui:** **R-3** (T162, `dp`/Jornada e
tabela de horário), **S2** (T161, confinamento da repetição pós-deadlock sem
teste próprio), **R1 a R3** (T160), **L3**, **S-1 a S-4** (T158), **R-A a R-C**
(T157) e o registro `teste michell`.

**Desfecho.** Entrou com a CI de push 3/3 verde no squash `0da0950`. A revisão
adversarial confirmou, contra a fonte: os **7** resolvedores de leitura ficaram
sob `atorOperaEmEscopoGlobal`, os de **mutação** continuam recusando quem não é
`rh`/`dp`, e nenhum serviço de domínio lê `contaEmpresaId` — logo toda leitura e
toda mutação operam na empresa ativa.

## Colaboradores: primeira fatia operacional — T164 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                              |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------- |
| T164   | **Integrada** (PR #156, squash `9df4756`) | A primeira tela de Colaboradores que é produto, e não maquete — e é só consulta. |

**A fatia é exclusivamente de consulta operacional.** Ficam **fora de escopo**,
por decisão do proprietário: novo colaborador, cadastro, edição, exclusão,
admissão, desligamento, importação em massa, exportação, solicitação de
preenchimento, link de preenchimento, autopreenchimento pelo funcionário e
banco de horas na tabela — este último é capacidade de **DP** e depende de
contrato próprio. O **próximo** ciclo é o cadastro, preenchido exclusivamente
pelo RH; o funcionário não preenche dado cadastral nesta etapa.

**O que a tela entrega:** título com a empresa ativa, o **total devolvido pelo
servidor**, os filtros de situação do colaborador e situação do vínculo, tabela
com **Nome, Situação e data de cadastro** em padrão brasileiro, paginação real
e os estados de carregamento, vazio, erro e nova tentativa. Trocar de empresa
no Hub recarrega a tela **sem dado residual**.

### Quatro limitações de contrato, respeitadas em vez de contornadas

Levantadas na fonte antes de desenhar a tela:

| Limitação                                                                                | Consequência na tela                                                |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `GET /v1/colaboradores` **não tem busca** por nome ou matrícula                          | sem caixa de busca                                                  |
| **Não há contagem agregada** por situação — só o `total` do conjunto já filtrado         | sem contadores por faixa                                            |
| A projeção da lista traz **só** `id`, `nome`, `situacao`, `criadoEm`, `atualizadoEm`     | só as colunas que existem                                           |
| Matrícula, cargo, departamento e admissão vivem no **vínculo**, a uma chamada por pessoa | não entram: **N+1 é proibido**, e coluna vazia seria promessa falsa |

A regra é a mesma da T159 e da T162: **controle aparente é promessa**. Desenhar
busca que não filtra, ou contador que não conta, seria pior que não ter. Se
algum desses campos for necessário depois, exigirá **projeção própria no
servidor** — outra tarefa, com contrato próprio.

**Referência visual:** usada apenas como princípio de clareza de tabela e
hierarquia de ações. Sem copiar marca, texto, paleta, layout ou componente de
terceiro.

**Dívidas preservadas:** **R-3** (T162), **S2** (T161), **R1 a R3** (T160),
**L3**, **S-1 a S-4** (T158), **R-A a R-C** (T157) e o registro `teste michell`.

**Desfecho.** Entrou com a CI 3/3 verde no squash `9df4756`, confirmada também
por um disparo manual do workflow sobre `main`. A revisão adversarial levantou
três ressalvas; **R-1 e R-2 foram corrigidas em commit próprio**, com doze
testes que reprovam sem a correção e três mutações verificadas uma a uma:

- **R-1** — a contagem de páginas usava a constante local em vez do
  `tamanhoPagina` da resposta. Corrigida, com recusa de valor inválido de volta
  ao tamanho pedido — sem `NaN`, `Infinity` nem paginação falsa.
- **R-2** — a navegação vivia dentro do ramo que o carregamento substitui, e
  paginar derrubava o foco para o `body`. Corrigida mantendo a navegação
  montada, com `aria-busy`, anúncio de carregamento e `aria-disabled` no lugar
  de `disabled` — um botão desabilitado de verdade perde o foco, que era o
  defeito por outro caminho.
- **R-3 — ABERTA, não bloqueante.** A paginação de múltiplas páginas está
  comprovada por **teste**, não por observação no navegador: o banco de
  demonstração tem 9 registros na Alfa e 1 na Beta, nunca mais de 20, então a
  troca de página não chega a aparecer na prévia.

## Cadastro de colaborador pelo RH — T165 (integrada)

| Tarefa | Estado                                                                                    | Resultado principal                                                                                                            |
| ------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| T165   | **Integrada** (PR #157, squash `9db194e`): parada por regra declarada, decisão registrada | O contrato não permite cadastro sem admissão. Diagnóstico entregue, decisão do proprietário registrada, interface não escrita. |

**Quem cadastra:** somente `rh` e `master_tecnico`. O funcionário **não**
preenche, **não** recebe link e **não** participa de autopreenchimento — a
decisão do proprietário é explícita, e esta tarefa não abre exceção.

**Fora de escopo:** importação, exportação, admissão, desligamento, banco de
horas e edição.

**O formulário usa apenas o que o servidor oferece.** Nenhum campo, opção ou
regra nasce de suposição: cada entrada precisa de contrato, e cada lista de
opções precisa de rota que o `rh` realmente possa ler.

**A empresa ativa é contexto, e é respeitada.** Aparece na tela, e a criação
acontece dentro dela — sem permitir que o corpo da requisição aponte para
outra empresa. O servidor já recusa isso; a interface não tenta contorná-lo.

### A regra de parada foi acionada

O inventário na fonte encontrou **quatro bloqueios independentes**, cada um
suficiente por si. Nenhuma linha de interface foi escrita. O diagnóstico
completo, com evidência e as cinco propostas originais, está em
[`docs/decisions/t165-cadastro-colaborador-rh-bloqueio.md`](../docs/decisions/t165-cadastro-colaborador-rh-bloqueio.md).

| #      | Bloqueio                                                                                                                                                                            | Evidência                                                                                                                                                     |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **B1** | **Não existe criação sem admissão.** A única rota é `POST /v1/colaboradores` com `AdmitirColaboradorDto`, e quatro dos seis campos obrigatórios são de admissão — que a T165 exclui | `pessoas.dto.ts:123`; o porquê está no próprio DTO: `Colaborador` não tem `empresa_id`, então cadastro sem vínculo ficaria fora de todo escopo de autorização |
| **B2** | **O papel aprovado não bate com o RBAC.** A direção diz `rh` + `master_tecnico`; o contrato diz `rh` + `dp`, negando `master_tecnico` em duas camadas                               | `rbac.evaluator.ts` (só `read`) e `escopo-pessoas.util.ts` (`ForbiddenException`), por decisão registrada na T030                                             |
| **B3** | **Não há dado cadastral para cadastrar.** O modelo guarda `nome`, `situacao` e carimbos — sem CPF, nascimento, contato ou endereço                                                  | `schema.prisma`, `model Colaborador`                                                                                                                          |
| **B4** | **A "primeira fatia" já existe.** O formulário de Novo colaborador já coleta, valida, envia, confirma, trata erro e recarrega a lista                                               | `ColaboradoresScreen.tsx`, com **sete** testes dedicados                                                                                                      |

Honrar a tarefa ao pé da letra exigiria criar endpoint, migration, campo e
regra de RBAC — exatamente o que a regra proíbe. É a mesma disciplina que a
T162 seguiu ao declarar a ausência de contrato de troca de empresa em vez de
desenhar um seletor falso.

**Um achado foi levantado e refutado**, registrado para não voltar: a suspeita
de que o formulário permitiria escolher empresa diferente da ativa. Medido no
navegador com conta autorizada em duas empresas, `GET /v1/empresas` devolve
`total: 1` — só a ativa —, então o seletor nunca aparece. A T163 já havia
fechado esse buraco.

### A decisão do proprietário, registrada

Veio em resposta ao diagnóstico, e **não autoriza implementação** — fixa o rumo
para que a próxima tarefa não precise supor.

**O fluxo passa a se chamar "Admitir colaborador".** Criação, primeiro vínculo
e empresa ativa são **atômicos**; "cadastro" prometia uma etapa separada que o
modelo nunca teve. O **B1 vira premissa**, não bloqueio.

**Quem admite:** `rh` e `dp`. O `master_tecnico` **não** cria, edita ou admite
pessoas; o funcionário **não** recebe link nem autopreenchimento. Isso
**resolve o B2 a favor do contrato que já existe** — nenhuma mudança de RBAC é
necessária, porque `rh` + `dp` é exatamente o que o avaliador concede hoje.

**O formulário será progressivo**, em cinco blocos: admissão e vínculo; dados
pessoais e contatos; organização; documentos e dados bancários; dependentes e
complementos. **Só o primeiro tem contrato hoje.**

**A empresa vem da sessão ativa**, como contexto **não editável**, e não pode
ser forjada no corpo — que é o que o servidor já garante.

**Dado pessoal exige contrato próprio antes de existir.** CPF, documentos,
dados bancários, raça/etnia, deficiência, gênero, foto e dependentes só entram
depois de **finalidade, acesso restrito, auditoria, retenção e contrato**
declarados. Isso converte o **B3** de bloqueio em **sequência**: os campos
faltam porque ainda não foram decididos.

**As imagens de referência** servem só como inspiração de agrupamento e
clareza — sem marca, texto, identidade visual, layout, paleta, ícone ou
componente copiados.

**A ordem aprovada:**

|       | Etapa                                                   | Natureza                                                         |
| ----- | ------------------------------------------------------- | ---------------------------------------------------------------- |
| **A** | Integrar a decisão documental da T165                   | **cumprida**: integrada em `main` pela PR #157, squash `9db194e` |
| **B** | **T166** — ADR de modelo, finalidade e acesso aos dados | decisão — **aberta**, na seção seguinte                          |
| **C** | Contrato, API e migrations                              | servidor                                                         |
| **D** | Admissão mínima                                         | primeira tela real                                               |
| **E** | Expansão progressiva dos blocos                         | iterativo                                                        |

As letras **A a E** são exclusivas desta sequência; a lista histórica do
diagnóstico usa numeração **1 a 5** (Propostas originais). A etapa A **foi
cumprida** com o merge da PR #157, squash
`9db194e6ee5fa25f82017557a8d77be3b6048d58`, com a CI de push 3/3 verde. Até
esse merge, nenhuma implementação da T166 havia começado; ela abre na seção
seguinte.

Nenhuma tela é desenhada antes do contrato que a sustenta, e nenhum dado
pessoal nasce antes da ADR que declara sua finalidade — a mesma disciplina que
fez esta tarefa parar. O **B4 continua válido**: o formulário atual é o ponto
de partida da etapa D, não algo a refazer.

**Dívidas preservadas:** **R-3** (T162), **R-3 da revisão da T164**, **S2**
(T161), **R1 a R3** (T160), **L3**, **S-1 a S-4** (T158), **R-A a R-C** (T157)
e o registro `teste michell`.

## Modelo e governança dos dados de admissão e perfil do colaborador — T166 (integrada)

| Tarefa | Estado                                                                               | Resultado principal                                                                                                |
| ------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| T166   | **Integrada** (PR #158, squash `0c00afd`); a ADR 0016 foi **aprovada** em 2026-10-16 | ADR 0016 e diagnóstico técnico do modelo, da finalidade e do acesso aos dados de admissão e perfil do colaborador. |

**É a etapa B da ordem aprovada na T165.** Branch
`codex/t166-adr-dados-colaborador`, a partir do squash
`9db194e6ee5fa25f82017557a8d77be3b6048d58` (T165, PR #157).

**Natureza: ADR e diagnóstico técnico.** Nenhuma interface, API, endpoint,
migration, schema, seed, banco ou alteração de RBAC. O cadastro visual
**não** começa aqui.

**O que a ADR precisa fixar:**

- o **modelo-alvo separado por responsabilidade**: colaborador; vínculo e
  admissão; contatos e endereço; organização; documentos; dados bancários;
  dependentes; anexos e foto, se forem aprovados;
- a **matriz de cada campo** pedido nas referências: bloco, finalidade de
  negócio, perfil que lê e que altera, se é obrigatório para admissão,
  complementar, condicional ou fora de escopo, e de que catálogo, contrato,
  decisão de retenção ou regra adicional depende;
- a **governança**: `rh` e `dp` admitem; `master_tecnico` não cria, edita
  nem admite; a empresa vem exclusivamente da sessão ativa; o funcionário não
  preenche dado nesta fase; dado pessoal sensível, documento, foto e dado
  bancário exigem propósito explícito, acesso restrito, auditoria, retenção e
  contrato próprio;
- o **UX futuro**: admissão progressiva por blocos, contexto de empresa
  travado, campos condicionais, validação acessível, revisão antes de admitir,
  alerta de saída com dado não salvo, e nenhuma seção vazia nem campo sem
  persistência;
- o **plano técnico posterior**, sem iniciá-lo.

**Nada de base legal ou prazo de retenção por suposição.** Onde depender de
decisão jurídica ou do proprietário, a ADR registra **decisão pendente** em
vez de afirmar.

**As imagens de referência** servem só para agrupamento e clareza — sem
identidade, texto, marca, ícone, paleta, layout ou componente de terceiros.

### O que a T166 entregou

A [ADR 0016](../docs/adr/0016-modelo-e-governanca-dos-dados-de-admissao-e-perfil-do-colaborador.md) e o
[diagnóstico técnico](../docs/decisions/t166-dados-admissao-perfil-diagnostico.md). A ADR está **proposta**: aguarda a aprovação
do proprietário (`DP-ADM-01`) e não autoriza implementação. **Atualização
(2026-10-16): a ADR foi aprovada pelo proprietário (`DP-ADM-01`), sem fechar
`DP-ADM-02` a `DP-ADM-18` nem dispensar a ficha de tratamento por categoria.**

- **Modelo-alvo.** `Colaborador` continua mínimo. Todo dado pessoal novo mora
  em agregado próprio — perfil pessoal, contatos e endereço, identificação
  documental, dados bancários, declarações sensíveis, dependentes —, com
  `empresa_id` próprio vindo da sessão, recurso de autorização e rota
  próprios, e fora da listagem e da projeção do gestor. O número do documento
  e o arquivo do documento são agregados diferentes. Horário e jornada é agregado próprio, ligado ao vínculo por orientação do proprietário — o que reabre decisões do RH (`DP-3J-19`, T037) e por isso é `DP-ADM-17`; hoje `vinculo_horario` aponta para o colaborador, e só o `rh` opera Horários.
- **Classes de acesso.** A1 funcional (a que existe), A2 pessoal e A3
  restrito, com leitura auditada bloqueante. O `master_tecnico` fora de A2 e A3
  é proposta, não fato.
- **Matriz de campos.** Cada campo da referência tem bloco, agregado,
  finalidade, acesso, classe e dependência, inclusive retenção. "Admissão"
  quer dizer exigido pelo contrato do Evolli, nunca por lei. Campo sem
  finalidade e sem módulo consumidor fica fora de escopo; o que ainda depende
  de uma decisão anterior à ficha — finalidade, consumidor, semântica ou
  caminho técnico — fica **bloqueado**: nome social, gênero, raça/etnia,
  deficiência, foto, dados bancários, dependentes, filial, estrangeiro, tipo
  de contrato e os campos de modalidade contratual. Nenhuma regra trabalhista é inferida: experiência e contrato
  por prazo ficam fora, e "tipo de contrato" não é presumido igual a tipo de
  vínculo.
- **Governança.** Uma categoria só existe depois de uma **ficha de tratamento**
  aprovada. Nenhuma base legal nem prazo de retenção foi afirmado.
- **UX futuro.** Admitir envia só o bloco 1, de forma atômica, já com a
  lotação completa — completá-la depois criaria movimentação fictícia no
  histórico. O bloco 3 é de leitura; os blocos 2, 4 e 5 complementam depois,
  cada um com seu salvamento.
- **Pendências.** Dezoito decisões (`DP-ADM-01` a `DP-ADM-18`), cada uma com
  responsável; finalidade, base legal, classificação e retenção são de RH +
  Jurídico.
- **Plano técnico.** Etapas C, D e E, nenhuma iniciada.

**Achados registrados, nenhum corrigido aqui** (diagnóstico, §3): a empresa não
aparece no formulário quando só há uma (D1); o "Cancelar" descarta sem
confirmar (D2); o servidor aceita qualquer motivo na admissão (D3); o erro não
diz qual campo falhou (D4); a Spec ainda diz que o gestor inicia admissão
(D5); o conflito de MFA para dado bancário (D6); a leitura do `master_tecnico`
com empresa ativa sem evento (D7); uma possível falta de caminho para corrigir
a admissão, ainda não reproduzida (D8); o Plan desatualizado sobre `DP-23`
(D9); e a classificação legal de gênero e deficiência (D10).

**Correção à T165.** A Proposta original 4 afirmou que a recusa de mutação ao
`master_tecnico` não tinha teste. O avaliador
(`rbac.evaluator.master-tecnico.spec.ts:73-86`) e um E2E
(`documentos.e2e-spec.ts:1022-1034`) já a cobrem; falta só o teste unitário de
`resolverEscopoPessoas`. A T165 também afirmou que gênero e deficiência são
dado sensível "na LGPD", o que a lista do art. 5º, II não diz literalmente.
Três notas aditivas no documento da T165 — na Proposta original 4, na §5.2 e na §5.5 —, texto original preservado.

**Dívidas preservadas:** **R-3** (T162), **R-3 da revisão da T164**, **S2** (T161), **R1 a R3** (T160), **L3**, **S-1 a S-4** (T158), **R-A a R-C** (T157) e o registro `teste michell`.

## Admissão mínima segura — T167 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                  |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------ |
| T167   | **Integrada** (PR #159, squash `dcef627`) | Contrato existente de admissão estabilizado antes de expandir qualquer dado pessoal. |

**A T166 foi integrada** em `main` pela PR #158, squash
`0c00afdc479193506e80eff0150dc4ddb785a41f`, com a CI de push 3/3 verde. **A
ADR 0016 continuava proposta** — integrar o documento não aprovava o seu
conteúdo —; **o proprietário a aprovou em 2026-10-16 (`DP-ADM-01`)**.

**A T167 trabalha só sobre o contrato que já existe.** Branch
`codex/t167-admissao-minima-segura`. Escopo autorizado pelo proprietário:
admissão atômica preservada; `motivoCodigo` restrito aos motivos válidos para
admissão; resposta de sucesso que confirma colaborador e vínculo sem dado
pessoal novo; formulário com erro por campo, foco no primeiro erro, dados
preservados em falha recuperável, sucesso que confirma e leva a rota coerente,
e aviso antes de descartar; testes de API, E2E e web, com negação explícita a
`master_tecnico`, `gestor` e `colaborador`.

**Regras preservadas:** só `rh` e `dp` admitem; `master_tecnico` não cria, não
edita e não admite; o colaborador não recebe convite, link nem
autopreenchimento; a empresa vem só da sessão ativa; admissão em empresa
divergente do contexto ativo é recusada.

**Fora de escopo:** qualquer campo novo de perfil; schema, migration, seed e
novos agregados; portal do colaborador; RBAC além da admissão atual.

**Regra de parada:** o que o contrato atual não permitir sem inventar regra de
negócio para, com evidência, e espera decisão.

### O que a T167 entregou

- **Motivo da admissão.** `POST /v1/colaboradores` aceita só
  `admissao_inicial` e `outro_controlado`. Os cinco motivos que pressupõem um
  vínculo existente recebem 400 — a admissão sempre cria o primeiro vínculo.
- **Resposta que confirma.** O colaborador continua no topo; entram `vinculo`
  e `movimentacao`, em projeção fechada, só com dado já aprovado e
  identificadores. A lotação é o destino da movimentação: a alocação só nasce
  na efetivação (ADR 0007), e a resposta não finge o contrário.
- **Empresa só da sessão.** O seletor de empresa saiu do formulário. A empresa
  aparece em leitura, e o formulário não envia se o servidor não devolver
  exatamente uma.
- **Formulário.** Recusa do servidor vira erro no campo certo (409 →
  matrícula; 422 → referência organizacional; 404 → empresa ativa mudou), o
  foco vai ao primeiro erro, os dados ficam em falha recuperável, o sucesso
  confirma com o que o servidor gravou e oferece abrir a ficha, e "Cancelar"
  pede confirmação antes de descartar.
- **Testes.** Unitários da API para as duas camadas de autorização e para os
  motivos; E2E com negação explícita a `master_tecnico` (global e com empresa
  ativa), `gestor` e `colaborador`; testes web da tela e do `Modal`.

**Achados da T166 tratados:** D1, D2, D3 e o teste unitário de
`resolverEscopoPessoas`. D4 foi mitigado no cliente; o servidor segue sem erro
por campo (`DP-ADM-15`).

**Decisão pendente do proprietário:** se `outro_controlado` vale para
admissão. Ficou aceito, como já era, porque retirá-lo seria decidir o conteúdo
do catálogo de motivos por tipo, que está com o RH (`DP-29`).

**Fora desta entrega:** a readmissão (`POST /v1/vinculos`) não foi alterada;
D7 e D8 seguem abertos.

**Limitação autorizada de validação: não houve validação em navegador.** A
tarefa proibia iniciar ou alterar a API, o banco de demonstração e os
processos que essa validação exige. É limitação da validação desta entrega,
não defeito do produto: o comportamento da tela está coberto por testes
automatizados (web, API e E2E na CI), e nenhuma verificação visual é
declarada como feita.

**Dívidas preservadas:** **R-3** (T162), **R-3 da revisão da T164**, **S2** (T161), **R1 a R3** (T160), **L3**, **S-1 a S-4** (T158), **R-A a R-C** (T157) e o registro `teste michell`.

## Perfil do colaborador: dados de contato — T168 (integrada)

| Tarefa | Estado                                                                     | Resultado principal                                                                           |
| ------ | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| T168   | **Integrada** (PR #160, squash `db9b023`), como parada por regra declarada | Nenhum dos quatro campos de contato atende à condição do proprietário; nada foi implementado. |

**A T167 foi integrada** em `main` pela PR #159, squash
`dcef62706399126b934c51e7d2955941cf9f06b3`, com a CI de push 3/3 verde.

**A ADR 0016 foi aprovada pelo proprietário** em 2026-10-16 (`DP-ADM-01`).
**A aprovação não fecha as demais decisões** — `DP-ADM-02` a `DP-ADM-18` seguem abertas — e **não dispensa a ficha de tratamento** de cada categoria (decisão 5.4).

**A T168 começou pela investigação**, antes de qualquer migration ou interface:
só entraria o campo que a ADR classificasse como A2, complementar e não
bloqueado, e cuja finalidade, acesso, auditoria e retenção estivessem definidos
nos artefatos aprovados. Campos pretendidos: e-mail pessoal, e-mail corporativo,
celular e telefone.

**A regra de parada foi acionada nos quatro.** Diagnóstico completo, com a
ficha em branco, em
[`docs/decisions/t168-contatos-bloqueio-ficha.md`](../docs/decisions/t168-contatos-bloqueio-ficha.md).

- **E-mail pessoal, celular e telefone:** A2, Complementar, dependem de `FT`,
  `CTR` e `RET`. **Nenhuma ficha de tratamento existe**, e `DP-ADM-02` e
  `DP-ADM-03` seguem abertas. O acesso (`rh` e `dp` da empresa ativa) e a
  auditoria (escrita sem valores) de A2 já estão definidos; faltam finalidade,
  base legal, classificação e retenção, que são de RH + Jurídico.
- **E-mail corporativo:** **Derivado** da conta de acesso — é o login, não um
  campo de contato —, e o servidor não tem rota que altere o e-mail de uma conta.
  Pede decisão própria do domínio de contas.

**Nada foi implementado:** nenhuma migration, API, interface, teste de produto
ou alteração de RBAC. **Para retomar:** a ficha respondida, a emenda à ADR 0007
e, se o `master_tecnico` fica fora de A2, a emenda à ADR 0012.

**Regras do proprietário preservadas:** `rh` e `dp` consultam e editam na
empresa ativa; `master_tecnico`, `gestor` e `colaborador` não; empresa só da
sessão; nada na listagem, no Hub, no portal ou na liderança; escritas
auditadas; validação no servidor.

**Fora de escopo:** endereço, contato de emergência, documentos, CPF, foto,
nome social, sexo, gênero, raça/etnia, deficiência, nacionalidade, estado
civil, escolaridade, dados bancários, dependentes, dados contratuais, portal
do colaborador, RBAC global.

**Dívidas preservadas:** **R-3** (T162), **R-3 da revisão da T164**, **S2** (T161), **R1 a R3** (T160), **L3**, **S-1 a S-4** (T158), **R-A a R-C** (T157), o registro `teste michell`, a decisão **`DP-29`** (se `outro_controlado` vale para admissão) e a **limitação de validação em navegador da T167**.

## Contatos do colaborador — T169 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                               |
| ------ | ----------------------------------------- | --------------------------------------------------------------------------------- |
| T169   | **Integrada** (PR #161, squash `0fa2e1e`) | Agregado próprio de contatos do colaborador — e-mail pessoal, celular e telefone. |

**A T168 foi integrada** em `main` pela PR #160, squash
`db9b023dc11c9fcfa2397b016713939f119c0a6f`, com a CI de push 3/3 verde.

**A ficha de tratamento dos contatos foi aprovada pelo proprietário** em
2026-10-16 e está formalizada em [ficha de tratamento dos contatos](../docs/decisions/ficha-tratamento-contatos-colaborador.md). Ela libera **e-mail pessoal, celular
e telefone**, como A2 restrita, com finalidade, base legal, retenção,
auditoria e perfis definidos. A proteção em repouso foi avaliada antes da
migration e é adequada ao padrão atual do projeto para esta classe, com dado
real ainda barrado pelos gates de segurança operacional.

**Emendas formais:** ADR 0007, Emenda 4; ADR 0012, Emenda 1. Na ADR 0016,
`DP-ADM-02`, `DP-ADM-03` e `DP-ADM-06` ficam resolvidas só para Contatos; as
demais seguem abertas.

**Revisão de decisão anterior, registrada:** a T165 (§5.2) dizia que o
`master_tecnico` não edita pessoas. Para **contatos**, o proprietário decidiu
que ele lê e edita, auditado; para todo o resto, a regra da T165 continua.

### O que a T169 entregou

- **Banco.** Migration `20261016120000_contatos_colaborador`, **criada e não aplicada localmente**:
  `contato_colaborador` (valor vigente por colaborador e empresa, com CHECK da
  normalização e triggers diferidos que exigem vínculo na empresa) e
  `contato_colaborador_evento` (toda consulta, criação e edição, com
  resultado e nomes de campos, nunca valores, append-only). Migration `20261016130000_contatos_auditoria_toda_consulta`,
  também **criada e não aplicada localmente**, permite o evento sem contato e,
  só na empresa ambígua, sem empresa. `Colaborador` não ganhou coluna.
- **API.** `GET` e `PUT /v1/colaboradores/:colaboradorId/contatos`, recurso
  próprio `contato_colaborador`. `rh` e `dp` na empresa ativa;
  `master_tecnico` em qualquer empresa, ou só na ativa quando selecionada;
  `gestor`, `colaborador` e demais negados. A empresa real vem do vínculo e é
  auditada em cada operação. Estados `sem_registro`, `registrado` e
  `bloqueado`. Validação e normalização no servidor, sem presumir país.
- **Trilha de toda consulta.** Com valor, sem registro, bloqueada, o `PUT` sem
  alteração (registrado como leitura) e a tentativa do `master_tecnico` com
  empresa ambígua (sem empresa, `failure`) deixam `audit_event` e evento de
  tratamento, na mesma transação. Nunca valores, corpo nem cabeçalhos brutos.
- **Web.** Seção "Contatos" no detalhe do colaborador: três campos
  obrigatórios, erro por campo, foco no primeiro erro, dados preservados em
  falha, confirmação de sucesso e de descarte.
- **Testes.** Unitários da API, E2E no bloco da T169 de `pessoas.e2e-spec.ts`
  e web.

**Limites registrados:** a eliminação ou anonimização após 2 anos não tem
processo nesta fatia; exportação e exclusão não têm rota; a origem e a
evidência da coleta não foram especificadas pela ficha (lacuna registrada);
os E2E rodam só na CI; sem validação visual em navegador.

**Fora de escopo:** endereço, contato de emergência, CPF, documentos, foto,
nome social, sexo, gênero, raça/etnia, deficiência, escolaridade, dados
bancários, dependentes, dados contratuais, portal do colaborador, e-mail
corporativo persistido e o fluxo de admissão.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167.

## Node 24 LTS — T170 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                               |
| ------ | ----------------------------------------- | --------------------------------------------------------------------------------- |
| T170   | **Integrada** (PR #162, squash `2fd19df`) | Migração controlada da política do projeto para Node 24 LTS, com pnpm 10 mantido. |

**A T169 foi integrada** em `main` pela PR #161, squash
`0fa2e1e930bc86f545d37839c42a385b3ed05cfa`, com a CI de push 3/3 verde: contatos do
colaborador (e-mail pessoal, celular e telefone) em agregado próprio, com
trilha de toda consulta.

**Escopo da T170:** `.nvmrc`, `engines`, CI e documentação que declaram ou
executam Node passam a Node 24 LTS. pnpm 10 é mantido. Nenhuma dependência de
produto é atualizada, nenhuma funcionalidade muda, e só se corrige
incompatibilidade comprovadamente causada pelo Node 24. O rollback para Node 22
fica registrado.

**Fora de escopo:** pnpm 11, migration aplicada localmente, seed e banco de
demonstração.

### O que a T170 entregou

- **Política.** `.nvmrc` em `24`; `engines.node` em `>=24 <25` nos três
  `package.json`; a CI lê o `.nvmrc` nos três jobs; README, guia de
  demonstração e `plan.md` atualizados. pnpm `10.0.0`, lockfile e dependências
  inalterados (`@types/node` segue em `^22`).
- **Compatibilidade.** Nenhuma incompatibilidade causada pelo Node 24; nenhuma
  correção de código. Instalação limpa, `argon2`, engines do Prisma, lint,
  typecheck, build e testes passam no Node 24.19.0, sem aviso de depreciação.
  As medições do `tsc` deram o mesmo resultado no Node 22.23.3.
- **Rollback.** Rota preferida, manual: voltar `.nvmrc` e `engines` para Node
  22, atualizar README, guia local, `plan.md` e os três comentários da CI que
  mencionam Node 24 LTS, e reinstalar com `pnpm install --frozen-lockfile`,
  sem tocar o restante do Spec Kit. Rota excepcional, `git revert` do squash:
  não equivale à manual, porque desfaz também a convergência da T169, o
  registro da T170 e o documento de decisão, e exige nova convergência
  documental. Detalhes em [decisão da T170](../docs/decisions/t170-node-24-lts.md).

**Pendência nova, de ambiente:** no Windows, o `prisma generate` do
`postinstall` grava o client na raiz de `node_modules`, e o `tsc` da API
estoura a pilha até rodar `pnpm --filter @evolli/api exec prisma generate`.
Idêntico no Node 22; não aparece na CI em Linux.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167. As pendências da T169 seguem abertas: o processo de eliminação ou anonimização após 2 anos do desligamento; as rotas de exportação e exclusão de contatos, cuja auditoria é obrigatória quando existirem; a origem e a evidência da coleta, lacuna da ficha; a validação visual em navegador; e as observações N-2 (criação concorrente de contato que perde na unicidade responde 409 sem trilha), N-3 (`ON UPDATE CASCADE` nas FKs do evento de contato permite reescrita indireta) e N-4 (CHECK do evento mais frouxo que o serviço), além da docstring do serviço de contatos que ainda descreve o `resourceId` de forma absoluta.

## Ambiente local Node 24 — T171 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                            |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| T171   | **Integrada** (PR #163, squash `bd860b0`) | Instalação local no Windows em Node 24 e pnpm 10 sem `prisma generate` manual, e prévia validada no navegador. |

**A T170 foi integrada** em `main` pela PR #162, squash `2fd19df9a86427cd3454d8d40ee282641ec83b65`,
com a CI de push 3/3 verde em Node 24: `.nvmrc` em `24` como fonte única,
`engines` em `>=24 <25`, pnpm 10 mantido.

**Escopo da T171:** resolver o fluxo de instalação que hoje exige
`prisma generate` manual no Windows; garantir Node 24 e pnpm 10 reproduzíveis;
subir o ambiente de demonstração local (migrations e seed só no banco local de
demonstração) e validar no navegador login, Hub, troca de empresa autorizada,
colaboradores e contatos.

**Fora de escopo:** atualização de dependências, pnpm 11, mudança funcional de
RH, contatos, RBAC, schema ou migrations de negócio sem necessidade comprovada,
e qualquer ambiente fora do demonstrativo local.

### O que a T171 entregou

- **Causa comprovada** na fonte do Prisma 5.22 (`getDefaultOutdir`): no
  Windows, o teste de caminho com barra normal falha e, no `postinstall`, o
  client vai para `INIT_CWD/node_modules/.prisma/client`, a raiz do
  repositório.
- **Correção sem trocar dependência:** o `postinstall` da API roda o mesmo
  `prisma generate` sem `INIT_CWD` (`scripts/prisma-generate-api.mjs`) e confere
  que o client ficou ao lado do `@prisma/client`, falhando com a causa se não
  ficou. Instalação limpa no Windows: client no lugar certo, `tsc` da API sem
  erro e `require('@prisma/client')` funcionando, sem `generate` manual.
- **Node 24 e pnpm 10 exigidos** no passo 1/8 da demonstração, lidos do
  `.nvmrc` e do `packageManager`.
- **Prévia validada no navegador** em `http://127.0.0.1:5173`: login, Hub,
  colaboradores, contatos e troca de empresa sem resíduo. Detalhes em [decisão da T171](../docs/decisions/t171-ambiente-local-node24.md).

**Pendências novas:** vão vertical de 256 px na seção Contatos (defeito visual
da T169); aviso `[DEP0190]` do Node 24 no orquestrador da demonstração no
Windows, só aviso.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167. Pendências da T169: o processo de eliminação ou anonimização após 2 anos; as rotas de exportação e exclusão de contatos; a origem e a evidência da coleta; a validação visual em navegador; as observações N-2, N-3 e N-4 da revisão final; e a docstring do serviço de contatos sobre `resourceId`. A
pendência da T170 (client do Prisma na raiz de `node_modules` no Windows) foi o
objeto desta tarefa e está resolvida.

## Correção visual de Contatos — T172 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                          |
| ------ | ----------------------------------------- | ---------------------------------------------------------------------------- |
| T172   | **Integrada** (PR #164, squash `ecf3cbe`) | Remover o vão vertical de cerca de 256 px do estado vazio da seção Contatos. |

**A T171 foi integrada** em `main` pela PR #163, squash `bd860b0d303c97e59aed0f85f540db8303380092`, com a CI de
push 3/3 verde em Node 24: o `postinstall` da API gera o client do Prisma no
lugar certo no Windows, e a demonstração local exige Node e pnpm nas versões do
repositório.

**Escopo da T172:** o aviso "Nenhum contato registrado" reaproveita
`colaboradores-screen__aviso-texto`, com `flex: 1 1 16rem`, dentro de um
formulário em coluna, e ocupa cerca de 256 px de altura. A correção é de estilo e
estrutura próprios para o estado vazio, sem tocar o estilo compartilhado da
T111, com testes e validação no navegador no ambiente local de demonstração.

### O que a T172 entregou

- **Correção.** O aviso passou a usar a classe própria
  `colaboradores-screen__contatos-aviso`, sem nenhuma propriedade `flex`; a regra
  compartilhada da T111 não foi alterada. No navegador, o aviso do estado vazio
  foi de 256 px para 25 px, e o formulário, de 664 px para 433 px.
- **Achado, mesma causa.** O estado **bloqueado** usava a mesma classe flexível e
  também media 256 px (75 px depois); a correção cobre os dois.
- **Testes.** 3 de componente e 4 de contrato de CSS; 9 mutações reprovam, entre
  elas reintroduzir a classe flexível e "consertar" alterando a regra da T111.
- **Navegador, no ambiente local de demonstração.** Envio vazio mantém erros e
  foco; salvar normaliza e confirma; o estado com contatos segue correto; a troca
  Alfa → Beta segue sem resíduo. Detalhes em [decisão da T172](../docs/decisions/t172-correcao-visual-contatos.md).

**B-1 resolvido por autorização do proprietário (2026-10-19).** A revisão
adversarial da PR #164, no head `7606715`, apontou como único bloqueio a extensão
da correção ao estado bloqueado. O proprietário autorizou: “A T172 pode corrigir o vão vertical do aviso nos dois estados equivalentes da seção Contatos: sem registro e bloqueado. Ambos usam o mesmo padrão inadequado dentro do mesmo componente; a extensão não autoriza outras correções visuais.” O código
revisado não mudou. As observações O-1 a O-5 seguem não bloqueantes e não foram
tratadas.

**Fora de escopo:** qualquer outra pendência; rotas, permissões, auditoria,
normalização, validação, dados, schema, migrations, banco, seed e gravação dos
contatos; Node, pnpm, Prisma e scripts de ambiente.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167. Pendências da T169: o processo de eliminação ou anonimização após 2 anos; as rotas de exportação e exclusão de contatos; a origem e a evidência da coleta; a validação visual em navegador; as observações N-2 (criação concorrente de contato que perde na unicidade responde 409 sem trilha), N-3 (`ON UPDATE CASCADE` nas FKs do evento de contato permite reescrita indireta) e N-4 (CHECK do evento mais frouxo que o serviço); e a docstring do serviço de contatos sobre `resourceId`. Pendências
da T171: o aviso `[DEP0190]` do Node 24 no orquestrador da demonstração, no Windows (`shell: true` com argumentos), só aviso; e as observações O-1 (a CLI fina do `prisma generate` não tem teste próprio), O-2 (caminho inválido sem teste explícito) e O-3 (efeitos leves nos testes).

## Fluxo de admissão, vínculo e desligamento — T173 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                  |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| T173   | **Integrada** (PR #165, squash `2a90720`) | ADR e diagnóstico de reconciliação do fluxo de admissão, vínculo e desligamento, a partir das 40 respostas de RH/DP. |

**A T172 foi integrada** em `main` pela PR #164, squash `ecf3cbebcf8e7dd856750468a42c284c5525755e`, com a CI de
push 3/3 verde em Node 24: o aviso da seção Contatos, nos estados sem registro e
bloqueado, deixou de abrir o vão vertical de 256 px, com a extensão ao estado
bloqueado autorizada pelo proprietário em 2026-10-19.

**Escopo da T173:** tarefa exclusivamente documental. A fonte primária são as 40
respostas de RH/DP entregues pelo proprietário em 2026-10-19. A ADR registra o
fluxo aprovado e separa os conceitos; o diagnóstico confronta as respostas com o
modelo e os contratos atuais, sem esconder conflito, e lista os gates anteriores
a qualquer implementação, sem resolvê-los.

### O que a T173 entregou

- **ADR 0017**, proposta: fluxo de admissão em oito etapas, a separação entre
  pessoa, vínculo, solicitação, admissão em andamento, admissão efetivada,
  vínculo ativo, movimentação futura, correção e desligamento, e os papéis
  segundo as respostas. O aceite (`DP-FLX-01`) não emenda decisão fechada nem
  autoriza implementação. Detalhes em [ADR 0017](../docs/adr/0017-fluxo-admissao-vinculo-desligamento-rh-dp.md).
- **Diagnóstico de reconciliação:** cada tema confrontado com o schema, os DTOs,
  as validações, a matriz RBAC e as decisões registradas, com citação por linha;
  **13 conflitos com decisões fechadas** nomeados, 5 deles condicionais, e **22 gates** (`DP-FLX-01` a `DP-FLX-22`) abertos, nenhum resolvido. Detalhes no [diagnóstico de reconciliação](../docs/decisions/t173-reconciliacao-fluxo-rh-dp.md).
- **Fonte rastreável:** o [registro literal das respostas](../docs/decisions/t173-respostas-rh-dp.md), R1 a R40.
- **Diretriz de UX proposta pelo proprietário**, sem autorização de
  implementação: cadastro completo e admissão em tela própria e rota dedicada,
  sem modal; modal só para o que é curto; admissão progressiva em oito grupos de
  referência, que não autorizam campo. Conflita com a T142, implementada; a T146, ainda não integrada, repete a regra
  (`DP-FLX-21`); fuso e dados adicionais ficam em `DP-FLX-22`.
- **Sequência proposta de fatias**, de 0 a 10, como proposta, não autorização.
- **Correção pós-revisão (2026-10-19).** A revisão adversarial no head `7059db6`
  apontou B-1 a B-5 e O-1 a O-7, corrigidos num commit só documental, com R1 a
  R40 de conteúdo literal e semanticamente idêntico, preservadas as normalizações editoriais declaradas:
  - B-1: a R4 é ambígua quanto à mesma empresa; vínculos ativos em empresas
    diferentes já são compatíveis com o índice, e mais de um na mesma empresa só
    por decisão explícita;
  - B-2: solicitar é distinto de criar, editar, aprovar e efetivar; o gestor
    continua sem mutação até decisão e RBAC próprios;
  - B-3: a R31 trata de conteúdo documental, que não existe; a exceção do
    `master_tecnico` em contatos A2 continua como está, e a reavaliação futura é
    o `DP-FLX-20`;
  - B-4: a ADR 0017 separa fato recebido, conflito técnico e decisão pendente, e
    não fixa como domínio os conceitos em conflito;
  - B-5: os gates separam responsável vindo das respostas, de decisão anterior
    ou a definir.

**Fora de escopo:** autopreenchimento pelo colaborador; acesso do gestor a dados
pessoais, bancários, médicos ou contratuais restritos; upload documental,
integração de folha, notificação operacional, exportação e exclusão; qualquer
mudança em RBAC, API, schema, migration, banco, seed, Docker ou interface.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167. Pendências da T169: o processo de eliminação ou anonimização após 2 anos; as rotas de exportação e exclusão de contatos; a origem e a evidência da coleta; a validação visual em navegador; as observações N-2 (criação concorrente de contato que perde na unicidade responde 409 sem trilha), N-3 (`ON UPDATE CASCADE` nas FKs do evento de contato permite reescrita indireta) e N-4 (CHECK do evento mais frouxo que o serviço); e a docstring do serviço de contatos sobre `resourceId`. Pendências
da T171: o aviso `[DEP0190]` do Node 24 no orquestrador da demonstração, no Windows (`shell: true` com argumentos), só aviso; e as observações O-1 (a CLI fina do `prisma generate` não tem teste próprio), O-2 (caminho inválido sem teste explícito) e O-3 (efeitos leves nos testes). Pendências da T172: as observações não bloqueantes O-1 (descarte protegido sem exercício no navegador), O-2 (contrato de CSS lido por regex), O-3 (banco sintético local alterado na validação), O-4 (outros quatro usos de `colaboradores-screen__aviso-texto` na mesma tela, não medidos) e O-5 (`openDeliveries.pullRequest` nulo com PR aberta), e as de redação O-a a O-c.

## Dossiê de decisões da Fatia 0 — T174 (integrada)

| Tarefa | Estado                                                                     | Resultado principal                                                                                                                                                                    |
| ------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T174   | **Integrada** (PR #166, squash `34b95cfde73f33dfc1200f1c846f6b8d7d14a1b8`) | Dossiê de decisões da Fatia 0 da ADR 0017: priorização dos gates, decisão exata, alternativas, impacto, responsável e evidência de cada um, e a recomendação de qual decidir primeiro. |

**A T173 foi integrada** em `main` pela PR #165, squash `2a9072040d64daa50326aa18f1602bb160eaae30`, com a CI de
push 3/3 verde em Node 24. Ficam **abertos** os 13 conflitos com decisões
fechadas (8 firmes e 5 condicionais) e os 22 gates `DP-FLX-01` a `DP-FLX-22`; a
ADR 0017 continua **Proposta**. A integração não aceitou a ADR nem fechou gate.

**Escopo da T174:** etapa exclusivamente decisória e documental. O dossiê usa só
a ADR 0017, o diagnóstico e o registro R1 a R40 da T173, as ADRs e os contratos
existentes, e o código e os testes atuais como evidência. Começa por
`DP-FLX-01`; trata `DP-FLX-05`, `-09`, `-10`, `-02`, `-03` e `-21` como decisões
candidatas, sem resolvê-las; e recomenda qual decisão tomar primeiro.

### O que a T174 entregou

- O [dossiê de decisões](../docs/decisions/t174-dossie-decisoes-fatia-0.md): priorização dos 22 gates por faixas de decisão, com fatores e
  desempate explicados e sem alegar ordenação matemática total, e oito fichas de
  decisão (`DP-FLX-01`, `-04`, `-21`, `-10`, `-02`, `-03`, `-05` e `-09`), cada
  uma com decisão exata, alternativas reais, impacto por alternativa (rotulado
  como análise técnica do dossiê), responsável, evidência e o que continua
  bloqueado.
- Verificação por script: 149 citações `caminho:linha` e 63 conferências de
  conteúdo; a coluna "desbloqueia" bate com a sequência de fatias do diagnóstico.
- O `DP-FLX-04` ganhou ficha própria, fora da lista pedida, pela análise de
  dependências.
- **Correção pós-revisão (2026-10-19).** A revisão adversarial no head `54143b4`
  apontou três bloqueios, corrigidos sem reescrever commits: o método de
  priorização passou a ser descrito como faixas, com uma exceção de julgamento
  declarada; o `DP-FLX-06` passou a risco Médio, sem dependência do MFA nem do
  CPF, porque suas categorias são A2; e as perguntas a RH/DP sobre R8 e R7/R17
  ficaram abertas, sem hipótese embutida.
- **Recomendação** (análise do dossiê, não decisão): decidir primeiro o `DP-FLX-01`
  (aceitar a ADR 0017 como está) e
  depois o `DP-FLX-04`; `DP-FLX-05` e `DP-FLX-09` ficam para o fim. Quatro
  perguntas de esclarecimento a RH/DP (R4, R10, R8 e R7/R17) não dependem de
  decisão do proprietário.
- **Nada foi decidido:** a ADR 0017 continua **Proposta**, e os 13 conflitos e os
  22 gates seguem abertos.

**Fora de escopo:** schema, endpoint, tela, RBAC, teste de produto, seed, Docker,
processo e integração; aceitar a ADR 0017; resolver gate; fonte externa, Notion e
referência de Sólides além do documentado.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167. Pendências da T169: o processo de eliminação ou anonimização após 2 anos; as rotas de exportação e exclusão de contatos; a origem e a evidência da coleta; a validação visual em navegador; as observações N-2 (criação concorrente de contato que perde na unicidade responde 409 sem trilha), N-3 (`ON UPDATE CASCADE` nas FKs do evento de contato permite reescrita indireta) e N-4 (CHECK do evento mais frouxo que o serviço); e a docstring do serviço de contatos sobre `resourceId`. Pendências
da T171: o aviso `[DEP0190]` do Node 24 no orquestrador da demonstração, no Windows (`shell: true` com argumentos), só aviso; e as observações O-1 (a CLI fina do `prisma generate` não tem teste próprio), O-2 (caminho inválido sem teste explícito) e O-3 (efeitos leves nos testes). Pendências da T172: as observações não bloqueantes O-1 (descarte protegido sem exercício no navegador), O-2 (contrato de CSS lido por regex), O-3 (banco sintético local alterado na validação), O-4 (outros quatro usos de `colaboradores-screen__aviso-texto` na mesma tela, não medidos) e O-5 (`openDeliveries.pullRequest` nulo com PR aberta), e as de redação O-a a O-c. Pendências da T173: os 13 conflitos com decisões fechadas (8 firmes e 5 condicionais) e os 22 gates `DP-FLX-01` a `DP-FLX-22`, **todos abertos**; a ADR 0017, que continua **Proposta**; e as observações não bloqueantes O-1 (a linha 9 do corpo da PR diz "mesmo hash", exato só até `fca0fe7`), O-2 (a célula "Reabre ou depende de" do `DP-FLX-21` cita a T146 sem o qualificador "ainda não integrada"), O-3 (quebra de linha curta na ADR) e O-4 ("proposta aprovada" × "fundação visual aprovada" para a T146).

## Aceite da ADR 0017 — T175 (integrada)

| Tarefa | Estado                                                                     | Resultado principal                                                                               |
| ------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| T175   | **Integrada** (PR #167, squash `3a9ed3b21bbb4254f33750a705edbad89a8a642b`) | Registro da aprovação da ADR 0017 pelo proprietário e da resolução do `DP-FLX-01`, só documental. |

**A T174 foi integrada** em `main` pela PR #166, squash `34b95cfde73f33dfc1200f1c846f6b8d7d14a1b8`, com a CI de
push 3/3 verde em Node 24. A integração não aceitou a ADR 0017 nem fechou gate:
seguiam abertos os 13 conflitos com decisões fechadas (8 firmes e 5
condicionais) e os 22 gates `DP-FLX-01` a `DP-FLX-22`.

**Escopo da T175:** entrega exclusivamente documental. Registra a decisão do
proprietário, de 2026-10-20, de aprovar a ADR 0017 e resolver o `DP-FLX-01`, e
deixa explícito o que esse aceite não faz. O `DP-FLX-04` continua como a próxima
decisão de conteúdo recomendada, sem ser resolvido.

### O que a T175 entregou

- A [ADR 0017](../docs/adr/0017-fluxo-admissao-vinculo-desligamento-rh-dp.md) passou a
  **Aceito** em 2026-10-20, por aprovação do proprietário, com o texto proposto
  preservado e uma nota de aceite ao final.
- O `DP-FLX-01` ficou registrado como **resolvido**, no `Status` e na nota da ADR
  e numa atualização datada na seção 4 do
  [diagnóstico da T173](../docs/decisions/t173-reconciliacao-fluxo-rh-dp.md), que
  mantém a linha do gate na tabela.
- **O que o aceite não faz:** não fecha os demais 21 gates (`DP-FLX-02` a
  `DP-FLX-22`); não resolve nenhum dos 13 conflitos; não autoriza
  implementação; e não aprova CPF, múltiplos vínculos, matrícula na efetivação,
  solicitação ou aprovação pelo gestor, alçadas, documentos, dados sensíveis nem
  a diretriz de UX.
- O `DP-FLX-04` continua como a próxima decisão de conteúdo recomendada, **sem
  ser resolvido**.
- **Correção pós-revisão (2026-10-20).** A revisão adversarial no head `0c06781`
  apontou um bloqueio, corrigido sem reescrever commits: a nota de aceite punha
  as categorias do `DP-FLX-06` entre os dados sensíveis ou restritos. Agora esse
  item cita só o `DP-FLX-15` e o `DP-FLX-16`, com o enquadramento legal como
  sensível a cargo de RH + Jurídico, e o `DP-FLX-06` tem item próprio: data de
  nascimento, endereço e contato de emergência, classe A2 na ADR 0016, ainda
  sem ficha de tratamento aprovada. Também: remissão histórica na seção 6 do
  diagnóstico da T173 e o squash completo da T174 na tabela deste arquivo.

**Fora de escopo:** código, API, schema, migration, RBAC, teste de produto,
Docker, banco, seed, dependência e lockfile; resolver qualquer outro gate ou
conflito; e autorizar implementação.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167. Pendências da T169: o processo de eliminação ou anonimização após 2 anos; as rotas de exportação e exclusão de contatos; a origem e a evidência da coleta; a validação visual em navegador; as observações N-2 (criação concorrente de contato que perde na unicidade responde 409 sem trilha), N-3 (`ON UPDATE CASCADE` nas FKs do evento de contato permite reescrita indireta) e N-4 (CHECK do evento mais frouxo que o serviço); e a docstring do serviço de contatos sobre `resourceId`. Pendências
da T171: o aviso `[DEP0190]` do Node 24 no orquestrador da demonstração, no Windows (`shell: true` com argumentos), só aviso; e as observações O-1 (a CLI fina do `prisma generate` não tem teste próprio), O-2 (caminho inválido sem teste explícito) e O-3 (efeitos leves nos testes). Pendências da T172: as observações não bloqueantes O-1 (descarte protegido sem exercício no navegador), O-2 (contrato de CSS lido por regex), O-3 (banco sintético local alterado na validação), O-4 (outros quatro usos de `colaboradores-screen__aviso-texto` na mesma tela, não medidos) e O-5 (`openDeliveries.pullRequest` nulo com PR aberta), e as de redação O-a a O-c. Pendências da T173: os 13 conflitos com decisões fechadas (8 firmes e 5 condicionais), **todos abertos**; dos 22 gates, o `DP-FLX-01` foi **resolvido** na T175, e os 21 restantes (`DP-FLX-02` a `DP-FLX-22`) seguem **abertos**; a ADR 0017, **aceita** na T175 sem autorizar implementação; e as observações não bloqueantes O-1 (a linha 9 do corpo da PR diz "mesmo hash", exato só até `fca0fe7`), O-2 (a célula "Reabre ou depende de" do `DP-FLX-21` cita a T146 sem o qualificador "ainda não integrada"), O-3 (quebra de linha curta na ADR) e O-4 ("proposta aprovada" × "fundação visual aprovada" para a T146). Pendências da T174: as observações não bloqueantes da revisão final O-1 (a justificativa da faixa 6 diz que `-18` vem antes de `-22` pela consideração 3, quando a ordem se sustenta pela consideração 5), O-2 (o parágrafo de portões externos lista `-14` entre as fichas de RH + Jurídico, quando o insumo da tabela é o Nível 2 da Etapa 2) e O-3 (a lista de fontes diz "que as fichas citam" e inclui a ADR 0004, citada só na tabela da seção 3); e o erro de redação "aliquotas de aprovacao" na mensagem do commit `54143b4`, preservado no squash.

## Estados do processo admissional e Nova admissão — T176 (integrada)

| Tarefa | Estado                                                                     | Resultado principal                                                                                                                                            |
| ------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T176   | **Integrada** (PR #168, squash `58fd37ccc72d12cf21c9739ed6395c6a302bb1ef`) | Documento de decisão do `DP-FLX-04`, sem escolher alternativa, e a primeira página da trilha acelerada: Nova admissão em página própria, com o contrato atual. |

**A T175 foi integrada** em `main` pela PR #167, squash `3a9ed3b21bbb4254f33750a705edbad89a8a642b`, com a CI de
push 3/3 verde em Node 24. A ADR 0017 está **aceita** e o `DP-FLX-01`
**resolvido**; na data da integração, seguiam **abertos** os 13 conflitos com
decisões fechadas (8 firmes e 5 condicionais) e os 21 gates `DP-FLX-02` a
`DP-FLX-22`. O aceite não autoriza implementação.

**Escopo da T176 na abertura:** entrega exclusivamente documental. Prepara a decisão do
`DP-FLX-04` (estados e transições do processo admissional), com alternativas,
efeitos e compatibilidade com a admissão atômica de hoje, e termina com uma
pergunta decisória e uma recomendação técnica identificada como análise. Não
resolve o `DP-FLX-04` nem outro gate.

### O que a T176 entregou

- O [documento de decisão](../docs/decisions/t176-decisao-dp-flx-04-estados-processo-admissional.md) do `DP-FLX-04`: separação entre processo admissional, admissão
  efetivada, vínculo efetivado e vínculo ativo; linha de base da admissão
  atômica de hoje; alternativas A, B e C de onde o processo vive, cada uma com
  estados, transições, cancelamento, devolução, responsabilidades, auditoria,
  efeitos sobre matrícula, vínculo, lotação e movimentação e compatibilidade com
  a admissão atômica; subalternativas de ativação, de quem opera e de correção
  pós-efetivação; o que fica proibido até a decisão; e a pergunta decisória.
- Verificação por script: 72 citações `caminho:linha` e 51 conferências de
  conteúdo.
- **Recomendação** (análise do documento, não decisão): `B; 2.ii; 3.i; 4.i`.
- **Nada foi decidido no documento:** o `DP-FLX-04` continua aberto e P1 a P4
  seguem sem resposta.

### Mudança de direção: trilha acelerada (2026-10-20)

A proprietária autorizou a trilha acelerada de admissão e a evolução dos
demais módulos, com entrega funcional visível sem liberar dados, regras ou
gates pendentes, e pôs a T176 como primeira entrega dela. Os commits
documentais já feitos ficaram, sem reescrever histórico.

- **`DP-FLX-21` resolvido** por autorização explícita da proprietária: cadastro
  longo e estruturado de admissão em página própria; modal só para consulta,
  confirmação, seleção curta e edição delimitada; substitui a direção anterior
  de modal só para esse tipo de cadastro e módulos equivalentes; não autoriza
  campo, regra, dado ou processo novo. Registrado na ADR 0017, no diagnóstico da
  T173 (seções 4 e 5), na decisão visual da T142 e no documento do `DP-FLX-04`.
- **Entregue:** a [página de Nova admissão](../apps/web/src/screens/pessoas/NovaAdmissaoScreen.tsx), fora de modal, para `rh` e `dp`, com destino na
  navegação e no Hub e a rota `#/pessoas/nova-admissao`, usando só o contrato
  atual de `POST /v1/colaboradores`. Validada no navegador, no ambiente
  sintético.
- **Transição:** o formulário em modal da tela de Colaboradores continua, por
  instrução da proprietária, até a página nova ser validada. É transitório.
- **Continuam abertos:** o `DP-FLX-04` e os outros 19 gates (`DP-FLX-02` a
  `DP-FLX-20` e `DP-FLX-22`); dos 13 conflitos, 12 seguem abertos e o conflito
  13 está resolvido por decisão posterior: `DP-FLX-21`, em 2026-10-20.
- **Correção pós-revisão (2026-10-20):** a revisão adversarial no head `e33bf6e`
  apontou que o Spec Kit mantinha os 13 conflitos como todos abertos, embora a
  decisão do `DP-FLX-21` já tivesse substituído a direção de modal que o conflito
  13 contesta. O conflito 13 passou a resolvido por decisão posterior: `DP-FLX-21`, em 2026-10-20, preservado no histórico;
  as contagens são 13 conflitos no total, 12 abertos e 1 resolvido (o conflito 13, resolvido por decisão posterior: `DP-FLX-21`, em 2026-10-20); 22 gates no total, com o `DP-FLX-01` e o `DP-FLX-21` resolvidos e 20 abertos. A T146 ganhou nota histórica, sem ser
  apresentada como integrada. Também: a rota recusada mantém a tela atual e devolve
  a URL a ela, com regressão para `master_tecnico`, `gestor` e `colaborador`; e
  ganharam teste a descrição do cartão no Hub, o texto "Nada foi salvo" do
  descarte e o contrato de CSS que impede o vão da confirmação.

**Fora de escopo:** API, schema, migration, contrato de admissão, RBAC,
auditoria, Docker, banco, seed, dependência e lockfile; entidade de processo
admissional, matrícula na efetivação, dado pessoal novo, múltiplos vínculos,
solicitação ou aprovação pelo gestor, alçadas e ativação automática; fonte
externa, Notion, dado real e referência de terceiros.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167. Pendências da T169: o processo de eliminação ou anonimização após 2 anos; as rotas de exportação e exclusão de contatos; a origem e a evidência da coleta; a validação visual em navegador; as observações N-2 (criação concorrente de contato que perde na unicidade responde 409 sem trilha), N-3 (`ON UPDATE CASCADE` nas FKs do evento de contato permite reescrita indireta) e N-4 (CHECK do evento mais frouxo que o serviço); e a docstring do serviço de contatos sobre `resourceId`. Pendências
da T171: o aviso `[DEP0190]` do Node 24 no orquestrador da demonstração, no Windows (`shell: true` com argumentos), só aviso; e as observações O-1 (a CLI fina do `prisma generate` não tem teste próprio), O-2 (caminho inválido sem teste explícito) e O-3 (efeitos leves nos testes). Pendências da T172: as observações não bloqueantes O-1 (descarte protegido sem exercício no navegador), O-2 (contrato de CSS lido por regex), O-3 (banco sintético local alterado na validação), O-4 (outros quatro usos de `colaboradores-screen__aviso-texto` na mesma tela, não medidos) e O-5 (`openDeliveries.pullRequest` nulo com PR aberta), e as de redação O-a a O-c. Pendências da T173: dos 13 conflitos com decisões fechadas (8 firmes e 5 condicionais), **12 seguem abertos** e o conflito 13 está resolvido por decisão posterior: `DP-FLX-21`, em 2026-10-20; dos 22 gates, o `DP-FLX-01` foi **resolvido** na T175 e o `DP-FLX-21` na T176, e os 20 restantes (`DP-FLX-02` a `DP-FLX-20` e `DP-FLX-22`) seguem **abertos**; a ADR 0017, **aceita** na T175 sem autorizar implementação; e as observações não bloqueantes O-1 (a linha 9 do corpo da PR diz "mesmo hash", exato só até `fca0fe7`), O-2 (a célula "Reabre ou depende de" do `DP-FLX-21` cita a T146 sem o qualificador "ainda não integrada"), O-3 (quebra de linha curta na ADR) e O-4 ("proposta aprovada" × "fundação visual aprovada" para a T146). Pendências da T174: as observações não bloqueantes da revisão final O-1 (a justificativa da faixa 6 diz que `-18` vem antes de `-22` pela consideração 3, quando a ordem se sustenta pela consideração 5), O-2 (o parágrafo de portões externos lista `-14` entre as fichas de RH + Jurídico, quando o insumo da tabela é o Nível 2 da Etapa 2) e O-3 (a lista de fontes diz "que as fichas citam" e inclui a ADR 0004, citada só na tabela da seção 3); e o erro de redação "aliquotas de aprovacao" na mensagem do commit `54143b4`, preservado no squash. Pendências da T175: as observações não bloqueantes da revisão final O-1 (o item do `DP-FLX-06` na nota de aceite não cita a questão do contato "telefone ou e-mail" frente aos três campos da T169), O-2 (dado sindical sem classe própria na ADR 0016, agrupado com os sensíveis ou restritos só pela ressalva de RH + Jurídico) e O-3 (a CI rodou Node 24 em dois patches, `v24.21.0` e `v24.22.0`, porque o `.nvmrc` fixa só a versão principal).

## Cadastro de colaborador, Módulo 1 — T177 (integrada)

| Tarefa | Estado                                                                     | Resultado principal                                                                                          |
| ------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| T177   | **Integrada** (PR #169, squash `0f573765463b7b6af3ee40a41c4f32636b0151fa`) | Módulo 1 do cadastro na página de Nova admissão: Dados pessoais, Endereço e Contatos, com persistência real. |

**A T176 foi integrada** em `main` pela PR #168, squash `58fd37ccc72d12cf21c9739ed6395c6a302bb1ef`, com a CI de
push 3/3 verde em Node 24: a página própria de Nova admissão e a decisão do
`DP-FLX-21`. Na data da integração: 13 conflitos, 12 abertos e 1 resolvido; 22
gates, `DP-FLX-01` e `DP-FLX-21` resolvidos e 20 abertos.

**Mudança de direção da proprietária (2026-10-20):** o cadastro de colaborador
passa a ser implementado módulo por módulo, com entregas funcionais, e todo
campo ou grupo das referências visuais deve ser rastreado e atendido.

**Escopo da T177:** implementação real do Módulo 1 — Dados pessoais, Endereço e
integração dos Contatos já aprovados — na página de Nova admissão, com
persistência, API, permissões, auditoria, validação, testes e demonstração. A
ficha de tratamento dos dados pessoais e do endereço foi redigida nesta PR, e o
merge dependia da aprovação da proprietária — dada em 2026-10-20.

### O que a T177 entregou

- **Módulo 1 funcional** na página de Nova admissão, nos blocos dos prints:
  dados pessoais básicos, endereço e os contatos da T169, gravados na mesma
  transação da admissão, com leitura posterior na ficha do colaborador.
- **Persistência e governança:** migration com dois agregados próprios por
  colaborador e empresa, trilha append-only sem valores, CHECKs, gatilhos de
  vínculo; autorização para `rh` e `dp` na empresa ativa e para o
  `master_tecnico` em qualquer empresa (com empresa ativa, só nela), por decisão
  da proprietária (Emenda 2 da ADR 0012); rotas próprias de leitura e edição.
- **Obrigatoriedade:** nome completo, data de nascimento, e-mail pessoal,
  celular e telefone são obrigatórios na admissão, no contrato, na tela e, para
  a data, no banco; os demais campos são opcionais, campo a campo. (**Regra
  substituída** na T179 em 2026-10-21: e-mail pessoal, celular e telefone
  opcionais.) O formulário
  transitório em modal da T176 foi aposentado.
- **Validação no navegador** com dados sintéticos: criação completa,
  obrigatoriedade, erros, rollback atômico real, leitura posterior, RH, DP,
  `master_tecnico`, troca de empresa e negação aos demais perfis.
- **Ficha e Emenda 5 da ADR 0007 aprovadas** pela proprietária em
  2026-10-20, com decisão substitutiva de retenção: sem exclusão nem
  anonimização automática após o desligamento; uso operacional bloqueado, com
  histórico e auditoria preservados. A ficha de Contatos da T169 foi alinhada
  à mesma regra; o sistema guarda só o valor vigente e os metadados de
  auditoria. O bloqueio após o desligamento tem teste de API.
- **Pendências próprias:** o alcance do "acessa tudo" do `master_tecnico` nos
  demais recursos (Emenda 2 da ADR 0012, registro próprio); edição de dados
  pessoais e endereço só pela API, sem tela; endereço gravado só com o país
  sugerido quando o bloco não é tocado. A ADR 0016 recebeu nota de
  convergência da T177.
- **Recorte:** nome social, gênero e os demais grupos dos prints estão na matriz
  de cobertura da PR, cada um com destino; fuso horário, como decisão pendente.

**Fora de escopo:** CPF, documentos, dados bancários, dependentes, saúde,
múltiplos vínculos, alçadas e fluxo de aprovação.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167. Pendências da T169: o processo de eliminação ou anonimização após 2 anos — **superado** em 2026-10-20, retenção alinhada sem eliminação automática; as rotas de exportação e exclusão de contatos; a origem e a evidência da coleta; a validação visual em navegador; as observações N-2 (criação concorrente de contato que perde na unicidade responde 409 sem trilha), N-3 (`ON UPDATE CASCADE` nas FKs do evento de contato permite reescrita indireta) e N-4 (CHECK do evento mais frouxo que o serviço); e a docstring do serviço de contatos sobre `resourceId`. Pendências
da T171: o aviso `[DEP0190]` do Node 24 no orquestrador da demonstração, no Windows (`shell: true` com argumentos), só aviso; e as observações O-1 (a CLI fina do `prisma generate` não tem teste próprio), O-2 (caminho inválido sem teste explícito) e O-3 (efeitos leves nos testes). Pendências da T172: as observações não bloqueantes O-1 (descarte protegido sem exercício no navegador), O-2 (contrato de CSS lido por regex), O-3 (banco sintético local alterado na validação), O-4 (outros quatro usos de `colaboradores-screen__aviso-texto` na mesma tela, não medidos) e O-5 (`openDeliveries.pullRequest` nulo com PR aberta), e as de redação O-a a O-c. Pendências da T173: dos 13 conflitos com decisões fechadas (8 firmes e 5 condicionais), **12 seguem abertos** e o conflito 13 está resolvido por decisão posterior: `DP-FLX-21`, em 2026-10-20; dos 22 gates, o `DP-FLX-01` foi **resolvido** na T175 e o `DP-FLX-21` na T176, e os 20 restantes (`DP-FLX-02` a `DP-FLX-20` e `DP-FLX-22`) seguem **abertos**; a ADR 0017, **aceita** na T175 sem autorizar implementação; e as observações não bloqueantes O-1 (a linha 9 do corpo da PR diz "mesmo hash", exato só até `fca0fe7`), O-2 (a célula "Reabre ou depende de" do `DP-FLX-21` cita a T146 sem o qualificador "ainda não integrada"), O-3 (quebra de linha curta na ADR) e O-4 ("proposta aprovada" × "fundação visual aprovada" para a T146). Pendências da T174: as observações não bloqueantes da revisão final O-1 (a justificativa da faixa 6 diz que `-18` vem antes de `-22` pela consideração 3, quando a ordem se sustenta pela consideração 5), O-2 (o parágrafo de portões externos lista `-14` entre as fichas de RH + Jurídico, quando o insumo da tabela é o Nível 2 da Etapa 2) e O-3 (a lista de fontes diz "que as fichas citam" e inclui a ADR 0004, citada só na tabela da seção 3); e o erro de redação "aliquotas de aprovacao" na mensagem do commit `54143b4`, preservado no squash. Pendências da T175: as observações não bloqueantes da revisão final O-1 (o item do `DP-FLX-06` na nota de aceite não cita a questão do contato "telefone ou e-mail" frente aos três campos da T169), O-2 (dado sindical sem classe própria na ADR 0016, agrupado com os sensíveis ou restritos só pela ressalva de RH + Jurídico) e O-3 (a CI rodou Node 24 em dois patches, `v24.21.0` e `v24.22.0`, porque o `.nvmrc` fixa só a versão principal). Pendências da T176: o formulário de admissão em modal da tela de Colaboradores, mantido como **transitório** até a página própria ser validada — **aposentado na T177**, quando a admissão passou a exigir data de nascimento e contatos (exigência de contatos **substituída** na T179 em 2026-10-21: contatos opcionais); as observações não bloqueantes da revisão final O-1 (na seção 4 do diagnóstico da T173, a frase "O texto a seguir é o original" da nota da T175 ficou antes da nota da T176) e O-2 (o Status da ADR 0017 não cita a nota de decisão do `DP-FLX-21`); e as documentadas N-4 (em desenvolvimento, abrir a página direto pela URL pode acrescentar uma entrada ao histórico) e N-6 (o efeito de abertura da ficha em `ColaboradoresScreen` suprime `react-hooks/exhaustive-deps`).

## Gestão de Pessoas → Colaboradores — T178 (integrada)

| Tarefa | Estado        | Resultado principal                                                                                                              |
| ------ | ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| T178   | **Integrada** | "Gestão de Pessoas → Colaboradores" como porta principal: listagem da empresa ativa, busca, contadores e acesso à Nova admissão. |

**A T177 foi integrada** em `main` pela PR #169, squash `0f573765463b7b6af3ee40a41c4f32636b0151fa`, com a CI de
push 3/3 verde em Node 24 (602 E2E e 1022 unitários): o Módulo 1 do cadastro —
dados pessoais, endereço e contatos na admissão —, a ficha de tratamento e a
Emenda 5 da ADR 0007 aprovadas, a retenção sem eliminação automática (com a ficha
de Contatos alinhada) e o `master_tecnico` em dados pessoais e endereço (Emenda 2
da ADR 0012). Contagens preservadas: 13 conflitos, 12 abertos e 1 resolvido; 22
gates, `DP-FLX-01` e `DP-FLX-21` resolvidos e 20 abertos.

**Escopo da T178:** implementação real de "Gestão de Pessoas → Colaboradores"
como porta principal — rota própria, listagem da empresa ativa com dados reais,
estado vazio, busca por nome e matrícula, contadores de ativos e inativos, nome,
matrícula, situação e data de admissão, abertura da ficha e da Nova admissão em
página própria, com retorno consistente. RBAC preservado; empresa só da sessão.

### O que a T178 entregou

"Gestão de Pessoas → Colaboradores" como porta principal: grupo "Gestão de Pessoas" na barra lateral, com "Colaboradores" (destino `pessoas`) em rota própria `#/pessoas/colaboradores`, que abre direto ao recarregar; "Nova admissão" como subpágina (sai da barra lateral, "Colaboradores" fica marcado enquanto ela está aberta), aberta pela ação da listagem, com trilha "Gestão de Pessoas › Colaboradores › Nova admissão" e retorno consistente (cancelar, "Voltar para Colaboradores", trilha e "voltar" do navegador); listagem real da empresa ativa com nome, matrícula do vínculo principal (+N vínculos), situação NA EMPRESA ATIVA, data de admissão e "Abrir ficha"; busca por nome ou matrícula (só vínculos da empresa ativa; curingas escapados); contadores reais de ativos e inativos do escopo inteiro; estados vazios distintos; admitido aparece ao voltar. API: `GET /v1/colaboradores` com `busca`, `contadores` e projeção fechada com `vinculos`; filtro e situação por empresa ativa (corrige o resíduo de uma empresa na outra: a situação materializada é global). ViaCEP: rota interna `GET /v1/cep/:cep` (só `rh`/`dp`), adaptador isolado, só o CEP sai, timeout de 3 s, limite de 30 consultas por usuário em 10 min, log técnico sem valores, nada persistido; na Nova admissão, "Buscar CEP" e consulta ao sair do campo, preenchendo só campos vazios, com substituição por ação explícita e cadastro manual como alternativa. Página de Nova admissão reorganizada em grade (e-mail pessoal em Dados pessoais, mesma fonte dos contatos), com campos alinhados. Log geral de requisições sem valores (revisão adversarial, bloqueio B1): a URL deixou de ser gravada — só método, padrão da rota, status, duração e `requestId` —, então nem o CEP de `/v1/cep/:cep` nem a `busca` por nome ou matrícula entram no log; negações de autorização seguem gravando `authorization_denied`, sem CEP, endereço, busca ou caminho.

**Decisão da proprietária (2026-10-20):** ViaCEP autorizado para preenchimento
assistido de endereço, só CEP brasileiro, campos editáveis e cadastro manual como
alternativa ([decisão](../docs/decisions/t178-viacep-preenchimento-assistido.md)).

**Prévia:** a pedido da proprietária, `http://127.0.0.1:5173` mostra a branch da
T178 ao vivo, não a `main`.

**Fora de escopo:** documentos, CPF, salário, dependentes, saúde, dados
bancários, outras integrações externas, cargo e departamento não resolvidos pelos
dados existentes; promoção, merge e a T179.

**Dívidas preservadas:** R-3 (T162), R-3 da revisão da T164, S2 (T161), R1 a R3 (T160), L3, S-1 a S-4 (T158), R-A a R-C (T157), o registro `teste michell`, a decisão `DP-29` (se `outro_controlado` vale para admissão) e a limitação de validação em navegador da T167. Pendências da T169: o processo de eliminação ou anonimização após 2 anos — **superado** em 2026-10-20, retenção alinhada sem eliminação automática; as rotas de exportação e exclusão de contatos; a origem e a evidência da coleta; a validação visual em navegador; as observações N-2 (criação concorrente de contato que perde na unicidade responde 409 sem trilha), N-3 (`ON UPDATE CASCADE` nas FKs do evento de contato permite reescrita indireta) e N-4 (CHECK do evento mais frouxo que o serviço); e a docstring do serviço de contatos sobre `resourceId`. Pendências
da T171: o aviso `[DEP0190]` do Node 24 no orquestrador da demonstração, no Windows (`shell: true` com argumentos), só aviso; e as observações O-1 (a CLI fina do `prisma generate` não tem teste próprio), O-2 (caminho inválido sem teste explícito) e O-3 (efeitos leves nos testes). Pendências da T172: as observações não bloqueantes O-1 (descarte protegido sem exercício no navegador), O-2 (contrato de CSS lido por regex), O-3 (banco sintético local alterado na validação), O-4 (outros quatro usos de `colaboradores-screen__aviso-texto` na mesma tela, não medidos) e O-5 (`openDeliveries.pullRequest` nulo com PR aberta), e as de redação O-a a O-c. Pendências da T173: dos 13 conflitos com decisões fechadas (8 firmes e 5 condicionais), **12 seguem abertos** e o conflito 13 está resolvido por decisão posterior: `DP-FLX-21`, em 2026-10-20; dos 22 gates, o `DP-FLX-01` foi **resolvido** na T175 e o `DP-FLX-21` na T176, e os 20 restantes (`DP-FLX-02` a `DP-FLX-20` e `DP-FLX-22`) seguem **abertos**; a ADR 0017, **aceita** na T175 sem autorizar implementação; e as observações não bloqueantes O-1 (a linha 9 do corpo da PR diz "mesmo hash", exato só até `fca0fe7`), O-2 (a célula "Reabre ou depende de" do `DP-FLX-21` cita a T146 sem o qualificador "ainda não integrada"), O-3 (quebra de linha curta na ADR) e O-4 ("proposta aprovada" × "fundação visual aprovada" para a T146). Pendências da T174: as observações não bloqueantes da revisão final O-1 (a justificativa da faixa 6 diz que `-18` vem antes de `-22` pela consideração 3, quando a ordem se sustenta pela consideração 5), O-2 (o parágrafo de portões externos lista `-14` entre as fichas de RH + Jurídico, quando o insumo da tabela é o Nível 2 da Etapa 2) e O-3 (a lista de fontes diz "que as fichas citam" e inclui a ADR 0004, citada só na tabela da seção 3); e o erro de redação "aliquotas de aprovacao" na mensagem do commit `54143b4`, preservado no squash. Pendências da T175: as observações não bloqueantes da revisão final O-1 (o item do `DP-FLX-06` na nota de aceite não cita a questão do contato "telefone ou e-mail" frente aos três campos da T169), O-2 (dado sindical sem classe própria na ADR 0016, agrupado com os sensíveis ou restritos só pela ressalva de RH + Jurídico) e O-3 (a CI rodou Node 24 em dois patches, `v24.21.0` e `v24.22.0`, porque o `.nvmrc` fixa só a versão principal). Pendências da T176: o formulário de admissão em modal da tela de Colaboradores, mantido como **transitório** até a página própria ser validada — **aposentado na T177**, quando a admissão passou a exigir data de nascimento e contatos (exigência de contatos **substituída** na T179 em 2026-10-21: contatos opcionais); as observações não bloqueantes da revisão final O-1 (na seção 4 do diagnóstico da T173, a frase "O texto a seguir é o original" da nota da T175 ficou antes da nota da T176) e O-2 (o Status da ADR 0017 não cita a nota de decisão do `DP-FLX-21`); e as documentadas N-4 (em desenvolvimento, abrir a página direto pela URL pode acrescentar uma entrada ao histórico) e N-6 (o efeito de abertura da ficha em `ColaboradoresScreen` suprime `react-hooks/exhaustive-deps`). Pendências da T177: o **alcance** do "acessa tudo" do `master_tecnico` nos demais recursos (admissão, vínculo, movimentação, ponto, documentos, folha, exportação), para registro próprio; a edição de dados pessoais e endereço só pela API, sem tela; o endereço gravado só com o país sugerido quando o bloco não é tocado; e as observações não bloqueantes da revisão final O-1 (`.specify/tasks.md`, perto da linha 2226, pode ser lido como "Emenda 2 = contatos"), O-2 (ADR 0016, linhas 616-617, ainda diz que `DP-ADM-02` a `-18` continuam todas pendentes), O-3 (12 E2E antigos de dados pessoais dependem da ordem e falham com `--randomize`) e O-4 (linha longa no comentário de `permission.types.ts`). Pendências próprias da T178: cargo, departamento e banco de horas fora da listagem (a lotação ainda não é resolvida nela); as abas internas de Colaboradores (horário, histórico...) não têm rota própria; `GET /v1/colaboradores/:id` e a resposta do `PATCH` ainda trazem a situação materializada (global) — a tela usa a da listagem; a ficha mostra "Salvar nome" e a edição de contatos também ao `master_tecnico`, que o servidor recusa (anterior à T178); o limite de consultas de CEP vive em memória por instância; os demais itens do menu de referência (filiais, departamentos, férias, registros, feedbacks, checklists, aniversariantes, saúde, motivos de demissão, unidades, métricas) não estão em Gestão de Pessoas; e, por pedido da proprietária em 2026-10-20, a prévia em `http://127.0.0.1:5173` passou a mostrar a branch da T178 ao vivo, não a `main`.

**Integração:** A T178 foi integrada em `main` pela PR #170, squash `27b4415696560c937a0f22df15d1a882ed5f5c46`, com a CI da `main` 3/3 verde em Node 24 (647 E2E e 1049 unitários; run 39610634615, disparada manualmente porque o GitHub não criou a run de push do merge): "Gestão de Pessoas → Colaboradores" como porta principal, ViaCEP para preenchimento assistido e log geral de requisições sem valores. Branch `codex/t178-colaboradores-porta-principal` preservada.

## Confirmação da Nova admissão e duplicidade — T179 (integrada)

| Tarefa | Estado                                                                     | Resultado principal                                                                                    |
| ------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| T179   | **Integrada (PR #171, squash `60ce990bc6a04bee542b93d494d00d6f48bf8c19`)** | Confirmação antes de gravar, idempotência, erros por campo, e-mail único na empresa e telefones `+55`. |

**Escopo da T179:** validação local e modal acessível de confirmação na Nova
admissão; idempotência do envio; conflitos por campo sem valores (matrícula e
e-mail pessoal único na empresa); Departamento, Cargo e Unidade obrigatórios só
na Nova admissão (**regra substituída** em 2026-10-21: Unidade opcional); máscaras acessíveis de CEP e telefone; normalização no
servidor (CEP brasileiro em 8 dígitos, telefone em `+55` + DDD + número) e
migration que converte telefones e CEPs já gravados só quando a forma é
inequívoca, com relação técnica de revisão sem valores.

**Decisões da proprietária (2026-10-21):** [decisão](../docs/decisions/t179-confirmacao-admissao-duplicidade-telefones.md), com
emendas nas ADRs 0016 (`DP-ADM-15` resolvido, `DP-ADM-05` parcial, `DP-ADM-19`
aberto) e 0017, nas fichas de Contatos e de dados pessoais e endereço, na
reconciliação RH/DP (`DP-FLX-22` não aplicável só quanto ao fuso) e na Baseline
V1 da Fatia 2 (`DP-28` só na admissão). Contagens: 13 conflitos, 12 abertos e 1
resolvido; 22 gates, com o `DP-FLX-01`, o `DP-FLX-21` e o `DP-FLX-22`
resolvidos e 19 abertos.

### O que a T179 entregou

Confirmação segura da Nova admissão: validação local antes de abrir a confirmação, com foco no primeiro campo inválido; modal acessível "Confirmar cadastro de colaborador?" com resumo de empresa ativa, nome, matrícula, tipo de vínculo, data de admissão e lotação (nunca contatos, endereço ou nascimento); "Voltar e revisar" preserva tudo; só "Confirmar cadastro" envia, sem duplo envio, com "Cadastrando…". Idempotência do envio (`Idempotency-Key`, tabela `idempotencia_admissao` sem dado pessoal; reenvio devolve a mesma admissão com `Idempotent-Replayed: true`; mesma chave com conteúdo diferente é 422 `idempotencia_conteudo_divergente`; envios simultâneos resolvidos no banco). Conflitos por campo sem valor (409 com `erros`: matrícula e e-mail pessoal na admissão, e-mail pessoal na edição de contatos), com resumo seguro, campos marcados e foco no primeiro. E-mail pessoal único na mesma empresa por índice do banco. Lotação em seletores `CÓDIGO — Nome`: Departamento e Cargo obrigatórios só na Nova admissão (a Unidade, obrigatória na primeira entrega, passou a opcional — regra substituída na T179 em 2026-10-21); empresa sem Departamento ou Cargo não envia, com orientação ao RH (Estrutura) ou ao DP (pedir ao RH). Telefone só brasileiro, gravado em `+55` + DDD + número; CEP brasileiro em 8 dígitos; máscaras acessíveis e progressivas de CEP e telefone na Nova admissão e na edição de contatos. Migration `20261021120000_confirmacao_admissao_normalizacao`: para com e-mail já repetido na empresa (só a contagem), converte telefones e CEPs só quando inequívocos e lista o resto em `revisao_normalizacao_cadastro`, sem valores. Testes: API unitários, E2E (suíte nova da confirmação e prova da migration sobre dados já gravados; log ligado sem valores) e web. **Estado atual da obrigatoriedade:** obrigatórios nome completo, data de nascimento, Departamento, Cargo, data de admissão e tipo de vínculo; opcionais matrícula, Unidade, e-mail pessoal, contatos (celular e telefone) e endereço, com formato conferido quando informados; matrícula ausente, `null`, vazia ou só com espaços não é conferida nem gera conflito. Sexo em opções fechadas no cliente e no servidor, "Não informado" na ficha quando sem seleção. Admissão sem contatos não cria registro; remover todos os contatos pela edição deixa o registro **inativo** (sem valor, preservado para a trilha, sem exclusão física; migration `20261022120000_contato_colaborador_inativo`), e a ficha e a tela de sucesso mostram o estado único "Nenhum contato registrado". Máscaras: inserção excedente de telefone ou CEP (tecla, colagem, arrastar, sugestão de teclado, ditado) é recusada com aviso acessível, sem reinterpretar DDD 55 como país nem cortar dígitos. Telefone com texto (ramal, extensão, rótulos) é recusado como formato; telefone legado, gravado antes da forma `+55` atual, aparece exatamente como gravado e não é reenviado nem regravado ao salvar outro campo (no `PUT` de contatos, campo ausente mantém o valor gravado). Resposta 5xx (inclusive 500) e falta de resposta são envio incerto (decisão da proprietária de 2026-10-22): a tela não afirma que nada foi salvo, preserva o formulário, orienta a conferir Colaboradores antes de tentar de novo e reconfirma com a mesma chave de idempotência. Sessão expirada (401 ou renovação do token por sessão vencida) não é envio incerto: o formulário fica e a tela orienta entrar de novo. O 403 do CSRF (`csrf_invalido`) chega com sessão válida e token da aba desatualizado: a tela descarta o token local e mostra "Esta página ficou desatualizada…", e confirmar de novo reenvia o mesmo pedido. Depois de um envio incerto, nenhuma falha seguinte afirma que o cadastro não foi gravado. `+` sobre número nacional é recusado (DDD 55 nunca vira país); CEP com letras é recusado. Salvamentos de contatos se serializam (`FOR NO KEY UPDATE`) e leituras se ordenam com eles (`FOR SHARE`).

**Obrigatoriedade do cadastro:** (decisão da proprietária de 2026-10-21, [t179-obrigatoriedade-cadastro-colaborador.md](../docs/decisions/t179-obrigatoriedade-cadastro-colaborador.md)): obrigatórios nome completo, data de nascimento, Departamento, Cargo, data de admissão e tipo de vínculo (este, até tarefa própria); opcionais e-mail pessoal (único na empresa quando informado), Sexo em opções fechadas (Feminino, Masculino, Intersexo, Não informar), matrícula (única na empresa quando informada), Unidade, endereço inteiro (inclusive CEP) e contatos; gênero obrigatório quando o `DP-ADM-09` liberar e CPF obrigatório só quando o módulo de documentos e a sua ficha forem autorizados, sem implementar agora. Migration `20261021140000_obrigatoriedade_cadastro_colaborador` só retira o NOT NULL da matrícula e dos três contatos.

Pendências próprias da T179: a chave de idempotência é opcional na API (a tela sempre a envia); os registros de idempotência não têm expiração nem limpeza (retenção dos registros técnicos a decidir); a relação técnica de revisão não tem tela, só consulta técnica; o reenvio de uma admissão já editada depois (nome, contato) é recusado como conteúdo divergente, de propósito; telefone estrangeiro e os modais rápidos de Departamento, Cargo e Unidade ficam para módulos próprios; na prévia, a API roda de build único, sem watch.

**Fora de escopo:** CPF, documentos, dados bancários, dependentes, salário,
ponto, adicionais trabalhistas, horário, fuso, cargo completo, modais rápidos de
referências, telefone estrangeiro, capacidade nova para o DP, promoção, merge e
a T180.

**Prévia:** `http://127.0.0.1:5173` mostra a branch da T179 ao vivo, identificada
como desenvolvimento da T179, não a `main`.

## Cadastro rápido de referências na Nova admissão — T180 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                             |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| T180   | **Integrada** (PR #173, squash `cf04afc`) | RH cadastra Departamento, Cargo e Unidade em modais na Nova admissão, sem perder o que digitou. |

**Escopo da T180:** botão "+" ao lado dos seletores de Departamento, Cargo e
Unidade, só para RH; modal curto e acessível para cada referência, só com
código e nome (os campos mínimos do contrato atual); empresa sempre da sessão,
conferida pelo servidor; erro no campo sem fechar o modal; seletor atualizado e
referência nova selecionada sem recarregar a página. Obrigatoriedade,
permissões, auditoria e contrato inalterados; sem migration.

**Decisão da proprietária (2026-10-23):** [decisão](../docs/decisions/t180-referencias-rapidas-nova-admissao.md).

**Fora de escopo:** documentos, CPF, dados bancários, dependentes, saúde,
gênero, foto, raça/etnia, dados trabalhistas detalhados, horário e fuso,
telefone estrangeiro, importação em massa, cadastro rápido de Área, Equipe e
Centro de custo, promoção e merge.

**Revisão adversarial (2026-10-23):** corrigida a corrida em que uma recarga
lenta do seletor, lida antes de uma criação, chegava depois dela e tirava a
referência nova da lista: a resposta obsoleta é descartada e a referência
escolhida nunca sai do seletor, então a confirmação mostra o que a admissão
envia. A mensagem do envio incerto só diz que a lista foi atualizada depois
que isso acontece. O E2E confere a trilha `authorization_denied` das recusas
403 e 404 e que o 409 não devolve o código.

## Edição da ficha do colaborador — T181 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                          |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| T181   | **Integrada** (PR #174, squash `b6442f3`) | RH e DP completam e atualizam, pela ficha, dados pessoais, endereço e contatos já aprovados. |

**Escopo da T181:** na ficha de Gestão de Pessoas › Colaboradores, edição por
seção, com Salvar e Cancelar, dos dados pessoais complementares já existentes,
do endereço (CEP assistido só pelo servidor, com alternativa manual) e dos
contatos (regras da T179); só na empresa ativa; leitura segura para quem não
tem permissão; auditoria existente, só com nomes de campos; falhas sem perder
o digitado e sem afirmar gravação incerta. Sem schema, migration, seed,
Docker, dependência ou lockfile novos.

**Decisão da proprietária (2026-10-23):** [decisão](../docs/decisions/t181-edicao-ficha-colaborador.md).

**Decisões complementares (2026-10-23):** edição da ficha só por RH e DP (o
`master_tecnico` lê e não edita, recusado pelo servidor); sexo legado
preservado ao salvar outro campo e alterado só por escolha deliberada de uma
opção da lista atual.

**Fora de escopo:** CPF, RG, CNH, CTPS, PIS, documentos, dados bancários,
dependentes, filhos, camisa, saúde, dados sindicais, foto, raça/etnia, gênero,
deficiência, dados contratuais detalhados, fuso, telefone estrangeiro,
importação; nome (fora a correção já existente), matrícula, tipo de vínculo,
lotação, situação e datas da admissão; promoção e merge.

## Catálogo de Jornadas de trabalho — T182 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                     |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------- |
| T182   | **Integrada** (PR #175, squash `3879656`) | RH e DP mantêm, em Estrutura, as jornadas de trabalho da empresa ativa. |

**Escopo da T182:** tela própria em Estrutura › Jornadas de trabalho, com
lista da empresa ativa, busca, estado vazio e status; RH cria, edita e inativa;
DP só consulta; código (único na empresa, por migration aditiva), nome e os
dias e horários que o contrato já tem; nome e código editáveis, dias e
horários imutáveis (T038) — para mudar, nova jornada a partir da existente e
inativação da antiga; inativação lógica; empresa da sessão; auditoria
existente.

**Decisão da proprietária (2026-10-23):** [decisão](../docs/decisions/t182-jornadas-trabalho.md).
Fuso horário não faz parte do produto.

**Fora de escopo:** associação da jornada ao colaborador, banco de horas,
escala, adicional noturno, folha, compensação, feriado, ponto, geolocalização,
fuso horário, salário, contrato, CPF, documentos, dados bancários,
dependentes, saúde, promoção e merge.

## Jornada de trabalho do colaborador — T183 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                 |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------- |
| T183   | **Integrada** (PR #176, squash `0773156`) | O RH associa uma jornada ao colaborador, com vigência e histórico; o DP a consulta. |

**Escopo da T183:** RH atribui, troca e encerra a jornada vigente do
colaborador na empresa ativa; DP consulta a jornada e o histórico; a ficha
mostra a jornada atual e as vigências; a Nova admissão aceita uma jornada
existente, opcional; só jornadas ativas para vínculo novo. Sem migration: o
`vinculo_horario` (T037/T038) já guarda a vigência e impede sobreposição no
banco.

**Decisão:** [decisão](../docs/decisions/t183-jornada-colaborador.md).

**Fora de escopo:** ponto, batida, banco de horas, cálculo de jornada,
escala, folga, feriado, adicional noturno, compensação, folha,
geolocalização, fuso horário, salário, contrato detalhado, CPF, documentos,
dados bancários, dependentes, saúde, dados pessoais novos, permissões além de
RH editar e DP consultar, promoção e merge.

## Cargo e Departamento na listagem de Colaboradores — T184 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                          |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| T184   | **Integrada** (PR #177, squash `398c70a`) | A listagem de Colaboradores mostra Cargo e Departamento da lotação vigente na empresa ativa. |

**Escopo da T184:** colunas Cargo e Departamento na listagem de Pessoas ›
Colaboradores, da lotação vigente (alocação organizacional aberta) do vínculo
principal na empresa ativa; vínculo previsto ou encerrado mostra "Sem lotação
vigente". Busca, contadores, estados vazios, ficha, troca de empresa e rota
direta seguem funcionando. Sem permissão nova, sem migration.

**Decisão da proprietária (2026-10-26):** [decisão](../docs/decisions/t184-colaboradores-cargo-departamento.md).

**Fora de escopo:** banco de horas, ponto, batidas, cálculos, escala, folha,
compensação, fuso horário, campos novos de cadastro, salário, contrato
detalhado, documentos, CPF, dados bancários, dependentes, saúde, edição pela
listagem, importação, exportação, envio de links, integrações externas,
promoção e merge.

## Jornada de trabalho na listagem de Colaboradores — T185 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                              |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------- |
| T185   | **Integrada** (PR #178, squash `2f5b1cc`) | A listagem de Colaboradores mostra a jornada vigente do vínculo principal ativo. |

**Escopo da T185:** coluna "Jornada de trabalho" na listagem de Pessoas ›
Colaboradores, com código e nome da jornada vigente (T183) do colaborador na
empresa do vínculo principal ativo, pelo dia civil do navegador; previsto,
encerrado, sem jornada ou com vigência futura mostram "Sem jornada vigente";
jornada inativada com a indicação. Sem permissão nova, sem migration.

**Decisão da proprietária (2026-10-26):** [decisão](../docs/decisions/t185-colaboradores-jornada.md).

**Fora de escopo:** banco de horas, saldo, batidas, ponto, cálculo de horas,
escala, folha, adicional noturno, compensação, feriado, geolocalização, fuso
horário, campos novos de cadastro, salário, contrato detalhado, documentos,
CPF, dados bancários, dependentes, saúde, edição de jornada pela listagem,
importação, exportação, integrações externas, promoção e merge.

## Filtros de situação nos contadores de Colaboradores — T186 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                |
| ------ | ----------------------------------------- | ---------------------------------------------------------------------------------- |
| T186   | **Integrada** (PR #179, squash `d7ab172`) | Os contadores de Colaboradores viram filtros Todos, Ativos e Inativos da listagem. |

**Observação histórica (O1 da revisão da T186):** o E2E da listagem ainda não
cobre especificamente o filtro `situacaoVinculo`. A lacuna é anterior à T186 e
não foi corrigida nela.

**Escopo da T186:** filtros "Todos", "Ativos" e "Inativos" junto aos contadores
de Pessoas › Colaboradores, com a regra de situação por empresa da T178,
aplicados no servidor antes da paginação e combináveis com a busca; os
contadores seguem mostrando os totais da empresa ativa; estados vazios
distintos para empresa sem colaboradores, busca, filtro e busca com filtro.
Sem mudança de servidor, schema, migration nem RBAC.

**Decisão da proprietária (2026-10-26):** [decisão](../docs/decisions/t186-colaboradores-filtro-situacao.md).

**Fora de escopo:** banco de horas, ponto, jornadas, escala, folha,
compensação, fuso horário, admissão, desligamento, edição de situação, mudança
de vínculo, campos pessoais novos, salário, contrato detalhado, documentos,
CPF, dados bancários, dependentes, saúde, importação, exportação, integrações
externas, promoção e merge.

## Vida funcional na ficha do colaborador — T187 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                         |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| T187   | **Integrada** (PR #180, squash `00a94df`) | A ficha mostra, só para leitura, a lotação vigente e a linha do tempo do vínculo principal. |

**Observação de relatório:** a integração funcional da T187 está concluída
(CI de push 3/3 verde, run 40496328412); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T188.

**Escopo da T187:** opção A do [dossiê](../docs/decisions/t187-dossie-proxima-fatia-colaboradores.md), aprovada pela proprietária
em 2026-10-27: seção "Vida funcional" na ficha, somente leitura, com a lotação
vigente e todos os status da linha do tempo do vínculo principal, e atalho
para o Histórico funcional já no colaborador e no vínculo. Só os contratos de
alocações e linha do tempo, com as permissões existentes; sem mudança de API,
schema, migration, RBAC, auditoria, seed ou dependência.

**Fora de escopo:** qualquer escrita pela ficha (registrar, efetivar, cancelar,
retificar, transferir, mudar cargo, desligar), as opções B e C do dossiê, O1 da
T186, banco de horas, ponto, escala, folha, fuso horário, dados pessoais novos,
importação, exportação, integrações externas, promoção e merge.

## Abas operacionais de Pessoas sem o teto de 100 — T188 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                   |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| T188   | **Integrada** (PR #181, squash `9f9a986`) | Histórico funcional, Dados contratuais e Horário de trabalho escolhem qualquer colaborador por busca. |

**Observação de relatório:** a integração funcional da T188 está concluída
(CI de push 3/3 verde, run 40516941977); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T189. Seguem
abertas, como observações, O1, O2, O4, O5 e O6 da revisão.

**Escopo da T188:** opção A do [dossiê](../docs/decisions/t188-dossie-proxima-fatia-pessoas.md), aprovada pela proprietária
em 2026-10-27: busca por nome ou matrícula com resultados paginados pelo
servidor nas três abas, no lugar do seletor de uma página de 100; lista de
movimentações paginada; largura do Histórico funcional corrigida (pendência
T115). Só contratos existentes, com as permissões atuais; sem mudança de API,
schema, migration, RBAC, auditoria, seed ou dependência.

**Fora de escopo:** opções B e C, O1 da T186, catálogos acima de 100 itens, a
tabela de vínculos de horário, formulários e regras dos módulos, escrita ou
permissão nova, banco de horas, ponto, escala, folha, fuso horário, dados
pessoais novos, importação, exportação, integrações externas, promoção e
merge.

## Seletor de empresa ativa — T189 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                             |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| T189   | **Integrada** (PR #182, squash `bf9d87c`) | Empresa ativa no topo do menu lateral e no Hub, com troca segura para quem o servidor autoriza. |

**Observação de relatório:** a integração funcional da T189 está concluída
(CI de push 3/3 verde, run 40561605036); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T190. Seguem
abertas, como observações, N2, N3, N4 e N5 da revisão; a verificação definitiva
da empresa esperada no servidor continua como risco conhecido.

**Escopo da T189:** [decisão](../docs/decisions/t189-seletor-empresa-ativa.md) aprovada pela proprietária em
2026-10-27: componente único de empresa ativa no menu lateral e no Hub; troca
que mantém o módulo na tela inicial segura; confirmação diante de edição
pendente e bloqueio durante salvamento; aviso às outras abas e reconferência ao
foco. Só os contratos da T163, com as permissões atuais; sem mudança de API,
schema, migration, RBAC, auditoria, seed ou dependência.

**Fora de escopo:** CNPJ ou dado fiscal novo, "Adicionar empresa",
"Gerenciar empresas", concessão de empresa, retorno do `master_tecnico` ao
acesso global sem novo login, verificação definitiva no servidor, promoção e
merge.

## Filtros por Departamento e Cargo — T190 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                   |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| T190   | **Integrada** (PR #183, squash `e148a61`) | Colaboradores filtrados por Departamento e Cargo da lotação vigente; ordem estável das movimentações. |

**Observação de relatório:** a integração funcional da T190 está concluída
(CI de push 3/3 verde, run 40579253102); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T191. Seguem
abertos o limite de 100 itens dos catálogos dos filtros, a O1 da T188, a linha
do tempo sem desempate, a falha de catálogo sem região viva e os rótulos
repetidos do `master_tecnico` sem empresa ativa.

**Escopo da T190:** opção B do [dossiê](../docs/decisions/t190-dossie-proxima-fatia-pessoas.md), com o complemento da O2 da
T188, aprovada pela proprietária em 2026-10-27: filtros de Departamento e
Cargo na listagem pela lotação vigente (regra da T184), aplicados no banco
antes da paginação e combináveis com busca, situação e situação do vínculo;
contadores sobre a empresa inteira; seletor simples só com referências ativas;
E2E de `situacaoVinculo` (O1 da T186); `id` como desempate na ordem das
movimentações paginadas (O2 da T188). Sem schema, migration, RBAC, auditoria,
seed ou dependência.

**Fora de escopo:** transferência e mudança de cargo pela ficha, dados pessoais
novos, documentos, folha, ponto, banco de horas, fuso horário, promoção e
merge.

**Limite conhecido (pós-revisão da PR #183):** os catálogos ativos de
Departamento e Cargo dos filtros carregam no máximo 100 itens; acima desse
limite, opções podem não aparecer no seletor. O limite não está resolvido e
fica pendente de uma entrega própria.

## Horário de trabalho sem o teto de 100 — T191 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                  |
| ------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| T191   | **Integrada** (PR #184, squash `1a7daf4`) | Vínculos de jornada com o nome do próprio vínculo, paginados, com filtros por colaborador e jornada. |

**Observação de relatório:** a integração funcional da T191 está concluída
(CI de push 3/3 verde, run 40675583894); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T192. Seguem
abertos, como observações da revisão final: o foco do teclado se perde ao abrir, cancelar, escolher ou remover o
filtro de colaborador e ao paginar (com o anúncio da página recriado); a
falha do apoio (ativos e jornadas) esconde a tabela de vínculos, que não
depende dele; "Tentar novamente" repete a última página carregada, não a
pedida; lacunas pequenas de E2E (perfis negados só na lista, master com
empresa ativa fora do bloco); rótulos repetidos entre empresas para o
`master_tecnico` sem empresa ativa; o catálogo de jornadas numa página de
100 (filtro e formulário); a linha do tempo do vínculo sem desempate por
`id`; o limite de 100 itens dos catálogos de Departamento e Cargo; e a falha
de catálogo de lotação sem região viva.

**Escopo da T191:** opção B do [dossiê](../docs/decisions/t191-dossie-proxima-fatia-pessoas.md), aprovada pela proprietária
em 2026-10-27: `colaborador: { id, nome }` na lista e no detalhe dos vínculos
de horário; tabela de 20 em 20, com filtros por colaborador e por jornada;
fim da dependência das listas de 100 colaboradores e de 100 jornadas para
montar a tabela (O1 da T188). Sem schema, migration, RBAC, auditoria, seed ou
dependência.

**Fora de escopo:** desempate da linha do tempo do vínculo funcional, catálogo
de jornadas acima de 100 itens, limite de 100 dos catálogos de Departamento e
Cargo, regras de jornada, promoção e merge.

## Horário de trabalho: foco, paginação e falhas — T192 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                               |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| T192   | **Integrada** (PR #185, squash `5908912`) | Horário de trabalho sem perda de foco ao filtrar e paginar, com falhas que não escondem a tabela. |

**Observação de relatório:** a integração funcional da T192 está concluída
(CI de push 3/3 verde, run 40690118929); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T193. Seguem
abertos, como observações da revisão final e limites registrados: durante "Tentar novamente" o foco passa pelo `<body>` e a tabela da
leitura anterior reaparece enquanto a página carrega; anúncios duplicados
(carga a partir de um estado vazio; os dois avisos do catálogo com o
formulário aberto); o formulário de novo vínculo aberto quando o catálogo
volta sem jornada ativa permite enviar sem jornada (o servidor recusa); a
falha da contagem de colaboradores ativos não tem nova tentativa; o foco
depois de criar um vínculo não vai a um lugar definido; o E2E do master com
empresa ativa compara com o RH só o total; rótulos repetidos entre empresas
para o `master_tecnico` sem empresa ativa; o catálogo de jornadas numa
página de 100; a linha do tempo do vínculo sem desempate por `id`; o limite
de 100 itens dos catálogos de Departamento e Cargo; e a falha de catálogo
de lotação sem região viva.

**Escopo da T192:** opção A do [dossiê](../docs/decisions/t192-dossie-proxima-fatia-pessoas.md), aprovada pela proprietária
em 2026-10-28, só na aba Horário de trabalho: foco no filtro de colaborador
(abrir, cancelar, escolher, remover); paginação com tabela e controles à
vista durante a carga, foco no próprio botão acionado e anúncio da carga e da
página; falha do catálogo de jornadas com aviso próprio e nova tentativa, sem
esconder a tabela; "Tentar novamente" na página que falhou, com os mesmos
filtros; E2E de perfis negados no detalhe e do `master_tecnico` com empresa
ativa. Sem API, schema, migration, RBAC, auditoria, seed ou dependência.

**Fora de escopo:** rótulos do `master_tecnico` global, catálogos acima de 100
itens, desempate da linha do tempo, outras abas, promoção e merge.

## Horário de trabalho: recuperação, anúncios e formulário — T193 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                               |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| T193   | **Integrada** (PR #186, squash `6366f06`) | Horário de trabalho com nova tentativa sem perder o foco, anúncios únicos e formulário que não envia sem jornada. |

**Observação de relatório:** a integração funcional da T193 está concluída
(CI de push 3/3 verde, run 40708057214); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T194. Seguem
abertas, como observações da revisão final e limites registrados: uma só
região viva para as cargas da tabela e as novas tentativas do catálogo e da
contagem (eventos quase simultâneos podem se sobrepor); o teste de anúncio
único da nova falha conta regiões com texto, não anúncios; ao abrir o
formulário com o catálogo e a contagem em falha, os dois avisos são lidos; a
contagem de ativos segue pedida também para DP e `master_tecnico`; rótulos
repetidos entre empresas para o `master_tecnico` sem empresa ativa; o
catálogo de jornadas numa página de 100; a linha do tempo do vínculo sem
desempate por `id`; o limite de 100 itens dos catálogos de Departamento e
Cargo; e a falha de catálogo de lotação sem região viva.

**Escopo da T193:** opção A do [dossiê](../docs/decisions/t193-dossie-proxima-fatia-pessoas.md), aprovada pela proprietária
em 2026-10-28, só na aba Horário de trabalho: nova tentativa de página com o
aviso e o botão à vista, sem linhas antigas e sem foco no `<body>`; um anúncio
por carga, falha ou recuperação; formulário sem jornada ativa avisando e sem
enviar; aviso e nova tentativa próprios da contagem de ativos; foco em "Novo
vínculo" depois de criar; E2E do `master_tecnico` com empresa ativa
comparando o corpo inteiro com o do RH. Sem API, schema, migration, RBAC,
auditoria, seed ou dependência.

**Fora de escopo:** rótulos do `master_tecnico` global, catálogos acima de 100
itens, desempate da linha do tempo, outras abas, promoção e merge.

## Entrada de colaboradores — T194 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                                       |
| ------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T194   | **Integrada** (PR #187, squash `dd79f4c`) | Painel lateral "Adicionar colaborador" com três formas: cadastro individual disponível; importar planilha e admissão digital indisponíveis, com o motivo. |

**Observação de relatório:** a integração funcional da T194 está concluída
(CI de push 3/3 verde, run 40746014658); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T195. Seguem
abertas, como observações da revisão final: o fundo do `Modal` sem o atributo
`inert` (padrão herdado da T142); o rótulo da empresa no painel pode atrasar
um instante quando a troca vem de outra aba (o servidor recusa empresa
divergente); um teste clica em rádio desabilitado (cenário que o navegador não
produz); o texto "inicie uma nova admissão" no cabeçalho de Colaboradores; e
"Iniciar cadastro" sempre habilitado (coerente enquanto só há uma forma
disponível). As decisões pendentes do dossiê seguem pendentes.

**Escopo da T194:** convergência da T193, diretriz de execução incremental
(regra 7 do `tasks.md`), o [dossiê](../docs/decisions/t194-dossie-entrada-de-colaboradores.md)
da entrada de colaboradores e a **fatia 1**: na listagem de Colaboradores,
"Adicionar colaborador" (barra de ações e estado vazio) abre um painel lateral
acessível — o `Modal` existente em posição lateral — com Cadastro individual
(leva à Nova admissão de sempre), Importar planilha e Admissão digital
(indisponíveis, sem nenhuma ação). Permissões de Nova admissão inalteradas.
Sem API, schema, migration, RBAC, auditoria, seed, Docker, dependência ou
integração externa.

**Decisões tomadas (2026-10-28):** D14, D15, D16 (Aprendiz em entrega futura
própria), D1, D2, D3, D7 e Área fora desta entrega; as demais seguem pendentes
no dossiê.

**Fora de escopo:** fluxo de cadastro em quatro etapas; documentos e Cloudflare R2; importação CSV/XLSX; admissão digital; Área; busca de referências; criação inline; Aprendiz; promoção e merge.

## Cadastro individual em quatro etapas — T195 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                            |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| T195   | **Integrada** (PR #188, squash `e473d47`) | Nova admissão como fluxo guiado em quatro etapas: dados básicos, dados profissionais e lotação, endereço, revisão e conclusão. |

**Observação de relatório:** a integração funcional da T195 está concluída
(CI de push 3/3 verde, run 40859789278); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T196. As
correções acionáveis da revisão (N1, N3 e A1) foram feitas dentro da
entrega; N2 e N4 ficaram como decisão e limitação justificadas no dossiê
(seção 16.4).

**Escopo da T195:** a página de Nova admissão vira um fluxo guiado em quatro
etapas (fatia 2 do [dossiê](../docs/decisions/t194-dossie-entrada-de-colaboradores.md)), com os campos, regras e contratos já
aprovados do Evolli: progresso de 25% a 100%, validação por etapa, etapas
visitadas revisitáveis, sem salto para etapa futura, revisão final e a mesma
confirmação, idempotência e gravação atômica de hoje. Sem API, schema,
migration, RBAC, auditoria, seed, Docker ou dependência.

**Decisões aprovadas (2026-10-28):** A Etapa 4 terá revisão final e um bloco explicando que documentos serão liberados em entrega própria; nenhum upload nesta entrega. Área, Equipe e Centro de custo
seguem na lotação como hoje (opcionais, Área dependente do Departamento, sem
criação inline).

**Entrega:** campos por etapa e exclusões na seção 16 do [dossiê](../docs/decisions/t194-dossie-entrada-de-colaboradores.md).
Os quatro painéis ficam montados (só o atual visível), então voltar nunca
perde dado; "Continuar" valida só a etapa atual; o indicador não salta
adiante sem validar; a recusa do servidor abre a etapa do campo. Sem rascunho
nem persistência nova: recarregar começa do zero, na etapa 1, como antes.

**Revisão final (2026-10-28):** nova regra de qualidade, a regra 8 do
`tasks.md`: “Antes de Ready for review, toda correção pequena e acionável identificada em revisão — de UX, acessibilidade, consistência ou teste — deve ser resolvida dentro da própria entrega. Só pode ficar pendente o que exigir decisão de negócio, expansão material de escopo ou arquitetura própria; nesses casos, documentar o motivo.” Sob ela, N1 (duplo clique saltando a revisão) e N3
(teste com estado inalcançável) foram corrigidos; N2 (Enter em seletor) e N4
(E2E de navegador) têm decisão e motivo registrados na seção 16.4 do dossiê.

**Fora de escopo:** documentos e Cloudflare R2, importação, admissão digital, criação inline, busca de referências, criação ou retirada de Área, Aprendiz, salário, escala, gestor direto, conselho profissional, dependentes e pensão; promoção e merge.

## Busca nas referências organizacionais — T196 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                      |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| T196   | **Integrada** (PR #189, squash `513f39f`) | Busca no servidor e seletor pesquisável para Departamento, Cargo, Unidade e Centro de custo na etapa 2 da Nova admissão. |

**Observação de relatório:** a integração funcional da T196 está concluída
(CI de push 3/3 verde, run 40920945239); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T197. As
correções das revisões (B1 a B4, N1, O2) foram feitas dentro da entrega; O1
não se reproduziu e ficou sem mudança de produto.

**Escopo da T196:** a preparação de decisão veio primeiro (o
[dossiê](../docs/decisions/t196-dossie-busca-referencias.md)); depois, a
implementação aprovada: `busca` opcional por código ou nome nas rotas de
Departamento, Cargo, Unidade e Centro de custo, antes da paginação, e o
seletor pesquisável acessível na etapa 2 da Nova admissão. Sem schema,
migration, índice, extensão de banco, RBAC, seed ou dependência.

**Diretriz (proprietária, 2026-10-29):** uma funcionalidade completa por entrega, com as correções pequenas e acionáveis resolvidas antes de Ready for review (regras 7 e 8).

**Decisões aprovadas (2026-10-29):** D8 — busca aditiva no servidor, por
código ou nome, sem diferenciar maiúsculas, antes da paginação, de 20 em 20;
Centro de custo entra na busca. Regra desta entrega: busca **sem remoção de
acentos**. Criação inline, código automático e confirmação curta (D9) ficam
para a fatia seguinte. Entrega e limites na seção 11 do dossiê.

**Limites que continuam:** busca sem remoção de acentos; sem índice de texto
(`ILIKE` dentro da empresa); o teto de 100 segue em Área, Equipe e nas telas
fora da Nova admissão; itens e total saem de duas consultas separadas, e o
seletor encerra a paginação pelo servidor e mostra, no fim, só o que foi
carregado.

**Fora de escopo:** criação inline, Área, Equipe, o teto de 100 fora da admissão, schema, migration, RBAC, seed, Docker, dependências, promoção e merge.

## Criação inline de referências na Nova admissão — T197 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                             |
| ------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| T197   | **Integrada** (PR #190, squash `0ca4df5`) | Criação inline de Departamento, Cargo, Unidade e Centro de custo a partir da busca da etapa 2 da Nova admissão. |

**Observação de relatório:** a integração funcional da T197 está concluída
(CI de push 3/3 verde, run 40945643467); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T198. As
correções das revisões (foco dentro do diálogo nas recusas definitivas e a
prova isolada da trava consultiva) foram feitas dentro da entrega.

**Escopo da T197:** a preparação de decisão veio primeiro (o
[dossiê](../docs/decisions/t197-dossie-criacao-inline-referencias.md)); depois,
a implementação aprovada: `POST` das quatro referências sem `codigo`, com o
código gerado no servidor, nome repetido recusado e pedidos iguais
serializados; e "Criar «termo»" no seletor da etapa 2, só para o RH, com
confirmação curta e a referência criada já escolhida. O DP só pesquisa e
escolhe. Sem schema, migration, RBAC, seed ou dependência.

**Decisões aprovadas (2026-10-29):** D10 a D16 (seção 11 do dossiê); entrega
e limites na seção 12.

**Limites que continuam:** nome repetido é regra da aplicação só no caminho
automático; nomes que diferem só por acento são diferentes; o código gerado é
imutável (R1).

**Fora de escopo:** Área, Equipe, importação, admissão digital, documentos, upload, R2, schema, migration, RBAC, seed, Docker, dependências, promoção e merge.

## Ficha unificada do Colaborador — T198 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                      |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| T198   | **Integrada** (PR #191, squash `cfcd901`) | Ficha unificada do Colaborador em página própria, com rota por colaborador e por aba, no lugar do modal. |

**Observação de relatório:** a integração funcional da T198 está concluída
(CI de push 3/3 verde, run 41114960659); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T199. As
correções das revisões (jornada do cabeçalho pela empresa do vínculo
principal, foco e anúncio nas novas leituras, documentação exata da edição
pendente, painel de perfil e estados sem dados no painel) foram feitas dentro
da entrega.

**Escopo da T198:** a preparação de decisão veio primeiro (o
[dossiê](../docs/decisions/t198-dossie-ficha-unificada-colaborador.md)); depois,
a implementação aprovada: rota `#/pessoas/colaboradores/:id/:aba`, cabeçalho
consolidado (situação nesta empresa, vínculo principal, cargo e departamento
da lotação vigente, admissão e jornada vigente) e quatro abas funcionais (Dados
do colaborador, Vida funcional, Dados contratuais e Jornada de trabalho),
compostas pelos contratos existentes. RH e DP mantêm as capacidades de antes;
`master_tecnico` só lê. Dados contratuais, Histórico funcional e Horário seguem
como visões da empresa, com atalho para a ficha. Sem API nova, schema,
migration, RBAC, seed ou dependência.

**Decisões aprovadas (2026-10-29):** D17 a D24 (seção 12 do dossiê); entrega
e limites na seção 13.

**Gate para produção do módulo Pessoas:** edição não salva ainda pode ser
descartada sem confirmação pela barra lateral (inclusive o item
Colaboradores), Hub, Sair, voltar e avançar do navegador e recarregar; só a
trilha da ficha e a troca de empresa pedem confirmação. Fechar isso exige uma
guarda de navegação reutilizável no shell inteiro, decisão e arquitetura
próprias (seção 13.4 do dossiê).

**Fora de escopo:** foto, portal, salários, férias e ausências, benefícios, documentos, upload, R2, pesquisas, comentários, exportação, API nova, schema, migration, RBAC, seed, Docker, dependências, promoção e merge.

## Dashboard de Colaboradores — T199 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                           |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| T199   | **Integrada** (PR #192, squash `6b3d24d`) | Dashboard de Colaboradores: indicadores reais, abas funcionais, tabela com abertura da ficha e estado na URL. |

**Observação de relatório:** a integração funcional da T199 está concluída
(CI de push 3/3 verde, run 41646155827); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T200. As
correções das revisões (estados de exceção, foco e anúncios nas ações de
recuperação, filtros e chips que não perdem o foco) foram feitas dentro da
entrega. Continuam como observações, sem decisão de mudança: custo da
distribuição por tipo, total teórico do escopo global, limite de 100 itens nos
catálogos, abas em largura média e a conferência de um id novo na URL durante
uma recarga de catálogo.

**Escopo da T199:** a listagem de Colaboradores vira dashboard (o
[dossiê](../docs/decisions/t199-dossie-dashboard-colaboradores.md)):
indicadores calculados no servidor (ativos, em admissão, desligados, total no
escopo e ativos por tipo de vínculo); abas Ativos, Em admissão, Desligados,
Todos e Jornada de trabalho; tabela com avatar por iniciais, nome que abre a
ficha da T198, matrícula, cargo, departamento, jornada, situação e datas;
aba, página e ids de filtros na URL, sem o texto da busca. Extensão mínima da
listagem para tipo de vínculo e grupos; sem schema, migration, RBAC novo, seed
ou dependência.

**Decisões aprovadas (2026-10-30):** D-1 a D-6 (seção 2 do dossiê) e N-1 a
N-6 (seção 3): grupos exclusivos ativo > previsto > encerrado; distribuição
por colaborador, pelo vínculo principal ativo; abas no lugar dos seletores de
situação (a API mantém os parâmetros antigos); Jornada como aba com a mesma
visão e permissões; tipo aplicado ao vínculo do grupo; aba inicial Ativos.

**Entrega:** contrato final e notas de implementação na seção 12 do dossiê —
`grupo` e `tipoVinculo` (400 fora do enum), `tipo` por vínculo, contadores
`emAdmissao`, `desligados`, `total` e `ativosPorTipo`; Departamento e Cargo só
em Ativos e Todos; ids da URL conferidos nos catálogos antes da consulta, com
correção no lugar.

**Fora de escopo:** guarda global de navegação do shell, "Referência técnica", exportação, ausências, férias, escala, organograma, CPF, salário, contatos na visão coletiva, documentos, R2, foto, portal, benefícios, pesquisas, comentários, schema, migration, RBAC novo, seed, Docker, dependências, promoção e merge.

## Guarda global de edição pendente — T200 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                  |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| T200   | **Integrada** (PR #193, squash `9fd3427`) | Guarda de saída única no shell para edição pendente: menu, Hub, Sair, abas internas, voltar/avançar, rota e recarga. |

**Observação de relatório:** a integração funcional da T200 está concluída
(CI de push 3/3 verde, run 41817085354); a única pendência administrativa era
a sua convergência no Spec Kit, resolvida no primeiro commit da T201. As
correções das revisões adversariais (B1 a B14) foram feitas dentro da entrega.
Continuam como observações, sem decisão de mudança, as da seção 14 do dossiê:
nova navegação no meio da reversão, URL atual, hash digitado no Hub, correção
de URL no meio da reversão, voltar a partir da primeira tela aberta pelo Hub e
salvamento em andamento só com prova automatizada.

**Escopo da T200:** a guarda global de navegação do shell, gate de produção do
módulo Pessoas registrado desde a T198, conforme o
[dossiê](../docs/decisions/t200-dossie-guarda-navegacao-edicao-pendente.md):
um ponto único (`solicitarSaida`) chamado pelo menu lateral, Hub, Sair, abas
internas que desmontam, voltar/avançar, rota digitada e, pelo aviso nativo,
recarregar e fechar a aba; um diálogo único da Evolli, para o qual migram as
confirmações da ficha e da Nova admissão. As 16 telas que declaram edição
ficam cobertas (seção 13).

**Decisões aprovadas (2026-11-03):** G-1 a G-8 (seção 11 do dossiê): opção B;
aviso nativo só com pendência ou salvamento; troca de empresa segue no diálogo
da T189; granularidade atual; salvamento em andamento bloqueia sem descarte e
sem seguir sozinho; Segurança e portal demonstrativo fora; sessão encerrada por
fora sai e avisa a perda; o diálogo lista os rótulos das telas.

**Entrega:** seção 14 do dossiê — áreas de edição no registro da T189, índice
próprio em `history.state` para desfazer e refazer a navegação do navegador
sem entrada duplicada, edições locais à aba (nada no `BroadcastChannel`) e aviso
de perda no login. Quando uma âncora ou rota digitada com o diálogo aberto
tiver apagado o destino aceito, a URL é recriada como entrada da própria
aplicação com `pushState`, sem recarga. Observações e limites constam na seção
14 do dossiê. A troca de aba do Ponto fica guardada, mas dormente: no modo
funcional só há uma aba.

**Fora de escopo:** painel de Segurança, portal demonstrativo "Minhas solicitações", granularidade fina, rascunho automático, edições entre abas, API, schema, migration, RBAC, auditoria, Docker, seed, dependências, lockfile, workflows, promoção e merge.

## Ficha do colaborador funcional — T201 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                 |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| T201   | **Integrada** (PR #194, squash `8e1c7e9`) | Aba Documentos na ficha individual: registros e solicitações de documento só da pessoa, na empresa ativa da sessão. |

**Escopo da T201:** as decisões F-1 a F-8 do
[dossiê](../docs/decisions/t201-dossie-ficha-colaborador-funcional.md), aprovadas
em 2026-11-04, e a entrega da seção 11:

- aba `documentos` com URL própria, recarga, voltar e avançar;
- RH e DP registram, corrigem o tipo e solicitam, pelos contratos que já existiam;
- o `master_tecnico` só lê, e sem empresa ativa a aba não lê nada;
- só o registro, sem arquivo;
- foco, anúncios, estados de falha com nova tentativa e respostas atrasadas;
- guarda de saída da área `ficha`;
- 375 px.

**Fora de escopo:**

- abas Solicitações e Ponto, e operações na Vida funcional;
- arquivo, upload, download, visualização e foto;
- salário, benefícios, férias, ausências, pesquisas, comentários, portal e convite;
- mudança nas visões da empresa em Pessoas;
- API, schema, migration, RBAC, auditoria, Docker, seed, dependências, lockfile e workflows;
- promoção e merge.

**Histórico da preparação:** o dossiê e as decisões foram preparados sem código de
produto, sem push e sem PR; isso valeu só para aquela fase.

**Observação de relatório:** a integração funcional da T201 está concluída (PR #194,
squash `8e1c7e96a3f6b8994518a8499b76041c12a4179e`, CI de push 3/3 verde, run
41837091002); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da T202.

## Próxima aba funcional da ficha — T202 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                      |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| T202   | **Integrada** (PR #195, squash `adc1123`) | Aba Registros de ponto na ficha individual: só consulta, com o mês na URL, todos os vínculos da pessoa na empresa ativa. |

**Escopo da T202:** as decisões P-1 a P-5 do
[dossiê](../docs/decisions/t202-dossie-proxima-aba-ficha-colaborador.md), aprovadas
em 2026-11-04, e a entrega da seção 10:

- aba `ponto` com a rota `…/ponto/AAAA-MM`, recarga, voltar e avançar e correção da URL
  sem mês;
- só `GET /v1/vinculos/:vinculoId/pontos`, todas as páginas, filtrado pela pessoa, pela
  empresa e pelo mês;
- dia civil de São Paulo, ordem efetiva, ajustada e anulada;
- o `master_tecnico` sem empresa ativa não consulta;
- sem escrita, sem cálculo e sem edição pendente;
- foco, anúncios, falha com nova tentativa, respostas atrasadas e 375 px;
- testes de API do contrato existente, sem mudar código da API.

**Fora de escopo:**

- registro, ajuste ou anulação de ponto pela ficha;
- total, saldo, horas trabalhadas, banco de horas ou comparação com a jornada;
- Solicitações de Pessoas e operações de Vida funcional;
- API, schema, migration, RBAC, auditoria, Docker, seed, dependências, lockfile e workflows;
- promoção e merge.

**Histórico da preparação:** o dossiê e as decisões foram preparados sem código de
produto, sem push e sem PR; isso valeu só para aquela fase.

**Observação de relatório:** a integração funcional da T202 está concluída (PR #195,
squash `adc1123e1e3cf6f73fde85de7919fcd765ae50e2`, CI de push 3/3 verde, run
41910744912); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da T203.

## Solicitações de Pessoas na ficha — T203 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| T203   | **Integrada** (PR #196, squash `e086d1c`) | Aba Solicitações na ficha individual: só leitura, por vínculo, com detalhe e linha do tempo; não existe para o DP. |

**Escopo da T203:** as decisões S-1 a S-5 do
[dossiê](../docs/decisions/t203-dossie-solicitacoes-pessoas-ficha.md), aprovadas
em 2026-11-05, e a entrega da seção 11:

- aba `solicitacoes` com URL própria, só para RH e `master_tecnico`;
- o DP com a URL da aba vai a "Dados do colaborador", URL corrigida, sem consulta;
- só as três leituras existentes, por vínculo e com todas as páginas, filtradas pela pessoa
  e pela empresa da sessão;
- detalhe e linha do tempo com defesa de escopo;
- o `master_tecnico` sem empresa ativa não consulta;
- sem escrita e sem edição pendente;
- foco, anúncios, falhas, respostas atrasadas e 375 px;
- testes de API do contrato existente, sem mudar código da API.

**Fora de escopo:**

- registro, transições e qualquer escrita de solicitação pela ficha;
- anexo, CID, arquivo, foto, upload, download e visualização;
- solicitações de documento e mudança na Central de Pessoas › Solicitações;
- API, schema, migration, RBAC, auditoria, Docker, seed, dependências, lockfile e workflows;
- promoção e merge.

**Histórico da preparação:** o dossiê e as decisões foram preparados sem código de
produto, sem push e sem PR; isso valeu só para aquela fase.

**Observação de relatório:** a integração funcional da T203 está concluída (PR #196,
squash `e086d1ca79d978a51373f1b3afafbfba3cdd069f`, CI de push 3/3 verde, run
42608918002); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da T204.

## Primeira ação operacional em Solicitações na ficha — T204 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                             |
| ------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| T204   | **Integrada** (PR #197, squash `f51c21d`) | RH registra e envia uma solicitação pela aba Solicitações da ficha; o resto do fluxo continua na tela coletiva. |

**Escopo da T204:** as decisões A-1 a A-6 do
[dossiê](../docs/decisions/t204-dossie-acao-solicitacoes-ficha.md), aprovadas em
2026-11-09, e a entrega da seção 12:

- "Nova solicitação" só para `rh` com empresa ativa, numa janela do Evolli (formulário e
  revisão, uma só ação "Confirmar e enviar");
- todos os vínculos da pessoa na empresa ativa, o principal pré-selecionado, situação no
  rótulo; motivo natural do tipo ou "Outro (controlado)"; dia opcional;
- registrar e depois enviar pelos contratos existentes, sem repetição automática; registro
  recusado ou incerto não envia; envio falho deixa "Enviar" só no rascunho criado;
- guarda T200, foco, anúncio único e 375 px;
- A-7: o envio continua se a aba for desmontada entre registrar e enviar; A-8: depois de
  recarregar, o rascunho não enviado fica só na tela coletiva;
- página desatualizada (`403 csrf_invalido`): o cliente descarta o token, como os demais
  clientes de gravação, e a ficha orienta confirmar de novo (achado da validação local);
- falha ao preparar o envio (token CSRF não obtido): nada é registrado nem enviado, sem
  tratar como incerto (achado da revisão);
- testes de API do contrato existente, sem mudar código da API.

**Fora de escopo:**

- cancelar e as seis transições de análise pela ficha;
- retomar pela ficha o envio de um rascunho depois de recarregar;
- registro por `master_tecnico` ou DP; solicitações de documento;
- anexo, CID, texto livre, arquivo, foto, upload, download e visualização;
- mudança na tela coletiva Pessoas › Solicitações;
- API, schema, migration, RBAC, auditoria, Docker, seed, dependências, lockfile e workflows;
- promoção e merge.

**Histórico da preparação:** o dossiê e as decisões foram preparados sem código de
produto, sem push e sem PR; isso valeu só para aquela fase.

**Observação de relatório:** a integração funcional da T204 está concluída (PR #197,
squash `f51c21d0d0451079e1e93c8a25e8b48ccbd07bff`, CI de push 3/3 verde, run
42663261934); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da T205.

## Dashboard inicial pós-login — T205 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                          |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| T205   | **Integrada** (PR #198, squash `c2c8362`) | Dashboard inicial pós-login: visão executiva operacional de RH só com dados reais do Evolli. |

**Escopo da preparação (concluída):** levantamento e preparação de decisão, no
[dossiê](../docs/decisions/t205-dossie-dashboard-inicial.md): estado atual pós-login por papel,
dados reais disponíveis e seus limites, papéis e isolamento por empresa, proposta de uma
primeira fatia completa só com dados reais, o que fica fora dela e por quê, riscos, critérios
de aceite, plano de testes e decisões pendentes.

**Decisões aprovadas (2026-11-09):** D-1 a D-12 do dossiê, como recomendado.

**Entregue (PR #198):** a implementação das D-1 a D-12, descrita na seção 15 do dossiê:

- rota `#/dashboard?ano=AAAA` (ano civil, até hoje no corrente; ano ausente, inválido,
  futuro ou anterior a 2000 corrigido no lugar; troca de ano empilha; voltar, avançar e
  recarga funcionam);
- aterrissagem: RH, DP e `master_tecnico` no Dashboard, gestor em Minha equipe, demais no
  Hub, com o foco no título; Dashboard primeiro no menu e cartão no Hub para os mesmos papéis;
- `master_tecnico` sem empresa: orientação e nenhuma consulta;
- E-1 a E-5: período, resumo (pessoas hoje × vínculos no ano, diferença e frase com os mesmos
  números), ativos por tipo com atalhos para a listagem, série mensal em barras CSS com
  tabela equivalente, momento da leitura e "Atualizar";
- série paginada de 100 em 100 com teto de 20 páginas e nenhum número parcial acima dele;
  falha e nova tentativa por bloco; resposta atrasada descartada e paginação obsoleta
  interrompida; troca de empresa reabre no ano corrente da empresa nova.

**Comportamentos aprovados (2026-11-09):** os cinco da seção 15.7 do dossiê (troca de
empresa reabre no ano corrente; "hoje" pelo relógio do navegador; menor ano 2000; gestor
direto em Minha equipe; foco no Hub sem mudança, como observação fora do escopo).

**Contratos reutilizados:** `GET /v1/colaboradores` (contadores) e `GET /v1/movimentacoes`
(`tipo` + `status=efetivada`); nenhum endpoint, permissão ou dependência nova.

**Testes:** web (dados, rota, tela, shell, autenticação), E2E do contrato existente de
movimentações e mutações de permissão, empresa, teto, unidade, limite do ano e atraso, todas
detectadas. Validação local com dados sintéticos para RH, DP, `master_tecnico` com e sem
empresa e gestor, em desktop e 375 px.

**Fora de escopo:** API nova, banco, schema, migration, RBAC, auditoria, Docker, seed,
dependências, lockfile, workflow e promoção; e os itens da seção 8 do dossiê.

**Histórico da preparação:** o dossiê e as decisões foram preparados sem código de
produto, sem push e sem PR; isso valeu só para aquela fase.

**Observação de relatório:** a integração funcional da T205 está concluída (PR #198,
squash `c2c83622fd84bba9af73da3af96a4d5cb255b6a3`, CI de push 3/3 verde, run
42798080671); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da T206.

## Shell com menu lateral fixo e recolhível — T206 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                        |
| ------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| T206   | **Integrada** (PR #199, squash `512d249`) | Menu lateral preso à esquerda, recolhível em trilho de ícones, com o conteúdo ocupando a largura liberada. |

**Escopo:** só shell e navegação na web, registrado no
[dossiê](../docs/decisions/t206-shell-menu-lateral.md):

- barra lateral fixa na borda esquerda, integrada ao shell inteiro, sem vazio entre a
  navegação e o conteúdo;
- controle "Recolher menu" / "Expandir menu", com estado exposto, teclado e foco preservado;
- trilho compacto de ícones com nome acessível, dica visual ao passar o mouse e ao focar,
  item ativo identificável sem depender de cor, e acesso ao seletor de empresa, aos grupos
  com submenu e ao grupo Demonstração;
- preferência só em memória da aba, limpa na troca de conta, de empresa e no logout;
- gaveta do celular, guarda de edição pendente (T200), troca de empresa (T189) e
  permissões por papel preservadas; sem rolagem horizontal em desktop, largura
  intermediária e 375 px.

**Entregue (PR #199):** a implementação descrita nas seções 4 a 11 do dossiê —
faixa da altura da janela presa à esquerda, sem trava de largura no corpo; trilho de 72 px com
os mesmos botões e o texto visualmente oculto; módulo com submenu e empresa compacta que
expandem o menu no mesmo gesto; item ativo herdado pelo cabeçalho do módulo oculto; dica
`aria-hidden`; preferência em memória por conta e empresa; foco nunca no `body` ao atravessar
o breakpoint; alvos de 44 px na gaveta; foco no título ao abrir um produto pelo Hub, uma vez só.
Cinco achados corrigidos dentro da entrega (seção 13 do dossiê).

**Testes:** web (shell, trilho, dica, gaveta, preferência e contrato de CSS) e mutações, todas
detectadas. Validação local com dados sintéticos para RH, DP, `master_tecnico`, gestor e perfis
sem acesso ao shell, em desktop, largura intermediária e 375 px.

**Fora de escopo:**

- API, schema, migration, RBAC, auditoria, seed, Docker, dependências, lockfile e workflows;
- regras do Dashboard, de Colaboradores e das fichas;
- identidade visual, ativos de marca e logotipo;
- menu, seção, trilha de navegação, exportação ou IA sem contrato real;
- promoção.

**Observação de relatório:** a integração funcional da T206 está concluída (PR #199,
squash `512d24914519fed335a900b18cab690832e8f121`, CI de push 3/3 verde, run
42823908545); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da T207.

## Dashboard funcional e seletor de empresas — T207 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                    |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------- |
| T207   | **Integrada** (PR #200, squash `25903aa`) | Dashboard funcional com cinco abas e dados reais, e seletor de empresa ativa evoluído. |

**Escopo da preparação (concluída):** levantamento e preparação de decisão, no
[dossiê](../docs/decisions/t207-dossie-dashboard-seletor-empresas.md):

- Dashboard: rota, permissões, empresa ativa, URL, troca de empresa, foco, teclado,
  anúncios, carregamento, erro, respostas atrasadas e 375 px; abas Visão Geral, Pessoas,
  Movimentação, Remuneração e Clima e saúde, cada uma com rota e estado funcional;
  inventário do que existe com dado real e do que exige contrato novo;
- seletor de empresa ativa: controle compacto, lista das empresas da conta, empresa
  atual, troca da T189, faixa expandida, trilho e celular, teclado, foco e leitores de
  tela; ações de adicionar e gerenciar empresas só com rota, permissão e produto reais;
- decisões V-1 a V-6 (Dashboard) e E-1 a E-4 (seletor) para aprovação.

**Decisões aprovadas (2026-11-10):** V-1 a V-6, E-1 a E-4 e P-1, conforme a recomendação do
dossiê (seção 13).

**Escopo da implementação:** cinco abas com rota e ano compartilhado; Visão Geral, Pessoas e
Movimentação só com dados reais; cards honestos para turnover, absenteísmo e custo por pessoa;
Remuneração e Clima e saúde com estado de indisponibilidade; seletor de empresa com lista
"Empresas da conta" e busca acima de 8 empresas; paleta Evolli no menu lateral, no Dashboard e no
seletor.

**Fora de escopo:** API, schema, migration, RBAC, auditoria, seed, Docker, dependências,
lockfile, workflow; turnover, absenteísmo, custo, salário, clima e ativos históricos calculados;
tela de empresas; mudança global de cor.

**Entrega validada localmente (seções 16 a 19 do dossiê):** Quadro de colaboradores com gráfico
e tabela, painel por mês, informação "Como calculamos", menu de ações, CSV e impressão para salvar
em PDF; Distribuição do time e Tempo de casa com agrupamento mínimo de 3 pessoas; ativos no fim e
turnover como "—" por falta de fonte e regra aprovada; validação visual aprovada pela
proprietária em 2026-11-10. Integrada pela PR #200.

**Revisão adversarial da PR #200 (seção 20 do dossiê):** nove achados corrigidos na entrega,
cada um com teste que falhava antes (privacidade da Distribuição, painel do mês, paleta fora do
Hub, CSV sem fórmula, foco entre abas, limpeza da impressão, Escape global, leitura só na Visão
Geral, textos e documentação).

**Revisão final da PR #200 (seção 21 do dossiê):** R1 a R5 corrigidos, com prova de falha.

**Terceira revisão da PR #200 (seção 22 do dossiê):** F1 a F5 e F7 corrigidos, com prova de
falha; marca do Evolli visível na faixa marinho; diferença entre blocos registrada como limite
conhecido aprovado (F6).

**Revisão final da PR #200 (seção 23 do dossiê):** painel do mês abaixo da faixa das colunas,
alinhado ao mês aberto, sem cobrir os meses vizinhos (G1), com prova de falha.

**Vaga do painel do mês (seção 24 do dossiê):** painel numa vaga reservada no próprio gráfico, no
fluxo, sem cobrir controle de outro bloco (H1), com prova de falha.

**Largura útil mínima no celular (seção 25 do dossiê):** sem 210 px livres ao lado, o painel usa a
largura total; a 375 px, a vaga fica na altura-base em todos os meses (M1), com prova de falha.

**Validação local:** web 129 arquivos, 3653 testes; API unitária 60 suítes, 1472 testes; E2E serial com PostgreSQL real 20 suítes, 1017 testes; scripts
182 testes; 68 mutações, todas detectadas; lint, typecheck, build, Prettier, `spec:check`, prévia do squash e
`git diff --check` verdes.

**Observação de relatório:** a integração funcional da T207 está concluída (PR #200, squash
`25903aa742d8f3f304dd7b3597eaed12ed83649a`, CI de push 3/3 verde, run 43204739130; branch
remota preservada); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da T208.

## Configurações: Meu Perfil — T208 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                      |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| T208   | **Integrada** (PR #201, squash `5b4c498`) | Configurações › Meu perfil para todos os papéis, com nome de exibição editável e foto de perfil privada. |

**Ampliação:** por decisão de produto, a T208 foi ampliada antes do Ready. O Meu Perfil somente
leitura abaixo é a base existente, não a entrega final. O levantamento da ampliação e as
decisões MPA-1 a MPA-11, aprovadas em 2026-11-12 com a MPA-5 corrigida (seção 22), estão na seção 21 do
[dossiê](../docs/decisions/t208-dossie-configuracoes-meu-perfil.md); a ampliação está implementada e validada localmente (seções 23 a 26), com a validação visual
aprovada em 2026-11-13. A referência visual foi usada só como inspiração local e não é registrada.

**Ampliação:** nome de exibição editável — migration aditiva, `PATCH /v1/users/me` com
`own_account`/`manage`, concorrência otimista e auditoria sem conteúdo; tela em identificação,
contato e formas de entrada, com guarda de saída. Validação local: web 133 arquivos, 3760
testes; API unitária 61 suítes, 1511 testes; E2E serial com PostgreSQL real 21 suítes, 1046
testes; scripts 182 testes; 58 mutações, todas detectadas; lint, typecheck, build, Prettier,
`spec:check`, prévia do squash e `git diff --check` verdes.

**Base existente:** detalhada no dossiê (seções 15 a 20):

- decisões MP-1 a MP-8 aprovadas em 2026-11-12 como recomendadas e conferidas sem alteração;
- rota `#/configuracoes/meu-perfil`, atalho `#/configuracoes`; os nove papéis acessam pelo
  cartão no Hub e, depois da entrada no shell, pelo item próprio do menu lateral; para
  financeiro, colaborador, auditor, DPO e administração técnica, é o único cartão do Hub; papel
  desconhecido sem acesso;
- só leitura, só web, com os dados da sessão de `GET /v1/users/me` e sem chamada nova: e-mail de
  acesso, papel, empresa ativa e data de criação da conta; sem controle de edição;
- rótulo "Perfil" do Hub trocado por "Papel"; Segurança e Sessões ativas sem mudança;
- achados do navegador corrigidos: foco no título na recarga, item atual da navegação interna
  visível e gaveta do celular presa à altura da tela (defeito anterior, da T206).

**Validação local:** web 133 arquivos, 3725 testes; API unitária 60 suítes, 1472 testes; E2E
serial com PostgreSQL real 20 suítes, 1017 testes; scripts 182 testes; 22 mutações, todas
detectadas; lint, typecheck, build, Prettier, `spec:check`, prévia do squash e
`git diff --check` verdes.

**Validação visual:** aprovada pela validação humana em 2026-11-12.

**Foto de perfil:** decisões FP-1 a FP-8 aprovadas em 2026-11-13
([ADR 0018](../docs/adr/0018-foto-de-perfil-da-conta-no-postgresql.md)); implementada e validada
localmente, com a validação visual aprovada em 2026-11-13 (seções 27 a 29 do dossiê). Validação local: web 133 arquivos, 3797 testes;
API unitária 62 suítes, 1544 testes; E2E serial com PostgreSQL real 22 suítes, 1081 testes;
scripts 182 testes; 89 mutações, todas detectadas; lint, typecheck, build, Prettier,
`spec:check`, prévia do squash e `git diff --check` verdes.

**Observação de relatório:** a integração funcional da T208 está concluída (PR #201, squash
`5b4c498fe0f44ccdfdf233a25c9568aad94eb8f2`, CI de push 3/3 verde, run 43442498632; branch
remota preservada); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da T209.

**Fora de escopo:** edição de e-mail e senha, cargo, telefone, Google, segundo fator e sessões em Meu perfil; foto vista por outras pessoas, foto de colaborador, R2, antivírus e editor de enquadramento; Segurança, Empresas e Equipe e permissões; seed, Docker e workflow. A base somente leitura não alterou API nem schema; as ampliações aprovadas acrescentam migrations aditivas, rotas, uso de `own_account`/`manage`, auditoria e a dependência `sharp` (lockfile).

## Colaboradores — T209 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                                                                    |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| T209   | **Integrada** (PR #202, squash `b7d2d03`) | Colaboradores como área de trabalho do RH e do DP: listagem operacional, cadastro em etapas, importação CSV, foto e empresas com CNPJ. |

**Observação de relatório:** a integração funcional da T209 está concluída (PR #202, squash
`b7d2d0353166d35ab8e31a49f4e520efb8177ab9`, CI de push 3/3 verde, run 44318802859; branch
remota preservada); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da tarefa seguinte. O histórico da preparação segue abaixo.

**Escopo da preparação:** levantamento e preparação de decisão, no
[dossiê](../docs/decisions/t209-dossie-colaboradores.md):

- rotas, URL, listagem, abas, busca, filtros, paginação, indicadores, tabela, ficha, entrada de
  colaboradores e contratos da API; isolamento por empresa e comportamento por papel;
- exposição de campos (sem CPF, salário nem contatos na listagem), exportação, importação e
  ações em lote;
- acessibilidade, foco, teclado, URL, respostas atrasadas, 375 px, guarda de saída e troca de
  empresa;
- classificação em contratos atuais, dependências de API, migration, RBAC, auditoria ou decisão
  e itens indisponíveis; primeira fatia proposta e decisões C-1 a C-15 para aprovação.

**Aprovação (2026-11-13):** C-1 a C-15 aprovadas, com a C-10 corrigida (sem data de
nascimento na planilha). O Bloco C (importação CSV) está pausado: a admissão exige a data de
nascimento (seção 13 do dossiê). Os Blocos A e B estão implementados e validados
localmente (seções 14 a 16), sem push, PR, Ready ou merge até a validação visual.

**Entrega local:** tamanho da página 20/50/100 na URL (`tamanho`), paginação numerada com
primeira e última, "Mostrando X–Y de Z", cancelamento das leituras antigas e aviso de auditoria
fiel; menu "Ações" por linha com atalhos às abas da ficha que o papel vê. Só web.

**Validação local:** web 134 arquivos, 3863 testes; API unitária 62 suítes, 1544 testes; E2E serial com PostgreSQL real 22 suítes, 1081 testes; scripts 182 testes; 38 mutações, todas detectadas; lint, typecheck, build, Prettier, `spec:check`, prévia do squash e `git diff --check` verdes.

**Refinamento, divisões e animação (seções 17 a 21 do dossiê):** faixa de indicadores e barra
de filtros; padrão de divisões sutis com tokens, aplicado ao shell e a Colaboradores (rollout por
módulo); animação reutilizável dos painéis laterais; massa sintética por tipo no banco próprio da
prévia (Aprendiz indisponível no contrato). Bateria proporcional: web 136 arquivos, 3918 testes; lint, typecheck e build da web; Prettier, `spec:check`, prévia do squash e `git diff --check` verdes (API e E2E sem mudança desde a bateria completa).

**Aprovações de 2026-11-13 (seção 22):** visual dos blocos atuais aprovado; fechamento pelo
fundo do painel lateral, com a guarda de alterações, aprovado. **Aprendiz (seção 24):** AP-1 a AP-9
aprovadas e implementadas na fatia mínima (migration aditiva, API e superfícies web, sem regra
legal). Bateria: web 137 arquivos, 3937 testes (na rodada completa, 2 testes de tempo da Nova admissão estouraram 5 s sob carga; o arquivo isolado passou 264 de 264); API unitária 62 suítes, 1545 testes; E2E com PostgreSQL real 23 suítes, 1092 testes (com 4 workers); scripts 182 testes; lint, typecheck, build e Prettier verdes.

**Fundação de interface (seção 25; ADR 0019):** Tailwind 4 sem preflight, com prefixo `ev`,
Radix e Lucide; camada `apps/web/src/ui`; Colaboradores migrado (painel, menu, filtros, abas,
indicadores e tabela). Bateria: web 138 arquivos, 3960 testes (na rodada completa, 3 testes de tempo, 2 da guarda T200 e 1 da Nova admissão, falharam sob carga e passaram isolados); lint, typecheck e build da web verdes; CSS final 26,5 kB comprimido.

**Referência visual:** usada só localmente, como lembrete de organização funcional; nada dela é
registrado.

**Fora de escopo:** código de produto, API, schema, migration, RBAC, auditoria, seed, Docker,
dependências, lockfile, workflow, push, PR, promoção e merge.

## Próxima ação autorizável

1. ~~**Decidir o pacote da T150**~~ — **cumprido pela T151.** O proprietário aprovou o recorte em
   06/10/2026 e a decisão foi formalizada na
   [ADR 0015](../docs/adr/0015-escopo-do-gestor-consultivo-e-vinculo-conta-colaborador.md):
   `DP-8` e `DP-23` estão **resolvidas**, e somente no recorte aprovado. Gestão matricial
   permanente, departamento inteiro e empresa inteira **continuam não aprovados** e seguem
   dependendo de decisão nova.
2. **Decidir o pacote da T148** — levar `docs/decisions/pacote-decisao-integracao-registros-ponto.md`
   a Produto, TI, RH, Jurídico/DPO e, quanto às perguntas ao fornecedor, à RWTech/Secullum. Nenhuma
   implementação de integração de ponto começa antes de §2–§6 desse pacote serem decididos e de a
   ADR 0008 (decisão 4) ser reaberta por ADR nova ou emenda formal.
3. Em paralelo, **escolher a próxima fatia funcional independente de ambos os pacotes**, sob o
   próximo identificador disponível — sem número reservado aqui, porque reservar identificador antes
   da decisão de escopo já se mostrou fonte de confusão (ver T137). A implementação usa a fundação
   visual já congelada, sem reabrir o shell, os tokens, o padrão B ou os modais.
4. Candidatos remanescentes: a validação com RH do catálogo de motivos, cujo mecanismo (código
   fechado) já está aprovado. **O Gestor consultivo saiu desta lista por estar em execução na
   T153** — a leitura anterior, de que ele dependia de `DP-8` e `DP-23`, valia até a T150 e foi
   superada pela ADR 0015. **O autoatendimento do colaborador (ESS) continua fora**: nada na
   ADR 0015 o autoriza, e ele não foi iniciado.
5. Refinamento estético e acabamento visual final da fundação ficam para uma etapa posterior,
   depois dos módulos funcionais.
6. Atualizar este ledger e `sync-state.json` em toda tarefa futura.

## Limites da T141 (ambiente de demonstração)

- **Não é funcionalidade de RH.** A T141 não cria endpoint, regra, permissão ou estado novo: só
  sobe o que já existe e explica, tela a tela, o que está integrado.
- **Local e sintético.** Banco, API e web na própria máquina; o seed recusa host que não seja
  local e exige `EVOLLI_DEMO_SEED` no ambiente do processo.
- **Sem MFA, sem anexo, sem R2, sem serviço externo.** O seed não habilita segundo fator nem cria
  conteúdo documental, biometria ou dado clínico.
- **Não equivale a homologação nem a produção**, e não autoriza dado real.
- **Idempotente e não destrutivo.** O seed procura antes de criar e nunca apaga — `DELETE` é
  revogado no banco em `solicitacao_pessoa` e `audit_event`. A busca varre todas as páginas, então
  a idempotência não acaba no registro 101.
- **Porta da API configurável, nunca silenciosa.** `PORT` decide a porta da API; a web é fixa em 5173. Porta ocupada para o comando no passo 1/8 em vez de escorregar para outra. A demonstração
  desta máquina usa `PORT=3002` porque 3000 e 3001 pertencem a outros serviços do proprietário.
- **Pendência visual aberta (T115, preexistente):** `Pessoas › Histórico funcional` estoura a
  largura da página; medida e evidência no guia visual. Não corrigida nesta tarefa.
- **Nada exposto na rede.** A API só escuta em `127.0.0.1` quando `EVOLLI_DEMO_MODE=true`, decisão
  validada pelo servidor e proibida com `NODE_ENV=production`; a web é presa a `127.0.0.1:5173`
  com porta estrita. Nenhuma credencial trafega em linha de comando.

## Evidência mínima por tarefa futura

- ID, título, estado e pré-condições no `tasks.md`.
- Atualização deste ledger e do manifesto `sync-state.json`.
- Branch e PR dedicadas; Draft inicialmente.
- Testes proporcionais ao risco, typecheck, lint, build, Prettier e `git diff --check`.
- CI remota verde e revisão somente leitura.
- `/speckit.converge` registrado antes de Ready for review.
- Autorizações separadas para Ready, merge e qualquer ação operacional externa.

## Aparência e marca — T210 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                             |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------- |
| T210   | **Integrada** (PR #203, squash `053aa3d`) | Configurações › Aparência (quatro temas por conta) e a marca oficial do Evolli. |

**Observação de relatório:** a integração funcional da T210 está concluída (PR #203, squash
`053aa3df015723e09cd64399ce4205e7e00f8901`, CI de push 3/3 verde, run 44335080581; branch
remota preservada); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da tarefa seguinte.

**Escopo:** tema individual por conta, gravado no servidor (migration e rota própria), aplicado
por `data-theme`; quatro paletas fechadas com contraste WCAG AA calculado; marca a partir dos SVGs
locais aprovados, com as versões brancas de mesma geometria; menu lateral claro com um tom leve
da ação do tema ([documento de decisão](../docs/decisions/t210-temas-de-aparencia.md)).

**Validação:** E2E serial 29 suítes / 1207; API 68 / 1604; lint, typecheck, build, `spec:check`
e `git diff --check` limpos; quatro temas e 375 px validados no navegador.

**Fora de escopo:** tema por empresa, logotipo por empresa, personalização livre, tema escuro e
Documentos (entrega própria, não iniciada). A T209 está integrada
(PR #202, squash `b7d2d03`).

## Organização do menu — T211 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                            |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------ |
| T211   | **Integrada** (PR #204, squash `255a886`) | Menu lateral reorganizado só na navegação, com a identidade própria do Evolli. |

**Observação de relatório:** a integração funcional da T211 está concluída (PR #204, squash
`255a88627460bfed1ffc37f121d77ecb39da621f`, CI de push 3/3 verde, run 44378071052; branch
remota preservada); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da tarefa seguinte.

**Escopo:** Escala de trabalho e Organograma em Colaboradores; Equipe e permissões em
Configurações; Ponto e Administração da liderança fora do menu, com URL própria; Liderança como
item direto de Pessoas; sem Operação e sem Demonstração no menu
([documento de decisão](../docs/decisions/t211-organizacao-do-menu.md)).

**Fora de escopo:** módulos, permissões, dados, migrations, API e dependências novos; mudança
funcional nas telas; Documentos.

## Importação por `.xlsx` — T212 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                                      |
| ------ | ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| T212   | **Integrada** (PR #205, squash `9caf216`) | Importação de colaboradores por `.xlsx`, mantendo o CSV, com modelo gerado no navegador. |

**Observação de relatório:** a integração funcional da T212 está concluída (PR #205, squash
`9caf216c7f0912efa145781f35a59cad6a55c49a`, CI de push 3/3 verde, run 44527419288; branch
remota preservada); a única pendência administrativa era a sua convergência no Spec Kit,
resolvida no primeiro commit da tarefa seguinte.

**Escopo:** modelo `.xlsx` (abas Colaboradores, Exemplos e Instruções) gerado da mesma definição
de colunas do importador; leitura só no navegador, pela mesma conferência, idempotência e envio
do CSV; painel "Adicionar colaborador" em três passos
([documento de decisão](../docs/decisions/t212-importacao-xlsx.md)).

**Resultados comprovados:** suíte web completa com 160 arquivos e 4436 testes verdes; E2E com
PostgreSQL real 14 de 14 (RH e DP admitem, reenvio não duplica, demais papéis recusados); modelo
aberto, preenchido e salvo no Excel e lido pela página; navegador como RH e DP, desktop e 375 px, com `.xlsx`, reenvio e CSV
([resultados e limites](../docs/decisions/t212-importacao-xlsx.md)).

**Aprovação visual:** recebida da proprietária em 18/11/2026, com os cenários validados (RH e DP,
desktop e 375 px; `.xlsx` do Excel, erro controlado, reenvio sem duplicar, CSV e recusa ao
gestor) e o limite conhecido: o mesmo arquivo reenviado por outra conta admite de novo as linhas
sem matrícula (idempotência por ator e empresa, regra da T179).

**Fora de escopo:** API, migration, RBAC, auditoria e regra de admissão; dependência nova;
Documentos.

## Documentos do colaborador — T213 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                        |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------- |
| T213   | **Integrada** (PR #207, squash `7ff3a2a`) | Documentos do colaborador com arquivo no R2 privado, quarentena e etapa 4. |

**Arquivos reais:** bloqueados até o ClamAV estar configurado e a revisão de segurança estar
concluída; até lá, só arquivos sintéticos. Tecnicamente, o envio depende de verificador
configurado e operante (sem ele, 503 antes de gravar).

**Correções pós-revisão (23/11/2026, PR #206 em Draft):** antivírus antes de gravar, `DELETE`
revogado no banco, foco depois de cada ação e download pelo padrão do Dashboard; aguardam
validação antes do Ready.

**Escopo:** primeira fatia da [ADR 0021](../docs/adr/0021-documentos-do-colaborador-no-r2-privado.md)
— API (migration, rotas, RBAC, auditoria, ClamAV com quarentena fail-closed, limpeza pendente) e
tela (etapa 4 "Documentos" do Novo colaborador, envio depois do cadastro, proteção de saída e
seção da ficha) ([documento de decisão](../docs/decisions/t213-documentos-colaborador.md)).

**Fora de escopo:** MFA para baixar, retenção e descarte, obrigatoriedade, categorias
configuráveis, OCR, assinatura, leitura automática, compartilhamento externo, vencimentos e
envio pela importação.

## Dashboard e login — T214 (integrada)

| Tarefa | Estado                                    | Resultado principal                                  |
| ------ | ----------------------------------------- | ---------------------------------------------------- |
| T214   | **Integrada** (PR #207, squash `7ff3a2a`) | Card principal do Dashboard, "i" do cálculo e login. |

**Situação:** empilhada na branch da T215; sem PR. A separação em entrega própria aguarda
autorização.

## Colaboradores — T215 (integrada)

| Tarefa | Estado                                    | Resultado principal                                                       |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------- |
| T215   | **Integrada** (PR #207, squash `7ff3a2a`) | Lista, edição, ficha nova e as abas Dados, Salários e Férias e ausências. |

**Aba Férias e ausências da ficha (24/11/2026):** regra de férias por vínculo (CLT e Estágio
com saldo; PJ e Freelancer sem férias; Aprendiz e os tipos não decididos sem cálculo
automático), leitura da ficha auditada sem valores, anexo (atestado ou documento) com
antivírus antes de gravar e remoção só lógica, e o aviso de que feriados móveis, estaduais e
municipais ainda não entram nos dias úteis
([documento de decisão](../docs/decisions/t215-colaboradores.md)).

**Dependência:** o anexo usa o armazenamento privado e o antivírus da T213 (PR #206 em Draft).

**Fora de escopo:** Portal do colaborador, fluxo do gestor, férias coletivas, políticas de
férias e mudança automática de status.

## Integração conjunta — T213, T214 e T215

As três entregas entraram em `main` pela PR #207 (squash `7ff3a2a`, 27/11/2026), com a CI de push 3/3
verde (run 45995281985). A branch de trabalho reunia commits das três; a integração usou um commit único
com a declaração `Spec-Kit-Entrega: T213, T214, T215`. A PR #206 (rascunho da T213) ficou redundante.
Os registros acima de "aguarda publicação", "empilhada" e "só local" valem como histórico.

## Pesquisas — T216 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                      |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| T216   | **Integrada** (PR #208, squash `41a586c`) | Lista, 12 modelos, assistentes, resultados, exportações, resposta pelo link e aba da ficha. |

**Decisão:** [t216-pesquisas.md](../docs/decisions/t216-pesquisas.md).

**Integração:** PR #208, squash `41a586c` (28/11/2026), CI de push 3/3 verde (run 46158687933).

## Documentos da ficha — T217 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                 |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------- |
| T217   | **Integrada** (PR #209, squash `606b82a`) | Revisão completa da aba Documentos da ficha: funcionalidades, regras e cenários reais. |

**Decisão:** [t217-documentos-ficha.md](../docs/decisions/t217-documentos-ficha.md).

**Integração:** PR #209, squash `606b82a` (29/11/2026), CI de push 3/3 verde (run 46267854241).

## Desenvolvimento da ficha — T218 (integrada)

| Tarefa | Estado                                    | Escopo                                                                  |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------- |
| T218   | **Integrada** (PR #210, squash `a5420d0`) | Aba Desenvolvimento da ficha: funcionalidades, regras e cenários reais. |

**Decisão:** [t218-desenvolvimento-ficha.md](../docs/decisions/t218-desenvolvimento-ficha.md).

**Integração:** PR #210, squash `a5420d0` (30/11/2026).

## Comentários da ficha — T219 e T220 (integradas)

| Tarefa | Estado                                    | Escopo                                                                        |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------- |
| T219   | **Integrada** (PR #211, squash `0930126`) | Aba Comentários da ficha: notas do RH e DP com texto rico, edição e exclusão. |
| T220   | **Integrada** (PR #211, squash `0930126`) | Importação de colaboradores no modelo em blocos, na empresa selecionada.      |

**Decisões:** [t219-comentarios-ficha.md](../docs/decisions/t219-comentarios-ficha.md) e
[t220-importacao-modelo-colaboradores.md](../docs/decisions/t220-importacao-modelo-colaboradores.md).

**Integração:** PR #211, squash `0930126` (30/11/2026), CI de push 3/3 verde (run 46450206982).

## E-mail do sistema — T221 (integrada)

| Tarefa | Estado                                    | Escopo                                                                         |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------ |
| T221   | **Integrada** (PR #212, squash `4704c7c`) | Envio de e-mail por SMTP e ligação das funcionalidades que dependem de e-mail. |

**Decisão:** [t221-email-sistema.md](../docs/decisions/t221-email-sistema.md).

## Reuniões 1:1 — T222 (integrada)

| Tarefa | Estado                                    | Escopo                                                                         |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------ |
| T222   | **Integrada** (PR #213, squash `15a3506`) | Reuniões 1:1 no Desenvolvimento: registro, histórico, entregáveis e lembretes. |

**Decisão:** [t222-reunioes-1a1.md](../docs/decisions/t222-reunioes-1a1.md).

## Relatório do ano em PDF — T223 (integrada)

| Tarefa | Estado                                    | Escopo                                                        |
| ------ | ----------------------------------------- | ------------------------------------------------------------- |
| T223   | **Integrada** (PR #214, squash `a5f16cc`) | Relatório anual do time em PDF, gerado a partir do Dashboard. |

**Decisão:** [t223-relatorio-anual-pdf.md](../docs/decisions/t223-relatorio-anual-pdf.md).

## Portal do colaborador — T224 (integrada)

| Tarefa | Estado                                    | Escopo                                                                  |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------- |
| T224   | **Integrada** (PR #215, squash `8f5b014`) | Portal do colaborador: convite, ativação, autoatendimento e aprovações. |

**Decisão:** [t224-portal-colaborador.md](../docs/decisions/t224-portal-colaborador.md).

## Mural do Portal — T225 (integrada)

| Tarefa | Estado                                    | Escopo                                                                        |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------- |
| T225   | **Integrada** (PR #216, squash `d6a7d22`) | Mural do Portal: comunicados, eventos e enquetes, curtidas e comentários, RH. |

**Decisão:** [t225-mural-portal.md](../docs/decisions/t225-mural-portal.md).

## E-mails do sistema — T226 (integrada)

| Tarefa | Estado                                    | Escopo                                                                            |
| ------ | ----------------------------------------- | --------------------------------------------------------------------------------- |
| T226   | **Integrada** (PR #217, squash `2cea5b7`) | E-mails do sistema em paridade com a referência: acesso, aprovações, engajamento. |

**Decisão:** [t226-emails-sistema.md](../docs/decisions/t226-emails-sistema.md).

## Versão e novidades — T227 (integrada)

| Tarefa | Estado                                    | Escopo                                                                           |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------- |
| T227   | **Integrada** (PR #218, squash `cad4838`) | Versão v1.0.0, Sobre o Evolli, Configurações › Novidades e aviso de versão nova. |

**Decisão:** [t227-versao-novidades.md](../docs/decisions/t227-versao-novidades.md).

## E2E de auditoria sem falso positivo — T228 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                     |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| T228   | **Integrada** (PR #219, squash `1b402cf`) | Provas e2e de "valor não vazou" sem oscilar por UUID ou instante ISO (CI run 47359387174). |

## Recrutamento — T229 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                  |
| ------ | ----------------------------------------- | --------------------------------------------------------------------------------------- |
| T229   | **Integrada** (PR #220, squash `6c1696c`) | Vagas, funil de candidatos, páginas públicas, e-mails ao candidato e banco de talentos. |

**Decisão:** [t229-recrutamento.md](../docs/decisions/t229-recrutamento.md).

## Organograma de colaboradores — T230 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                 |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------- |
| T230   | **Integrada** (PR #221, squash `c881e72`) | Aba Organograma com a árvore por gestor direto, modo de edição e gestor na importação. |

**Decisão:** [t230-organograma.md](../docs/decisions/t230-organograma.md).

## Recrutamento (fatia 2) — T231 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                                        |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| T231   | **Integrada** (PR #222, squash `ae8e54c`) | Indicadores da vaga, editor da página de carreiras, importação de currículos, QR code, exportação e pesquisa. |

**Decisão:** [t231-recrutamento-fatia-2.md](../docs/decisions/t231-recrutamento-fatia-2.md).

## Recrutamento (pente fino) — T232 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                                           |
| ------ | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| T232   | **Integrada (PR #224, squash `6d624d7`)** | Pente fino tela por tela do Recrutamento (Vagas e Banco de talentos) contra a referência, lista R-127 em diante. |

**Decisão:** [t232-recrutamento-pente-fino.md](../docs/decisions/t232-recrutamento-pente-fino.md).

## Estrutura organizacional — T233 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                                   |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| T233   | **Integrada (PR #223, squash `a56c35a`)** | Estrutura organizacional numa página só, no padrão de lista, janela, filtro e pílula dos demais módulos. |

**Decisão:** [t233-estrutura-organizacional.md](../docs/decisions/t233-estrutura-organizacional.md).

## Calendário do RH — T234 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                                      |
| ------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| T234   | **Integrada (PR #225, squash `6412da8`)** | Calendário do RH (Mês, Semana, Lista, Ausências, eventos, Pendências) e pente fino do calendário do Portal. |

**Decisão:** [t234-calendario.md](../docs/decisions/t234-calendario.md).

## E-mails do sistema — T235 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                                   |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| T235   | **Integrada (PR #226, squash `2984ea5`)** | Aviso de candidatura, assuntos próprios, holerite, resumo diário de prazos, preferência e padrão visual. |

**Decisão:** [t235-emails-recrutamento.md](../docs/decisions/t235-emails-recrutamento.md).

## Hub de Benefícios fora do menu — T236 (integrada)

| Tarefa | Estado                                    | Escopo                                                                           |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------- |
| T236   | **Integrada (PR #227, squash `8d52e6a`)** | Tirar do menu lateral o item "Hub de Benefícios", que não será usado no momento. |

**Decisão:** [t236-desabilitar-hub-de-beneficios.md](../docs/decisions/t236-desabilitar-hub-de-beneficios.md).

## Envios e downloads sem antivírus em uso — T237 (integrada)

| Tarefa | Estado                                    | Escopo                                                                                                         |
| ------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| T237   | **Integrada (PR #228, squash `3cd4fb9`)** | Sem antivírus em uso, nenhum envio é travado e os arquivos abrem normalmente, em todos os módulos com arquivo. |

**Decisão:** [t237-upload-sem-antivirus.md](../docs/decisions/t237-upload-sem-antivirus.md).

## Módulo Suporte — T238 (integrada)

| Tarefa | Estado                                     | Escopo                                                                                             |
| ------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| T238   | **Integrada (PR #229, squash `67d44395`)** | Módulo Suporte: abertura e acompanhamento de chamados, conversa, anexos, avisos e visão por papel. |

**Decisão:** [t238-suporte.md](../docs/decisions/t238-suporte.md).

## Arquivos do sistema no R2 — T239 (integrada)

| Tarefa | Estado                                     | Escopo                                                                                                   |
| ------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| T239   | **Integrada (PR #230, squash `60bc1996`)** | Todo arquivo do sistema no R2: variáveis do ambiente chegam ao processo e a foto de perfil sai do banco. |

**Decisão:** [t239-arquivos-no-r2.md](../docs/decisions/t239-arquivos-no-r2.md).

## Permissões de acesso nos padrões do sistema — T240 (integrada)

| Tarefa | Estado                                     | Escopo                                                                                           |
| ------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| T240   | **Integrada (PR #231, squash `85c55052`)** | Tela Segurança › Permissões de acesso reorganizada com os padrões visuais do sistema; sem regra. |

**Decisão:** [t240-permissoes-de-acesso.md](../docs/decisions/t240-permissoes-de-acesso.md).

## Módulo Roadmap — T241 (integrada)

| Tarefa | Estado                                     | Escopo                                                                            |
| ------ | ------------------------------------------ | --------------------------------------------------------------------------------- |
| T241   | **Integrada (PR #232, squash `7835f3e5`)** | Módulo Roadmap: itens por situação, regras e visão por papel, igual à referência. |

**Decisão:** [t241-roadmap.md](../docs/decisions/t241-roadmap.md).

## Regra única de senha — T243 (integrada)

| Tarefa | Estado                                     | Escopo                                                                                     |
| ------ | ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| T243   | **Integrada (PR #233, squash `19b9a885`)** | Uma só política de senha no painel e no Portal: 12+ caracteres, letra e número, sem comum. |

**Decisão:** [t243-regra-unica-senha.md](../docs/decisions/t243-regra-unica-senha.md).

## Modelos de e-mail: boas-vindas da conta e convite do Portal — T244 (integrada)

| Tarefa | Estado                                     | Escopo                                                                                     |
| ------ | ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| T244   | **Integrada (PR #234, squash `f6f1d58c`)** | Boas-vindas da conta do painel e convite do Portal na estrutura dos modelos de referência. |

**Decisão:** [t244-modelos-email.md](../docs/decisions/t244-modelos-email.md).

## Permissões de acesso: proteções de conta e credencial — T242 (integrada)

| Tarefa | Estado                                     | Escopo                                                                                                                |
| ------ | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| T242   | **Integrada (PR #235, squash `31676f9c`)** | Verificação dos papéis e permissões; fatia 1 aprovada (R-221 a R-227, R-226 adiada): proteções de conta e credencial. |

**Decisão:** [t242-perfis-e-parametrizacao-de-acesso.md](../docs/decisions/t242-perfis-e-parametrizacao-de-acesso.md).

## Convites pendentes em Contas de acesso — T245 (integrada)

| Tarefa | Estado                                     | Escopo                                                                                           |
| ------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| T245   | **Integrada (PR #236, squash `67953661`)** | Convite pendente com reenviar e cancelar, e último acesso, em Contas de acesso (parte da R-233). |

**Decisão:** [t245-convites-pendentes.md](../docs/decisions/t245-convites-pendentes.md).

## Senha com mínimo de 8 caracteres — T246 (integrada; PR #237)

| Tarefa | Estado        | Escopo                                                                                   |
| ------ | ------------- | ---------------------------------------------------------------------------------------- |
| T246   | **Integrada** | Mínimo da senha de 12 para 8 caracteres em todas as contas; letra, número e lista comum. |

Integrada em `main` pela PR #237 (squash `3963f23d`, 10/12/2026); convergida no primeiro commit da T248.

**Decisão:** [t246-senha-minimo-8.md](../docs/decisions/t246-senha-minimo-8.md).

## Ajustes da 1ª revisão da homologação pelo RH — T247 (integrada; PR #246)

| Tarefa | Estado        | Escopo                                                                                     |
| ------ | ------------- | ------------------------------------------------------------------------------------------ |
| T247   | **Integrada** | Ajustes e otimizações apontados pelo RH na homologação; fecha com nova versão e Novidades. |

Integrada em `main` pela PR #246 (squash `2aa81161`, 15/12/2026); convergida no primeiro commit da T261.

**Decisão:** [t247-ajustes-homologacao-rh.md](../docs/decisions/t247-ajustes-homologacao-rh.md).

## Animação própria no painel da tela de entrada — T248 (integrada; PR #238)

| Tarefa | Estado        | Escopo                                                                                          |
| ------ | ------------- | ----------------------------------------------------------------------------------------------- |
| T248   | **Integrada** | Painel da entrada com os dias do mês acendendo em ondas, frases em destaque, pontinhos e pausa. |

Integrada em `main` pela PR #238 (squash `2a563874`, 11/12/2026); convergida no primeiro commit da T249.

**Decisão:** [t248-animacao-entrada.md](../docs/decisions/t248-animacao-entrada.md).

## Recrutamento: campos, espaços e ícones de Vagas e Banco — T249 (integrada; PR #239)

| Tarefa | Estado        | Escopo                                                                                      |
| ------ | ------------- | ------------------------------------------------------------------------------------------- |
| T249   | **Integrada** | Campos, espaços, abas, barras e tabelas de Vagas e do Banco de talentos como na referência. |

Integrada em `main` pela PR #239 (squash `cc7ea917`, 11/12/2026); convergida no primeiro commit da T251.

**Decisão:** [t249-recrutamento-campos-espacos.md](../docs/decisions/t249-recrutamento-campos-espacos.md).

## Módulo Auditoria: consulta da trilha — T250 (em andamento; sem PR)

| Tarefa | Estado           | Escopo                                                             |
| ------ | ---------------- | ------------------------------------------------------------------ |
| T250   | **Em andamento** | Segurança › Registros de auditoria (só master), na própria branch. |

Em andamento na própria branch (`claude/t250-auditoria-consulta`), em paralelo à T251.

## Fila de e-mail: testes determinísticos — T251 (integrada; PR #240)

| Tarefa | Estado        | Escopo                                                                               |
| ------ | ------------- | ------------------------------------------------------------------------------------ |
| T251   | **Integrada** | Um relógio só para a fila de e-mail e janela do aviso agrupado contada do 1º evento. |

Integrada em `main` pela PR #240 (squash `30ed16a4`, 11/12/2026); convergida no primeiro commit da T252.

**Decisão:** [t251-fila-email-relogio-unico.md](../docs/decisions/t251-fila-email-relogio-unico.md).

## Animações de espera — T252 (integrada; PR #241)

| Tarefa | Estado        | Escopo                                                                                          |
| ------ | ------------- | ----------------------------------------------------------------------------------------------- |
| T252   | **Integrada** | Abertura com a marca pulsando e barra no topo, esqueleto, anel nos botões e barra de progresso. |

Integrada em `main` pela PR #241 (squash `237074aa`, 14/12/2026); convergida no primeiro commit da T261.

**Decisão:** [t252-animacoes-de-espera.md](../docs/decisions/t252-animacoes-de-espera.md).

## Segurança › Sessões no sistema — T253 (em andamento; sem PR)

| Tarefa | Estado           | Escopo                                             |
| ------ | ---------------- | -------------------------------------------------- |
| T253   | **Em andamento** | Quem está conectado agora, na própria branch dela. |

Em andamento na própria branch (`claude/t253-sessoes-no-sistema`).

## Dependências de produção — T254 (integrada; PR #242)

| Tarefa | Estado        | Escopo                                                                                     |
| ------ | ------------- | ------------------------------------------------------------------------------------------ |
| T254   | **Integrada** | Alertas confirmados um a um; overrides só dentro da versão principal; majors para decisão. |

Integrada em `main` pela PR #242 (squash `1b41420f`, 17/12/2026); convergida na T262.

**Decisão:** [t254-dependencias-producao.md](../docs/decisions/t254-dependencias-producao.md).

## E2E: contagem global da fila e teto de processos — T255 (integrada; PR #243)

| Tarefa | Estado        | Escopo                                                                             |
| ------ | ------------- | ---------------------------------------------------------------------------------- |
| T255   | **Integrada** | Reuniões 1:1 compara a fila antes e depois; e2e com no máximo 4 processos (local). |

Integrada em `main` pela PR #243 (squash `54a56aab`, 17/12/2026); convergida na T262.

**Decisão:** [t255-e2e-contagem-global.md](../docs/decisions/t255-e2e-contagem-global.md).

## Nodemailer 6 → 10 — T256 (integrada; PR #244)

| Tarefa | Estado        | Escopo                                                                          |
| ------ | ------------- | ------------------------------------------------------------------------------- |
| T256   | **Integrada** | `nodemailer` 10.6.6 na API (autorizado em 14/12/2026); sai `@types/nodemailer`. |

Integrada em `main` pela PR #244 (squash `b19a5984`, 17/12/2026); convergida na T262.

**Decisão:** [t256-nodemailer-10.md](../docs/decisions/t256-nodemailer-10.md).

## Ciclo de avaliação (plano) — T257 (aberta; sem PR)

| Tarefa | Estado     | Escopo                                |
| ------ | ---------- | ------------------------------------- |
| T257   | **Aberta** | Planejamento, na própria branch dela. |

## Folha de Pagamento — T258 (integrada; PR #249)

| Tarefa | Estado        | Escopo                                                                                                                                        |
| ------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| T258   | **Integrada** | Folha por competência: planilha, colunas, INSS e IRRF para conferência, faltas e DSR, conferência, fechamento, reabertura e holerites em PDF. |

Integrada em `main` pela PR #249 (squash `7fded2ea`, 17/12/2026); convergida na atualização das PRs
#242 a #245 e #247 com a `main`. Validada na cópia de homologação.

Aguardam a contabilidade e o DP: tabela do INSS de 2027, regra de faltas e DSR, salário
proporcional, PLR, dependentes no IR e o PDF real de holerite.

**Decisão:** [t258-folha-de-pagamento.md](../docs/decisions/t258-folha-de-pagamento.md).

## Ambiente da API conferido na subida — T259 (integrada; PR #245)

| Tarefa | Estado        | Escopo                                                                                 |
| ------ | ------------- | -------------------------------------------------------------------------------------- |
| T259   | **Integrada** | Aviso no log da subida para variável fora da forma; nomes só; padrões e regras iguais. |

Integrada em `main` pela PR #245 (squash `567e0d33`, 17/12/2026); convergida na T262.

**Decisão:** [t259-ambiente-validado.md](../docs/decisions/t259-ambiente-validado.md).

## Testes da web sem avisos do React e do jsdom — T260 (integrada; PR #247)

| Tarefa | Estado        | Escopo                                                                                     |
| ------ | ------------- | ------------------------------------------------------------------------------------------ |
| T260   | **Integrada** | Os testes esperam o que a tela ainda carrega; console não silenciado; verificações iguais. |

Integrada em `main` pela PR #247 (squash `6d8197b7`, 17/12/2026); convergida na T262.

**Decisão:** [t260-testes-web-sem-avisos.md](../docs/decisions/t260-testes-web-sem-avisos.md).

## Aviso de versão nova sem configuração — T261 (integrada; PR #248)

| Tarefa | Estado        | Escopo                                                                              |
| ------ | ------------- | ----------------------------------------------------------------------------------- |
| T261   | **Integrada** | O build grava a própria versão e o aviso lê dali; data da versão igual à Novidades. |

Integrada em `main` pela PR #248 (squash `03f481c3`, 17/12/2026); convergida na atualização da T258 com a `main`.

**Decisão:** [t261-aviso-nova-versao.md](../docs/decisions/t261-aviso-nova-versao.md).

## INSS de 2027 e versão 1.2.0 — T262 (integrada; PR #250)

| Tarefa | Estado        | Escopo                                                                                  |
| ------ | ------------- | --------------------------------------------------------------------------------------- |
| T262   | **Integrada** | Tabela prevista do INSS de 2027, sempre marcada como previsão, e a v1.2.0 em Novidades. |

Integrada em `main` pela PR #250 (squash `6ac1a50f`, 17/12/2026); convergida no primeiro commit da T263.

**Decisão:** [t258-folha-regras-legais.md](../docs/decisions/t258-folha-regras-legais.md), seção 1.1.

## Quadro de colaboradores: totais no tamanho certo — T263 (integrada; PR #251)

| Tarefa | Estado        | Escopo                                                                                           |
| ------ | ------------- | ------------------------------------------------------------------------------------------------ |
| T263   | **Integrada** | Entradas, Saídas e Saldo com largura limitada, à direita; teste da troca de empresa sem corrida. |

Integrada em `main` pela PR #251 (squash `9ca07f50`, 17/12/2026); convergida no primeiro commit da T264.

**Decisão:** [t263-quadro-totais.md](../docs/decisions/t263-quadro-totais.md).

## Dashboard: cards do time, atalhos e topo do resumo — T264 (integrada; PR #252)

| Tarefa | Estado        | Escopo                                                                                   |
| ------ | ------------- | ---------------------------------------------------------------------------------------- |
| T264   | **Integrada** | Quem é o time completo, lista de quem falta, botão da Folha e os dois quadros no resumo. |

Integrada em `main` pela PR #252 (squash `4abd50f5`, 17/12/2026); convergida no primeiro commit da T267.

**Decisão:** [t264-cards-do-time.md](../docs/decisions/t264-cards-do-time.md).

## Campos antigos ainda lidos (mapa) — T265 (aberta; sem PR)

| Tarefa | Estado     | Escopo                                           |
| ------ | ---------- | ------------------------------------------------ |
| T265   | **Aberta** | Mapa dos campos antigos, na própria branch dela. |

## Custo de pessoas com a folha fechada — T266 (em andamento; sem PR)

| Tarefa | Estado           | Escopo                                               |
| ------ | ---------------- | ---------------------------------------------------- |
| T266   | **Em andamento** | Cards de custo do Dashboard, na própria branch dela. |

## Dashboard: retrato do time com todos os grupos — T267 (em andamento; sem PR)

| Tarefa | Estado           | Escopo                                                                                                         |
| ------ | ---------------- | -------------------------------------------------------------------------------------------------------------- |
| T267   | **Em andamento** | Gênero, gerações, idade e gênero e escolaridade com todos os grupos na tela; PDF anual com o sigilo de sempre. |

**Decisão:** [t267-retrato-do-time.md](../docs/decisions/t267-retrato-do-time.md).
