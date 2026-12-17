import {
  centavosPorDias,
  diasDeDescanso,
  diasDoDesconto,
  memoriaDasFaltas,
  memoriaDoDsr,
  type CalendarioDaPessoa,
} from "./desconto-das-faltas";
import { diaDaSemana } from "../escala/dia-do-padrao";

/** Segunda a sexta, com os feriados dados. 07/12/2026 é segunda. */
const calendario = (...feriados: string[]): CalendarioDaPessoa => ({
  trabalha: (d) => diaDaSemana(d) <= 5 && !feriados.includes(d),
  feriado: (d) => feriados.includes(d),
});
const falta = (inicio: string, fim = inicio, dsr = true, id = inicio) => ({
  id,
  inicio,
  fim,
  dsr,
});
const DEZ = ["2026-12-01", "2026-12-31"] as const;

describe("T258 — desconto das faltas", () => {
  it("um dia: a falta e o descanso da semana", () => {
    const d = diasDoDesconto(...DEZ, [falta("2026-12-09")], calendario());
    expect(d.dias).toEqual(["2026-12-09"]);
    expect(d.descansos).toEqual([
      { inicio: "2026-12-07", fim: "2026-12-13", feriados: [] },
    ]);
    expect(memoriaDasFaltas(d, "R$ 3.000,00", "R$ 100,00")).toBe(
      "Falta sem justificativa em 09/12: R$ 3.000,00 ÷ 30 × 1 dia = R$ 100,00.",
    );
    expect(memoriaDoDsr(d, "R$ 3.000,00", "R$ 100,00")).toBe(
      "Descanso da semana de 07/12 a 13/12: R$ 3.000,00 ÷ 30 × 1 dia = R$ 100,00.",
    );
  });

  it("duas faltas na semana perdem um descanso só; fim de semana não conta", () => {
    const d = diasDoDesconto(
      ...DEZ,
      [falta("2026-12-07"), falta("2026-12-10", "2026-12-14")],
      calendario(),
    );
    expect(d.dias).toEqual([
      "2026-12-07",
      "2026-12-10",
      "2026-12-11",
      "2026-12-14",
    ]);
    expect(d.descansos).toHaveLength(2);
    expect(d.porFalta.get("2026-12-10")).toBe(3);
  });

  it("o feriado da semana entra no descanso e não é dia de falta", () => {
    const d = diasDoDesconto(
      ...DEZ,
      [falta("2026-12-24", "2026-12-25")],
      calendario("2026-12-25"),
    );
    expect(d.dias).toEqual(["2026-12-24"]);
    expect(d.descansos[0]!.feriados).toEqual(["2026-12-25"]);
    expect(diasDeDescanso(d.descansos)).toBe(2);
    expect(memoriaDoDsr(d, "R$ 3.000,00", "R$ 200,00")).toContain(
      "com o feriado de 25/12: R$ 3.000,00 ÷ 30 × 2 dias",
    );
  });

  it("sem o descanso, só o dia", () => {
    const d = diasDoDesconto(
      ...DEZ,
      [falta("2026-12-09", "2026-12-09", false)],
      calendario(),
    );
    expect(d.dias).toHaveLength(1);
    expect(d.descansos).toEqual([]);
  });

  it("semana que cruza o mês: o descanso entra uma vez, no mês da 1ª falta", () => {
    // 30/11 é segunda; 01/12 é terça.
    const fs = [falta("2026-11-30", "2026-12-01")];
    const nov = diasDoDesconto("2026-11-01", "2026-11-30", fs, calendario());
    const dez = diasDoDesconto(...DEZ, fs, calendario());
    expect([nov.dias.length, nov.descansos.length]).toEqual([1, 1]);
    expect([dez.dias.length, dez.descansos.length]).toEqual([1, 0]);
  });

  it("÷ 30 com meio centavo para cima, sem passar do limite", () => {
    expect(centavosPorDias(300000, 2, 300000)).toBe(20000);
    expect(centavosPorDias(162100, 1, 162100)).toBe(5403);
    expect(centavosPorDias(100015, 1, 100015)).toBe(3334);
    expect(centavosPorDias(300000, 27, 100000)).toBe(100000);
    expect(centavosPorDias(300000, 2, -5)).toBe(0);
  });
});
