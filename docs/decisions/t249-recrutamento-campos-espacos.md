# T249 — Recrutamento: campos, espaços e ícones de Vagas e Banco de talentos

**Data:** 11/12/2026 · **Estado:** em andamento na branch `claude/t249-recrutamento-visual`, a
partir do squash da T248 em `main` (`2a563874`, PR #238). Sem PR.

## Pedido da proprietária (11/12/2026)

Os campos de formulário, os espaçamentos e os ícones de Vagas e do Banco de talentos não seguiam
o padrão da referência. Fazer um novo apanhado tela a tela, medir na referência e adaptar no
Evolli sem quebrar funcionalidades, fluxos nem regras.

## Como foi medido

A referência foi aberta no navegador interno, com a conta da proprietária, e medida pelas
dimensões calculadas da página (lista de vagas, Nova vaga, Banco de talentos) e pelas classes de
tamanho do código público, para as telas sem dados no ambiente dela (linhas da lista e do banco).
Só medidas entram no Evolli: textos, marca, cores e composição continuam do Evolli.

## Itens (R-249-xx)

| Item     | O que mudou                                                                                                                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-249-01 | Campos de texto, áreas de texto, busca e caixas de link do Recrutamento com cantos de campo (8 px) e o texto a 14 px da borda (token novo `--campo-recuo`), como as listas de escolha.                                                                                                        |
| R-249-02 | Campo de uma linha e áreas de texto com a altura dos demais campos do sistema; o campo não fica mais baixo que a lista ao lado.                                                                                                                                                               |
| R-249-03 | Busca com o ícone de 16 px a 14 px da borda e 10 px até o texto; largura fixa de 380 px na lista de vagas, 340 px no banco e 280 px no funil (antes ocupava a linha toda).                                                                                                                    |
| R-249-04 | Contador do título da vaga ("0/200") dentro do campo, à direita.                                                                                                                                                                                                                              |
| R-249-05 | Escolhas em botão (modelo de trabalho, regime, experiência) com cantos de campo (8 px) e 14 px de respiro.                                                                                                                                                                                    |
| R-249-06 | Listas sem escolha (Área, Nível, UF) com o texto suave, como o texto de exemplo dos campos; o texto da lista começa a 14 px da borda.                                                                                                                                                         |
| R-249-07 | "Ordenar: …" da lista de vagas como texto com seta, sem caixa (32 px de altura, fundo só ao passar o mouse ou com a lista aberta); a lista e o visto na escolhida não mudam.                                                                                                                  |
| R-249-08 | Abas sublinhadas de Vagas, da vaga e da pessoa com 28 px entre elas e 16 px até o traço.                                                                                                                                                                                                      |
| R-249-09 | Atalhos do Banco de talentos (Todos, Em processo, Já participaram, Cadastro aberto, Importados) em pílulas, a escolhida cheia, com a contagem num selo; o nome acessível continua "Todos (N)".                                                                                                |
| R-249-10 | Tabelas do Recrutamento com cabeçalho de 44 px e fundo claro; linhas de 72 px na lista de vagas e de 64 px no banco.                                                                                                                                                                          |
| R-249-11 | Banco: iniciais em 34 px, nome em tinta e negrito (sublinha ao passar o mouse), cargo menor logo abaixo.                                                                                                                                                                                      |
| R-249-12 | Lista de vagas: ícone da vaga com cantos de 8 px e etiquetas de 24 px de altura.                                                                                                                                                                                                              |
| R-249-13 | Correção encontrada na conferência: na vaga, o quadro do funil (5 colunas) alargava a coluna da página e a barra de busca e "Quadro / Lista" saíam da tela; agora o quadro rola dentro da página.                                                                                             |
| R-249-14 | Revisão lado a lado: na Nova vaga, rótulo em 230 px e 24 px até o campo, que ocupa o resto do conteúdo (título 483 → 546 px; as 7 escolhas de contrato numa linha); só nesta tela. "Ordenar" do funil com cantos de 8 px e seta de 14 px, como na lista; contador dentro do campo em 12,5 px. |

## O que não muda

- **N1.** A cor da borda dos campos continua a do sistema (`--borda-controle`, contraste mínimo de
  3:1, decisão da T210). A referência usa uma borda bem mais clara, abaixo desse contraste.
- **N2.** Altura dos campos: a do sistema (alvo de toque de 44 px), igual ao cadastro de
  colaborador e às listas de escolha; a referência usa 42 px.
- **N3.** Importação de currículos: na referência a conferência usa leitura automática do
  currículo, fora da v1 (sem IA); a tela do Evolli fica como está.
- **N4.** Fluxos, regras, textos e permissões do Recrutamento não mudam.

## Verificação

- Testes da web do Recrutamento e dos componentes de interface.
- Conferência lado a lado na 5173 em 1440 px: lista de vagas, Nova vaga, vaga e funil, ficha do
  candidato (abas e janela de reprovar), Banco de talentos, pessoa do banco e janela de editar
  dados.
