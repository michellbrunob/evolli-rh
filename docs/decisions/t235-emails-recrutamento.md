# T235 — E-mails do Recrutamento, do holerite e dos prazos de férias (fatias 1 a 3 do mapa)

**Data:** 07/12/2026 · **Estado:** concluída na branch, PR aberta (a partir do squash da T232,
`6d624d7`, PR #224).

## Objetivo

O mapa de e-mails de 07/12/2026 (referência × Evolli) encontrou duas lacunas no Recrutamento:

1. quem cuida da vaga não fica sabendo, por e-mail, que chegou uma candidatura pela página de
   carreiras; só descobre ao abrir o funil;
2. os assuntos dos e-mails ao candidato precisam ser textos próprios do Evolli.

3. o colaborador não recebe aviso quando o RH publica o holerite do mês no Portal.

4. o RH não recebe aviso dos prazos de férias: limite para conceder chegando, férias vencidas e
   férias que começam em 30 dias (aviso por escrito ao colaborador, CLT art. 135).

A proprietária aprovou a fatia 1 em 07/12/2026 e pediu as fatias 2 (holerite) e 3 (prazos de
férias) antes da PR, em 08/12/2026. As demais fatias do mapa (resumo diário de prazos,
preferências de notificação, revisão do modelo visual único, código da pesquisa identificada e
admissão digital) ficam para as próximas tarefas.

## Decisões

- **D1 — Quem recebe o aviso de candidatura nova.** A vaga do Evolli não tem campo "responsável";
  quem a criou é quem cuida dela. O aviso vai para a conta que criou a vaga, se estiver ativa e
  ainda tiver acesso à empresa da vaga (a empresa da própria conta ou uma concessão vigente). Sem
  essa conta, vai para as contas `rh` e `dp` ativas da empresa (os mesmos destinatários dos
  pedidos do Portal). Sem migration.
- **D2 — Só candidaturas que chegam de fora.** O aviso sai quando a pessoa se candidata pela
  página de carreiras (origem `formulario`). Cadastro pelo RH, importação de currículos e escolha
  no banco de talentos não avisam: quem fez a ação já sabe.
- **D3 — Sem dados de contato no corpo.** O e-mail leva o nome de quem se candidatou, o título da
  vaga e o botão para a ficha do candidato no painel. Não leva e-mail, telefone, CPF, endereço nem
  currículo (regra geral dos e-mails do sistema, T226).
- **D4 — Um aviso por candidatura.** Pedido único na fila (`origem` + id da candidatura +
  destinatário): repetir o envio nunca duplica. A origem começa com `recrutamento_`, então a
  limpeza do talento (LGPD) apaga o aviso junto.
- **D5 — Falha não derruba a candidatura.** O aviso entra na fila depois da transação; erro na
  fila vira só um log com ids. A resposta ao candidato não muda.
- **D6 — Assuntos próprios** (mesma forma "Assunto: vaga" em todos):
  - confirmação ao candidato: "Recebemos sua candidatura: {vaga}";
  - reprovação: "Retorno do processo seletivo: {vaga}";
  - encerramento da vaga: "Vaga encerrada: {vaga}";
  - convite de pesquisa ao candidato: "Pesquisa do processo seletivo: {vaga}";
  - aviso ao RH: "Novo candidato para {vaga}".
- **D7 — Padrão dos e-mails do sistema (proprietária, 07/12/2026).** Todo e-mail novo ou revisto
  segue esta ordem, com textos, cores e marca do Evolli: assunto com o primeiro nome, a empresa e o
  assunto; pré-cabeçalho com a ação e a validade; título em duas linhas; saudação pelo primeiro
  nome e um parágrafo curto; botão principal com seta e, abaixo, selos curtos (validade, uso
  único); "como funciona" em até três passos, quando houver fluxo; endereço para copiar se o botão
  não abrir; bloco de segurança ("não reconhece? ignore"); assinatura do RH da empresa; rodapé do
  Evolli (o que é, acesso, LGPD, "enviado em nome de", motivo do recebimento e ano); 600 px,
  legível em 375 px. Esta fatia não muda o modelo visual único; a revisão do modelo para esse
  padrão é uma fatia própria.
- **D8 — Aviso de holerite: para quem.** Vai ao e-mail da conta do Portal do colaborador (ligação
  vigente, conta ativa da empresa). Sem conta, nada sai: o botão leva à tela de holerites do
  Portal, que só abre com a conta.
- **D9 — Aviso de holerite: quando.** Só no holerite novo (primeira versão) e só quando o arquivo
  fica liberado para baixar: no envio, se o antivírus aprova na hora; ou depois, quando a
  verificação pendente aprova. A correção (versão nova do mesmo mês) não avisa de novo; um aviso
  por holerite e destinatário (pedido único na fila, origem `holerite_disponivel`).
- **D10 — Aviso de holerite: conteúdo.** Assunto "Seu holerite de {mês de ano} está no Portal";
  primeiro nome, empresa, mês e o botão "Ver meu holerite". Nenhum valor no e-mail.
- **D11 — Antivírus (proprietária, 08/12/2026).** A ligação do verificador de arquivos real
  (ClamAV) fica para um projeto futuro, fora desta tarefa. Enquanto isso, o arquivo enviado fica
  "em verificação", não abre no Portal e o aviso de holerite não sai; quando a verificação
  aprovar, o aviso sai sozinho (D9).
- **D12 — Prazos de férias: para quem.** As contas `rh` e `dp` ativas da empresa (os mesmos
  destinatários dos pedidos do Portal).
- **D13 — Limite para conceder.** Para cada vínculo CLT ativo, cada período aquisitivo completo
  com saldo avisa 60, 30, 7 e 0 dias antes do limite para conceder (fim do período concessivo).
  Estágio, PJ e os demais tipos ficam de fora.
- **D14 — Férias vencidas.** Depois do limite, enquanto houver saldo, um lembrete a cada 30 dias
  (30, 60, 90…), lembrando que os dias concedidos depois do limite são pagos em dobro.
- **D15 — Aviso ao colaborador.** Férias aprovadas que começam daqui a 30 dias lembram o RH de
  comunicar a pessoa por escrito.
- **D16 — Um e-mail por empresa por dia.** Só quando há item; assunto "Férias: N prazos para
  acompanhar hoje" (plural pela quantidade); uma linha por item, na ordem limite, vencidas e
  aviso, só com nome e datas; botão para Colaboradores › Férias e ausências. Pedido único por
  empresa, dia e destinatário (origem `ferias_prazos`).
- **D17 — Agendador.** Roda de hora em hora (`FERIAS_AVISOS_INTERVALO_MS`; `0` desliga; desligado
  nos testes) e só envia a partir das 7h de Brasília.

## Requisitos

| ID   | Requisito                                                                                                       |
| ---- | --------------------------------------------------------------------------------------------------------------- |
| R-01 | Candidatura pela página de carreiras gera um aviso por e-mail a quem criou a vaga (D1, D2).                     |
| R-02 | Conta criadora inativa ou sem acesso à empresa: o aviso vai às contas `rh` e `dp` ativas da empresa (D1).       |
| R-03 | O corpo leva só o nome de quem se candidatou, a vaga e o botão para a ficha do candidato; nada de contato (D3). |
| R-04 | Um aviso por candidatura e destinatário; a limpeza do talento apaga o aviso (D4).                               |
| R-05 | Falha na fila não muda a resposta ao candidato (D5).                                                            |
| R-06 | Cadastro pelo RH, importação e banco de talentos não geram o aviso (D2).                                        |
| R-07 | Assuntos dos e-mails ao candidato e do aviso ao RH com os textos de D6.                                         |
| R-08 | Holerite novo enviado pelo RH e liberado pelo antivírus avisa o colaborador por e-mail (D8, D9).                |
| R-09 | Holerite que esperava o antivírus avisa quando a verificação aprova (D9).                                       |
| R-10 | Um aviso por holerite; a correção do mesmo mês não avisa de novo; nenhum valor no e-mail (D9, D10).             |
| R-11 | Colaborador sem conta no Portal não recebe o aviso (D8).                                                        |
| R-12 | Limite para conceder a 60, 30, 7 e 0 dias avisa o RH e o DP da empresa (D12, D13).                              |
| R-13 | Férias vencidas com saldo avisam a cada 30 dias depois do limite (D14).                                         |
| R-14 | Férias aprovadas que começam em 30 dias lembram o RH de comunicar a pessoa (D15).                               |
| R-15 | Um e-mail por empresa por dia, só com item, sem valores; repetir o agendador não duplica (D16).                 |
| R-16 | Só vínculos CLT ativos; períodos em aquisição ou sem saldo não avisam (D13).                                    |
| R-17 | Antes das 7h de Brasília nada sai (D17).                                                                        |
