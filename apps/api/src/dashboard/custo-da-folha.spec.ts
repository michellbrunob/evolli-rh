import {
  calcularCustoDaFolha,
  type FolhaDoCusto,
  type LancamentoDoCusto,
  type PessoaDoCusto,
} from "./custo-da-folha";

/** T266 — o custo de pessoas pela folha fechada. Só dados sintéticos. */

const OPERACOES = { id: "d1", nome: "Operações" };
const VENDAS = { id: "d2", nome: "Vendas" };
const JURIDICO = { id: "d3", nome: "Jurídico" };

const l = (
  codigo: string,
  grupo: LancamentoDoCusto["grupo"],
  reais: number,
): LancamentoDoCusto => ({ codigo, grupo, centavos: Math.round(reais * 100) });

const SALARIO = (reais: number) => l("SALARIO_BASE", "ganhos", reais);
const FGTS = (reais: number) => l("FGTS", "empresa", reais);

function pessoa(
  lancamentos: readonly LancamentoDoCusto[],
  extra: Partial<PessoaDoCusto> = {},
): PessoaDoCusto {
  return {
    tipoVinculo: "clt",
    departamento: OPERACOES,
    beneficiosEmpresa: 0,
    lancamentos,
    ...extra,
  };
}

const folha = (
  mes: number,
  pessoas: readonly PessoaDoCusto[],
): FolhaDoCusto => ({ mes, pessoas });

const vezes = (n: number, p: () => PessoaDoCusto) =>
  Array.from({ length: n }, p);

describe("T266 — custo do mês", () => {
  it("sem folha fechada: nenhum mês e nenhum departamento", () => {
    expect(calcularCustoDaFolha([])).toEqual({
      meses: [],
      porDepartamento: null,
    });
  });

  it("salários, benefícios e encargos, em partes que somam o total", () => {
    const { meses } = calcularCustoDaFolha([
      folha(
        10,
        vezes(4, () =>
          pessoa(
            [
              SALARIO(2000),
              l("HORAS_EXTRAS", "adicionais", 100.1),
              l("BENEFICIO_ADICIONAL", "adicionais", 50),
              FGTS(168),
              l("INSS", "descontos", 180),
              l("BENEFICIO_DESCONTO", "descontos", 40),
              l("PENSAO", "descontos", 300),
            ],
            { beneficiosEmpresa: 35_000 },
          ),
        ),
      ),
    ]);
    const m = meses[0]!;
    expect(m.mes).toBe(10);
    expect(m.pessoas).toBe(4);
    // (2000 + 100,10) + (50 + 350) + 168 por pessoa.
    expect(m.total.valor).toBe(10_672.4);
    expect(m.porPessoa.valor).toBe(2668.1);
    expect(m.horasExtras.valor).toBe(400.4);
    expect(m.partes.map((p) => [p.id, p.valor])).toEqual([
      ["salarios", 8400.4],
      ["beneficios", 1600],
      ["encargos", 672],
    ]);
    expect(m.partes.reduce((s, p) => s + p.percentual, 0)).toBe(100);
    expect(m.semFgts).toBe(false);
    expect(m.semBeneficiosDaEmpresa).toBe(false);
  });

  it("faltas e DSR diminuem os salários; os outros descontos não", () => {
    const { meses } = calcularCustoDaFolha([
      folha(
        0,
        vezes(3, () =>
          pessoa([
            SALARIO(3000),
            l("AUSENCIA_FALTAS", "descontos", 100),
            l("AUSENCIA_DSR", "descontos", 100),
            l("FALTAS", "descontos", 10),
            l("IRRF", "descontos", 90),
            l("VALE_TRANSPORTE", "descontos", 180),
          ]),
        ),
      ),
    ]);
    expect(meses[0]!.total.valor).toBe(8370);
  });

  it("outra coluna de custo da empresa entra nos encargos; hora extra da empresa, nas horas extras", () => {
    const { meses } = calcularCustoDaFolha([
      folha(
        0,
        vezes(3, () =>
          pessoa([
            SALARIO(1000),
            FGTS(80),
            l("INSS_PATRONAL", "empresa", 200),
            l("HORA_EXTRA_100", "adicionais", 30),
            l("BONUS", "adicionais", 70),
          ]),
        ),
      ),
    ]);
    const m = meses[0]!;
    expect(m.partes.find((p) => p.id === "encargos")!.valor).toBe(840);
    expect(m.horasExtras.valor).toBe(90);
    expect(m.total.valor).toBe(4140);
  });

  it("avisa FGTS não lançado só para quem tem direito", () => {
    const semFgts = (tipoVinculo: string) =>
      calcularCustoDaFolha([
        folha(
          0,
          vezes(3, () => pessoa([SALARIO(1000)], { tipoVinculo })),
        ),
      ]).meses[0]!.semFgts;
    expect(semFgts("clt")).toBe(true);
    expect(semFgts("aprendiz")).toBe(true);
    expect(semFgts("estagio")).toBe(false);
    expect(semFgts("pj")).toBe(false);
  });

  it("folha fechada sem a parte da empresa gravada: soma o resto e avisa", () => {
    const m = calcularCustoDaFolha([
      folha(
        0,
        vezes(3, () =>
          pessoa([SALARIO(1000), FGTS(80)], { beneficiosEmpresa: null }),
        ),
      ),
    ]).meses[0]!;
    expect(m.semBeneficiosDaEmpresa).toBe(true);
    expect(m.total.valor).toBe(3240);
  });

  it("os meses saem em ordem", () => {
    const tres = () => vezes(3, () => pessoa([SALARIO(1000)]));
    expect(
      calcularCustoDaFolha([folha(4, tres()), folha(1, tres())]).meses.map(
        (m) => m.mes,
      ),
    ).toEqual([1, 4]);
  });
});

