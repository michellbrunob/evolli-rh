/**
 * T234 — regras do mapa de Ausências (R-08): "Fora no dia", grupos por
 * departamento com o limite em pessoas, barras por pessoa, a barra única das
 * ausências iguais (e "Férias coletivas"), o resumo da ausência e o dia da
 * volta pulando fim de semana e feriado.
 */
import { describe, expect, it } from "vitest";
import type { FeriadoApi } from "../../api/calendarioClient";
import { fora } from "./calendarioDeTeste";
import {
  diaDaVolta,
  mapaDasAusencias,
  resumoDaAusencia,
  tituloDaContagem,
} from "./regrasDasAusencias";

const DEPARTAMENTOS = [
  { nome: "Operações", ativos: 10 },
  { nome: "Comercial", ativos: 4 },
];

const NATAL: FeriadoApi = {
  data: "2026-12-25",
  nome: "Natal",
  tipo: "nacional",
  unidades: [],
};

describe("T234 — mapa do mês (R-08)", () => {
  it("dias do mês, 'Fora no dia' com pessoas distintas e o total do mês", () => {
    const m = mapaDasAusencias(
      [
        fora({ colaboradorId: "c1", inicio: "2026-11-25", fim: "2026-12-02" }),
        // A mesma pessoa com outra ausência que encosta: conta uma vez.
        fora({
          colaboradorId: "c1",
          ausenciaId: "a-c1-2",
          tipo: "licenca_medica",
          grupo: "licenca",
          inicio: "2026-12-02",
          fim: "2026-12-03",
        }),
        fora({
          colaboradorId: "c2",
          nome: "Bruno Exemplo",
          departamento: "Comercial",
          inicio: "2026-12-02",
          fim: "2026-12-02",
        }),
        // De outro mês: fica fora do mapa.
        fora({ colaboradorId: "c3", inicio: "2027-01-04", fim: "2027-01-08" }),
      ],
      DEPARTAMENTOS,
      "2026-12",
      30,
    );
    expect(m.dias).toHaveLength(31);
    expect(m.foraNoDia.slice(0, 4)).toEqual([1, 2, 1, 0]);
    expect(m.pessoasComAusencia).toBe(2);
    expect(m.totalDePessoas).toBe(14);
    expect(m.grupos.map((g) => g.departamento)).toEqual([
      "Comercial",
      "Operações",
    ]);
  });

  it("grupo: total, limite em pessoas, contagem por dia e o destaque acima do limite", () => {
    const tres = ["c1", "c2", "c3", "c4"].map((id, i) =>
      fora({
        colaboradorId: id,
        nome: `Pessoa ${i}`,
        inicio: "2026-12-10",
        fim: i === 3 ? "2026-12-10" : "2026-12-11",
      }),
    );
    const m = mapaDasAusencias(tres, DEPARTAMENTOS, "2026-12", 30);
    const ops = m.grupos[0]!;
    expect(ops).toMatchObject({ ativos: 10, limite: 3, pessoas: 4 });
    expect(ops.porDia[9]).toBe(4);
    expect(ops.porDia[10]).toBe(3);
    expect(ops.acimaNoDia[9]).toBe(true);
    expect(ops.acimaNoDia[10]).toBe(false);
  });

  it("sem o quadro do departamento: sem limite e sem destaque", () => {
    const m = mapaDasAusencias(
      [fora({ departamento: null, inicio: "2026-12-10", fim: "2026-12-10" })],
      DEPARTAMENTOS,
      "2026-12",
      30,
    );
    expect(m.grupos[0]).toMatchObject({
      departamento: "Sem departamento",
      ativos: null,
      limite: null,
    });
    expect(m.grupos[0]!.acimaNoDia.some(Boolean)).toBe(false);
  });

  it("barras por pessoa: colunas dentro do mês e se continua antes ou depois", () => {
    const m = mapaDasAusencias(
      [
        fora({ inicio: "2026-11-25", fim: "2026-12-02" }),
        fora({
          ausenciaId: "a2",
          tipo: "afastamento",
          grupo: "afastamento",
          inicio: "2026-12-28",
          fim: null,
        }),
      ],
      DEPARTAMENTOS,
      "2026-12",
      30,
    );
    const linha = m.grupos[0]!.linhas[0]!;
    expect(linha).toMatchObject({
      tipo: "pessoa",
      rotulo: "Ana Teste",
      detalhe: "Analista",
    });
    expect(
      linha.barras.map((b) => [
        b.grupo,
        b.colunaInicial,
        b.colunas,
        b.continuaAntes,
        b.continuaDepois,
      ]),
    ).toEqual([
      ["ferias", 0, 2, true, false],
      ["afastamento", 27, 4, false, true],
    ]);
  });

  it("3 ou mais com o mesmo período e grupo viram uma barra só; o departamento todo é 'Férias coletivas'", () => {
    const iguais = (ids: string[], depto: string) =>
      ids.map((id) =>
        fora({
          ausenciaId: `a-${id}`,
          colaboradorId: id,
          nome: `Nome ${id}`,
          departamento: depto,
          inicio: "2026-12-21",
          fim: "2026-12-31",
        }),
      );
    const m = mapaDasAusencias(
      [
        ...iguais(["c1", "c2", "c3"], "Operações"),
        ...iguais(["k1", "k2", "k3", "k4"], "Comercial"),
        // Duas iguais não juntam.
        ...iguais(["c8", "c9"], "Operações").map((f) => ({
          ...f,
          inicio: "2026-12-01",
          fim: "2026-12-05",
        })),
      ],
      DEPARTAMENTOS,
      "2026-12",
      30,
    );
    const comercial = m.grupos.find((g) => g.departamento === "Comercial")!;
    expect(comercial.linhas).toHaveLength(1);
    expect(comercial.linhas[0]).toMatchObject({
      tipo: "coletiva",
      rotulo: "Férias coletivas",
    });
    const ops = m.grupos.find((g) => g.departamento === "Operações")!;
    expect(ops.linhas.map((l) => l.rotulo)).toEqual([
      "3 pessoas · Férias",
      "Nome c8",
      "Nome c9",
    ]);
    expect(ops.pessoas).toBe(5);
  });

  it("o título da contagem explica o limite", () => {
    expect(tituloDaContagem(4, 10, 3, 30)).toBe(
      "4 de 10 pessoas fora · acima do limite de 3 (30%)",
    );
    expect(tituloDaContagem(1, 10, 3, 30)).toBe(
      "1 de 10 pessoas fora · limite de 3 (30%)",
    );
    expect(tituloDaContagem(1, null, null, 30)).toBe("1 pessoa fora");
  });
});

