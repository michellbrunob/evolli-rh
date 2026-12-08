/**
 * T234 — cada pedido da tela vai à chamada certa do servidor, com o aviso
 * de sucesso próprio.
 */
import { describe, expect, it, vi } from "vitest";
import type { ClienteDoCalendario } from "../../api/calendarioClient";
import { avisoDoPedido, executarPedido } from "./gravacaoDoEvento";
import type { PedidoDoCalendario } from "./regrasDoEvento";
import { SEM_REPETICAO } from "./repeticaoDoCalendario";

function cliente() {
  return {
    criarEvento: vi.fn(() => Promise.resolve({ id: "n1" })),
    editarEvento: vi.fn(() => Promise.resolve({ id: "e1" })),
    salvarOcorrencia: vi.fn(() =>
      Promise.resolve({ id: "e1", dataOcorrencia: "2026-12-14" }),
    ),
    dividirSerie: vi.fn(() => Promise.resolve({ id: "n2" })),
    excluirEvento: vi.fn(() => Promise.resolve({ id: "e1" })),
    publicarNoMural: vi.fn(() => Promise.resolve({ publicacaoId: "p1" })),
    editarNoMural: vi.fn(() => Promise.resolve({ publicacaoId: "p1" })),
    excluirDoMural: vi.fn(() => Promise.resolve({ publicacaoId: "p1" })),
  };
}

const CORPO = {
  tipo: "reuniao" as const,
  titulo: "Alinhamento",
  data: "2026-12-14",
  visibilidade: "equipe" as const,
  recorrencia: SEM_REPETICAO,
  participantes: { usuarioIds: [], colaboradorIds: [] },
};
const MURAL = { titulo: "Café", data: "2026-12-14", inicio: "15:00" };

describe("T234 — envio dos pedidos", () => {
  const casos: [PedidoDoCalendario, string, unknown[], string][] = [
    [{ acao: "criar", corpo: CORPO }, "criarEvento", [CORPO], "Evento criado."],
    [
      { acao: "editar-serie", id: "e1", corpo: { titulo: "X" } },
      "editarEvento",
      ["e1", { titulo: "X" }],
      "Evento salvo.",
    ],
    [
      {
        acao: "ocorrencia",
        id: "e1",
        dataOcorrencia: "2026-12-14",
        corpo: { cancelada: true },
      },
      "salvarOcorrencia",
      ["e1", "2026-12-14", { cancelada: true }],
      "Data excluída da série.",
    ],
    [
      { acao: "dividir", id: "e1", corpo: { desde: "2026-12-14" } },
      "dividirSerie",
      ["e1", { desde: "2026-12-14" }],
      "Mudança salva desta data em diante.",
    ],
    [
      { acao: "excluir", id: "e1" },
      "excluirEvento",
      ["e1"],
      "Evento excluído.",
    ],
    [
      { acao: "publicar", corpo: MURAL },
      "publicarNoMural",
      [MURAL],
      "Evento publicado no Mural do Portal.",
    ],
    [
      { acao: "editar-mural", publicacaoId: "p1", corpo: MURAL },
      "editarNoMural",
      ["p1", MURAL],
      "Evento do Mural salvo.",
    ],
    [
      { acao: "excluir-do-mural", publicacaoId: "p1" },
      "excluirDoMural",
      ["p1"],
      "Evento excluído do Mural.",
    ],
  ];

  it.each(casos)("%o → %s", async (pedido, metodo, argumentos, aviso) => {
    const c = cliente();
    await executarPedido(c as unknown as ClienteDoCalendario, pedido);
    const chamados = Object.entries(c).filter(
      ([, fn]) => fn.mock.calls.length > 0,
    );
    expect(chamados.map(([nome]) => nome)).toEqual([metodo]);
    expect(c[metodo as keyof typeof c].mock.calls[0]).toEqual(argumentos);
    expect(avisoDoPedido(pedido)).toBe(aviso);
  });

  it("avisos da tarefa e da exclusão dos seguintes", () => {
    expect(
      avisoDoPedido({
        acao: "criar",
        corpo: { ...CORPO, tipo: "tarefa" },
      }),
    ).toBe("Tarefa criada.");
    expect(
      avisoDoPedido({
        acao: "ocorrencia",
        id: "e1",
        dataOcorrencia: "2026-12-14",
        corpo: { concluida: true },
      }),
    ).toBe("Tarefa concluída nesta data.");
    expect(
      avisoDoPedido({
        acao: "editar-serie",
        id: "e1",
        corpo: { concluida: false },
      }),
    ).toBe("Tarefa reaberta.");
    expect(
      avisoDoPedido({
        acao: "editar-serie",
        id: "e1",
        corpo: { recorrencia: { ...SEM_REPETICAO, tipo: "diaria", vezes: 2 } },
      }),
    ).toBe("Datas excluídas desta em diante.");
  });

  it("a recusa do servidor passa adiante", async () => {
    const c = cliente();
    c.excluirEvento.mockRejectedValueOnce(new Error("recusa"));
    await expect(
      executarPedido(c as unknown as ClienteDoCalendario, {
        acao: "excluir",
        id: "e1",
      }),
    ).rejects.toThrow("recusa");
  });
});
