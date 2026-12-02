import { proximosAniversariantes } from "./aniversariantes";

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
