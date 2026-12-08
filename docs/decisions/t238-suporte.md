# T238 — Módulo Suporte

**Data:** 08/12/2026 · **Estado:** em andamento na branch `claude/t238-suporte`, a partir do squash
da T237 em `main` (`3cd4fb9`, PR #228). Sem PR.

## Objetivo

O item **Suporte** do rodapé do menu deixa de ser "Em desenvolvimento" e vira o canal de atendimento
do Evolli: quem usa o painel abre chamados (dúvida, problema, sugestão, elogio ou crítica), acompanha
a conversa com a equipe de suporte, envia prints e arquivos e avalia o atendimento no fim. A equipe
de suporte (contas master técnico) atende todos os chamados numa caixa própria.

## Decisões da proprietária (08/12/2026)

- **D1 Quem atende:** as contas master técnico, numa caixa com os chamados de todas as empresas.
  Cada usuário vê só os chamados que ele mesmo abriu.
- **D2 Como responder:** os dois lados respondem dentro do Evolli; cada mensagem nova gera um aviso
  por e-mail com o link do chamado. O sistema não lê caixa de e-mail.
- **D3 Anexos:** prints e arquivos ao abrir e ao responder, com os limites de envio do sistema e
  sem trava por falta de antivírus (decisão da diretoria na T237).
- **D4 WhatsApp e tutoriais:** botão de WhatsApp do suporte e link de tutoriais em vídeo, os dois
  definidos pelo master em Configurações do sistema; vazios, os botões somem.
- **D5 Sem IA:** não há assistente automático; a primeira resposta é sempre de uma pessoa.

## Requisitos (R-xx)

- **R-173 Menu e acesso.** Rodapé › Suporte abre o módulo (`suporte`). Todo perfil do painel (dono,
  RH, DP, financeiro, gestor) abre chamados e vê só os próprios. O master técnico vê a caixa de
  atendimento (R-191). O Portal do colaborador não tem Suporte (a referência não tem).
- **R-174 Cabeçalho.** Título "Suporte" e subtítulo próprio dizendo que a conversa fica salva ali.
  À direita: **Tutoriais** (abre o link configurado em nova aba), **WhatsApp** (R-187) e o botão
  principal **Abrir chamado**. Sem link ou número configurado, o botão correspondente some. No
  celular, Tutoriais e WhatsApp lado a lado e Abrir chamado em largura total.
- **R-175 Vazio.** Sem nenhum chamado: no lugar das abas e da tabela, um quadro com ícone, título
  "Nenhum chamado aberto ainda", texto convidando a contar a dúvida, o erro ou a sugestão, e os
  botões **Abrir chamado** e **Ver tutoriais** (se houver link). O botão do cabeçalho some nesse
  estado.
- **R-176 Abas e busca.** Abas **Em andamento**, **Resolvidos** e **Todos**, cada uma com a
  contagem. "Em andamento" é tudo que não está Resolvido nem Encerrado; "Resolvidos" junta Resolvido
  e Encerrado. Busca por número (aceita "#"), assunto ou relato, sem diferenciar acento nem
  maiúscula. Mensagens vazias próprias: busca sem resultado, nada em andamento (lembrando que os
  concluídos ficam em Resolvidos) e nada resolvido.
- **R-177 Tabela.** Colunas **Chamado** (número, assunto, trecho do relato em uma linha e o ponto de
  resposta nova), **Situação** e **Última mensagem** (autor — "Você" ou "Equipe de suporte" — e
  quando). Na aba Resolvidos as duas últimas viram **Concluído em** e **Sua avaliação** (nota, o
  atalho "Avaliar" quando resolvido e ainda sem nota, ou "—"). Linha inteira clicável e com Enter;
  três linhas de esqueleto ao carregar; mensagem de erro com convite a atualizar. No celular a
  situação e a data descem para baixo do assunto.
- **R-178 Situações.** Recebido (aberto), Com a equipe de suporte, Em correção, Aguardando sua
  resposta, Resolvido e Encerrado, cada uma com o tom próprio (neutro, neutro, informação, atenção,
  sucesso, cinza) e o ponto colorido na pílula.
- **R-179 Resposta nova.** O chamado fica com ponto e assunto em negrito quando a última mensagem é
  da equipe e chegou depois da última vez que o usuário abriu o chamado. A leitura fica gravada no
  servidor (vale em qualquer aparelho).
- **R-180 Abrir chamado.** Tela própria com voltar, título "Abrir chamado" e subtítulo. Seções:
  **Sobre o chamado** — Tipo (Dúvida, Problema, Sugestão, Elogio ou crítica, Outro, cada um com uma
  linha de explicação, em lista de escolha única) e Área do sistema (lista dos módulos do Evolli e
  "Outro"); **O que aconteceu?** — Relato (10 a 2.000 caracteres, contador, aviso para nunca mandar
  senha nem CPF) e Prints e arquivos; **Contato** — e-mail da conta (só leitura, com a dica de onde
  trocar) e Telefone (opcional, com máscara, já preenchido com o telefone do último chamado, quando houver). Erros por campo
  só depois da primeira tentativa de envio. Rodapé fixo com o aviso de quem responde, **Cancelar** e
  **Enviar chamado** ("Enviando…" durante o envio). Deu certo: abre o chamado com o aviso "Chamado #N
  aberto. Enviamos a confirmação para o seu e-mail." Parâmetros na URL (tipo, área, mensagem)
  preenchem o formulário.
- **R-181 Número e assunto.** Número sequencial único no sistema (#N). O assunto é montado sozinho:
  "Tipo em Área" (ex.: "Dúvida em Colaboradores").
- **R-182 Anexos.** Até 5 arquivos por mensagem (imagens, PDF, planilhas e documentos), no limite de
  tamanho do sistema. Sem antivírus em uso, o arquivo passa e abre normalmente. Só o dono do chamado
  e o master baixam.
- **R-183 Conversa.** Cabeçalho com voltar, assunto, situação e "#N · aberto em dd/mm/aaaa, hh:mm".
  Mensagens em ordem, com separador de data (Hoje, Ontem, "8 de dezembro", com o ano quando não é o
  atual); cada uma com a foto ou inicial, o autor ("Você" ou "Equipe de suporte"), o horário, o
  texto com as quebras de linha e os anexos. Com mais de 6 mensagens aparecem a primeira e as 4
  últimas, com o botão "Mostrar N mensagens anteriores" (plural correto).
- **R-184 Avisos da conversa.** Recebido e só a mensagem inicial: "Recebemos seu chamado…". Aguardando
  sua resposta: aviso de atenção de que o chamado é encerrado se não houver resposta em 2 dias. Em
  correção: aviso de que a correção está em andamento e será avisada na conversa.
- **R-185 Responder.** Caixa de resposta com anexos no fim da conversa (adaptação da D2). Responder um
  chamado Aguardando sua resposta ou Resolvido devolve para Com a equipe de suporte (o resolvido é
  reaberto). Encerrado: quadro "Este chamado foi encerrado", sem resposta, com **Abrir chamado**.
- **R-186 Detalhes.** Painel lateral (embaixo no celular) com Número, Tipo, Área, Aberto em, Última
  mensagem e, conforme o caso, Resolvido em ou Encerrado em; bloco "Como responder" (pelo painel, com
  aviso por e-mail para o e-mail da conta); bloco "Prefere conversar?" com o WhatsApp e o lembrete de
  que a conversa por lá não entra no histórico.
- **R-187 WhatsApp.** Janela de confirmação: aviso de que a conversa não fica no histórico, número e
  atendimento; **Voltar** e **Abrir WhatsApp** (abre a conversa em nova aba).
- **R-188 Avaliação no painel.** Chamado Resolvido com pedido de avaliação mostra "Como foi o
  atendimento?" com cinco notas (Péssimo, Ruim, Regular, Bom, Excelente). Escolhida a nota, pede um
  comentário opcional (até 1.000 caracteres, **Agora não** / **Enviar comentário**); depois mostra
  "Sua avaliação: …" com o comentário e **Trocar nota**. Abaixo, lembrete de que responder reabre o
  chamado.
- **R-189 Avaliação pelo e-mail.** O e-mail de resolvido traz o botão **Avaliar o atendimento**
  (link próprio, só o hash fica gravado). O link abre uma página pública sem login com as cinco
  notas: a escolhida é registrada na hora, a página agradece pelo primeiro nome, deixa trocar a nota
  e mandar comentário. Erros próprios: link inválido, link expirado (30 dias) e
  chamado ainda não pronto para avaliar.
- **R-190 Não encontrado.** Chamado inexistente ou de outra pessoa: "Chamado não encontrado" com o
  número e **Voltar para Suporte**.
- **R-191 Caixa de atendimento (master).** Lista de todos os chamados com as mesmas abas, busca
  (também por empresa e solicitante) e colunas com solicitante e empresa. No chamado: conversa,
  resposta com anexos, troca de situação (Com a equipe de suporte, Em correção, Aguardando resposta,
  Resolvido, Encerrado) e dados do solicitante (nome, e-mail, telefone, empresa). Ao resolver, o
  pedido de avaliação sai junto. Chamado novo e resposta do usuário aparecem como não lidos para o
  master.
- **R-192 Encerramento automático.** Aguardando sua resposta sem retorno do usuário por 2 dias vira
  Encerrado sozinho (rotina periódica), com aviso por e-mail.
- **R-193 E-mails.** No padrão visual dos e-mails do sistema e dentro do limite diário: confirmação
  de abertura ao usuário; aviso ao master de chamado novo e de resposta do usuário; aviso ao usuário
  de resposta da equipe, de chamado resolvido (com as notas) e de encerrado.
- **R-194 Configurações do sistema.** Master define o número de WhatsApp do suporte e o link dos
  tutoriais (não são segredos). Vazios, os botões somem.
- **R-195 Trilha.** Abertura, resposta, troca de situação, encerramento automático e avaliação ficam
  na trilha de auditoria, só com ids.

## Fora de escopo

- Assistente automático e qualquer uso de IA (D5).
- Leitura de respostas por e-mail (D2) e histórico de conversas do WhatsApp.
- Central de ajuda (FAQ, base de conhecimento e tutoriais próprios), que é a última entrega antes da
  produção.
