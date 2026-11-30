# T220 — Importação de colaboradores: modelo em blocos

- **Estado:** implementada em 2026-11-30, branch local `codex/t220-importacao-modelo`, a partir de
  `main` em `a5420d0` (T218). Sem push, PR ou merge; publicação só com ordem.
- **Pedido da proprietária:** reorganizar o modelo de importação em blocos claros, com instruções e
  exemplos fictícios, trazendo para a planilha os campos do cadastro que o contrato da admissão já
  grava — sem coluna que pareça funcional e não seja salva. Uma planilha de referência serviu só de
  guia de organização (hierarquia de blocos, título, aviso e instruções); textos, nomes de aba,
  marca e layout são próprios do Evolli.

## 1. Escopo

- **Modelo `.xlsx`** gerado no navegador, da mesma definição de colunas do leitor
  (`DEFINICAO_DAS_COLUNAS`); nenhum binário versionado.
- **Leitura:** o modelo atual, o modelo `.xlsx` anterior (T212/T215) e o CSV em UTF-8.
- **Conferência e envio:** os mesmos da T209/T212 — uma admissão por linha válida pelo
  `POST /v1/colaboradores`, com a chave de idempotência da linha; erros por linha com campo e
  motivo, nunca o valor.
- **Sem mudança** de API, migration, RBAC, auditoria ou regra de admissão: tudo o que entra pela
  planilha já é aceito e gravado pelo contrato atual.

## 2. Decisões

- **D1 — Só o que o contrato grava.** Cada coluna nova corresponde a um campo do
  `AdmitirColaboradorDto` que a admissão grava na mesma transação (perfil, contatos, endereço,
  lotação e contrato). Campos sem destino no contrato ficam fora da planilha (seção 4).
- **D2 — Empresa sempre a selecionada.** A planilha não tem coluna de empresa nem de CNPJ; uma
  coluna assim recusa o arquivo inteiro ("fora do modelo"). Para outra empresa, troca-se a empresa
  no seletor e importa-se um arquivo só com as pessoas dela.
- **D3 — Layout em blocos.** Aba **Colaboradores**: linha 1 título, linha 2 aviso, linha 3 vazia,
  linha 4 os blocos (Pessoa, Contatos, Vínculo, Lotação (códigos), Contrato, Endereço) mesclados
  sobre as suas colunas, linha 5 os títulos das colunas (obrigatórias com `*`), dados a partir da
  linha 6. Painel congelado nos títulos e na 1ª coluna; colunas em texto (data digitada não vira
  número); listas de valores (aviso, sem bloquear) em Tipo de vínculo, Gênero, Estado civil,
  Nível, Escala e UF, com origem na aba **Listas**. Abas seguintes: **Instruções**, **Exemplos**
  e **Listas**, só de consulta.
- **D4 — CPF obrigatório no modelo atual.** Como no cadastro individual (T209). No CSV e no modelo
  anterior (sem a coluna CPF), continua não exigido; com a coluna no cabeçalho, é exigido em cada
  linha.
- **D5 — Exemplos nunca importados.** A linha 6 do modelo é a linha de exemplo oficial, recusada
  pelo nome (como na T212). A aba Exemplos nunca é lida; os CPFs dos exemplos são fictícios e
  reconhecidos — exemplo copiado para a aba Colaboradores é recusado na linha.
- **D6 — Compatibilidade.** O `.xlsx` aceita dois cabeçalhos exatos: o atual (títulos da linha 5,
  sem diferença de caixa, acento, espaços nas pontas e `*`, em qualquer das 10 primeiras linhas
  preenchidas) e o anterior (cabeçalho técnico de 9 colunas na linha 1). O CSV aceita o cabeçalho
  técnico (colunas conhecidas, em qualquer ordem, como na T209) e o layout em blocos salvo como
  "CSV UTF-8". Qualquer outro cabeçalho recusa o arquivo inteiro.
- **D7 — Chave de idempotência sem mudança.** Continua a da T209 (nome, nascimento e matrícula, por
  empresa). A mesma pessoa vinda do modelo anterior e reenviada no atual cai na mesma chave e é
  recusada como divergente, sem duplicar. Reenvio por outra conta da empresa esbarra no CPF (e na
  matrícula e no e-mail) já cadastrados: 409 por campo, que a página mostra como "CPF já
  cadastrado nesta empresa." — sem o valor.
- **D8 — Referências só por código ativo** (X7 da T212), agora também Área (do departamento
  informado) e Centro de custo. A planilha não cria cadastros.
- **D9 — Listas fechadas pelos valores do cadastro.** Gênero, estado civil, nível e escala aceitam
  o código ou o rótulo do Novo colaborador, sem diferença de caixa, acento ou `(a)`; o estado
  civil grava o texto da opção (como a tela). UF aceita a sigla ou o nome do estado. Tipos de
  vínculo: os nove do contrato (inclui Part-time, Freelancer e Trainee) e os nomes usuais
  "Contrato de Aprendiz", "Jovem aprendiz" e "Estagiário".
- **D10 — Nome pela regra do contrato:** pelo menos 3 letras e até 150 caracteres (antes, a
  conferência aceitava de 2 a 160 e o servidor recusava a diferença).
- **D11 — Endereço brasileiro.** Com qualquer campo de endereço preenchido, o bloco vai com país
  Brasil e CEP de 8 dígitos; vazio, o bloco não vai.
- **D12 — Números do Excel.** CPF e CEP gravados como número recuperam os zeros da frente; datas,
  salário (centavos) e demais números seguem as regras da T212/T215.
