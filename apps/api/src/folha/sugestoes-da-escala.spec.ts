import { diaDaSemana } from "../pessoas/escala/dia-do-padrao";
import {
  minutosDoDia,
  minutosNoturnos,
  resumirEscala,
  type DiaPublicado,
} from "../pessoas/escala/resumo-da-escala";
import {
  limiteLegalSemanal,
  sugestoesDaEscala,
  type ColunaParaSugestao,
} from "./sugestoes-da-escala";

const p = (inicio: string, fim: string) => ({ inicio, fim });
const trabalho = (
  dia: string,
  periodos = [p("08:00", "17:00")],
  extra: Partial<DiaPublicado> = {},
): DiaPublicado => ({
  dia,
  tipo: "trabalho",
  periodos,
  intervaloMinutos: 60,
  sobreaviso: [],
  ...extra,
});
const resumo = (
  publicados: DiaPublicado[],
  feriados: string[] = [],
  conta: (d: string) => boolean = () => true,
) =>
  resumirEscala({
    de: "2026-11-01",
    ate: "2026-11-30",
    publicados,
    feriado: (d) => feriados.includes(d),
    conta,
  });
const col = (
  id: string,
  nome: string,
  extra: Partial<ColunaParaSugestao> = {},
): ColunaParaSugestao => ({
  id,
  codigo: id,
  nome,
  grupo: "adicionais",
  formato: "moeda",
  editavel: true,
  ...extra,
});
const sugerir = (
  publicados: DiaPublicado[],
  o: {
    feriados?: string[];
    tipo?: string;
    salario?: number | null;
    jornada?: number | null;
    plantao?: boolean;
    colunas?: ColunaParaSugestao[];
  } = {},
) =>
  sugestoesDaEscala({
    escala: {
      resumo: resumo(publicados, o.feriados),
      publicadaEm: new Date(0),
      plantao12x36: o.plantao ?? false,
      jornadaSemanalHoras: o.jornada === undefined ? 44 : o.jornada,
    },
    tipoVinculo: o.tipo ?? "clt",
    salario: o.salario === undefined ? 220000 : o.salario,
    primeiroDia: "2026-11-01",
    inicioTransicao: "2026-12-16",
    colunas: o.colunas ?? [],
  });

describe("T258 — resumo da escala publicada", () => {
  it("minutos do dia e da noite, com intervalo e turno partido", () => {
    expect(minutosDoDia([p("08:00", "17:00")], 60)).toBe(480);
    expect(minutosDoDia([p("22:00", "06:00")], 0)).toBe(480);
    expect(minutosNoturnos([p("08:00", "17:00")], 60)).toBe(0);
    expect(minutosNoturnos([p("22:00", "05:00")], 0)).toBe(420);
    // 12 h com 1 h de intervalo: 7 h de noite × 11/12.
    expect(minutosNoturnos([p("19:00", "07:00")], 60)).toBe(385);
    // Turno partido: o segundo período é do dia seguinte.
    expect(minutosNoturnos([p("18:00", "23:00"), p("01:00", "03:00")], 0)).toBe(
      180,
    );
    expect(minutosNoturnos([p("03:00", "09:00")], 0)).toBe(120);
  });

  it("conta só o publicado, sem ausência nem dias fora do vínculo", () => {
    const r = resumo(
      [
        trabalho("2026-11-02"),
        trabalho("2026-11-03"),
        trabalho("2026-11-04"),
        {
          ...trabalho("2026-11-05", [p("08:00", "12:00")]),
          tipo: "sobreaviso",
        },
        { ...trabalho("2026-11-08", []), tipo: "dsr" },
      ],
      ["2026-11-02", "2026-11-20"],
      (d) => d !== "2026-11-04",
    );
    expect(r).toMatchObject({
      diasPublicados: 5,
      cobreTudo: false,
      diasTrabalhados: 2,
      minutosSobreaviso: 240,
      feriadosTrabalhados: [{ dia: "2026-11-02", minutos: 480 }],
      // 5 domingos + 2 feriados em dia de semana.
      diasDeRepouso: 7,
      diasUteis: 23,
    });
    expect(diaDaSemana("2026-11-01")).toBe(7);
  });
});

