import {
  LIMITES_DA_REPETICAO,
  RecusaDaRepeticao,
  SEM_REPETICAO,
  datasDaSerie,
  dividirSerie,
  ocorrenciasNaJanela,
  type Excecao,
  type Recorrencia,
} from "./regras-repeticao";

const rec = (r: Partial<Recorrencia> & Pick<Recorrencia, "tipo">) =>
  ({
    intervalo: 1,
    dias: null,
    ate: null,
    vezes: null,
    ...r,
  }) as Recorrencia;

describe("T234 — repetição de eventos (D3, R-11)", () => {
  describe("datasDaSerie", () => {
    it("não se repete: só a data", () => {
      expect(datasDaSerie("2026-12-07", SEM_REPETICAO)).toEqual(["2026-12-07"]);
    });

    it("diária: a cada N dias, até as vezes ou a data final", () => {
      expect(
        datasDaSerie("2026-12-07", rec({ tipo: "diaria", vezes: 3 })),
      ).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
      expect(
        datasDaSerie(
          "2026-12-07",
          rec({ tipo: "diaria", intervalo: 2, ate: "2026-12-13" }),
        ),
      ).toEqual(["2026-12-07", "2026-12-09", "2026-12-11", "2026-12-13"]);
    });

    it("todo dia útil = semanal de segunda a sexta", () => {
      expect(
        datasDaSerie(
          "2026-12-04",
          rec({ tipo: "semanal", dias: [1, 2, 3, 4, 5], vezes: 6 }),
        ),
      ).toEqual([
        "2026-12-04",
        "2026-12-07",
        "2026-12-08",
        "2026-12-09",
        "2026-12-10",
        "2026-12-11",
      ]);
    });

    it("a cada 15 dias = semanal com intervalo 2", () => {
      expect(
        datasDaSerie(
          "2026-12-07",
          rec({ tipo: "semanal", intervalo: 2, dias: [1], vezes: 3 }),
        ),
      ).toEqual(["2026-12-07", "2026-12-21", "2027-01-04"]);
    });

    it("semanal com vários dias e intervalo: as semanas contam a partir da do início", () => {
      // Quarta, 09/12: a segunda da mesma semana (07/12) é anterior e fica fora.
      expect(
        datasDaSerie(
          "2026-12-09",
          rec({ tipo: "semanal", intervalo: 2, dias: [3, 1], vezes: 3 }),
        ),
      ).toEqual(["2026-12-09", "2026-12-21", "2026-12-23"]);
    });

    it("semanal sem dias: o dia da semana do início", () => {
      expect(
        datasDaSerie("2026-12-09", rec({ tipo: "semanal", vezes: 2 })),
      ).toEqual(["2026-12-09", "2026-12-16"]);
    });

    it("mensal no dia 31 cai no último dia dos meses curtos", () => {
      expect(
        datasDaSerie("2026-01-31", rec({ tipo: "mensal", vezes: 4 })),
      ).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
      expect(
        datasDaSerie(
          "2026-01-15",
          rec({ tipo: "mensal", intervalo: 3, vezes: 3 }),
        ),
      ).toEqual(["2026-01-15", "2026-04-15", "2026-07-15"]);
    });

    it("anual em 29/02 vira 28/02 nos anos não bissextos", () => {
      expect(
        datasDaSerie("2028-02-29", rec({ tipo: "anual", vezes: 3 })),
      ).toEqual(["2028-02-29", "2029-02-28", "2030-02-28"]);
    });

    it("sem fim: até 2 anos depois do início", () => {
      const datas = datasDaSerie("2026-01-01", rec({ tipo: "diaria" }));
      expect(datas[0]).toBe("2026-01-01");
      expect(datas[datas.length - 1]).toBe("2027-12-31");
      expect(datas).toHaveLength(730);
      expect(datasDaSerie("2026-03-10", rec({ tipo: "anual" }))).toEqual([
        "2026-03-10",
        "2027-03-10",
      ]);
    });

    it("nunca passa de 800 ocorrências", () => {
      const datas = datasDaSerie(
        "2026-01-01",
        rec({ tipo: "diaria", ate: "2030-12-31" }),
      );
      expect(datas).toHaveLength(LIMITES_DA_REPETICAO.maxOcorrencias);
      expect(LIMITES_DA_REPETICAO.maxOcorrencias).toBe(800);
    });
  });

  describe("ocorrenciasNaJanela (exceções)", () => {
    const serie = rec({ tipo: "diaria", vezes: 10 }); // 01/12 a 10/12
    const janela = { de: "2026-12-03", ate: "2026-12-06" };
    const excecao = (e: Partial<Excecao> & Pick<Excecao, "dataOcorrencia">) =>
      ({ cancelada: false, concluida: null, campos: null, ...e }) as Excecao;

    it("sem exceção: as datas da janela, com a data da série", () => {
      const o = ocorrenciasNaJanela("2026-12-01", serie, [], janela);
      expect(o.map((x) => x.data)).toEqual([
        "2026-12-03",
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
      ]);
      expect(o[0]).toEqual({
        dataOcorrencia: "2026-12-03",
        data: "2026-12-03",
        concluida: null,
        campos: null,
        alteradaSoNesta: false,
      });
    });

    it("cancelada sai; alterada só nela leva os campos; concluída só nela", () => {
      const o = ocorrenciasNaJanela(
        "2026-12-01",
        serie,
        [
          excecao({ dataOcorrencia: "2026-12-04", cancelada: true }),
          excecao({
            dataOcorrencia: "2026-12-05",
            campos: { titulo: "Outro título" },
          }),
          excecao({ dataOcorrencia: "2026-12-06", concluida: true }),
        ],
        janela,
      );
      expect(o.map((x) => x.data)).toEqual([
        "2026-12-03",
        "2026-12-05",
        "2026-12-06",
      ]);
      expect(o[1]).toMatchObject({
        alteradaSoNesta: true,
        campos: { titulo: "Outro título" },
      });
      expect(o[2]).toMatchObject({ concluida: true, alteradaSoNesta: false });
    });

    it("movida dentro da janela, para fora dela e de fora para dentro", () => {
      const o = ocorrenciasNaJanela(
        "2026-12-01",
        serie,
        [
          // dentro → dentro
          excecao({
            dataOcorrencia: "2026-12-03",
            campos: { data: "2026-12-06" },
          }),
          // dentro → fora
          excecao({
            dataOcorrencia: "2026-12-04",
            campos: { data: "2026-12-20" },
          }),
          // fora → dentro
          excecao({
            dataOcorrencia: "2026-12-09",
            campos: { data: "2026-12-05" },
          }),
        ],
        janela,
      );
      expect(o.map((x) => [x.dataOcorrencia, x.data])).toEqual([
        ["2026-12-05", "2026-12-05"],
        ["2026-12-09", "2026-12-05"],
        ["2026-12-03", "2026-12-06"],
        ["2026-12-06", "2026-12-06"],
      ]);
      expect(o.filter((x) => x.alteradaSoNesta)).toHaveLength(2);
    });

    it("exceção de uma data que não é da série é ignorada", () => {
      const o = ocorrenciasNaJanela(
        "2026-12-01",
        rec({ tipo: "semanal", dias: [1], vezes: 2 }),
        [excecao({ dataOcorrencia: "2026-12-08", cancelada: true })],
        { de: "2026-12-01", ate: "2026-12-31" },
      );
      expect(o.map((x) => x.data)).toEqual(["2026-12-07", "2026-12-14"]);
    });
  });

  describe("dividirSerie (este e os seguintes)", () => {
    it("vezes repartidas", () => {
      expect(
        dividirSerie(
          "2026-12-01",
          rec({ tipo: "diaria", vezes: 10 }),
          "2026-12-04",
        ),
      ).toEqual({
        anterior: rec({ tipo: "diaria", vezes: 3 }),
        seguinte: rec({ tipo: "diaria", vezes: 7 }),
      });
    });

    it("com data final: a anterior termina na véspera, a seguinte mantém o fim", () => {
      expect(
        dividirSerie(
          "2026-12-01",
          rec({ tipo: "semanal", dias: [2], ate: "2027-03-01" }),
          "2026-12-15",
        ),
      ).toEqual({
        anterior: rec({ tipo: "semanal", dias: [2], ate: "2026-12-14" }),
        seguinte: rec({ tipo: "semanal", dias: [2], ate: "2027-03-01" }),
      });
    });

    it("sem fim: a anterior termina na véspera e a seguinte continua sem fim", () => {
      expect(
        dividirSerie("2026-12-01", rec({ tipo: "mensal" }), "2027-02-01"),
      ).toEqual({
        anterior: rec({ tipo: "mensal", ate: "2027-01-31" }),
        seguinte: rec({ tipo: "mensal" }),
      });
    });

    it("recusa data fora da série, a primeira data e série sem repetição", () => {
      const serie = rec({ tipo: "diaria", intervalo: 2, vezes: 5 });
      expect(() => dividirSerie("2026-12-01", serie, "2026-12-02")).toThrow(
        RecusaDaRepeticao,
      );
      expect(() => dividirSerie("2026-12-01", serie, "2026-12-01")).toThrow(
        RecusaDaRepeticao,
      );
      expect(() =>
        dividirSerie("2026-12-01", SEM_REPETICAO, "2026-12-01"),
      ).toThrow(RecusaDaRepeticao);
    });
  });
});