- **Refatoração:** as listas do cadastro (`OPCOES_NIVEL`, `OPCOES_ESCALA`, `OPCOES_GENERO`,
  `OPCOES_ESTADO_CIVIL`) e `cpfValido` passaram a `screens/pessoas/opcoesDoCadastro.ts`, para o
  leitor (módulo puro) não carregar a tela; `NovaAdmissaoScreen.tsx` continua a reexportá-las.

## 3. Colunas do modelo atual (30)

| Bloco             | Colunas (obrigatórias em negrito)                                                           |
| ----------------- | ------------------------------------------------------------------------------------------- |
| Pessoa            | **Nome completo**, **CPF**, **Data de nascimento**, RG, Gênero, Estado civil                |
| Contatos          | E-mail pessoal, Celular, Telefone, Contato de emergência, Telefone do contato de emergência |
| Vínculo           | **Tipo de vínculo**, **Data de admissão**, Matrícula                                        |
| Lotação (códigos) | **Departamento**, Área, **Cargo**, Unidade, Centro de custo                                 |
| Contrato          | **Salário bruto**, Nível, Jornada semanal (horas), Escala                                   |
| Endereço          | CEP, Logradouro, Número, Complemento, Bairro, Cidade, UF                                    |

Unicidade conferida no arquivo: CPF, matrícula e e-mail pessoal (e a linha inteira repetida).

## 4. Fora da planilha (pendências)

Campos que o guia de organização traz e que o contrato atual não grava, ou que pedem decisão:

- **Salário líquido** — não há campo; é resultado da folha.
- **Valor-hora** — não há campo no contrato.
- **CNPJ do prestador (PJ)** — não há campo no cadastro.
- **Data de desligamento** — desligamento é movimentação própria, fora da admissão.
- **CNPJ da empresa** — decisão D2: não entra.
- **Comportamentos não adotados:** atualizar o cadastro de quem já existe pelo CPF (o Evolli recusa
  e a correção segue pela ficha); criar automaticamente departamento, área, unidade ou centro de
  custo pelo nome, ou reconhecer sinônimos; cargo e departamento pelo nome em vez do código; tipo
  de vínculo padrão quando vazio; níveis "Especialista" e "Estagiário" (não existem no catálogo de
  níveis); edição de valores na conferência.

## 5. Testes

- **Leitor e conferência (web):** modelo (abas, layout, blocos, títulos, mesclagens, painel,
  listas, Instruções, Exemplos), leitura do modelo atual, do anterior e do CSV (técnico e em
  blocos), recusas do arquivo inteiro, cada campo novo válido e inválido, unicidade no arquivo,
  nenhuma mensagem com o valor, chave fixa (D7).
- **Modelo salvo como no Excel:** o modelo gerado é preenchido (linha de exemplo apagada, linhas a
  partir da 6, números em CPF, data, salário, jornada, número e CEP), todo texto vai a
  `sharedStrings.xml` e cada entrada é comprimida; a leitura chega aos corpos da fixture
  `apps/web/src/screens/pessoas/importacao/__fixtures__/admissoes-modelo-t220.json`. O mesmo vale
  para o arquivo gerado direto pela biblioteca de escrita.
- **E2E (PostgreSQL real, `apps/api/test/importacao-planilha.e2e-spec.ts`):** a mesma fixture —
  RH (empresa A) e DP (empresa C) admitem na empresa selecionada e a ficha (dados pessoais,
  contatos, contrato e lotação) mostra o que a planilha trouxe; reenvio não duplica; outra conta da
  empresa recebe 409 por campo (sem o valor); a pessoa do modelo anterior reenviada no atual é 422;
  RH e DP leem áreas e centros de custo ativos.
- **Prova por mutação** nas regras de leitura e validação (17 mutações, todas mortas): dígitos do
  CPF, CPF dos exemplos, CPF exigido com a coluna, área do departamento, CPF repetido, nome com 3
  letras, e-mail em minúsculas, chave sem mudança, país no endereço, CSV em blocos, telefone
  brasileiro, cabeçalho anterior, cabeçalho em blocos, só a aba Colaboradores, zeros de CPF/CEP,
  colunas a mais e o 409 legível.

## 6. Limites conhecidos

- Os limites da T212 continuam (200 linhas, 1 MB, sem fórmula, senha ou macro).
- CSV só em UTF-8: um CSV salvo em outra codificação não reconhece os títulos acentuados do layout
  em blocos (o cabeçalho técnico continua aceito).
- A chave por conta (T179/T212) continua; com o CPF obrigatório no modelo atual, o reenvio por
  outra conta deixa de admitir de novo.

## 7. Prévia (banco isolado, dados sintéticos)

- O modelo gerado foi preenchido e salvo pelo próprio Excel (textos compartilhados, entradas
  comprimidas, uma data como data do Excel) e importado pela página:
  - **RH:** 3 linhas lidas, 2 prontas e 1 com erro controlado (CPF, área de outro departamento e
    UF); 2 admitidas. A ficha (dados pessoais, endereço, contatos, contrato e vínculo) mostrou
    exatamente o que a planilha trouxe. Reenvio: "Nenhuma admitida, 2 já importadas antes".
  - **DP (mesma empresa):** o mesmo arquivo — 2 recusadas, com "CPF já cadastrado nesta
    empresa." (e matrícula e e-mail), sem o valor e sem duplicar. CSV no cabeçalho anterior: 1
    admitida.
  - **Modelo anterior** (`.xlsx` de 9 colunas): lido; a linha de exemplo é recusada como antes.
