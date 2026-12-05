# T229 — Recrutamento (fatia 1)

**Data:** 04/12/2026 · **Estado:** integrada em `main` pela PR #220 (squash `6c1696c`). A fatia 2 segue na [T231](t231-recrutamento-fatia-2.md).

## Objetivo

Dar ao RH um módulo de Recrutamento completo para a operação do dia a dia: abrir vagas, divulgar o
link, receber candidaturas sem login, conduzir as pessoas por um funil de etapas, reprovar com
motivo e retorno cordial, aprovar e contratar pela Nova admissão que já existe, e manter um banco
de talentos com uma linha por pessoa — tudo com as regras de LGPD do Evolli e sem IA.

## Decisões da proprietária (04/12/2026)

- **D-01 — Escopo da fatia 1:** vagas, detalhe da vaga com funil, ficha do candidato, reprovação e
  aprovação, contratação pela Nova admissão, páginas públicas (vaga, carreiras, candidatura e
  cadastro no banco de talentos), e-mails ao candidato e banco de talentos básico.
- **D-02 — Sem IA em nada.** Nenhum botão, opção, texto ou espaço reservado para IA: sem nota de
  aderência, sem sugestões de texto, sem referência salarial de mercado, sem leitura de currículo.
  Onde a ordenação padrão dependia de nota, vale a data (funil: "Mais recentes").
- **D-03 — Contratar reaproveita a Nova admissão (T195):** "Contratar" abre o cadastro em 4 etapas
  já preenchido com nome, e-mail, telefone e CPF da candidatura. Não existe admissão digital nesta
  fatia.
- **D-04 — Fora desta fatia:** indicadores da vaga, editor da página de carreiras, importação de
  currículos, QR code e cartaz, exportação e envio de pesquisa (ver Pendentes).

## Decisões da entrega

- **D-05 — Permissões:** dois recursos novos no RBAC — `recrutamento` (`read`, `create`, `alter`)
  e `curriculo_candidato` (`read`, baixar o arquivo). Só `rh`, com empresa ativa; o
  `master_tecnico` pelo acesso total (T221), também com empresa ativa. DP, gestor, financeiro,
  colaborador, auditor, DPO e admin técnico são negados. Menu, rotas e botões seguem o mesmo
  filtro; o servidor decide cada requisição.
- **D-06 — Etapas fixas:** Inscritos, Triagem, Entrevista, Aprovados e Reprovados, na ordem e nas
  cores próprias do Evolli (tokens de status). Não há tela para criar, renomear ou remover etapas;
  por isso são uma lista fechada no banco, e não uma tabela por vaga.
- **D-07 — Ciclo da vaga:** `rascunho` → `publicada` → `encerrada`; reabrir volta a `publicada` e
  limpa a data de encerramento. Não existe "pausada". Publicar exige as etapas 1 a 3 completas.
  Editar uma vaga publicada ou encerrada nunca muda a situação.
- **D-08 — Rascunho:** fica no navegador (por empresa e vaga), gravado 500 ms depois de cada
  mudança, só quando já há título, descrição ou algum item de lista. No servidor, só em "Salvar
  rascunho" (exige título) ou "Publicar vaga". Ao voltar à Nova vaga, aviso "Continuando de onde
  você parou" com a opção de começar do zero.
- **D-09 — Descrição em texto simples:** até 5.000 caracteres, com parágrafos e quebras de linha
  preservados na página pública. Não há HTML do usuário em lugar nenhum (nada a sanear, nenhum
  risco de script na página pública). O editor rico fica para quando houver o editor da página de
  carreiras.
- **D-10 — Endereços públicos:** a empresa ganha uma página de carreiras com código curto de 3
  dígitos (sequencial) e um endereço tirado do nome da empresa, criada sozinha na primeira
  publicação. A vaga ganha um código de 6 caracteres (letras minúsculas e números, sem os
  ambíguos) e um endereço tirado do título, com `-2`, `-3`… se repetir na empresa. O endereço da
  vaga é procurado pelo código; o texto do título no fim é só legibilidade.
- **D-11 — Candidatura pública em dois passos:** os dados vão primeiro (validados no servidor) e
  o currículo em seguida, com um passe de envio de uso único válido por 2 horas. A candidatura só
  existe para o RH depois que o currículo chega; se o arquivo não subir, a pessoa reenvia só o
  arquivo. Dados pendentes que vencem são apagados.
