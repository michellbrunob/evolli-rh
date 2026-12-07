import {
  anteciparParaDiaUtil,
  diaDaSemana,
  diaDaVoltaNoCalendario,
  ehDiaUtilNoCalendario,
  feriadosNacionaisEntre,
  pascoa,
  ultimoDiaDoMes,
  ultimoDiaUtilDoMes,
} from "./regras-datas";

describe("T234 — datas do calendário (regras puras)", () => {
  it("Páscoa pelo cálculo gregoriano", () => {
    expect(pascoa(2024)).toBe("2024-03-31");
    expect(pascoa(2025)).toBe("2025-04-20");
    expect(pascoa(2026)).toBe("2026-04-05");
    expect(pascoa(2027)).toBe("2027-03-28");
  });

  it("dia da semana (0 = domingo)", () => {
    expect(diaDaSemana("2026-12-06")).toBe(0);
    expect(diaDaSemana("2026-12-07")).toBe(1);
    expect(diaDaSemana("2026-12-05")).toBe(6);
  });

  it("feriados nacionais com os móveis da Páscoa (2026)", () => {
    const ano = feriadosNacionaisEntre("2026-01-01", "2026-12-31");
    const por = new Map(ano.map((f) => [f.data, f]));
    expect(por.get("2026-01-01")).toMatchObject({ tipo: "nacional" });
    expect(por.get("2026-04-03")).toMatchObject({
      nome: "Sexta-feira Santa",
      tipo: "nacional",
    });
    expect(por.get("2026-02-16")).toMatchObject({
      tipo: "ponto_facultativo_nacional",
    });
    expect(por.get("2026-02-17")).toMatchObject({
      tipo: "ponto_facultativo_nacional",
    });
    expect(por.get("2026-06-04")).toMatchObject({
      nome: "Corpus Christi",
      tipo: "ponto_facultativo_nacional",
    });
    expect(por.get("2026-11-20")).toMatchObject({ tipo: "nacional" });
    expect(por.get("2026-12-25")).toMatchObject({ tipo: "nacional" });
    // Em ordem e sem repetição.
    const datas = ano.map((f) => f.data);
    expect(datas).toEqual([...new Set(datas)].sort());
    expect(ano).toHaveLength(13);
  });

  it("feriados só dentro da janela, atravessando o ano", () => {
    const f = feriadosNacionaisEntre("2026-12-20", "2027-01-05");
    expect(f.map((x) => x.data)).toEqual(["2026-12-25", "2027-01-01"]);
  });

  it("dia útil: segunda a sexta, sem feriado nem ponto facultativo nacional", () => {
    expect(ehDiaUtilNoCalendario("2026-12-07")).toBe(true);
    expect(ehDiaUtilNoCalendario("2026-12-05")).toBe(false);
    expect(ehDiaUtilNoCalendario("2026-12-06")).toBe(false);
    expect(ehDiaUtilNoCalendario("2026-04-03")).toBe(false);
    expect(ehDiaUtilNoCalendario("2026-02-17")).toBe(false);
    expect(ehDiaUtilNoCalendario("2026-06-04")).toBe(false);
  });

  it("antecipa para o dia útil anterior", () => {
    expect(anteciparParaDiaUtil("2026-11-30")).toBe("2026-11-30");
    expect(anteciparParaDiaUtil("2026-12-20")).toBe("2026-12-18");
    expect(anteciparParaDiaUtil("2026-06-20")).toBe("2026-06-19");
    expect(anteciparParaDiaUtil("2026-04-03")).toBe("2026-04-02");
    // Domingo depois de Corpus Christi? Não: o próprio feriado vai para a véspera.
    expect(anteciparParaDiaUtil("2026-06-04")).toBe("2026-06-03");
  });

  it("último dia do mês e último dia útil", () => {
    expect(ultimoDiaDoMes(2026, 2)).toBe("2026-02-28");
    expect(ultimoDiaDoMes(2028, 2)).toBe("2028-02-29");
    expect(ultimoDiaUtilDoMes(2026, 1)).toBe("2026-01-30");
    expect(ultimoDiaUtilDoMes(2026, 5)).toBe("2026-05-29");
    expect(ultimoDiaUtilDoMes(2026, 12)).toBe("2026-12-31");
  });

  it("dia da volta da ausência pula fim de semana e feriados (também os locais)", () => {
    expect(diaDaVoltaNoCalendario("2026-12-04")).toBe("2026-12-07");
    expect(diaDaVoltaNoCalendario("2026-04-02")).toBe("2026-04-06");
    expect(diaDaVoltaNoCalendario("2026-12-07", ["2026-12-08"])).toBe(
      "2026-12-09",
    );
  });
});
