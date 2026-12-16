# T258 — Folha de Pagamento: paridade com a referência

Data: 14/12/2026. Mapeamento só de leitura: telas da referência (sem gravar nada na conta) e o
código público das sete telas do módulo (lista do ano, primeira folha, planilha, pessoa,
colunas, incluir e holerites) e dos utilitários de cálculo, tabelas e benefícios. Notas
detalhadas ficam fora do repositório. Textos, marca e layout do Evolli seguem próprios; o que
se replica são regras, fluxos, hierarquia e posição.

Legenda da coluna Evolli: **tem**, **parcial**, **falta**, **diferente** (existe com outra
lógica e precisa mudar).

## 1. O que a referência é

Uma **planilha de conferência** da folha, por mês e por empresa (CNPJ): uma linha por pessoa,
uma coluna por rubrica, edição célula a célula estilo Excel com gravação imediata. Calcula só
INSS e IRRF do empregado (CLT e aprendiz) e sugere o salário proporcional; avisa que o valor
oficial é o da contabilidade. Não calcula FGTS, encargos, férias, 13º nem rescisão: entram à
mão. Holerites chegam em PDF da contabilidade, são separados por pessoa no navegador e
publicados no Portal.

## 2. Mapa funcional × Evolli

### 2.1 Lista do ano

| R    | Regra da referência                                                                                                                                                                                                                    | Evolli |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| P-01 | Abas de ano (ano corrente + anos com folha), filtro na URL                                                                                                                                                                             | feito  |
| P-02 | Três cartões: folha atual (líquido, variação vs mês anterior, prazos de fechamento e pagamento, abrir/criar), pago no ano (soma, mini gráfico das últimas folhas, aviso de não pagas), média por mês (comparação da atual com a média) | feito  |
| P-03 | Filtros Todas / Pagas / Em aberto / Não criadas, com contagem                                                                                                                                                                          | feito  |
| P-04 | Tabela de 12 meses (dez → jan): competência, situação, pessoas, ganhos, descontos, líquido; linha inteira clicável; rodapé "total pago no ano" com média                                                                               | feito  |
| P-05 | Menu por mês: abrir; usar como base para o mês seguinte (se ele não existe); exportar o mês; reabrir (só paga); excluir (só não paga, irreversível, volta a "não criada")                                                              | feito  |
| P-06 | Exportar o ano (.xlsx, uma aba por mês)                                                                                                                                                                                                | feito  |
| P-07 | Estado vazio com 3 passos e botão de configurar a primeira folha                                                                                                                                                                       | feito  |

### 2.2 Primeira folha e criação dos meses seguintes

| R    | Regra                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Evolli                                        |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| P-08 | Tela única: competência (mês/ano), datas (fecha no dia 1–31, padrão 25; paga em "N do mês seguinte" 1–15 ou "N do mesmo mês" 1–31, padrão 5 do seguinte; dia limitado ao último do mês; pagamento depois do fechamento), quem faz (interna / escritório com nome / software com nome), observações; resumo lateral ao vivo (competência, datas, quem faz, quem entra com contagem, líquido estimado = salários do cadastro) e "gerar folha" com progresso | diferente (configuração separada da abertura) |
| P-09 | Meses seguintes em um clique: base = folha mais recente anterior; copia pessoas, valores (inclusive INSS/IRRF), datas avançadas pelo mesmo número de meses, quem faz e CNPJ; não copia observações; salário recalculado do cadastro; marcas de "digitado à mão" vêm, menos salário e benefícios                                                                                                                                                           | falta                                         |
| P-10 | Criar repetida devolve a existente ("já existia, abrindo")                                                                                                                                                                                                                                                                                                                                                                                                | tem (idempotente)                             |
| P-11 | Ao abrir folha não paga: inclui quem falta, retira quem saiu do mês ou é de outro CNPJ (menos incluídos à mão) e atualiza salário, benefícios, horas e faltas sem tocar no que foi digitado                                                                                                                                                                                                                                                               | parcial (botão "atualizar com o cadastro")    |
| P-12 | Quem entra: ativo, admitido até o último dia do mês e não desligado antes do dia 1; sem CNPJ = empresa principal; outro CNPJ do grupo fica fora sem aparecer                                                                                                                                                                                                                                                                                              | parcial                                       |

