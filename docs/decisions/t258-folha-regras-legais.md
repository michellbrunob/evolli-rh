# T258 — Folha de Pagamento: regras legais vigentes (Brasil, 2026)

Data: 14/12/2026. Levantamento para padronizar o módulo dentro da lei. Não substitui a
contabilidade: o Evolli prepara e confere; a folha oficial, as guias e as transmissões seguem
com quem faz a folha (DF-01, DF-13). Cada regra traz a fonte e como o Evolli a aplica. Valores
conferidos nas fontes oficiais quando disponíveis; os demais estão marcados para conferência
da contabilidade (DF-02).

## 1. Valores de 2026

| L    | Regra                                                                                                                                                                                                                                                                                                          | Fonte                                                    | No Evolli                                                                                                   |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| L-01 | Salário mínimo R$ 1.621,00 desde 01/01/2026 (diária R$ 54,04; hora R$ 7,37)                                                                                                                                                                                                                                    | Decreto 12.797/2025                                      | Alerta quando o salário de CLT (proporcional ao mês) ficar abaixo do mínimo                                 |
| L-02 | INSS do empregado, progressivo por faixa: 7,5 % até 1.621,00; 9 % até 2.902,84; 12 % até 4.354,27; 14 % até o teto de 8.475,55 (desconto máximo ≈ 988,09)                                                                                                                                                      | Portaria Interministerial MPS/MF 13/2026                 | Tabela com vigência; cálculo por faixa, arredondamento ao centavo no total                                  |
| L-03 | IRRF mensal: isento até 2.428,80; 7,5 % até 2.826,65 (−182,16); 15 % até 3.751,05 (−394,16); 22,5 % até 4.664,68 (−675,49); 27,5 % acima (−908,73)                                                                                                                                                             | Receita Federal, Tributação de 2026                      | Tabela com vigência                                                                                         |
| L-04 | Deduções do IRRF: dependente R$ 189,59; pensão alimentícia judicial; INSS retido; ou desconto simplificado (limite mensal R$ 607,20) — usar o mais favorável                                                                                                                                                   | Receita Federal                                          | Escolhe o regime de menor imposto; dependentes do cadastro                                                  |
| L-05 | Redução da Lei 15.270/2025: até R$ 5.000,00 de rendimentos tributáveis, redução de até R$ 312,89 limitada ao imposto (zera); de 5.000,01 a 7.350,00, redução = 978,62 − 0,133145 × rendimentos tributáveis; acima, sem redução. Nos exemplos oficiais a fórmula usa o rendimento tributável antes das deduções | Lei 15.270/2025; Receita Federal (orientação de 12/2025) | Aplicar sobre o rendimento tributável bruto; mostrar na memória "isento pela faixa" × "zerado pela redução" |
| L-06 | FGTS 8 % da remuneração; aprendiz 2 %                                                                                                                                                                                                                                                                          | Lei 8.036/1990, art. 15                                  | Informativo (custo da empresa), sem desconto do empregado                                                   |

## 1.1. INSS de 2027: tabela prevista (T262, 17/12/2026)

A tabela oficial de 2027 **ainda não existe**: sai em janeiro, por portaria interministerial, depois
do INPC de dezembro. O Evolli usa uma tabela **prevista** até lá, sempre identificada como previsão.

| Faixa | Até (previsto) | Alíquota | Como foi projetado                                                       |
| ----- | -------------- | -------- | ------------------------------------------------------------------------ |
| 1ª    | R$ 1.743,00    | 7,5 %    | Salário mínimo pela regra em vigor (INPC de 4,89 % + 2,5 %); sem decreto |
| 2ª    | R$ 3.044,79    | 9 %      | Limite de 2026 + 4,89 % (INPC em 12 meses até novembro de 2026)          |
| 3ª    | R$ 4.567,19    | 12 %     | Idem                                                                     |
| 4ª    | R$ 8.890,00    | 14 %     | Idem (teto; desconto máximo previsto de R$ 1.035,77)                     |

