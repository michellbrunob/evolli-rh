# T265 — Mapa dos campos antigos ainda lidos

**Data:** 17/12/2026 · **Base:** `main` em `9ca07f50` · **Estado:** fatia 0 (só leitura), aguardando
aprovação. Nenhum código, coluna ou dado foi alterado.

## 1. Como foi feito

1. Análise das 1.680 colunas, 147 tabelas e 93 listas do `schema.prisma`: quem grava e quem lê cada
   uma, pelos tipos do Prisma.
2. Arquivos, funções e rotas que a web em produção não alcança.
3. Comparação dos rótulos de cada lista entre telas, Portal, e-mails, PDF e Excel.
4. Leitura do código, módulo por módulo, do formulário até o destino.
5. Contagens agregadas na homologação, em sessão só de leitura.

**Classes:** **A** grava num campo e lê em outro (ou por outra regra) · **B** é lido, mas nenhuma
tela edita · **C** é gravado e ninguém lê · **D** código sem uso · **E** nomes ou opções diferentes
para o mesmo dado.

**✔** = conferido uma segunda vez no código. Os demais vêm da leitura por módulo e são confirmados
pelo teste que abre cada correção.

Caminhos: `api/` = `apps/api/src/` · `web/` = `apps/web/src/`.

## 2. Resumo

- **O mais urgente:** hoje nenhuma tela do menu muda o cargo ou o departamento de quem já foi
  admitido (CAD-1). A única que faz isso ficou sem caminho de acesso.
- **A causa mais comum:** módulos novos passaram a gravar em tabelas novas (Escala, Benefícios,
  Portal, gestor direto), e parte do sistema continuou lendo as antigas.
- **Momento bom para corrigir:** a homologação tem 5 pessoas e quase nenhum registro nos módulos
  afetados. Hoje os casos atingem o gênero de 5 pessoas, 1 gestor direto e 4 valores de auxílio
  (seção 6). Só os auxílios pedem recadastro, e nenhum dado é apagado.

## 3. Mapa por módulo

### 3.1 Cadastro e ficha

| Nº      | Cl.  | Dado                                                                                       | Quem grava                                                                            | Quem lê                                                                             | Efeito                                                                                                                                                                                          | Grav.    | Correção proposta                                                              |
| ------- | ---- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------ |
| CAD-1 ✔ | B    | Cargo, departamento e demais dados da lotação (`alocacao_organizacional`)                  | Admissão; depois, só `HistoricoFuncionalScreen` (`web/screens/pessoas/`)              | Todo o sistema                                                                      | A faixa que abria o Histórico funcional só aparece fora de Colaboradores, e nada mais leva até ela (`PessoasScreen.tsx:294`). A edição manda usar essa tela (`SecaoDadosProfissionais.tsx:289`) | **Alta** | Ação "Mudar cargo ou lotação" na ficha, usando a movimentação que já existe    |
| CAD-2 ✔ | A    | Cargo e modelo de contrato da aba Salários (`alteracao_salarial.cargo`, `modelo_contrato`) | `AbaSalarios.tsx:1093` (texto livre)                                                  | Só a própria aba                                                                    | O RH escreve o cargo novo no reajuste, e a lotação, a lista, o organograma e as promoções do Dashboard não mudam                                                                                | **Alta** | Trocar pela lista de cargos e, ao salvar, registrar a movimentação (decisão 2) |
| CAD-3 ✔ | A    | Gênero (`perfil_pessoal.genero` × `sexo`)                                                  | Ficha, admissão, importação e Portal gravam `genero`                                  | Dashboard e PDF anual leem `sexo` (`api/dashboard/leitura-do-ano.ts:111`)           | Gráfico, pirâmide e "cadastro completo" errados. Atinge as 5 pessoas                                                                                                                            | **Alta** | Em correção na T264                                                            |
| CAD-4 ✔ | A, B | Escolaridade (`perfil_pessoal.escolaridade` × `formacao_colaborador`)                      | Portal grava `formacao_colaborador`; nenhuma tela grava `escolaridade`                | Dashboard e PDF leem `escolaridade` (`leitura-do-ano.ts:112`)                       | "Sem escolaridade" nunca some, e o cadastro novo nunca fica completo                                                                                                                            | **Alta** | Campo na ficha, na admissão e na importação; regra da decisão 3                |
| CAD-5 ✔ | B    | Saudação, nacionalidade, naturalidade, nome do pai, nome da mãe e curso                    | Nenhuma tela; a edição só repassa o valor gravado (`EditarColaboradorScreen.tsx:774`) | Ninguém                                                                             | Dado invisível. 0 preenchidos                                                                                                                                                                   | Média    | Decisão 10                                                                     |
| CAD-6 ✔ | A, B | Telefone fixo (`contato_colaborador.telefone`)                                             | Só a importação (`planilhaColaboradores.ts:1502`)                                     | Portal, como reserva (`MeusDadosPortal.tsx:277`)                                    | O RH importa e não vê nem corrige. 0 registros                                                                                                                                                  | Média    | Mostrar e editar na ficha                                                      |
| CAD-7   | A    | Foto (`foto_colaborador` × `access_user_foto`)                                             | RH grava a primeira; Portal, a segunda                                                | Ficha, lista e organograma leem a primeira; Portal, a segunda (`fotoDaConta.ts:31`) | A foto posta num lado não aparece no outro                                                                                                                                                      | **Alta** | O Portal passa a ler e gravar `foto_colaborador`                               |
| CAD-8   | C    | Versões anteriores de comentário                                                           | `comentario-colaborador.service.ts:180`                                               | Ninguém                                                                             | Parece trilha intencional                                                                                                                                                                       | Baixa    | Manter                                                                         |