### 2.3 Situação da folha

| R    | Regra                                                                                                                                                                            | Evolli                                               |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| P-13 | Três situações: a fazer → em andamento (alguém mexeu) → paga. "Fechar" = marcar como paga, depois de uma revisão; paga trava a edição; reabrir volta a em andamento              | diferente (em preparação → em conferência → fechada) |
| P-14 | Ao marcar como paga grava totais (bruto = ganhos + adicionais, descontos, líquido), quem e quando; exige fila de gravação vazia                                                  | parcial                                              |
| P-15 | Revisão ao fechar: único bloqueio = líquido negativo; alertas = líquido zerado, CLT sem INSS (quando o cálculo daria valor), INSS/IRRF diferente do cálculo, ativo fora da folha | parcial (regras próprias)                            |

### 2.4 Planilha

| R    | Regra                                                                                                                                                                                                                       | Evolli                                                                                                     |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| P-16 | Grade pessoas × colunas; colunas fixas (seleção, colaborador                                                                                                                                                                | líquido, ações); grupos Ganhos, Descontos, Adicionais, Custo da empresa (some se vazio), cada um com total | falta (lista + janela por pessoa) |
| P-17 | Edição estilo Excel: clique abre o editor; Enter/Tab/setas confirmam e andam; Esc cancela; Delete zera; digitar número começa a edição; desfazer com Ctrl+Z (30 passos); vazio = 0; texto inválido descartado               | falta                                                                                                      |
| P-18 | Barra de fórmula com a origem do valor e a memória de cálculo                                                                                                                                                               | parcial (memória por lançamento)                                                                           |
| P-19 | Toda edição marca "digitado à mão" (quem, quando); só "usar cálculo" devolve ao automático                                                                                                                                  | parcial                                                                                                    |
| P-20 | Gravação imediata por célula; pendências guardadas no navegador por 7 dias; repetição automática (10 s sem rede, 20 s em erro); aviso ao sair com algo não salvo                                                            | falta                                                                                                      |
| P-21 | Conflito por célula: envia o valor visto e o novo; se o servidor tem outro, oferece ver o atual ou gravar o meu                                                                                                             | diferente (versão da folha inteira)                                                                        |
| P-22 | Busca por nome, CPF e cargo sem acento; atalhos Todos / Incluídos agora / Com alerta / Editados; filtros departamento, centro de custo, tipo de contratação, situação; 25/50/100 por página; totais sempre da folha inteira | parcial                                                                                                    |
| P-23 | Seleção de linhas com barra flutuante (calcular, remover)                                                                                                                                                                   | falta                                                                                                      |
| P-24 | Origens: cadastro, benefícios, férias e ausências, calculado, digitado por fulano, lançado na folha, "preencha se a contabilidade informar"                                                                                 | parcial                                                                                                    |

### 2.5 Colunas (rubricas)

| R    | Regra                                                                                                                                                                                           | Evolli  |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| P-25 | Dez colunas padrão (salário base, INSS, IRRF, VT, pensão, horas extras, bônus, adicional noturno, comissão, horas trabalhadas)                                                                  | parcial |
| P-26 | Propriedades: grupo, formato (dinheiro/quantidade), incide INSS/IRRF, incide FGTS (segue INSS se vazio; 8%, aprendiz 2%), visível, valor igual para todos, ordem                                | falta   |
| P-27 | Sugestão de incidência pelo nome (ex.: prêmio só IRRF)                                                                                                                                          | falta   |
| P-28 | Salário, INSS e IRRF não podem ser escondidos nem excluídos; só colunas do RH se excluem; excluir guarda os valores e recriar com o mesmo nome os traz de volta; "só esconder" como alternativa | parcial |
| P-29 | Salvar colunas é uma operação única com controle de conflito; vale para todas as folhas da empresa; folha paga não muda                                                                         | parcial |

