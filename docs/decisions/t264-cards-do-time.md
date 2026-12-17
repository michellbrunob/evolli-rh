# T264 — Dashboard: cards do time, atalhos e topo do resumo

Pedidos da proprietária em 17/12/2026, na homologação, sobre a Visão geral do Dashboard:

1. "Quem é o time" estava diferente da referência e com informação faltando;
2. faltava o atalho "Ver quem falta" no canto de "Quem é o time" e de "Tempo de casa";
3. "Custo de pessoas" não tinha o botão para a Folha de Pagamento;
4. "Pessoas hoje" e "Pessoas ativas por tipo de vínculo" cabem no espaço vazio do Resumo do time.

## O que estava errado

- O rodapé de "Quem é o time" só aparecia sem data de nascimento. Com o gênero em branco para todo
  mundo, nada avisava.
- A geração "mais presente" era a primeira da lista, e a lista vem na ordem dos anos, não do tamanho.
- O "—" não dizia o motivo.
- "Ver quem falta" abria a listagem inteira de Colaboradores, sem dizer quem era.

## Decisão

- **Quem é o time:** um ponto por pessoa, com cor e forma por grupo (vazado em quem não informou);
  ao lado, o percentual, as pessoas e o nome do grupo. Idade média com a faixa "de X a Y", o motivo em
  cada "—", a geração com mais gente e os anos dela. O percentual da geração é entre quem tem data de
  nascimento, a base escrita no rodapé.
- **Ver quem falta:** abre um painel lateral com as pessoas ativas sem o dado: iniciais, nome, cargo e
  departamento à esquerda, o que falta à direita. A linha inteira leva à edição do cadastro; o título
  diz só o que falta de verdade; no pé, o total e "Abrir em Colaboradores". Vale em Quem é o time, Idade
  e gênero e Gerações.
- **Ninguém faltando:** no mesmo canto fica "Ver colaboradores". É sempre o caso de Tempo de casa: no
  Evolli a data de admissão é obrigatória, então não há quem falte nessa conta.
- **Menu de reticências** nos dois cards: ver como tabela, baixar CSV e exportar PDF, com registro na
  trilha, como nos outros blocos.
- **Custo de pessoas:** botão "Abrir folha de pagamento" na Visão geral e em Remuneração (no card
  principal do custo). Quem vê esses cards (RH, DP e master técnico) também abre a Folha.
- **Resumo do time:** os dois quadros sobem para a direita da frase. A partir de 80rem, o topo e os
  indicadores usam as mesmas quatro colunas; abaixo disso, os quadros ficam lado a lado sob a frase; no
  celular, empilhados. Os atalhos para a listagem continuam.

## API

- `GET /v1/dashboard/indicadores`: o retrato ganha `idadeMinima` e `idadeMaxima`, `null` com menos de 3
  datas de nascimento.
- `GET /v1/dashboard/quem-falta?ano=`: nome, cargo, departamento e o que falta, só das pessoas ativas no fim do período na
  empresa ativa. Mesma permissão dos indicadores (`relatorio_anual/read`), sem cache. Nenhum dado
  pessoal preenchido sai por aqui.

## Tamanhos do card

- Pontos de 13 px no alto do card, percentual da legenda em 15 px e unidade ("anos", "meses") no texto de
  apoio, ao lado do número. Pontos e letras não crescem quando há pouca gente.
- "—" não tem mini barra; o motivo é curto e diz o que falta de verdade: "menos de 3 gestores", "menos de
  3 com data de nascimento" ou "menos de 3 em cada uma" (gerações com menos de 3 pessoas, pelo sigilo).
- Os anos das gerações são os mesmos nos dois cards: até 1964, 1965–1980, 1981–1996, 1997–2012 e desde 2013.

## Gênero: o campo da ficha

- A ficha grava o gênero em `genero` (T209), mas o Dashboard, o relatório do ano e a lista de quem falta
  liam o campo antigo `sexo` (T179), que nenhuma tela edita mais. Quem tinha o gênero preenchido
  aparecia como faltando, e todo número por gênero ficava vazio.
- Agora vale o `genero`; o `sexo` só conta quando o gênero está em branco. "Prefiro não informar" é
  resposta, não falta. Nenhum dado foi alterado no banco.

## Escolaridade: as formações da ficha

- O Dashboard lia um texto antigo; a ficha usa as formações (cadastradas pelo Portal e aprovadas pelo RH).
  Agora vale o maior grau das formações; sem nenhuma, o texto antigo.
- Regra da proprietária: graduação concluída é superior completo; em andamento, incompleto. Tecnólogo
  segue a graduação; quem cursa pós, mestrado ou doutorado já tem o superior completo. Curso livre,
  certificação e "outro" não são grau de instrução.

## Rodapé dos cards

- O mesmo em todos: "Calculado com X de Y pessoas" e um link. Com dado em branco, "Ver quem falta" (o
  painel); com tudo preenchido, "Ver colaboradores". Vale em Quem é o time, Tempo de casa, Gerações,
  Idade e gênero e Escolaridade.

## Regras mantidas

- Grupos com menos de 3 pessoas continuam juntos, sem nome, e médias com menos de 3 dados continuam "—".

## Fora de escopo

- O gráfico do custo de pessoas com a folha fechada: os cards de custo ainda não leem a Folha.
