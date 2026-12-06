# T231 — Recrutamento (fatia 2)

**Data:** 05/12/2026 · **Estado:** em andamento, a partir de `main` com a T230 (`c881e72`). Sem PR.

## Objetivo

Fechar o módulo Recrutamento com o que a fatia 1 (T229, PR #220) deixou de fora: indicadores da
vaga com exportações, editor da página de carreiras, importação de currículos e cadastro manual
pelo RH, exportação do banco de talentos, QR code e cartaz da vaga e envio de pesquisa ao
candidato, ligado ao módulo Pesquisas (T216). Continua sem IA em nada (D-02) e sem admissão
digital.

## Escopo

| Item | O que entra                                                                                                                                         |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-17 | Envio de pesquisa ao candidato (em lote pela lista e um a um pela ficha), resposta pública com o CPF e resultado na ficha.                          |
| R-18 | Aba Indicadores do detalhe da vaga (`?aba=indicadores`), com período e exportações (candidatos em .xlsx, indicadores em .xlsx e relatório em PDF).  |
| R-21 | Configurações do Recrutamento: o editor da página de carreiras (`#/recrutamento/carreiras`) e o atalho público `#/carreiras/{endereço}` sem código. |
| R-24 | Complementos do banco: segmento "Importados", exportação .xlsx e cadastro manual pelo RH.                                                           |
| R-26 | Importar currículos (`#/recrutamento/banco-de-talentos/importar`, com `?vaga={id}` para levar à vaga).                                              |
| R-10 | QR code da vaga (copiar imagem, baixar PNG) e cartaz A4 em PDF, na tela "Vaga publicada" e no detalhe.                                              |

## Decisões da entrega

- **D-26 — Indicadores calculados no servidor:** uma leitura (`GET …/vagas/{id}/indicadores`)
  devolve tudo de uma vez, por período (desde a abertura, últimos 30 dias, últimos 7 dias). O
  período filtra quem se inscreveu nele; a situação atual (onde estão agora, parados na etapa) é
  sempre a de hoje. Rascunho não tem indicadores. Com menos de 3 candidatos no período, a tela
  mostra só o aviso de que os gráficos aparecem a partir do terceiro.
- **D-27 — O que entra nos indicadores (sem IA):** candidatos (com as barras dos últimos 14 dias e
  quantos chegaram nos últimos 7), em andamento (e quantos ainda sem triagem), taxa de aprovação
  (aprovados ÷ decididos), tempo até decidir (média de dias entre a inscrição e a aprovação ou
  reprovação), destaques de gargalo (etapa com mais tempo médio) e para triar, candidaturas por
  dia (total, últimos 7 dias, melhor dia e dias sem candidatura), funil de conversão (quantos
  chegaram a cada etapa, % que seguiu, tempo médio na etapa e onde estão agora), tempo de vaga
  aberta comparado às vagas da empresa encerradas com contratação nos últimos 12 meses (média da
  empresa, média da mesma área e a mais rápida), experiência dos candidatos, tempo parado na
  etapa (faixas de dias e quem espera há mais tempo) e reprovações (motivos, etapa em que
  reprovam, retorno por e-mail em % e a tabela com busca e paginação). A meta da vaga aparece
  como "N dias restantes" ou "N dias de atraso". A distância até a vaga fica de fora (sem base de
  coordenadas; ver Pendentes).
- **D-28 — Exportações com LGPD:** a planilha de candidatos sai de uma leitura própria do servidor,
  registrada na trilha (só ids e a quantidade), e leva só o necessário para o processo: nome,
  e-mail, telefone, cidade/UF, etapa, dias na etapa, dias no processo, data da inscrição, origem,
  experiência, motivo e data da reprovação e se foi contratado. Nunca CPF, CEP, bairro, mensagem
  ou comentário interno. A exportação do banco segue a mesma regra (nome, e-mail, telefone,
  cidade/UF, cargo desejado, experiência, origem, situação, última vaga, etapa atual, quantas
  vagas e data de entrada). A planilha de indicadores e o PDF não levam nome de ninguém: só
  números e motivos agregados. Os arquivos são montados no navegador pelos módulos de .xlsx e
  PDF que o sistema já tem.
- **D-29 — Editor da página de carreiras:** página com seções (menu lateral padrão): Endereço,
  Marca (nome na página, frase curta, cor, logo e capa), Conteúdo (apresentação, informações
  adicionais, contato, site, LinkedIn, Instagram e YouTube) e Vagas e banco (vagas visíveis uma a
  uma, ordem — mais recentes, por área ou por cidade —, convite do banco de talentos ligado ou
  não e o texto do convite). Um só "Salvar página" no rodapé fixo, com Descartar e guarda de
  saída; logo e capa gravam na hora (são arquivos). Em vez de uma pré-visualização embutida, "Ver
  página pública" abre a página real em outra aba. Sem página ainda, a tela
  mostra o convite para criar, com o endereço sugerido e a conferência de disponibilidade.
- **D-30 — Endereço próprio:** de 3 a 60 caracteres, só letras minúsculas, números e hífen, com
  pelo menos uma letra, único entre as empresas (também contra os endereços antigos de outras
  empresas). Trocar não quebra nada: os links públicos são achados pelo código; o atalho
  `#/carreiras/{endereço}` aceita o endereço atual e os antigos da mesma empresa e leva à forma
  com código.
- **D-31 — Textos sem HTML:** o texto de apresentação (até 5.000 caracteres) e as informações
  adicionais (uma por linha, até 20) são texto simples, com parágrafos preservados, como a
  descrição da vaga (D-09). Nada de HTML do usuário na página pública.
- **D-32 — Imagens da página:** logo (PNG, JPG ou WebP, até 2 MB) e capa (PNG, JPG ou WebP, até 5
  MB), conferidas pelo conteúdo e regravadas pelo servidor (sem metadados, tamanho limitado: logo
  até 512 px, capa até 1600 × 400 px), guardadas no armazenamento privado e servidas pela API
  pública da página. SVG não é aceito (pode carregar script).
- **D-33 — Cor da marca:** hexadecimal de 6 dígitos. A cor do texto sobre ela (claro ou escuro) é
  escolhida pelo contraste, para ficar sempre legível. Sem cor, valem as cores do Evolli.
- **D-34 — Links da página:** endereços `https://` (até 300 caracteres); LinkedIn, Instagram e
  YouTube só nos domínios da rede. O contato (até 120 caracteres) é texto ou e-mail.
- **D-35 — Vaga fora da página:** desligar uma vaga só a tira da lista da página de carreiras; o
  link dela continua funcionando.
- **D-36 — Importar currículos sem leitura automática:** sem IA, o RH escolhe até 50 arquivos (PDF,
  DOC, DOCX, JPG, PNG, WebP ou HEIC, até 10 MB cada) e preenche os dados de cada pessoa numa
  tabela (o nome vem sugerido pelo nome do arquivo). Obrigatórios: nome e e-mail; telefone, CPF,
  cidade/UF e cargo desejado são opcionais. A conferência separa Prontos, "Já no banco" (mesmo CPF
  ou e-mail: só completa o que faltava e guarda o arquivo como nova versão do currículo) e "Com
  problema" (dado inválido ou repetido no lote), com a contagem de cada grupo; mudar um dado pede
  nova conferência e só Prontos e "Já no banco" são importados, um arquivo de cada vez. O RH confirma que as pessoas
  enviaram o currículo à empresa e concordaram com o uso nos processos seletivos (base do
  consentimento). Cada arquivo passa pela mesma conferência e antivírus do currículo (D-13).
  Origem "Importado".
- **D-37 — Importar para a vaga:** aberta pela vaga (só publicada), a importação também põe cada
  pessoa em Inscritos naquela vaga (quem já está nela não é duplicado), com a origem "Importação"
  no histórico.
- **D-38 — CPF e telefone opcionais para quem entra pelo RH:** importados e cadastrados pelo RH
  podem ficar sem CPF e telefone (as colunas deixam de ser obrigatórias no banco, sem apagar nada).
  Os formulários públicos continuam exigindo os dois. Sem CPF, não dá para enviar pesquisa nem
  contratar: a tela pede para completar os dados antes.
- **D-39 — Cadastro manual:** "Cadastrar pessoa" no banco de talentos, com os mesmos campos da
  importação e a experiência, sem arquivo (o currículo entra pela importação, que completa a mesma
  pessoa). Se a pessoa já está no banco, não duplica: abre o perfil dela. Origem "Cadastrado pelo
  RH".
- **D-40 — QR code próprio:** gerado no navegador por um codificador próprio (sem biblioteca
  externa e sem serviço de terceiros), com correção de erro média, sempre escuro sobre claro em
  qualquer tema. Baixar em PNG e o cartaz A4 em PDF com chamada, título, empresa, local, o QR e a instrução de leitura, nas
  cores do Evolli. Só para vaga publicada.
- **D-41 — Pesquisa ao candidato:** vale qualquer pesquisa ativa da empresa, identificada, que não
  seja de avaliação 90°/180° nem de onboarding (essas dependem de colaborador). As respostas de
  candidatos ficam separadas das respostas dos colaboradores: não entram nos resultados da
  pesquisa nem no módulo Pesquisas; só aparecem na ficha do candidato.
- **D-42 — Envio e resposta:** cada pessoa recebe o próprio link por e-mail, pela fila (T221/T226),
  com pedido único por candidatura e pesquisa. Quem já recebeu a mesma pesquisa naquela
  candidatura não recebe de novo; sem CPF ou sem e-mail, não é enviada. O link pede o CPF da
  candidatura (no máximo 5 tentativas erradas em 15 minutos por link); depois, a pessoa responde
  com a mesma página de resposta das pesquisas. Uma resposta por envio. O link vale enquanto a
  pesquisa estiver ativa.
- **D-43 — Permissões:** tudo desta fatia segue o RBAC da fatia 1 (D-05): só RH e master técnico,
  com empresa ativa. As páginas públicas (carreiras, imagens, atalho e resposta da pesquisa) não
  têm sessão e conferem tudo no servidor.
- **D-44 — Auditoria:** salvar a página de carreiras (e trocar logo ou capa), importar e cadastrar
  pessoa, exportar candidatos ou banco e enviar pesquisa, sempre com só ids e a empresa. A resposta
  da pesquisa pelo link é evento do sistema. A exclusão a pedido (D-15) também apaga os envios e as
  respostas de pesquisa da pessoa ao fim dos 90 dias; enquanto isso, nada dela aparece.
- **D-45 — Endereços:** `#/recrutamento/vaga/{id}?aba=indicadores`, `#/recrutamento/carreiras`,
  `#/recrutamento/banco-de-talentos/importar[?vaga={id}]`; públicas em `#/carreiras/{endereço}`
  (atalho) e `#/pesquisa-candidato/{token}` (resposta do candidato).

## Lista R-xx — divergências contra a referência (comparação lado a lado)

Comparação do módulo inteiro com a referência (telas, regras e fluxos). Numeração R-101 em
diante para não confundir com os itens R-01..R-28 do levantamento. Estado: **aberta** até a
correção entrar nesta branch.

| Item  | Ref. | Divergência                                                                                                                         | Impacto | Estado    |
| ----- | ---- | ----------------------------------------------------------------------------------------------------------------------------------- | ------- | --------- |
| R-101 | R-22 | Página de carreiras: capa, cabeçalho com logo/porte/redes, duas colunas, busca e filtro por área, cartões com salário e "há X".     | Alto    | corrigida |
| R-102 | R-19 | Página da vaga: topo na cor da marca, Compartilhar, abas âncora, cartão lateral (salário, local, modelo, contrato, nível), convite. | Alto    | corrigida |
| R-103 | R-13 | Funil sem ordenação (mais recentes, mais antigos, nome) na URL.                                                                     | Médio   | corrigida |
| R-104 | R-13 | "Adicionar a outra vaga" em lote no funil e na ficha, sem duplicar.                                                                 | Médio   | corrigida |
| R-105 | R-03 | Colunas da lista de vagas por aba (modelo/contrato, barra por etapa, para triar; etapa do rascunho; aprovados e dias).              | Médio   | corrigida |
| R-106 | R-24 | Banco de talentos sem seleção de linhas e ações em lote (levar a uma vaga, excluir, limpar com Esc).                                | Médio   | corrigida |
| R-107 | R-25 | Perfil do talento: editar dados, copiar link do perfil, escrever anotação.                                                          | Médio   | corrigida |
| R-108 | R-18 | Indicadores sem a tabela de reprovações com busca e paginação.                                                                      | Médio   | corrigida |
| R-109 | R-18 | Indicadores com menos de 3 candidatos mostram gráficos; falta o destaque "Para triar".                                              | Médio   | corrigida |
| R-110 | R-15 | Ficha sem visualizador do currículo (páginas e zoom).                                                                               | Médio   | corrigida |
| R-111 | R-03 | Ordenação da lista de vagas (padrão "mais candidatos novos"; encerradas pelo encerramento).                                         | Baixo   | corrigida |
| R-112 | R-03 | Filtros da lista de vagas com multisseleção e chips removíveis.                                                                     | Baixo   | corrigida |
| R-113 | R-03 | Cartões do resumo com os subtextos; menu da vaga com "Ver página pública".                                                          | Baixo   | corrigida |
| R-114 | R-24 | Banco: filtro por cidade, cartão "Cadastro aberto", estado vazio com ações, "Mostrando a–b de N".                                   | Baixo   | corrigida |
| R-115 | R-13 | Lista do funil com "Mostrar mais" de 50 e filtro de etapa na URL.                                                                   | Baixo   | corrigida |
| R-116 | R-04 | Guarda de saída da vaga: manter rascunho, salvar e sair, lista do que mudou.                                                        | Baixo   | corrigida |
| R-117 | R-05 | Cidade da vaga já preenchida com a da empresa.                                                                                      | Baixo   | corrigida |
| R-118 | R-06 | Reordenar responsabilidades e requisitos.                                                                                           | Baixo   | corrigida |
| R-119 | R-07 | Benefício do módulo com o detalhe de valor.                                                                                         | Baixo   | corrigida |
| R-120 | R-09 | Revisão: "Editar" no cartão do topo (etapa 1).                                                                                      | Baixo   | corrigida |
| R-121 | R-10 | Texto de divulgação com 4 estilos e "Gerar outro".                                                                                  | Baixo   | corrigida |
| R-122 | R-11 | Encerrar: divisão por etapa, alerta de quem está sem e-mail e quem não recebe.                                                      | Baixo   | corrigida |
| R-123 | R-15 | Ficha: busca de candidato, filtro da linha do tempo, e-mail completo da reprovação, "Cadastrar CPF".                                | Baixo   | corrigida |
| R-124 | R-01 | Trilha do detalhe com o título da vaga.                                                                                             | Baixo   | corrigida |
| R-125 | R-23 | Cadastro público com os 3 pontos de garantia.                                                                                       | Baixo   | corrigida |
| R-126 | R-12 | Subtítulo do detalhe com o modelo; `vaga/{id}/indicadores` redireciona; `meta=1` na URL.                                            | Baixo   | corrigida |

## Decisões a confirmar (lacunas do levantamento)

- **C-01 — Período dos indicadores:** filtra pela data de inscrição. Confirmar se o RH espera o
  filtro pelas mudanças de etapa no período.
- **C-02 — Importação por planilha:** não entra; a importação é por arquivo de currículo. Se a
  operação pedir, vira tarefa própria.
- **C-03 — Convite do banco:** desligar o convite também fecha o cadastro pelo link (o mesmo
  interruptor da fatia 1). Confirmar se a empresa quer esconder o convite sem fechar o link.
- **C-04 — Pesquisas aceitas:** qualquer pesquisa identificada ativa (exceto avaliação e
  onboarding). Não há catálogo próprio de pesquisas para candidatos.

- **C-05 — Passe vencido na pesquisa do candidato:** o passe vale 12 horas. Se vencer no meio da
  resposta, a tela padrão de resposta pede a identificação de novo com CPF e data de nascimento;
  o servidor do Recrutamento confere só o CPF (a data é ignorada). Confirmar se vale uma tela
  própria só com o CPF também nesse caso.
- **C-06 — Nome sugerido na importação:** o nome e o sobrenome vêm do nome do arquivo, sem números
  e sem palavras como "cv" e "currículo"; o RH confere antes de conferir o lote.
- **C-07 — Menus:** "Página de carreiras" fica no topo da lista de vagas; "Importar currículos" no
  topo do banco e no menu da vaga publicada; "Cadastrar pessoa" e "Exportar planilha" no menu de
  mais ações do banco; "QR Code e cartaz" e "Exportar candidatos" no menu da vaga.

## Verificação

- Prova de mutação: 34 mutações, 34 mortas (22 nas regras da API, 8 nas telas e 4 nos testes
  ponta a ponta), ao menos uma por regra de negócio desta fatia.
- Revisão lado a lado (agente separado): textos próprios no lugar das frases da referência,
  "Marcar todos" só dos que estão na lista, exclusão em lote confirmada pela quantidade digitada
  (conferida no servidor) e prévia do encerramento com contratados, e-mail repetido e até cinco
  nomes sem e-mail.
- Bateria completa na branch: lint, typecheck e build (API e web), testes da API, testes da web
  e ponta a ponta (`--runInBand`).

## Pendentes

- Filtro e indicador de distância até a vaga (exige base de coordenadas das cidades).
- Roteiro de entrevista com perguntas próprias, documentos extras da candidatura, ficha e roteiro
  em PDF e menções com @ nas anotações (itens da ficha do candidato fora desta fatia).
- Admissão digital pelo Portal.
- Copiar a imagem do QR direto para a área de transferência (hoje: baixar PNG ou cartaz).
- Filtros e busca na lista da importação (hoje: contagem por grupo e selo em cada arquivo).
- Visualizador de currículo: o PDF usa o leitor do navegador (sem paginação e zoom próprios) e o
  Word não mostra o texto extraído, só o link para baixar.
- Aviso de acesso só de leitura nas ações em lote do banco e da vaga: segue o comportamento da
  fatia 1 (as ações somem para quem não pode editar, sem aviso).