### 2.6 Cálculo

| R    | Regra                                                                                                                                                                                                                            | Evolli        |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| P-30 | Calcular INSS/IRRF: escopo folha, seleção ou linha; modo "só automáticos" ou "tudo, inclusive digitado"; só CLT e aprendiz                                                                                                       | falta (DF-03) |
| P-31 | Tabela 2026: INSS progressivo 7,5/9/12/14 %, teto 8.475,55; IRRF isento até 2.428,80, faixas 7,5–27,5 %, dependente 189,59, simplificado 607,20, redutor (Lei 15.270/2025) até 5.000 e faixa até 7.350; centavos, meio para cima | falta (DF-03) |
| P-32 | Base = colunas que incidem (sempre salário) − faltas e DSR; IRRF usa INSS digitado se houver, pensão e dependentes; escolhe o regime mais barato                                                                                 | falta         |
| P-33 | Divergência digitado × cálculo: acima de 5 % (iguais até R$ 0,05) vira alerta, sem trocar o valor                                                                                                                                | falta         |
| P-34 | Proporcional de admissão: salário ÷ 30 × dias; desligamento só alerta                                                                                                                                                            | falta (DF-05) |
| P-35 | Líquido = ganhos + adicionais − descontos; custo da empresa não entra                                                                                                                                                            | parcial       |

### 2.7 Benefícios na folha

| R    | Regra                                                                                                                                           | Evolli                                |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| P-36 | VT: desconto = menor entre 6 % do salário e o valor; estágio não desconta; sem salário vira pendência                                           | parcial (regras do módulo Benefícios) |
| P-37 | Planos por vida: faixa etária pela idade no último dia do mês anterior, com dependentes                                                         | conferir                              |
| P-38 | Demais: desconto = valor − parte da empresa ou percentual; "adicionais" entram como ganho; não incidem INSS/IRRF; editar na folha congela o mês | parcial                               |

### 2.8 Pessoa (prévia individual)

| R    | Regra                                                                                                                                            | Evolli  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| P-39 | Cabeçalho, líquido em destaque, blocos por grupo com edição na linha (prévia ao digitar, desfazer)                                               | parcial |
| P-40 | Oito alertas em ordem (admitido no mês, divergência, etc.)                                                                                       | parcial |
| P-41 | Comparação com o mês anterior e últimos 5 meses; cartão "como calculou"; sugestões da escala; dados do cadastro; observação para a contabilidade | parcial |
| P-42 | Navegação anterior/próxima com busca e "só com alerta"; menu PDF, Excel, cadastro, remover                                                       | parcial |

### 2.9 Incluir e remover pessoas

| R    | Regra                                                                                                                                                                                                         | Evolli  |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| P-43 | Tela de inclusão: ativos fora da folha com motivo (removido pelo RH, fora do período com data de admissão, outro CNPJ, sem CNPJ — só este bloqueia); entra com salário e benefícios do cadastro; limite 6.000 | parcial |
| P-44 | Remover só deste mês (registro na folha); pode voltar depois; copiar a lista de outra folha                                                                                                                   | parcial |

### 2.10 Exportações

| R    | Regra                                                                                                                                          | Evolli |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| P-45 | Mês .xlsx: grupos Informações / Ganhos / Descontos / Adicionais / Empresa / Resultado, fórmulas de soma e linha de totais; só colunas visíveis | feito  |
| P-46 | Ano .xlsx (aba por mês); resumo para a contabilidade (totais por grupo e por pessoa); PDF da prévia                                            | feito  |

