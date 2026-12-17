# T258 — Folha de Pagamento: competência, conferência e fechamento controlado

**Data:** 14/12/2026 · **Estado:** em revisão na branch `claude/t258-folha-de-pagamento`, atualizada
em 17/12/2026 com a T261 em `main` (`03f481c3`, PR #248). PR autorizada pela proprietária; merge só
com ordem dela. Separada da T257 (plano do Ciclo de avaliação), que segue na própria branch.

## Objetivo

Dar ao RH/DP um módulo de Folha de Pagamento (Remuneração › Folha de Pagamento) para abrir a
folha de cada competência, incluir as pessoas elegíveis, conferir e lançar proventos e
descontos com origem e histórico, ver a prévia individual e a consolidada com memória de
cálculo, conferir inconsistências e fechar a folha de forma controlada, com reabertura só com
autorização e justificativa. O módulo usa os dados que o Evolli já tem (vínculo, linha do tempo
salarial, Benefícios, Férias e ausências e Documentos) e **não** substitui o cálculo oficial
enquanto as regras abaixo (DF-xx) não forem aprovadas.

## Mapeamento da referência (só leitura)

A referência estava autenticada na conta da própria empresa, sem nenhuma folha criada, e não
havia ambiente nem registro de teste identificado. Clicar num mês ou em "configurar" cria a
folha lá, então **nada foi criado nem alterado**: as telas que só aparecem com dados foram
mapeadas pelo código público do front, sem copiar dados, textos ou layout.

| R        | O que a referência faz                                                                                                   | No Evolli (T258)                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| R-258-01 | Lista anual: um mês por linha, abas de ano, filtros por situação, ações por mês                                          | Sim (lista anual, filtros, abrir/ver)                                              |
| R-258-02 | Configuração única: dia de fechamento, dia de pagamento, quem faz a folha (equipe interna, escritório externo, software) | Sim (Configurações da folha)                                                       |
| R-258-03 | Abrir a folha puxa ativos, salário e benefícios do cadastro; quem fica de fora e por quê                                 | Sim                                                                                |
| R-258-04 | Situações da folha e trava depois de fechada; reabrir para corrigir                                                      | Sim, com conferência, fechamento e reabertura com justificativa                    |
| R-258-05 | Planilha por pessoa com proventos, descontos, informativos (custo da empresa) e líquido                                  | Sim (tabela de pessoas + prévia individual)                                        |
| R-258-06 | Origem de cada valor (cadastro, Benefícios, Férias e ausências, digitado à mão)                                          | Sim, mais o histórico de cada lançamento                                           |
| R-258-07 | Barra de conferência: líquido negativo/zerado, valor digitado à mão, ativo fora da folha                                 | Sim (inconsistências que bloqueiam e alertas que pedem ciência)                    |
| R-258-08 | Incluir e remover pessoas só nesta competência                                                                           | Sim                                                                                |
| R-258-09 | Colunas/rubricas da empresa (sistema e criadas pelo RH) com incidências INSS/FGTS/IRRF                                   | Rubricas da empresa; incidências **aguardam DF-02**                                |
| R-258-10 | Cálculo automático de INSS e IRRF por tabela legal                                                                       | Sim, para conferência: o valor oficial é o da contabilidade e nunca é trocado      |
| R-258-11 | Prévia individual com comparação ao mês anterior e alertas (admitido no mês)                                             | Sim                                                                                |
| R-258-12 | Exportação do mês e resumo para a contabilidade                                                                          | Sim (planilha .xlsx com marca de prévia ou de fechada)                             |
| R-258-13 | Holerites: o RH envia o PDF da contabilidade e cada pessoa vê o próprio no Portal                                        | Situação dos holerites da competência (envio segue pela ficha › Documentos, T224)  |
| R-258-14 | Perfil só de leitura e gestor sem acesso                                                                                 | RH e DP; master técnico com o acesso do RH (decisão de 14/12/2026); demais negados |
| R-258-15 | Aviso quando a folha mudou em outra aba                                                                                  | Sim (versão da folha; 409 e recarga)                                               |

Não testado na referência (exigiria criar registro na conta real): geração da folha, edição de
célula, cálculo, fechamento, reabertura, exportações e envio de holerite.

## Regras desta entrega

- **F1. Competência.** Uma folha por empresa e mês (`AAAA-MM`). Abrir é idempotente: a segunda
  tentativa simultânea recebe a mesma folha, nunca uma cópia.
- **F2. Elegíveis.** Entram os vínculos da empresa ativos em algum dia do mês (admissão até o
  último dia e sem desligamento antes do primeiro). Os demais aparecem em "fora da folha" com o
  motivo. A inclusão e a remoção valem só para a competência.
- **F3. Lançamentos.** Cada valor é um lançamento de uma rubrica, com origem (`cadastro`,
  `beneficio`, `manual`, `contabilidade`), memória de cálculo em texto e histórico (quem, quando,
  antes e depois, justificativa). O salário base vem da linha do tempo salarial (vigente no fim
  do mês); os benefícios vêm do módulo Benefícios (parte do colaborador = desconto; adicional =
  provento). Valor editado à mão deixa de ser substituído pela sincronização.
- **F4. Líquido.** `líquido = Σ proventos − Σ descontos`, em centavos inteiros. Informativos
  (custo da empresa, FGTS informado) não mudam o líquido. Nenhum percentual é aplicado pelo
  Evolli nesta entrega.
- **F5. Férias e ausências.** Entram como ocorrências do mês (tipo e dias no mês), sem valor:
  o valor de férias e afastamentos aguarda DF-05 a DF-07 e é lançado à mão; a falta sem
  justificativa desconta o dia e o DSR (16/12/2026, a confirmar com DP e contabilidade).
- **F6. Conferência.** Bloqueiam o fechamento: líquido negativo e pessoa sem salário base.
  Pedem ciência: líquido zerado, valor digitado à mão, admitido/desligado no mês, alteração
  salarial no mês, ocorrência de férias ou ausência, ativo fora da folha e INSS/IRRF não
  informados para CLT.
- **F7. Situações.** `aberta` → `em_conferencia` (somente leitura) → `fechada` (travada).
  Da conferência dá para voltar para ajustes. Reabrir uma folha fechada exige justificativa
  (10 a 500 caracteres) e o papel RH; volta para `aberta` e fica no histórico.
- **F8. Prévia × oficial.** Folha aberta ou em conferência é sempre "prévia". Fechada é
  "conferida no Evolli". O documento oficial (holerite, guias, eSocial) é do responsável pela
  folha (DF-01, DF-12, DF-13). Nenhuma tela ou arquivo chama a prévia de folha oficial.
- **F9. Permissões.** Recurso próprio `folha_pagamento`. RH e DP leem e operam na empresa
  ativa; reabrir só RH. O master técnico, cargo de confiança, tem acesso total, como em todos
  os módulos (regra geral da T221; decisão da proprietária de 14/12/2026, que substitui a
  restrição inicial desta tarefa); cada leitura vai para a trilha. Gestor,
  financeiro, auditor, DPO e colaborador: negados (o colaborador vê só o próprio holerite no
  Portal, como já é).
- **F10. Auditoria.** Toda mutação e toda consulta da folha vão para a trilha só com ids e
  etiquetas: nunca valor, nome ou justificativa. Os valores ficam no histórico da própria folha,
  protegido pela mesma permissão.
- **F11. Concorrência.** Toda mutação manda a versão da folha que a tela leu. Versão diferente
  recusa com `folha_mudou` (409) e a tela recarrega.
- **F12. Integrações.** Ponto/banco de horas (Secullum) e eSocial aparecem como "não
  conectado — aguardando decisão". Nada é transmitido, pago ou enviado por e-mail pela Folha.

## Decisões pendentes (RH/DP e contabilidade)

| Id    | Decisão                                                                                                      | Efeito enquanto não decidida                                    |
| ----- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| DF-01 | Quem processa a folha oficial (equipe interna, escritório contábil ou software) e o papel do Evolli          | Evolli é conferência e controle; configuração guarda a resposta |
| DF-02 | Lista oficial de rubricas (código, natureza) e incidências INSS/FGTS/IRRF de cada uma                        | Rubricas da empresa sem incidência; nada é calculado            |
| DF-03 | Tabelas legais (INSS, IRRF, dependentes, desconto simplificado, redutor, salário-família) e quem as confirma | INSS, IRRF e FGTS só como valor informado pela contabilidade    |
| DF-04 | Dias de fechamento e de pagamento, e se a competência fecha no último dia do mês                             | Campos da configuração, sem automatismo                         |
| DF-05 | Proporcionalidade de admitido e desligado no mês (divisor 30 ou dias do mês) e alteração salarial no mês     | Salário cheio + alerta pedindo ajuste manual                    |
| DF-06 | Férias: quem lança 1/3, abono, adiantamento e desconto no mês seguinte                                       | Ocorrência sem valor + alerta                                   |
| DF-07 | Faltas, atestados, licenças e afastamentos: o que desconta, DSR, INSS após 15 dias                           | Falta sem justificativa: dia + DSR a 1/30; demais sem valor     |
| DF-08 | Benefícios com desconto em folha e regra de cada um (a empresa não usa VT)                                   | Usa o que o módulo Benefícios já calcula                        |
| DF-09 | Ponto e banco de horas (Secullum): forma de integração, horas extras e adicional noturno                     | Não conectado; lançamento manual                                |
| DF-10 | Arredondamento (por rubrica ou no total)                                                                     | Centavo por lançamento; soma exata                              |
| DF-11 | Responsáveis: quem confere, quem fecha, quem reabre; se exige dupla checagem                                 | RH e DP fecham; só RH reabre                                    |
| DF-12 | Holerite: gerado pelo Evolli ou PDF da contabilidade publicado no Portal                                     | Segue o PDF da contabilidade (T224)                             |
| DF-13 | eSocial: confirmar que a transmissão é da contabilidade                                                      | Evolli não transmite                                            |
| DF-14 | Estágio, PJ, autônomo e intermitente: entram na folha ou ficam em controle à parte                           | Entram todos os vínculos ativos; filtro por tipo                |
| DF-15 | Financeiro: pode ver a folha fechada (para pagar)?                                                           | Negado                                                          |

## Fora do escopo

Cálculo de INSS, IRRF, FGTS, férias, 13º, rescisão e proporcionalidade; geração de holerite
oficial; integração com Secullum, contabilidade ou eSocial; pagamento, remessa bancária e envio
de e-mail; exclusão de folha; importação de planilha da contabilidade.

## Impacto

- Banco: tabelas `folha_configuracao`, `folha_rubrica`, `folha_pagamento`, `folha_pessoa`,
  `folha_lancamento`, `folha_lancamento_historico` e `folha_evento`, com FK composta por
  empresa e sem DELETE para o papel da aplicação nos históricos.
- Trilha: novas ações `folha_*` (migration de enum).
- Web: o item "Folha de Pagamento" deixa de ser "em desenvolvimento".
- O relatório anual deixa de afirmar que a folha é feita fora do Evolli só quando DF-01 for
  decidida (sem mudança nesta entrega).

## Progresso (14/12/2026)

Primeira entrega da branch (as seguintes estão na paridade com a referência):

1. **API** — tabelas e migration, recurso `folha_pagamento` (RH e DP na própria empresa; só o
   RH e o master técnico reabrem), abertura idempotente, elegíveis, salário da linha do
   tempo salarial e valores de Benefícios com origem e memória, lançamentos manuais e valores
   informados pela contabilidade, ajuste com justificativa, versão contra outra aba,
   conferência, fechamento com ciência, reabertura com justificativa, holerites da competência
   (PDFs já enviados na ficha) e trilha só com ids e etiquetas. Tipo de exportação
   `folha_de_pagamento`.
2. **Web** — Remuneração › Folha de Pagamento vira módulo (RH e DP): competências do ano,
   folha da competência (pessoas, filtros, conferência, por rubrica, fora da folha, holerites,
   histórico), prévia individual (lançamentos, origem, memória, histórico, ocorrências),
   configuração (quem faz, datas, rubricas, integrações "não conectadas, aguardando decisão")
   e planilha marcada como prévia ou fechada, registrada na trilha antes do download.
3. **Validação na prévia própria** (banco Docker próprio, seed sintético): configurar, abrir
   dezembro, lançar INSS informado, enviar para conferência, fechar com ciência, reabrir com
   justificativa e histórico; 1440 px e 375 px sem rolagem lateral.
4. **Master técnico (14/12/2026)** — por decisão da proprietária, o master técnico passa a ter
   na Folha o acesso do RH (menu, leitura, lançamentos, condução e reabertura), na empresa
   ativa. Validado na homologação.

Testes: regras (54), RBAC da Folha, e2e da Folha (18 cenários: banco, permissões,
configuração, abertura e corrida, isolamento entre empresas, lançamentos, versão, conferência,
fechamento, reabertura, holerites e trilha), tela (17) e menus.

Não testado: nada foi executado na referência além da leitura (não há ambiente de teste
identificado); upload real de holerite (antivírus e armazenamento indisponíveis na prévia);
integrações (não existem — aguardam DF-01, DF-09, DF-13).

## Holerites (16/12/2026)

Entrega 7: do PDF da contabilidade ao Portal do colaborador. O detalhe está em
[t258-folha-paridade-referencia.md](t258-folha-paridade-referencia.md) (P-47 a P-52).

Validado em ambiente isolado, com pessoas e PDFs sintéticos: envio de PDF e .zip, página com duas
pessoas, página escaneada, PDF de outro mês, conferência, junção de página, PDF de uma pessoa só,
publicação sem e-mail, retirada, download em .zip e confirmação pelo Portal.

Não testado: PDFs reais da contabilidade (o formato de cada sistema de folha pode variar), envio de
e-mail de verdade e, na homologação, o envio e a publicação de holerites.

## Cópia de homologação (17/12/2026)

Validada só em leitura, sem alterar a folha de dezembro de 2026: telas, janelas e larguras de 340 a
1920 px. Salvar, fechar e publicar foram validados apenas no ambiente isolado, com dados sintéticos.
