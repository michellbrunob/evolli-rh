# T223 — Relatório do ano em PDF

**Data:** 01/12/2026 · **Estado:** em andamento (branch `codex/t223-relatorio-anual`, empilhada sobre a T222).

## Decisões

- **D1** — Sem IA: os resumos são frases geradas por regra a partir dos próprios números, sempre coerentes com eles.
- **D2** — Remuneração: página com salário mediano e faixas do cadastro, benefícios ativos e promoções do ano,
  avisando que o custo total depende da folha.
- **D3** — Blocos sem dados (recrutamento, eNPS e clima não aplicados) viram páginas explicativas, com o que falta e
  como completar no próximo relatório.
- **D4** — Só o PDF nesta entrega; o cálculo anual fica numa fonte única, pronta para alimentar as abas depois.
- **D5** — Retrato por sexo usa o campo fechado `sexo`; vazio é "não informado".
- **D6** — PDF vetorial gerado no servidor com o gerador próprio do projeto (texto pesquisável), sem capturas de tela.

## Requisitos

| ID   | Requisito                                                                                                       |
| ---- | --------------------------------------------------------------------------------------------------------------- |
| R-01 | Menu Exportar do Dashboard ganha "Relatório do ano em PDF" (RH, DP, dono e master).                             |
| R-02 | Janela: título com o ano, período (1º/jan até hoje, ou até 31/dez em ano encerrado), empresa ativa e CNPJ.      |
| R-03 | Lista dos capítulos 01–05 com selo calculado: completo, dados parciais, aguardando fonte, N pesquisas a fazer.  |
| R-04 | Rodapé com o número real de páginas, A4 deitado e o tempo estimado.                                             |
| R-05 | Cancelar e Gerar PDF; durante a geração, o botão fica ocupado e a janela não fecha sem confirmação.             |
| R-06 | Janela "Relatório pronto": nome do arquivo, páginas e tamanho; "Baixar de novo" sem gerar outra vez, e "Abrir". |
| R-07 | Arquivo `relatorio-do-time-<empresa>-<ano>-ate-<dd-mm>.pdf`.                                                    |
| R-08 | Estrutura: capa, sumário, destaques, abertura de capítulo, páginas de capítulo, "como calculamos", contracapa.  |
| R-09 | Cabeçalho com o título e o capítulo; rodapé com confidencialidade, data, autor e página N/total.                |
| R-10 | Valor sem dado aparece como "—" com o motivo, nunca como zero.                                                  |
| R-11 | Grupos com menos de 3 pessoas ficam escondidos ou agrupados (sigilo).                                           |
| R-12 | O mesmo número é idêntico em todas as páginas; plural correto.                                                  |
| R-13 | Auditoria da exportação; resposta sem cache; nenhum dado pessoal nominal.                                       |
| R-14 | "Para completar no próximo relatório": campos vazios do cadastro, com a contagem.                               |
| R-15 | Visão geral: quadro mensal, entradas e saídas, distribuições, retrato por sexo e idade, tempo de casa.          |
| R-16 | Pessoas: pirâmide etária, gerações, escolaridade, pessoas por gestor, mulheres por nível, local, qualidade.     |
| R-17 | Movimentação: turnover mensal e por departamento, tempo de casa no desligamento, retenção por trimestre.        |
| R-18 | Remuneração (D2).                                                                                               |
| R-19 | Clima e saúde: férias (vencidas e a vencer), ausências (% no ano, por tipo, mapa diário), pesquisas e NR-1.     |