### 2.11 Holerites

| R    | Regra                                                                                                                                                                                            | Evolli                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- |
| P-47 | Envio de PDF/.zip da contabilidade (até 500 arquivos, 50 MB por PDF, 300 MB por .zip), repetidos detectados, PDF com senha aberto na hora                                                        | feito                                           |
| P-48 | Separação por pessoa no navegador: CPF (com verificação), matrícula, nome; recorte de página com várias pessoas; junção de continuação; OCR de páginas escaneadas; avisos de outro mês/CNPJ/tipo | feito, sem OCR: página escaneada é ligada à mão |
| P-49 | Páginas sem dono (7 motivos): ligar, juntar, descartar, ligar em lote por sugestão                                                                                                               | feito                                           |
| P-50 | Estados em conferência → conferido → no Portal → retirado/substituído; conferência contra a folha (tolerância R$ 0,05) ou "conferido mesmo assim"                                                | feito                                           |
| P-51 | Publicar no Portal com convite, e-mail e pedido de confirmação; lembrete; retirada com motivo; leitura e confirmação registradas                                                                 | feito                                           |
| P-52 | Tipos: mensal, adiantamento, 13º (1ª e 2ª), férias, PLR; mesmo tipo substitui com motivo e histórico                                                                                             | feito                                           |

### 2.12 Permissões

| R    | Regra                                                                                                 | Evolli                                                          |
| ---- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| P-53 | Dono e editor operam; visualizador vê tudo sem editar e pode exportar; gestor entra como visualizador | diferente (RH, DP e master operam; gestor e financeiro negados) |

## 3. Não replicar (defeitos observados)

Busca que promete CPF e filtra só nome; exportação que mostra folha paga como rascunho; aba
anual com a situação da primeira folha; responsável ausente do Excel; horas sem filtro de mês;
tabela de impostos escolhida pela data de hoje em vez da competência; "zerado pelo redutor"
quando o zero vem da faixa isenta.

## 4. Decisões para a proprietária

1. **Cálculo de INSS e IRRF (P-30 a P-34).** A referência calcula com a tabela legal de 2026 e
   marca como conferência. Replicar exige decidir DF-03 (tabelas e vigência) e DF-05
   (proporcional). Proposta: replicar, com tabela por vigência da **competência** e o aviso de
   que o oficial é da contabilidade.
2. **Situações (P-13).** Trocar "em preparação → em conferência → fechada" por "a fazer → em
   andamento → paga", com revisão ao marcar como paga.
3. **Excluir folha (P-05).** A referência permite excluir folha não paga; o Evolli não tinha.
4. **Visualizador (P-53).** Criar papel de só leitura na Folha (ex.: financeiro ou gestor)?
5. **Holerites (P-47 a P-52).** Resolvido: o holerite é o PDF da contabilidade (DF-12) e a falta de
   antivírus não trava o envio (T237). Precisa do armazenamento de arquivos configurado.

## 4.1 Decisões da proprietária (14/12/2026)

- **Cálculo:** calcular INSS e IRRF (CLT e aprendiz) e o proporcional de admissão como a
  referência, com a tabela pela vigência da competência e o aviso de que o oficial é da
  contabilidade; valor digitado nunca é trocado, só alertado. Resolve DF-03 e DF-05.
- **Situações:** manter a etapa de conferência do Evolli (em preparação → em conferência →
  fechada); a revisão da referência entra no fechamento.
- **Excluir folha:** permitido só para folha não fechada, com confirmação e trilha.
- **Só leitura:** o financeiro vê a folha inteira e exporta, sem editar (substitui DF-15).
- **Master técnico:** acesso total, como o RH.

## 5. Entregas propostas

1. Situações, lista do ano completa (cartões, filtros, menu, excluir, exportar ano) e primeira
   folha em tela única com resumo; meses seguintes copiando a base.
