# T234 — Calendário do RH

**Data:** 07/12/2026 · **Estado:** em andamento na branch `claude/t234-calendario`, a partir do squash
da T233 em `main` (`a56c35a`, PR #223). Sem PR.

## Objetivo

O item **Pessoas › Calendário** deixa de ser "em breve" e vira o calendário de trabalho do RH e do
DP: a agenda da equipe (reuniões, eventos e tarefas), quem está fora, os prazos trabalhistas do time,
aniversários e tempo de casa, as obrigações mensais do DP, os feriados e as datas do mês — tudo
montado sozinho a partir do que o Evolli já guarda, sem digitar de novo. Junto, o calendário do
Portal do colaborador recebe um pente fino (R-20).

A proprietária aprovou em 07/12/2026: prazos de ASO e reajuste com regra simples (D9), "Toda a
empresa" publica no Mural (D6), lista completa de obrigações e datas (D10), RH e DP editam e o
master técnico só lê (D1), uma branch com commits por fatia e uma PR no fim (D16). Sem IA.

## Requisitos (R-xx)

- **R-01 Menu e acesso.** Pessoas › Calendário abre a tela nova (`calendario`). RH e DP leem e
  editam; master técnico lê (sem os botões de criar/editar e com o aviso de só leitura). Gestor e
  colaborador não veem.
- **R-02 Cabeçalho.** Título "Calendário" e subtítulo próprio; à direita, botão **Pendências** com o
  número de vencidas e o botão principal **Novo evento** dividido: o clique cria uma reunião; a seta
  abre Reunião, Evento, Tarefa | Registrar ausência, Feriado.
- **R-03 Barra do período.** Selo com o mês abreviado e o dia de hoje; título do período ("Dezembro de
  2026", "7 – 13 de dezembro de 2026", "A partir de hoje", "Ausências · dezembro de 2026"); linha de
  resumo (dias úteis do mês sem fins de semana nem feriados, ou "Próximos 30 dias", ou "N pessoas em
  M departamentos"; campanha do mês); busca que abre no lugar do botão (Esc limpa e fecha);
  anterior / Hoje / próximo; seletor **Mês · Semana · Lista · Ausências**; menu de opções da visão
  (fim de semana na Semana: automático, sempre, esconder; semana começa no domingo ou na segunda).
- **R-04 Camadas e filtro.** Seis chaves com a cor de cada camada: Agenda, Ausências, Prazos,
  Aniversários, Obrigações do DP, Feriados e datas. Botão **Filtrar** (departamentos, com o número de
  pessoas ativas; Quem vê, só para a Agenda) com Aplicar e Limpar; os filtros ativos viram fichas
  removíveis e o botão mostra quantos são. Visão, camadas, fim de semana e início da semana ficam
  salvos por usuário e empresa (D13).
- **R-05 Mês.** Grade de semanas completas (cabeçalho com os dias abreviados). Cada dia mostra até 5
  linhas: eventos com hora (se passar do espaço, "+N eventos"), uma linha de Fora (o nome, se for
  uma pessoa; "Fora N", se forem várias), prazos, aniversários, DP e datas. Dias de fim de semana com
  fundo levemente diferente; feriado com faixa listrada e o nome ao lado do número; hoje com o
  número em destaque; dias de fora do mês apagados. Clicar na célula abre a criação rápida (quem
  edita) ou o dia (quem só lê); clicar no número abre o dia; clicar numa linha abre o evento ou o
  dia na camada dela.
- **R-06 Semana.** Coluna de horas de 06h às 22h ("GMT-3"), linha "Dia inteiro" com pílulas por
  camada, eventos posicionados pelo horário com até 3 níveis de sobreposição, arrastar na coluna
  para criar (passos de 30 min, mínimo 1 h ao soltar sem arrastar), linha de "agora" no dia de hoje,
  rolagem inicial às 08h. Fim de semana automático: fica estreito quando não tem nada com horário e
  abre ao clicar.
- **R-07 Lista.** Próximos 30 dias a partir do dia escolhido, em tabela (Horário · Item · Quem vê ·
  Onde · Pessoas), um bloco por dia com o resumo ("2 eventos · 3 fora · 1 prazo"); grupos de Fora,
  Prazos e Aniversários que abrem e fecham; DP e datas abrem o dia; linha "Agora"; itens passados
  esmaecidos; vazio com convite para ligar camadas ou criar evento. No celular (até 767 px) a tela
  usa sempre a Lista, compacta.
- **R-08 Ausências.** Mapa do mês: uma linha "Fora no dia" com o total por dia e um grupo por
  departamento (aberto ou fechado), com o total de pessoas, o limite e a contagem por dia, em
  destaque quando passa do limite. Aberto, uma linha por pessoa com barras coloridas por tipo
  (Férias, Atestado e licença, Afastamento, Folga e banco de horas); três ou mais pessoas com o
  mesmo período e tipo viram uma barra só ("Férias coletivas" quando é o departamento todo).
  Legenda, "X de Y pessoas com ausência no mês" e **Registrar ausência**. O limite é um percentual
  do departamento (10, 20, 30, 40 ou 50%; padrão 30%), por empresa, trocado por quem edita. Clicar
  numa barra abre o resumo da ausência (período, dias corridos, dia da volta no próximo dia útil
  pulando feriado, pico do departamento no período, **Abrir na ficha** e **Editar**).
- **R-09 Dia.** Janela lateral com a data (e "Hoje"), os feriados do dia, três números (Eventos ·
  Fora "de N" · Prazos e DP) e as seções: Agenda (com a linha "Agora" e "Novo evento"), Quem está
  fora (por departamento, com barra e "Acima do limite"), Prazos, Aniversários e tempo de casa,
  Obrigações do DP (cada uma abre a explicação), Datas. Rodapé: **Ver na Lista** e **Novo evento
  neste dia**. "Ver as N pessoas" troca para a subtela Fora: busca por pessoa ou departamento,
  fichas por tipo com contagem, grupos por departamento (20 por vez, "Mostrar mais") e **Exportar
  lista** (CSV com BOM, separado por ponto e vírgula).
- **R-10 Evento.** Criação rápida ancorada (título, tipo, data, início–fim ou dia inteiro, local,
  quem vê, Mais opções, Salvar com Enter) e janela completa: Título (obrigatório, até 200; 80 no
  Mural), Tipo (Reunião, Evento, Tarefa; Ausência abre o registro de ausência), Quando (data, início,
  fim, dia inteiro; o fim acompanha o início com 1 h), Repetir, Local ou link (até 300; 120 no
  Mural), Participantes (Equipe de RH e colaboradores ativos, até 50, busca sem acento), Quem vê
  (Só eu, Equipe de RH, Toda a empresa) e Anotação (até 2000). Tarefa: Prazo, Prioridade (baixa,
  média, alta) e Pessoas relacionadas (só colaboradores); sem local e sem horário. Validações:
  título; data; fim depois do início; data final da repetição depois do início; até 50 pessoas.
- **R-11 Repetição.** Não se repete; todo dia útil; toda semana no dia; a cada 15 dias; todo mês no
  dia; todo ano na data; **Personalizar** (a cada 1–12 dias, semanas, meses ou anos; dias da semana
  na semanal, ao menos um; termina nunca, numa data ou depois de 1–500 vezes), com o resumo das
  datas. Sem fim, a série vai até 2 anos (no máximo 800 ocorrências).
- **R-12 Série.** Editar ou excluir um evento que se repete pergunta: **Só este** (exceção na data),
  **Este e os seguintes** (a série original termina na véspera e nasce outra a partir da data) ou
  **Todos**. Concluir tarefa que se repete vale só para a data.
- **R-13 Detalhe do evento.** Janela ancorada com tipo e origem, Editar, Duplicar (título com
  "(cópia)", sem repetição), Excluir, data e horário, repetição, participantes, local (link
  clicável), quem vê, "Criado por" (de outra pessoa), caixa para concluir tarefa, confirmações de
  presença (Mural) e **Ver no Mural**. Só o autor edita eventos "Só eu"/"Equipe de RH"; eventos do
  Mural são editados por quem edita. Excluir é lógico (o registro fica).
- **R-14 Toda a empresa = Mural.** Publica um evento no Mural do Portal, com as respostas Vou,
  Talvez e Não vou. Exige horário, não se repete, não vale para tarefa e precisa do Mural ligado.
  Máximo de 20 eventos futuros por empresa: chegando lá, a janela lista os próximos 3 (com
  Excluir) e oferece **Salvar para a Equipe de RH**. Editar e excluir pelo calendário mudam a
  publicação.
- **R-15 Pendências.** Janela lateral: Abertas · Vencidas · Resolvidas (com contagem), busca,
  período (próximos 7, 30 ou 90 dias, mais os 30 dias para trás), departamento; um grupo por tipo
  (as duas primeiras com vencidos já abertas), 3 itens por vez, seleção em lote com **Adiar** (1
  semana, 1 mês, outra data) e **Marcar como resolvidas**; por item: resolver, adiar 1 dia ou 1
  semana, reabrir, **Registrar férias** (férias vencidas e prazo de férias) e **Abrir ficha**. Cada
  ação mostra a confirmação com **Desfazer**. Resolver ou adiar não apaga o prazo do calendário.
  Tarefas do próprio usuário entram como o último grupo.
- **R-16 Fontes automáticas.** Ausências aprovadas (e com cancelamento pedido), sem home office;
  aniversários (29/02 vira 28/02 em ano não bissexto) e tempo de casa; prazos (D9); feriados
  nacionais (com Carnaval, Sexta-feira Santa e Corpus Christi pela Páscoa) e os locais da empresa
  (municipal ou ponto facultativo, por unidade); obrigações do DP e datas (D10).
- **R-17 Estados.** Carregando (esqueleto da visão), erro com **Tentar de novo**, empresa sem
  colaboradores (faixa com convite para cadastrar) e só leitura.
- **R-18 Feriado.** "Feriado" no menu do botão abre o cadastro de feriado local que a Escala já usa.
- **R-19 Registrar ausência.** Abre o registro de ausência que Férias e ausências já usa (com a pessoa
  e "Férias" já escolhidos quando vem de Pendências; em edição quando vem do resumo da ausência).
- **R-20 Portal do colaborador.** Pente fino do calendário do Portal (T224/T225): legenda com quatro
  cores (eventos da empresa, feriados, aniversários, minhas férias); ordem no dia (feriado, minhas
  ausências, eventos por horário, aniversários); bloco **Próximos** (90 dias) com o próximo evento e
  a resposta de presença, as próximas férias aprovadas ("N dias · você volta em …" e atalho para
  Férias e ausências) e até 4 feriados e aniversários; vários aniversários no mesmo dia viram "N
  aniversariantes"; no celular, faixa da semana com bolinhas por tipo e a lista dos dias. Os
  feriados locais passam a respeitar a unidade da pessoa (hoje o Portal mostra os de todas as
  unidades) e nada da coluna "só RH e DP" da D17 chega ao Portal.

## Decisões

- **D1 — Acesso.** Leitura: RH, DP e master técnico (mesmo conjunto do menu de Pessoas). Escrita
  (eventos, tarefas, pendências, limite): RH e DP. Novos recursos RBAC `calendario` (read/create/
  alter) seguindo o padrão do avaliador; o master técnico fica só com leitura. Tudo no escopo da
  empresa ativa (T189).
- **D2 — Quem vê.** `privado` (só o autor), `equipe` (todos com leitura do calendário na empresa) e
  `empresa` (Mural, D6). O servidor nunca devolve evento `privado` de outra pessoa.
- **D3 — Modelo.** Tabelas novas (migration aditiva): `calendario_evento` (empresa, autor, tipo
  `reuniao | evento | tarefa`, título, data, hora de início/fim `HH:MM` ou nulas, local, anotação,
  visibilidade `privado | equipe`, prioridade da tarefa, concluída, repetição `nenhuma | diaria |
semanal | mensal | anual` com intervalo 1–12, dias da semana, data final ou número de vezes,
  série de origem, arquivado em/por, criado/atualizado); `calendario_excecao` (evento + data da
  ocorrência, única; cancelada, concluída e os campos alterados só nela); `calendario_participante`
  (evento + conta da equipe ou colaborador); `calendario_pendencia_estado` (empresa + chave
  `tipo|colaborador|data`, resolvida em/por, adiada para); `calendario_config_empresa` (limite de
  fora, padrão 30); `calendario_preferencia` (conta + empresa, JSON conferido no serviço). "A cada
  15 dias" grava semanal com intervalo 2.
- **D4 — Ocorrências no servidor.** `GET /calendario/periodo?de&ate` (até 62 dias) devolve as
  ocorrências já expandidas na janela (com as exceções aplicadas e os dados da série para editar),
  os eventos do Mural, as ausências, os prazos com o estado, aniversários e tempo de casa,
  feriados, obrigações do DP, datas, o quadro ativo por departamento, o limite e o estado do Mural
  (ligado e quantos eventos futuros). A regra de expansão fica num módulo puro testado.
- **D5 — Escrita.** Criar, editar a série toda, excluir (arquivar), salvar uma data (exceção:
  campos, cancelada ou concluída), dividir a série a partir de uma data (com ou sem nova versão; o
  número de vezes é repartido) e trocar participantes, tudo com auditoria e só pelo autor nos
  eventos próprios.
- **D6 — Toda a empresa no Mural.** Publicar, editar e excluir usam o serviço do Mural (T225): o
  evento vira uma publicação do tipo evento, com início e fim no fuso de São Paulo, local e texto.
  As mesmas travas do R-14 no servidor (limite de 20 futuros, horário obrigatório, sem repetição,
  título 80, local 120). Ao trocar um evento da equipe para "Toda a empresa", o original é
  arquivado depois de publicar.
- **D7 — Ausências.** Só leitura das ausências do módulo de Férias e ausências (status aprovada e
  cancelamento pedido; sem `home_office`; excluídas fora). Tipos agrupados em quatro cores:
  férias; atestado e licença (licenças e faltas); afastamento; folga (day off e folga
  compensatória). Afastamento sem fim aparece "sem data de volta".
- **D8 — Aniversários e tempo de casa.** Data de nascimento do colaborador ativo e aniversário de
  admissão do vínculo ativo (a partir de 1 ano: "1 ano de casa", "N anos de casa").
- **D9 — Prazos (regra própria, aprovada).** Por vínculo ativo na empresa:
  experiência (CLT: 45º e 90º dia da admissão); direito a férias (fim de cada período aquisitivo);
  prazo para conceder (fim do período concessivo dos períodos com saldo); férias vencidas (prazo
  passado com saldo); aviso de férias (30 dias antes do início de férias aprovadas); fim do estágio
  (2 anos da admissão); exame periódico (todo ano, na data da admissão); reajuste salarial (12
  meses depois da última mudança de salário registrada ou da admissão); 13º (1ª parcela até 30/11
  e 2ª até 20/12, antecipadas para o dia útil anterior, sem pessoa). Vencido = data antes de hoje
  (o direito a férias passado some). As férias usam o cálculo de períodos que já existe.
- **D10 — Obrigações do DP e datas (lista própria).** Mensais, antecipadas para o dia útil anterior:
  FGTS Digital (20), DARF da DCTFWeb (20), repasse do consignado CLT (20), transmissão da DCTFWeb e
  consulta ao Domicílio Eletrônico Trabalhista (último dia útil). Anuais: pedido de adiantamento do
  13º com as férias (último dia útil de janeiro), relatórios de transparência salarial (empresas com
  100 ou mais empregados), parcelas do 13º. Cada uma com descrição e explicação curtas, em texto
  próprio. Datas: datas comemorativas de RH e a campanha de saúde do mês. Tudo em código, sem banco.
- **D11 — Feriados.** Nacionais pelo cálculo que já existe (com os móveis da Páscoa) e os locais da
  `escala_feriado_local` (não arquivados), com o tipo (feriado municipal ou ponto facultativo) e as
  unidades.
- **D12 — Pendências.** `GET /calendario/pendencias?dias=7|30|90` (de 30 dias atrás até N dias à
  frente) e `POST /calendario/pendencias/marcar` (`resolver | adiar | reabrir`, data de adiar depois
  de hoje). O estado vale para a empresa toda; tarefas são do usuário.
- **D13 — Preferências.** `GET/PUT /calendario/preferencias`; a tela guarda também no navegador e
  grava no servidor 2 s depois da última mudança.
- **D14 — Limite de fora.** `PUT /calendario/limite` (10 a 50, de 10 em 10).
- **D15 — Tela no padrão.** Componentes e tokens do Evolli (sem cor fixa no CSS; cores das camadas
  e dos tipos de ausência como tokens), `--radius-botao`, checkbox global, janelas estáveis, plural
  por quantidade, textos próprios.
- **D16 — Entrega.** Uma branch, commits por fatia (API → Mês/Lista/Dia → evento, repetição e série
  → Semana, Ausências e Pendências → Portal), push a cada commit, prévia ao vivo e uma PR no fim, só
  com ordem da proprietária.

- **D17 — O que o colaborador vê e o que só RH e DP veem.** O Portal mostra só o que é da empresa
  toda ou da própria pessoa; o resto fica no calendário do RH. O servidor do Portal nunca devolve
  os itens da coluna "só RH e DP".

  | Item                                   | Portal (colaborador)                         | Calendário do RH (RH e DP)                 |
  | -------------------------------------- | -------------------------------------------- | ------------------------------------------ |
  | Eventos "Toda a empresa" (Mural)       | Sim, com a resposta de presença              | Sim, com a contagem de respostas           |
  | Eventos "Só eu" e "Equipe de RH"       | Não                                          | Sim (o "Só eu", só para o autor)           |
  | Tarefas                                | Não                                          | Sim (as do próprio usuário nas Pendências) |
  | Feriados nacionais                     | Sim                                          | Sim                                        |
  | Feriados locais e pontos facultativos  | Só os da unidade dele (ou os sem unidade)    | Todos, com as unidades                     |
  | Aniversários                           | Nome e dia, sem idade                        | Nome, departamento e a idade que completa  |
  | Tempo de casa                          | Não                                          | Sim                                        |
  | Ausências                              | Só as próprias ("Minhas férias" e as outras) | De todos, com tipo, período e departamento |
  | Quem está fora, limite do departamento | Não                                          | Sim                                        |
  | Prazos (experiência, férias, ASO etc.) | Não                                          | Sim, com Pendências                        |
  | Obrigações do DP                       | Não                                          | Sim                                        |
  | Datas comemorativas e campanha do mês  | Não                                          | Sim                                        |

## Fora de escopo

IA; convite ou aviso por e-mail aos participantes; integração com agendas externas; ASO e reajuste
com cadastro próprio (ficam pela regra simples da D9).
