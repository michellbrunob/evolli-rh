/**
 * T212 — planilha `.xlsx`: o modelo gerado no navegador a partir da mesma
 * definição de colunas do importador, e a leitura da aba Colaboradores para
 * a mesma estrutura do CSV (e, daí, a mesma conferência).
 *
 * T220 — o modelo atual, em blocos (títulos na linha 5), e o anterior
 * (cabeçalho técnico na linha 1, `CABECALHO` abaixo), lidos pelo mesmo
 * leitor; o modelo preenchido e salvo como no Excel chega aos corpos da
 * fixture que a suíte e2e da API admite.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COLUNAS_DO_MODELO,
  COLUNAS_DO_MODELO_ANTERIOR,
  DEFINICAO_DAS_COLUNAS,
  LIMITE_DE_LINHAS,
  LISTAS_DO_MODELO,
  NOME_DA_LINHA_DE_EXEMPLO,
  ROTULOS_DO_CABECALHO,
  TIPOS_ACEITOS,
  conferirPlanilha,
  lerPlanilha,
  lerSalarioDaPlanilha,
  montarAdmissao,
  type Coluna,
  type Referencias,
} from "./planilhaColaboradores";
import {
  ABA_COLABORADORES,
  ABA_EXEMPLOS,
  ABA_INSTRUCOES,
  ABA_LISTAS,
  LINHA_DO_CABECALHO,
  NOME_DO_MODELO_XLSX,
  PRIMEIRA_LINHA_DE_DADOS,
  gerarModeloXlsx,
  lerAbasXlsx,
  lerPlanilhaXlsx,
  montarXlsx,
  type CelulaXlsx,
} from "./planilhaXlsx";

const CABECALHO: readonly string[] = [
  "nome",
  "tipo_vinculo",
  "data_admissao",
  "data_nascimento",
  "departamento_codigo",
  "cargo_codigo",
  "salario",
  "matricula",
  "unidade_codigo",
];

const REFERENCIAS: Referencias = {
  departamentos: [{ id: "dep-1", codigo: "ADM" }],
  cargos: [{ id: "car-1", codigo: "ANALISTA" }],
  unidades: [{ id: "uni-1", codigo: "SEDE" }],
};

const LINHA_VALIDA: readonly string[] = [
  "Pessoa Sintética Um",
  "clt",
  "01/12/2026",
  "15/05/1990",
  "ADM",
  "ANALISTA",
  "1.621,00",
  "",
  "SEDE",
];

/** Uma pasta com a aba Colaboradores e as linhas dadas. */
function pasta(
  linhas: ReadonlyArray<ReadonlyArray<CelulaXlsx>>,
  opcoes: Parameters<typeof montarXlsx>[1] = {},
): Uint8Array {
  return montarXlsx([{ nome: ABA_COLABORADORES, linhas }], opcoes);
}

async function erroDe(bytes: Uint8Array): Promise<string> {
  const lida = await lerPlanilhaXlsx(bytes);
  if (!("erro" in lida)) throw new Error("esperava erro de arquivo");
  return lida.erro;
}