2. Colunas por empresa (grupos, incidências, padrão, esconder/excluir com preservação).
3. Planilha estilo Excel com gravação por célula, desfazer, conflito por célula, filtros e
   seleção; revisão ao marcar como paga.
4. Cálculo INSS/IRRF e proporcional (se aprovado), divergência e "usar cálculo".
5. Pessoa: blocos, alertas, comparações, edição na linha, PDF/Excel.
6. Exportações do mês, do ano e resumo para a contabilidade.
7. Holerites: envio, separação, conferência, publicação, leitura.

## 6. Progresso

- **Entrega 1 (14/12/2026):** API `3007bd3d` e tela `0755f00e`. Lista do ano (anos com
  folha, três números, filtros, dezembro a janeiro, total do ano), criar pela base com cópia
  do digitado (P-09), excluir folha não fechada (lógica, com trilha), exportar mês e ano,
  primeira folha em tela única com resumo ao vivo (P-08), mês do pagamento explícito e alerta
  do 5º dia útil (L-08), financeiro só leitura. Fora desta entrega: mini gráfico do cartão
  "fechado no ano" e menu flutuante por mês (as ações ficam na linha). Testes: regras 64,
  e2e da Folha 26, tela 23, menu/hub 103. Homologação 8090 em `7e1af7c4` (junção com a
  T247), migração `20261220100000_folha_exclusao_e_pagamento` aplicada após backup.
- **Entrega 2 (14/12/2026):** colunas por empresa (P-25 a P-29). As rubricas viram as colunas
  da folha: grupo (ganhos, adicionais, descontos, custo da empresa), formato (dinheiro ou
  quantidade, que não soma), origem (cadastro, contabilidade, Benefícios, padrão, RH), ordem,
  "aparece na folha" e marcações de INSS, IRRF e FGTS (nulo segue a tabela de incidências pelo
  nome; FGTS sem marcação segue o INSS). Sete colunas padrão novas (horas extras visível;
  bônus, adicional noturno, comissão, horas trabalhadas, vale-transporte e pensão
  escondidas). Salvar é uma operação só, com versão das colunas da empresa (conflito 409).
  Salário, INSS, IRRF e FGTS não se escondem; só as criadas pelo RH se excluem; excluir guarda
  os valores e recriar com o mesmo nome traz de volta (o banco recusa excluir coluna que não é
  do RH). Escondida ou excluída sai da tela e dos totais das folhas abertas; a folha fechada
  guarda o retrato das colunas do fechamento (reabrir volta às de hoje). "Mesmo valor para
  todos" lança só para quem da folha aberta ainda não tem valor. Diferenças: ordem por botões
  subir/descer (acessível) em vez de arrastar; as marcações ainda não calculam nada (entrega
  4). Migração `20261220110000_folha_colunas`.
- **Entrega 3 (15/12/2026):** planilha pessoas × colunas (P-16 a P-22, P-24): grupos com
  totais, colaborador e líquido fixos, teclado de planilha, barra fx com a origem, gravação
  por célula com o valor visto (conflito por célula, "Gravar o meu valor"), desfazer de 30
  passos, pendências só na aba (sessionStorage, não localStorage), filtros, busca sem acento
  e paginação; totais sempre da folha inteira. Salário, Benefícios e células com mais de um
  lançamento só mudam na tela da pessoa. Fora: barra de seleção (P-23) e "Incluídos agora".
