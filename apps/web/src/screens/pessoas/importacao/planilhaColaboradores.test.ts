/**
 * T209 (Bloco C) — regras puras da importação de colaboradores por planilha:
 * modelo, leitura do CSV, cabeçalho fixo, limites, conferência por linha e o
 * corpo da admissão. Nenhuma mensagem repete o valor digitado (C-12).
 *
 * T220 — o modelo atual traz os campos do cadastro que o contrato da
 * admissão grava; o CSV com o cabeçalho anterior continua aceito (os casos
 * abaixo com `CABECALHO` são esse CSV anterior).
 */
import { describe, expect, it, vi } from "vitest";
import {
  COLUNAS_DO_MODELO,
  COLUNAS_OBRIGATORIAS,
  COLUNAS_OPCIONAIS,
  LIMITE_DE_BYTES,
  LIMITE_DE_LINHAS,
  NOME_DA_LINHA_DE_EXEMPLO,
  ROTULOS_DO_CABECALHO,
  colunasDoCabecalhoEmBlocos,
  COLUNAS_DO_MODELO_T220,
  conferirPlanilha,
  ordemDeEnvio,
  referenciasQueFaltam,
  resolverGestoresDaPlanilha,
  gerarModelo,
  lerSalarioDaPlanilha,
  lerPlanilha,
  montarAdmissao,
  chaveDaLinha,
  relatorioDeErros,
  verificarTamanho,
  type Coluna,
  type Referencias,
} from "./planilhaColaboradores";

const HOJE = "2026-11-16";

const REFERENCIAS: Referencias = {
  departamentos: [
    { id: "dep-adm", codigo: "ADM" },
    { id: "dep-oper", codigo: "OPER" },
  ],
  cargos: [{ id: "car-analista", codigo: "ANALISTA" }],
  unidades: [{ id: "uni-sp", codigo: "SP01" }],
};

const CABECALHO =
  "nome;tipo_vinculo;data_admissao;data_nascimento;departamento_codigo;cargo_codigo;matricula;unidade_codigo;salario";

function planilha(...linhas: string[]): string {
  return [CABECALHO, ...linhas].join("\r\n");
}

function conferir(texto: string) {
  const lida = lerPlanilha(texto);
  if ("erro" in lida) throw new Error(`arquivo recusado: ${lida.erro}`);
  return conferirPlanilha(lida, REFERENCIAS, HOJE);
}

const VALIDA = "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00";

describe("modelo", () => {
  it("cabeçalho técnico do modelo atual, BOM e uma linha de exemplo", () => {
    const modelo = gerarModelo();
    expect(modelo.startsWith("﻿")).toBe(true);
    const [cabecalho, exemplo, resto] = modelo.slice(1).split("\r\n");
    expect(cabecalho!.split(";")).toEqual([...COLUNAS_DO_MODELO]);
    expect([...COLUNAS_DO_MODELO].sort()).toEqual(
      [...COLUNAS_OBRIGATORIAS, ...COLUNAS_OPCIONAIS].sort(),
    );
    expect(exemplo).toContain(NOME_DA_LINHA_DE_EXEMPLO);
    expect(resto).toBe("");
  });

  it("o modelo é lido sem erro de arquivo, mas a linha de exemplo nunca é importada", () => {
    const linhas = conferir(gerarModelo());
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.admissao).toBeNull();
    expect(linhas[0]!.erros).toContainEqual({
      campo: "Nome completo",
      motivo: "é a linha de exemplo do modelo; apague-a antes de importar",
    });
  });

  it("as colunas obrigatórias incluem a data de nascimento (decisão de 2026-11-16) e o salário (T215)", () => {
    expect(COLUNAS_OBRIGATORIAS).toEqual([
      "nome",
      "tipo_vinculo",
      "data_admissao",
      "data_nascimento",
      "departamento_codigo",
      "cargo_codigo",
      "salario",
    ]);
    // T220 — o CPF é obrigatório por linha quando a coluna existe (D4), mas
    // o cabeçalho sem ele (CSV anterior) continua aceito.
    expect(COLUNAS_OPCIONAIS).toContain("cpf");
    expect(COLUNAS_OPCIONAIS).toContain("matricula");
    expect(COLUNAS_OPCIONAIS).toContain("unidade_codigo");
  });
});

describe("tamanho", () => {
  it("até 1 MB passa; acima, recusa o arquivo", () => {
    expect(LIMITE_DE_BYTES).toBe(1024 * 1024);
    expect(verificarTamanho(LIMITE_DE_BYTES)).toBeNull();
    expect(verificarTamanho(LIMITE_DE_BYTES + 1)).toMatch(/1 MB/);
    expect(verificarTamanho(0)).toMatch(/vazio/);
  });
});

describe("leitura do CSV", () => {
  it("separador ';' ou ',' detectado pelo cabeçalho", () => {
    const virgula = [
      CABECALHO.replace(/;/g, ","),
      "Ana Souza,clt,01/12/2026,15/05/1990,ADM,ANALISTA,,,1621.00",
    ].join("\n");
    const linhas = conferir(virgula);
    expect(linhas[0]!.erros).toEqual([]);
    expect(linhas[0]!.admissao?.nome).toBe("Ana Souza");
  });

  it("BOM, CRLF ou LF, aspas com separador e aspas escapadas dentro", () => {
    const texto =
      "﻿" +
      planilha(
        '"Souza; Ana ""Tia""";clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00',
      );
    const linhas = conferir(texto);
    expect(linhas[0]!.admissao?.nome).toBe('Souza; Ana "Tia"');
  });

  it("cabeçalho sem diferença de maiúsculas, acentos ou espaços nas pontas", () => {
    const texto = [
      " Nome ;TIPO_VINCULO;Data_Admissao;data_nascimento;departamento_codigo;cargo_codigo; Salário ",
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;1.621,00",
    ].join("\n");
    expect(conferir(texto)[0]!.erros).toEqual([]);
  });

  it("as colunas opcionais podem faltar no cabeçalho", () => {
    const texto = [
      COLUNAS_OBRIGATORIAS.join(";"),
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;1.621,00",
    ].join("\n");
    expect(conferir(texto)[0]!.admissao).not.toBeNull();
  });

  it("linhas totalmente vazias são ignoradas; o número é a linha do arquivo", () => {
    const linhas = conferir(
      planilha("", VALIDA, ";;;;;;;", "Bia;xx;;;;;;;1.621,00"),
    );
    expect(linhas.map((l) => l.numero)).toEqual([3, 5]);
  });

  it("arquivo sem linha de dados é recusado", () => {
    expect(lerPlanilha(CABECALHO)).toEqual({
      erro: "A planilha não tem nenhuma linha de dados abaixo do cabeçalho.",
    });
    expect(lerPlanilha("")).toEqual({ erro: "O arquivo está vazio." });
  });

  it(`mais de ${LIMITE_DE_LINHAS} linhas de dados recusa o arquivo`, () => {
    const muitas = Array.from({ length: LIMITE_DE_LINHAS + 1 }, () => VALIDA);
    expect(lerPlanilha(planilha(...muitas))).toEqual({
      erro: `A planilha tem mais de ${LIMITE_DE_LINHAS} linhas de dados. Divida em arquivos menores.`,
    });
    const exatas = Array.from({ length: LIMITE_DE_LINHAS }, () => VALIDA);
    expect("erro" in lerPlanilha(planilha(...exatas))).toBe(false);
  });

  it("aspas sem fechamento recusam o arquivo", () => {
    expect(
      lerPlanilha(planilha('"Ana;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;')),
    ).toEqual({
      erro: "O arquivo tem aspas sem fechamento e não pôde ser lido.",
    });
  });
});