- **Onde aparece:** na memória do cálculo, no aviso depois de calcular, na criação da folha, na tela
  da pessoa e como alerta na conferência. O fechamento pede ciência do alerta.
- **Valor digitado:** o da contabilidade não é previsão e não gera o alerta.
- **Quando a portaria sair:** trocar os valores em `apps/api/src/folha/calculo-folha.ts` e tirar
  `prevista`. O que já foi calculado vira "Cálculo desatualizado" e pede novo cálculo.
- **Salário mínimo:** o alerta de salário abaixo do mínimo segue com o último valor oficial
  (R$ 1.621,00) até o decreto de 2027.
- **IRRF:** sem tabela nova publicada, segue a de 2026, que vale até nova lei.

O INPC foi conferido em notícias e calculadoras que citam o IBGE; a página do IBGE não abriu na
consulta. Reconferir tudo com a portaria.

## 2. Competência × pagamento

| L    | Regra                                                                                                                                                                          | Fonte                                                              | No Evolli                                                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| L-07 | INSS e FGTS seguem a **competência** (mês trabalhado); IRRF segue o **regime de caixa** (data do pagamento). Folha de dezembro paga em janeiro usa a tabela de IRRF de janeiro | eSocial S-1200 (competência) × S-1210 (pagamento); Receita Federal | **Correção da decisão anterior:** tabela de INSS pela competência; tabela de IRRF pela data de pagamento da folha       |
| L-08 | Salário mensal pago até o **5º dia útil** do mês seguinte ao trabalhado                                                                                                        | CLT, art. 459, § 1º                                                | Data de pagamento depois do 5º dia útil vira alerta na configuração e na conferência (a referência aceita até o dia 15) |
| L-09 | Prova do pagamento: recibo assinado ou depósito em conta em nome do empregado                                                                                                  | CLT, art. 464                                                      | Holerite publicado no Portal com registro de leitura                                                                    |
| L-10 | Mês comercial de 30 dias para proporcional; salário-hora pelo divisor da jornada (220 para 44 h semanais)                                                                      | CLT, art. 64; prática consolidada                                  | Proporcional = salário ÷ 30 × dias; hora pelo divisor da jornada do colaborador                                         |

## 3. Descontos

| L    | Regra                                                                                                           | Fonte                               | No Evolli                                                                                   |
| ---- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------- |
| L-11 | Só se descontam do salário: adiantamentos, os previstos em lei, em norma coletiva ou autorizados pelo empregado | CLT, art. 462; TST, Súmula 342      | Rubrica de desconto criada pelo RH exige marcar a base (lei, norma coletiva ou autorização) |
| L-12 | Vale-transporte: desconto de até 6 % do salário básico, limitado ao valor do benefício                          | Lei 7.418/1985; Decreto 10.854/2021 | Já no módulo Benefícios; a empresa não usa VT hoje                                          |
| L-13 | Faltas injustificadas: desconta o dia e o descanso semanal remunerado da semana                                 | Lei 605/1949, art. 6º               | Salário ÷ 30 por dia + descanso e feriados (DF-07)                                          |
| L-14 | Contribuição sindical só com autorização prévia e expressa                                                      | CLT, arts. 578 e 579                | Nunca automática                                                                            |

## 4. Eventos

| L    | Regra                                                                                                                | Fonte                            | No Evolli                                                                                                   |
| ---- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| L-15 | Férias: remuneração + 1/3 constitucional, paga até 2 dias antes do início                                            | CF, art. 7º, XVII; CLT, art. 145 | Férias aprovadas aparecem na folha do mês com alerta de prazo; valor informado pela contabilidade até DF-06 |
| L-16 | 13º salário: 1ª parcela entre fevereiro e 30/11; 2ª até 20/12; INSS e IRRF na 2ª (IRRF do 13º tributado em separado) | Lei 4.749/1965                   | Folha própria de 13º (fora desta entrega)                                                                   |
| L-17 | Rescisão: verbas pagas em até 10 dias do término                                                                     | CLT, art. 477, § 6º              | Fora do módulo (contabilidade)                                                                              |