- **Entrega 4 (15/12/2026):** cálculo de conferência de INSS e IRRF e proporcional de
  admissão (P-30 a P-34). Tabelas de 2026 em centavos inteiros, meio para cima; INSS pela
  competência (ano sem portaria não calcula); IRRF pela tabela em vigor na data de pagamento
  (vale até nova lei), deduções × simplificado e redução da Lei 15.270/2025 sobre o bruto.
  Base = colunas que incidem − faltas/DSR; IRRF usa o INSS lançado à mão, se houver; pensão
  pela coluna. CLT e assemelhados: INSS e IRRF; estágio: só IRRF (L-19, diferença da
  referência); PJ e outros: nada. "Calcular INSS e IRRF" grava onde não há valor ou o valor já
  era calculado (origem nova `calculo`); digitado ou informado nunca muda sozinho: acima de
  5 % vira alerta ("encargo_divergente"), e "Usar o cálculo" troca só a célula pedida, com
  histórico. Calculado que ficou velho vira alerta ("calculo_desatualizado"); digitar por cima
  do calculado o torna informado. Memória linha a linha na tela da pessoa, com o aviso de que
  o oficial é da contabilidade. Admissão no mês: salário ÷ 30 × dias (mês comercial).
  Pendente: dependentes de IR (o cadastro ainda não marca quem é dependente para o imposto;
  o cálculo usa zero e diz isso na memória). Migração `20261221100000_folha_calculo`.
- **Entrega 5 (15/12/2026):** tela da pessoa (P-39 a P-42). Duas colunas: à esquerda, alertas
  em ordem com ação (folha fechada ou em conferência, líquido negativo com "Corrigir",
  INSS/IRRF divergente com "Usar R$", PJ, estágio, admissão no mês com "Pagar o mês cheio" ou
  "Usar o proporcional", desligado no mês com "Ver o que lançar"), demais itens da conferência,
  blocos Ganhos, Descontos, Adicionais e Custo da empresa (mês anterior, mês atual, diferença)
  com edição na linha (Enter salva, Esc volta, líquido ao vivo, desfazer, conflito pelo valor
  visto), ocorrências e últimos 5 meses; à direita, líquido com comparação, como o INSS e o
  IRRF foram calculados, dados do cadastro e observação para a contabilidade (nova, até 1.000
  caracteres, trilha sem o texto). Navegação "N de M" com busca e "só com alerta". Menu: PDF
  da prévia (servidor), Excel, abrir cadastro, tirar da competência. Salário e Benefícios
  seguem com ajuste justificado; a comparação usa a folha anterior em que a pessoa aparece.
  Diferenças: estágio calcula IRRF; INSS/IRRF calculados se digitam direto (sem cadeado);
  incluir no bloco lança numa coluna visível em vez de ativar coluna para todos. Fora:
  sugestões da escala no cartão lateral e dependentes/pensão do cadastro. Migração
  `20261222100000_folha_observacao`.
- **Tela inicial (15/12/2026):** refeita na hierarquia da referência (P-01 a P-05). Sem
  nenhuma folha, só o título e o começo em três passos com "Configurar a primeira folha". Com
  folhas: a folha atual em destaque (líquido, variação, andamento até o pagamento), fechado no
  ano com as últimas nove folhas, média com a comparação do mês, anos e filtros na mesma faixa,
  linha que abre a planilha e menu por mês (abrir, usar como base, exportar, excluir). O aviso
  de que o valor oficial é da contabilidade foi para o rodapé. Diferenças: "Configurar" fica no
  cabeçalho; reabrir continua dentro da folha, com justificativa; alerta do 5º dia útil.
- **Entrega 6 (15/12/2026):** exportações (P-06, P-45, P-46). Menu "Exportar" na folha:
  planilha do mês (grupos, uma coluna por coluna visível, célula vazia sem lançamento, somas
  por fórmula, total, e as abas "Por coluna" e "Conferência"), planilha do ano (resumo e uma
  aba por mês com pessoas) e "Resumo para a contabilidade" em PDF (totais por coluna e por
  pessoa, datas, quem faz e as observações). Sem CPF; exportação na trilha; o financeiro
  também baixa. O resumo só gera o arquivo: o Evolli não envia a ninguém. Correção: o dinheiro
  nas planilhas saía com uma casa decimal e passou a sair com duas. Sem migração.
