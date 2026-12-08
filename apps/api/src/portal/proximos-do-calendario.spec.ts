import {
  JANELA_DOS_PROXIMOS_DIAS,
  aniversariosDoMes,
  feriadosDaUnidade,
  proximosDoCalendario,
  voltaAoTrabalho,
} from "./proximos-do-calendario";

const HOJE = "2026-12-07";

describe("T234 (R-20) — feriados locais só da unidade da pessoa", () => {
  const locais = [
    {
      dia: "2026-12-08",
      nome: "Sem unidade",
      tipo: "municipal",
      unidadeIds: [],
    },
    { dia: "2026-12-09", nome: "Da A", tipo: "municipal", unidadeIds: ["a"] },
    { dia: "2026-12-10", nome: "Da B", tipo: "municipal", unidadeIds: ["b"] },
    {
      dia: "2026-12-11",
      nome: "Da A e da B",
      tipo: "ponto_facultativo",
      unidadeIds: ["a", "b"],
    },
  ];

  it("quem é da unidade A vê os sem unidade e os da A", () => {
    expect(feriadosDaUnidade(locais, "a").map((f) => f.nome)).toEqual([
      "Sem unidade",
      "Da A",
      "Da A e da B",
    ]);
  });

  it("quem não tem unidade vê só os sem unidade", () => {
    expect(feriadosDaUnidade(locais, null).map((f) => f.nome)).toEqual([
      "Sem unidade",
    ]);
  });
});

describe("T234 (R-20) — a volta ao trabalho", () => {
  it("no próximo dia útil: pula o fim de semana", () => {
    // 11/12/2026 é sexta.
    expect(voltaAoTrabalho("2026-12-11", new Set())).toBe("2026-12-14");
  });

  it("pula o feriado nacional e o local que fecha", () => {
    // 24/12 (quinta) → 25 Natal, 26–27 fim de semana → 28; 28 fechado → 29.
    expect(voltaAoTrabalho("2026-12-24", new Set())).toBe("2026-12-28");
    expect(voltaAoTrabalho("2026-12-24", new Set(["2026-12-28"]))).toBe(
      "2026-12-29",
    );
  });
});

