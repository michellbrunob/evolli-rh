# T266 — Dashboard: custo de pessoas pela folha fechada

Os cards de custo do Dashboard eram fixos: diziam "Aguardando a primeira folha fechada" mesmo depois de
uma folha fechada. Regra do custo aprovada pela proprietária em 17/12/2026, antes do código.

## O custo do mês

Só entra a folha **fechada** da empresa ativa, com as pessoas que estão nela. Em centavos inteiros:

| Parte      | O que soma                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------------- |
| Salários   | Salário base e os demais ganhos e adicionais (horas extras, bônus, comissão…), menos faltas e DSR |
| Benefícios | Benefício pago em folha + a parte da empresa nos demais benefícios, gravada no fechamento         |
| Encargos   | FGTS e as outras colunas do grupo "Custo da empresa", com o valor que foi lançado                 |

- INSS, IRRF, pensão e a parte do colaborador nos benefícios são descontos: já estão no salário bruto e
  não mudam o custo.
- Colunas escondidas ou excluídas seguem o retrato do fechamento, como na própria folha.
- **INSS patronal, RAT e terceiros ficam fora**: o Evolli não tem esses valores e nada é estimado. O card
  diz isso. Se a contabilidade lançar o valor numa coluna de "Custo da empresa", ele entra.
- **FGTS não lançado** para alguém com direito: o card avisa que o custo está incompleto.
- 13º, férias e rescisão só entram se alguém lançar na folha.
- **Custo por pessoa** = custo do mês ÷ pessoas na folha do mês. Os indicadores mostram o último mês fechado
  do ano escolhido.
- **Horas extras**: a coluna "Horas extras" e as da empresa cujo código começa por hora extra. Já estão
  dentro de Salários; o card próprio só as separa.

## A parte da empresa nos benefícios

A folha só guardava o que muda o holerite (desconto do colaborador e benefício pago em folha). Ler o resto
direto do módulo Benefícios faria o custo de um mês fechado mudar depois. Por isso:

- ao **fechar**, cada pessoa da folha ganha `beneficios_empresa`: a soma da parte da empresa no mês, sem o
  que já é pago em folha (não conta duas vezes) e sem quem está fora da folha;
- ao **reabrir**, o valor é apagado; fechar de novo grava o de então;
- quem tem dois vínculos na mesma folha recebe o valor num só;
- folha fechada antes desta entrega fica sem o valor: o card avisa que reabrir e fechar inclui os benefícios.

A coluna é só para o custo: não muda o líquido, a planilha, o PDF nem as exportações da folha.

**Cuidado:** lançar à mão em "Custo da empresa" um benefício que já está no módulo Benefícios conta duas vezes.

## Folha reaberta

Reaberta, a folha volta a ser prévia: o mês sai dos cards até fechar de novo. Se era a única fechada do ano,
voltam o estado vazio e o botão "Abrir folha de pagamento".

## Sigilo

- Mês com menos de 3 pessoas na folha: o custo fica "—", com o motivo.
- Parte (salários, benefícios ou encargos) de 1 ou 2 pessoas: aparece somada a outra, nunca sozinha.
- Horas extras de 1 ou 2 pessoas: "—", com o motivo.
- Departamentos com menos de 3 pessoas ficam juntos, sem nome, e o conjunto tem ao menos 3 pessoas.

## API

- `GET /v1/dashboard/indicadores?ano=` ganha `custo`: os meses fechados do ano e os departamentos do último.
  Mesma permissão (`relatorio_anual/read`), só da empresa ativa, sem cache. Nenhum nome ou id de pessoa.
- Migração aditiva: `folha_pessoa.beneficios_empresa`, nula e nunca negativa.

## Tela

- Visão geral: "Custo de pessoas" e o indicador "Custo por pessoa" do Resumo do time (também no CSV).
- Remuneração: "Custo de pessoas mês a mês", "Para onde vai", "Custo por departamento", "Horas extras", os
  três indicadores e a frase do resumo.
- Gráfico: uma coluna por mês, em partes empilhadas. Passar, focar ou tocar num mês mostra os valores dele na
  faixa embaixo, com altura reservada. Mês sem folha fechada não tem coluna, e a faixa diz por quê.
- O card lista o que falta: INSS patronal sempre; FGTS e benefícios da empresa, com os meses, só quando faltam.
- Sem folha fechada no ano, continuam o estado vazio e o botão da T264, agora com o ano no título.

## Fora de escopo

- Relatório do ano em PDF: não mudou, e ainda diz que a folha é feita fora do Evolli.
- Calcular encargos da empresa, provisões, orçamento e comparação entre anos.