## 5. Vínculos

| L    | Regra                                                                                                                           | Fonte                            | No Evolli                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| L-18 | CLT e aprendiz: INSS, IRRF e FGTS (aprendiz 2 %)                                                                                | Leis 8.212/1991 e 8.036/1990     | Calcula INSS e IRRF                                                      |
| L-19 | Estágio: bolsa sem vínculo, sem INSS e sem FGTS, **com IRRF** pela tabela; recesso remunerado de 30 dias por ano (proporcional) | Lei 11.788/2008; Receita Federal | **Diferença da referência:** calcular IRRF também para estágio, sem INSS |
| L-20 | PJ e autônomo: não entram na folha de empregados (retenções próprias)                                                           | —                                | Entram só para controle, sem cálculo (DF-14)                             |

## 6. Obrigações mensais (de quem faz a folha)

| L    | Obrigação                                                               | Prazo                                                 | No Evolli                                                |
| ---- | ----------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- |
| L-21 | eSocial: S-1200 (remuneração), S-1210 (pagamentos), S-1299 (fechamento) | dia 15 do mês seguinte                                | Não transmite; mostra o prazo e exporta o resumo (DF-13) |
| L-22 | DCTFWeb e DARF de INSS e IRRF                                           | DARF dia 20 do mês seguinte                           | Só prazo informativo                                     |
| L-23 | FGTS Digital                                                            | dia 20 do mês seguinte (antecipa se não for dia útil) | Só prazo informativo                                     |

## 7. Proteção de dados

| L    | Regra                                                                             | Fonte                  | No Evolli                                    |
| ---- | --------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------- |
| L-24 | Dados de salário e descontos são pessoais; acesso só a quem precisa, com registro | LGPD (Lei 13.709/2018) | RBAC por papel e empresa; trilha sem valores |

## 8. Ajustes que estas regras trazem ao plano de paridade

1. IRRF pela data de pagamento e INSS pela competência (L-07), em vez de uma tabela única pela
   competência.
2. Alerta de pagamento depois do 5º dia útil (L-08), além das opções de dia da referência.
3. IRRF também para estágio (L-19).
4. Alerta de salário abaixo do mínimo (L-01).
5. Prazos legais do mês (L-21 a L-23) na lista do ano, como informação, sem transmitir nada.

## Fontes

- [Decreto 12.797/2025 — salário mínimo](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/decreto/d12797.htm)
- [Portaria Interministerial MPS/MF 13/2026 — INSS](https://www.legisweb.com.br/legislacao/?id=489284)
- [Receita Federal — Tributação de 2026](https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/tabelas/2026)
- [Receita Federal — redução do IR a partir de 01/01/2026](https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2025/dezembro/receita-federal-orienta-fontes-pagadoras-e-contribuintes-a-calcular-a-reducao-do-imposto-de-renda-a-partir-de-1o-de-janeiro-de-2026)
- [Exame — INPC de novembro e salário mínimo de 2027](https://exame.com/brasil/salario-minimo-em-2027-tera-alta-de-r-122-com-inpc-de-novembro-entenda-o-valor/)
- [Confirp — tabela do INSS de 2027 ainda não publicada](https://confirp.com.br/tabela-inss-2027/)
- [Barbieri Advogados — teto do INSS e regra do reajuste](https://www.barbieriadvogados.com/teto-do-inss-2026-valor-tabela-historica/)
- [CLT — Decreto-Lei 5.452/1943](https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452.htm)
- Prazos de eSocial, DCTFWeb e FGTS Digital: manuais oficiais; conferir com a contabilidade a
  cada ano.