describe("cabeçalho fixo", () => {
  it("coluna proibida (dado pessoal fora do modelo) recusa o arquivo inteiro", () => {
    // T220 — CPF, e-mail pessoal, telefones e endereço entraram no modelo;
    // continuam fora o que o contrato da admissão não grava.
    for (const coluna of [
      "pis",
      "email",
      "endereco",
      "sexo",
      "cnpj_empresa",
      "salario_liquido",
      "data_desligamento",
    ]) {
      const lida = lerPlanilha(
        [`${CABECALHO};${coluna}`, `${VALIDA};x`].join("\n"),
      );
      expect(lida).toEqual({
        erro: `A planilha tem colunas que não fazem parte do modelo: ${coluna}. Use o modelo, sem colunas a mais.`,
      });
    }
  });

  it("coluna desconhecida também", () => {
    expect(
      lerPlanilha([`${CABECALHO};observacao`, `${VALIDA};x`].join("\n")),
    ).toEqual({
      erro: "A planilha tem colunas que não fazem parte do modelo: observacao. Use o modelo, sem colunas a mais.",
    });
  });

  it("coluna obrigatória ausente recusa o arquivo, dizendo qual", () => {
    const semNascimento = CABECALHO.replace(";data_nascimento", "");
    expect(
      lerPlanilha(
        [semNascimento, "Ana;clt;01/12/2026;ADM;ANALISTA;;;1.621,00"].join(
          "\n",
        ),
      ),
    ).toEqual({
      erro: "Faltam colunas obrigatórias no cabeçalho: data_nascimento.",
    });
  });

  it("coluna repetida recusa o arquivo", () => {
    expect(
      lerPlanilha([`${CABECALHO};nome`, `${VALIDA};x`].join("\n")),
    ).toEqual({
      erro: "A coluna nome aparece mais de uma vez no cabeçalho.",
    });
  });
});