describe("T234 — resumo da ausência (R-08)", () => {
  it("volta no próximo dia útil, pulando fim de semana e feriado", () => {
    // Termina na quinta, 24/12: sexta é Natal, sábado e domingo → segunda.
    expect(diaDaVolta("2026-12-24", [NATAL])).toEqual({
      dia: "2026-12-28",
      feriados: [NATAL],
    });
    // Termina na sexta: volta na segunda.
    expect(diaDaVolta("2026-12-11", [])).toEqual({
      dia: "2026-12-14",
      feriados: [],
    });
    // Ponto facultativo não fecha o dia.
    expect(
      diaDaVolta("2026-12-23", [
        { ...NATAL, data: "2026-12-24", tipo: "ponto_facultativo" },
      ]).dia,
    ).toBe("2026-12-24");
  });

  it("período, dias corridos, volta com a observação do feriado e o pico do departamento", () => {
    const f = fora({ inicio: "2026-12-14", fim: "2026-12-24" });
    const outros = [
      f,
      fora({
        colaboradorId: "c2",
        ausenciaId: "b",
        inicio: "2026-12-16",
        fim: "2026-12-18",
      }),
      fora({
        colaboradorId: "c3",
        ausenciaId: "c",
        inicio: "2026-12-17",
        fim: "2026-12-17",
      }),
      fora({
        colaboradorId: "c4",
        ausenciaId: "d",
        inicio: "2026-12-17",
        fim: "2026-12-30",
      }),
      // Outro departamento não entra no pico.
      fora({
        colaboradorId: "c5",
        ausenciaId: "e",
        departamento: "Comercial",
        inicio: "2026-12-17",
        fim: "2026-12-17",
      }),
    ];
    const r = resumoDaAusencia(f, outros, DEPARTAMENTOS, 30, [NATAL]);
    expect(r).toEqual({
      periodo: "De 14/12/2026 a 24/12/2026",
      diasCorridos: 11,
      volta: "2026-12-28",
      observacaoDaVolta: "Depois do feriado: Natal (25/12/2026).",
      pico: { pessoas: 4, dia: "2026-12-17", ativos: 10, acima: true },
    });
  });

  it("sem data de volta: sem dias corridos nem volta", () => {
    const f = fora({ inicio: "2026-12-14", fim: null, grupo: "afastamento" });
    const r = resumoDaAusencia(f, [f], DEPARTAMENTOS, 30, []);
    expect(r.periodo).toBe("Desde 14/12/2026, sem data de volta");
    expect(r.diasCorridos).toBeNull();
    expect(r.volta).toBeNull();
    expect(r.pico).toMatchObject({ pessoas: 1, acima: false });
  });
});