describe("T220 — modelo .xlsx em blocos", () => {
  it("é um ZIP (.xlsx) com as abas Colaboradores, Instruções, Exemplos e Listas, nessa ordem", async () => {
    const bytes = gerarModeloXlsx();
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(Object.keys(await lerAbasXlsx(bytes))).toEqual([
      ABA_COLABORADORES,
      ABA_INSTRUCOES,
      ABA_EXEMPLOS,
      ABA_LISTAS,
    ]);
    expect(NOME_DO_MODELO_XLSX).toMatch(/\.xlsx$/);
  });

  it("Colaboradores: título, aviso, blocos e títulos nas linhas 1 a 5; a linha de exemplo na 6", async () => {
    const linhas = (await lerAbasXlsx(gerarModeloXlsx()))[ABA_COLABORADORES]!;
    expect(linhas[0]![0]).toMatch(/Importação de colaboradores/);
    expect(linhas[1]![0]).toMatch(/obrigatórios/);
    expect(linhas[1]![0]).toMatch(/linha 6/);
    expect(linhas[2]).toEqual([]);
    // Cada bloco aparece uma vez, sobre a 1ª coluna dele.
    const blocos = linhas[3]!.filter((b) => b !== "");
    expect(blocos).toEqual([
      "Pessoa",
      "Contatos",
      "Vínculo",
      "Lotação (códigos)",
      "Contrato",
      "Endereço",
      // T230 — o gestor direto, no fim.
      "Hierarquia",
    ]);
    DEFINICAO_DAS_COLUNAS.forEach((definicao, i) => {
      const inicioDoBloco =
        i === 0 || DEFINICAO_DAS_COLUNAS[i - 1]!.bloco !== definicao.bloco;
      expect(linhas[3]![i] ?? "").toBe(inicioDoBloco ? definicao.bloco : "");
    });
    expect(linhas[LINHA_DO_CABECALHO - 1]).toEqual([...ROTULOS_DO_CABECALHO]);
    expect(linhas[PRIMEIRA_LINHA_DE_DADOS - 1]![0]).toBe(
      NOME_DA_LINHA_DE_EXEMPLO,
    );
    expect(linhas).toHaveLength(PRIMEIRA_LINHA_DE_DADOS);
    for (const linha of linhas) {
      expect(linha.length).toBeLessThanOrEqual(COLUNAS_DO_MODELO.length);
    }
  });

  it("os títulos são os do cadastro, com '*' só nas obrigatórias; nenhuma coluna de empresa ou fora do contrato", () => {
    expect(ROTULOS_DO_CABECALHO).toHaveLength(COLUNAS_DO_MODELO.length);
    DEFINICAO_DAS_COLUNAS.forEach((definicao, i) => {
      expect(ROTULOS_DO_CABECALHO[i]).toBe(
        definicao.obrigatoria ? `${definicao.rotulo} *` : definicao.rotulo,
      );
    });
    expect(
      DEFINICAO_DAS_COLUNAS.filter((d) => d.obrigatoria).map((d) => d.chave),
    ).toEqual([
      "nome",
      "cpf",
      "data_nascimento",
      "tipo_vinculo",
      "data_admissao",
      "departamento_codigo",
      "cargo_codigo",
      "salario",
    ]);
    const todos = ROTULOS_DO_CABECALHO.join(" | ");
    for (const proibido of [
      /cnpj/i,
      /empresa/i,
      /l[ií]quido/i,
      /valor.?hora/i,
      /desligamento/i,
      /\bsexo\b/i,
      /foto/i,
    ]) {
      expect(todos).not.toMatch(proibido);
    }
  });

  it("blocos mesclados, painel congelado nos títulos e na 1ª coluna, colunas de texto e listas da aba Listas", async () => {
    const { arquivos } = await lerAbasXlsx.cru(gerarModeloXlsx());
    const folha = arquivos["xl/worksheets/sheet1.xml"]!;
    expect(folha).toContain('<mergeCell ref="A1:AE1"/>');
    expect(folha).toContain('<mergeCell ref="A2:AE2"/>');
    expect(folha).toContain('<mergeCell ref="A4:F4"/>'); // Pessoa
    expect(folha).toContain('<mergeCell ref="X4:AD4"/>'); // Endereço
    expect(folha).toMatch(
      /<pane xSplit="1" ySplit="5" topLeftCell="B6"[^>]*state="frozen"/,
    );
    expect(folha).toMatch(/<col [^>]*style="1"/);
    for (const [coluna, lista] of [
      ["L", "A"], // Tipo de vínculo
      ["E", "B"], // Gênero
      ["F", "C"], // Estado civil
      ["U", "D"], // Nível
      ["W", "E"], // Escala
      ["AD", "F"], // UF
    ] as const) {
      expect(folha).toMatch(
        new RegExp(
          `sqref="${coluna}6:${coluna}205"><formula1>Listas!\\$${lista}\\$2:\\$${lista}\\$\\d+<`,
        ),
      );
    }
    expect(arquivos["xl/styles.xml"]).toMatch(/numFmtId="49"/);
  });

  it("a linha de exemplo é lida e recusada pela conferência (apagar antes de enviar)", async () => {
    const lida = await lerPlanilhaXlsx(gerarModeloXlsx());
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.colunas).toEqual(COLUNAS_DO_MODELO);
    expect(lida.linhas.map((l) => l.numero)).toEqual([PRIMEIRA_LINHA_DE_DADOS]);
    const [linha] = conferirPlanilha(lida, REFERENCIAS, "2026-11-18");
    expect(linha!.admissao).toBeNull();
    expect(linha!.erros).toContainEqual({
      campo: "Nome completo",
      motivo: "é a linha de exemplo do modelo; apague-a antes de importar",
    });
  });

  it("Exemplos: as mesmas colunas, pessoas fictícias que passariam na conferência — e a aba nunca é lida", async () => {
    const abas = await lerAbasXlsx(gerarModeloXlsx());
    const linhas = abas[ABA_EXEMPLOS]!;
    expect(linhas[LINHA_DO_CABECALHO - 1]).toEqual([...ROTULOS_DO_CABECALHO]);
    const pessoas = linhas.slice(LINHA_DO_CABECALHO);
    expect(pessoas.length).toBeGreaterThanOrEqual(3);
    for (const pessoa of pessoas) expect(pessoa[0]).toMatch(/Fictíci[oa]/);
    // Os exemplos, lidos como se fossem a aba Colaboradores, só esbarram no
    // CPF de exemplo e nos códigos (que a empresa não tem).
    const copiada = await lerPlanilhaXlsx(
      montarXlsx([
        {
          nome: ABA_COLABORADORES,
          linhas: linhas.slice(0, LINHA_DO_CABECALHO + pessoas.length),
        },
      ]),
    );
    if ("erro" in copiada) throw new Error(copiada.erro);
    const conferidas = conferirPlanilha(copiada, REFERENCIAS, "2026-11-18");
    expect(conferidas).toHaveLength(pessoas.length);
    for (const conferida of conferidas) {
      expect(conferida.admissao).toBeNull();
      expect(conferida.erros).toContainEqual({
        campo: "CPF",
        motivo:
          "é de um exemplo do modelo; use os dados da pessoa ou apague a linha",
      });
      expect(
        conferida.erros.filter(
          (e) =>
            ![
              "CPF",
              "Departamento",
              "Cargo",
              "Área",
              "Unidade",
              "Centro de custo",
            ].includes(e.campo),
        ),
      ).toEqual([]);
    }
    // O modelo inteiro, lido como vem: só a linha de exemplo da aba
    // Colaboradores; nada da aba Exemplos.
    const modelo = await lerPlanilhaXlsx(gerarModeloXlsx());
    if ("erro" in modelo) throw new Error(modelo.erro);
    expect(modelo.linhas).toHaveLength(1);
  });

  it("Listas: os valores aceitos de cada lista fechada", async () => {
    const linhas = (await lerAbasXlsx(gerarModeloXlsx()))[ABA_LISTAS]!;
    expect(linhas[0]).toEqual(LISTAS_DO_MODELO.map(([titulo]) => titulo));
    LISTAS_DO_MODELO.forEach(([, valores], coluna) => {
      expect(
        linhas
          .slice(1)
          .map((linha) => linha[coluna] ?? "")
          .filter((v) => v !== ""),
      ).toEqual([...valores]);
    });
    expect(linhas[0]).toContain("UF");
    for (const [, rotulo] of TIPOS_ACEITOS) {
      expect(linhas.map((l) => l[0])).toContain(rotulo);
    }
  });

  it("Instruções: empresa selecionada, obrigatórios, códigos, listas, datas, limites, reenvio, Excel, Google Planilhas e CSV", async () => {
    const abas = await lerAbasXlsx(gerarModeloXlsx());
    const texto = abas[ABA_INSTRUCOES]!.flat().join("\n");
    for (const trecho of [
      /empresa selecionada/i,
      /não tem coluna de empresa nem de CNPJ/i,
      /códigos? ativos?/i,
      /obrigatóri/i,
      /DD\/MM\/AAAA/,
      new RegExp(`${LIMITE_DE_LINHAS} linhas`),
      /1 MB/,
      /Excel/,
      /Google Planilhas/,
      /CSV/,
      /apague/i,
      /sal[aá]rio/i,
      /aba Listas/i,
      /não duplica/i,
      /modelo anterior/i,
      /nunca o valor/i,
    ]) {
      expect(texto).toMatch(trecho);
    }
    for (const [, rotulo] of TIPOS_ACEITOS) expect(texto).toContain(rotulo);
  });
});

