import {
  TIPOS_DE_PRAZO,
  chaveDoPrazo,
  lerChaveDoPrazo,
  prazosDaEmpresa,
  prazosDoVinculo,
  situacaoDoPrazo,
  type VinculoParaPrazos,
} from "./regras-prazos";

const HOJE = "2026-12-07";
const ANO = { de: "2026-01-01", ate: "2027-12-31" };
const PESSOA = "11111111-1111-4111-8111-111111111111";

const vinculo = (v: Partial<VinculoParaPrazos>): VinculoParaPrazos => ({
  colaboradorId: PESSOA,
  tipo: "clt",
  admissao: "2020-01-06",
  ultimaMudancaSalario: null,
  periodos: [],
  feriasAprovadas: [],
  ...v,
});

const doTipo = (lista: { tipo: string; data: string }[], tipo: string) =>
  lista.filter((p) => p.tipo === tipo).map((p) => p.data);

describe("T234 — prazos trabalhistas (D9)", () => {
  it("experiência da CLT: 45º e 90º dia contando a admissão", () => {
    const p = prazosDoVinculo(vinculo({ admissao: "2026-11-02" }), ANO, HOJE);
    expect(doTipo(p, "experiencia_fim")).toEqual(["2026-12-16", "2027-01-30"]);
    for (const x of p) {
      expect(x.titulo.length).toBeGreaterThan(0);
      expect(x.descricao.length).toBeGreaterThan(0);
      expect(x.colaboradorId).toBe(PESSOA);
    }
  });

  it("estágio: sem experiência, com o limite de 2 anos", () => {
    const p = prazosDoVinculo(
      vinculo({ tipo: "estagio", admissao: "2025-03-10" }),
      ANO,
      HOJE,
    );
    expect(doTipo(p, "experiencia_fim")).toEqual([]);
    expect(doTipo(p, "estagio_limite")).toEqual(["2027-03-09"]);
  });

  it("exame periódico todo ano na data da admissão (não para PJ)", () => {
    const janela = { de: "2026-12-01", ate: "2026-12-31" };
    expect(
      doTipo(
        prazosDoVinculo(vinculo({ admissao: "2024-12-10" }), janela, HOJE),
        "exame_periodico",
      ),
    ).toEqual(["2026-12-10"]);
    expect(
      doTipo(
        prazosDoVinculo(
          vinculo({ tipo: "pj", admissao: "2024-12-10" }),
          janela,
          HOJE,
        ),
        "exame_periodico",
      ),
    ).toEqual([]);
    // O próprio dia da admissão não é exame periódico.
    expect(
      doTipo(
        prazosDoVinculo(vinculo({ admissao: "2026-12-10" }), janela, HOJE),
        "exame_periodico",
      ),
    ).toEqual([]);
  });

  it("reajuste: 12 meses da última mudança de salário, ou da admissão", () => {
    expect(
      doTipo(
        prazosDoVinculo(
          vinculo({ ultimaMudancaSalario: "2025-12-15" }),
          ANO,
          HOJE,
        ),
        "reajuste_12m",
      ),
    ).toEqual(["2026-12-15"]);
    expect(
      doTipo(
        prazosDoVinculo(vinculo({ admissao: "2026-02-02" }), ANO, HOJE),
        "reajuste_12m",
      ),
    ).toEqual(["2027-02-02"]);
  });

  it("férias: direito (só o futuro), prazo de conceder e vencidas", () => {
    const p = prazosDoVinculo(
      vinculo({
        periodos: [
          // Vencido: prazo passado com saldo.
          {
            fim: "2025-06-01",
            prazoGozo: "2026-06-01",
            direito: 30,
            disponiveis: 10,
          },
          // Completo, sem saldo: nada.
          {
            fim: "2025-12-01",
            prazoGozo: "2026-12-01",
            direito: 30,
            disponiveis: 0,
          },
          // Completo com saldo: prazo de conceder.
          {
            fim: "2026-06-30",
            prazoGozo: "2027-06-30",
            direito: 30,
            disponiveis: 30,
          },
          // Em aquisição: direito futuro e prazo de conceder.
          {
            fim: "2027-06-30",
            prazoGozo: "2028-06-30",
            direito: 30,
            disponiveis: 30,
          },
        ],
      }),
      ANO,
      HOJE,
    );
    expect(doTipo(p, "ferias_direito")).toEqual(["2027-06-30"]);
    expect(doTipo(p, "ferias_limite")).toEqual(["2027-06-30"]);
    expect(doTipo(p, "ferias_vencidas")).toEqual(["2026-06-01"]);
  });

  it("férias vencidas de qualquer data, quando pedido (Pendências)", () => {
    const v = vinculo({
      periodos: [
        {
          fim: "2023-06-01",
          prazoGozo: "2024-06-01",
          direito: 30,
          disponiveis: 5,
        },
      ],
    });
    const janela = { de: "2026-11-07", ate: "2026-12-14" };
    expect(doTipo(prazosDoVinculo(v, janela, HOJE), "ferias_vencidas")).toEqual(
      [],
    );
    expect(
      doTipo(
        prazosDoVinculo(v, janela, HOJE, { vencidasDeQualquerData: true }),
        "ferias_vencidas",
      ),
    ).toEqual(["2024-06-01"]);
  });

  it("aviso de férias: 30 dias antes do início das férias aprovadas", () => {
    const p = prazosDoVinculo(
      vinculo({ feriasAprovadas: ["2027-01-04"] }),
      ANO,
      HOJE,
    );
    expect(doTipo(p, "ferias_aviso_previo")).toEqual(["2026-12-05"]);
  });

  it("só a janela", () => {
    const p = prazosDoVinculo(
      vinculo({ admissao: "2026-11-02" }),
      { de: "2026-12-01", ate: "2026-12-31" },
      HOJE,
    );
    expect(
      p.every((x) => x.data >= "2026-12-01" && x.data <= "2026-12-31"),
    ).toBe(true);
  });

  it("13º: 30/11 e 20/12 antecipados para o dia útil anterior, sem pessoa", () => {
    const p = prazosDaEmpresa({ de: "2026-11-01", ate: "2026-12-31" });
    expect(p.map((x) => [x.tipo, x.data, x.colaboradorId])).toEqual([
      ["decimo_terceiro", "2026-11-30", null],
      ["decimo_terceiro", "2026-12-18", null],
    ]);
  });

  it("chave estável tipo|pessoa|data e volta", () => {
    const chave = chaveDoPrazo({
      tipo: "reajuste_12m",
      colaboradorId: PESSOA,
      data: "2026-12-15",
    });
    expect(chave).toBe(`reajuste_12m|${PESSOA}|2026-12-15`);
    expect(lerChaveDoPrazo(chave)).toEqual({
      tipo: "reajuste_12m",
      colaboradorId: PESSOA,
      data: "2026-12-15",
    });
    expect(
      chaveDoPrazo({
        tipo: "decimo_terceiro",
        colaboradorId: null,
        data: "2026-11-30",
      }),
    ).toBe("decimo_terceiro||2026-11-30");
    expect(TIPOS_DE_PRAZO).toHaveLength(9);
  });

  it("situação: resolvida, adiada, vencida e aberta", () => {
    expect(
      situacaoDoPrazo(
        "2026-12-01",
        { resolvida: true, adiadoPara: null },
        HOJE,
      ),
    ).toBe("resolvida");
    expect(
      situacaoDoPrazo(
        "2026-12-01",
        { resolvida: false, adiadoPara: "2026-12-10" },
        HOJE,
      ),
    ).toBe("adiada");
    // Adiamento vencido volta a vencer.
    expect(
      situacaoDoPrazo(
        "2026-12-01",
        { resolvida: false, adiadoPara: "2026-12-06" },
        HOJE,
      ),
    ).toBe("vencida");
    expect(situacaoDoPrazo("2026-12-06", null, HOJE)).toBe("vencida");
    expect(situacaoDoPrazo("2026-12-07", null, HOJE)).toBe("aberta");
  });
});
