import {
  CamposDoRoadmapRecusados,
  LIMITE_DA_DESCRICAO,
  LIMITE_DA_SUGESTAO,
  LIMITE_DO_TITULO,
  SITUACOES_DO_QUADRO,
  SITUACOES_DO_ROADMAP,
  conferirRevisao,
  conferirSugestao,
  estaNoQuadro,
} from "./regras-roadmap";

/** T241 — regras puras do Roadmap (docs/decisions/t241-roadmap.md). */

function recusa(f: () => unknown): Readonly<Record<string, string>> {
  try {
    f();
  } catch (e) {
    if (e instanceof CamposDoRoadmapRecusados) return e.campos;
    throw e;
  }
  throw new Error("esperava recusa");
}

describe("Roadmap — situações (R-212, R-216, D4)", () => {
  it("quadro com quatro colunas, nesta ordem", () => {
    expect(SITUACOES_DO_QUADRO).toEqual([
      "ideias",
      "planejado",
      "em_desenvolvimento",
      "entregue",
    ]);
  });

  it("todas as situações da revisão", () => {
    expect(SITUACOES_DO_ROADMAP).toEqual([
      "pendente",
      "ideias",
      "planejado",
      "em_desenvolvimento",
      "entregue",
      "recusado",
    ]);
  });

  it("pendente e recusado ficam fora do quadro", () => {
    expect(estaNoQuadro("pendente")).toBe(false);
    expect(estaNoQuadro("recusado")).toBe(false);
    for (const s of SITUACOES_DO_QUADRO) expect(estaNoQuadro(s)).toBe(true);
  });
});

describe("Roadmap — sugestão (R-215)", () => {
  it("limites", () => {
    expect(LIMITE_DA_SUGESTAO).toBe(500);
    expect(LIMITE_DO_TITULO).toBe(100);
    expect(LIMITE_DA_DESCRICAO).toBe(140);
  });

  it("título = primeiros 100 caracteres, em uma linha", () => {
    const texto = `  ${"a".repeat(60)}\n\n${"b".repeat(80)}  `;
    const s = conferirSugestao({ texto });
    expect(s.texto).toBe(texto.trim());
    expect(s.titulo).toHaveLength(100);
    expect(s.titulo).not.toMatch(/\n/);
    expect(s.titulo.startsWith(`${"a".repeat(60)} b`)).toBe(true);
  });

  it("texto curto vira o título inteiro", () => {
    expect(conferirSugestao({ texto: "Exportar folha em PDF" })).toEqual({
      texto: "Exportar folha em PDF",
      titulo: "Exportar folha em PDF",
      descricao: null,
    });
  });

  it("descrição nasce no limite de 140: inteira até 140, cortada na palavra acima", () => {
    const ate140 = `${"palavra ".repeat(17)}fim`; // 139
    expect(conferirSugestao({ texto: ate140 }).descricao).toBe(ate140);
    const longo = "palavra ".repeat(60).trim(); // 479
    const d = conferirSugestao({ texto: longo }).descricao!;
    expect(Array.from(d).length).toBeLessThanOrEqual(140);
    expect(d.endsWith("palavra…")).toBe(true);
  });

  it("conta por caractere: emoji na posição 100 não é partido", () => {
    const texto = `${"a".repeat(99)}😀${"b".repeat(50)}`;
    const s = conferirSugestao({ texto });
    expect(Array.from(s.titulo)).toHaveLength(100);
    expect(s.titulo.endsWith("😀")).toBe(true);
    expect(s.descricao).toBe(`${"a".repeat(99)}😀${"b".repeat(39)}…`);
  });

  it("vazio ou só espaços é recusado", () => {
    expect(recusa(() => conferirSugestao({ texto: "   " }))).toEqual({
      texto: "obrigatorio",
    });
    expect(recusa(() => conferirSugestao({}))).toEqual({
      texto: "obrigatorio",
    });
  });

  it("acima de 500 é recusado; 500 passa", () => {
    expect(() => conferirSugestao({ texto: "x".repeat(500) })).not.toThrow();
    expect(recusa(() => conferirSugestao({ texto: "x".repeat(501) }))).toEqual({
      texto: "longo_demais",
    });
  });
});

describe("Roadmap — revisão do master (R-218)", () => {
  const valida = {
    titulo: " Exportar a folha em PDF ",
    descricao: " Gerar o PDF da folha do mês. ",
    situacao: "planejado",
    destaque: true,
  };

  it("aceita e apara", () => {
    expect(conferirRevisao(valida)).toEqual({
      titulo: "Exportar a folha em PDF",
      descricao: "Gerar o PDF da folha do mês.",
      situacao: "planejado",
      destaque: true,
    });
  });

  it("descrição vazia vira nula", () => {
    expect(conferirRevisao({ ...valida, descricao: "  " }).descricao).toBe(
      null,
    );
  });

  it("recusa título vazio ou longo, descrição longa, situação e destaque inválidos", () => {
    expect(
      recusa(() =>
        conferirRevisao({
          titulo: "",
          descricao: "d".repeat(141),
          situacao: "no_forno",
          destaque: "sim",
        }),
      ),
    ).toEqual({
      titulo: "obrigatorio",
      descricao: "longo_demais",
      situacao: "invalida",
      destaque: "invalido",
    });
    expect(
      recusa(() => conferirRevisao({ ...valida, titulo: "t".repeat(101) })),
    ).toEqual({ titulo: "longo_demais" });
  });

  it("limites exatos passam", () => {
    expect(() =>
      conferirRevisao({
        ...valida,
        titulo: "t".repeat(100),
        descricao: "d".repeat(140),
      }),
    ).not.toThrow();
  });
});