describe("T212 — leitura do modelo anterior (cabeçalho técnico na linha 1)", () => {
  it("o cabeçalho anterior, exato, continua aceito — sem exigir CPF", async () => {
    expect([...COLUNAS_DO_MODELO_ANTERIOR]).toEqual(CABECALHO);
    const lida = await lerPlanilhaXlsx(pasta([CABECALHO, LINHA_VALIDA]));
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.colunas).toEqual(CABECALHO);
    const [linha] = conferirPlanilha(lida, REFERENCIAS, "2026-11-18");
    expect(linha!.erros).toEqual([]);
  });

  it("ida e volta: o que o modelo grava, a leitura devolve", async () => {
    const bytes = pasta([CABECALHO, LINHA_VALIDA]);
    const lida = await lerPlanilhaXlsx(bytes);
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.colunas).toEqual(CABECALHO);
    expect(lida.linhas).toEqual([
      {
        numero: 2,
        sobra: false,
        valores: Object.fromEntries(
          CABECALHO.map((coluna, i) => [coluna, LINHA_VALIDA[i]]),
        ),
      },
    ]);
  });
});

describe("T212 — leitura: a mesma conferência do CSV", () => {
  it("a mesma linha em .xlsx e em .csv chega à mesma conferência", async () => {
    const xlsx = await lerPlanilhaXlsx(pasta([CABECALHO, LINHA_VALIDA]));
    const csv = lerPlanilha(
      [CABECALHO.join(";"), LINHA_VALIDA.join(";")].join("\r\n"),
    );
    if ("erro" in xlsx || "erro" in csv) throw new Error("leitura");
    expect(conferirPlanilha(xlsx, REFERENCIAS, "2026-11-18")).toEqual(
      conferirPlanilha(csv, REFERENCIAS, "2026-11-18"),
    );
    expect(
      conferirPlanilha(xlsx, REFERENCIAS, "2026-11-18")[0]!.admissao,
    ).toMatchObject({ departamentoId: "dep-1", cargoId: "car-1" });
  });

  it("erro por linha: código inativo/inexistente recusa só a linha, com campo e motivo", async () => {
    const lida = await lerPlanilhaXlsx(
      pasta([
        CABECALHO,
        LINHA_VALIDA,
        [
          "Pessoa Sintética Dois",
          "clt",
          "01/12/2026",
          "15/05/1991",
          "NAO-EXISTE",
          "ANALISTA",
          "1.621,00",
        ],
      ]),
    );
    if ("erro" in lida) throw new Error(lida.erro);
    const [primeira, segunda] = conferirPlanilha(
      lida,
      REFERENCIAS,
      "2026-11-18",
    );
    expect(primeira!.erros).toEqual([]);
    expect(segunda!.numero).toBe(3);
    expect(segunda!.admissao).toBeNull();
    expect(segunda!.erros.map((e) => e.campo)).toEqual(["Departamento"]);
  });

  it("linhas vazias são ignoradas e o número é a linha da planilha", async () => {
    const lida = await lerPlanilhaXlsx(
      pasta([CABECALHO, [], ["", "", ""], LINHA_VALIDA]),
    );
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.linhas.map((l) => l.numero)).toEqual([4]);
  });

  it("datas guardadas como número de data do Excel viram DD/MM/AAAA (1900 e 1904)", async () => {
    // 46357 = 01/12/2026; 32978 = 15/04/1990 no sistema de 1900.
    const linha: CelulaXlsx[] = [...LINHA_VALIDA];
    linha[2] = 46357;
    linha[3] = 32978;
    const lida = await lerPlanilhaXlsx(pasta([CABECALHO, linha]));
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.linhas[0]!.valores.data_admissao).toBe("01/12/2026");
    expect(lida.linhas[0]!.valores.data_nascimento).toBe("15/04/1990");

    // Sistema de 1904: o mesmo dia é 1462 a menos.
    linha[2] = 46357 - 1462;
    const em1904 = await lerPlanilhaXlsx(
      pasta([CABECALHO, linha], { datas1904: true }),
    );
    if ("erro" in em1904) throw new Error(em1904.erro);
    expect(em1904.linhas[0]!.valores.data_admissao).toBe("01/12/2026");
  });

  it("matrícula digitada como número vira texto sem casas decimais", async () => {
    const linha: CelulaXlsx[] = [...LINHA_VALIDA];
    linha[7] = 1234;
    const lida = await lerPlanilhaXlsx(pasta([CABECALHO, linha]));
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.linhas[0]!.valores.matricula).toBe("1234");
  });

  it.each([
    [2045.0000000000002, "2045.00"], // ruído de ponto flutuante do Excel
    [1621.555, "1621.56"], // meio para cima
    [1621.554, "1621.55"],
    [3000.1, "3000.10"],
    [1621, "1621.00"],
    [0.005, "0.01"],
  ])(
    "salário em célula numérica (%p) arredonda a 2 casas na leitura: %s",
    async (numero, texto) => {
      const linha: CelulaXlsx[] = [...LINHA_VALIDA];
      linha[6] = numero;
      const lida = await lerPlanilhaXlsx(pasta([CABECALHO, linha]));
      if ("erro" in lida) throw new Error(lida.erro);
      expect(lida.linhas[0]!.valores.salario).toBe(texto);
      const [conferida] = conferirPlanilha(lida, REFERENCIAS, "2026-11-18");
      expect(conferida!.erros).toEqual([]);
      expect(lerSalarioDaPlanilha(texto)).toBe(texto);
    },
  );

  it("salário em TEXTO com casas extras continua recusado (foi digitado assim)", async () => {
    const linha: CelulaXlsx[] = [...LINHA_VALIDA];
    linha[6] = "1621,555";
    const lida = await lerPlanilhaXlsx(pasta([CABECALHO, linha]));
    if ("erro" in lida) throw new Error(lida.erro);
    const [conferida] = conferirPlanilha(lida, REFERENCIAS, "2026-11-18");
    expect(conferida!.erros.map((e) => e.campo)).toContain("Salário bruto");
  });

  it("textos compartilhados (como o Excel grava) também são lidos", async () => {
    const lida = await lerPlanilhaXlsx(
      pasta([CABECALHO, LINHA_VALIDA], { textosCompartilhados: true }),
    );
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.linhas[0]!.valores.nome).toBe("Pessoa Sintética Um");
  });

  it("só a aba Colaboradores é lida, mesmo que não seja a primeira", async () => {
    const bytes = montarXlsx([
      { nome: ABA_INSTRUCOES, linhas: [["texto qualquer"]] },
      { nome: ABA_COLABORADORES, linhas: [CABECALHO, LINHA_VALIDA] },
    ]);
    const lida = await lerPlanilhaXlsx(bytes);
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.linhas).toHaveLength(1);
  });
});

