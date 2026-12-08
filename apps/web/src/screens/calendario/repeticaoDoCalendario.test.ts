/**
 * T234 (R-11, R-12) — a repetição do evento na tela: a mesma expansão de
 * datas da API (semanal com intervalo, mensal no dia 31 cai no último dia,
 * anual em 29/02, sem fim = 2 anos, teto de 800), as predefinições, o
 * Personalizar, as validações e o resumo das datas.
 */
import { describe, expect, it } from "vitest";
import type { RecorrenciaApi } from "../../api/calendarioClient";
import {
  datasDaSerie,
  descricaoDaRepeticao,
  errosDaRepeticao,
  opcoesDeRepeticao,
  partesDaSerie,
  personalizadaDe,
  predefinicaoDe,
  recorrenciaDaPredefinicao,
  recorrenciaDe,
  resumoDasDatas,
  SEM_REPETICAO,
  somarMesesAoDia,
} from "./repeticaoDoCalendario";

const rec = (p: Partial<RecorrenciaApi>): RecorrenciaApi => ({
  ...SEM_REPETICAO,
  ...p,
});

describe("T234 — expansão das datas (mesma regra da API)", () => {
  it("sem repetição: só a data", () => {
    expect(datasDaSerie("2026-12-07", SEM_REPETICAO)).toEqual(["2026-12-07"]);
  });

  it("diária a cada 3 dias, 4 vezes", () => {
    expect(
      datasDaSerie(
        "2026-12-07",
        rec({ tipo: "diaria", intervalo: 3, vezes: 4 }),
      ),
    ).toEqual(["2026-12-07", "2026-12-10", "2026-12-13", "2026-12-16"]);
  });

  it("semanal a cada 2 semanas, contadas da semana do início, nos dias pedidos", () => {
    // 2026-12-09 é quarta; dias: segunda (1) e quarta (3).
    expect(
      datasDaSerie(
        "2026-12-09",
        rec({ tipo: "semanal", intervalo: 2, dias: [3, 1], vezes: 5 }),
      ),
    ).toEqual([
      "2026-12-09",
      "2026-12-21",
      "2026-12-23",
      "2027-01-04",
      "2027-01-06",
    ]);
  });

  it("semanal sem dias: o dia do início", () => {
    expect(
      datasDaSerie("2026-12-07", rec({ tipo: "semanal", vezes: 3 })),
    ).toEqual(["2026-12-07", "2026-12-14", "2026-12-21"]);
  });

  it("mensal no dia 31 cai no último dia dos meses mais curtos", () => {
    expect(
      datasDaSerie("2027-01-31", rec({ tipo: "mensal", vezes: 4 })),
    ).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(somarMesesAoDia("2028-01-31", 1)).toBe("2028-02-29");
  });

  it("anual em 29/02 vira 28/02 nos anos não bissextos", () => {
    expect(
      datasDaSerie("2028-02-29", rec({ tipo: "anual", vezes: 5 })),
    ).toEqual([
      "2028-02-29",
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2032-02-29",
    ]);
  });

  it("termina numa data (inclusive)", () => {
    expect(
      datasDaSerie(
        "2026-12-07",
        rec({ tipo: "semanal", dias: [1], ate: "2026-12-21" }),
      ),
    ).toEqual(["2026-12-07", "2026-12-14", "2026-12-21"]);
  });

  it("sem fim: até 2 anos depois do início (exclusive)", () => {
    const datas = datasDaSerie("2026-12-07", rec({ tipo: "anual" }));
    expect(datas).toEqual(["2026-12-07", "2027-12-07"]);
    const diarias = datasDaSerie("2026-12-07", rec({ tipo: "diaria" }));
    expect(diarias.at(-1)).toBe("2028-12-06");
    expect(diarias).toHaveLength(731);
  });

  it("nunca passa de 800 datas", () => {
    expect(
      datasDaSerie("2026-12-07", rec({ tipo: "diaria", ate: "2030-01-01" })),
    ).toHaveLength(800);
  });
});

describe("T234 — Este e os seguintes (R-12)", () => {
  it("com data final: a original termina na véspera, a seguinte guarda o fim", () => {
    const r = rec({ tipo: "semanal", dias: [1], ate: "2027-01-25" });
    expect(partesDaSerie("2026-12-07", r, "2026-12-21")).toEqual({
      anterior: { ...r, ate: "2026-12-20", vezes: null },
      seguinte: { ...r, ate: "2027-01-25", vezes: null },
    });
  });

  it("com número de vezes: as vezes são repartidas", () => {
    const r = rec({ tipo: "semanal", dias: [1], vezes: 10 });
    expect(partesDaSerie("2026-12-07", r, "2026-12-21")).toEqual({
      anterior: { ...r, ate: null, vezes: 2 },
      seguinte: { ...r, ate: null, vezes: 8 },
    });
  });

  it("na primeira data, fora da série ou sem repetição: nada a dividir", () => {
    const r = rec({ tipo: "semanal", dias: [1], vezes: 10 });
    expect(partesDaSerie("2026-12-07", r, "2026-12-07")).toBeNull();
    expect(partesDaSerie("2026-12-07", r, "2026-12-08")).toBeNull();
    expect(partesDaSerie("2026-12-07", SEM_REPETICAO, "2026-12-14")).toBeNull();
  });
});

