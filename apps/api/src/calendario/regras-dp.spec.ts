import {
  campanhasEntre,
  contarEmpregados,
  datasComemorativasEntre,
  obrigacoesDoDpEntre,
} from "./regras-dp";

describe("T234 — obrigações do DP, datas e campanhas (D10)", () => {
  it("mensais de dezembro/2026: dia 20 cai no domingo e vai para a sexta", () => {
    const o = obrigacoesDoDpEntre("2026-12-01", "2026-12-31", {
      empregados: 10,
    });
    const por = (codigo: string) =>
      o.filter((x) => x.id.startsWith(`${codigo}:`)).map((x) => x.data);
    expect(por("fgts_digital")).toEqual(["2026-12-18"]);
    expect(por("darf_dctfweb")).toEqual(["2026-12-18"]);
    expect(por("consignado_clt")).toEqual(["2026-12-18"]);
    expect(por("dctfweb_transmissao")).toEqual(["2026-12-31"]);
    expect(por("det_consulta")).toEqual(["2026-12-31"]);
    expect(por("decimo_terceiro_2")).toEqual(["2026-12-18"]);
    expect(por("decimo_terceiro_1")).toEqual([]);
    for (const x of o) {
      expect(x.titulo.length).toBeGreaterThan(0);
      expect(x.descricao.length).toBeGreaterThan(0);
      expect(x.detalhes.length).toBeGreaterThan(0);
    }
    expect(new Set(o.map((x) => x.id)).size).toBe(o.length);
    // Em ordem de data.
    const datas = o.map((x) => x.data);
    expect(datas).toEqual([...datas].sort());
  });

  it("anuais: adiantamento do 13º nas férias no último dia útil de janeiro", () => {
    const o = obrigacoesDoDpEntre("2027-01-01", "2027-01-31", {
      empregados: 10,
    });
    expect(
      o
        .filter((x) => x.id.startsWith("adiantamento_13_ferias:"))
        .map((x) => x.data),
    ).toEqual(["2027-01-29"]);
    expect(
      o.filter((x) => x.id.startsWith("fgts_digital:")).map((x) => x.data),
    ).toEqual(["2027-01-20"]);
  });

  it("T234 — o limiar de 100 conta só empregados (sem PJ, freelancer, estágio, temporário)", () => {
    const tipos = [
      "clt",
      "aprendiz",
      "part_time",
      "trainee",
      "pj",
      "freelancer",
      "estagio",
      "temporario",
      "outro_controlado",
    ] as const;
    expect(contarEmpregados(tipos.map((tipo) => ({ tipo })))).toBe(4);
  });

  it("transparência salarial só para 100 ou mais empregados (março e setembro)", () => {
    const sem = obrigacoesDoDpEntre("2026-01-01", "2026-12-31", {
      empregados: 99,
    });
    expect(sem.some((x) => x.id.startsWith("transparencia_salarial:"))).toBe(
      false,
    );
    const com = obrigacoesDoDpEntre("2026-01-01", "2026-12-31", {
      empregados: 100,
    });
    expect(
      com
        .filter((x) => x.id.startsWith("transparencia_salarial:"))
        .map((x) => x.data),
    ).toEqual(["2026-03-31", "2026-09-30"]);
  });

  it("13º: 1ª parcela em 30/11", () => {
    const o = obrigacoesDoDpEntre("2026-11-01", "2026-11-30", {
      empregados: 1,
    });
    expect(
      o.filter((x) => x.id.startsWith("decimo_terceiro_1:")).map((x) => x.data),
    ).toEqual(["2026-11-30"]);
  });

  it("datas comemorativas, com as móveis (Dia das Mães e dos Pais)", () => {
    const d = datasComemorativasEntre("2026-01-01", "2026-12-31");
    const datas = d.map((x) => x.data);
    expect(datas).toContain("2026-03-08");
    expect(datas).toContain("2026-05-10");
    expect(datas).toContain("2026-08-09");
    expect(datas).toEqual([...datas].sort());
    for (const x of d) {
      expect(x.titulo.length).toBeGreaterThan(0);
      expect(x.descricao.length).toBeGreaterThan(0);
    }
    expect(new Set(d.map((x) => x.id)).size).toBe(d.length);
    expect(
      datasComemorativasEntre("2026-03-09", "2026-03-31").map((x) => x.data),
    ).not.toContain("2026-03-08");
  });

  it("campanha de saúde de cada mês da janela", () => {
    const c = campanhasEntre("2026-11-25", "2027-01-05");
    expect(c.map((x) => x.mes)).toEqual([11, 12, 1]);
    expect(c[0]!.titulo).toMatch(/Novembro Azul/);
    expect(campanhasEntre("2026-12-01", "2026-12-31")).toHaveLength(1);
  });
});
