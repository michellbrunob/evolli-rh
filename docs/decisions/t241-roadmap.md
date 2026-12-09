# T241 — Módulo Roadmap

**Data:** 09/12/2026 · **Estado:** em andamento na branch `claude/t240-roadmap`, a partir do squash
da T240 em `main` (`85c55052`, PR #231). Sem PR. Mapeada como T240; renumerada para T241 (e R-209 a
R-220) porque a T240 e R-199 a R-208 ficaram com Permissões de acesso, integrada antes.

## Objetivo

O item **Roadmap** do rodapé do menu deixa de ser "Em desenvolvimento" e vira o quadro público do
que o Evolli está planejando, construindo e entregando. Quem usa o painel acompanha os itens, curte
os que quer ver primeiro e envia sugestões de melhoria. A equipe do Evolli (contas master técnico)
aprova, recusa, organiza e destaca os itens numa tela de curadoria.

## Mapeamento

Telas e regras levantadas na referência pelo código público do front (rotas, componentes, textos,
situações, consultas e validações). A referência tem duas telas: o quadro da empresa e a curadoria
do fornecedor. Não há lado do Portal do colaborador, aviso por e-mail nem ligação com notas de
versão.

## Decisões da proprietária (09/12/2026)

- **D1 Curadoria:** só as contas master técnico aprovam, recusam, movem, destacam e excluem itens;
  um roadmap único do produto.
- **D2 E-mails:** nenhum aviso por e-mail, igual à referência; o master vê as pendentes na
  curadoria.
- **D3 Novidades:** sem ligação com Configurações › Novidades.
- **D4 Colunas:** Ideias, Planejado, Em desenvolvimento e Entregue.

## Requisitos (R-xx)

- **R-209 Menu e acesso.** Rodapé › Roadmap abre o módulo (`roadmap`). Todo perfil do painel (dono,
  RH, DP, financeiro, gestor) vê o quadro, curte e envia sugestões. O master técnico vê a curadoria
  (R-217). O Portal do colaborador não tem Roadmap.
- **R-210 Um roadmap só.** O quadro é do produto: os mesmos itens para todas as empresas. Curtidas e
  sugestões são por conta.
- **R-211 Cabeçalho.** Título "Roadmap", subtítulo próprio e o botão principal **Sugerir melhoria**.
- **R-212 Quadro.** Quatro colunas, nesta ordem: **Ideias**, **Planejado**, **Em desenvolvimento** e
  **Entregue**, cada uma com a marca de cor, o título e a contagem. Coluna sem item: "Nenhum item".
  Itens do mais novo para o mais antigo. Esqueleto ao carregar e erro com convite a atualizar. No
  celular, as colunas rolam na horizontal.
- **R-213 Cartão.** Título (até 2 linhas), descrição (até 2 linhas), selo **Destaque** com estrela
  quando destacado e o botão de curtir com coração e o total de curtidas. Curtido pela conta: coração
  preenchido e botão pressionado; ao clicar, o coração pulsa.
- **R-214 Curtir.** Alterna curtir e descurtir; uma curtida por conta e item; o total soma todas as
  contas. Só itens visíveis no quadro podem ser curtidos.
- **R-215 Sugerir melhoria.** Painel lateral com o campo "Qual melhoria ou ajuste você quer
  sugerir?" (até 500 caracteres, contador) e **Enviar sugestão** ("Enviando…"; desabilitado vazio).
  Enviada: confirmação de que a equipe do Evolli vai analisar e que, aprovada, a sugestão aparece no
  quadro; **Fechar**. Fechar o painel limpa o campo. A sugestão entra como **Pendente**, com o título
  igual aos primeiros 100 caracteres do texto.
- **R-216 Visibilidade.** Itens Pendentes e Recusados não aparecem no quadro dos usuários, nem para
  quem sugeriu.
- **R-217 Curadoria (master).** Título próprio e, só quando há pendentes, o bloco **Pendentes de
  aprovação (N)** com busca (título ou texto, sem diferenciar acento nem maiúscula) e a lista: título
  (com a estrela se destacado), trecho do texto, quem sugeriu (nome, e-mail e empresa), data
  "dd/mm/aaaa às hh:mm" e as ações rápidas **Aprovar para Ideias** (abre a revisão com Ideias já
  escolhido) e **Recusar**. Busca sem resultado: "Nenhum item encontrado". Abaixo, o mesmo quadro de
  quatro colunas; o cartão abre a revisão.
- **R-218 Revisar sugestão (master).** Painel lateral com quem sugeriu (nome, e-mail, empresa, data e
  hora), o texto original (sempre preservado), **Título** (até 100 caracteres), **Descrição** (até
  140 caracteres, contador em alerta perto do limite), **Situação** (Pendente, Ideias, Planejado, Em
  desenvolvimento, Entregue, Recusado) e **Destaque** (interruptor: estrela no cartão). Ações
  **Salvar alterações**, **Recusar** e **Excluir** (com confirmação; apaga o item e as curtidas).
- **R-219 Sem IA.** A opção de melhorar o texto com IA da referência fica fora (diretriz da v1).
- **R-220 Trilha.** Sugestão, revisão, troca de situação, destaque, recusa e exclusão ficam na trilha
  de auditoria, só com ids. Curtidas não entram na trilha.

## Fora de escopo

- Qualquer uso de IA (R-219).
- Comentários nos itens (a referência não tem).
- Avisos por e-mail (D2) e ligação com Novidades (D3).

## Revisão lado a lado (09/12/2026)

Uma rodada, sem achado alto. O achado médio e os baixos foram corrigidos com teste e prova por mutação:

- **Médio — descrição longa travava o "Aprovar para Ideias".** A sugestão gravava o texto inteiro
  (até 500) como descrição, e a revisão só aceita 140. Agora a descrição nasce no limite: vazia
  quando o texto cabe no título, inteira até 140 e, acima disso, cortada na última palavra inteira
  com "…". O texto completo continua no original.
- Curtida: o botão espera a resposta antes do próximo clique.
- "Recusado" escolhido na Situação vale o botão Recusar: tira o destaque e grava a mesma ação na
  trilha.
- A busca das pendentes também procura no texto original.
- O título é cortado por caractere, então um emoji não se parte ao meio.
- Acessibilidade: as contagens viraram texto oculto, e o Destaque é um interruptor.
- O contador da descrição mede o mesmo valor que a validação.
- O botão mostra "Aprovar para Ideias" por extenso.

Também ajustado na prévia: o título da pendente ficava espremido pela coluna do autor. Agora o
autor fica numa linha abaixo do título. O selo Destaque passou para cima do título do cartão, e a
descrição igual ao título não se repete.

Desvios assumidos:

- **R-215:** depois do envio, o botão do rodapé diz **Voltar ao quadro**, porque o painel já tem
  **Fechar** no cabeçalho e dois botões iguais confundem.
- **Recusa definitiva pela tela:** o item recusado sai do quadro e da curadoria e fica só na
  trilha. Por isso a opção Recusado da Situação não volta a aparecer depois de salva.
