# T224 — Portal do colaborador

**Data:** 01/12/2026 · **Estado:** implementada (branch `codex/t224-portal`).

## Objetivo

Dar ao colaborador acesso individual às próprias informações e ao autoatendimento, ligado aos módulos do RH.

## Decisões

- **D1** — Login em tela única para RH e colaborador; cada perfil vai ao seu destino.
- **D2** — Convite por e-mail (fila da T221): individual pela ficha (com "aproveitar e convidar mais N") e em lote;
  link de uso único válido por 7 dias, reenviável; prévia do e-mail.
- **D3** — Ativação em 2 etapas: confirmar identidade pelo CPF; criar acesso (e-mail pessoal, telefone, senha com
  medidor de força e regras, confirmação e aceite de termos e privacidade). "Primeiro acesso" pelo e-mail com
  resposta neutra.
- **D4** — Acesso individual: o colaborador vê só os próprios dados, sempre na empresa do vínculo.
- **D5** — Escopo da 1ª versão: início (pendências e aniversariantes), calendário, minha escala e ponto, meus
  dados (edição com aprovação do RH), documentos, holerite, benefícios, férias e ausências (pedido com validação
  das regras na tela e no servidor), pesquisas, meu desenvolvimento (PDI e 1:1, sem IA) e solicitações.
- **D6** — Mural de comunicados fica para a fatia 2.
- **D7** — Sem IA no Portal.
- **D8** — "Alterar senha" no menu da conta; guarda global de edição em "Editar meus dados".
- **D9** — Celular: barra inferior com atalhos e folha "Mais".

## Requisitos implementados

Mapeamento funcional (141 itens) mantido fora do Git; abaixo, o que a entrega cobre, com textos próprios e a
marca Evolli.

### Segurança (D4)

- Toda rota do colaborador (`/v1/portal/eu/*`) passa pelo `PortalGuard`: conta `colaborador` → ligação vigente
  conta ↔ pessoa (DP-23) na empresa da conta → vínculo ativo. Nenhuma rota aceita id de pessoa ou empresa do
  navegador; registro de outra pessoa responde 404 (provado no e2e: documento, ausência, alteração, pesquisa e 1:1).
- RH, DP e gestor não entram no Portal (403); a conta do Portal não entra nas rotas do RH (403).
- Novos recursos RBAC `portal_convite` e `portal_alteracao_dados`: `rh` e `dp` com empresa ativa; `master_tecnico`
  pelo acesso total.
- Trilha (`portal.*`) só com ids; nunca e-mail, CPF, token, senha ou valor alterado.

### Convite e ativação (D1, D2, D3)

- Login em tela única (RH e colaborador); o colaborador vai ao Portal. Link "Primeiro acesso" no login.
- Convite individual pela ficha (com "aproveitar e convidar mais N") e em lote pela página Portal do colaborador do
  RH; prévia do e-mail; reenvio revoga o link anterior; revogação.
- Token: 256 bits, só o hash SHA-256 gravado, uso único, 7 dias; no máximo um convite aberto por pessoa (índice
  parcial). E-mail pela fila da T221 (categoria convite), com modelo próprio do Evolli.
- Ativação em 2 etapas: CPF (5 erros revogam o link) e criação do acesso (e-mail para avisos, celular, senha com
  medidor e regras ao vivo, confirmação, aceite de termos e privacidade). Contatos alterados na ativação viram
  pedido ao RH. Sessão nasce na ativação.
- Senha do Portal: 8 a 256 caracteres, letra e número, nunca senha comum; Argon2id. "Esqueci minha senha" segue a
  regra do Portal para a conta `colaborador` e a de sempre (15+) para as demais.
- "Primeiro acesso": resposta sempre neutra; reenvia o link só a quem o RH já convidou e ainda não ativou.

### Portal (D5, D7, D8, D9)

- Início (pendências e aniversariantes), calendário (feriados nacionais fixos e locais da escala, aniversários,
  próprias ausências), minha escala (dias publicados e padrão) e ponto do mês (só leitura).
