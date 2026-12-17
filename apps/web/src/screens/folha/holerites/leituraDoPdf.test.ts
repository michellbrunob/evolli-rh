import { describe, expect, it } from "vitest";
import type { CadastroParaLeitura } from "../../../api/holeritesClient";
import {
  type PaginaDoPdf,
  desencontroDoEnvio,
  separarHolerites,
  tipoDasLinhas,
} from "./leituraDoPdf";
import {
  competenciaDasLinhas,
  cpfConfere,
  linhasDe,
  totaisDasLinhas,
  valorEm,
} from "./linhasDaPagina";

/** Dados sintéticos: CPFs de teste, com dígito certo. */
const ANA = "11111111-1111-4111-8111-111111111111";
const BIA = "22222222-2222-4222-8222-222222222222";
const CAIO = "33333333-3333-4333-8333-333333333333";
const DEA = "44444444-4444-4444-8444-444444444444";
const cadastro: CadastroParaLeitura = {
  competencia: "2026-12",
  cnpj: "11222333000181",
  pessoas: [
    {
      colaboradorId: ANA,
      nome: "Ana Teste da Silva",
      cpf: "52998224725",
      matriculas: ["00015"],
      naFolha: true,
    },
    {
      colaboradorId: BIA,
      nome: "Bia Exemplo Souza",
      cpf: "11144477735",
      matriculas: ["22"],
      naFolha: true,
    },
    {
      colaboradorId: CAIO,
      nome: "Caio Amostra",
      cpf: null,
      matriculas: ["37"],
      naFolha: true,
    },
    {
      colaboradorId: DEA,
      nome: "Dea Amostra Lima",
      cpf: null,
      matriculas: [],
      naFolha: false,
    },
  ],
};

type T = readonly [texto: string, x: number, y: number];
const pagina = (
  numero: number,
  textos: readonly T[],
  extra: Partial<PaginaDoPdf> = {},
): PaginaDoPdf => ({
  numero,
  largura: 595,
  altura: 842,
  temImagem: false,
  itens: textos.map(([texto, x, y]) => ({
    texto,
    x,
    y,
    largura: texto.length * 5,
    altura: 10,
  })),
  ...extra,
});

/** Um recibo mensal comum, com o quadro de totais embaixo. */
const recibo = (
  p: { nome: string; doc?: string; mat?: string; liquido?: string },
  y = 0,
  x = 0,
  mes = "Dezembro de 2026",
): T[] => [
  ["EMPRESA DE TESTE LTDA", 40 + x, 30 + y],
  ["CNPJ: 11.222.333/0001-81", 40 + x, 44 + y],
  ["Recibo de Pagamento de Salário", 40 + x, 60 + y],
  [mes, 180 + x, 44 + y],
  ["Código", 40 + x, 80 + y],
  ["Nome do Funcionário", 90 + x, 80 + y],
  [p.mat ?? "", 40 + x, 94 + y],
  [p.nome, 90 + x, 94 + y],
  [p.doc ?? "", 40 + x, 110 + y],
  ["Salário base", 40 + x, 130 + y],
  ["3.000,00", 200 + x, 130 + y],
  ["INSS", 40 + x, 144 + y],
  ["258,82", 250 + x, 144 + y],
  ["Total de Vencimentos", 100 + x, 170 + y],
  ["Total de Descontos", 210 + x, 170 + y],
  ["3.000,00", 130 + x, 184 + y],
  ["258,82", 240 + x, 184 + y],
  ["Valor Líquido", 100 + x, 204 + y],
  [p.liquido ?? "2.741,18", 220 + x, 204 + y],
];
const cpfAna = "CPF: 529.982.247-25";
const cpfBia = "CPF: 111.444.777-35";
const ler = (...paginas: PaginaDoPdf[]) =>
  separarHolerites([paginas], cadastro, "mensal");