/** CRC32 (só para montar o ZIP comprimido do teste). */
function crc32Teste(dados: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of dados) {
    crc ^= byte;
    for (let k = 0; k < 8; k += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflate(dados: Uint8Array): Promise<Uint8Array> {
  const fluxo = new CompressionStream("deflate-raw");
  const escritor = fluxo.writable.getWriter();
  void escritor.write(dados as unknown as BufferSource);
  void escritor.close();
  return new Uint8Array(await new Response(fluxo.readable).arrayBuffer());
}

/**
 * O mesmo `.xlsx`, com cada entrada comprimida (método 8), como o Excel e o
 * Google Planilhas gravam.
 */
async function comprimido(bytes: Uint8Array): Promise<Uint8Array> {
  const { arquivos } = await lerAbasXlsx.cru(bytes);
  return zipComprimido(arquivos);
}

/** T220 — um ZIP com as entradas dadas, cada uma comprimida (método 8). */
async function zipComprimido(
  arquivos: Readonly<Record<string, string>>,
): Promise<Uint8Array> {
  const partes: Uint8Array[] = [];
  const centrais: Uint8Array[] = [];
  let deslocamento = 0;
  for (const [nome, texto] of Object.entries(arquivos)) {
    const dados = new TextEncoder().encode(texto);
    const comp = await deflate(dados);
    const nomeB = new TextEncoder().encode(nome);
    const local = new Uint8Array(30 + nomeB.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(8, 8, true);
    l.setUint32(14, crc32Teste(dados), true);
    l.setUint32(18, comp.length, true);
    l.setUint32(22, dados.length, true);
    l.setUint16(26, nomeB.length, true);
    local.set(nomeB, 30);
    const central = new Uint8Array(46 + nomeB.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(10, 8, true);
    c.setUint32(16, crc32Teste(dados), true);
    c.setUint32(20, comp.length, true);
    c.setUint32(24, dados.length, true);
    c.setUint16(28, nomeB.length, true);
    c.setUint32(42, deslocamento, true);
    central.set(nomeB, 46);
    partes.push(local, comp);
    centrais.push(central);
    deslocamento += local.length + comp.length;
  }
  const tamCentral = centrais.reduce((t, x) => t + x.length, 0);
  const fim = new Uint8Array(22);
  const f = new DataView(fim.buffer);
  f.setUint32(0, 0x06054b50, true);
  f.setUint16(8, centrais.length, true);
  f.setUint16(10, centrais.length, true);
  f.setUint32(12, tamCentral, true);
  f.setUint32(16, deslocamento, true);
  const todas = [...partes, ...centrais, fim];
  const saida = new Uint8Array(todas.reduce((t, x) => t + x.length, 0));
  let i = 0;
  for (const p of todas) {
    saida.set(p, i);
    i += p.length;
  }
  return saida;
}

describe("T212 — .xlsx comprimido (como o Excel grava)", () => {
  it("as entradas DEFLATE são lidas pela API nativa e chegam à mesma conferência", async () => {
    const bytes = await comprimido(
      pasta([CABECALHO, LINHA_VALIDA], { textosCompartilhados: true }),
    );
    const lida = await lerPlanilhaXlsx(bytes);
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.linhas[0]!.valores.nome).toBe("Pessoa Sintética Um");
    expect(conferirPlanilha(lida, REFERENCIAS, "2026-11-18")[0]!.erros).toEqual(
      [],
    );
  });

  it("o modelo comprimido continua com as quatro abas", async () => {
    const abas = await lerAbasXlsx(await comprimido(gerarModeloXlsx()));
    expect(Object.keys(abas)).toEqual([
      ABA_COLABORADORES,
      ABA_INSTRUCOES,
      ABA_EXEMPLOS,
      ABA_LISTAS,
    ]);
  });

  it("entrada comprimida corrompida recusa o arquivo, sem travar", async () => {
    const bytes = await comprimido(pasta([CABECALHO, LINHA_VALIDA]));
    // Estraga os dados comprimidos da primeira entrada.
    const estragado = bytes.slice();
    for (let i = 60; i < 90; i += 1) estragado[i] = 0xff;
    expect(await erroDe(estragado)).toMatch(
      /não é uma planilha \.xlsx|corrompid/i,
    );
  });
});

describe("T212 — recusas do arquivo inteiro", () => {
  it("cabeçalho alterado (nome, ordem ou coluna faltando)", async () => {
    const renomeado = [...CABECALHO];
    renomeado[0] = "nome_completo";
    expect(await erroDe(pasta([renomeado, LINHA_VALIDA]))).toMatch(
      /cabeçalho/i,
    );
    const trocado = [...CABECALHO];
    [trocado[2], trocado[3]] = [trocado[3]!, trocado[2]!];
    expect(await erroDe(pasta([trocado, LINHA_VALIDA]))).toMatch(/cabeçalho/i);
    expect(
      await erroDe(pasta([CABECALHO.slice(0, 7), LINHA_VALIDA.slice(0, 7)])),
    ).toMatch(/cabeçalho/i);
  });

  it("título ou texto antes do cabeçalho", async () => {
    expect(
      await erroDe(
        pasta([["Planilha de colaboradores"], CABECALHO, LINHA_VALIDA]),
      ),
    ).toMatch(/cabeçalho/i);
  });

  it("coluna extra no cabeçalho ou conteúdo fora das 9 colunas", async () => {
    expect(
      await erroDe(
        pasta([
          [...CABECALHO, "cpf"],
          [...LINHA_VALIDA, "x"],
        ]),
      ),
    ).toMatch(/fora do modelo|cabeçalho/i);
    expect(
      await erroDe(pasta([CABECALHO, [...LINHA_VALIDA, "valor a mais"]])),
    ).toMatch(/fora das 9 colunas/i);
  });

  it("fórmula em qualquer célula", async () => {
    const linha: CelulaXlsx[] = [...LINHA_VALIDA];
    linha[2] = { formula: "TODAY()", valor: 46357 };
    expect(await erroDe(pasta([CABECALHO, linha]))).toMatch(/fórmula/i);
  });

  it(`mais de ${LIMITE_DE_LINHAS} linhas de dados`, async () => {
    const linhas = Array.from({ length: LIMITE_DE_LINHAS + 1 }, (_, i) => {
      const linha = [...LINHA_VALIDA];
      linha[0] = `Pessoa Sintética ${i}`;
      return linha;
    });
    expect(await erroDe(pasta([CABECALHO, ...linhas]))).toMatch(
      new RegExp(`${LIMITE_DE_LINHAS} linhas`),
    );
  });

  it("sem linha de dados", async () => {
    expect(await erroDe(pasta([CABECALHO]))).toMatch(/nenhuma linha/i);
  });

  it("sem a aba Colaboradores", async () => {
    const bytes = montarXlsx([{ nome: "Planilha1", linhas: [CABECALHO] }]);
    expect(await erroDe(bytes)).toMatch(/aba Colaboradores/);
  });

  it("protegido por senha (ou .xls antigo): contêiner que não é .xlsx", async () => {
    const cfb = new Uint8Array(1024);
    cfb.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(await erroDe(cfb)).toMatch(/senha|\.xls/i);
  });

  it("com macro", async () => {
    const bytes = pasta([CABECALHO, LINHA_VALIDA], {
      arquivosExtras: { "xl/vbaProject.bin": new Uint8Array([1, 2, 3]) },
    });
    expect(await erroDe(bytes)).toMatch(/macro/i);
  });

  it("arquivo que não é planilha (texto, ZIP sem planilha, ZIP corrompido)", async () => {
    expect(await erroDe(new TextEncoder().encode("nome;tipo"))).toMatch(
      /não é uma planilha \.xlsx/i,
    );
    const semPlanilha = montarXlsx([], {});
    expect(await erroDe(semPlanilha)).toMatch(
      /não é uma planilha \.xlsx|aba Colaboradores/i,
    );
    const corrompido = pasta([CABECALHO, LINHA_VALIDA]).slice(0, 200);
    expect(await erroDe(corrompido)).toMatch(
      /não é uma planilha \.xlsx|corrompid/i,
    );
  });
});

// =========================================================================
// T220 — o modelo baixado, preenchido e salvo como o Excel salva.

/** O que a suíte e2e da API também envia (mesmos corpos, ids marcados). */
const FIXTURE = JSON.parse(
  readFileSync(
    join(__dirname, "__fixtures__", "admissoes-modelo-t220.json"),
    "utf8",
  ),
) as {
  codigos: Record<
    "departamento" | "area" | "cargo" | "unidade" | "centroCusto",
    string
  >;
  admissoes: unknown[];
};

const REFERENCIAS_DA_FICHA: Referencias = {
  departamentos: [
    { id: "@departamento", codigo: FIXTURE.codigos.departamento },
  ],
  cargos: [{ id: "@cargo", codigo: FIXTURE.codigos.cargo }],
  unidades: [{ id: "@unidade", codigo: FIXTURE.codigos.unidade }],
  areas: [
    {
      id: "@area",
      codigo: FIXTURE.codigos.area,
      departamentoId: "@departamento",
    },
  ],
  centrosCusto: [{ id: "@centroCusto", codigo: FIXTURE.codigos.centroCusto }],
};

/**
 * As linhas preenchidas, como a pessoa digita. Na completa, o CPF, a data de
 * nascimento, o salário, a jornada, o número e o CEP ficam como NÚMERO (o
 * Excel faz isso quando a célula perde o formato de texto): o CPF e o CEP
 * perdem o zero da frente, e a leitura o devolve.
 */
const PREENCHIDAS: ReadonlyArray<Partial<Record<Coluna, CelulaXlsx>>> = [
  {
    nome: "Pessoa Sintética Planilha Completa",
    cpf: 8000000806,
    data_nascimento: 33008, // 15/05/1990
    rg: "00.111.222-3",
    genero: "Feminino",
    estado_civil: "Casado(a)",
    email_pessoal: "Pessoa.Completa@example.test",
    celular: "(11) 91234-5678",
    telefone: "(11) 3123-4567",
    contato_emergencia_nome: "Contato Sintético",
    contato_emergencia_telefone: "(21) 99876-5432",
    tipo_vinculo: "CLT",
    data_admissao: "01/12/2026",
    matricula: "T220-001",
    departamento_codigo: FIXTURE.codigos.departamento,
    area_codigo: FIXTURE.codigos.area,
    cargo_codigo: FIXTURE.codigos.cargo,
    unidade_codigo: FIXTURE.codigos.unidade,
    centro_custo_codigo: FIXTURE.codigos.centroCusto,
    salario: 3500.5,
    nivel: "Pleno",
    jornada_semanal_horas: 44,
    escala: "5x2",
    cep: 1001000,
    logradouro: "Rua Sintética",
    numero: 100,
    complemento: "Sala 2",
    bairro: "Centro",
    cidade: "São Paulo",
    uf: "SP",
  },
  {
    nome: "Pessoa Sintética Planilha Mínima",
    cpf: "700.000.007-44",
    data_nascimento: "20/08/2004",
    tipo_vinculo: "Estágio",
    data_admissao: "05/01/2027",
    departamento_codigo: FIXTURE.codigos.departamento,
    cargo_codigo: FIXTURE.codigos.cargo,
    salario: "1.200,00",
  },
  {
    // Erro controlado: CPF com dígito errado e UF inexistente.
    nome: "Pessoa Sintética Planilha Com Erro",
    cpf: "700.000.007-45",
    data_nascimento: "20/08/2004",
    tipo_vinculo: "CLT",
    data_admissao: "05/01/2027",
    departamento_codigo: FIXTURE.codigos.departamento,
    cargo_codigo: FIXTURE.codigos.cargo,
    salario: "1.200,00",
    uf: "XX",
  },
];

function escaparXml(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Preenche o modelo e o salva como o Excel: as linhas digitadas entram a
 * partir da 6 (no lugar da linha de exemplo, apagada), todo texto da pasta
 * passa a `sharedStrings.xml` e cada entrada do ZIP é comprimida (DEFLATE).
 * As demais abas (Instruções, Exemplos, Listas) seguem como estavam.
 */
async function preencherComoOExcel(
  modelo: Uint8Array,
  linhas: ReadonlyArray<Partial<Record<Coluna, CelulaXlsx>>>,
): Promise<Uint8Array> {
  const { arquivos } = await lerAbasXlsx.cru(modelo);
  const textos: string[] = [];
  const indice = (texto: string) => {
    const i = textos.indexOf(texto);
    if (i >= 0) return i;
    textos.push(texto);
    return textos.length - 1;
  };
  const saida: Record<string, string> = { ...arquivos };
  for (const nome of Object.keys(arquivos).filter((n) =>
    n.startsWith("xl/worksheets/"),
  )) {
    let xml = arquivos[nome]!.replace(
      /<c r="([A-Z]+\d+)"( s="\d+")? t="inlineStr"><is><t xml:space="preserve">([^<]*)<\/t><\/is><\/c>/g,
      (_, ref: string, s = "", texto: string) =>
        `<c r="${ref}"${s} t="s"><v>${indice(texto)}</v></c>`,
    );
    if (nome === "xl/worksheets/sheet1.xml") {
      xml = xml.replace(/<row r="6">.*?<\/row>/, "");
      const novas = linhas
        .map((valores, k) => {
          const numero = PRIMEIRA_LINHA_DE_DADOS + k;
          const celulas = COLUNAS_DO_MODELO.map((coluna, j) => {
            const celula = valores[coluna];
            const ref = `${letraDaColuna(j)}${numero}`;
            if (celula === undefined || celula === "") return "";
            return typeof celula === "number"
              ? `<c r="${ref}"><v>${celula}</v></c>`
              : `<c r="${ref}" s="1" t="s"><v>${indice(escaparXml(String(celula)))}</v></c>`;
          }).join("");
          return `<row r="${numero}">${celulas}</row>`;
        })
        .join("");
      xml = xml.replace("</sheetData>", `${novas}</sheetData>`);
    }
    saida[nome] = xml;
  }
  saida["xl/sharedStrings.xml"] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${textos.length}" uniqueCount="${textos.length}">` +
    textos.map((t) => `<si><t>${t}</t></si>`).join("") +
    "</sst>";
  saida["[Content_Types].xml"] = saida["[Content_Types].xml"]!.replace(
    "</Types>",
    '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
  );
  saida["xl/_rels/workbook.xml.rels"] = saida[
    "xl/_rels/workbook.xml.rels"
  ]!.replace(
    "</Relationships>",
    '<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
  );
  saida["docProps/app.xml"] =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application></Properties>';
  return zipComprimido(saida);
}

/** Coluna (0, 1, …) → letras (A, B, …). */
function letraDaColuna(indiceDaColuna: number): string {
  let n = indiceDaColuna + 1;
  let saida = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    saida = String.fromCharCode(65 + r) + saida;
    n = Math.floor((n - 1) / 26);
  }
  return saida;
}

describe("T220 — o modelo baixado, preenchido e salvo como no Excel", () => {
  async function lerPreenchida() {
    const bytes = await preencherComoOExcel(gerarModeloXlsx(), PREENCHIDAS);
    const lida = await lerPlanilhaXlsx(bytes);
    if ("erro" in lida) throw new Error(lida.erro);
    return lida;
  }

  it("a pasta salva tem textos compartilhados e entradas comprimidas — e as quatro abas", async () => {
    const bytes = await preencherComoOExcel(gerarModeloXlsx(), PREENCHIDAS);
    // Método 8 (DEFLATE) na primeira entrada local.
    expect(new DataView(bytes.buffer).getUint16(8, true)).toBe(8);
    expect(Object.keys(await lerAbasXlsx(bytes))).toEqual([
      ABA_COLABORADORES,
      ABA_INSTRUCOES,
      ABA_EXEMPLOS,
      ABA_LISTAS,
    ]);
  });

  it("lê só as linhas digitadas (a partir da 6), com números de volta a texto", async () => {
    const lida = await lerPreenchida();
    expect(lida.colunas).toEqual(COLUNAS_DO_MODELO);
    expect(lida.linhas.map((l) => l.numero)).toEqual([6, 7, 8]);
    expect(lida.linhas[0]!.valores).toMatchObject({
      cpf: "08000000806",
      data_nascimento: "15/05/1990",
      salario: "3500.50",
      jornada_semanal_horas: "44",
      numero: "100",
      cep: "01001000",
    });
  });

  it("os corpos enviados são os da fixture que a API admite e compara com a ficha", async () => {
    const conferidas = conferirPlanilha(
      await lerPreenchida(),
      REFERENCIAS_DA_FICHA,
      "2026-11-30",
    );
    expect(conferidas[0]!.erros).toEqual([]);
    expect(conferidas[1]!.erros).toEqual([]);
    const corpos = conferidas
      .filter((c) => c.admissao !== null)
      .map((c) => montarAdmissao(c.admissao!, "@empresa"));
    expect(corpos).toEqual(FIXTURE.admissoes);
  });

  it("a linha com erro diz linha, campo e motivo, e não vira admissão", async () => {
    const conferidas = conferirPlanilha(
      await lerPreenchida(),
      REFERENCIAS_DA_FICHA,
      "2026-11-30",
    );
    const comErro = conferidas[2]!;
    expect(comErro.numero).toBe(8);
    expect(comErro.admissao).toBeNull();
    expect(comErro.erros).toEqual([
      { campo: "CPF", motivo: "não é um CPF válido (confira os 11 dígitos)" },
      {
        campo: "UF",
        motivo: "use a sigla de um estado brasileiro (por exemplo, SP)",
      },
    ]);
    expect(JSON.stringify(comErro.erros)).not.toMatch(/700\.000|XX/);
  });

  it("gerado pela própria biblioteca (sem passar pelo Excel), chega aos mesmos corpos", async () => {
    const colaboradores = (await lerAbasXlsx(gerarModeloXlsx()))[
      ABA_COLABORADORES
    ]!.slice(0, LINHA_DO_CABECALHO);
    const bytes = montarXlsx(
      [
        {
          nome: ABA_COLABORADORES,
          linhas: [
            ...colaboradores,
            ...PREENCHIDAS.slice(0, 2).map((valores) =>
              COLUNAS_DO_MODELO.map((coluna) => valores[coluna] ?? ""),
            ),
          ],
        },
      ],
      { textosCompartilhados: true },
    );
    const lida = await lerPlanilhaXlsx(bytes);
    if ("erro" in lida) throw new Error(lida.erro);
    const corpos = conferirPlanilha(lida, REFERENCIAS_DA_FICHA, "2026-11-30")
      .filter((c) => c.admissao !== null)
      .map((c) => montarAdmissao(c.admissao!, "@empresa"));
    expect(corpos).toEqual(FIXTURE.admissoes);
  });
});

describe("T220 — recusas do layout em blocos", () => {
  async function topo(): Promise<string[][]> {
    return (await lerAbasXlsx(gerarModeloXlsx()))[ABA_COLABORADORES]!.slice(
      0,
      LINHA_DO_CABECALHO,
    );
  }
  const PESSOA = COLUNAS_DO_MODELO.map(
    (coluna) =>
      (
        ({
          nome: "Pessoa Sintética Um",
          cpf: "600.000.006-55",
          data_nascimento: "15/05/1990",
          tipo_vinculo: "CLT",
          data_admissao: "01/12/2026",
          departamento_codigo: "ADM",
          cargo_codigo: "ANALISTA",
          salario: "1.621,00",
        }) as Partial<Record<Coluna, string>>
      )[coluna] ?? "",
  );

  it("título de coluna alterado recusa o arquivo inteiro", async () => {
    const linhas = await topo();
    linhas[4] = [...linhas[4]!];
    linhas[4][1] = "Documento";
    expect(await erroDe(pasta([...linhas, PESSOA]))).toMatch(
      /cabeçalho da aba Colaboradores foi alterado/,
    );
  });

  it("coluna a mais depois dos títulos recusa o arquivo inteiro", async () => {
    const linhas = await topo();
    linhas[4] = [...linhas[4]!, "CNPJ da empresa"];
    expect(await erroDe(pasta([...linhas, [...PESSOA, "x"]]))).toMatch(
      /colunas fora do modelo/,
    );
  });

  it(`conteúdo depois da última coluna (${COLUNAS_DO_MODELO.length}ª) recusa o arquivo inteiro`, async () => {
    expect(
      await erroDe(pasta([...(await topo()), [...PESSOA, "sobra"]])),
    ).toMatch(new RegExp(`fora das ${COLUNAS_DO_MODELO.length} colunas`));
  });

  it("sem as linhas de título acima (títulos na linha 1), os títulos continuam valendo", async () => {
    const linhas = await topo();
    const lida = await lerPlanilhaXlsx(pasta([linhas[4]!, PESSOA]));
    if ("erro" in lida) throw new Error(lida.erro);
    expect(lida.linhas.map((l) => l.numero)).toEqual([2]);
    expect(conferirPlanilha(lida, REFERENCIAS, "2026-11-18")[0]!.erros).toEqual(
      [],
    );
  });

  it("fórmula numa célula do layout em blocos recusa o arquivo", async () => {
    const linha: CelulaXlsx[] = [...PESSOA];
    linha[2] = { formula: "DATE(1990,5,15)", valor: 33008 };
    expect(await erroDe(pasta([...(await topo()), linha]))).toMatch(
      /fórmula na linha 6/,
    );
  });
});
