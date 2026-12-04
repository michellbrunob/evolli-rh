import {
  destinatariosDosColaboradores,
  filtroDeVinculoAtivo,
} from "./destinatarios";

/** T226 (revisão) — o gestor desligado não recebe aviso. */
describe("destinatários com vínculo ativo", () => {
  const hoje = new Date("2026-12-03T00:00:00Z");

  it("vínculo ativo na empresa, sem desligamento ou com desligamento futuro", () => {
    expect(filtroDeVinculoAtivo("emp", hoje)).toEqual({
      some: {
        empresaId: "emp",
        situacao: "ativo",
        OR: [{ dataDesligamento: null }, { dataDesligamento: { gt: hoje } }],
      },
    });
  });

  it("com a opção, a consulta exige o vínculo ativo; sem ela, nada muda", async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const db = { contatoColaborador: { findMany } } as never;
    await destinatariosDosColaboradores(db, "emp", ["g1"], {
      comVinculoAtivo: true,
      hoje,
    });
    expect(findMany.mock.calls[0][0].where.colaborador).toEqual({
      vinculos: filtroDeVinculoAtivo("emp", hoje),
    });
    await destinatariosDosColaboradores(db, "emp", ["c1"]);
    expect(findMany.mock.calls[1][0].where.colaborador).toBeUndefined();
  });
});
