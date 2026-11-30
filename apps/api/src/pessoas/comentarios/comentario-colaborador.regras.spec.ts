import {
  iniciaisDoNome,
  permissoesNoComentario,
} from "./comentario-colaborador.service";

/** T219 — D2: só o autor edita; o autor e o RH excluem. */
describe("T219 — permissoesNoComentario", () => {
  it("autor (rh ou dp) edita e exclui o próprio", () => {
    for (const role of ["rh", "dp"]) {
      expect(permissoesNoComentario({ id: "a", role }, "a")).toEqual({
        doAutor: true,
        podeEditar: true,
        podeExcluir: true,
      });
    }
  });

  it("rh exclui o de outra pessoa, mas não edita", () => {
    expect(permissoesNoComentario({ id: "b", role: "rh" }, "a")).toEqual({
      doAutor: false,
      podeEditar: false,
      podeExcluir: true,
    });
  });

  it("dp não edita nem exclui o de outra pessoa", () => {
    expect(permissoesNoComentario({ id: "b", role: "dp" }, "a")).toEqual({
      doAutor: false,
      podeEditar: false,
      podeExcluir: false,
    });
  });
});

describe("T219 — iniciaisDoNome", () => {
  it("primeira e última palavra; e-mail usa a parte antes do @", () => {
    expect(iniciaisDoNome("Ana Maria Souza")).toBe("AS");
    expect(iniciaisDoNome("Bruno")).toBe("B");
    expect(iniciaisDoNome("rh.alfa@exemplo.test")).toBe("RA");
    expect(iniciaisDoNome("  ")).toBe("?");
  });
});