describe("T258 — leitura do PDF de holerites", () => {
  it("lê valores, totais, competência e tipo do recibo", () => {
    const linhas = linhasDe(
      pagina(1, recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna })).itens,
    );
    expect(totaisDasLinhas(linhas)).toEqual({
      proventos: 300000,
      descontos: 25882,
      liquido: 274118,
    });
    expect(competenciaDasLinhas(linhas)).toBe("2026-12");
    expect(tipoDasLinhas(linhas)).toBe("mensal");
    expect(valorEm("Líquido R$ -1.234,56")).toBe(-123456);
    expect(valorEm("05/12/2026")).toBeNull();
    expect(cpfConfere("52998224725")).toBe(true);
    expect(cpfConfere("52998224724")).toBe(false);
    expect(cpfConfere("11111111111")).toBe(false);
  });

  it("um holerite por pessoa: CPF, matrícula colada ao nome e nome", () => {
    const { holerites } = ler(
      pagina(1, recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna })),
      pagina(2, recibo({ nome: "CAIO AMOSTRA", mat: "000037" })),
      pagina(3, recibo({ nome: "DEA AMOSTRA LIMA" })),
    );
    expect(
      holerites.map((h) => [
        h.colaboradorId,
        h.leitura.via,
        [...h.leitura.avisos],
      ]),
    ).toEqual([
      [ANA, "cpf", []],
      [CAIO, "matricula", []],
      [DEA, "nome", ["identificado_pelo_nome"]],
    ]);
    expect(holerites[0]!.leitura.cpfMascarado).toBe("***.982.247-**");
    expect(JSON.stringify(holerites)).not.toContain("52998224725");
  });

  it("matrícula com letras e hífens ao lado do nome também identifica", () => {
    const comLetras: CadastroParaLeitura = {
      ...cadastro,
      pessoas: cadastro.pessoas.map((p) =>
        p.colaboradorId === DEA ? { ...p, matriculas: ["FL-A-022"] } : p,
      ),
    };
    const via = (mat: string) =>
      separarHolerites(
        [[pagina(1, recibo({ nome: "DEA AMOSTRA LIMA", mat }))]],
        comLetras,
        "mensal",
      ).holerites[0]!.leitura.via;
    expect(via("FL-A-022")).toBe("matricula");
    expect(via("FL-A-023")).toBe("nome");
  });

  it("CPF de dependente, de PIS e número corrido sem rótulo não contam", () => {
    const { holerites } = ler(
      pagina(1, [
        ...recibo({ nome: "SEM CADASTRO" }),
        ["Dependente Filho CPF 390.533.447-05", 40, 240],
        ["PIS 390.533.447-05", 40, 260],
        ["Conta 39053344705", 40, 280],
      ]),
    );
    expect(holerites[0]!.colaboradorId).toBeNull();
    expect(holerites[0]!.leitura.motivoSemDono).toBe("sem_cpf");
  });

  it("CPF que não é da empresa fica sem dono, com o nome como sugestão", () => {
    const { holerites } = ler(
      pagina(
        1,
        recibo({ nome: "BIA EXEMPLO SOUZA", doc: "CPF: 390.533.447-05" }),
      ),
    );
    expect(holerites[0]).toMatchObject({
      colaboradorId: null,
      leitura: {
        motivoSemDono: "cpf_fora_da_empresa",
        sugestoes: [BIA],
        cpfMascarado: "***.533.447-**",
      },
    });
  });

  it("matrícula de uma pessoa e nome de outra: conflito, sem adivinhar", () => {
    const { holerites } = ler(
      pagina(1, [
        ...recibo({ nome: "BIA EXEMPLO SOUZA" }),
        ["Matrícula: 37", 40, 240],
      ]),
    );
    expect(holerites[0]!.colaboradorId).toBeNull();
    expect(holerites[0]!.leitura.motivoSemDono).toBe("matricula_em_conflito");
  });

  it("páginas seguidas da mesma pessoa viram um PDF; a continuação avisa", () => {
    const semTotal = recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }).slice(
      0,
      13,
    );
    const { holerites } = ler(
      pagina(1, semTotal),
      pagina(2, [
        ["Continuação - página 2", 40, 40],
        ["Valor Líquido", 100, 60],
        ["2.741,18", 220, 60],
      ]),
      pagina(3, recibo({ nome: "BIA EXEMPLO SOUZA", doc: cpfBia })),
    );
    expect(holerites.map((h) => h.partes.map((p) => p.pagina))).toEqual([
      [1, 2],
      [3],
    ]);
    expect(holerites[0]!.leitura).toMatchObject({
      liquido: 274118,
      avisos: ["continuacao_provavel"],
    });
  });

  it("2ª via idêntica não se repete; outra parte da pessoa se junta com aviso", () => {
    const ana = recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna });
    const { holerites, repetidas } = ler(
      pagina(1, ana),
      pagina(2, ana),
      pagina(3, recibo({ nome: "BIA EXEMPLO SOUZA", doc: cpfBia })),
      pagina(4, [...ana, ["Complemento de dezembro", 40, 300]]),
    );
    expect(repetidas).toBe(1);
    expect(holerites).toHaveLength(2);
    expect(holerites[0]!.partes.map((p) => p.pagina)).toEqual([1, 4]);
    expect(holerites[0]!.leitura.avisos).toContain("pessoa_em_dois_grupos");
  });

  it("duas pessoas na página: recorta em faixas e lado a lado", () => {
    const faixas = ler(
      pagina(1, [
        ...recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }),
        ...recibo({ nome: "BIA EXEMPLO SOUZA", doc: cpfBia }, 400),
      ]),
    ).holerites;
    expect(faixas.map((h) => h.colaboradorId)).toEqual([ANA, BIA]);
    expect(faixas[0]!.leitura.avisos).toContain("recorte_da_pagina");
    const corte = faixas[0]!.partes[0]!.recorte!.y1;
    expect(corte).toBeGreaterThan(204);
    expect(corte).toBeLessThan(430);
    expect(faixas[1]!.partes[0]!.recorte!.y0).toBe(corte);

    const lado = ler(
      pagina(
        1,
        [
          ...recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }),
          ...recibo({ nome: "BIA EXEMPLO SOUZA", doc: cpfBia }, 0, 420),
        ],
        { largura: 842, altura: 595 },
      ),
    ).holerites;
    expect(lado.map((h) => h.colaboradorId)).toEqual([ANA, BIA]);
    expect(lado[0]!.partes[0]!.recorte!.x1).toBeLessThan(460);
  });

  it("as duas vias da mesma pessoa na página não são recortadas", () => {
    const { holerites } = ler(
      pagina(1, [
        ...recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }),
        ...recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }, 400),
      ]),
    );
    expect(holerites).toHaveLength(1);
    expect(holerites[0]!.partes[0]!.recorte).toBeNull();
  });

  it("o segundo recibo de quem não tem CPF nunca vai no PDF do primeiro", () => {
    const ana = recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna });
    const segundo = (p: Parameters<typeof recibo>[0]) =>
      ler(pagina(1, [...ana, ...recibo(p, 400)])).holerites.map((h) => [
        h.colaboradorId,
        h.partes[0]!.recorte !== null,
      ]);
    // Só o nome, mesmo com o líquido igual.
    expect(segundo({ nome: "DEA AMOSTRA LIMA" })).toEqual([
      [ANA, true],
      [DEA, true],
    ]);
    // CPF de fora da empresa e pessoa sem cadastro nenhum: sem dono.
    expect(
      segundo({ nome: "SEM CADASTRO", doc: "CPF: 390.533.447-05" }),
    ).toEqual([
      [ANA, true],
      [null, true],
    ]);
    expect(segundo({ nome: "SEM CADASTRO", liquido: "1.999,99" })).toEqual([
      [ANA, true],
      [null, true],
    ]);
  });

  it("dois recibos sem corte seguro: a página inteira fica sem dono", () => {
    const { holerites } = ler(
      pagina(1, [
        ...recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }),
        ["DEA AMOSTRA LIMA", 40, 400],
        ["Valor Líquido", 100, 440],
        ["1.500,00", 220, 440],
      ]),
    );
    expect(holerites).toHaveLength(1);
    expect(holerites[0]).toMatchObject({
      colaboradorId: null,
      leitura: {
        motivoSemDono: "varias_pessoas_na_pagina",
        sugestoes: [ANA, DEA],
      },
    });
  });

  it("três recibos e só dois identificados: ninguém leva o terceiro", () => {
    const { holerites } = ler(
      pagina(1, [
        ...recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }),
        ...recibo({ nome: "SEM CADASTRO", liquido: "1.999,99" }, 260),
        ...recibo({ nome: "BIA EXEMPLO SOUZA", doc: cpfBia }, 520),
      ]),
    );
    for (const h of holerites)
      if (h.colaboradorId) expect(h.partes[0]!.recorte).not.toBeNull();
      else expect(h.leitura.motivoSemDono).toBeTruthy();
    expect(holerites.every((h) => h.leitura.liquido !== null)).toBe(true);
    expect(
      holerites.filter((h) => h.colaboradorId === null).length,
    ).toBeGreaterThan(0);
  });

  it("um recibo com dois líquidos continua com a dona", () => {
    const { holerites } = ler(
      pagina(1, [
        ...recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }),
        ["Líquido do 13º", 100, 230],
        ["500,00", 220, 230],
      ]),
    );
    expect(holerites.map((h) => h.colaboradorId)).toEqual([ANA]);
  });

  it("resumo da folha é listagem; escaneada fica sem texto; em branco some", () => {
    const { holerites } = ler(
      pagina(1, [
        ["Resumo da folha", 40, 40],
        ["ANA TESTE DA SILVA 529.982.247-25", 40, 60],
        ["BIA EXEMPLO SOUZA 111.444.777-35", 40, 74],
      ]),
      pagina(2, [], { temImagem: true }),
      pagina(3, []),
    );
    expect(holerites.map((h) => h.leitura.motivoSemDono)).toEqual([
      "listagem",
      "sem_texto",
    ]);
  });

  it("CPF do escritório em todas as páginas é ignorado", () => {
    const rodape: T = ["Escritório CPF 390.533.447-05", 40, 800];
    const { holerites } = ler(
      pagina(1, [
        ...recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }),
        rodape,
      ]),
      pagina(2, [
        ...recibo({ nome: "BIA EXEMPLO SOUZA", doc: cpfBia }),
        rodape,
      ]),
      pagina(3, [...recibo({ nome: "CAIO AMOSTRA", mat: "37" }), rodape]),
      pagina(4, [...recibo({ nome: "DEA AMOSTRA LIMA" }), rodape]),
    );
    expect(holerites.map((h) => h.colaboradorId)).toEqual([
      ANA,
      BIA,
      CAIO,
      DEA,
    ]);
  });

  it("avisa outro mês, outra empresa e outro tipo antes de enviar", () => {
    const de = (mes: string, extra: T[] = []) =>
      pagina(1, [
        ...recibo({ nome: "ANA TESTE DA SILVA", doc: cpfAna }, 0, 0, mes),
        ...extra,
      ]);
    expect(
      desencontroDoEnvio(ler(de("Novembro/2026")).holerites),
    ).toMatchObject({ competencia: "2026-11", outroCnpj: false, tipo: null });
    expect(desencontroDoEnvio(ler(de("12/2026")).holerites).competencia).toBe(
      null,
    );
    const outra = pagina(1, [
      ["CNPJ 99.888.777/0001-00", 40, 20],
      ["CNPJ 12.345.678/0001-95", 300, 20],
      ["Recibo de Férias", 40, 60],
      [cpfAna, 40, 80],
      ["Dezembro de 2026", 40, 100],
    ]);
    expect(desencontroDoEnvio(ler(outra).holerites)).toEqual({
      competencia: null,
      outroCnpj: true,
      tipo: "ferias",
    });
  });
});
