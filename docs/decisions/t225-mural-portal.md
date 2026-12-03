# T225 — Mural do Portal

**Data:** 02/12/2026 · **Estado:** implementada (branch `codex/t225-mural`; sem PR).

## Objetivo

Dar à empresa um mural no Portal: o RH publica comunicados, eventos e enquetes em nome da empresa, e cada
colaborador vê, curte, comenta, vota e responde presença no início do próprio Portal.

## Decisões da usuária

- **D1** — Só o RH publica (e o DP e o master técnico, conforme o RBAC do Portal do RH), sempre em nome da
  empresa. Sem rascunho, sem agendamento e sem escolha de público: o público é a empresa inteira com conta no
  Portal.
- **D2** — Três tipos: Comunicado, Evento (aparece no calendário do Portal e no Início) e Enquete (2 a 7 opções;
  voto do colaborador; resultado por opção).
- **D3** — Anexo único por publicação: foto até 10 MB, vídeo até 100 MB, PDF até 20 MB, pelo armazenamento
  privado e pelo antivírus já usados nos documentos. "Fixar uma imagem": uma imagem por empresa, com link
  opcional.
- **D4** — Curtidas e comentários (até 1.000 caracteres); o colaborador edita e exclui só os próprios; o RH
  exclui qualquer comentário (moderação registrada na trilha).
- **D5** — (revista em 03/12/2026) Chave "Avisar o time por e-mail" nos três tipos, ligada por padrão, pela fila
  de e-mail da T221 (cota de 100 envios em 24 h e lista permitida fora da produção). A marca "importante" saiu
  por completo (interruptor, selo e textos); a coluna `importante` de `mural_publicacao` fica sem uso, pela
  regra de migration só aditiva. Contador de novidades no Portal.
- **D7** — (03/12/2026) Confirmação de leitura, como na referência: só no Comunicado (o mapa não registra a
  chave em Evento e Enquete), com prazo opcional.
- **D6** — Sem IA.

## Requisitos

Mapeamento funcional (M-01..M-35) mantido fora do Git; abaixo, os requisitos derivados, com textos próprios.

### Publicar (D1, D2, D3, D5)

- **R-01** — Publicar, editar, fixar, encerrar enquete, ver quem interagiu e excluir: só `rh`, `dp` (empresa
  ativa) e `master_tecnico`, pelo recurso RBAC `portal_mural`. Colaborador e demais papéis recebem 403. O autor
  mostrado é sempre a empresa.
- **R-02** — Compositor fechado ("Compartilhe algo com o time…") com atalhos Foto, Evento e Enquete; aberto, o
  seletor "Tipo de publicação" (Comunicado | Evento | Enquete), Cancelar e Publicar (desabilitado com o motivo).
- **R-03** — Comunicado: título opcional (até 120), texto até 5.000 com `**negrito**` e links automáticos; exige
  texto ou anexo ("Escreva o comunicado ou anexe um arquivo.").
- **R-04** — Anexo único: foto PNG, JPG, WEBP ou GIF (até 10 MB), vídeo MP4, WEBM ou MOV (até 100 MB) e PDF
  (até 20 MB). O formato é conferido pelo conteúdo, o antivírus roda antes de gravar (reprovado: 422; fora do ar: 503) e o arquivo fica no armazenamento privado, servido só a quem é da empresa. "Remover anexo" antes de
  publicar. Anexo enviado e não publicado há mais de 24 h é removido por uma limpeza periódica (a cada 1 h:
  marca a remoção e apaga o objeto); a vista do vídeo lê do armazenamento só a faixa pedida.
- **R-05** — Chave "Avisar o time por e-mail" (os três tipos, ligada por padrão): a prévia da publicação (texto
  próprio e link para o Portal) a cada pessoa com conta ativa no Portal da empresa, pela fila da T221 (categoria
  aviso), que aplica a cota e a lista permitida. Legenda "N pessoa recebe / N pessoas recebem a prévia por
  e-mail." ou "Ninguém do time tem conta no Portal ainda."; quando as vagas da janela de 24 h (limite menos
  enviados e pendentes) não bastam, a legenda diz quantos ficam sem o aviso agora, e a publicação sai mesmo
  assim. Chave desligada: nenhum e-mail. Falha da fila não desfaz a publicação; sem repetir por
  `origem`/`origemId`; "avisados" conta só os pendentes. A publicação guarda quando e quantos
  (`aviso_email_em`, `aviso_email_quantos`) e a trilha registra `portal.mural.aviso_enviado` (só ids).
