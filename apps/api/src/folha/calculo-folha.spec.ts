import {
  AVISO_DO_CALCULO,
  memoriaDoInss,
  memoriaDoIrrf,
  calcularInss,
  calcularIrrf,
  divergente,
  salarioProporcional,
  tabelaDoInss,
  tabelaDoIrrf,
} from "./calculo-folha";

const T_INSS = tabelaDoInss("2026-01")!;
const T_IRRF = tabelaDoIrrf("2026-02")!;
const irrf = (bruto: number, inss: number, dependentes = 0, pensao = 0) =>
  calcularIrrf({ bruto, inss, dependentes, pensao }, T_IRRF);

describe("T258 (entrega 4) — cálculo de conferência de INSS e IRRF", () => {
  it("tabelas por vigência: 2026 existe; antes de 2026 e anos sem tabela, não", () => {
    expect(T_INSS.ano).toBe(2026);
    expect(tabelaDoInss("2025-12")).toBeNull();
    expect(tabelaDoInss("2028-01")).toBeNull();
    expect(tabelaDoIrrf("2026-12")?.ano).toBe(2026);
    // O IRRF vale até nova lei; o INSS muda todo janeiro.
    expect(tabelaDoIrrf("2027-01")?.ano).toBe(2026);
    expect(tabelaDoIrrf("2025-12")).toBeNull();
  });

  it("T262 — 2027 é tabela prevista: calcula e a memória diz que é previsão", () => {
    const t = tabelaDoInss("2027-01")!;
    expect(T_INSS.prevista).toBeUndefined();
    expect(t).toMatchObject({ ano: 2027, prevista: true });
    // 1ª faixa = mínimo pela regra; as demais = 2026 + 4,89% (INPC até nov.).
    expect(t.faixas.map((f) => f.ate)).toEqual([
      174300,
      ...T_INSS.faixas.slice(1).map((f) => Math.round(f.ate * 1.0489)),
    ]);
    expect(t.faixas.map((f) => f.aliquota)).toEqual(
      T_INSS.faixas.map((f) => f.aliquota),
    );
    const r = calcularInss(1000000, t);
    expect(r).toMatchObject({ centavos: 103577, noTeto: true });
    const m = memoriaDoInss(r, t, ["Salário base"]);
    expect(m[1]).toContain("Tabela prevista de 2027");
    expect(m.join(" ")).toContain("sai por portaria em janeiro");
    expect(m.at(-1)).toBe(AVISO_DO_CALCULO);
    expect(memoriaDoInss(r, T_INSS, []).join(" ")).not.toMatch(/previs/i);
  });

  it("INSS progressivo por faixa, arredondado uma vez no total; teto", () => {
    expect(calcularInss(0, T_INSS).centavos).toBe(0);
    expect(calcularInss(162100, T_INSS).centavos).toBe(12158);
    expect(calcularInss(300000, T_INSS).centavos).toBe(24860);
    expect(calcularInss(500000, T_INSS).centavos).toBe(50151);
    expect(calcularInss(600000, T_INSS).centavos).toBe(64151);
    expect(calcularInss(800000, T_INSS).centavos).toBe(92151);
    expect(calcularInss(1000000, T_INSS).centavos).toBe(98809);
    const f = calcularInss(300000, T_INSS).faixas;
    expect(f.map((x) => x.centavos)).toEqual([12158, 11537, 1166]);
  });

  it("IRRF: regime mais barato, redução da Lei 15.270 pelo bruto", () => {
    expect(irrf(300000, 24860)).toMatchObject({
      centavos: 0,
      regime: "simplificado",
    });
    expect(irrf(500000, 50151)).toMatchObject({
      centavos: 0,
      imposto: 31289,
      reducao: 31289,
    });
    expect(irrf(600000, 64151)).toMatchObject({
      centavos: 38510,
      regime: "deducoes",
      imposto: 56485,
      reducao: 17975,
    });
    expect(irrf(735000, calcularInss(735000, T_INSS).centavos)).toMatchObject({
      centavos: 88413,
      reducao: 0,
    });
    expect(irrf(800000, 92151).centavos).toBe(103785);
    expect(irrf(1000000, 98809).centavos).toBe(156955);
  });

  it("IRRF: isento pela faixa, dependentes e pensão reduzem a base", () => {
    expect(irrf(200000, 15779)).toMatchObject({ centavos: 0, imposto: 0 });
    const sem = irrf(1000000, 98809);
    const com = irrf(1000000, 98809, 2, 100000);
    expect(com.baseDeducoes).toBe(sem.baseDeducoes - 2 * 18959 - 100000);
    expect(com.centavos).toBeLessThan(sem.centavos);
  });

  it("proporcional de admissão no mês comercial de 30 dias", () => {
    expect(salarioProporcional(300000, 1)).toEqual({
      dias: 30,
      centavos: 300000,
    });
    expect(salarioProporcional(300000, 16)).toEqual({
      dias: 15,
      centavos: 150000,
    });
    expect(salarioProporcional(162100, 11)).toEqual({
      dias: 20,
      centavos: 108067,
    });
    expect(salarioProporcional(300000, 31)).toEqual({
      dias: 1,
      centavos: 10000,
    });
  });

  it("memória: tabela, regime, redução e o aviso de conferência", () => {
    const i = calcularInss(600000, T_INSS);
    const mi = memoriaDoInss(i, T_INSS, ["Salário base"]);
    expect(mi[0]).toBe("Base do INSS: R$ 6.000,00 (Salário base).");
    expect(mi).toContain("INSS: R$ 641,51.");
    const r = irrf(600000, i.centavos);
    const m = memoriaDoIrrf(r, T_IRRF, {
      inss: i.centavos,
      inssDigitado: false,
      dependentes: 0,
      pensao: 0,
      pagamento: "05/07/2026",
      colunas: ["Salário base"],
    });
    expect(m.join(" ")).toContain("Redução da Lei 15.270/2025");
    expect(m).toContain("IRRF: R$ 385,10.");
    expect(m.at(-1)).toBe(AVISO_DO_CALCULO);
  });

  it("divergência: acima de 5%, com tolerância de 5 centavos", () => {
    expect(divergente(10000, 10000)).toBe(false);
    expect(divergente(10500, 10000)).toBe(false);
    expect(divergente(10501, 10000)).toBe(true);
    expect(divergente(4, 0)).toBe(false);
    expect(divergente(500, 0)).toBe(true);
  });
});
