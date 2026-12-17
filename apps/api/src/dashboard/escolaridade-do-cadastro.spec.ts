import { escolaridadeDoCadastro } from "./escolaridade-do-cadastro";

const FIM = "2026-12-17";
const f = (tipo: string, conclusao: string | null = null) => ({
  tipo,
  inicio: null,
  conclusao,
});

describe("T264 — escolaridade pelas formações da ficha", () => {
  it("graduação concluída é superior completo; em andamento, incompleto", () => {
    expect(
      escolaridadeDoCadastro([f("graduacao", "2020-12-10")], null, FIM),
    ).toBe("Superior completo");
    expect(escolaridadeDoCadastro([f("graduacao")], null, FIM)).toBe(
      "Superior incompleto",
    );
    // Tecnólogo é curso superior; conclusão futura ainda é "em andamento".
    expect(
      escolaridadeDoCadastro([f("tecnologo", "2027-06-30")], null, FIM),
    ).toBe("Superior incompleto");
  });

  it("vale o maior grau, e a pós em andamento já prova o superior", () => {
    expect(
      escolaridadeDoCadastro(
        [f("ensino_medio", "2010-12-01"), f("mba", "2022-01-01")],
        null,
        FIM,
      ),
    ).toBe("Pós-graduação");
    expect(escolaridadeDoCadastro([f("pos")], null, FIM)).toBe(
      "Superior completo",
    );
  });

  it("curso livre, certificação e outro não são grau de instrução", () => {
    expect(
      escolaridadeDoCadastro(
        [f("curso_livre", "2020-01-01"), f("certificacao"), f("outro")],
        null,
        FIM,
      ),
    ).toBeNull();
  });

  it("formação que começa depois do período não conta nele", () => {
    expect(
      escolaridadeDoCadastro(
        [{ tipo: "graduacao", inicio: "2027-02-01", conclusao: null }],
        null,
        FIM,
      ),
    ).toBeNull();
  });

  it("sem formação, vale o texto do cadastro antigo", () => {
    expect(escolaridadeDoCadastro([], " Ensino médio ", FIM)).toBe(
      "Ensino médio",
    );
    expect(escolaridadeDoCadastro([], "  ", FIM)).toBeNull();
  });
});