- **R-24** — Confirmação de leitura (D7): no Comunicado, "Pedir confirmação de leitura" (desligada por padrão,
  acima da chave do e-mail; legenda "Cada pessoa do público confirma com “Li e estou ciente”."; prazo
  opcional). O colaborador vê a faixa "O RH pediu que todos confirmem a leitura" e o botão "Li e estou ciente";
  confirmado, "Você confirmou a leitura em {data e hora}" — não se desfaz. Uma confirmação por pessoa (chave
  primária composta em `mural_leitura`; repetir e a corrida não duplicam); trilha
  `portal.mural.leitura_confirmada` na primeira (só ids). O RH vê "N de M já confirmou/confirmaram", o prazo e
  "Ver quem leu" (aba "Confirmaram leitura" em "Quem interagiu", com a data, e "Ainda não confirmaram"). **M
  = pessoas com conta ativa no Portal na empresa na data atual** (quem entra depois passa a contar; quem sai
  deixa de contar). Escopo pela empresa da sessão (outra empresa: 404).
- **R-06** — Evento: nome (até 80) obrigatório, data e início obrigatórios, término opcional (término igual ou
  antes do início vira "sem término"), formato Local (local até 120) ou Online (detalhe opcional até 120), texto
  opcional. Até 50 eventos futuros por empresa ("Limite de eventos futuros atingido.").
- **R-07** — Enquete: pergunta obrigatória (até 200), de 2 a 7 opções (até 80 cada; vazias descartadas),
  "Várias respostas" (desligada), "Voto anônimo" (ligado por padrão) e "Encerra em" Sem prazo | 1 dia | 3 dias
  (padrão) | 7 dias.

### Lista e cartão

- **R-08** — Filtros Tudo | Comunicados | Eventos | Enquetes (abas no computador, menu no celular). Fixadas no
  topo, depois as mais recentes; 6 por página com "Carregar mais" e, no fim, "Você está em dia".
- **R-09** — Cartão: a empresa com o selo "Empresa", a data, o título, o texto (cortado em 420 caracteres com
  "Ver mais"), a mídia (imagem, vídeo com alternativa de download, PDF), curtidas, comentários e visualizações.
- **R-10** — Evento no cartão: data, horário, local ou "Online"; respostas Vou participar | Talvez | Não vou
  (clicar de novo desmarca); depois do fim (ou do início + 2 h sem término) "Este evento já aconteceu." e sem
  respostas.
- **R-11** — Enquete no cartão: votar e mudar o voto enquanto aberta; resultado por opção depois de votar ou
  quando encerrada; "N pessoa votou / pessoas votaram", "encerra amanhã / em N dias", "Voto anônimo" ou "Voto
  identificado". Só o colaborador vota. Votos ao mesmo tempo saem um depois do outro (trava da publicação),
  assim como a contagem do limite de eventos futuros (trava da empresa).
- **R-12** — Menu da publicação (RH): Editar texto (título e texto), Fixar no topo / Desafixar, Encerrar /
  Reabrir enquete, Ver quem interagiu e Excluir (diálogo; sai com curtidas, comentários, respostas, votos e o
  arquivo; não dá para desfazer).
- **R-13** — "Quem interagiu" (gaveta, RH): Todos | Responderam presença | Votos; selos Curtiu, Comentou,
  Visualizou; quem votou só em enquete identificada.

### Interações (D4)

- **R-14** — Curtir e descurtir (RH e colaborador); "Você e mais N".
- **R-15** — Comentários até 1.000 caracteres; editar só o autor; excluir o autor ou o RH (moderação na trilha,
  só ids). "Seja a primeira pessoa a comentar."
- **R-16** — Visualização registrada uma vez por conta, quando o cartão aparece para o colaborador.

### Lateral, Início e calendário

- **R-17** — Fixar uma imagem (RH): PNG, JPG ou WEBP até 10 MB, antivírus, uma por empresa; link opcional
  `http(s)` ("Link inválido."); trocar e remover. O colaborador vê a imagem (clicável quando há link); sem
  imagem, nada aparece para ele.
- **R-18** — Próximos eventos (RH e Portal) a partir dos eventos do mural, com "Ver calendário" no Portal; os
  eventos entram no Calendário do Portal.
- **R-19** — Contador de novidades: publicações novas desde a última visita ao mural aparecem no item "Início" do
  menu do Portal e zeram quando a pessoa abre o Início.

### Segurança e trilha

- **R-20** — Escopo pela sessão: o RH vê a empresa ativa; o colaborador, a empresa do vínculo (PortalGuard).
  Publicação, comentário ou arquivo de outra empresa respondem 404.
- **R-21** — Trilha (`portal.mural.*`) só com ids: publicar, editar, fixar, encerrar/reabrir, excluir, imagem
  fixada e exclusão de comentário de outra pessoa. Nunca texto, nome de arquivo ou e-mail.
