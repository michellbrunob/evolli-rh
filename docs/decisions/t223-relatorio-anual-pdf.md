# T223 — Relatório do ano em PDF

**Data:** 01/12/2026 · **Estado:** implementada, commits locais (branch `codex/t223-relatorio-anual`, empilhada sobre a
T222; sem push, PR ou merge).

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

## O que foi feito

### API

- **Fonte única (D4)** — `apps/api/src/dashboard/indicadores-do-ano.ts` (`calcularIndicadoresDoAno`, função pura) e
  `leitura-do-ano.ts` (`indicadoresDoAno(db, empresa, período, hoje)`), que lê só a empresa ativa e deixa de fora quem
  tem desativação vigente. Reaproveita `calculo-ausencias.ts` (dias úteis, períodos aquisitivos, férias vencidas),
  `calculo-resultados.ts` das pesquisas (`montarResultados` com o mínimo aplicado também na visão geral e
  `suprimirGrupos`), a linha do tempo salarial (salário vigente no fim do período, com o `contrato_vinculo` como
  reserva), benefícios, movimentações efetivadas e o perfil pessoal (`dataNascimento`, `sexo`, `escolaridade`) e o
  gestor direto do `ContratoVinculo`.
- **Regras** — ativo no fim do dia `d` = admitido até `d` e sem desligamento efetivado até `d`, então ativos no fim do
  mês = mês anterior + entradas - saídas (por construção). Turnover do mês = saídas ÷ média de ativos (início e fim do
  mês); do ano = saídas ÷ média mensal de ativos. Retenção por trimestre = admitidos no trimestre que seguem ativos no
  fim do período; trimestre sem admissão ou que ainda não começou é "—". Absenteísmo = dias úteis perdidos (licença
  médica, falta justificada, falta sem justificativa e afastamento aprovados) ÷ (pessoas ativas × dias úteis). Ano
  corrente: 1º/jan até hoje (São Paulo); ano encerrado: até 31/dez; ano futuro: 422 (`ano`, `futura`).
- **Sigilo (R-11)** — `distribuir` junta os grupos com menos de 3 pessoas (e o menor visível, quando só um grupo
  ficaria escondido) em "Grupos pequenos", sem nome; células da pirâmide e contagens de benefício com 1 ou 2 pessoas
  viram "menos de 3"; níveis pequenos ficam fora de "mulheres por nível"; resultados de pesquisa só com 3 respostas
  ou mais. Percentuais pelo maior resto (sempre somam 100).
- **PDF (D6)** — `common/pdf/relatorio-paisagem.ts` (cartões arredondados, barras, linha com área, barras
  horizontais, grade de calendário, pontos, barra de progresso e rosca por arcos de Bézier) sobre o gerador próprio,
  que ganhou `caminho()` nas duas cópias (`pdf-simples.ts` e `apps/web/src/arquivos/pdfSimples.ts`, iguais).
  `dashboard/relatorio-anual.pdf.ts` monta 20 páginas: capa, sumário, destaques, 5 capítulos (abertura + páginas),
  "como calculamos" e contracapa; cabeçalho e rodapé (confidencial, data, autor, N / total). Frases por regra em
  `textos-do-relatorio.ts` (D1), sempre a partir do mesmo objeto de indicadores.
- **Rotas** — `GET /v1/dashboard/relatorio-anual/previa?ano=` (selos, páginas reais pela paginação a seco, nome do
  arquivo, segundos estimados) e `GET /v1/dashboard/relatorio-anual.pdf?ano=` (bytes, `Cache-Control: private,
  no-store`, `x-evolli-paginas`). `enviarPdf` foi para `common/pdf/enviar-pdf.ts` (o PDI usa o mesmo).
- **RBAC** — recurso `relatorio_anual` (só `read`): `rh` e `dp` na empresa ativa; o `master_tecnico` pelo acesso
  total, também exigindo empresa ativa no service; os demais papéis, 403.
- **Auditoria (R-13)** — `dashboard.relatorio_anual.exportado` (migration aditiva `20261203100000_relatorio_anual`),
  fail-safe, com `resource_id` = empresa; a prévia não gera evento. Nenhum log com dado pessoal.

