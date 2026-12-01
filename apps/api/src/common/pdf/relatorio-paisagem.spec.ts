import { DocumentoPdf } from "./pdf-simples";
import {
  CORES,
  barraDeProgresso,
  barras,
  barrasHorizontais,
  gradeDeCalendario,
  linhaComArea,
  pontos,
  rosca,
  retanguloArredondado,
  textoQuebrado,
} from "./relatorio-paisagem";

/** T223 — primitivas vetoriais do relatório em A4 deitado. */
function pagina() {
  return new DocumentoPdf("t").novaPagina(true);
}
const ops = (p: { operacoes: string[] }) => p.operacoes.join("\n");
const curvas = (s: string) => (s.match(/ c(?=\s|$)/g) ?? []).length;

describe("T223 — relatório em paisagem: primitivas", () => {
  it("a página deitada é A4 (842 × 595)", () => {
    const p = pagina();
    expect(Math.round(p.largura)).toBe(842);
    expect(Math.round(p.altura)).toBe(595);
  });

  it("retângulo arredondado: quatro cantos em curva, preenchido", () => {
    const p = pagina();
    retanguloArredondado(p, 10, 10, 100, 40, 6, {
      preenchimento: CORES.branco,
    });
    expect(curvas(ops(p))).toBe(4);
    expect(ops(p)).toMatch(/ f$/);
  });

  it("rosca: cada fatia é um setor fechado com arcos de Bézier", () => {
    const p = pagina();
    rosca(p, 100, 100, 40, 26, [
      { valor: 3, cor: CORES.azul },
      { valor: 1, cor: CORES.ambar },
    ]);
    const t = ops(p);
    // 3/4 do círculo = 3 quartos (3 curvas fora e 3 dentro); 1/4 = 1 + 1.
    expect(curvas(t)).toBe(8);
    expect((t.match(/ h f/g) ?? []).length).toBe(2);
  });

  it("rosca sem valor: só o anel vazio (nenhuma fatia inventada)", () => {
    const p = pagina();
    rosca(p, 100, 100, 40, 26, [{ valor: 0, cor: CORES.azul }]);
    expect((ops(p).match(/ h f/g) ?? []).length).toBe(1);
  });

  it("barras: valor nulo não vira barra de zero, vira traço", () => {
    const p = pagina();
    barras(
      p,
      { x: 0, y: 0, largura: 200, altura: 100 },
      [
        { rotulo: "Jan", valor: 2 },
        { rotulo: "Fev", valor: null },
      ],
      { cor: CORES.azul },
    );
    const t = ops(p);
    expect(t).toContain("(Jan)");
    expect(t).toContain("(Fev)");
    // O "—" (WinAnsi 0x97 = \227) marca o mês sem dado.
    expect(t).toContain("\\227");
  });

  it("linha com área: uma linha por ponto e a área fechada", () => {
    const p = pagina();
    linhaComArea(p, { x: 0, y: 0, largura: 300, altura: 100 }, [1, 2, 3], {
      cor: CORES.azul,
      area: CORES.azulSuave,
    });
    const t = ops(p);
    expect(t).toMatch(/ h f/);
    expect((t.match(/ l/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });

  it("barras horizontais, progresso, pontos e calendário desenham", () => {
    const p = pagina();
    barrasHorizontais(
      p,
      { x: 0, y: 0, largura: 300, altura: 60 },
      [
        { rotulo: "Comercial", valor: 4, texto: "4 pessoas" },
        { rotulo: "Grupos pequenos", valor: null, texto: "menos de 3" },
      ],
      { cor: CORES.azul },
    );
    barraDeProgresso(p, 0, 80, 100, 0.5, CORES.azul);
    barraDeProgresso(p, 0, 90, 100, null, CORES.azul);
    pontos(p, 0, 100, [
      { quantidade: 2, cor: CORES.azul },
      { quantidade: 1, cor: CORES.ambar },
    ]);
    gradeDeCalendario(p, 0, 140, 2026, () => 1, { ate: "2026-01-31" });
    const t = ops(p);
    expect(t).toContain("(Comercial)");
    expect(t).toContain("(menos de 3)");
    expect(p.operacoes.length).toBeGreaterThan(20);
  });

  it("texto quebrado: respeita a largura e devolve o y seguinte", () => {
    const p = pagina();
    const y = textoQuebrado(
      p,
      0,
      10,
      80,
      "Um texto longo que precisa quebrar em várias linhas",
      { tamanho: 10 },
    );
    expect(y).toBeGreaterThan(30);
    expect((ops(p).match(/ Tj/g) ?? []).length).toBeGreaterThan(2);
  });
});