- Meus dados (pessoais, endereço, contatos, emergência, contrato, salários, dependentes) e "Editar meus dados"
  com lista fechada de campos, uma pendente por vez, guarda global de edição (T200); o RH aprova (grava pelos
  serviços do cadastro, com trilha) ou recusa com motivo.
- Documentos: lista, download dos próprios, anexo pela pessoa entra aguardando a revisão do RH (T217).
- Holerite: estado vazio (não há fonte de holerites no Evolli).
- Benefícios do mês e detalhe mês a mês (12 meses).
- Férias e ausências: saldo, pedidos, simulação e pedido validados na tela e no servidor (tipos do Portal, datas,
  regras da CLT e da política de férias); cancelamento só do próprio pedido pendente.
- Pesquisas: abertas e respondidas; responder sem repetir CPF (passe da sessão, 2 h, uso único).
- Meu desenvolvimento: PDI e 1:1 só leitura, sem nota privada e sem IA.
- Solicitações: pedidos de ausência, alterações de dados e solicitações da Central ligadas ao vínculo.
- "Alterar senha" no menu da conta (encerra as outras sessões).
- Celular: barra inferior (Início, Benefícios, Pesquisas, Holerite, Mais) e folha "Mais".

### Banco

- Migration aditiva `20261204100000_portal_colaborador`: `portal_convite` e `portal_alteracao_dados`, valores
  novos de `AuditAction`, índices parciais e `REVOKE DELETE` das duas tabelas.

### Paridade com a referência (2ª rodada)

- Holerite: o RH anexa por mês (tipo "Holerite" nos documentos da ficha, com a competência; um por mês); o Portal
  lista mês a mês com Ver e Baixar.
- Meus dados: abas Dados bancários, Dados acadêmicos e Dependentes com "Adicionar" e erros por campo; os três
  passam pela aprovação do RH (`portal_pedido`) e viram registro (contas e formações em tabelas novas; o RH as vê
  na edição do colaborador). Cartões "Seu cadastro" e "Algo errado?", indicadores de salário com linha do tempo ou
  tabela, nome completo, cargo e contratação, aba no endereço (`?aba=`), contadores e foto grande.
- Editar meus dados: seções com ponto na alterada, foto da conta (T208, troca direta), CEP que preenche o
  endereço (rota própria do Portal, só leitura) e formação.
- Minha escala: "Pedir troca" (turno ou folga) como pedido ao gestor (se houver) e ao RH, decidido na página do
  Portal do RH; o menu só mostra a escala para quem tem escala ou padrão.
- Documentos: lista com formato, tipo, arquivo, "Enviado por" e data; anexar com área de soltar, DOC/DOCX, WebP
  e HEIC, tipos CNH, Diploma ou certificado e Atestado médico, nome opcional em todo tipo.
- Férias: "Folga compensatória", "Day off de aniversário" e calendário embutido para o intervalo.
- Calendário (próximos atravessando o mês, dias de outro mês em cinza, faixa semanal no celular), benefícios
  (barra empilhada e linha clicável no celular), início no celular, tempo estimado das pesquisas.
- Shell: menu recolhível (como a T206), "Ajuda", trilha com ícone, "Sair" com porta, CNPJ da empresa.
- Telas públicas: rodapé com Termos de uso, Privacidade e Central de ajuda (páginas simples); rótulos da
  ativação; "Não é <nome>? Avise o RH" cancela o link, registra na trilha e avisa o RH por e-mail.