describe("conferência por linha", () => {
  it("linha válida: admissão pronta, referências por código resolvidas para id", () => {
    const [linha] = conferir(
      planilha(
        "  Ana Souza  ;CLT;01/12/2026;1990-05-15;adm;analista;ab-12;sp01;1.621,00",
      ),
    );
    expect(linha!.erros).toEqual([]);
    expect(linha!.admissao).toEqual({
      nome: "Ana Souza",
      tipo: "clt",
      dataAdmissao: "2026-12-01",
      dataNascimento: "1990-05-15",
      departamentoId: "dep-adm",
      cargoId: "car-analista",
      salarioBruto: "1621.00",
      unidadeId: "uni-sp",
      matricula: "AB-12",
    });
  });

  it.each([
    ["clt", "clt"],
    ["Estágio", "estagio"],
    ["estagio", "estagio"],
    ["Aprendiz", "aprendiz"],
    ["PJ", "pj"],
    ["Temporário", "temporario"],
    ["Outro controlado", "outro_controlado"],
    ["outro_controlado", "outro_controlado"],
    // T220 — os tipos do Novo colaborador e nomes usuais.
    ["Part-time", "part_time"],
    ["Freelancer", "freelancer"],
    ["Trainee", "trainee"],
    ["Contrato de Aprendiz", "aprendiz"],
  ])("tipo '%s' vira %s", (valor, tipo) => {
    const [linha] = conferir(
      planilha(
        `Ana Souza;${valor};01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00`,
      ),
    );
    expect(linha!.admissao?.tipo).toBe(tipo);
  });

  it.each([
    [
      "nome vazio",
      ";clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00",
      "Nome completo",
      "obrigatório",
    ],
    // T220 — a regra do contrato (T209): pelo menos 3 letras, até 150.
    [
      "nome com 2 letras",
      "Al;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00",
      "Nome completo",
      "deve ter pelo menos 3 letras",
    ],
    [
      "nome sem letras",
      "123 45;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00",
      "Nome completo",
      "deve ter pelo menos 3 letras",
    ],
    [
      "nome longo",
      `${"a".repeat(151)};clt;01/12/2026;15/05/1990;ADM;ANALISTA;;`,
      "Nome completo",
      "deve ter no máximo 150 caracteres",
    ],
    [
      "tipo vazio",
      "Ana Souza;;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00",
      "Tipo de vínculo",
      "obrigatório",
    ],
    [
      "tipo fora da lista",
      "Ana Souza;estatutario;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00",
      "Tipo de vínculo",
      "não é um dos tipos aceitos (CLT, Estágio, Aprendiz, PJ, Temporário, Outro controlado, Part-time, Freelancer, Trainee)",
    ],
    [
      "admissão vazia",
      "Ana Souza;clt;;15/05/1990;ADM;ANALISTA;;;1.621,00",
      "Data de admissão",
      "obrigatória",
    ],
    [
      "admissão inválida",
      "Ana Souza;clt;31/02/2026;15/05/1990;ADM;ANALISTA;;;1.621,00",
      "Data de admissão",
      "não é uma data válida (use DD/MM/AAAA)",
    ],
    [
      "admissão antes de 1900",
      "Ana Souza;clt;31/12/1899;15/05/1990;ADM;ANALISTA;;;1.621,00",
      "Data de admissão",
      "não pode ser anterior a 01/01/1900",
    ],
    [
      "nascimento vazio",
      "Ana Souza;clt;01/12/2026;;ADM;ANALISTA;;;1.621,00",
      "Data de nascimento",
      "obrigatória",
    ],
    [
      "nascimento inválido",
      "Ana Souza;clt;01/12/2026;1990/05/15;ADM;ANALISTA;;;1.621,00",
      "Data de nascimento",
      "não é uma data válida (use DD/MM/AAAA)",
    ],
    [
      "nascimento no futuro",
      "Ana Souza;clt;01/12/2026;17/11/2026;ADM;ANALISTA;;;1.621,00",
      "Data de nascimento",
      "não pode estar no futuro",
    ],
    [
      "nascimento antes de 1900",
      "Ana Souza;clt;01/12/2026;31/12/1899;ADM;ANALISTA;;;1.621,00",
      "Data de nascimento",
      "não pode ser anterior a 01/01/1900",
    ],
    [
      "departamento vazio",
      "Ana Souza;clt;01/12/2026;15/05/1990;;ANALISTA;;;1.621,00",
      "Departamento",
      "obrigatório",
    ],
    [
      "departamento inexistente",
      "Ana Souza;clt;01/12/2026;15/05/1990;XYZ;ANALISTA;;;1.621,00",
      "Departamento",
      "não há departamento ativo com esse código ou nome na empresa",
    ],
    [
      "cargo vazio",
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;;;;1.621,00",
      "Cargo",
      "obrigatório",
    ],
    [
      "cargo inexistente",
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;GERENTE;;;1.621,00",
      "Cargo",
      "não há cargo ativo com esse código ou nome na empresa",
    ],
    [
      "unidade inexistente",
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;RJ99;1.621,00",
      "Unidade",
      "não há unidade ativa com esse código ou nome na empresa",
    ],
    [
      "matrícula fora do padrão",
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;a b;;1.621,00",
      "Matrícula",
      "use de 2 a 32 letras, números, hífen ou sublinhado",
    ],
    [
      "salário vazio",
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;",
      "Salário bruto",
      "obrigatório",
    ],
    [
      "salário inválido",
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;mil reais",
      "Salário bruto",
      "não é um valor em reais (use, por exemplo, 1.621,00)",
    ],
    [
      "salário zero",
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;0,00",
      "Salário bruto",
      "não é um valor em reais (use, por exemplo, 1.621,00)",
    ],
    [
      "caractere de controle no nome",
      "Ana\u0007 Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00",
      "Nome completo",
      "tem caracteres não permitidos",
    ],
  ])(
    "%s: recusa a linha com campo e motivo",
    (_caso, linhaCsv, campo, motivo) => {
      const [linha] = conferir(planilha(linhaCsv));
      expect(linha!.admissao).toBeNull();
      expect(linha!.erros).toContainEqual({ campo, motivo });
    },
  );

  it("nascimento hoje é aceito (o limite é o futuro)", () => {
    const [linha] = conferir(
      planilha(`Ana Souza;clt;01/12/2026;16/11/2026;ADM;ANALISTA;;;1.621,00`),
    );
    expect(linha!.erros).toEqual([]);
  });

  it("vários erros na mesma linha aparecem todos", () => {
    const [linha] = conferir(planilha("A;xx;;;;;;;"));
    expect(linha!.erros.map((e) => e.campo)).toEqual([
      "Nome completo",
      "Tipo de vínculo",
      "Data de admissão",
      "Data de nascimento",
      "Departamento",
      "Cargo",
      "Salário bruto",
    ]);
  });

  it("nenhuma mensagem repete o valor digitado", () => {
    const valores = [
      "Zuleica Teste",
      "estatutario",
      "31/02/2026",
      "17/11/2026",
      "XYZ123",
      "GERENTE9",
      "a b",
      "RJ99",
      "9,9,9",
    ];
    const [linha] = conferir(planilha(valores.join(";")));
    const texto = JSON.stringify(linha!.erros);
    for (const valor of valores.filter((v) => v !== "Zuleica Teste"))
      expect(texto).not.toContain(valor);
    expect(texto).not.toContain("Zuleica");
  });

  it("matrícula repetida no arquivo recusa a linha seguinte, citando a primeira", () => {
    const linhas = conferir(
      planilha(
        "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;M-1;;1.621,00",
        "Bia Lima;clt;01/12/2026;15/05/1991;ADM;ANALISTA;m-1;;1.621,00",
      ),
    );
    expect(linhas[0]!.erros).toEqual([]);
    expect(linhas[1]!.erros).toContainEqual({
      campo: "Matrícula",
      motivo: "repetida no arquivo (linha 2)",
    });
  });

  it("linha repetida (mesmos dados) recusa a cópia, citando a original", () => {
    const linhas = conferir(
      planilha(
        VALIDA,
        " ana souza ;CLT;01/12/2026;1990-05-15;adm;analista;;;1.621,00",
      ),
    );
    expect(linhas[0]!.erros).toEqual([]);
    expect(linhas[1]!.admissao).toBeNull();
    expect(linhas[1]!.erros).toContainEqual({
      campo: "Linha",
      motivo: "repete a linha 2",
    });
  });

  it("valor a mais além das colunas do cabeçalho recusa a linha", () => {
    const [linha] = conferir(planilha(`${VALIDA};sobra`));
    expect(linha!.erros).toContainEqual({
      campo: "Linha",
      motivo: "tem mais valores que as colunas do cabeçalho",
    });
  });
});

describe("corpo da admissão", () => {
  it("o mesmo contrato do cadastro individual: motivo de admissão inicial, só a data de nascimento no perfil, opcionais fora quando vazios", () => {
    const [completa, minima] = conferir(
      planilha(
        "Ana Souza;aprendiz;01/12/2026;15/05/2008;ADM;ANALISTA;M-1;SP01;1.621,00",
        "Bia Lima;clt;01/12/2026;15/05/1991;OPER;ANALISTA;;;1.621,00",
      ),
    );
    expect(montarAdmissao(completa!.admissao!, "emp-1")).toEqual({
      nome: "Ana Souza",
      empresaId: "emp-1",
      tipo: "aprendiz",
      dataAdmissao: "2026-12-01",
      motivoCodigo: "admissao_inicial",
      departamentoId: "dep-adm",
      cargoId: "car-analista",
      matricula: "M-1",
      unidadeOrganizacionalId: "uni-sp",
      perfilPessoal: expect.objectContaining({ dataNascimento: "2008-05-15" }),
      // T215 — o primeiro salário abre a linha do tempo salarial.
      contrato: { salarioBruto: "1621.00" },
    });
    // Nenhum outro dado pessoal: o restante do perfil vai vazio.
    const { dataNascimento, ...resto } = montarAdmissao(
      completa!.admissao!,
      "emp-1",
    ).perfilPessoal;
    expect(dataNascimento).toBe("2008-05-15");
    expect(Object.values(resto).every((valor) => valor === null)).toBe(true);
    const corpo = montarAdmissao(minima!.admissao!, "emp-1");
    expect(corpo).not.toHaveProperty("matricula");
    expect(corpo).not.toHaveProperty("unidadeOrganizacionalId");
    expect(corpo).not.toHaveProperty("endereco");
    expect(corpo).not.toHaveProperty("contatos");
  });
});

describe("salário da planilha (T215)", () => {
  it.each([
    ["1.621,00"],
    ["1621,00"],
    ["1621.00"],
    ["1621"],
    ["R$ 1.621,00"],
    ["1.621"],
    [" 1621,0 "],
  ])("'%s' vira 1621.00", (texto) => {
    expect(lerSalarioDaPlanilha(texto)).toBe("1621.00");
  });

  it("célula numérica do .xlsx com centavos: '1621.5' vira 1621.50", () => {
    expect(lerSalarioDaPlanilha("1621.5")).toBe("1621.50");
  });

  it.each([[""], ["abc"], ["0"], ["0,00"], ["-5"], ["1,2,3"], ["12345678901"]])(
    "'%s' não é salário",
    (texto) => {
      expect(lerSalarioDaPlanilha(texto)).toBeNull();
    },
  );
});

