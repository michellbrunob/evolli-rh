import {
  calcularRecrutamento,
  enpsPorGrupo,
  type VagaDoDashboard,
} from "./complementos-do-dashboard";

/** T247 (AJ-22) — recrutamento e eNPS por departamento (dados sintéticos). */

const vaga = (extra: Partial<VagaDoDashboard> = {}): VagaDoDashboard => ({
  area: "Fiscal",
  publicadaEm: "2026-11-01",
  primeiraContratacaoEm: null,
  candidaturas: [],
  ...extra,
});

describe("T247 (AJ-22) — recrutamento do Dashboard", () => {
  it("funil dos últimos 90 dias: cada pessoa conta até a etapa mais alta que alcançou", () => {
    const r = calcularRecrutamento(
      [
        vaga({
          candidaturas: [
            { etapa: "inscritos", etapaAntesDaReprovacao: null },
            { etapa: "entrevista", etapaAntesDaReprovacao: null },
            { etapa: "reprovados", etapaAntesDaReprovacao: "triagem" },
            { etapa: "aprovados", etapaAntesDaReprovacao: null },
          ],
        }),
        // Publicada há mais de 90 dias: fora do funil.
        vaga({
          publicadaEm: "2026-06-01",
          candidaturas: [{ etapa: "aprovados", etapaAntesDaReprovacao: null }],
        }),
      ],
      "2026-12-14",
    );
    expect(r.funil).toEqual({
      vagas: 1,
      inscritos: 4,
      triagem: 3,
      entrevista: 2,
      aprovados: 1,
    });
  });

  it("tempo até contratar: mediana dos dias das vagas com contratação em 12 meses, e por área", () => {
    const r = calcularRecrutamento(
      [
        vaga({
          publicadaEm: "2026-03-01",
          primeiraContratacaoEm: "2026-03-11",
        }),
        vaga({
          publicadaEm: "2026-04-01",
          primeiraContratacaoEm: "2026-05-01",
        }),
        vaga({
          area: null,
          publicadaEm: "2026-05-01",
          primeiraContratacaoEm: "2026-05-21",
        }),
        // Contratação há mais de 12 meses: fora.
        vaga({
          publicadaEm: "2025-01-01",
          primeiraContratacaoEm: "2025-02-01",
        }),
      ],
      "2026-12-14",
    );
    expect(r.vagasFechadas).toBe(3);
    expect(r.tempoAteContratar).toEqual({ valor: 20, motivo: null });
    expect(r.porArea).toEqual([
      { rotulo: "Fiscal", vagas: 2, dias: 20 },
      { rotulo: "Sem área", vagas: 1, dias: 20 },
    ]);
  });

  it("sem vaga fechada: '—' com o motivo, nunca zero", () => {
    const r = calcularRecrutamento([], "2026-12-14");
    expect(r.tempoAteContratar.valor).toBeNull();
    expect(r.tempoAteContratar.motivo).toBe("sem vagas fechadas");
  });
});

describe("T247 (AJ-22) — eNPS por departamento", () => {
  it("grupo com menos que o mínimo de respostas não aparece; conta os escondidos", () => {
    const r = enpsPorGrupo(
      [
        { grupo: "Operações", nota: 10 },
        { grupo: "Operações", nota: 9 },
        { grupo: "Operações", nota: 3 },
        { grupo: "Fiscal", nota: 10 },
        { grupo: "Fiscal", nota: 10 },
      ],
      3,
    );
    expect(r.itens).toEqual([{ rotulo: "Operações", respostas: 3, enps: 33 }]);
    expect(r.escondidos).toBe(1);
  });
});