### 3.2 Gestor da pessoa

A ficha, a admissão, a importação e o Organograma gravam o **gestor direto**
(`contrato_vinculo.gestor_direto_colaborador_id`). Parte do sistema ainda procura o gestor pela
**equipe** (`atribuicao_gestor_equipe` + `alocacao.equipe_id`), que nenhuma tela do menu cria nem
preenche. Homologação: 1 conta de gestor, 0 equipes, 0 atribuições, 0 contas ligadas a pessoas.

| Nº      | Cl. | Quem lê pela equipe                                                          | Efeito                                                                           | Grav.    | Correção proposta                                 |
| ------- | --- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------- | ------------------------------------------------- |
| GES-1 ✔ | A   | Minha equipe (`api/gestor/gestor-consulta.service.ts:146`)                   | O gestor entra e não vê ninguém                                                  | **Alta** | Usar o gestor direto (decisão 1)                  |
| GES-2 ✔ | A   | Alcance em PDI e 1:1 (`pdi-acesso.service.ts:54`, `reunioes.service.ts:243`) | Recebe o lembrete da 1:1 e não encontra a pessoa                                 | **Alta** | Idem                                              |
| GES-3 ✔ | A   | Avaliação 90°/180° (`pesquisas/modelos/pessoas-ativas.ts:116`)               | A tela diz "Usamos o gestor direto de cada pessoa no cadastro", mas usa a equipe | **Alta** | Idem                                              |
| GES-4 ✔ | B   | Ligação da conta com a pessoa (`access_user_colaborador`)                    | Só a tela Administração da liderança grava, e ela está fora do menu              | **Alta** | Escolher o colaborador ao criar a conta de gestor |
| GES-5 ✔ | B   | `equipe`, `alocacao.equipe_id`, `excecao_acesso_gestor`                      | Sem tela que crie                                                                | Média    | Deixar de ler; manter as tabelas                  |
| GES-6   | A   | Gestor do PDI, copiado na criação                                            | Trocar o gestor na ficha não avisa. Em parte é intencional                       | Média    | Avisar quando for diferente do atual              |
| GES-7   | E   | Fim da ligação conta–pessoa; pessoa com dois vínculos                        | Um lado inclui o último dia, e o outro não; telas escolhem vínculos diferentes   | Baixa    | Uma função só                                     |

### 3.3 Escala, jornada e ponto