describe("relatório de erros", () => {
  it("CSV com linha, campo e motivo — sem nenhum valor da planilha", () => {
    const linhas = conferir(
      planilha(
        "Zuleica Teste;estatutario;01/12/2026;15/05/1990;XYZ;ANALISTA;;;1.621,00",
        VALIDA,
      ),
    );
    const csv = relatorioDeErros(
      linhas.flatMap((l) => l.erros.map((e) => ({ numero: l.numero, ...e }))),
    );
    expect(csv.startsWith("﻿")).toBe(true);
    const corpo = csv.slice(1).split("\r\n");
    expect(corpo[0]).toBe("linha;campo;motivo");
    expect(corpo).toContain(
      "2;Tipo de vínculo;não é um dos tipos aceitos (CLT, Estágio, Aprendiz, PJ, Temporário, Outro controlado, Part-time, Freelancer, Trainee)",
    );
    expect(corpo).toContain(
      "2;Departamento;não há departamento ativo com esse código ou nome na empresa",
    );
    expect(csv).not.toContain("Zuleica");
    expect(csv).not.toContain("estatutario");
    expect(csv).not.toContain("XYZ");
  });
});

describe("chave de idempotência da linha (reimportar não duplica)", () => {
  const UUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  async function chaveDe(linhaCsv: string, empresa = "emp-1") {
    const [linha] = conferir(planilha(linhaCsv));
    return chaveDaLinha(empresa, linha!.admissao!);
  }

  it("é um UUID v5 que o servidor aceita", async () => {
    expect(await chaveDe(VALIDA)).toMatch(UUID);
  });

  it("o mesmo arquivo, conferido de novo, gera as mesmas chaves", async () => {
    expect(await chaveDe(VALIDA)).toBe(await chaveDe(VALIDA));
  });

  it("depende só da identidade: nome (sem diferença de maiúsculas, acentos ou espaços), nascimento e matrícula", async () => {
    const base = await chaveDe(
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00",
    );
    // Outro cargo ou admissão: mesma pessoa, mesma chave (o servidor recusa o
    // conteúdo diferente em vez de admitir de novo).
    expect(
      await chaveDe(
        "  ANA  souza ;pj;02/12/2026;1990-05-15;ADM;ANALISTA;;;1.621,00",
      ),
    ).toBe(base);
    expect(
      await chaveDe(
        "Ana Souza;clt;01/12/2026;16/05/1990;ADM;ANALISTA;;;1.621,00",
      ),
    ).not.toBe(base);
    expect(
      await chaveDe(
        "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;M-9;;1.621,00",
      ),
    ).not.toBe(base);
    expect(
      await chaveDe(
        "Ana Sousa;clt;01/12/2026;15/05/1990;ADM;ANALISTA;;;1.621,00",
      ),
    ).not.toBe(base);
  });

  it("outra empresa, outra chave (a mesma pessoa pode ser admitida em cada empresa)", async () => {
    expect(await chaveDe(VALIDA, "emp-1")).not.toBe(
      await chaveDe(VALIDA, "emp-2"),
    );
  });

  it("não carrega dado pessoal: a chave não contém nome, data ou matrícula", async () => {
    const chave = await chaveDe(
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;ANALISTA;M-9;;1.621,00",
    );
    expect(chave).not.toMatch(/ana|souza|1990|m-9/i);
  });
});

// =========================================================================
// T220 — modelo atual: os campos do cadastro que o contrato da admissão grava.

/** Áreas (cada uma do seu departamento) e centros de custo ativos. */
const REFERENCIAS_T220: Referencias = {
  ...REFERENCIAS,
  areas: [
    { id: "area-adm-pessoas", codigo: "PESSOAS", departamentoId: "dep-adm" },
    { id: "area-oper-pessoas", codigo: "PESSOAS", departamentoId: "dep-oper" },
    { id: "area-oper-frota", codigo: "FROTA", departamentoId: "dep-oper" },
  ],
  centrosCusto: [{ id: "cc-adm", codigo: "CC-ADM" }],
};

/** CPFs sintéticos com dígitos válidos (nenhum é dos exemplos do modelo). */
const CPF_A = "600.000.006-55";
const CPF_B = "700.000.007-44";

const BASE_T220: Partial<Record<Coluna, string>> = {
  nome: "Pessoa Sintética Completa",
  cpf: CPF_A,
  data_nascimento: "15/05/1990",
  tipo_vinculo: "CLT",
  data_admissao: "01/12/2026",
  departamento_codigo: "ADM",
  cargo_codigo: "ANALISTA",
  salario: "1.621,00",
};

function linhaT220(valores: Partial<Record<Coluna, string>>): string {
  return COLUNAS_DO_MODELO.map((coluna) => valores[coluna] ?? "").join(";");
}

function conferirT220(...linhas: Array<Partial<Record<Coluna, string>>>) {
  const lida = lerPlanilha(
    [COLUNAS_DO_MODELO.join(";"), ...linhas.map(linhaT220)].join("\r\n"),
  );
  if ("erro" in lida) throw new Error(`arquivo recusado: ${lida.erro}`);
  return conferirPlanilha(lida, REFERENCIAS_T220, HOJE);
}

/** Uma pessoa com todos os campos do modelo, escritos como as pessoas escrevem. */
const COMPLETA: Partial<Record<Coluna, string>> = {
  ...BASE_T220,
  rg: " 00.111.222-3 ",
  genero: "feminino",
  estado_civil: "casada",
  email_pessoal: " Pessoa.Sintetica@Exemplo.Invalid ",
  celular: "(11) 91234-5678",
  telefone: "11 3123-4567",
  contato_emergencia_nome: "Contato  Sintético",
  contato_emergencia_telefone: "+55 21 99876-5432",
  matricula: "m-77",
  area_codigo: "pessoas",
  unidade_codigo: "sp01",
  centro_custo_codigo: "cc-adm",
  nivel: "Sênior",
  jornada_semanal_horas: "44",
  escala: "semana espanhola",
  cep: "01001000",
  logradouro: "Rua  Sintética",
  numero: "10",
  complemento: "Sala 2",
  bairro: "Centro",
  cidade: "São Paulo",
  uf: "são paulo",
};