describe("T234 — predefinições e Personalizar (R-11)", () => {
  it("as opções dizem o dia da data escolhida", () => {
    expect(opcoesDeRepeticao("2026-12-07").map((o) => o.rotulo)).toEqual([
      "Não se repete",
      "Todo dia útil (segunda a sexta)",
      "Toda semana na segunda",
      "A cada 15 dias, na segunda",
      "Todo mês no dia 7",
      "Todo ano em 7 de dezembro",
      "Personalizar…",
    ]);
    expect(opcoesDeRepeticao("2026-12-12")[2]!.rotulo).toBe(
      "Toda semana no sábado",
    );
  });

  it("cada predefinição vira a regra que a API grava", () => {
    const d = "2026-12-09"; // quarta
    expect(recorrenciaDaPredefinicao("dia_util", d)).toEqual(
      rec({ tipo: "semanal", dias: [1, 2, 3, 4, 5] }),
    );
    expect(recorrenciaDaPredefinicao("semanal", d)).toEqual(
      rec({ tipo: "semanal", dias: [3] }),
    );
    expect(recorrenciaDaPredefinicao("quinzenal", d)).toEqual(
      rec({ tipo: "semanal", intervalo: 2, dias: [3] }),
    );
    expect(recorrenciaDaPredefinicao("mensal", d)).toEqual(
      rec({ tipo: "mensal" }),
    );
    expect(recorrenciaDaPredefinicao("anual", d)).toEqual(
      rec({ tipo: "anual" }),
    );
    expect(recorrenciaDaPredefinicao("nenhuma", d)).toEqual(SEM_REPETICAO);
  });

  it("reconhece a predefinição de uma regra gravada; o resto é personalizada", () => {
    const d = "2026-12-09";
    for (const p of [
      "nenhuma",
      "dia_util",
      "semanal",
      "quinzenal",
      "mensal",
      "anual",
    ] as const) {
      expect(predefinicaoDe(recorrenciaDaPredefinicao(p, d), d)).toBe(p);
    }
    expect(predefinicaoDe(rec({ tipo: "semanal", dias: [1] }), d)).toBe(
      "personalizada",
    );
    expect(predefinicaoDe(rec({ tipo: "mensal", vezes: 3 }), d)).toBe(
      "personalizada",
    );
    expect(predefinicaoDe(rec({ tipo: "diaria" }), d)).toBe("personalizada");
  });

  it("Personalizar ida e volta", () => {
    const r = rec({ tipo: "semanal", intervalo: 3, dias: [2, 4], vezes: 6 });
    const p = personalizadaDe(r, "2026-12-08");
    expect(p).toEqual({
      frequencia: "semanal",
      intervalo: 3,
      dias: [2, 4],
      fim: "vezes",
      ate: "",
      vezes: 6,
    });
    expect(recorrenciaDe(p)).toEqual(r);
    expect(
      recorrenciaDe({
        ...p,
        frequencia: "mensal",
        fim: "data",
        ate: "2027-06-01",
      }),
    ).toEqual(rec({ tipo: "mensal", intervalo: 3, ate: "2027-06-01" }));
    expect(recorrenciaDe({ ...p, fim: "nunca" })).toMatchObject({
      ate: null,
      vezes: null,
    });
    // "Em" ainda sem data: a regra guarda o vazio (e volta como "data").
    const semData = recorrenciaDe({ ...p, fim: "data", ate: "" });
    expect(semData.ate).toBe("");
    expect(personalizadaDe(semData, "2026-12-08").fim).toBe("data");
    expect(resumoDasDatas("2026-12-08", semData)).toBe("");
  });

  it("Personalizar de uma regra sem repetição começa na semana do dia", () => {
    expect(personalizadaDe(SEM_REPETICAO, "2026-12-09")).toMatchObject({
      frequencia: "semanal",
      intervalo: 1,
      dias: [3],
      fim: "nunca",
      vezes: 10,
    });
  });

  it("semanal com todos os dias desmarcados fica sem dias (não volta o dia da data)", () => {
    const vazia = recorrenciaDe({
      ...personalizadaDe(SEM_REPETICAO, "2026-12-07"),
      dias: [],
    });
    expect(vazia.dias).toEqual([]);
    expect(personalizadaDe(vazia, "2026-12-07").dias).toEqual([]);
  });
});