| Nº      | Cl. | Dado                                                                       | Quem grava                                                                                                                       | Quem lê                                                                      | Efeito                                                                               | Grav.    | Correção proposta                                                   |
| ------- | --- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------- | ------------------------------------------------------------------- |
| ESC-1 ✔ | A   | Jornada da pessoa (`vinculo_horario`, antiga × `escala_colaborador`, nova) | Admissão (`colaborador.service.ts:1176`) e a aba Escala de trabalho de Colaboradores gravam a antiga; a ficha e o quadro, a nova | Minha equipe lê a antiga; quadro, Folha, faltas, benefícios e Portal, a nova | A jornada escolhida na admissão não chega à escala nem à Folha. 0 registros nas duas | **Alta** | Só a nova vale; a admissão e a aba passam a gravar nela (decisão 4) |
| ESC-2 ✔ | A   | Dias do Portal › Minha escala                                              | Aprovação de ausência grava `ausencia`                                                                                           | O Portal lê só `escala_dia` (`portal-eu.service.ts:470`)                     | De férias, a pessoa ainda vê "Trabalho"                                              | **Alta** | Cruzar com as ausências, como o quadro                              |
| ESC-3   | A   | Escala do cadastro (`contrato_vinculo.escala`)                             | Edição da ficha                                                                                                                  | Só como reserva de quem não tem padrão                                       | Quem já tem padrão edita o campo, e nada muda                                        | Média    | Só leitura quando houver padrão, com atalho                         |
| ESC-4 ✔ | A   | 12x36 do cadastro                                                          | Idem                                                                                                                             | `resumo-da-escala.ts:204` dá preferência ao cadastro                         | Quem saiu do 12x36 deixa de receber as sugestões de feriado e DSR na Folha           | Média    | Usar o cadastro só sem padrão no período                            |
| ESC-5   | A   | Turno "em uso"                                                             | Quadro, padrão e jornada antiga                                                                                                  | Conta só o padrão (`tabela-horario.service.ts:543`)                          | Turno usado aparece com 0 pessoas                                                    | Média    | Contar todas as fontes                                              |
| ESC-6   | A   | Último dia do padrão                                                       | —                                                                                                                                | Portal inclui (`portal-eu.service.ts:485`); o resto, não                     | Um dia de diferença                                                                  | Baixa    | Mesma regra                                                         |
| ESC-7   | C   | Tolerância de marcação e mínimo de pessoas por dia                         | Tela de turnos                                                                                                                   | Ninguém                                                                      | O RH configura, e nada acontece                                                      | Média    | Mínimo: avisar no quadro. Tolerância: esconder até haver apuração   |
| ESC-8   | A   | Marcação corrigida (`ajuste_ponto`)                                        | Ponto › Visão do período (fora do menu)                                                                                          | O Portal mostra a original                                                   | Só com o ponto em uso                                                                | Média    | Usar o valor corrigido                                              |

### 3.4 Ausências, feriados e calendário

| Nº      | Cl.  | Dado                                                                  | Onde                                                                                                    | Efeito                                                                                                                 | Grav.    | Correção proposta                                     |
| ------- | ---- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------- |
| AUS-1 ✔ | C    | Motivo da recusa (`ausencia.motivo_decisao`)                          | Gravado em `ausencias.service.ts:1064` e `1193`; nenhuma leitura                                        | O e-mail diz "O motivo está no Portal, em Férias e ausências", e ele não está                                          | **Alta** | Mostrar na ficha e no Portal                          |
| AUS-2 ✔ | A    | Situação "aguardando o gestor"                                        | O Portal grava; o gestor não tem permissão para decidir (`rbac.evaluator.ts:922`)                       | O gestor recebe e-mail para decidir e não consegue. O contador do RH ignora esses pedidos (`ausencias.service.ts:471`) | **Alta** | Contar já; aprovação pelo gestor conforme a decisão 5 |
| AUS-3 ✔ | A, E | Feriados nacionais: quatro listas                                     | `calculo-ausencias.ts:78`, `regras-datas.ts:29`, `portal-eu.service.ts:42`, `calendarioDaEscala.ts:267` | A Sexta-feira Santa só é feriado no Calendário; em férias, faltas, escala e vale, conta como dia útil                  | **Alta** | Uma lista única na API                                |
| AUS-4   | A, E | Dia da volta das férias: duas regras; feriados estaduais: duas listas | API × Calendário                                                                                        | A mesma ausência mostra datas de volta diferentes                                                                      | Média    | Calcular só na API                                    |
| AUS-5   | C    | `ausencia.politica_ferias_id`                                         | Gravado e não lido                                                                                      | Nenhum visível                                                                                                         | Baixa    | Manter como registro                                  |

