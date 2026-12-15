# T247 — Ajustes da 1ª revisão da homologação pelo RH

**Data:** 10/12/2026 · **Estado:** em andamento na branch `claude/t247-ajustes-homologacao-rh`, a
partir do squash da T246 em `main` (`3963f23d`, PR #237). Sem PR.

## Objetivo

Registro vivo dos apontamentos do RH na primeira revisão da homologação: um item AJ-xx por
apontamento, com o pedido, a causa encontrada, a decisão e a situação (aberto, em andamento, pronto
ou precisa de decisão). Os apontamentos chegam aos poucos; cada lote atualiza este documento.

Dados pessoais vistos nos exemplos do RH servem só para entender o caso e não entram no
repositório, nos testes, nos commits nem na PR.

## Versão e Novidades (decisão da proprietária, 10/12/2026)

- Os ajustes desta tarefa geram uma nova versão do Evolli e uma entrada em Configurações ›
  Novidades. SemVer: só correções → 1.0.1; com alguma função nova → 1.1.0 (definido no fim, pelo
  que entrar).
- A data da entrada é a do merge.
- A mesma entrada cita os módulos entregues depois da 1.0.0 que ainda não estavam em Novidades:
  Recrutamento, Organograma, Calendário, Estrutura organizacional, Suporte, Roadmap, Permissões de
  acesso e modelos de e-mail.

## Apontamentos

### AJ-01 — Importação de colaboradores recusa departamento e cargo

- **Pedido do RH:** a importação por planilha não passou da conferência: todas as linhas
  voltaram com "não há departamento ativo com esse código na empresa" e "não há cargo ativo com
  esse código na empresa".
- **Causa:** a conferência (`planilhaColaboradores.ts`) aceita só o **código** de um departamento
  ou cargo **já cadastrado e ativo** na empresa. Na empresa da homologação existem apenas dois
  departamentos e um cargo; a planilha trazia o **nome** de um departamento existente (cujo
  código é outro) e departamentos e cargos que ainda não existem. A regra funcionou como
  especificada; o atrito está no fluxo: o RH espera importar sem montar antes toda a estrutura.
- **Decisão (proprietária, 10/12/2026):** aceitar código **ou nome** e criar na própria importação
  os departamentos e cargos que faltam.
  - Departamento, Área, Cargo, Unidade e Centro de custo casam pelo código ou pelo nome, sem acento,
    caixa, espaço ou hífen fazerem diferença. O código vence; nome repetido em dois itens não decide.
  - Na Conferência, a seção "Departamentos e cargos que ainda não existem" lista cada um (tipo,
    código sugerido, nome sugerido e linhas). "Criar …" abre uma janela com o nome editável de cada
    item; ao confirmar, cria um por vez na empresa ativa (com o código da planilha; o servidor gera
    o código quando o valor não cabe no padrão) e confere a planilha de novo.
  - Numa falha (ex.: conta sem permissão), a janela diz qual item e o motivo; os já criados não se
    repetem na nova tentativa. Áreas, unidades e centros de custo que faltam continuam como erro.
  - As mensagens passam a dizer "com esse código ou nome"; o modelo explica a nova regra.
- **Situação:** pronto (testes de unidade e de tela, com prova por mutação).

### AJ-02 — Importação falha na homologação com "Não foi possível ler o arquivo…"

- **Pedido do RH:** depois de criar os departamentos e cargos, a importação passou a mostrar "Não
  foi possível ler o arquivo ou consultar os cadastros da empresa agora. Tente de novo."
- **Causa:** com as linhas válidas, a tela calcula a chave anti-duplicidade de cada linha com
  `crypto.subtle` (SHA-256). O navegador só oferece essa função em contexto seguro (HTTPS ou
  `localhost`); a homologação é aberta pela rede em http, então a chamada quebrava e caía na
  mensagem genérica. Preexistente desde a T209, escondido porque nenhuma linha chegava válida. O
  envio de documentos da ficha tinha o mesmo risco (`crypto.randomUUID`). Uma primeira tentativa
  coincidiu com uma indisponibilidade passageira do banco da homologação (11h48–12h11), que não é
  a causa.
- **Decisão:** bug claro, corrigido direto. `app/criptografiaLocal.ts` usa a Web Crypto quando
  existe e, fora de contexto seguro, um SHA-256 próprio (mesmo resultado, inclusive a mesma chave
  da linha) e um UUID v4 com `getRandomValues`.
- **Situação:** pronto (testes com vetores conhecidos e comparação com a Web Crypto, prova por
  mutação; na prévia, importação concluída com `crypto.subtle` desligado).

### AJ-03 — Importação falha quando o banco da homologação demora a responder

- **Pedido do RH:** a mensagem "Não foi possível ler o arquivo ou consultar os cadastros da
  empresa agora" continuou aparecendo depois do AJ-02.
- **Causa:** o caminho da importação no navegador funciona em http (verificado pela rede). A API
  da homologação registrou falhas de conexão com o banco (tempo esgotado no pool e servidor
  inalcançável) entre 11h48–12h11 e 13h54–14h00, inclusive nas rotinas automáticas, no mesmo
  período em que o Docker da máquina estava sobrecarregado por testes de outras sessões. A
  consulta dos cadastros caía nesses intervalos e a tela mostrava a mensagem genérica.
- **Decisão (proprietária, 10/12/2026):** não pausar os testes das outras sessões; só proteger a
  tela. A busca dos cadastros (só leitura) tenta de novo sozinha depois de falha passageira (5xx,
  429 ou rede), com esperas curtas, até 3 tentativas; recusa do pedido (4xx) não se repete. Se o
  servidor continuar sem responder, a mensagem diz isso e que a planilha não foi alterada,
  separada do erro de leitura do arquivo.
- **Situação:** pronto (testes do helper `api/novaTentativa.ts` e da tela, com prova por mutação).

### AJ-04 — Aba "Em admissão" em Colaboradores

- **Pedido do RH:** a página de Colaboradores não tinha a aba "Em admissão", que a referência
  mostra entre Ativos e Férias e ausências.
- **Causa:** a aba e o grupo no servidor existem desde a T199 (vínculo previsto, sem vínculo
  ativo), mas a T215 escondeu a aba da faixa (só abria pela URL), seguindo o desenho da referência
  daquela época.
- **Decisão:** ajuste visual direto: a aba volta a aparecer sempre, na ordem Ativos, Em admissão,
  Férias e ausências, Escala de trabalho, Organograma, Desligados e Todos, com o total do servidor.
- **Situação:** pronto (testes das abas, do teclado e da página, com prova por mutação).

### AJ-05 — Espaçamentos da página de Colaboradores

- **Pedido do RH:** ajustar os espaçamentos entre as informações como no print da referência
  (busca e Filtrar, vão até a tabela, nome e cargo na linha).
- **Causa:** a busca ocupava a largura toda e empurrava o Filtrar para a outra ponta; entre a
  busca e a tabela havia respiro, divisória e margem somados (52px); o nome era um botão com 44px
  de altura, o que afastava o cargo; o "marcar todos" deixava o cabeçalho da tabela alto.
- **Decisão:** ajuste visual direto, só CSS da tela, acima de 640px: busca com 30rem e Filtrar
  logo ao lado; entre a busca e a tabela só o respiro da grade (17px), sem divisória; nome com
  24px de alvo (mínimo da WCAG), junto do cargo; "marcar todos" com 24px no cabeçalho. No celular,
  nada muda.
- **Situação:** pronto (conferido na prévia em 1600px e no celular; testes da tela verdes).

### AJ-06 — Departamento, área e centro de custo só pelo nome no cadastro

- **Pedido do RH:** no cadastro do colaborador, sem código de departamento, área e centro de
  custo; basta o nome, em cadastro simples, como na referência.
- **Causa:** as listas e a escolha mostravam "CÓDIGO — Nome", e o "+" (cadastro rápido) pedia
  código e nome.
- **Decisão:** na Nova admissão, listas, escolha, resumo e confirmação mostram só o nome; quando
  dois itens da mesma lista têm o mesmo nome (cadastros antigos), o código entra entre parênteses
  só para diferenciar. O "+" pede só o nome, e o servidor gera o código (como na criação pela busca
  desde a T197); nome repetido na empresa é recusado com aviso no campo.
- **Situação:** pronto (testes do seletor, do modal e da tela, com prova por mutação). O desenho
  do seletor igual ao da referência (lista sobreposta, lápis e lixeira, sem "Escolha atual") fica
  no AJ-08.

### AJ-07 — "Salvar rascunho" falhava na Nova admissão

- **Pedido do RH:** ao salvar o rascunho de um colaborador, aparecia "Não foi possível salvar o
  rascunho agora. Os dados digitados continuam aqui."
- **Causa:** a tela mandava os dados do contrato da etapa 2 (nível, gestor, jornada, escala,
  salário, conselho e registro profissional, dependentes e pensão) dentro de `campos`; o servidor
  só aceita esses dados no grupo `contrato` e recusava o rascunho inteiro (400). Sem esses campos
  preenchidos, o rascunho salvava; por isso o erro só aparecia a partir da etapa 2.
- **Decisão:** a tela envia esses dados no grupo `contrato` e os recupera dele ao abrir o
  rascunho. O servidor não muda.
- **Situação:** pronto (teste de envio e de recuperação, com prova por mutação; conferido na
  prévia: o mesmo salário que dava 400 agora salva).

### AJ-08 — Seletor de referência igual à referência (lápis, lixeira, sem "escolha atual")

- **Pedido do RH:** na lista de Departamento (e demais), lápis para editar, lixeira para excluir e
  visto no escolhido; sem o texto "escolha atual" abaixo do campo. Regra de todo o sistema.
- **Decisão (usuária, 2026-12-10):** a lixeira **inativa** (sai das listas, reativa na Estrutura;
  nada é apagado). O servidor recusa quando há colaboradores, áreas ou equipes ligados.
- **Feito:** fechado, o campo mostra o nome escolhido (seta dentro do campo); aberto, vira a busca
  "Buscar ou criar…", com a lista por cima do formulário; "Sem …" no topo tira a escolha (no
  lugar de "Limpar escolha"); visto no escolhido; lápis (renomear, só o nome) e lixeira
  (inativar, com confirmação) para o RH em Departamento, Centro de custo e Unidade. A escolha
  segue anunciada ao leitor de tela, sem texto visível.
- **Situação:** pronto (testes do seletor e da tela, prova por mutação; conferido na prévia). A Área passa ao mesmo seletor no AJ-09; o "+" sai no AJ-09.

### AJ-09 — Sem o "+" ao lado dos campos; Área no mesmo seletor

- **Pedido do RH:** tirar o "+" de ao lado de Departamento e Unidade (como na referência, a
  criação é pela busca "Buscar ou criar…"); a Área com o mesmo seletor, lápis e lixeira.
- **Feito (parte 1):** o "+" e o cadastro rápido saíram da Nova admissão; criar segue pelo
  «Criar …» da busca (T197). A proteção de edição pendente (T189 B1) passou a ser provada com a
  janela de renomear.
- **Feito (parte 2):** a Área usa o mesmo seletor: busca nas áreas do departamento escolhido,
  «Criar área …» (nasce nesse departamento, só com o nome), lápis e lixeira para o RH.
- **Situação:** pronto (testes da tela, prova por mutação).

### AJ-10 — Só o nome nas estruturas, em todo o sistema

- **Pedido do RH:** sem código de cargo, departamento, área, centro de custo e unidade em nenhuma
  tela ou formulário; só o nome, como na referência.
- **Feito:** Estrutura organizacional (lista sem o código, busca "por nome", janelas de criar e
  editar sem o código), filtros de Colaboradores, dados contratuais e histórico funcional da
  ficha, e a importação (modelo "Lotação" pede o nome; a conferência não mostra código). O
  código segue interno, gerado pelo servidor, e a importação ainda aceita código por
  compatibilidade. Códigos de empresa e de jornada ficam como estão.
- **Situação:** pronto (testes das telas afetadas).

### AJ-11 — Sem código de empresa e de jornada

- **Pedido do RH:** tirar também os códigos que ficaram de fora no AJ-10.
- **Feito:** seletor de empresa ativa (sem CNPJ, a linha de baixo fica vazia em vez de
  "Código X"), Meu perfil, painel "Adicionar colaborador", Nova admissão, importação e o rótulo
  da jornada na ficha passam a mostrar só o nome. A busca de empresas ainda acha pelo código.
- **Situação:** pronto (testes das telas afetadas; mutação no seletor: 10 falham).

### AJ-12 — Campos do cadastro iguais à referência

- **Pedido do RH:** o campo "Escala de trabalho" estava grande e desproporcional; conferir
  campos, espaços, tamanhos e ícones dentro dos campos com a referência.
- **Causa:** a linha do cadastro esticava o campo até a altura do rótulo com ajuda em duas
  linhas; a lista usava a seta do navegador, a data tinha o calendário à direita, e "R$",
  "%" e "horas por semana" ficavam fora da caixa na Nova admissão.
- **Feito (medido na referência: campo 42px, cantos 8px, ícones 16px):** campo alinhado ao
  topo da linha; seta própria de 16px à direita nas listas e no seletor de referência;
  calendário de 16px à esquerda na data; prefixo e sufixo dentro da caixa, como na edição, com 42px como os demais; texto a 14px da
  borda esquerda (conferido lado a lado na homologação).
- **Situação:** pronto (testes de pessoas e componentes).
- **Complemento (ícones, conferidos um a um na referência):** os ícones dentro dos campos são
  preenchidos em dois tons, cinza suave, 16px; a seta das listas é fina (traço 1,5) e cinza
  suave; "Selecione" fica em texto suave. E-mail e telefones ganham o ícone à esquerda; as
  datas, o calendário à esquerda; a data de nascimento mostra a idade à direita ("36 anos").
  Vale para Nova admissão e para a edição do colaborador (componente `CaixaComIcone`).

### AJ-13 — Auxílios não tributáveis na Remuneração

- **Pedido do RH:** na etapa de salário do colaborador, registrar os benefícios não tributáveis
  que vêm no holerite e compõem o salário: auxílio mobilidade (código 48), educação (207),
  alimentação (9382) e home office (208).
- **Decisão da usuária (2026-12-11):** só na Remuneração (não passa pelo módulo de
  Benefícios); valor mensal por pessoa; o salário bruto sofre os impostos (INSS e IRRF), os
  auxílios não, e somam ao líquido: **salário final = líquido + auxílios**.
- **Feito:** quatro colunas novas no contrato do vínculo (valor em reais, opcional, zero ou
  mais; CHECK no banco) — migration `20261219100000_auxilios_nao_tributaveis`; API de admissão,
  rascunho e edição do contrato gravam e devolvem os quatro. Na Nova admissão e na edição, a
  Remuneração ganha os quatro campos em R$ (a ajuda mostra o código do holerite) e o "Salário
  final", calculado e só de leitura. Na edição, campo vazio grava vazio.
- **Aba Salários (complemento, a pedido):** o cartão "Salário atual" da ficha mostra
  "Auxílios não tributáveis" (a soma) e "Salário final" (líquido estimado + auxílios) quando há
  auxílio gravado; sem auxílio, o cartão não muda. O sistema não tem módulo de folha de
  pagamento: não há outro lugar a ligar.
- **Conferido com um holerite real (2026-12-11):** o líquido do holerite é o total de
  vencimentos (bruto + auxílios) menos o INSS, que incide só sobre o bruto — a mesma regra. O
  INSS do holerite leva o meio centavo exato para baixo (bruto do salário mínimo de 2026: 121,57,
  não 121,58); o cálculo estimado passou a fazer igual, e o salário final bate com o líquido do
  holerite. Nenhum dado do holerite foi levado ao repositório.
- **Situação:** pronto (e2e da admissão e do contrato; 2743 testes de pessoas e clientes;
  mutação no salário final: 3 falham).

### AJ-14 — Quitação eleitoral e certidão civil obrigatórias na etapa Documentos

- **Pedido do RH:** na etapa de documentos do colaborador, acrescentar o certificado de
  quitação eleitoral (obrigatório) e a certidão de nascimento, casamento ou união estável
  (obrigatória).
- **Feito:** tipo novo "Certidão de quitação eleitoral" (migration
  `20261219110000_documento_quitacao_eleitoral`, só o valor novo do enum), em "Pedidos pela
  empresa", obrigatório. A "Certidão de casamento ou união estável" já existente passou a
  "Certidão de nascimento, casamento ou união estável", saiu de "Se a pessoa tiver" e entrou em
  "Pedidos pela empresa", obrigatória. Vale para CLT, Aprendiz, Temporário, Part-time, Trainee e
  Outro controlado; Estágio, PJ e Freelancer seguem com as listas próprias. A sugestão pelo nome
  do arquivo reconhece "quitação eleitoral" e trata "certidão de nascimento" como a da própria
  pessoa (a dos filhos precisa citar o filho). Documentos já enviados continuam no mesmo tipo.
- **Situação:** pronto (lista da API, e2e de documentos, sugestão pelo nome; mutação: 1 falha).

### AJ-15 — Calendário não abria ao clicar no campo de data

- **Pedido do RH:** nos formulários de cadastro e edição, o calendário dos campos de data não
  aparecia.
- **Causa:** o ícone de calendário fica fora da caixa do campo e o indicador do navegador estava
  invisível dentro dela; o clique no ícone não chegava a lugar nenhum.
- **Feito:** clicar em qualquer ponto do campo de data (ícone ou caixa) foca e abre o calendário
  do navegador; campo só de leitura ou desabilitado não abre. O indicador nativo saiu e o campo
  mostra a mãozinha. Vale para todas as telas que usam o cadastro em etapas.
- **Situação:** pronto (testes do componente; 383 testes do cadastro, Nova admissão e edição).

### AJ-16 — Escala de trabalho com busca, nome e descrição

- **Pedido do RH:** a escala de trabalho do cadastro difere da referência.
- **Feito:** a Escala da Nova admissão deixou de ser a lista nativa ("nome — descrição" numa
  linha só) e passou à lista própria do sistema, como na edição: ao abrir, um campo "Buscar
  escala" no topo (filtra pelo nome e pela descrição, sem acento e sem caixa), cada opção com o
  nome e o resumo embaixo, ✓ na escolhida; fechada, só o nome. A busca é opcional na lista
  própria e também vale na edição.
- **Situação:** pronto (testes da lista e das duas telas; mutação: busca só pelo nome → falha).

### AJ-17 — Espaçamentos e recuo das etapas

- **Pedido do RH:** os espaçamentos entre as seções não estavam adequados.
- **Feito (medido na referência a 1600 px):** o conteúdo começa 48 px depois da linha das
  etapas; a linha de baixo do cabeçalho da etapa vai de ponta a ponta e o selo "Etapa N de 4"
  encosta à direita; 24 px abaixo do texto do cabeçalho; 40 px até a primeira seção; 8 px da
  descrição da seção à primeira linha; seções com até 808 px. O rodapé acompanha o novo recuo.
- **Situação:** pronto (contrato de CSS; conferido no navegador).

### AJ-18 — Confirmação do CEP ao lado do campo

- **Pedido do RH:** conferir recuo e a mensagem de confirmação do CEP, que na referência fica ao
  lado do campo.
- **Feito:** o CEP (200 px) e o resultado ficam na mesma linha: "Endereço encontrado" em verde
  12 px à direita do campo e o ✓ verde dentro do campo, à direita. "Buscando endereço…" e os
  avisos aparecem no mesmo lugar; o erro do campo continua embaixo.
- **Situação:** pronto (298 testes da Nova admissão).

### AJ-19 — Etapa Documentos no desenho das outras etapas

- **Pedido do RH:** espaçamentos e a disposição das informações da etapa Documentos.
- **Feito:** com a tela larga, os grupos deixaram de ser cartões com faixa cinza: viraram seções
  abertas, e cada documento é uma linha com a divisória embaixo, como os campos das outras
  etapas — nome (e a dica) em 260 px, a situação na coluna dos campos, a exigência ao lado em
  texto discreto e o botão encostado à direita. O cabeçalho "Exigência" saiu. Vale para a etapa
  4 e para a seção Documentos da edição. Na tela estreita, nada muda.
- **Situação:** pronto (contrato de CSS; 537 testes de documentos).

### AJ-20 — Número das abas de Colaboradores em destaque

- **Pedido do RH:** a seção de abas e os números de Colaboradores mais destacados, como na
  referência.
- **Feito:** o número de cada aba virou um selo cinza arredondado (12 px, peso médio, 1 × 7 px de
  respiro), 8 px depois do nome; o cinza sai da tinta do tema, para aparecer em qualquer fundo.
  Na tela larga, as abas ficam sem margem lateral, 28 px uma da outra, com o sublinhado 16 px
  abaixo do nome. No celular, as abas continuam em grade.
- **Situação:** pronto (contrato de CSS; 234 testes de Colaboradores).

### AJ-21 — Dashboard nas proporções da referência

- **Pedido:** comparar o Dashboard com a referência (espaçamentos, tamanho dos cards) e deixar
  harmonioso como ela.
- **Causa:** medidas a 1600 px. Nossas abas ficavam a 72 px do topo, contra 20 px na referência,
  por causa do recuo maior e de uma linha vazia do cabeçalho. As seções ficavam a 24 px umas das
  outras, contra 20 px. A faixa de destaque tinha 32 px de respiro e frase de 28 px, contra
  24 × 28 px e 22 px. Os indicadores tinham 146 px de altura, contra 104 px: respiro de 17 × 24 px,
  número de 32 px e minigráfico de 32 px. No quadro, os totais ficavam em cartões cinza, enquanto a
  referência usa colunas abertas.
- **Feito:** a partir de 641 px:
  - abas a 20 px do topo, 28 px entre elas;
  - 20 px entre as seções;
  - faixa com 24 × 28 px de respiro, cantos de 18 px e frase de 22 px;
  - indicadores com 10 px de vão, 14 × 16 px de respiro, cantos de 14 px, rótulo de 12 px e
    número de 26 px; o botão de informação mantém os 24 px de toque sem alargar a linha, e o
    minigráfico tem 22 px;
  - blocos com 22 × 24 px de respiro, cantos de 18 px e título de 17 px;
  - no quadro, número principal de 40 px e totais em colunas abertas (nome em cima, número
    embaixo), separadas por uma linha fina.

  No celular, nada muda.

- **Situação:** pronto. Há um contrato de CSS (`DashboardScreen.aj21.test.ts`) e os 226 testes
  do Dashboard passam. Na 8090, os indicadores têm 111 px de altura (o rodapé com o selo de
  variação ocupa 7 px a mais que na referência) e as abas ficam a 20 px do topo.

### AJ-22 — Informações do Dashboard iguais às da referência

- **Pedido:** comparar as informações do Dashboard com a referência, apontar o que não aparece e
  quais regras mudam, e aplicar.
- **Causa:** a tela foi feita na T205/T207, quando o sistema ainda não tinha pesquisas,
  benefícios, férias, recrutamento nem o perfil pessoal. Por isso vários blocos dizem
  "Indisponível" ou "—". Desde a T223, a API calcula quase todos esses números
  (`calcularIndicadoresDoAno`), mas só para o relatório em PDF; a tela continua lendo apenas
  `/v1/colaboradores` e `/v1/movimentacoes`.
- **O que não aparece no Evolli (mapa por aba):**

  | Aba           | Na referência                                                                                                      | No Evolli hoje                 | Fonte no Evolli                     |
  | ------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------ | ----------------------------------- |
  | Visão geral   | Turnover no ano                                                                                                    | "—" (aguarda a regra)          | quadro mês a mês (API)              |
  | Visão geral   | Absenteísmo e variação contra o mês anterior                                                                       | "—" (depende do ponto)         | ausências (API)                     |
  | Visão geral   | Quadro: ativos no fim de cada mês, crescimento ("eram N em jan"), % de entradas nas movimentações                  | "—"                            | quadro mês a mês (API)              |
  | Visão geral   | Distribuição por departamento, centro de custo, área e unidade                                                     | só departamento                | alocação vigente                    |
  | Visão geral   | eNPS                                                                                                               | "Indisponível"                 | pesquisas eNPS                      |
  | Visão geral   | Quem é o time: gênero, idade média, gerações, mulheres na gestão                                                   | "Indisponível" (dado restrito) | perfil pessoal (API)                |
  | Visão geral   | Tempo de casa: média, mediana, 6 faixas, 1º ano, saídas antes de 90 dias, mais de 2 anos, 5 anos ou mais           | mediana e 4 faixas             | API                                 |
  | Pessoas       | Idade média, tempo de casa médio, mulheres na gestão, cadastros completos                                          | ausentes                       | API                                 |
  | Pessoas       | Idade e gênero (pirâmide), mulheres por nível, pessoas por gestor, onde trabalham, qualidade do cadastro           | só tipo de vínculo             | API                                 |
  | Movimentação  | Admissões, desligamentos, turnover de 12 meses, tempo até contratar                                                | só gráfico mensal              | API + recrutamento                  |
  | Movimentação  | Turnover mês a mês, funil de recrutamento (90 dias), quem entrou e ficou (trimestre), tempo até contratar por área | ausentes                       | API + recrutamento                  |
  | Remuneração   | Salário mediano (cadastro), benefícios (pessoas e custo), promoções                                                | "Indisponível"                 | contrato, benefícios, movimentações |
  | Remuneração   | Custo de pessoas, custo por pessoa, horas extras, composição                                                       | "Indisponível"                 | sem folha no Evolli                 |
  | Clima e saúde | eNPS, adesão, absenteísmo, férias vencidas                                                                         | "Indisponível"                 | pesquisas, ausências, férias        |
  | Clima e saúde | Clima por tema, eNPS por departamento, férias (situação e saídas programadas), saúde financeira                    | "Indisponível"                 | pesquisas e férias                  |

- **Regras que mudam:**
  - Turnover: saídas ÷ média de ativos no início e no fim do mês; no ano, saídas ÷ média dos
    ativos mês a mês. É a mesma regra do relatório em PDF.
  - Absenteísmo: dias perdidos por licença médica, falta ou afastamento ÷ dias úteis possíveis.
    Vem das ausências, não do ponto.
  - Pessoas ativas no fim do mês: admitidas até o fim do mês e sem desligamento até ele. Férias e
    afastados contam.
  - Quem é o time: deixa de ser bloqueado. Segue a mesma regra do PDF: o campo `sexo` e grupos
    com menos de 3 pessoas juntos ou escondidos.
  - Remuneração: vem do cadastro (salário do contrato) e do módulo de Benefícios. Custo de
    pessoas, custo por pessoa e horas extras ficam "—" até existir folha fechada no Evolli.
  - Clima e saúde: vem das pesquisas respondidas (eNPS, clima, saúde financeira), com no mínimo 3
    respostas, e das férias (regra da empresa).
- **Feito (fatia 1):**
  - API: `GET /v1/dashboard/indicadores?ano=` devolve os indicadores do relatório do ano em JSON
    (só RH, DP e master na empresa ativa, sem cache, sem o mapa diário de ausências). Entraram a
    distribuição por centro de custo e por área e o absenteísmo de cada mês.
  - Visão geral: turnover no ano e absenteísmo do último mês, com a variação em p.p. contra o mês
    anterior. O quadro mostra o crescimento ("eram N em Jan/AAAA"), os ativos no fim e o turnover
    de cada mês, e a % de entradas nas movimentações. Distribuição com os botões Departamento,
    Centro de custo, Área e Unidade. Entram o eNPS, Quem é o time e o tempo de casa completo
    (média, mediana, 6 faixas, 1º ano, saídas antes de 90 dias, mais de 2 anos, 5 anos ou mais).
  - Pessoas: indicadores (idade média, tempo de casa médio, mulheres na gestão, cadastros
    completos), Quem é o time, Idade e gênero, Mulheres em cada nível, Pessoas por gestor, Onde
    trabalham e Qualidade do cadastro, mais o tipo de vínculo de antes.
  - Movimentação: indicadores (admissões, desligamentos, turnover, retenção de 90 dias), Turnover
    mês a mês, Quem entrou e ficou e as movimentações por mês de antes.
  - Remuneração: salário mediano, faixas salariais, benefícios (pessoas) e promoções. Custo de
    pessoas, custo por pessoa e horas extras ficam "—" até a primeira folha fechada.
  - Clima e saúde: eNPS, adesão às pesquisas, absenteísmo, férias vencidas, Férias (situação e
    saídas programadas), Absenteísmo por tipo e Pesquisas do ano (clima, NR-1, saúde financeira).
  - Quem não é RH, DP ou master vê Remuneração e Clima e saúde sem números, com o motivo.
- **Feito (fatia 2, conferência aba por aba):**
  - Cada aba abre com o próprio resumo (selo, frase com os números em destaque e quatro
    indicadores), no mesmo card do Resumo do time.
  - Os blocos seguem a ordem e a grade da referência:
    - Visão geral: + Custo de pessoas (espera a folha) e Saúde financeira;
    - Pessoas: + Gerações e Escolaridade;
    - Movimentação: Turnover por departamento, Quando as pessoas saem, Funil de recrutamento
      (90 dias), Quem entrou e ficou, Tempo até contratar por área; indicador "Tempo até
      contratar" no lugar da retenção de 90 dias;
    - Remuneração: Custo mês a mês e Para onde vai (2/1), Faixas salariais por nível, Mulheres e
      homens no mesmo nível, Custo por departamento, Benefícios, Promoções, Horas extras;
    - Clima e saúde: Clima por tema, eNPS por departamento, Ausências, Férias, Saúde financeira e
      NR-1.
  - API: salário mediano por nível (só com 3 ou mais salários; mulheres e homens só com 3 de
    cada) e `complementos` (funil e tempo até contratar, clima por tema, eNPS por departamento
    com o mínimo de respostas).
  - Ajustes de leitura: número de grupos em cada dimensão, "Jan/AAAA", menos de 1 ano em meses.
- **Feito (fatia 3, visual lado a lado nas 5 abas a 1600 px):**
  - Área vazia como na referência: 15rem de altura, texto menor em coluna de 22,5rem e botão de
    ação quadrado (criar a pesquisa do modelo certo, abrir vaga, completar cadastro). A folha
    ainda não tem tela, então o vazio dela fica sem botão.
  - Quem é o time: um ponto por pessoa na cor do grupo, com legenda (o sigilo de 3 continua).
  - Gerações em mosaico (largura pelo tamanho do grupo); pirâmide com barra tracejada para
    células de 1 ou 2 pessoas, sem o número.
  - Quando as pessoas saem e saídas de férias em colunas; situação das férias numa barra só.
- **Falta:**
  - custo de cada benefício no mês (o bloco mostra só as pessoas);
  - custo de pessoas, custo por departamento, para onde vai e horas extras: esperam a folha.
- **Situação:** fatias 1, 2 e 3 prontas (c45318a2, 7651c791, fecb7635, ae75bd86, 74dec5f7). Testes: API (função pura e e2e 8/8) e tela (238 testes do
  Dashboard), com prova de mutação.

### AJ-23 — Mensagem de êxito ao salvar a edição do colaborador

- **Pedido:** ao clicar em Salvar alterações na edição do colaborador, a mensagem de êxito não aparece.
- **Causa:** o "Alterações salvas." era um texto cinza depois do rodapé fixo, no fim do formulário:
  ficava fora da área visível. O mesmo valia para "Foto enviada." e desativar/reativar.
- **Feito:** o êxito vai para o aviso flutuante do sistema (✓ no canto inferior direito, some
  sozinho). As mensagens de orientação e de falha que ficam na página passaram para antes do rodapé.
- **Situação:** pronto; teste da tela com prova de mutação.

### AJ-24 — Aviso flutuante de êxito em todo o sistema

- **Pedido:** depois do AJ-23, padronizar o aviso flutuante de êxito em todo o sistema.
- **Causa:** cada tela mostrava o êxito do seu jeito: texto na página (muitas vezes fora da área
  visível, depois do rodapé fixo) ou um aviso flutuante próprio, o que podia pôr dois avisos na tela.
- **Feito:**
  - Os avisos de Pesquisas viraram do sistema (`ui/avisos`), com um provedor único na raiz
    (painel do RH, Portal e páginas públicas): um aviso por vez, no canto inferior direito.
  - Êxito de ação vai para o aviso em Pessoas (ficha, edição, documentos, solicitações, férias,
    dependentes, comentários, tipos de documento, políticas de férias), Benefícios, Configurações
    (Meu perfil, Aparência, Empresas), Estrutura organizacional, Regras da escala, Liderança,
    Administração do Sistema, Mural, Pesquisas (convites, onboarding), Portal do colaborador e
    Portal do RH. Os textos não mudaram.
  - As 12 telas que já tinham aviso próprio usam o do sistema (`useAvisoDoSistema`).
  - Ficam na página, de propósito: orientação, erros e falhas, validação, carregando, estado do
    rodapé ("Alterações não salvas"), autosave de rascunho e diagnósticos (testar conexão).
  - De quebra: o Dashboard formatava números com `toLocaleString` fora de `format/` (regra
    T154.E2); agora usa `formatarDecimal`/`formatarInteiro` do módulo central.
- **Situação:** pronto; suíte da web inteira verde, testes novos com prova de falha.

### AJ-25 — Tema Reserva Fiscal na Aparência

- **Pedido:** um tema com as cores e a paleta da Reserva Fiscal (logo: laranja `#FF8400`,
  azul-marinho `#12232F`, fundo cinza-claro `#F7F7F7`).
- **Feito:** quinto tema em Configurações › Aparência, "Reserva Fiscal": texto no marinho da
  marca, fundo no cinza-claro, ação em laranja queimado `#A35000` (hover `#854200`).
- **Regra:** o laranja puro da logo tem 2,5:1 com texto branco e 2,3:1 sobre o fundo, abaixo do
  mínimo AA (4,5:1) que todos os temas seguem; o queimado da mesma família passa em botão, link,
  item ativo do menu e foco. Estados de sucesso, atenção e erro não mudam (regra da T210).
- **Banco:** migration `20261219120000_tema_reserva_fiscal` só amplia o CHECK do tema da conta.
- **Situação:** pronto; testes de paleta e contraste (web) e e2e da Aparência (19), com prova de
  falha.

### AJ-26 — Cards do Dashboard e Primeiros passos do Portal com degradê e movimento leve

- **Pedido:** visual do Resumo do time com degradê do tema, brilhos discretos, indicadores translúcidos,
  bordas delicadas, sombras suaves e entrada suave; depois de aprovada a prévia, o mesmo em todos os cards
  e abas do Dashboard e no card "Primeiros passos" do Portal, com a ilustração animada.
- **Feito:** só CSS (mais uma classe no grupo da carta, para animar). O resumo de cada aba leva o efeito
  completo; os demais blocos, a versão mais leve. Os ícones ficaram de fora, a pedido. No Portal, as
  iniciais aparecem em sequência, as linhas correm da carta para as pessoas, o avião plana, a carta
  flutua e o número pulsa.
- **Regras:** toda cor vem dos tokens do tema (vale para os 5 temas); Alto Contraste sem vidro nem brilho;
  fundo sólido sem suporte a vidro ou com transparência reduzida; movimento só sem movimento reduzido;
  impressão em papel branco; estrutura, textos, dados e ordem inalterados.
- **Situação:** prévia aprovada; no ar na homologação (commit `c18109b5`).

### AJ-27 — Revisão dos textos das abas do Dashboard

- **Pedido:** comparar as 5 abas com a referência (informações, textos e validação dos textos) e
  deixar tudo completo e sem gafes.
- **Gafes corrigidas:**
  - "Quem entrou e ficou" mostrava do 2º ao 5º trimestre: a tela somava 1 ao número que já vinha de 1
    a 4. Agora aparece "1º trimestre (jan a mar)" até "4º trimestre (out a dez)".
  - O leitor de tela lia "Como calculamos: enps" e "(nr-1)": as siglas passam a ser mantidas.
  - Tempo de casa: os quatro destaques no mesmo formato (inteiro), sem mistura de "0,0%" e "0%".
  - Pessoas por gestor: a regra dizia "média só com 3 gestores ou mais", o que não é verdade, e as
    duas abas mostravam "1" e "1,0". A regra foi corrigida e as duas abas mostram o mesmo número.
  - Idade e gênero: "sem gênero feminino ou masculino" passa a "sem sexo informado", como no cadastro.
    Se ninguém tiver sexo informado, aparece o vazio com "Completar cadastro" no lugar da pirâmide
    zerada.
  - Férias: "Situação das N pessoas com direito" contradizia "No 1º ano (sem direito)". Passa a
    "N pessoas em CLT ou estágio". O texto "Nenhuma férias aprovada" passa a "Nenhum período de
    férias aprovado".
  - Quadro de colaboradores: "nada é exibido" passa a "o total não é exibido", igual à outra regra.
  - Relatório em PDF: dizia que o funil "entra quando o Evolli tiver o módulo de vagas". O
    Recrutamento já existe, então o texto passa a apontar a aba Movimentação.
- **Informações que faltavam:**
  - Ausências: dias perdidos mês a mês e o mês com mais dias perdidos.
  - Quando as pessoas saem: antes de 90 dias, até 6 meses e depois de 2 anos.
  - Turnover por departamento: o maior e o menor.
  - Mulheres e homens no mesmo nível: a regra dos grupos (3 e 3), a obrigação do Relatório de
    Transparência Salarial (Lei 14.611/2023, empresas com 100 ou mais empregados) e "Completar
    cadastro" no vazio.
- **Fica como está (decisão anterior):**
  - O custo por benefício, as horas extras e o custo de pessoas dependem da folha (T258).
  - Estado e cidade em "Onde trabalham" não têm fonte no cadastro da unidade.
  - Grupos com menos de 3 pessoas continuam juntos, sem nome, por sigilo.
- **Situação:** no ar na homologação (commit `0cb371eb`).

### AJ-28 — Gráficos da Visão geral no estilo da referência

- **Pedido:** gráficos bonitos e modernos no Quadro de colaboradores (com as mini barras), na
  Distribuição do time e no Tempo de casa, com links, botões e estilo parecidos; o botão "i" estava
  grande e desproporcional.
- **Feito:**
  - Botão "i" de 18 px, letra menor e cor suave em todo o Dashboard (a área de toque continua maior).
  - Quadro: área com degradê e linha suave das pessoas ativas no fim de cada mês, com o eixo, o ponto
    do início (com o número) e o do fim; abaixo, as mini barras de entradas (para cima) e saídas (para
    baixo) com o eixo +N / 0 / −N. O painel do mês flutua no alto, ao lado do mês, e passa a trazer
    ativos no fim do mês e turnover. No topo, o período, os totais lado a lado, a barra da proporção
    entre entradas e saídas e o saldo colorido com a seta. Sem entradas nem saídas, a linha continua.
  - Distribuição: dimensões como abas sublinhadas, uma barra só em partes e a lista com pessoas e
    percentual; no "sem departamento", o atalho "Completar →"; a nota dos grupos com menos de 3.
  - Tempo de casa: colunas com o número em cima, a maior em destaque, a chave "N% no 1º ano" sobre as
    duas primeiras faixas, rótulos por extenso, três destaques com mini barra e "Calculado com X de Y
    pessoas", com "Ver quem falta" quando falta alguém.
- **Regras:** cores do tema (vale para os 5 temas); gráficos decorativos, com os números no texto, no
  painel do mês e na tabela; celular sem transbordo.
- **Situação:** no ar na homologação (commit `36529220`).

### AJ-29 — Gráficos das abas Pessoas, Movimentação, Remuneração e Clima e saúde

- **Pedido:** fazer nas outras quatro abas o mesmo que a AJ-28 fez na Visão geral.
- **Feito:**
  - Em todas as abas: os destaques lado a lado ganham a mini barra quando há um percentual; as barras
    horizontais e as colunas têm listras finas; a maior coluna fica em destaque, com o número em cima.
  - Pessoas:
    - Quem é o time, Idade e gênero e Gerações mostram a base do cálculo, com "Ver quem falta".
    - Pessoas por gestor traz a média em destaque e três números com mini barra.
    - Onde trabalham segue o estilo da Distribuição (barra em partes e lista com "Completar").
    - Qualidade do cadastro usa linhas empilhadas ("N / M" e "N vazios") e o atalho "Completar
      cadastro".
  - Movimentação:
    - Turnover mês a mês vira uma área com linha suave, com a média mensal tracejada, os meses acima
      dela marcados, o pior mês com o valor e a legenda. Os números ficam ao lado do destaque.
    - Turnover por departamento ganha a média da empresa tracejada em cada barra.
    - Quando as pessoas saem traz em destaque as saídas nos 6 primeiros meses.
    - Quem entrou e ficou ganha a mini barra da retenção na tabela.
  - Remuneração: Benefícios em linhas empilhadas; Promoções com o número em destaque.
  - Clima e saúde:
    - Ausências em duas colunas: dias perdidos mês a mês num painel e os dias por tipo em partes.
    - Férias em duas colunas, com a legenda das cinco situações numerada; os números repetidos saem.
    - eNPS por departamento ganha o zero marcado no meio da barra.
- **Também:** no celular, a tabela de retenção deixou de passar da largura da tela (o problema já existia
  antes desta mudança).
- **Regras:** cores do tema; desenhos decorativos, com os números escritos no texto ou para o leitor de
  tela; celular sem transbordo nas cinco abas.
- **Situação:** em validação na homologação.

## Fechamento — v1.1.0

- **Versão:** 1.1.0 (há função nova, então não é 1.0.1), com a entrada em Configurações › Novidades.
  A data é a de hoje (15/12/2026); se o merge cair em outro dia, a data é ajustada no merge.
- **Entrada:** os ajustes AJ-01 a AJ-26 em linguagem de quem usa, mais os módulos que entraram depois
  da 1.0.0 e faltavam em Novidades: Recrutamento, Organograma, Calendário, Estrutura organizacional,
  Suporte, Roadmap, Permissões de acesso, modelos de e-mail e convites pendentes, regra de senha e as
  animações de entrada e de espera.
- **Fora da lista (não estão na main):** a Folha de Pagamento (T258) e o Ciclo de avaliação (T257).
- **A seguir:** as sobras do AJ-22 que dependem da folha (custo por benefício, custo de pessoas e horas
  extras no Dashboard).