describe("T220 — conferência dos campos novos", () => {
  it("linha completa: cada campo chega normalizado à admissão da linha", () => {
    const [linha] = conferirT220(COMPLETA);
    expect(linha!.erros).toEqual([]);
    expect(linha!.admissao).toEqual({
      nome: "Pessoa Sintética Completa",
      tipo: "clt",
      dataAdmissao: "2026-12-01",
      dataNascimento: "1990-05-15",
      departamentoId: "dep-adm",
      cargoId: "car-analista",
      salarioBruto: "1621.00",
      unidadeId: "uni-sp",
      matricula: "M-77",
      cpf: "60000000655",
      rg: "00.111.222-3",
      genero: "feminino",
      estadoCivil: "Casado(a)",
      emailPessoal: "pessoa.sintetica@exemplo.invalid",
      celular: "+5511912345678",
      telefone: "+551131234567",
      contatoEmergenciaNome: "Contato Sintético",
      contatoEmergenciaTelefone: "+5521998765432",
      areaId: "area-adm-pessoas",
      centroCustoId: "cc-adm",
      nivel: "senior",
      jornadaSemanalHoras: 44,
      escala: "semana_espanhola",
      endereco: {
        cep: "01001000",
        logradouro: "Rua Sintética",
        numero: "10",
        complemento: "Sala 2",
        bairro: "Centro",
        cidade: "São Paulo",
        uf: "SP",
      },
    });
  });

  it("o corpo: perfil, contatos, endereço no Brasil, lotação e contrato — o mesmo contrato do cadastro individual", () => {
    const [linha] = conferirT220(COMPLETA);
    expect(montarAdmissao(linha!.admissao!, "emp-1")).toEqual({
      nome: "Pessoa Sintética Completa",
      empresaId: "emp-1",
      tipo: "clt",
      dataAdmissao: "2026-12-01",
      motivoCodigo: "admissao_inicial",
      departamentoId: "dep-adm",
      cargoId: "car-analista",
      matricula: "M-77",
      unidadeOrganizacionalId: "uni-sp",
      areaId: "area-adm-pessoas",
      centroCustoId: "cc-adm",
      perfilPessoal: {
        dataNascimento: "1990-05-15",
        sexo: null,
        saudacao: null,
        estadoCivil: "Casado(a)",
        nacionalidade: null,
        naturalidade: null,
        escolaridade: null,
        curso: null,
        nomePai: null,
        nomeMae: null,
        cpf: "60000000655",
        rg: "00.111.222-3",
        genero: "feminino",
        contatoEmergenciaNome: "Contato Sintético",
        contatoEmergenciaTelefone: "+5521998765432",
      },
      endereco: {
        pais: "Brasil",
        cep: "01001000",
        logradouro: "Rua Sintética",
        numero: "10",
        complemento: "Sala 2",
        bairro: "Centro",
        cidade: "São Paulo",
        estado: "SP",
      },
      contatos: {
        emailPessoal: "pessoa.sintetica@exemplo.invalid",
        celular: "+5511912345678",
        telefone: "+551131234567",
      },
      contrato: {
        salarioBruto: "1621.00",
        nivel: "senior",
        jornadaSemanalHoras: 44,
        escala: "semana_espanhola",
      },
    });
  });

  it("só os obrigatórios: nada opcional vai no corpo (sem contatos, endereço, área ou centro de custo)", () => {
    const [linha] = conferirT220(BASE_T220);
    const corpo = montarAdmissao(linha!.admissao!, "emp-1");
    for (const ausente of [
      "contatos",
      "endereco",
      "areaId",
      "centroCustoId",
      "matricula",
      "unidadeOrganizacionalId",
    ]) {
      expect(corpo).not.toHaveProperty(ausente);
    }
    expect(corpo.contrato).toEqual({ salarioBruto: "1621.00" });
    expect(corpo.perfilPessoal).toMatchObject({ cpf: "60000000655" });
    expect(corpo.perfilPessoal).not.toHaveProperty("rg");
  });

  it.each([
    ["CPF vazio (com a coluna CPF)", { cpf: "" }, "CPF", "obrigatório"],
    [
      "CPF com dígito errado",
      { cpf: "600.000.006-56" },
      "CPF",
      "não é um CPF válido (confira os 11 dígitos)",
    ],
    [
      "CPF de um dígito só",
      { cpf: "111.111.111-11" },
      "CPF",
      "não é um CPF válido (confira os 11 dígitos)",
    ],
    [
      "CPF com letras",
      { cpf: "600.000.0X6-55" },
      "CPF",
      "não é um CPF válido (confira os 11 dígitos)",
    ],
    [
      "CPF dos exemplos do modelo",
      { cpf: "200.000.002-99" },
      "CPF",
      "é de um exemplo do modelo; use os dados da pessoa ou apague a linha",
    ],
    [
      "RG longo",
      { rg: "1".repeat(21) },
      "RG",
      "deve ter no máximo 20 caracteres",
    ],
    [
      "gênero fora da lista",
      { genero: "agênero" },
      "Gênero",
      "não é uma das opções aceitas (Feminino, Masculino, Não binário, Prefiro não informar)",
    ],
    [
      "estado civil fora da lista",
      { estado_civil: "noivo" },
      "Estado civil",
      "não é uma das opções aceitas (Solteiro(a), Casado(a), Divorciado(a), Viúvo(a), União estável)",
    ],
    [
      "e-mail sem domínio",
      { email_pessoal: "pessoa@exemplo" },
      "E-mail pessoal",
      "não é um e-mail válido",
    ],
    [
      "celular sem DDD",
      { celular: "91234-5678" },
      "Celular",
      "não é um telefone brasileiro com DDD",
    ],
    [
      "telefone com letras",
      { telefone: "(11) 3123-ABCD" },
      "Telefone",
      "não é um telefone brasileiro com DDD",
    ],
    [
      "telefone de outro país",
      { telefone: "+1 212 555 0100" },
      "Telefone",
      "não é um telefone brasileiro com DDD",
    ],
    [
      "telefone do contato de emergência inválido",
      { contato_emergencia_telefone: "123" },
      "Telefone do contato de emergência",
      "não é um telefone brasileiro com DDD",
    ],
    [
      "nome do contato de emergência longo",
      { contato_emergencia_nome: "a".repeat(151) },
      "Contato de emergência",
      "deve ter no máximo 150 caracteres",
    ],
    [
      "área inexistente",
      { area_codigo: "NAO-EXISTE" },
      "Área",
      "não há área ativa com esse código ou nome no departamento informado",
    ],
    [
      "área de outro departamento",
      { area_codigo: "FROTA" },
      "Área",
      "não há área ativa com esse código ou nome no departamento informado",
    ],
    [
      "centro de custo inexistente",
      { centro_custo_codigo: "CC-XYZ" },
      "Centro de custo",
      "não há centro de custo ativo com esse código ou nome na empresa",
    ],
    [
      "nível fora da lista",
      { nivel: "Estagiário" },
      "Nível",
      "não é um dos níveis aceitos (veja a aba Listas do modelo)",
    ],
    [
      "jornada zero",
      { jornada_semanal_horas: "0" },
      "Jornada semanal (horas)",
      "use um número inteiro de 1 a 80",
    ],
    [
      "jornada acima de 80",
      { jornada_semanal_horas: "81" },
      "Jornada semanal (horas)",
      "use um número inteiro de 1 a 80",
    ],
    [
      "jornada com texto",
      { jornada_semanal_horas: "44h" },
      "Jornada semanal (horas)",
      "use um número inteiro de 1 a 80",
    ],
    [
      "jornada com casas",
      { jornada_semanal_horas: "40,5" },
      "Jornada semanal (horas)",
      "use um número inteiro de 1 a 80",
    ],
    [
      "escala fora da lista",
      { escala: "7x0" },
      "Escala",
      "não é uma das escalas aceitas (veja a aba Listas do modelo)",
    ],
    [
      "CEP curto",
      { cep: "0100-100" },
      "CEP",
      "use os 8 dígitos do CEP (por exemplo, 01001-000)",
    ],
    [
      "UF que não existe",
      { uf: "XX" },
      "UF",
      "use a sigla de um estado brasileiro (por exemplo, SP)",
    ],
    [
      "logradouro longo",
      { logradouro: "r".repeat(201) },
      "Logradouro",
      "deve ter no máximo 200 caracteres",
    ],
    [
      "número longo",
      { numero: "9".repeat(21) },
      "Número",
      "deve ter no máximo 20 caracteres",
    ],
    [
      "cidade com tabulação",
      { cidade: "São\tPaulo" },
      "Cidade",
      "tem caracteres não permitidos",
    ],
  ] as const)(
    "%s: recusa a linha com campo e motivo",
    (_caso, alterado, campo, motivo) => {
      const [linha] = conferirT220({ ...BASE_T220, ...alterado });
      expect(linha!.admissao).toBeNull();
      expect(linha!.erros).toContainEqual({ campo, motivo });
    },
  );

  it.each([
    ["Feminino", "feminino"],
    ["MASCULINO", "masculino"],
    ["Outro", "outro"],
    ["prefiro nao informar", "prefiro_nao_informar"],
  ])("gênero '%s' vira %s", (texto, codigo) => {
    const [linha] = conferirT220({ ...BASE_T220, genero: texto });
    expect(linha!.admissao?.genero).toBe(codigo);
  });

  it.each([
    ["Solteiro(a)", "Solteiro(a)"],
    ["solteira", "Solteiro(a)"],
    ["viuvo", "Viúvo(a)"],
    ["União Estável", "União estável"],
    ["divorciado(a)", "Divorciado(a)"],
  ])("estado civil '%s' grava o texto da opção (%s)", (texto, gravado) => {
    const [linha] = conferirT220({ ...BASE_T220, estado_civil: texto });
    expect(linha!.admissao?.estadoCivil).toBe(gravado);
  });

  it.each([
    ["5x2", "5x2"],
    ["12X36", "12x36"],
    ["Fim de semana", "fim_de_semana"],
    ["outra", "outra"],
  ])("escala '%s' vira %s", (texto, codigo) => {
    const [linha] = conferirT220({ ...BASE_T220, escala: texto });
    expect(linha!.admissao?.escala).toBe(codigo);
  });

  it.each([
    ["primeiro emprego", "primeiro_emprego"],
    ["C-Level", "c_level"],
    ["junior", "junior"],
  ])("nível '%s' vira %s", (texto, codigo) => {
    const [linha] = conferirT220({ ...BASE_T220, nivel: texto });
    expect(linha!.admissao?.nivel).toBe(codigo);
  });

  it("CPF sem máscara é o mesmo CPF; repetido no arquivo recusa a linha seguinte, citando a primeira", () => {
    const linhas = conferirT220(
      { ...BASE_T220, nome: "Pessoa Sintética Um" },
      { ...BASE_T220, nome: "Pessoa Sintética Dois", cpf: "60000000655" },
    );
    expect(linhas[0]!.erros).toEqual([]);
    expect(linhas[1]!.admissao).toBeNull();
    expect(linhas[1]!.erros).toContainEqual({
      campo: "CPF",
      motivo: "repetido no arquivo (linha 2)",
    });
  });

  it("e-mail pessoal repetido no arquivo (sem diferença de maiúsculas) recusa a linha seguinte", () => {
    const linhas = conferirT220(
      {
        ...BASE_T220,
        nome: "Pessoa Sintética Um",
        email_pessoal: "pessoa@exemplo.invalid",
      },
      {
        ...BASE_T220,
        nome: "Pessoa Sintética Dois",
        cpf: CPF_B,
        email_pessoal: "PESSOA@exemplo.invalid",
      },
    );
    expect(linhas[0]!.erros).toEqual([]);
    expect(linhas[1]!.erros).toContainEqual({
      campo: "E-mail pessoal",
      motivo: "repetido no arquivo (linha 2)",
    });
  });

  it("área sem departamento válido: só o departamento é apontado", () => {
    const [linha] = conferirT220({
      ...BASE_T220,
      departamento_codigo: "XYZ",
      area_codigo: "PESSOAS",
    });
    expect(linha!.erros.map((e) => e.campo)).toEqual(["Departamento"]);
  });

  it("a mesma área (código) em dois departamentos: vale a do departamento da linha", () => {
    const [linha] = conferirT220({
      ...BASE_T220,
      departamento_codigo: "OPER",
      area_codigo: "PESSOAS",
    });
    expect(linha!.admissao?.areaId).toBe("area-oper-pessoas");
  });

  it("CSV sem a coluna CPF (layout anterior): o CPF não é exigido", () => {
    const [linha] = conferir(planilha(VALIDA));
    expect(linha!.erros).toEqual([]);
    expect(linha!.admissao).not.toHaveProperty("cpf");
  });

  it("nenhuma mensagem dos campos novos repete o valor digitado", () => {
    const valores: Partial<Record<Coluna, string>> = {
      ...BASE_T220,
      nome: "Zuleica Teste",
      cpf: "123.456.789-00",
      rg: "R".repeat(25),
      genero: "generoxyz",
      estado_civil: "civilxyz",
      email_pessoal: "zuleica@semponto",
      celular: "98765",
      telefone: "5555",
      contato_emergencia_telefone: "4444",
      area_codigo: "AREAXYZ",
      centro_custo_codigo: "CCXYZ",
      nivel: "nivelxyz",
      jornada_semanal_horas: "99",
      escala: "escalaxyz",
      cep: "123",
      uf: "ufxyz",
    };
    const [linha] = conferirT220(valores);
    expect(linha!.erros.length).toBeGreaterThanOrEqual(15);
    const texto = JSON.stringify(linha!.erros);
    for (const valor of [
      "Zuleica",
      "123.456.789-00",
      "12345678900",
      "RRRRR",
      "generoxyz",
      "civilxyz",
      "zuleica@semponto",
      "98765",
      "5555",
      "4444",
      "AREAXYZ",
      "CCXYZ",
      "nivelxyz",
      "escalaxyz",
      "ufxyz",
    ]) {
      expect(texto).not.toContain(valor);
    }
  });

  it("cabeçalho técnico do modelo atual em outra ordem continua aceito (CSV)", () => {
    const colunas = [...COLUNAS_DO_MODELO].reverse();
    const lida = lerPlanilha(
      [colunas.join(";"), colunas.map((c) => COMPLETA[c] ?? "").join(";")].join(
        "\n",
      ),
    );
    if ("erro" in lida) throw new Error(lida.erro);
    const [linha] = conferirPlanilha(lida, REFERENCIAS_T220, HOJE);
    expect(linha!.erros).toEqual([]);
    expect(linha!.admissao?.cpf).toBe("60000000655");
  });
});