### 3.5 Folha e benefícios

| Nº      | Cl.  | Dado                                                                                            | Quem grava                           | Quem lê                                                    | Efeito                                                                                                                | Grav.    | Correção proposta                                                             |
| ------- | ---- | ----------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------- |
| FOL-1 ✔ | A    | Dependentes de IR (`contrato_vinculo.dependentes_irrf`)                                         | Admissão e edição                    | Só a ficha; a Folha usa 0 fixo (`folha.service.ts:301`)    | O IRRF conferido sai maior. A tela diz que "o cadastro ainda não marca quem é dependente", e ele marca                | **Alta** | A Folha lê o campo (decisão 6)                                                |
| FOL-2 ✔ | A    | Pensão alimentícia em %                                                                         | Admissão e edição                    | Só a ficha; a Folha usa o valor digitado                   | Pensão do cadastro não chega à Folha nem gera aviso                                                                   | **Alta** | Avisar na Folha que falta lançar; cálculo só após a contabilidade (decisão 6) |
| FOL-3 ✔ | A    | Auxílios do contrato (mobilidade, educação, alimentação, home office) × Benefícios              | Admissão e edição gravam no contrato | Só a ficha; a Folha lê Benefícios                          | O salário final da ficha soma auxílios que a Folha não paga, ou o mesmo auxílio existe duas vezes. 4 valores gravados | **Alta** | Benefícios é a fonte única (decisão 7)                                        |
| FOL-4   | A, E | Líquido: dois cálculos (`web/screens/pessoas/salarioLiquido.ts` × `api/folha/calculo-folha.ts`) | —                                    | Ficha usa o da web; Folha, o da API                        | Valores diferentes para a mesma pessoa; a web não tem a tabela de 2027                                                | Média    | Usar só o da API                                                              |
| FOL-5   | A    | Custo de pessoas do Dashboard                                                                   | Folha fechada                        | O Dashboard lê o salário do cadastro                       | Custo diferente do da Folha                                                                                           | Média    | Já proposto em outra sessão                                                   |
| BEN-1   | A    | Valor vigente e fim do benefício na Nova vaga                                                   | `beneficio_versao`, `fim`            | `vagas.service.ts:305` lê o valor original e só `situacao` | A vaga mostra valor antigo ou benefício encerrado                                                                     | Média    | Usar a regra de vigência do módulo                                            |
| BEN-2   | A    | Pausa e encerramento                                                                            | Benefícios                           | Dashboard (`leitura-do-ano.ts:232`)                        | Pausado conta como ativo                                                                                              | Média    | Mesma regra de vigência                                                       |

### 3.6 Portal, e-mails e contas

| Nº      | Cl. | Dado                                                                                                                                        | Efeito                                                                                                                       | Grav.    | Correção proposta                                                  |
| ------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------ |
| POR-1 ✔ | A   | Pedidos do Portal (`portal_pedido`) em Solicitações (`portal.controller.ts:786`)                                                            | Dependente, conta, formação e troca de escala não aparecem em "Tudo o que você pediu ao RH"; o e-mail manda ver o motivo ali | **Alta** | Incluir na rota e na tela                                          |
| POR-2 ✔ | A   | E-mail dos avisos                                                                                                                           | Holerite e mural vão ao e-mail da conta; férias e decisões, ao da ficha. Trocado o e-mail, parte continua no antigo          | **Alta** | Decisão 8                                                          |
| POR-3   | A   | Contadores: menu Portal do RH e "Em aberto" do Portal                                                                                       | Números menores que o real                                                                                                   | Média    | Uma função só de "em aberto"                                       |
| POR-4   | A   | Aviso de convite contestado (`portal-convites.service.ts:978`)                                                                              | DP e RH autorizado em outra empresa não recebem                                                                              | Média    | Usar a lista dos outros avisos                                     |
| POR-5   | E   | Conta bancária vale na hora, e a ficha diz que o RH aprova (`RegistrosDoPortal.tsx:51`)                                                     | O RH procura uma aprovação que não existe                                                                                    | Média    | Corrigir o texto                                                   |
| POR-6   | B   | Remover conta bancária ou formação (`removidoEm`)                                                                                           | Sem tela para apagar o que está errado                                                                                       | Média    | Ação na ficha                                                      |
| POR-7   | B   | Acesso de uma conta a outra empresa (`access_user_empresa`)                                                                                 | Só é gravado ao criar a empresa                                                                                              | Média    | Gestão em Contas, em tarefa própria                                |
| POR-8   | C   | `access_user.unit_id` e `team_id`, `portal_pedido.registro_id`, `access_session.revoked_reason`, `portal_convite.termos_aceitos_em` e afins | Nenhum visível                                                                                                               | Baixa    | Manter os de prova e segurança; deixar de aceitar unidade e equipe |

