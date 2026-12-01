import {
  dataPorExtenso,
  facetasDasLinhas,
  filtrarLinhas,
  normalizarBusca,
  ordenarLinhas,
  type LinhaDaPessoa,
} from "./reunioes.service";
import {
  emailDoLembrete,
  gestoresDasLinhas,
} from "./reunioes-lembrete.service";
import { situacaoDaPessoa } from "./regras-reunioes";

/** T222 — a lista das pessoas e o lembrete aos gestores (sintéticos). */
const HOJE = "2026-12-01";

function linha(
  nome: string,
  ultima: string | null,
  gestor: { id: string; nome: string } | null,
  departamento: { id: string; nome: string } | null = null,
): LinhaDaPessoa {
  return {
    colaborador: { id: `id-${nome}`, nome },
    cargo: null,
    departamento,
    gestor,
    ultima,
    diasDesde: null,
    total: ultima ? 1 : 0,
    primeira: ultima,
    entregaveisAbertos: 0,
    situacao: situacaoDaPessoa(ultima, HOJE),
    temPdi: false,
    meuTime: false,
  };
}

const G1 = { id: "g1", nome: "Gestora Um" };
const G2 = { id: "g2", nome: "Gestor Dois" };
const DEP = { id: "d1", nome: "Operações" };
const LINHAS = [
  linha("Bruna", "2026-11-20", G1, DEP), // em dia
  linha("Ana", null, G1), // sem
  linha("Caio", "2026-10-25", G2, DEP), // atenção (37 dias)
  linha("Davi", "2026-09-01", null), // sem
];

describe("T222 — lista das 1:1", () => {
  it("ordem padrão: nunca teve primeiro, depois a mais antiga (R-07)", () => {
    expect(
      ordenarLinhas(LINHAS, "tempo").map((l) => l.colaborador.nome),
    ).toEqual(["Ana", "Davi", "Caio", "Bruna"]);
    expect(
      ordenarLinhas(LINHAS, "nome").map((l) => l.colaborador.nome),
    ).toEqual(["Ana", "Bruna", "Caio", "Davi"]);
  });

  it("busca por colaborador ou gestor, sem acento (R-06)", () => {
    expect(normalizarBusca("  Operações ")).toBe("operacoes");
    expect(
      filtrarLinhas(LINHAS, { busca: "gestora" }).map(
        (l) => l.colaborador.nome,
      ),
    ).toEqual(["Bruna", "Ana"]);
    expect(filtrarLinhas(LINHAS, { busca: "cáio" })).toHaveLength(1);
  });

  it("filtros: situação, gestor (inclui sem gestor) e departamento", () => {
    expect(filtrarLinhas(LINHAS, { situacao: ["sem"] })).toHaveLength(2);
    expect(
      filtrarLinhas(LINHAS, { gestorId: ["nenhum"] }).map(
        (l) => l.colaborador.nome,
      ),
    ).toEqual(["Davi"]);
    expect(filtrarLinhas(LINHAS, { departamentoId: ["d1"] })).toHaveLength(2);
  });

  it("facetas contam com os outros filtros aplicados", () => {
    const f = facetasDasLinhas(LINHAS, { gestorId: ["g1"] });
    expect(f.situacao).toEqual({ em_dia: 1, atencao: 0, sem: 1 });
    // A faceta de gestor ignora o próprio filtro.
    expect(f.gestores.map((g) => [g.id, g.total])).toEqual([
      ["g2", 1],
      ["g1", 2],
      ["nenhum", 1],
    ]);
  });

  it("data por extenso", () => {
    expect(dataPorExtenso("2026-12-01")).toBe("1º de dezembro de 2026");
    expect(dataPorExtenso("2026-03-15")).toBe("15 de março de 2026");
  });
});

describe("T222 — lembrete aos gestores (R-28..R-31)", () => {
  it("agrupa por gestor do cadastro, com a situação do time", () => {
    const g = gestoresDasLinhas(LINHAS, HOJE);
    expect(g).toEqual([
      {
        id: "g2",
        nome: "Gestor Dois",
        time: 1,
        emDia: 0,
        cobertura: 0,
        situacao: "atencao",
      },
      {
        id: "g1",
        nome: "Gestora Um",
        time: 2,
        emDia: 1,
        cobertura: 50,
        situacao: "atencao",
      },
    ]);
  });

  it("o e-mail traz só o time do gestor e o prazo; sem nota", () => {
    const e = emailDoLembrete({
      empresa: "Empresa Sintética",
      gestor: "Gestora Um",
      time: 2,
      semEmDia: ["Ana"],
      prazo: "2026-12-15",
    });
    expect(e.assunto).toBe("Lembrete: conversas 1:1 com o seu time");
    expect(e.conteudo.texto).toContain("Olá, Gestora.");
    expect(e.conteudo.texto).toContain("Seu time tem 2 pessoas.");
    expect(e.conteudo.texto).toContain(
      "Ainda está sem conversa 1:1 nos últimos 30 dias: Ana.",
    );
    expect(e.conteudo.texto).toContain("15 de dezembro de 2026");
    expect(e.conteudo.html).toContain("Empresa Sintética");
  });

  it("time todo em dia: a mensagem muda", () => {
    const e = emailDoLembrete({
      empresa: "E",
      gestor: "G",
      time: 1,
      semEmDia: [],
      prazo: "2026-12-15",
    });
    expect(e.conteudo.texto).toContain("Seu time tem 1 pessoa.");
    expect(e.conteudo.texto).toContain("Todo o time teve conversa 1:1");
  });
});
