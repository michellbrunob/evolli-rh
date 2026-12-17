# T267 — Dashboard: retrato do time com todos os grupos

Pedido da proprietária em 17/12/2026: o card "Quem é o time" não mostrava quantos são homens, mulheres e
não informados. Em empresa pequena, a regra de juntar grupos com menos de 3 pessoas escondia todos.

## Decisão

- **Na tela**, o retrato mostra todos os grupos, com qualquer número de pessoas: gênero (Quem é o time),
  Gerações, Idade e gênero e Escolaridade.
- Motivo: quem vê esses cards (RH, DP e master técnico, na empresa ativa) já vê o gênero, o nascimento e as
  formações na ficha de cada pessoa. Juntar os grupos escondia o número sem proteger ninguém.
- Mulheres vem sempre antes de Homens, e "Não informado" por último.

## Regras mantidas

- **Relatório anual em PDF:** grupos com menos de 3 continuam juntos, sem nome. O arquivo circula fora do RH.
- **Na tela, com o mínimo de 3:** médias, mulheres na gestão e por nível, salários, benefícios,
  departamentos e pesquisas.

## API

- `GET /v1/dashboard/indicadores`: mesmo formato. No retrato, `agrupados` passa a ser sempre `null` e as
  células da pirâmide trazem o número. Mesma permissão (`relatorio_anual/read`).