- **D-12 — Antiabuso:** até 30 envios por hora por endereço de rede e 5 por hora por e-mail (os
  dois guardados só como resumo criptográfico, nunca em claro); campo-armadilha invisível que, se
  preenchido, recebe uma resposta de sucesso falsa e não grava nada; uma candidatura por pessoa
  por vaga (mesmo CPF ou e-mail), recusada com aviso claro.
- **D-13 — Currículo:** até 10 MB, em PDF, DOC, DOCX, JPG, PNG, WebP ou HEIC, com a mesma
  conferência de formato, estrutura e macro dos documentos do colaborador (T213/T217) e o mesmo
  armazenamento privado. Reprovado pelo antivírus: recusado e apagado. Antivírus desligado ou fora
  do ar: o currículo entra "em verificação" e só pode ser baixado depois de aprovado (o RH pode
  pedir nova verificação). O RH pode enviar outro arquivo; o anterior continua guardado como
  versão.
- **D-14 — Banco de talentos:** uma linha por pessoa por empresa, unificada pelo CPF (e, sem CPF
  igual, pelo e-mail). Origens: candidatura em vaga, cadastro aberto (link público), importado e
  cadastrado pelo RH — as duas últimas só aparecem quando a importação e o cadastro manual
  existirem (fatia 2). Envios públicos nunca apagam dados já guardados da pessoa: só completam o
  que faltava; a candidatura guarda os próprios dados. Quem é reprovado continua no banco.
- **D-15 — Exclusão a pedido (LGPD):** "Excluir candidato" (ficha) e "Excluir do banco" (perfil)
  fazem a mesma coisa: confirmada digitando o nome da pessoa, ela some na hora de listas, quadros,
  contagens e buscas, em todas as vagas da empresa. Fica só uma cópia de segurança, inacessível
  pela interface, por 90 dias; depois disso currículos, candidaturas, anotações e histórico são
  apagados de vez. A trilha registra só ids.
- **D-16 — E-mails ao candidato:** confirmação da candidatura (sempre, quando o currículo chega),
  reprovação (só com "Avisar por e-mail"), reprovação por "Outro candidato selecionado" (na
  aprovação, quando escolhido) e vaga encerrada (só em "Encerrar e avisar"). Todos pela fila da
  T221/T226 (cota de 24 h, lista permitida fora da produção), no modelo visual único, com a
  empresa no topo, sem citar motivo nem comentário, e com pedido único por candidatura e tipo —
  nunca saem duas vezes. A ficha mostra a situação do e-mail de retorno.
- **D-17 — Aprovar:** soltar em Aprovados abre a escolha entre "Contratar agora" (abre a Nova
  admissão) e "Só mover para Aprovados", o destino dos demais em andamento (deixar, reprovar e
  avisar, reprovar sem avisar — motivo "Outro candidato selecionado") e "Encerrar a vaga também".
- **D-18 — Registro da contratação:** ao concluir a Nova admissão aberta pela candidatura, o
  Evolli liga a candidatura ao colaborador criado. O servidor confere que o colaborador é da mesma
  empresa e tem o mesmo CPF da candidatura. A candidatura ganha o selo "Contratado", o talento
  passa a "Virou colaborador" e a vaga guarda a primeira contratação (dias até contratar).
- **D-19 — Funil acessível:** no quadro, arrastar com o ponteiro ou, pelo teclado, Espaço para
  pegar o cartão, setas para escolher a coluna, Espaço para soltar e Esc para cancelar, com
  anúncio em região de status. Na lista, "Mover para" por linha e ações em lote (mover e
  reprovar). Mover para outra etapa comum tem "Desfazer" por 7 segundos.
- **D-20 — Motivos de reprovação:** os grupos padrão do Evolli (códigos fixos) e motivos próprios
  da empresa, criados na hora da reprovação (2 a 80 caracteres), reaproveitados nas próximas e
  arquiváveis. Motivo e comentário interno nunca vão ao candidato.
- **D-21 — Excluir vaga:** rascunho sai direto; vaga com candidatos exige marcar "Entendi que os N
  candidatos serão apagados" e apaga as candidaturas e anotações daquela vaga. A pessoa continua
  no banco de talentos com o currículo (ela consentiu com o banco); para apagá-la, existe a
  exclusão a pedido. Vaga publicada sugere encerrar em vez de excluir.