describe("T234 — validações da repetição", () => {
  const d = "2026-12-07";
  it("intervalo de 1 a 12", () => {
    expect(errosDaRepeticao(rec({ tipo: "diaria", intervalo: 13 }), d)).toEqual(
      {
        intervalo: "O intervalo da repetição vai de 1 a 12.",
      },
    );
    expect(errosDaRepeticao(rec({ tipo: "diaria", intervalo: 0 }), d)).toEqual({
      intervalo: "O intervalo da repetição vai de 1 a 12.",
    });
    expect(errosDaRepeticao(rec({ tipo: "diaria", intervalo: 12 }), d)).toEqual(
      {},
    );
  });

  it("semanal pede ao menos um dia", () => {
    expect(errosDaRepeticao(rec({ tipo: "semanal", dias: [] }), d)).toEqual({
      dias: "Escolha ao menos um dia da semana.",
    });
  });

  it("data final no início ou depois (a série de uma data só vale)", () => {
    expect(errosDaRepeticao(rec({ tipo: "mensal", ate: d }), d)).toEqual({});
    expect(
      errosDaRepeticao(rec({ tipo: "mensal", ate: "2026-12-06" }), d),
    ).toEqual({
      ate: "A data final da repetição não pode ser antes do início.",
    });
    expect(
      errosDaRepeticao(rec({ tipo: "mensal", ate: "2026-12-08" }), d),
    ).toEqual({});
    // "Termina em" sem a data escolhida.
    expect(errosDaRepeticao(rec({ tipo: "mensal", ate: "" }), d)).toEqual({
      ate: "A data final da repetição não pode ser antes do início.",
    });
  });

  it("de 1 a 500 vezes", () => {
    const msg = { vezes: "A repetição pode ter de 1 a 500 vezes." };
    expect(errosDaRepeticao(rec({ tipo: "mensal", vezes: 0 }), d)).toEqual(msg);
    expect(errosDaRepeticao(rec({ tipo: "mensal", vezes: 501 }), d)).toEqual(
      msg,
    );
    expect(errosDaRepeticao(rec({ tipo: "mensal", vezes: 500 }), d)).toEqual(
      {},
    );
  });

  it("sem repetição: nada a conferir", () => {
    expect(errosDaRepeticao(SEM_REPETICAO, d)).toEqual({});
  });
});

describe("T234 — descrição e resumo das datas", () => {
  it("descreve a regra em português", () => {
    const d = "2026-12-07";
    expect(descricaoDaRepeticao(SEM_REPETICAO, d)).toBe("Não se repete");
    expect(descricaoDaRepeticao(rec({ tipo: "diaria" }), d)).toBe("Todo dia");
    expect(descricaoDaRepeticao(rec({ tipo: "diaria", intervalo: 3 }), d)).toBe(
      "A cada 3 dias",
    );
    expect(
      descricaoDaRepeticao(rec({ tipo: "semanal", dias: [1, 2, 3, 4, 5] }), d),
    ).toBe("Todo dia útil (segunda a sexta)");
    expect(
      descricaoDaRepeticao(
        rec({ tipo: "semanal", intervalo: 2, dias: [1, 3, 5] }),
        d,
      ),
    ).toBe("A cada 2 semanas: segunda, quarta e sexta");
    expect(
      descricaoDaRepeticao(rec({ tipo: "mensal", vezes: 1 }), "2027-01-31"),
    ).toBe("Todo mês no dia 31 (ou no último dia do mês), 1 vez");
    expect(
      descricaoDaRepeticao(
        rec({ tipo: "anual", intervalo: 2, ate: "2034-02-28" }),
        "2028-02-29",
      ),
    ).toBe("A cada 2 anos em 29 de fevereiro, até 28/02/2034");
  });

  it("até 6 datas: lista as datas", () => {
    expect(
      resumoDasDatas(
        "2026-12-07",
        rec({ tipo: "semanal", dias: [1], vezes: 3 }),
      ),
    ).toBe("Datas: 07/12/2026, 14/12/2026 e 21/12/2026.");
    // Exatamente 6 ainda é lista.
    expect(
      resumoDasDatas("2026-12-07", rec({ tipo: "diaria", vezes: 6 })),
    ).toBe(
      "Datas: 07/12/2026, 08/12/2026, 09/12/2026, 10/12/2026, 11/12/2026 e 12/12/2026.",
    );
  });

  it("mais de 6: quantas vezes e a última", () => {
    expect(
      resumoDasDatas(
        "2026-12-07",
        rec({ tipo: "semanal", dias: [1], vezes: 7 }),
      ),
    ).toBe("7 vezes, a última em 18/01/2027.");
  });

  it("sem fim: 2 anos, com quantas vezes e a última", () => {
    expect(resumoDasDatas("2026-12-07", rec({ tipo: "mensal" }))).toBe(
      "Sem data final, a série vai por 2 anos: 24 vezes, a última em 07/11/2028.",
    );
  });

  it("no teto, avisa", () => {
    expect(
      resumoDasDatas("2026-12-07", rec({ tipo: "diaria", ate: "2030-01-01" })),
    ).toBe("800 vezes (o máximo de uma série), a última em 13/02/2029.");
  });

  it("sem repetição: sem resumo", () => {
    expect(resumoDasDatas("2026-12-07", SEM_REPETICAO)).toBe("");
  });
});