### 3.7 Recrutamento

| Nº      | Cl.  | Dado                                                                                                                                                 | Efeito                                                     | Grav.    | Correção proposta                                             |
| ------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------- | ------------------------------------------------------------- |
| REC-1 ✔ | A    | Correção no perfil do talento não vai para a candidatura (`talentos.service.ts:690`). Foi escolha da época: a candidatura guarda o dado da inscrição | E-mails ao endereço antigo; a contratação usa o dado velho | **Alta** | Ao salvar, perguntar se atualiza as candidaturas em andamento |
| REC-2 ✔ | A    | Correção na candidatura sobrescreve o talento inteiro (`candidaturas.service.ts:687`)                                                                | Pode **apagar** CPF ou telefone do talento                 | **Alta** | Gravar só o que mudou; nunca trocar por vazio                 |
| REC-3 ✔ | A    | Nova inscrição de quem já existe não completa CPF e telefone (`publico.service.ts:610`)                                                              | A busca por CPF não acha a pessoa                          | **Alta** | Completar os dois                                             |
| REC-4   | A    | Contratação leva só nome, e-mail, telefone e CPF                                                                                                     | O RH redigita endereço, regime e salário                   | Média    | Levar os dados já informados                                  |
| REC-5   | A    | Origem: ficha lê o talento; histórico e Excel, a candidatura                                                                                         | Duas origens na mesma ficha                                | Média    | Usar a candidatura                                            |
| REC-6   | A, E | "Tempo até contratar": três contas; "Em processo": duas                                                                                              | Números diferentes com o mesmo nome                        | Média    | Uma regra só                                                  |
| REC-7   | A    | Benefício renomeado na vaga publicada                                                                                                                | Nome antigo na página pública                              | Média    | Ler o nome atual                                              |
| REC-8   | E    | E-mail `expirado` e `bloqueado_teste`                                                                                                                | Aparece o código                                           | Média    | Dar nome aos dois                                             |
| REC-9   | C    | Documentos da candidatura após excluir a vaga                                                                                                        | Arquivo guardado que ninguém vê                            | Média    | Excluir junto, após confirmação de LGPD                       |
| REC-10  | B, C | `talento.sobre`, CEP, bairro e data do consentimento                                                                                                 | Guardados e pouco visíveis                                 | Baixa    | Mostrar no perfil                                             |
| REC-11  | E    | "Novos" com dois sentidos; limites do formulário público maiores que os da API; cadastro manual chamado de importação                                | Textos que confundem                                       | Baixa    | Ajustar                                                       |

### 3.8 Pesquisas e desenvolvimento

| Nº      | Cl.  | Dado                                                                                                                 | Efeito                                             | Grav.    | Correção proposta                                |
| ------- | ---- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | -------- | ------------------------------------------------ |
| PES-1 ✔ | C    | "Liberar o resultado no Portal do Colaborador" (`liberarNoPortal`)                                                   | O RH liga, e a pessoa nunca vê                     | **Alta** | Retirar a opção até o Portal mostrar (decisão 9) |
| PES-2   | E    | Faixas do eNPS: 0/50/75 numa tela, 0/30/70 em outra                                                                  | Nota 40 é "aperfeiçoamento" e "bom"                | Média    | Uma tabela só                                    |
| PES-3   | E    | "Onboarding · 30 dias" também nas rodadas de 60 e 90                                                                 | Nome errado                                        | Baixa    | "Onboarding"                                     |
| PDI-1 ✔ | A    | Avisos do PDI: o envio existe (`pdi-avisos.service.ts`), mas a API responde "desligado" fixo (`projecao-pdi.ts:624`) | A tela diz que nada sai, e os e-mails saem         | **Alta** | Mostrar a situação real                          |
| PDI-2   | B    | Quem recebe os lembretes                                                                                             | Só na criação; depois não dá para mudar            | Média    | Pôr na edição                                    |
| PDI-3   | B    | "Para conferir" do entregável                                                                                        | Nunca é gravado; filtro e indicador sempre em zero | Média    | Retirar filtro e indicador                       |
| PDI-4   | B    | Lembrete de 1:1 agendado                                                                                             | O RH agenda e não vê nem cancela                   | Média    | Listar com "Cancelar"                            |
| PDI-5   | A, E | Cargo-alvo que sobra ao trocar o foco; origem no Excel; totais com desligados                                        | Pequenas diferenças                                | Baixa    | Ajustar                                          |