describe("T220 — o .xlsx em blocos salvo como CSV", () => {
  /** As linhas 1 a 5 do layout em blocos, como o Excel grava em CSV. */
  function topo(): string[] {
    const vazio = COLUNAS_DO_MODELO.map(() => "");
    const titulo = [...vazio];
    titulo[0] = "Evolli RH · Importação de colaboradores";
    const aviso = [...vazio];
    aviso[0] = '"Campos com * são obrigatórios, e a linha 6 é a primeira"';
    const blocos = [...vazio];
    blocos[0] = "Pessoa";
    return [
      titulo.join(";"),
      aviso.join(";"),
      vazio.join(";"),
      blocos.join(";"),
      ROTULOS_DO_CABECALHO.join(";"),
    ];
  }

  it("a linha dos títulos vale como cabeçalho; título, aviso e blocos são ignorados", () => {
    const lida = lerPlanilha(
      "﻿" + [...topo(), linhaT220(COMPLETA)].join("\r\n"),
    );
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.colunas).toEqual(COLUNAS_DO_MODELO);
    expect(lida.linhas.map((l) => l.numero)).toEqual([6]);
    const [linha] = conferirPlanilha(lida, REFERENCIAS_T220, HOJE);
    expect(linha!.erros).toEqual([]);
  });

  it("títulos sem diferença de caixa, acento e '*'", () => {
    const titulos = ROTULOS_DO_CABECALHO.map((t) =>
      t.replace(" *", "").toUpperCase(),
    );
    const linhas = topo();
    linhas[4] = titulos.join(";");
    const lida = lerPlanilha([...linhas, linhaT220(COMPLETA)].join("\r\n"));
    expect("erro" in lida).toBe(false);
  });

  it("título alterado (ou faltando) não vale como cabeçalho: o arquivo é recusado", () => {
    const linhas = topo();
    // T230 — sem só a última ("Gestor direto") é o modelo da T220, aceito.
    linhas[4] = ROTULOS_DO_CABECALHO.slice(0, -2).join(";");
    const lida = lerPlanilha([...linhas, linhaT220(COMPLETA)].join("\r\n"));
    expect(lida).toHaveProperty("erro");
  });
});