- **Marca do Evolli** — os caminhos dos SVGs oficiais (`apps/web/src/assets/brand/`) em vetor
  (`common/pdf/marca-evolli.ts`, conferidos contra os arquivos por teste) pela primitiva nova `caminhoSvg` (M, L, H,
  V, C, Z e relativos; regra par-ímpar), nas duas cópias do gerador: horizontal na capa, símbolo no cabeçalho de toda
  página de conteúdo e horizontal branca na contracapa.

- **Fonte e visual** — a Parkinsans do sistema (`@fontsource/parkinsans` 5.3.0, pesos 400 e 600) embutida como
  TrueType (Type0/CIDFontType2, `FontFile2`), só com os glifos usados (Flate + ASCII85) e com `ToUnicode`: texto
  pesquisável e com acentos; o "−" tipográfico voltou. O TTF sai do WOFF local por `scripts/gerar-fontes-pdf.mjs`
  (licença OFL). Cores pelos tokens do design system, fundo da página em degradê muito leve da marca, cartões com
  canto 12 e fundo levemente azulado, brilho suave nas aberturas de capítulo; tudo vetor (cerca de 340 KB).

### Web

- Menu Exportar do Dashboard: "Relatório do ano em PDF" para `rh`, `dp` e `master_tecnico`.
- `RelatorioDoAno.tsx`: uma janela (`Modal`) com as opções (período, empresa e CNPJ, capítulos com selo e páginas,
  rodapé com páginas, A4 deitado e tempo estimado; Cancelar e Gerar PDF, ocupado durante a geração e com confirmação
  para fechar) e o estado "Relatório pronto" (nome, páginas, tamanho, "Baixar de novo" com o mesmo arquivo e "Abrir").
  O `Modal` ganhou textos opcionais para a confirmação de saída. Conferida a 375 px (sem rolagem horizontal).

### Provas

- Unitários: `indicadores-do-ano.spec.ts`, `relatorio-anual.pdf.spec.ts`, `textos-do-relatorio.spec.ts`,
  `relatorio-paisagem.spec.ts`, `rbac.evaluator.dashboard.spec.ts`; web: `RelatorioDoAno.test.tsx` e o item do menu
  em `DashboardScreen.test.tsx`; e2e: `test/relatorio-anual.e2e-spec.ts` (schema, RBAC 403, prévia, 422/400, PDF sem
  cache e sem nomes, escopo entre empresas, trilha só com ids).
- Mutação (11 de 11 mortas): mínimo do grupo 3 → 2; pirâmide sem esconder; turnover sem base vira 0; "—" vira 0;
  título do quadro com outra precisão; ativo no dia do desligamento; turnover pelos ativos do fim; retenção com todos
  os admitidos; trimestre sem entrada vira 0%; ano corrente até 31/12; ano encerrado só até o mês de hoje.

## Limitações

- **Papel "dono"** — não existe no RBAC (está na diretriz de perfis, tarefa futura); entra quando o perfil existir.
- **Contagem por vínculo** — uma pessoa readmitida no ano conta uma vez por vínculo; a lotação e o salário de quem
  saiu são os da saída; turnover por departamento usa a lotação atual (ou da saída), sem histórico de transferências.
- **Pesquisas** — clima (Clima e Pulso e Clima), eNPS, NR-1 (COPSOQ) e saúde financeira (ISFB) publicadas no ano: o
  relatório mostra adesão e o resultado geral (eNPS ou média 0–10); o detalhe por dimensão da NR-1 fica na pesquisa.
- **Recrutamento e custo** — sem fonte no Evolli: páginas explicativas (D2, D3); por isso Movimentação é sempre
  "dados parciais" e Remuneração no máximo "dados parciais".
- **Absenteísmo** — só feriados nacionais fixos (os mesmos das férias) e só ausências aprovadas.
- **Abas do Dashboard** — ainda não leem a fonte única (D4: só o PDF nesta entrega).
- **Logo da empresa** — o Evolli ainda não guarda logo da empresa cliente (a "marca" da T210 é a do próprio Evolli e
  os temas); a capa mostra só a marca do Evolli até existir esse cadastro.