### 3.9 Dashboard e relatório anual (só depois da T264 em `main`)

| Nº      | Cl. | Dado                                                              | Efeito                                                    | Grav.    | Correção proposta                                 |
| ------- | --- | ----------------------------------------------------------------- | --------------------------------------------------------- | -------- | ------------------------------------------------- |
| DAS-1 ✔ | A   | Departamento no eNPS identificado (`leitura-complementos.ts:123`) | Todos caem em "Sem departamento"                          | **Alta** | Usar a lotação vigente, como a página da pesquisa |
| DAS-2   | A   | eNPS e clima de outros modelos                                    | "Nenhuma pesquisa respondida", mesmo com respostas        | Média    | Incluir os modelos ou dizer qual vale             |
| DAS-3 ✔ | A   | Recrutamento no PDF anual (`relatorio-anual.pdf.ts:1772`)         | O PDF diz que ainda não há fonte, e o Dashboard já mostra | Média    | Usar o mesmo dado                                 |
| DAS-4   | E   | Área da vaga                                                      | Aparece `rh`, `ti` em vez do nome                         | Média    | Usar a lista de áreas                             |
| DAS-5   | E   | Nota do clima                                                     | Média de 0 a 10 no Dashboard, % na pesquisa               | Média    | Usar a medida da pesquisa                         |
| DAS-6   | A   | Funil do Dashboard conta pessoas excluídas a pedido               | Números maiores que os da vaga                            | Baixa    | Mesmo filtro                                      |

Entram aqui também CAD-4, FOL-5 e BEN-2, que são lidos pelo Dashboard.

### 3.10 Organização, documentos, suporte, mural, roadmap e versão

- **Organização** (empresa, unidade, departamento, cargo, centro de custo): todos os campos têm
  quem grava e quem lê. Só a **equipe** ficou sem tela (GES-5).
- **Documentos:** a ficha e o Portal usam `documento_colaborador`. O módulo antigo
  (`tipo_documento`, `documento_metadado`, `solicitacao_documento`) não tem tela acessível. 0
  registros (classe D).
- **Central de solicitações** (`solicitacao_pessoa`): tela sem caminho, e nenhum pedido do Portal
  entra nela. 0 registros (classe D).
- **Suporte, mural, roadmap e versão:** sem caso A. `mural_publicacao.importante` não tem uso.

## 4. Classe D: código sem uso em produção

| Grupo                        | O que é                                                                                                                                                                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Telas da ficha antiga        | `ContatosColaboradorSecao`, `DadosPessoaisColaboradorSecao`, `DocumentosColaboradorSecao`, `RegistrosPontoColaboradorSecao`, `SolicitacoesColaboradorSecao`, `VidaFuncionalColaboradorSecao`, `IconeFicha`, `NovaSolicitacaoModal`, `useEdicaoDoBloco` |
| Entrada antiga               | `HubPosLogin`                                                                                                                                                                                                                                          |
| Telas com dados de exemplo   | Benefícios, Dependentes, Afastamentos, Feriados, Banco de horas, Fechamento, Relatórios e outras do grupo de demonstração: fora do menu                                                                                                                |
| Abas sem caminho             | Histórico funcional, Dados contratuais, Horário de trabalho, Documentos e Solicitações de Pessoas                                                                                                                                                      |
| API de ponto                 | `ponto/afd`, `apuracao`, `banco-horas`, `compensacao`, `fechamento`, `orquestracao`, `verificar-folhas`: só os testes usam. São base do módulo de ponto futuro                                                                                         |
| Rotas sem chamada            | exceções de gestor, `tipos-documento/:id`, `POST /vinculos`, `POST /horarios/vinculos/atribuicoes`                                                                                                                                                     |
| Funções e componentes soltos | Cerca de 40, entre eles `FaixasSalariais`, `PesquisasDoAno`, `JanelaDaMeta`, `SessionService.rotate`                                                                                                                                                   |

