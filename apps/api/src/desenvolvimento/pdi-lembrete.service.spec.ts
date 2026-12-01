import { destinatariosDoLembrete } from "./pdi-lembrete.service";

describe("T221 — R-10: quem recebe o lembrete do PDI", () => {
  const base = {
    colaboradorId: "c1",
    gestorResponsavelId: "g1",
    lembreteColaborador: true,
    lembreteGestor: true,
  };

  it("colaborador e gestor, pelas escolhas do PDI", () => {
    expect(destinatariosDoLembrete(base)).toEqual([
      { colaboradorId: "c1", papel: "colaborador" },
      { colaboradorId: "g1", papel: "gestor" },
    ]);
  });

  it("sem gestor, ou com a escolha desligada, ele não recebe", () => {
    expect(
      destinatariosDoLembrete({ ...base, gestorResponsavelId: null }),
    ).toEqual([{ colaboradorId: "c1", papel: "colaborador" }]);
    expect(destinatariosDoLembrete({ ...base, lembreteGestor: false })).toEqual(
      [{ colaboradorId: "c1", papel: "colaborador" }],
    );
    expect(
      destinatariosDoLembrete({ ...base, lembreteColaborador: false }),
    ).toEqual([{ colaboradorId: "g1", papel: "gestor" }]);
  });
});