- Gênero "Outro" aparece como "Não binário" em todo o sistema (o código gravado não muda).
- Captura ao vivo (R-142..R-154): holerite em `#/portal/holerites`; "Pai / Mãe" em pílula única; "Nova
  formação" embutida com rótulo à esquerda; textos, placeholders e limites dos dados bancários e dependentes;
  CEP com "O CEP tem 8 números." e os selos "Encontrado"/"Não encontrado"; cadeado "Só o RH pode remover" nos
  documentos do RH; salários em linha do tempo e tabela (Período, Cargo, Contrato, Salário); medidas da
  referência (menu 248/64 px, cabeçalho 64/60 px, coluna de 1080 px, barra inferior de 64 px, botão flutuante a
  84 px); raio, tipografia e espaçamentos sempre pelos tokens do Evolli (raio 18 px, título 26 px). Mantido: bancários, dependentes e formação passam
  pela aprovação do RH (a referência grava direto); gênero e estado civil com o rótulo certo (sem o defeito da
  referência em minúsculas).
- Migrations aditivas `20261204110000_portal_paridade` e `20261204110100_portal_holerite_competencia`.

### Comparação final (3ª rodada)

- Meus dados: o endereço manda na aba (`?aba=`; Voltar/Avançar troca a aba); Documentos virou aba com contador
  (`?aba=documentos`; o endereço antigo `#/portal/documentos` abre a aba) e saiu do menu; aba ativa no celular em
  pílula escura; Jornada vem do turno da escala vigente ou da jornada da ficha; linha do tempo de salários com o
  cargo no título e o registro mais antigo como "Salário inicial".
- Editar meus dados: ajudas de seção e de campo; UF do CEP como sigla; rodapé com um botão por linha no celular.
- Nascimento no futuro (dependente e identificação da pesquisa): "A data não pode ser no futuro.", também
  recusado no servidor (`futura`). O campo é texto com máscara dd/mm/aaaa, então o limite é pela validação.
- Pesquisa no Portal: tela cheia por cima do Portal, direto na pergunta 1 (a abertura só aparece quando há grupo
  a escolher); o tempo estimado usa uma só função no cartão, na introdução e na API.
- Férias, Minha escala, Início, Desenvolvimento (`?aba=reunioes`), ativação com link inválido e folha "Mais"
  ajustados; iniciais do avatar ignoram pontuação.

### Avisos e menu (RH/DP)

- Avisos por e-mail pela fila da T221 (categoria `aviso`; cota de 24 h e lista permitida): ao RH/DP da empresa
  (contas `rh` e `dp` ativas com acesso à empresa) quando chega pelo Portal uma alteração de dados, um pedido ou
  um pedido de férias; à pessoa (e-mail do cadastro) quando o RH aprova ou recusa uma alteração ou um pedido. Os
  textos não levam o conteúdo do pedido; falha no aviso não derruba a operação.
- Item "Portal" do menu lateral com selo "Beta" e contador de pendentes (alterações e pedidos abertos da empresa
  ativa), por `GET /v1/portal/pendentes`. Férias pedidas no Portal: a decisão do RH (aprovar ou recusar) também
  vai por e-mail à pessoa.
