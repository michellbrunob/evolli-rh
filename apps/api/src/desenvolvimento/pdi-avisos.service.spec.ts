import { PdiAvisosService } from "./pdi-avisos.service";

/**
 * T226 (revisão) — lembrete do PDI que não entrou na fila volta para a
 * espera e é tentado de novo; a fila (pedido único) não duplica.
 */
describe("PdiAvisosService.processarLembretes — nada perdido", () => {
  function montar(enfileirar: jest.Mock) {
    const lembrete = { situacao: "aguardando_email" };
    const prisma = {
      pdiLembrete: {
        findMany: jest.fn(async () =>
          lembrete.situacao === "aguardando_email"
            ? [
                {
                  id: "l1",
                  tipo: "antes_da_conversa",
                  data: new Date("2026-12-01T00:00:00Z"),
                  destinatarios: ["colaborador"],
                  pdiId: "p1",
                  conversa: {
                    id: "c1",
                    dataPrevista: new Date("2026-12-04T00:00:00Z"),
                    realizadaEm: null,
                  },
                },
              ]
            : [],
        ),
        updateMany: jest.fn(
          async ({
            where,
            data,
          }: {
            where: { situacao: string };
            data: { situacao: string };
          }) => {
            if (lembrete.situacao !== where.situacao) return { count: 0 };
            lembrete.situacao = data.situacao;
            return { count: 1 };
          },
        ),
      },
      pdi: {
        findUnique: jest.fn(async () => ({
          id: "p1",
          empresaId: "emp",
          titulo: "Plano",
          colaboradorId: "c-1",
          gestorResponsavelId: null,
        })),
      },
      contatoColaborador: {
        findMany: jest.fn(async () => [
          {
            colaboradorId: "c-1",
            emailPessoal: "ana@example.test",
            colaborador: { nome: "Ana Souza" },
          },
        ]),
      },
      empresa: { findUnique: jest.fn(async () => ({ nome: "E" })) },
      colaborador: { findUnique: jest.fn(async () => ({ nome: "Ana Souza" })) },
    };
    return {
      s: new PdiAvisosService(prisma as never, { enfileirar } as never),
      lembrete,
    };
  }
  const agora = new Date("2026-12-02T15:00:00Z");

  it("falha na fila: volta para 'aguardando_email'; na rodada seguinte, sai", async () => {
    const enfileirar = jest
      .fn()
      .mockRejectedValueOnce(new Error("banco fora"))
      .mockResolvedValue({ id: "e1", situacao: "pendente" });
    const { s, lembrete } = montar(enfileirar);
    const r1 = await s.processarLembretes(agora);
    expect(r1.enviados).toBe(0);
    expect(lembrete.situacao).toBe("aguardando_email");
    const r2 = await s.processarLembretes(agora);
    expect(r2.enviados).toBe(1);
    expect(lembrete.situacao).toBe("enviado");
    // Mesmo pedido único nas duas tentativas.
    expect(enfileirar.mock.calls[1][0]).toMatchObject({
      origem: "pdi_lembrete_auto",
      origemId: "c1:antes_da_conversa:2026-12-04",
      unico: true,
    });
  });
});
