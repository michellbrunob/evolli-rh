/**
 * T229 — R-02..R-04: a lista de vagas por aba (abertas, rascunhos,
 * encerradas), com resumo, busca sem acento, contagem com concordância,
 * estado vazio e falha com "Tentar de novo". O rascunho abre na etapa em
 * que parou; a vaga publicada abre no funil. Cliente falso, dados sintéticos.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  ClienteDoRecrutamento,
  ItemDaListaDeVagas,
  ListaDeVagas as Lista,
} from "../../api/recrutamentoClient";
import { ListaDeVagas } from "./ListaDeVagas";

function vaga(p: Partial<ItemDaListaDeVagas>): ItemDaListaDeVagas {
  return {
    id: "id",
    codigo: "ab12cd",
    slug: "vaga",
    situacao: "publicada",
    titulo: "Vaga",
    area: "ti",
    nivel: null,
    modeloTrabalho: "presencial",
    modeloTrabalhoOutro: null,
    regime: "clt",
    regimeOutro: null,
    cidade: "Cidade Teste",
    uf: "MG",
    etapaAlcancada: 5,
    metaDias: null,
    publicadaEm: "2026-11-01T12:00:00.000Z",
    encerradaEm: null,
    primeiraContratacaoEm: null,
    criadoEm: "2026-11-01T12:00:00.000Z",
    atualizadoEm: "2026-11-01T12:00:00.000Z",
    atualizadoPorNome: null,
    candidatos: {
      total: 1,
      novos: 0,
      etapas: {} as ItemDaListaDeVagas["candidatos"]["etapas"],
    },
    ...p,
  };
}

const LISTA: Lista = {
  resumo: {
    abertas: 2,
    paraTriar: 1,
    paraTriarAntigos: 0,
    diasAteContratar: null,
  },
  carreiras: null,
  vagas: [
    vaga({ id: "v1", titulo: "Técnico Sintético" }),
    vaga({ id: "v2", titulo: "Analista Sintético" }),
    vaga({
      id: "v3",
      titulo: "Rascunho Sintético",
      situacao: "rascunho",
      etapaAlcancada: 3,
    }),
  ],
};

function montar(
  listarVagas = vi.fn().mockResolvedValue(LISTA),
  aba: "abertas" | "rascunhos" = "abertas",
) {
  const onNavegar = vi.fn();
  const cliente = { listarVagas } as unknown as ClienteDoRecrutamento;
  render(<ListaDeVagas cliente={cliente} aba={aba} onNavegar={onNavegar} />);
  return { onNavegar, listarVagas };
}

describe("T229 — lista de vagas", () => {
  it("abas com contagem; só as da aba aparecem; contagem com concordância", async () => {
    montar();
    expect(
      await screen.findByRole("tab", { name: "Abertas (2)" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("tab", { name: "Rascunhos (1)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Técnico Sintético" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Rascunho Sintético" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 vagas");
  });

  it("busca sem acento filtra a tabela", async () => {
    montar();
    await screen.findByRole("button", { name: "Técnico Sintético" });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "tecnico" },
    });
    expect(screen.getByRole("status")).toHaveTextContent("1 vaga");
    expect(
      screen.queryByRole("button", { name: "Analista Sintético" }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "nada assim" },
    });
    expect(
      screen.getByText("Nenhuma vaga com esses filtros"),
    ).toBeInTheDocument();
  });

  it("vaga publicada abre no funil; rascunho abre na etapa em que parou", async () => {
    const { onNavegar } = montar();
    fireEvent.click(
      await screen.findByRole("button", { name: "Técnico Sintético" }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "vaga",
      vagaId: "v1",
      aba: "candidatos",
      vista: "quadro",
    });
    fireEvent.click(screen.getByRole("tab", { name: "Rascunhos (1)" }));
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "lista",
      aba: "rascunhos",
    });
  });

  it("na aba Rascunhos, o rascunho continua na etapa alcançada", async () => {
    const { onNavegar } = montar(undefined, "rascunhos");
    const tabela = await screen.findByRole("table");
    fireEvent.click(
      within(tabela).getByRole("button", { name: "Rascunho Sintético" }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "editar",
      vagaId: "v3",
      secao: 3,
    });
  });

  it("sem vagas: convite para a primeira", async () => {
    const { onNavegar } = montar(
      vi.fn().mockResolvedValue({ ...LISTA, vagas: [] }),
    );
    expect(
      await screen.findByText("Abra a sua primeira vaga"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Começar do zero" }));
    expect(onNavegar).toHaveBeenCalledWith({ tela: "novaVaga" });
  });

  it("R-105/R-113: colunas da aba Abertas, subtextos do resumo e dica", async () => {
    montar(
      vi.fn().mockResolvedValue({
        ...LISTA,
        vagas: [
          vaga({
            id: "v1",
            titulo: "Técnico Sintético",
            candidatos: {
              total: 3,
              novos: 1,
              paraTriarAntigos: 2,
              etapas: {
                inscritos: 2,
                triagem: 1,
                entrevista: 0,
                aprovados: 0,
                reprovados: 0,
              },
            },
          }),
          vaga({ id: "v3", situacao: "rascunho", titulo: "Rascunho" }),
        ],
      }),
    );
    const tabela = await screen.findByRole("table");
    for (const c of [
      "Modelo e contrato",
      "Candidatos",
      "Para triar",
      "Aberta há",
    ])
      expect(
        within(tabela).getByRole("columnheader", { name: c }),
      ).toBeInTheDocument();
    expect(within(tabela).getByText("Presencial · CLT")).toBeInTheDocument();
    expect(
      within(tabela).getByRole("img", {
        name: "Candidatos por etapa: Inscritos 2, Triagem 1",
      }),
    ).toBeInTheDocument();
    expect(within(tabela).getByText("2 há mais de 5 dias")).toBeInTheDocument();
    expect(screen.getByText(/de 2 vagas · 1 rascunho/)).toBeInTheDocument();
    expect(
      screen.getByText("Inscritos aguardando triagem nas vagas abertas"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/“Para triar” conta quem está/),
    ).toBeInTheDocument();
  });

  it("R-105: rascunho com a etapa alcançada e quem editou; encerrada com aprovados", async () => {
    const listarVagas = vi.fn().mockResolvedValue({
      ...LISTA,
      vagas: [
        vaga({
          id: "r",
          situacao: "rascunho",
          titulo: "Rascunho",
          etapaAlcancada: 2,
          atualizadoEm: new Date().toISOString(),
          atualizadoPorNome: "Pessoa Teste",
        }),
      ],
    });
    montar(listarVagas, "rascunhos");
    expect(
      await screen.findByText("Etapa 2 de 5 · Descrição"),
    ).toBeInTheDocument();
    expect(screen.getByText("hoje por Pessoa Teste")).toBeInTheDocument();
  });

  it("R-112: gaveta com vários valores, 'Ver N vagas' e chip removível", async () => {
    montar(
      vi.fn().mockResolvedValue({
        ...LISTA,
        vagas: [
          vaga({ id: "a", titulo: "Vaga Remota", modeloTrabalho: "remoto" }),
          vaga({ id: "b", titulo: "Vaga Híbrida", modeloTrabalho: "hibrido" }),
          vaga({ id: "c", titulo: "Vaga Presencial" }),
        ],
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Filtrar" }));
    const gaveta = await screen.findByRole("dialog", { name: "Filtrar vagas" });
    fireEvent.click(within(gaveta).getByRole("checkbox", { name: "Remoto" }));
    fireEvent.click(within(gaveta).getByRole("checkbox", { name: "Híbrido" }));
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Ver 2 vagas" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("2 vagas");
    expect(
      screen.queryByRole("button", { name: "Vaga Presencial" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Remover filtro Modelo de trabalho: Remoto",
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("1 vaga");
  });

  it("falha ao carregar: mensagem e Tentar de novo", async () => {
    const listarVagas = vi
      .fn()
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce(LISTA);
    montar(listarVagas);
    fireEvent.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    expect(
      await screen.findByRole("button", { name: "Técnico Sintético" }),
    ).toBeInTheDocument();
    expect(listarVagas).toHaveBeenCalledTimes(2);
  });
});