describe("T220 — chave de idempotência sem mudança (reenvio entre modelos)", () => {
  it("a mesma chave da T212 para a mesma pessoa: nome, nascimento e matrícula", async () => {
    const [linha] = conferir(planilha(VALIDA));
    expect(await chaveDaLinha("emp-1", linha!.admissao!)).toBe(
      "40c4f06b-d861-5adc-a7f2-0d07b685d9a3",
    );
  });

  it("os campos novos não mudam a chave: a pessoa do modelo anterior, reenviada no atual, é a mesma", async () => {
    const [anterior] = conferir(planilha(VALIDA));
    const [atual] = conferirT220({
      ...COMPLETA,
      nome: "Ana Souza",
      matricula: "",
    });
    expect(await chaveDaLinha("emp-1", atual!.admissao!)).toBe(
      await chaveDaLinha("emp-1", anterior!.admissao!),
    );
  });
});

// ---------------------------------------------------------------------------
// T230 — coluna "Gestor direto"
// ---------------------------------------------------------------------------
describe("T230 — coluna Gestor direto", () => {
  it("é a última coluna, opcional; o cabeçalho da T220 (sem ela) continua aceito", () => {
    expect(COLUNAS_DO_MODELO[COLUNAS_DO_MODELO.length - 1]).toBe(
      "gestor_direto",
    );
    expect(COLUNAS_OBRIGATORIAS as readonly string[]).not.toContain(
      "gestor_direto",
    );
    expect(colunasDoCabecalhoEmBlocos([...ROTULOS_DO_CABECALHO])).toBe(
      COLUNAS_DO_MODELO,
    );
    expect(colunasDoCabecalhoEmBlocos(ROTULOS_DO_CABECALHO.slice(0, -1))).toBe(
      COLUNAS_DO_MODELO_T220,
    );
    expect(
      colunasDoCabecalhoEmBlocos(ROTULOS_DO_CABECALHO.slice(0, -2)),
    ).toBeNull();
  });

  const linhas = [
    { numero: 2, nome: "Ana Gestora", cpf: "52998224725" },
    { numero: 3, nome: "Bruno Time", gestorDireto: "ana gestora" },
    { numero: 4, nome: "Carla Time", gestorDireto: "529.982.247-25" },
    { numero: 5, nome: "Davi Time", gestorDireto: "Rita Antiga" },
    { numero: 6, nome: "Eva Time", gestorDireto: "111.444.777-35" },
    { numero: 7, nome: "Fábio Time", gestorDireto: "Ninguém Existe" },
    { numero: 8, nome: "Gil Time", gestorDireto: "José Repetido" },
    { numero: 9, nome: "Hugo Time", gestorDireto: "Hugo Time" },
    { numero: 10, nome: "Ivo Laço", gestorDireto: "Júlia Laço" },
    { numero: 11, nome: "Júlia Laço", gestorDireto: "Ivo Laço" },
    { numero: 12, nome: "Kátia Time", gestorDireto: "000.000.000-00" },
  ];
  const existentes = [
    { id: "id-rita", nome: "Rita Antiga" },
    { id: "id-jose-1", nome: "José Repetido" },
    { id: "id-jose-2", nome: "Jose Repetido" },
  ];
  const porCpf = new Map([["11144477735", "id-eva-gestor"]]);

  it("resolve por nome ou CPF (linha ou empresa) e avisa o que fica em branco", () => {
    const { gestores, avisos } = resolverGestoresDaPlanilha(
      linhas,
      existentes,
      porCpf,
    );
    expect(gestores.get(3)).toEqual({ tipo: "linha", numero: 2 });
    expect(gestores.get(4)).toEqual({ tipo: "linha", numero: 2 });
    expect(gestores.get(5)).toEqual({ tipo: "existente", id: "id-rita" });
    expect(gestores.get(6)).toEqual({ tipo: "existente", id: "id-eva-gestor" });
    expect(gestores.has(2)).toBe(false);
    expect(avisos.get(7)).toMatch(/não foi encontrado/);
    expect(avisos.get(8)).toMatch(/mais de uma pessoa.*use o CPF/);
    expect(avisos.get(9)).toMatch(/gestora de si mesma/);
    expect(avisos.get(10)).toMatch(/ciclo/);
    expect(avisos.get(11)).toMatch(/ciclo/);
    expect(gestores.has(10) || gestores.has(11)).toBe(false);
    expect(avisos.get(12)).toMatch(/CPF/);
    for (const aviso of avisos.values()) expect(aviso).toMatch(/sem gestor/);
  });

  it("o gestor da planilha é enviado antes do subordinado", () => {
    const gestores = new Map([
      [3, { tipo: "linha" as const, numero: 4 }],
      [4, { tipo: "linha" as const, numero: 2 }],
    ]);
    const ordem = ordemDeEnvio(
      [{ numero: 3 }, { numero: 4 }, { numero: 2 }, { numero: 5 }],
      gestores,
    ).map((l) => l.numero);
    expect(ordem).toEqual([2, 4, 3, 5]);
  });

  it("conferência guarda o texto do gestor aparado, só na linha válida", () => {
    const planilha = lerPlanilha(
      [
        "nome;tipo_vinculo;data_admissao;data_nascimento;departamento_codigo;cargo_codigo;salario;gestor_direto",
        "Maria Teste;CLT;01/02/2026;10/05/1990;ADM;ANALISTA;1621,00;  Ana   Gestora ",
      ].join("\n"),
    );
    if ("erro" in planilha) throw new Error(planilha.erro);
    const [linha] = conferirPlanilha(planilha, REFERENCIAS, HOJE);
    expect(linha!.erros).toEqual([]);
    expect(linha!.gestorDireto).toBe("Ana Gestora");
  });
});