**Proposta:** remover as telas antigas e as funções soltas; manter a API de ponto; nenhuma tabela é
apagada.

## 5. Classe E: um nome só para cada dado

| Dado                                | Como aparece hoje                                                       | Proposta                             |
| ----------------------------------- | ----------------------------------------------------------------------- | ------------------------------------ |
| Vínculo `part_time`                 | Part-time · Meio período                                                | Meio período                         |
| Vínculo `outro_controlado`          | Outro controlado · Outro (controlado) · Outro                           | Outro                                |
| Vínculo sem nome (aparece o código) | Minha equipe e PDFs da Folha                                            | Usar a lista única                   |
| Pai e mãe                           | Pai/Mãe · Pai / Mãe · Pai ou mãe                                        | Pai ou mãe                           |
| Irmão                               | Irmão/Irmã · Irmão(ã)                                                   | Irmão ou irmã                        |
| Parentesco no Portal                | 4 das 8 opções da ficha                                                 | As mesmas 8                          |
| Conta bancária                      | Corrente · Conta corrente                                               | Conta corrente                       |
| Holerite mensal                     | Mensal · Salário do mês                                                 | Salário do mês                       |
| Day off                             | Day off · Day off aniversário · Day off de aniversário                  | Day off de aniversário               |
| Falta                               | Sem justificativa · Injustificada                                       | Falta sem justificativa              |
| Ausência aguardando                 | Pendente · Aguardando o RH                                              | Aguardando o RH                      |
| Ausência com outra data             | Ajuste sugerido · Outras datas sugeridas                                | Outras datas sugeridas               |
| Papéis                              | "Administração técnica" serve para dois papéis no convite               | Os nomes da tela de Contas           |
| 20 de novembro                      | Dia da Consciência Negra · Dia Nacional de Zumbi e da Consciência Negra | O nome oficial da lei, o segundo     |
| PDI                                 | Crescer no cargo · Crescer no cargo atual; Parcial · Parcialmente       | Crescer no cargo atual; Parcialmente |
| Solicitações                        | Em revisão pelo RH · Em análise no RH                                   | Em análise no RH                     |

Correção: um mapa de nomes por dado, usado por todas as telas, e um teste que reprova mapa repetido.

## 6. Contagens na homologação (17/12/2026)

| Dado                                                  | Total     | Afetados hoje                      |
| ----------------------------------------------------- | --------- | ---------------------------------- |
| Pessoas com gênero informado                          | 5         | 5 (CAD-3)                          |
| Contratos com gestor direto                           | 1         | 1 (GES-1)                          |
| Contas de gestor ligadas a uma pessoa                 | 0 de 1    | 1 (GES-4)                          |
| Reajustes com cargo escrito                           | 5         | 0 diferentes do cargo real (CAD-2) |
| Auxílios no contrato                                  | 4 valores | 4 fora da Folha (FOL-3)            |
| Dependentes de IR ou pensão no contrato               | 0         | 0                                  |
| Campos pessoais sem tela, telefone fixo               | 0         | 0                                  |
| Jornadas (antiga e nova), dias de escala, turnos      | 0         | 0                                  |
| Formações, contas bancárias, pedidos do Portal, fotos | 0         | 0                                  |
| Candidaturas diferentes do talento                    | 0 de 1    | 0                                  |
| Respostas de pesquisa                                 | 0         | 0                                  |

## 7. Fatias propostas

Uma de cada vez, cada uma em branch e PR próprias. Cada correção começa por um teste que grava pela
rota da tela e lê no destino, falha, e só então é corrigida.