- **D-22 — Página de carreiras com padrão fixo:** nome da empresa, quantidade de vagas, cidade,
  porte, lista de vagas com busca e filtro por área e o convite ao banco de talentos, nas cores do
  Evolli. Logo, capa, cor e textos próprios chegam com o editor (fatia 2).
- **D-23 — Política de privacidade:** os formulários públicos apontam para a página institucional
  já existente (`#/privacidade`).
- **D-24 — Endereços no roteamento por hash:** painel em `#/recrutamento…` (lista com `?aba=`,
  `nova-vaga`, `vaga-publicada?vaga=`, `vaga/{id}?aba=candidatos|sobre`,
  `vaga/{id}/editar?secao=N`, `vaga/{id}/candidato/{candidaturaId}`, `banco-de-talentos` e
  `banco-de-talentos/{id}`); públicas em `#/carreiras/{código}/{empresa}`,
  `#/carreiras/{código}/{empresa}/banco-de-talentos` e `#/vaga/{empresa}/{código}/{título}` (com
  `?candidatura=1`).
- **D-25 — Auditoria:** criar, editar, publicar, encerrar, reabrir, duplicar e excluir vaga; mover,
  reprovar, desfazer reprovação, aprovar, contratar e corrigir dados da candidatura; anotar e
  apagar anotação; baixar e trocar currículo; criar e arquivar motivo; adicionar a vaga; excluir a
  pessoa. Só ids e a empresa — nunca nome, e-mail, CPF, motivo ou texto. A candidatura recebida
  pelo link público é registrada como evento do sistema.

## Requisitos

- **R-01 — Menu e trilha:** Pessoas › Recrutamento (abre e fecha), com Vagas e Banco de talentos,
  logo abaixo de Colaboradores. Trilha "Recrutamento / Vagas / …" e "Recrutamento / Banco de
  talentos".
- **R-02 — Lista vazia:** convite para abrir a primeira vaga, com "Começar do zero" e os três
  passos (publicar, receber currículos, contratar).
- **R-03 — Lista de vagas:** resumo (vagas abertas, candidatos para triar com alerta de mais de 5
  dias em Inscritos, tempo até contratar no ano), abas Abertas, Rascunhos e Encerradas com
  contador na URL, busca sem acento por título, área, cidade e nível, filtros (área, modelo,
  contrato, nível), ordenações, colunas por aba, menu de ações por vaga e mensagens de erro e de
  vazio.
- **R-04 — Nova vaga em 5 etapas:** Sobre a vaga, Descrição, Salário e benefícios, Perfil ideal
  (só RH) e Revisão; só etapas já alcançadas são clicáveis; validação ao avançar com mensagem
  agregada dos campos que faltam; rascunho no navegador e no servidor; guarda de saída.
- **R-05 — Sobre a vaga:** título (até 200), área, nível, modelo de trabalho (com "Outro" até 80),
  cidade (até 100) e UF, regime (com "Outro" até 80).
- **R-06 — Descrição:** texto (até 5.000), responsabilidades (1 a 8), requisitos obrigatórios (1 a
  6), desejáveis (até 4) e formação mínima (até 200).
- **R-07 — Salário e benefícios:** faixa mensal (pelo menos um valor; mínimo de R$ 100; máximo não
  menor que o mínimo), mostrar ou não na vaga pública e até 15 benefícios — os ativos do módulo
  Benefícios e itens só desta vaga (até 60 caracteres).
- **R-08 — Perfil ideal:** perfil desejado (até 3.000) e até 6 competências com o que observar na
  entrevista. Nunca aparece no público.
- **R-09 — Revisão e publicação:** prévia em cartões com "Editar" por seção; publicar valida as
  etapas 1 a 3 e leva à tela de divulgação.
- **R-10 — Vaga publicada:** link com "Copiar", compartilhamento direto (redes e e-mail) e textos
  prontos para WhatsApp e redes em estilos fixos, montados com os dados da vaga.
- **R-11 — Ciclo da vaga:** editar por seção sem mudar a situação, encerrar (avisando ou não),
  reabrir, duplicar (escolhendo o que levar), excluir com as travas de D-21 e meta para fechar (1
  a 365 dias).
