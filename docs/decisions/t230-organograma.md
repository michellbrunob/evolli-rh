# T230 — Organograma de colaboradores

**Data:** 04/12/2026 · **Estado:** integrada em `main` pela PR #221 (squash `c881e72`, 05/12/2026).

## Objetivo

A aba **Organograma** de Colaboradores deixa de ser um atalho para a Estrutura organizacional
(tabelas de unidades, departamentos, áreas e equipes) e passa a mostrar a **árvore de pessoas**
montada pelo gestor direto, com um modo de edição para quem edita o contrato. A proprietária aprovou
em 04/12/2026 a implementação de todos os itens do levantamento (R-01 a R-18), menos a
reorganização por IA (R-19), que fica fora da v1.

## Decisões

- **D1 — Aba de verdade (R-01).** `#/pessoas/colaboradores?aba=organograma`, depois de Escala de
  trabalho, sem contador. Os indicadores do topo ficam; a busca, a gaveta Filtrar, a paginação e a
  exportação da tabela não aparecem nela. O item **Organograma** do menu de Colaboradores abre esta
  aba (sem tela própria: o shell abre a listagem nela e marca o item). A Estrutura organizacional
  (unidades, departamentos, cargos, centros de custo) volta a se chamar assim e fica no menu de
  Colaboradores, logo abaixo — muda a regra da T211 de "nada de Estrutura no menu": sem o item,
  ela ficaria sem caminho. A aba só existe para RH, DP e master técnico.
- **D2 — Quem entra (R-02, R-18).** Toda pessoa com vínculo **ativo** na empresa ativa e sem
  desativação vigente nela — inclusive quem está de férias ou afastado (diferença consciente: a
  ausência não tira ninguém da estrutura). Leitura sem teto de página (R-14).
- **D3 — A hierarquia é o gestor direto (R-02).** O mesmo campo de Dados profissionais: o gestor
  direto do contrato do vínculo principal da pessoa na empresa. O organograma não cria outro
  cadastro de hierarquia.
- **D4 — Três tipos de cartão, automáticos (R-03).** **Topo** (sem gestor e com subordinados, com o
  selo "Liderança máxima"; pode haver vários), **Gestor** (com subordinados, selo "Gestor" e borda
  na cor do departamento) e **membro**. Sem gestor e sem subordinados, a pessoa fica solta no topo.
- **D5 — O cartão (R-04).** Foto (ou iniciais), nome, cargo e departamento da lotação vigente numa
  etiqueta de cor fixa por departamento (paleta do design system, escolhida pelo nome); sem
  departamento, neutra.
- **D6 — Gestor fora da árvore (R-05).** Gestor sem vínculo ativo (desligado, desativado ou de
  outra empresa) não entra; o subordinado aparece sem gestor e um aviso discreto conta quantas
  pessoas estão nessa situação.
- **D7 — Regras do gestor, no servidor (R-06).** Não pode ser a própria pessoa; não pode estar
  desligado nem desativado na mesma empresa (vínculo ativo ou em admissão); não pode formar ciclo (A gestor de B e B gestor de A,
  em qualquer profundidade). Vale no organograma e em Dados profissionais — ali, o gestor já gravado
  continua aceito quando o resto do contrato é salvo. O seletor da ficha também deixa de oferecer os
  subordinados diretos e indiretos.
- **D8 — Modo de edição (R-07, R-08).** "Editar organograma" (só quem edita) abre a tela cheia com a
  faixa de instruções. Arrastar um cartão grava a posição dele (vale para todos); ligar a bolinha
  inferior do gestor à superior do subordinado grava o gestor; clicar numa ligação pergunta se a
  remove (Cancelar, Excluir conexão; Esc fecha) e deixa a pessoa sem gestor; duplo clique no cartão
  abre "Selecionar gestor para: Nome" (busca por nome ou cargo, opção "Sem gestor", sem a própria
  pessoa e sem os subordinados, com aviso). "Reorganizar automaticamente" apaga as posições manuais
  da empresa; "Concluir edição" sai da tela cheia.
- **D9 — Navegação no quadro (R-09).** Zoom, ajustar à tela, minimapa navegável, fundo pontilhado,
  arrastar o fundo, Tela cheia e Sair da tela cheia; layout automático de cima para baixo com
  ligações em degrau. Bibliotecas novas no web: `@xyflow/react` (quadro) e `@dagrejs/dagre`
  (layout), ambas MIT.
- **D10 — Selo de gestor (R-10).** "Mais ações" do cartão com subordinados: "Remover tag de gestor"
  e "Marcar como gestor". Só muda o selo; a hierarquia continua a mesma.
- **D11 — Clique no cartão (R-11).** Não abre a ficha (como na referência). Em edição, o duplo
  clique abre o seletor de gestor.
- **D12 — Sem busca e sem filtros (R-12).** A empresa é a ativa do topo do sistema (T189); sem
  seletor próprio.
- **D13 — Sem expandir/recolher e sem árvore deitada (R-13).** Ficam como melhoria futura.
- **D14 — Estados (R-15).** Carregando ("Carregando organograma..."), vazio ("Nenhum colaborador
  ativo nesta empresa.") e erro no padrão do Evolli, com "Tentar novamente" (a referência não tem
  estado de erro). Master técnico sem empresa ativa recebe a orientação de escolher uma empresa.
- **D15 — Permissões (R-16).** Recurso próprio `organograma`, com a matriz do contrato: RH e DP leem
  e editam na empresa ativa; o master técnico tem acesso total (T221); os demais papéis são negados.
- **D16 — Importação (R-17).** Coluna opcional "Gestor direto" no modelo: nome completo ou CPF de
  quem já está cadastrado na empresa ou de outra pessoa da mesma planilha (homônimo → usar o CPF).
  Gestor não encontrado, desligado, ambíguo ou que formaria ciclo fica em branco, com aviso na
  revisão; a linha é importada mesmo assim. O gestor vai na própria admissão
  (`contrato.gestorDiretoId`): quem é gestor de outra linha é enviado antes. O modelo ganha a coluna
  no fim (bloco "Hierarquia"); o modelo da T220, sem ela, continua aceito. Para achar pelo CPF quem
  já trabalha na empresa, `POST /v1/organograma/gestor-por-cpf` (CPF no corpo, nunca na URL; devolve
  só o id, ou `null`; permissão de leitura do organograma).
- **D17 — Auditoria.** Trocar o gestor registra `pessoas_colaborador_atualizado` no contrato do
  vínculo (id do vínculo); posição, selo e "Reorganizar automaticamente" registram a mesma ação no
  recurso `organograma_colaborador`. Sem nome, cargo ou posição na trilha.

## Fora de escopo

Reorganização por IA (R-19), expandir/recolher, árvore deitada, busca e filtros no organograma e
abrir a ficha pelo cartão.
