import {
  aniversariosDoInicio,
  proximosAniversariantes,
} from "./aniversariantes";

describe("T224 — aniversariantes do Portal (RH)", () => {
  const pessoas = [
    { colaboradorId: "a", nome: "Ana", mesDia: "01-10" },
    { colaboradorId: "b", nome: "Bia", mesDia: "12-10" },
    { colaboradorId: "c", nome: "Caio", mesDia: "12-02" },
    { colaboradorId: "d", nome: "Duda", mesDia: "11-30" },
    { colaboradorId: "e", nome: "Edu", mesDia: "12-31" },
    { colaboradorId: "f", nome: "Fábio", mesDia: "12-10" },
  ];

  it("a partir de hoje, virando o ano; empate pelo nome; limite", () => {
    expect(
      proximosAniversariantes(pessoas, "2026-12-02", 5).map((p) => p.nome),
    ).toEqual(["Caio", "Bia", "Fábio", "Edu", "Ana"]);
  });

  it("só dia e mês: nunca o ano", () => {
    const r = proximosAniversariantes(pessoas, "2026-12-02", 1);
    expect(r).toEqual([{ colaboradorId: "c", nome: "Caio", mesDia: "12-02" }]);
    expect(JSON.stringify(r)).not.toMatch(/\d{4}/);
  });
});

describe("T225 (C-01) — aniversários no Início do Portal", () => {
  const pessoas = [
    { colaboradorId: "a", nome: "Ana", mesDia: "12-03" },
    { colaboradorId: "b", nome: "Bia", mesDia: "12-10" },
    { colaboradorId: "c", nome: "Caio", mesDia: "12-20" },
    { colaboradorId: "d", nome: "Duda", mesDia: "12-28" },
    { colaboradorId: "e", nome: "Edu", mesDia: "12-30" },
    { colaboradorId: "f", nome: "Fábio", mesDia: "01-15" },
  ];

  it("só os próximos 30 dias, até 4, com o ano certo e quem é a pessoa", () => {
    const r = aniversariosDoInicio(pessoas, "2026-12-03", "b");
    expect(r).toEqual([
      { nome: "Ana", dia: "2026-12-03", voce: false },
      { nome: "Bia", dia: "2026-12-10", voce: true },
      { nome: "Caio", dia: "2026-12-20", voce: false },
      { nome: "Duda", dia: "2026-12-28", voce: false },
    ]);
  });

  it("vira o ano e corta no dia 30", () => {
    expect(
      aniversariosDoInicio(pessoas, "2026-12-20", "x").map((p) => p.dia),
    ).toEqual(["2026-12-20", "2026-12-28", "2026-12-30", "2027-01-15"]);
    expect(aniversariosDoInicio(pessoas, "2026-12-31", "x")).toEqual([
      { nome: "Fábio", dia: "2027-01-15", voce: false },
    ]);
    expect(aniversariosDoInicio(pessoas, "2026-11-02", "x")).toEqual([]);
  });
});

describe("T234 — 29/02 no Início do Portal", () => {
  it("em ano não bissexto, cai em 28/02", () => {
    expect(
      aniversariosDoInicio(
        [{ colaboradorId: "c1", nome: "Lia", mesDia: "02-29" }],
        "2027-02-10",
        "x",
      ),
    ).toEqual([{ nome: "Lia", dia: "2027-02-28", voce: false }]);
  });
});