describe("T247 (AJ-01) — departamento e cargo por código ou nome; o que falta pode ser criado", () => {
  const COM_NOMES: Referencias = {
    departamentos: [
      { id: "dep-adm", codigo: "ADM", nome: "Administrativo" },
      { id: "dep-rh", codigo: "RECURSOS_HUMANOS", nome: "Recursos Humanos" },
    ],
    cargos: [{ id: "car-ger", codigo: "GERENTE_DE_RH", nome: "Gerente de RH" }],
    unidades: [{ id: "uni-sp", codigo: "SP01", nome: "São Paulo" }],
  };

  function conferirCom(referencias: Referencias, ...linhas: string[]) {
    const lida = lerPlanilha(planilha(...linhas));
    if ("erro" in lida) throw new Error(`arquivo recusado: ${lida.erro}`);
    return { lida, linhas: conferirPlanilha(lida, referencias, HOJE) };
  }

  it("aceita o nome no lugar do código, sem acento, caixa nem espaço fazer diferença", () => {
    const { linhas } = conferirCom(
      COM_NOMES,
      "Ana Souza;clt;01/12/2026;15/05/1990;ADMINISTRATIVO;gerente de rh;;são paulo;1.621,00",
      "Bia Lima;clt;01/12/2026;15/05/1990;Recursos  Humanos;GERENTE_DE_RH;;;1.621,00",
    );
    expect(linhas.map((l) => l.erros)).toEqual([[], []]);
    expect(linhas[0]!.admissao).toMatchObject({
      departamentoId: "dep-adm",
      cargoId: "car-ger",
      unidadeId: "uni-sp",
    });
    expect(linhas[1]!.admissao).toMatchObject({
      departamentoId: "dep-rh",
      cargoId: "car-ger",
    });
  });

  it("o código vence o nome de outro item; nome repetido em dois itens não resolve", () => {
    const referencias: Referencias = {
      departamentos: [
        { id: "dep-a", codigo: "VENDAS", nome: "Comercial" },
        { id: "dep-b", codigo: "COMERCIAL", nome: "Vendas" },
        { id: "dep-c", codigo: "LOJA_1", nome: "Loja" },
        { id: "dep-d", codigo: "LOJA_2", nome: "Loja" },
      ],
      cargos: [{ id: "car-1", codigo: "ANALISTA", nome: "Analista" }],
      unidades: [],
    };
    const { linhas } = conferirCom(
      referencias,
      "Ana Souza;clt;01/12/2026;15/05/1990;VENDAS;ANALISTA;;;1.621,00",
      "Bia Lima;clt;01/12/2026;15/05/1990;Loja;ANALISTA;;;1.621,00",
    );
    expect(linhas[0]!.admissao?.departamentoId).toBe("dep-a");
    expect(linhas[1]!.erros).toEqual([
      {
        campo: "Departamento",
        motivo: "não há departamento ativo com esse código ou nome na empresa",
      },
    ]);
  });

  it("lista, sem repetir, os departamentos e cargos que faltam, com código e nome sugeridos", () => {
    const { lida } = conferirCom(
      COM_NOMES,
      "Ana Souza;clt;01/12/2026;15/05/1990;ADMINISTRATIVO;ASSISTENTE_ADMINISTRATIVO;;;1.621,00",
      "Bia Lima;clt;01/12/2026;15/05/1990;TRIBUTARIO;ANALISTA_TRIBUTARIO_JR;;;1.621,00",
      "Caio Reis;clt;01/12/2026;15/05/1990;Tributário;Vendedor;;;1.621,00",
      "Duda Melo;clt;01/12/2026;15/05/1990;;;;;1.621,00",
    );
    expect(referenciasQueFaltam(lida, COM_NOMES)).toEqual({
      departamentos: [
        { codigo: "TRIBUTARIO", nome: "Tributario", linhas: [3, 4] },
      ],
      cargos: [
        {
          codigo: "ASSISTENTE_ADMINISTRATIVO",
          nome: "Assistente administrativo",
          linhas: [2],
        },
        {
          codigo: "ANALISTA_TRIBUTARIO_JR",
          nome: "Analista tributario jr",
          linhas: [3],
        },
        { codigo: "VENDEDOR", nome: "Vendedor", linhas: [4] },
      ],
    });
  });

  it("valor que não cabe no padrão do código fica sem código (o servidor gera pelo nome)", () => {
    const { lida } = conferirCom(
      COM_NOMES,
      "Ana Souza;clt;01/12/2026;15/05/1990;Departamento de Planejamento Estratégico Regional;X;;;1.621,00",
    );
    expect(referenciasQueFaltam(lida, COM_NOMES)).toEqual({
      departamentos: [
        {
          nome: "Departamento de Planejamento Estratégico Regional",
          linhas: [2],
        },
      ],
      cargos: [{ nome: "X", linhas: [2] }],
    });
  });

  it("sem nada faltando, as listas vêm vazias", () => {
    const { lida } = conferirCom(
      COM_NOMES,
      "Ana Souza;clt;01/12/2026;15/05/1990;ADM;Gerente de RH;;;1.621,00",
    );
    expect(referenciasQueFaltam(lida, COM_NOMES)).toEqual({
      departamentos: [],
      cargos: [],
    });
  });
});

describe("T247 (AJ-02) — chave da linha fora de contexto seguro (http pela rede)", () => {
  it("sem crypto.subtle, a chave é a mesma e nada quebra", async () => {
    const [linha] = conferir(planilha(VALIDA));
    const comWebCrypto = await chaveDaLinha("emp-1", linha!.admissao!);
    const original = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: original.getRandomValues.bind(original),
    });
    try {
      expect(await chaveDaLinha("emp-1", linha!.admissao!)).toBe(comWebCrypto);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