- **Primeira folha e folha do mês (15/12/2026):** refeitas na hierarquia da referência, depois
  da validação da usuária. Primeira folha (P-08): quatro cartões numerados, dias em listas,
  quem faz obrigatório, resumo com quem entra, quem fica de fora e a soma, barra fixa, mês que
  já tem folha leva até ela; "Gerar folha" passa por uma tela de andamento (configuração,
  pessoas, INSS e IRRF) e termina no êxito, com quantas pessoas entraram, quem ficou de fora e
  "Abrir planilha". Folha do mês: cabeçalho com situação em menu, datas e ações; faixa de ano e
  meses (cria até o mês que vem); indicador de salvamento; avisos de fechada, em conferência e
  de ativos fora da folha (dispensável); busca, atalhos com contagem, filtros em gaveta e
  "Calcular INSS/IRRF"; grade num quadro só, com cor por grupo, marcação de pessoas e barra de
  seleção (aplicar valor numa coluna, recalcular, remover — P-23) e menu por linha. Incluir
  várias pessoas de uma vez (P-43), remover (P-44), conferência, totais, holerites, histórico e
  datas e responsável abrem em painel lateral. Novo `POST /v1/folha/:id/datas` (só em
  preparação ou em conferência, com trilha). Diferenças: enviar para conferência e fechar são
  passos separados; a "situação" não tem "paga" (o Evolli não paga); copiar a lista de pessoas
  de outra folha fica fora. Sem migração.
- **Entrega 7 (16/12/2026):** holerites da contabilidade (P-47 a P-52), em tela própria da folha.
  O Evolli não gera nem altera o holerite.
  - **Envio:** PDFs ou .zip, com senha se houver. A leitura acontece no navegador: CPF com
    verificação, matrícula (também com letras) e nome inteiro. PDF de outro mês, outra empresa ou
    outro tipo pergunta antes de separar.
  - **Privacidade da página com mais de um recibo:** cada recibo vira o PDF só do dono, recortado
    como imagem, sem o texto dos demais. Recibo de quem não foi identificado fica sem dono; sem
    corte seguro, a página inteira fica sem dono. Duas vias da mesma pessoa continuam juntas.
  - **Conferência:** valores lidos lado a lado com a folha, "conferido mesmo assim" quando há
    diferença, e conferência em lote. O holerite nunca muda os valores da folha.
  - **Portal:** publicação com convite, aviso por e-mail e pedido de confirmação opcionais; a
    confirmação aparece no início do Portal e para o RH. Retirada com motivo e histórico de versões.
  - **Papéis:** RH, DP e master operam; financeiro só vê a situação, sem abrir o PDF.
- **Sombra das colunas fixas (16/12/2026):** na planilha, Colaborador e Líquido fazem sombra sobre
  as colunas que passam por baixo, só do lado em que ainda há coluna escondida, como na
  referência. Na grade estreita, só o Colaborador é fixo.
- **Faltas e DSR (16/12/2026):** a falta sem justificativa aprovada entra na folha do mês ao
  gerar ou em "Atualizar com o cadastro", nas colunas "Faltas sem justificativa" e "DSR das
  faltas", que aparecem quando há valor. Regra aprovada pela usuária; **o DP e a contabilidade
  precisam confirmá-la antes do uso oficial**.
  - **Conta:** salário vigente ÷ 30 por dia de trabalho perdido e, por semana com falta (segunda a
    domingo), o descanso e os feriados da semana, também a 1/30 cada. Duas faltas na mesma semana
    perdem um descanso só. Semana que cruza o mês: o descanso entra no mês da primeira falta. O
    total nunca passa do salário do mês.
  - **Dias de trabalho:** pela escala publicada, depois pela escala padrão, depois pelo cadastro.
    Feriado só conta como dia de trabalho no plantão ou se a escala publicada disser.
  - **INSS e IRRF:** faltas e DSR saem da base; o valor calculado é refeito na atualização e o
    digitado fica. Valor ajustado à mão (com o porquê) também fica.
  - **Opção por falta:** ao registrar ou editar, "Descontar na folha?" e "Descontar também o
    descanso da semana (DSR)", ligados. O registro mostra só os dias, sem valores.
  - **Vínculos:** CLT, aprendiz, temporário, meio período e trainee. Nos demais (estágio, PJ), a
    falta continua como ocorrência, com alerta, sem valor.
  - **Alerta "Faltas mudaram depois da folha":** quando o registro muda depois de gerada. Folha
    fechada não muda. Usar um mês como base não copia faltas.
  - **Diferenças da referência:** o desconto vem ligado; o valor nasce na folha, e não no
    registro; período em dois meses é aceito e dividido.
  - **Limites:** no 12x36 o descanso segue a mesma conta; feriados móveis que não estejam em
    Feriados da empresa não entram; atrasos e faltas de parte do dia ficam fora.
