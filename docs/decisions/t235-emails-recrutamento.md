# T235 — E-mails do sistema: Recrutamento, holerite, resumo diário de prazos e padrão visual

**Data:** 07/12/2026 · **Estado:** concluída na branch, PR aberta (a partir do squash da T232,
`6d624d7`, PR #224).

## Objetivo

O mapa de e-mails de 07/12/2026 (referência × Evolli) encontrou estas lacunas:

1. quem cuida da vaga não fica sabendo, por e-mail, que chegou uma candidatura pela página de
   carreiras; só descobre ao abrir o funil;
2. os assuntos dos e-mails ao candidato precisam ser textos próprios do Evolli;
3. o colaborador não recebe aviso quando o RH publica o holerite do mês no Portal;
4. o RH não recebe aviso dos prazos do time (experiência, férias, estágio, exame periódico e
   reajuste), nem pode escolher não receber;
5. os e-mails do sistema não seguem o padrão visual aprovado (D7).

A proprietária aprovou a fatia 1 em 07/12/2026 e, em 08/12/2026, pediu as demais antes da PR
("acelera e finalize as fatias de e-mail"). Ficam fora, com motivo: código por e-mail da pesquisa
identificada e e-mails da admissão digital (módulos que o Evolli ainda não tem), entregável do PDI
enviado pelo colaborador (o Portal ainda não entrega) e código de 2 etapas por e-mail (o Evolli
usa aplicativo).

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
  legível em 375 px. O modelo visual único (`montarEmail`) segue essa ordem desde a fatia 6: pré-cabeçalho, botão
  com seta, selos, endereço para copiar, bloco de segurança opcional, assinatura com monograma em
  texto (sem imagem) e o rodapé com "enviado pelo Evolli em nome da {empresa}", LGPD, motivo e
  ano; todos os e-mails que usam o modelo passam a sair assim.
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
- **D12 — Um resumo diário só.** O e-mail só de férias da fatia 3 virou o resumo diário de
  prazos (08/12/2026): usa os prazos do Calendário (T234), com as mesmas regras de vínculo e
  tipo, e o RH recebe um e-mail por dia em vez de dois.
- **D13 — Para quem.** As contas `rh` e `dp` ativas da empresa que não desligaram o resumo em
  Meu perfil (D17).
- **D14 — O que entra e quando.** Fim da experiência: 7 dias antes e no dia. Prazo para conceder
  férias e fim do estágio: 60, 30, 7 e 0 dias antes. Exame periódico e reajuste: 30 dias antes e
  no dia. Direito a férias e aviso de férias ao colaborador: no dia. Férias vencidas: a cada 30
  dias depois do limite, enquanto houver saldo. Prazo resolvido no Calendário não entra; adiado
  entra só no dia novo.
- **D15 — Formato.** Só quando há item; assunto "Resumo do RH: N prazos para acompanhar hoje"
  (plural pela quantidade); agrupado por tipo, na ordem do Calendário, com "hoje", "em N dias"
  ou "desde"; só nomes, títulos e datas; botão para o Calendário; o rodapé diz onde desligar.
  Pedido único por empresa, dia e destinatário (origem `resumo_prazos`).
- **D16 — Agendador.** Roda de hora em hora (`RESUMO_PRAZOS_INTERVALO_MS`; `0` desliga;
  desligado nos testes) e só envia a partir das 7h de Brasília.
- **D17 — Preferência.** Configurações › Meu perfil › Avisos por e-mail: a caixa "Receber o
  resumo diário de prazos", ligada por padrão, só para RH e DP; grava na hora
  (`PATCH /v1/users/me/avisos-por-email`), sem auditoria (preferência de aviso), e volta ao que
  era se falhar. Migration aditiva `receber_resumo_diario`.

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
| R-12 | Resumo diário com os prazos do Calendário nas antecedências de D14, ao RH e ao DP da empresa (D12, D13).        |
| R-13 | Férias vencidas com saldo entram a cada 30 dias depois do limite (D14).                                         |
| R-14 | Prazo resolvido não entra; adiado entra só no dia novo (D14).                                                   |
| R-15 | Um e-mail por empresa, dia e pessoa, só com item, sem valores; repetir o agendador não duplica (D15).           |
| R-16 | Antes das 7h de Brasília nada sai (D16).                                                                        |
| R-17 | Quem desligou o resumo em Meu perfil não recebe; a caixa só aparece para RH e DP (D17).                         |
| R-18 | Todo e-mail do modelo único segue o padrão de D7, sem imagem nem rastreador.                                    |