| Fatia | Conteúdo                                                         | Casos                              |
| ----- | ---------------------------------------------------------------- | ---------------------------------- |
| 1     | Guarda dos campos aposentados + mudar cargo e lotação pela ficha | CAD-1, CAD-2                       |
| 2     | Gestor único                                                     | GES-1 a GES-5, GES-7               |
| 3     | Jornada e escala únicas                                          | ESC-1 a ESC-6                      |
| 4     | Pedidos e ausências: motivo, contadores, Solicitações do Portal  | AUS-1, AUS-2, POR-1, POR-3         |
| 5     | Feriados e dia da volta numa lista só                            | AUS-3, AUS-4                       |
| 6     | Folha e cadastro: dependentes, pensão, auxílios, líquido         | FOL-1 a FOL-4, BEN-1               |
| 7     | Foto, telefone e e-mail da pessoa                                | CAD-6, CAD-7, POR-2, POR-4 a POR-6 |
| 8     | Recrutamento                                                     | REC-1 a REC-9                      |
| 9     | Pesquisas e PDI                                                  | PES-1, PES-2, PDI-1 a PDI-4, GES-6 |
| 10    | Dashboard e PDF anual, com a T264 em `main`                      | CAD-4, DAS-1 a DAS-6, BEN-2, FOL-5 |
| 11    | Nomes únicos (seção 5)                                           | Classe E e casos baixos            |
| 12    | Limpeza do código sem uso (seção 4)                              | Classe D, ESC-7, CAD-5             |

ESC-8 e POR-7 ficam para o módulo de ponto e para a gestão de contas.

### Guarda na CI

Um teste em `pnpm test` com a lista dos campos aposentados (por exemplo `perfil_pessoal.sexo`,
`vinculo_horario`, `alocacao.equipe_id`) e os poucos arquivos que ainda podem citá-los. Ler um deles
em outro arquivo reprova a CI e diz qual campo usar. Cada fatia acrescenta os seus.

## 8. Decisões da proprietária

| Nº  | Pergunta                                            | Recomendação                                                                                                                                 |
| --- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Quem é o gestor da pessoa?                          | O **gestor direto** da ficha, em todo o sistema. A equipe deixa de definir acesso. Muda quem o gestor enxerga (ADR 0015)                     |
| 2   | Cargo escrito no reajuste                           | Escolher da lista e mudar o cargo de verdade, com histórico                                                                                  |
| 3   | Escolaridade                                        | Campo na ficha, na admissão e na importação. Formação concluída e aprovada do Portal atualiza o campo quando for um nível maior, nunca menor |
| 4   | Jornada antiga                                      | Só a Escala nova vale. A admissão grava nela, e a tela antiga sai                                                                            |
| 5   | Férias e troca de escala pedidas a quem tem gestor  | Agora: o RH decide, com textos e contadores certos. Depois, em tarefa própria: aprovação pelo gestor                                         |
| 6   | Dependentes de IR e pensão na Folha                 | Usar os dependentes do cadastro na conferência. Pensão: só avisar, até a contabilidade confirmar a base                                      |
| 7   | Auxílios no contrato                                | Valem só os de Benefícios. Os campos saem da admissão e da edição; os 4 valores ficam guardados e listados para o RH recadastrar             |
| 8   | E-mail dos avisos                                   | Sempre o e-mail da ficha, com o da conta como reserva. O login não muda                                                                      |
| 9   | Liberar avaliação no Portal                         | Tirar a opção agora; voltar quando o Portal mostrar o resultado                                                                              |
| 10  | Nacionalidade, naturalidade, pais, curso e saudação | Pôr nacionalidade, naturalidade e nome dos pais na ficha; aposentar saudação e curso                                                         |
| 11  | Nomes da seção 5 e limpeza da seção 4               | Aprovar como propostos                                                                                                                       |

## 9. Verificado e correto

- `contrato_vinculo.salario_bruto` acompanha a linha do tempo salarial: 0 diferenças na homologação.
- Alterações aprovadas do Portal (e-mail, celular, gênero, estado civil, emergência, endereço) caem
  nos mesmos campos da ficha.
- Dependentes, ausências, benefícios por vigência, holerites, empresa ativa, configurações de
  e-mail e de armazenamento têm fonte única.
- Mensagem do candidato, perfil desejado da vaga e observação do reinício de período são exibidos.

## 10. Limites

- A análise é do código. Os casos sem ✔ foram lidos uma vez e dependem do teste de cada fatia.
- A homologação tem poucos dados: contagem zero indica que ninguém foi afetado ainda, não que o caso
  não existe.
- Tamanhos máximos dos campos das pesquisas não foram comparados entre a web e a API.