describe("T258 — sugestões da escala", () => {
  it("limite legal da semana: 44, 42 e 40 h", () => {
    expect(limiteLegalSemanal("2026-12-01", "2026-12-16")).toBe(44);
    expect(limiteLegalSemanal("2027-01-01", "2026-12-16")).toBe(42);
    expect(limiteLegalSemanal("2027-12-16", "2026-12-16")).toBe(40);
  });

  it("noturno: hora reduzida a 20 % e o descanso sobre ele", () => {
    // R$ 2.200 ÷ 220 = R$ 10 a hora. 7 h = 8 horas reduzidas.
    const [dias, noturno, dsr] = sugerir(
      [trabalho("2026-11-03", [p("22:00", "05:00")], { intervaloMinutos: 0 })],
      {
        colunas: [
          col("X", "DSR sobre noturno"),
          col("ADICIONAL_NOTURNO", "Adicional noturno"),
        ],
      },
    );
    expect(dias).toMatchObject({ id: "dias", quantidade: "1", centavos: null });
    expect(noturno).toMatchObject({
      id: "noturno",
      quantidade: "7h",
      centavos: 1600,
      coluna: { rubricaId: "ADICIONAL_NOTURNO" },
    });
    expect(noturno!.memoria).toContain(
      "R$ 2.200,00 ÷ 220 (44 h por semana × 5)",
    );
    // 25 dias úteis e 5 domingos: 16 ÷ 25 × 5.
    expect(dsr).toMatchObject({
      id: "dsr_noturno",
      centavos: 320,
      coluna: { rubricaId: "X" },
    });
  });

  it("feriado em dobro e sobreaviso a 1/3", () => {
    const s = sugerir(
      [
        trabalho("2026-11-02", undefined, {
          sobreaviso: [p("18:00", "21:00")],
        }),
      ],
      { feriados: ["2026-11-02"] },
    );
    expect(s.map((x) => [x.id, x.centavos, x.coluna])).toEqual([
      ["dias", null, null],
      ["feriado", 16000, null],
      ["sobreaviso", 1000, null],
    ]);
    expect(s[1]!.detalhe).toContain("02/11");
  });

  it("12x36: só o noturno; outros vínculos: só os dias; sem salário: sem valor", () => {
    const noite = [trabalho("2026-11-02", [p("19:00", "07:00")])];
    const f = { feriados: ["2026-11-02"] };
    const ids = (x: ReturnType<typeof sugerir>) => x.map((y) => y.id);
    expect(ids(sugerir(noite, { ...f, plantao: true }))).toEqual([
      "dias",
      "noturno",
    ]);
    expect(ids(sugerir(noite, { ...f, tipo: "estagio" }))).toEqual(["dias"]);
    expect(ids(sugerir(noite, { ...f, tipo: "pj" }))).toEqual(["dias"]);
    const sem = sugerir(noite, { ...f, salario: null });
    expect(ids(sem)).toEqual(["dias", "feriado", "noturno"]);
    expect(sem[2]).toMatchObject({ centavos: null, coluna: null });
  });

  it("coluna: só em dinheiro, editável e em ganhos ou adicionais", () => {
    const noite = [trabalho("2026-11-03", [p("22:00", "05:00")])];
    for (const ruim of [
      col("a", "Noturno", { formato: "quantidade" }),
      col("a", "Noturno", { editavel: false }),
      col("a", "Noturno", { grupo: "descontos" }),
    ])
      expect(sugerir(noite, { colunas: [ruim] })[1]!.coluna).toBeNull();
    expect(
      sugerir(noite, { colunas: [col("a", "Extra noturna")] })[1]!.coluna,
    ).toEqual({ rubricaId: "a", nome: "Extra noturna" });
  });
});