describe("T266 — sigilo", () => {
  it("menos de 3 pessoas na folha: sem número, com o motivo", () => {
    const r = calcularCustoDaFolha([
      folha(
        0,
        vezes(2, () => pessoa([SALARIO(4321), FGTS(345.68)])),
      ),
    ]);
    const m = r.meses[0]!;
    expect(m.total).toEqual({
      valor: null,
      motivo: "menos de 3 pessoas na folha do mês",
    });
    expect(m.porPessoa.valor).toBeNull();
    expect(m.horasExtras.valor).toBeNull();
    expect(m.partes).toEqual([]);
    expect(r.porDepartamento).toEqual({ itens: [], agrupados: null });
    expect(JSON.stringify(r)).not.toContain("8642");
  });

  it("parte de 1 ou 2 pessoas aparece somada a outra, nunca sozinha", () => {
    const r = calcularCustoDaFolha([
      folha(0, [
        pessoa([SALARIO(2000), FGTS(160)], { beneficiosEmpresa: 10_000 }),
        ...vezes(4, () =>
          pessoa([SALARIO(1000)], {
            tipoVinculo: "estagio",
            beneficiosEmpresa: 10_000,
          }),
        ),
      ]),
    ]);
    const m = r.meses[0]!;
    expect(m.total.valor).toBe(6660);
    expect(m.partes.map((p) => [p.id, p.rotulo, p.valor])).toEqual([
      ["salarios", "Salários", 6000],
      ["juntas", "Benefícios e encargos", 660],
    ]);
    expect(JSON.stringify(m.partes)).not.toContain("160");
  });

  it("sem outra parte para juntar além de salários: uma parte só", () => {
    const m = calcularCustoDaFolha([
      folha(0, [
        pessoa([SALARIO(2000), FGTS(160)]),
        ...vezes(3, () => pessoa([SALARIO(1000)], { tipoVinculo: "estagio" })),
      ]),
    ]).meses[0]!;
    expect(m.partes).toEqual([
      {
        id: "juntas",
        rotulo: "Salários e encargos",
        valor: 5160,
        percentual: 100,
      },
    ]);
  });

  it("hora extra de 1 ou 2 pessoas: sem número; de ninguém: zero", () => {
    const com = (n: number) =>
      calcularCustoDaFolha([
        folha(0, [
          ...vezes(n, () =>
            pessoa([SALARIO(1000), l("HORAS_EXTRAS", "adicionais", 77)]),
          ),
          ...vezes(4 - n, () => pessoa([SALARIO(1000)])),
        ]),
      ]).meses[0]!.horasExtras;
    expect(com(0)).toEqual({ valor: 0, motivo: null });
    expect(com(1)).toEqual({
      valor: null,
      motivo: "só 1 ou 2 pessoas com hora extra no mês",
    });
    expect(com(3).valor).toBe(231);
  });
});

describe("T266 — custo por departamento", () => {
  const de = (
    departamento: PessoaDoCusto["departamento"],
    n: number,
    reais: number,
  ) => vezes(n, () => pessoa([SALARIO(reais)], { departamento }));

  it("usa o último mês fechado, do maior custo para o menor", () => {
    const r = calcularCustoDaFolha([
      folha(5, [...de(OPERACOES, 4, 1000), ...de(VENDAS, 3, 5000)]),
      folha(2, de(JURIDICO, 5, 9000)),
    ]).porDepartamento!;
    expect(r.itens).toEqual([
      {
        rotulo: "Vendas",
        pessoas: 3,
        valor: 15_000,
        porPessoa: 5000,
        percentual: 79,
      },
      {
        rotulo: "Operações",
        pessoas: 4,
        valor: 4000,
        porPessoa: 1000,
        percentual: 21,
      },
    ]);
    expect(r.agrupados).toBeNull();
  });

  it("os pequenos ficam juntos, sem nome, com ao menos 3 pessoas", () => {
    const r = calcularCustoDaFolha([
      folha(0, [
        ...de(OPERACOES, 6, 1000),
        ...de({ id: "d4", nome: "TI" }, 4, 2000),
        ...de(VENDAS, 1, 7777),
        ...de(JURIDICO, 1, 8888),
      ]),
    ]).porDepartamento!;
    expect(r.itens.map((i) => i.rotulo)).toEqual(["Operações"]);
    expect(r.agrupados).toMatchObject({ grupos: 3, pessoas: 6, valor: 24_665 });
    const texto = JSON.stringify(r);
    for (const x of ["Vendas", "Jurídico", "7777", "8888", "16665"]) {
      expect(texto).not.toContain(x);
    }
  });

  it("sem departamento é um grupo como os outros, com o mesmo sigilo", () => {
    const grande = calcularCustoDaFolha([
      folha(0, [...de(OPERACOES, 3, 1000), ...de(null, 3, 500)]),
    ]).porDepartamento!;
    expect(grande.itens.map((i) => i.rotulo)).toEqual([
      "Operações",
      "Sem departamento",
    ]);
    const pequeno = calcularCustoDaFolha([
      folha(0, [...de(OPERACOES, 3, 1000), ...de(null, 1, 543.21)]),
    ]).porDepartamento!;
    expect(pequeno.itens).toEqual([]);
    expect(pequeno.agrupados).toMatchObject({ grupos: 2, pessoas: 4 });
    expect(pequeno.agrupados!.valor).toBe(3543.21);
  });
});