- **R-12 — Detalhe da vaga:** cabeçalho com situação e ações por situação, abas Candidatos e
  Sobre a vaga (cartões com "Editar"/"Preencher") e mensagens de vaga inexistente ou de outra
  empresa.
- **R-13 — Funil:** quadro com as 5 etapas (40 cartões por coluna e "Mostrar mais"), lista com
  "Mover para", seleção (com intervalo pelo Shift) e ações em lote, busca, filtros (novos nas
  últimas 48 horas, com currículo, cidade), ordenação e alternância quadro/lista na URL.
- **R-14 — Reprovar:** motivo padrão ou próprio, comentário interno, aviso opcional por e-mail com
  prévia; individual ou em lote; desfazer pela ficha.
- **R-15 — Ficha do candidato:** navegação entre candidatos da vaga (J/K), mover, currículo
  (visualização, download, troca e versões), dados (com correção pelo RH), histórico na vaga,
  anotações internas e exclusão a pedido.
- **R-16 — Aprovar e contratar:** conforme D-17 e D-18.
- **R-17 — Envio de pesquisa:** fatia 2.
- **R-18 — Indicadores da vaga:** fatia 2.
- **R-19 — Página pública da vaga:** cabeçalho da empresa, dados da vaga, requisitos, benefícios,
  salário (ou "a combinar"), compartilhar e convite ao banco de talentos. Nada do perfil ideal.
- **R-20 — Candidatura:** currículo, nome, sobrenome, e-mail, telefone com DDD, CPF, CEP com
  preenchimento de cidade e bairro, experiência na área, mensagem (até 1.000) e consentimento
  obrigatório; validações no navegador e no servidor; confirmação com os próximos passos.
- **R-21 — Editor da página de carreiras:** fatia 2.
- **R-22 — Página de carreiras pública:** conforme D-22.
- **R-23 — Cadastro no banco de talentos:** nome, sobrenome, e-mail, telefone, CPF, CEP, área ou
  cargo procurado (até 140), experiência, currículo, sobre você (até 1.200) e consentimento.
- **R-24 — Banco de talentos:** resumo, segmentos (todos, em processo, já participaram, cadastro
  aberto), busca por nome, cargo, CPF (a partir de 3 dígitos) ou e-mail, filtros (situação,
  origem, experiência, cidade/UF), selo "Novo" (48 horas), paginação e "Copiar link de cadastro".
- **R-25 — Perfil do talento:** vagas em andamento e histórico, currículo, anotações, "Adicionar a
  uma vaga", copiar link do perfil e "Excluir do banco".
- **R-26 — Importar currículos:** fatia 2.
- **R-27 — E-mails ao candidato:** conforme D-16.
- **R-28 — Permissões e regras:** conforme D-05, D-15 e os limites desta lista.

## Pendentes (fatia 2)

- Indicadores da vaga e exportações (planilha de candidatos, indicadores e PDF).
- Editor da página de carreiras (endereço próprio, logo, capa, cor, textos, redes, vagas visíveis
  e ordem) e o atalho `#/carreiras/{empresa}` sem código.
- Importação de currículos e cadastro manual de talento pelo RH.
- Exportação do banco de talentos.
- QR code da vaga e cartaz A4.
- Envio de pesquisa ao candidato (com CPF), roteiro de entrevista com perguntas próprias,
  documentos extras da candidatura, ficha e roteiro em PDF e menções com @ nas anotações.
- Admissão digital pelo Portal (convite, documentos e revisão).
- Filtro por distância (até 40 km).

## Em aberto (para a proprietária)

- **DP no Recrutamento:** nesta fatia o DP não acessa. Decidir se entra como operador ou só leitura.
- **Perfil de visualização** (só consulta, com formulários travados): depende da diretriz de
  perfis prontos (tarefa futura); hoje não há papel de leitura no Recrutamento.
- **Gestor da área:** se o gestor deve ver as vagas da própria área.
- **Cópia de segurança de 90 dias** depois da exclusão a pedido: confirmar o prazo com o DPO.
- **Limites antiabuso** (30 por hora por rede e 5 por hora por e-mail): ajustar se a operação real
  pedir.
- **Endereço de rede atrás de proxy:** a API não declara proxy confiável; atrás de um proxy reverso,
  todos os envios podem parecer vir do mesmo endereço e o limite por rede vale para todos juntos (por
  isso 30 por hora, folgado). Configurar o proxy confiável na publicação é pendência de operação.