- **R-22** — Migration só aditiva.

### Estados

- **R-23** — Mural vazio (RH, com 3 atalhos; colaborador, com o que dá para fazer), filtro vazio, carregando e
  falha com "Tentar de novo"; plural correto em todos os contadores; celular em 375 px.

## Implementação

- **API** (`apps/api/src/portal/mural/`): regras puras (`regras-mural.ts`) e conferência do anexo
  (`anexo-mural.arquivo.ts`) com testes; `MuralService` com rotas do RH (`/v1/portal/mural`, recurso
  `portal_mural`) e do colaborador (`/v1/portal/eu/mural`, `PortalGuard`). Arquivos servidos `inline` com
  `sandbox` e `nosniff`, com faixa (`Range`) para o vídeo. O contador de novidades vai também no perfil do
  Portal (`pendencias.muralNovas`).
- **Banco:** migration aditiva `20261205100000_mural_portal` (tipos e tabelas `mural_*` e valores novos de
  `AuditAction`).
- **Web** (`apps/web/src/screens/mural/`): o mesmo componente nos dois lados — no RH, na página Portal (abaixo
  das aprovações; "Fixar uma imagem" e "Próximos eventos" na coluna); no Portal, no Início (abaixo do "Para
  você"). Eventos no Calendário do Portal, com horário e local.
- **Provas:** e2e `mural-portal.e2e-spec.ts` (PostgreSQL real) e prova por mutação nas regras de quem publica,
  limite de opções, limites de anexo, edição só do próprio comentário, escopo por empresa, sem e-mail com a
  chave desligada, confirmação de leitura duplicada, de outra empresa e sem pedido.

## Conferência ao vivo (V-01..V-23)

Ajustes feitos depois da comparação lado a lado, com textos próprios:

- Compositor: anexo por três botões com ícone (Foto, Vídeo e PDF) no rodapé, ao lado de Cancelar e Publicar;
  título e texto sem moldura; tipos com ícone; atalhos coloridos na mesma linha do campo fechado.
- Evento: texto no topo e os campos num painel; rótulos Data, Início e Término; Local com o seletor "Formato"
  (Local | Online, com ícone) ao lado.
- Enquete: pergunta sem rótulo visível; opções com marcador (círculo, ou quadrado com várias respostas); sem
  campo de texto extra; o limite de 7 opções vale também com cliques rápidos (e no servidor).
- Publicar: o nome acessível é sempre "Publicar"; o motivo do bloqueio vai na descrição (`aria-describedby`).
- Lista e cartão: sem abas de filtro com o mural vazio; menu com ícone em todos os itens e "Excluir" em
  vermelho; a janela de exclusão usa a variante destrutiva; avatares de quem curtiu; prévia do comentário mais
  recente com "Ver os N comentários"; menu "Opções do comentário"; "Desfazer" ao publicar comentário e ao
  excluir (a exclusão vai ao servidor depois de alguns segundos); "Sua presença" e "N responderam presença";
  "Ver quem votou" (RH, enquete identificada) e "Ninguém escolheu esta opção."; espaço reservado para a mídia.
- "Quem interagiu": abas conforme o tipo (presença só no evento; votos só na enquete).
- Página Portal do RH: "Boas-vindas ao mural, {nome}!"; o mural vem logo após os primeiros passos; a coluna
  da direita só em telas largas; aniversariantes até 4, nos próximos 30 dias.
- Erro de tamanho vindo do servidor diz o limite do tipo ("Arquivo maior que o limite de N MB.").

## Conferência ao vivo do colaborador (C-01..C-07)

- Aniversários no Início do Portal: próximos 30 dias, até 4, sem marca no nome da própria pessoa; vazio
  "Ninguém faz aniversário nos próximos 30 dias." (regra pura `aniversariosDoInicio`, com teste).
- Iniciais dos avatares do mural pela função comum do sistema (primeira e última palavra).
- Presença ("Vou participar", "Talvez", "Não vou") numa linha em 375 px; título do próximo evento em até 2
  linhas, com reticências.
- Comentário único: "Ver o comentário" (com 2 ou mais, "Ver os N comentários").
- Mural vazio com ilustração própria em SVG (só tokens) e ícones coloridos nos três itens.
- Calendário: subtítulo começa pelos eventos da empresa e a legenda abre com "Eventos da empresa".

## Fora de escopo

Respostas e curtidas em comentários, ordenação por relevância, publicações automáticas
de aniversário e boas-vindas, identidade própria do mural (logo e nome), conversão de vídeo no navegador, aviso
de novas publicações em tempo real, rascunho, agendamento, escolha de público e IA.