describe("T234 (R-20) — o bloco Próximos (90 dias)", () => {
  const base = {
    hoje: HOJE,
    colaboradorId: "eu",
    feriados: [] as { dia: string; nome: string; fecha: boolean }[],
    aniversarios: [] as {
      colaboradorId: string;
      nome: string;
      mesDia: string;
    }[],
    eventos: [] as {
      id: string;
      titulo: string;
      dia: string;
      inicio: string;
      fim: string | null;
      formato: "local" | "online";
      local: string | null;
      presenca: "vou" | "talvez" | "nao_vou" | null;
    }[],
    ferias: [] as { inicio: string; fim: string }[],
    fechados: new Set<string>(),
  };

  it("a janela é de 90 dias", () => {
    expect(JANELA_DOS_PROXIMOS_DIAS).toBe(90);
  });

  it("até 4 feriados e aniversários, na ordem do dia; no mesmo dia, o feriado antes", () => {
    const r = proximosDoCalendario({
      ...base,
      feriados: [
        { dia: "2026-12-25", nome: "Natal", fecha: true },
        { dia: "2027-01-01", nome: "Confraternização Universal", fecha: true },
        { dia: "2027-03-10", nome: "Depois da janela", fecha: true },
        {
          dia: "2026-12-24",
          nome: "Véspera (ponto facultativo)",
          fecha: false,
        },
      ],
      aniversarios: [
        { colaboradorId: "c1", nome: "Bia Teste", mesDia: "12-25" },
        { colaboradorId: "eu", nome: "Eu Teste", mesDia: "12-10" },
        { colaboradorId: "c2", nome: "Caio Teste", mesDia: "12-01" },
        { colaboradorId: "c3", nome: "Duda Teste", mesDia: "12-30" },
      ],
    });
    expect(r.datas).toEqual([
      {
        dia: "2026-12-10",
        nome: "Eu Teste",
        tipo: "aniversario",
        voce: true,
        fecha: false,
      },
      {
        dia: "2026-12-24",
        nome: "Véspera (ponto facultativo)",
        tipo: "feriado",
        voce: false,
        fecha: false,
      },
      {
        dia: "2026-12-25",
        nome: "Natal",
        tipo: "feriado",
        voce: false,
        fecha: true,
      },
      {
        dia: "2026-12-25",
        nome: "Bia Teste",
        tipo: "aniversario",
        voce: false,
        fecha: false,
      },
    ]);
  });

  it("aniversário que já passou no ano vai para o ano seguinte, se couber nos 90 dias", () => {
    const r = proximosDoCalendario({
      ...base,
      aniversarios: [
        { colaboradorId: "c1", nome: "Ana Teste", mesDia: "01-15" },
        { colaboradorId: "c2", nome: "Bruno Teste", mesDia: "11-30" },
      ],
    });
    expect(r.datas.map((d) => d.dia)).toEqual(["2027-01-15"]);
  });

  it("as próximas férias: N dias corridos e a volta no próximo dia útil", () => {
    const r = proximosDoCalendario({
      ...base,
      ferias: [
        { inicio: "2027-01-04", fim: "2027-01-08" },
        { inicio: "2026-12-14", fim: "2026-12-24" },
        { inicio: "2026-11-02", fim: "2026-11-11" },
      ],
    });
    expect(r.ferias).toEqual({
      inicio: "2026-12-14",
      fim: "2026-12-24",
      dias: 11,
      volta: "2026-12-28",
    });
  });

  it("férias em andamento contam; depois dos 90 dias, nenhuma", () => {
    expect(
      proximosDoCalendario({
        ...base,
        ferias: [{ inicio: "2026-12-01", fim: "2026-12-10" }],
      }).ferias,
    ).toMatchObject({ inicio: "2026-12-01", dias: 10, volta: "2026-12-11" });
    expect(
      proximosDoCalendario({
        ...base,
        ferias: [{ inicio: "2027-03-08", fim: "2027-03-12" }],
      }).ferias,
    ).toBeNull();
  });

  it("o próximo evento, com a resposta de presença; fora da janela, nenhum", () => {
    const evento = (id: string, dia: string) => ({
      id,
      titulo: `Evento ${id}`,
      dia,
      inicio: `${dia}T13:00:00.000Z`,
      fim: null,
      formato: "local" as const,
      local: null,
      presenca: id === "e2" ? ("vou" as const) : null,
    });
    expect(
      proximosDoCalendario({
        ...base,
        eventos: [evento("e3", "2026-12-20"), evento("e2", "2026-12-09")],
      }).evento,
    ).toMatchObject({ id: "e2", presenca: "vou" });
    expect(
      proximosDoCalendario({
        ...base,
        eventos: [evento("e1", "2026-12-06"), evento("e9", "2027-03-30")],
      }).evento,
    ).toBeNull();
  });
});

describe("T234 (R-20) — aniversário em 29/02", () => {
  const pessoa = { colaboradorId: "c1", nome: "Lia Teste", mesDia: "02-29" };

  it("no mês: 28/02 em ano não bissexto; 29/02 no bissexto", () => {
    expect(aniversariosDoMes([pessoa], "2027-02", "eu")).toEqual([
      { nome: "Lia Teste", dia: "2027-02-28", voce: false },
    ]);
    expect(aniversariosDoMes([pessoa], "2028-02", "c1")).toEqual([
      { nome: "Lia Teste", dia: "2028-02-29", voce: true },
    ]);
    expect(aniversariosDoMes([pessoa], "2027-03", "eu")).toEqual([]);
  });

  it("nos Próximos, também cai em 28/02 no ano não bissexto", () => {
    const r = proximosDoCalendario({
      hoje: "2027-02-01",
      colaboradorId: "eu",
      feriados: [],
      aniversarios: [pessoa],
      eventos: [],
      ferias: [],
      fechados: new Set(),
    });
    expect(r.datas.map((d) => d.dia)).toEqual(["2027-02-28"]);
  });
});