- **Sugestões da escala (16/12/2026):** na tela da pessoa, o cartão "Da escala de {mês}" mostra o
  que a escala **publicada** indica para a folha (P-41). São sugestões: nada entra sozinho.
  - **Itens:** dias trabalhados; feriado trabalhado (em dobro); adicional noturno (22h às 5h, hora
    de 52 min 30 s, 20 %); descanso sobre o noturno; sobreaviso (1/3 da hora). Dias com ausência
    aprovada ou fora do vínculo não contam.
  - **Hora normal:** salário do cadastro ÷ (jornada da semana × 5), até o limite legal do mês
    (44 h, depois 42 h e 40 h na transição definida em Regras da escala).
  - **12x36:** sem feriado nem descanso sobre o noturno. Estágio e PJ veem só os dias.
  - **Usar:** grava na coluna visível de mesmo assunto, com a conta na memória; o servidor refaz a
    conta e recusa se a escala, o salário ou as colunas mudaram. Sem coluna visível, "Copiar".
    Coluna que já tem outro valor não é trocada por aqui.
  - **Limites:** a escala é o planejado, não o ponto; percentuais de convenção coletiva não são
    considerados. Os valores precisam da conferência do DP e da contabilidade.
- **Pente fino do módulo (16/12/2026):** todas as telas, janelas, textos, regras e fluxos foram
  comparados com a referência, que foi usada só para leitura. Os cenários de cálculo rodaram fora
  dela, com as regras públicas e valores sintéticos: INSS e IRRF sem diferença.
  - **Regras:** arredondamento e incidências iguais; conflito por célula sem segurar as outras;
    zero digitado preservado; observação por folha; inclusão fora do período só com confirmação;
    remoção em lote; alertas de cadastro mudado, contrato fora do mês e salário abaixo do mínimo.
  - **Colunas:** nova coluna com posição e visibilidade próprias, prévia de como fica na planilha,
    valor ou quantidade para todos, "recarregar" quando outra pessoa salvou antes. No celular, cada
    coluna vira um cartão.
  - **Holerites:** resumo com várias pessoas não pode ser ligado a ninguém; miniatura da página;
    comparação de proventos, descontos e líquido; busca por CPF; versões retiradas no histórico.
  - **Saídas depois de gravar:** salvar colunas, enviar holerites, excluir a folha e tirar uma
    pessoa voltavam a ser barrados por "Aguarde o salvamento terminar". Corrigido, e os testes do
    módulo passam pela guarda de saída real.
  - **Continua diferente, por decisão:** enviar para conferência e fechar são passos separados;
    sem situação "paga"; o holerite é o PDF da contabilidade; sem leitura de página escaneada.
  - **A confirmar com a contabilidade:** tabela do INSS de 2027 (sem ela, janeiro não calcula INSS
    nem IRRF); dias do proporcional em fevereiro; proporcional para PJ; incidência da PLR; valores
    digitados que são copiados quando um mês serve de base.
