import { motivosRecentes } from "./motivos-recentes";

const nome = (codigo: string) => `Motivo ${codigo}`;

describe("T232 — motivos usados recentemente (reprovar)", () => {
  it("os 3 mais usados, do mais para o menos; empate fica com o mais recente", () => {
    const r = motivosRecentes(
      [
        { motivoReprovacao: "vaga_cancelada", motivoProprioId: null },
        { motivoReprovacao: "falta_certificacao", motivoProprioId: null },
        { motivoReprovacao: "falta_certificacao", motivoProprioId: null },
        { motivoReprovacao: "sobrequalificado", motivoProprioId: null },
        { motivoReprovacao: "vaga_cancelada", motivoProprioId: null },
        { motivoReprovacao: "falta_certificacao", motivoProprioId: null },
        { motivoReprovacao: "no_show_entrevista", motivoProprioId: null },
      ],
      [],
      nome,
    );
    expect(r).toEqual([
      {
        codigo: "falta_certificacao",
        nome: "Motivo falta_certificacao",
        vezes: 3,
      },
      { codigo: "vaga_cancelada", nome: "Motivo vaga_cancelada", vezes: 2 },
      { codigo: "sobrequalificado", nome: "Motivo sobrequalificado", vezes: 1 },
    ]);
  });

  it("motivo próprio só se ainda ativo; 'outro' e vazio não entram", () => {
    const r = motivosRecentes(
      [
        { motivoReprovacao: "proprio", motivoProprioId: "p1" },
        { motivoReprovacao: "proprio", motivoProprioId: "p-arquivado" },
        { motivoReprovacao: "proprio", motivoProprioId: "p-arquivado" },
        { motivoReprovacao: "outro", motivoProprioId: null },
        { motivoReprovacao: null, motivoProprioId: null },
      ],
      [{ id: "p1", nome: "Sem disponibilidade aos sábados" }],
      nome,
    );
    expect(r).toEqual([
      { proprioId: "p1", nome: "Sem disponibilidade aos sábados", vezes: 1 },
    ]);
  });
});
