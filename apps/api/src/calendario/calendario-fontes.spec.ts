import { filtroDaJanela } from "./calendario-fontes";

const D = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe("T234 — eventos que podem cair na janela (com limite inferior)", () => {
  it("sem repetição: a data dentro da janela; série: começa até o fim e não terminou antes; data movida para dentro", () => {
    expect(filtroDaJanela({ de: "2026-12-01", ate: "2026-12-31" })).toEqual({
      OR: [
        {
          repeticao: "nenhuma",
          data: { gte: D("2026-12-01"), lte: D("2026-12-31") },
        },
        {
          repeticao: { not: "nenhuma" },
          data: { lte: D("2026-12-31") },
          OR: [{ repeteAte: null }, { repeteAte: { gte: D("2026-12-01") } }],
        },
        {
          excecoes: {
            some: {
              dataNova: { gte: D("2026-12-01"), lte: D("2026-12-31") },
            },
          },
        },
      ],
    });
  });
});