- Lado do RH (refeito na 4ª rodada, D-01..D-32 do mapa do RH): página inicial do Portal
  (`#/portal-do-colaborador`) com data e saudação, cartão "Primeiros passos" (3 indicadores, "Convidar N
  colaboradores", "Como funciona", "Lembrar depois"), coluna principal com as telas de aprovação mantidas
  ("Alterações de dados" e "Pedidos do Portal", com contador) e coluna lateral com "Convites do Portal" e
  Aniversariantes (`GET /v1/portal/aniversariantes`, só dia e mês); página "Convidar o time"
  (`#/portal-do-colaborador/convidar`) com 4 indicadores ("Com e-mail" = quem pode receber agora, nota "Mais N já
  convidados"; `resumo.comEmailNoCadastro` para a cobertura), cobertura em duas cores com "Atualizar e-mails",
  "Como funciona" em 4 passos, "Privacidade e regras" com 3 cartões de regra e a faixa final; gaveta "Quem ainda
  não está no Portal" com linhas limpas que abrem a ficha e lote que inclui os já convidados (reenvio só depois de
  5 minutos: `recente`; recusa da fila: `nao_enfileirado`). E-mails por planilha: modelo .xlsx (Nome, Matrícula,
  E-mail, id técnico; sem CPF), prévia e gravação só do e-mail pessoal (`/v1/portal/emails`, unicidade por empresa
  e auditoria). Prévia com o assunto como título e "De · Para"; e-mail com moldura de celular. Ficha: faixa com
  "Conta ativa", criação e último acesso ou o convite (selo "Convite enviado") com e-mail e prazo; menu ⋯
  "Reenviar convite"; a janela de convite lista também os sem e-mail, com caixa bloqueada. Revogar e reenviar
  individual ficam na ficha; textos do Portal do RH neutros de gênero; mural fica para a fatia 2.
- Pente fino do Portal do RH (F-01..F-35): conteúdo em 1080 px centralizado; trilha só na barra do topo ("Portal" e
  "Portal / Convidar o time") e título da aba por página; selo "Beta" na linha do item; ilustração própria em SVG
  no "Primeiros passos"; cor de avatar fixa por pessoa sobre os tokens de gráfico; "Como funciona" em 4 cartões
  com miniaturas próprias; privacidade numa caixa só e regras em cartões horizontais; prévia de 640 px com a 1ª
  pessoa que pode receber; e-mail com bloco de marca, celular e passos em linha; janela de convite da ficha com
  680 px, cabeçalho em faixa, cartões horizontais e lista curta com "Ver mais". Mantida a confirmação "Enviar N
  convites?".
- Pente fino do Portal do colaborador (P-01..P-37): nenhum valor cru do banco na tela (padrão da escala pelo rótulo
  do cadastro); campo de data próprio (`CampoDeData`, máscara dd/mm/aaaa e ícone) no lugar do `type=date`; gavetas
  com ícone e subtítulo no cabeçalho e Cancelar à esquerda; tipos de pedido em grade 2×2; anexar documento em
  gaveta com área de soltar; cabeçalho e faixa de Meus dados, vazios com ilustração própria e `VazioDoPortal`;
  Editar em 4 seções planas com campos em pares; Calendário com "Próximos" em cima e lista além do mês; Benefícios
  em 2 colunas com detalhe em `#/portal/beneficios/<id>`; Pesquisas em seções com cartões em 2 colunas; clicar no
  menu remonta a tela. Holerite não promete e-mail (não há aviso de holerite). Venda de 1/3 continua nas regras
  de férias (é regra do Evolli). O demo-seed dá à pessoa do `colaborador.alfa` salário, documentos, holerite,
  escala publicada, férias e benefício.
- Sugestão de outra data: a pessoa vê as datas sugeridas em Férias e ausências e aceita (o pedido passa às datas
  sugeridas e volta ao RH, com nova conferência de vínculo, sobreposição e saldo) ou recusa (o pedido é cancelado
  e o saldo volta); só a própria pessoa responde (404 para pedido de outra), com auditoria própria.

## Limitações

- Mural de comunicados, eventos, enquetes e curtidas ficam para a fatia 2 (D6).
- Uma conta por pessoa: quem já acessa o sistema por outra conta (ex.: gestor) ou cujo e-mail já é login de outra
  conta não recebe convite; sem troca de empresa no Portal (uma conta por empresa; o cartão mostra o CNPJ).
- Feriados móveis (Carnaval, Sexta-feira Santa, Corpus Christi) não aparecem, como no resto do sistema.
- A foto é a da conta (T208), trocada direto, sem aprovação; a foto do cadastro do RH continua do RH.
- O gestor ainda não tem tela para decidir trocas na escala e pedidos de férias: o RH decide os que aguardam o
  gestor. Aprovar a troca não altera o quadro da escala (o RH ajusta).
- Dados bancários e formação: o RH só lê na edição do colaborador; incluir, editar e remover pelo RH ficam para
  a entrega do cadastro.
- Criação de solicitações da Central pelo Portal não entrou; os pedidos são feitos em Férias e ausências e em
  Editar meus dados.
- Pesquisa anônima continua listada como aberta depois de respondida (por desenho, nada liga a pessoa à resposta).
- Desligado (sem vínculo ativo) perde o acesso ao Portal.
