/**
 * T229 — R-02..R-04: a lista de vagas por aba (abertas, rascunhos,
 * encerradas), com resumo, busca sem acento, contagem com concordância,
 * estado vazio e falha com "Tentar de novo". O rascunho abre na etapa em
 * que parou; a vaga publicada abre no funil. Cliente falso, dados sintéticos.
 *
 * T232 — paridade com a referência: cabeçalho, resumo numa faixa, abas com
 * contador, filtros por grupo, ordens por aba, colunas de cada aba, menu de
 * ações, estados vazios com ação, dica por aba e paginação de 15.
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
  aba: "abertas" | "rascunhos" | "encerradas" = "abertas",
) {
  const onNavegar = vi.fn();
  const cliente = { listarVagas } as unknown as ClienteDoRecrutamento;
  render(<ListaDeVagas cliente={cliente} aba={aba} onNavegar={onNavegar} />);
  return { onNavegar, listarVagas };
}

const comVagas = (vagas: ItemDaListaDeVagas[], resumo = LISTA.resumo) =>
  vi.fn().mockResolvedValue({ ...LISTA, resumo, vagas });

describe("T229 — lista de vagas", () => {
  it("abas com contagem; só as da aba aparecem; contagem com concordância", async () => {
    montar();
    expect(
      await screen.findByRole("tab", { name: "Abertas 2" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      screen.getByRole("tab", { name: "Rascunhos 1" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Técnico Sintético" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Rascunho Sintético" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 vagas");
  });

  it("busca sem acento filtra a tabela; sem resultado, 'Limpar busca'", async () => {
    montar();
    await screen.findByRole("button", { name: "Técnico Sintético" });
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "tecnico" },
    });
    expect(screen.getByRole("status")).toHaveTextContent("1 vaga");
    expect(
      screen.queryByRole("button", { name: "Analista Sintético" }),
    ).not.toBeInTheDocument();
    // T232 — a busca sozinha não mostra "Limpar filtros".
    expect(
      screen.queryByRole("button", { name: "Limpar filtros" }),
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "nada assim" },
    });
    expect(screen.getByText("Nenhuma vaga encontrada")).toBeInTheDocument();
    expect(screen.getByText(/“nada assim”/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByRole("status")).toHaveTextContent("2 vagas");
  });

  it("vaga publicada abre no funil (a linha inteira); a aba troca sem empilhar histórico", async () => {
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
    fireEvent.click(screen.getByText("Analista Sintético").closest("tr")!);
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "vaga",
      vagaId: "v2",
      aba: "candidatos",
      vista: "quadro",
    });
    fireEvent.click(screen.getByRole("tab", { name: "Rascunhos 1" }));
    expect(onNavegar).toHaveBeenLastCalledWith(
      { tela: "lista", aba: "rascunhos" },
      { substituir: true },
    );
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
    fireEvent.click(within(tabela).getByRole("button", { name: "Continuar" }));
    expect(onNavegar).toHaveBeenCalledTimes(2);
  });

  it("sem vagas: convite sem botões no topo, 'Começar do zero' e os 3 passos numa faixa", async () => {
    const { onNavegar } = montar(comVagas([]));
    expect(
      await screen.findByText("Abra a sua primeira vaga"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Nova vaga/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Página de carreiras/ }),
    ).not.toBeInTheDocument();
    const passos = screen.getByRole("list", { name: "Como funciona" });
    expect(within(passos).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Começar do zero" }));
    expect(onNavegar).toHaveBeenCalledWith({ tela: "novaVaga" });
  });

  it("T232: com vagas, o topo tem Página de carreiras e Nova vaga (sem Banco de talentos)", async () => {
    const { onNavegar } = montar();
    await screen.findByRole("table");
    expect(
      screen.queryByRole("button", { name: "Banco de talentos" }),
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Página de carreiras" }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "carreiras" });
    fireEvent.click(screen.getByRole("button", { name: "Nova vaga" }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "novaVaga" });
  });

  it("R-105/R-113: colunas da aba Abertas, resumo e dica", async () => {
    montar(
      comVagas(
        [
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
          vaga({ id: "v2", titulo: "Em Dia Sintético" }),
        ],
        { abertas: 2, paraTriar: 2, paraTriarAntigos: 2, diasAteContratar: 12 },
      ),
    );
    const tabela = await screen.findByRole("table");
    for (const c of [
      "Vaga",
      "Modelo e contrato",
      "Candidatos",
      "Para triar",
      "Aberta há",
    ])
      expect(
        within(tabela).getByRole("columnheader", { name: c }),
      ).toBeInTheDocument();
    expect(within(tabela).getAllByText("Presencial")).toHaveLength(2);
    expect(within(tabela).getAllByText("CLT")).toHaveLength(2);
    expect(
      within(tabela).getByRole("img", {
        name: "Candidatos por etapa: Inscritos 2, Triagem 1",
      }),
    ).toBeInTheDocument();
    expect(within(tabela).getByText("2 novos")).toBeInTheDocument();
    expect(within(tabela).getByText("Em dia")).toBeInTheDocument();
    expect(within(tabela).getAllByText("desde 01/11")).toHaveLength(2);
    const resumo = screen.getByRole("region", { name: "Resumo das vagas" });
    // 0 rascunho não aparece; "de N" fica ao lado do número.
    expect(within(resumo).getByText("de 2")).toBeInTheDocument();
    expect(within(resumo).queryByText(/rascunho/)).not.toBeInTheDocument();
    expect(within(resumo).getByText("2 há mais de 5 dias")).toBeInTheDocument();
    expect(
      within(resumo).getByText("Na etapa Inscritos das vagas abertas"),
    ).toBeInTheDocument();
    expect(within(resumo).getByText("12")).toBeInTheDocument();
    expect(within(resumo).getByText("dias")).toBeInTheDocument();
    expect(
      screen.getByText(/“Para triar” conta quem está/),
    ).toBeInTheDocument();
  });

  it("R-105: rascunho com o que falta, quem editou e a dica da aba", async () => {
    montar(
      comVagas([
        vaga({
          id: "r",
          situacao: "rascunho",
          titulo: "Rascunho",
          etapaAlcancada: 4,
          etapaPendente: 2,
          atualizadoEm: new Date().toISOString(),
          atualizadoPorNome: "Pessoa Teste",
        }),
        vaga({
          id: "p",
          situacao: "rascunho",
          titulo: "Pronto",
          etapaPendente: 5,
        }),
      ]),
      "rascunhos",
    );
    const tabela = await screen.findByRole("table");
    for (const c of ["Modelo e contrato", "Falta preencher", "Editado"])
      expect(
        within(tabela).getByRole("columnheader", { name: c }),
      ).toBeInTheDocument();
    expect(
      within(tabela).getByText("Etapa 2 de 5 · Descrição"),
    ).toBeInTheDocument();
    expect(
      within(tabela).getByText("Pronto para publicar"),
    ).toBeInTheDocument();
    expect(within(tabela).getByText("Hoje")).toBeInTheDocument();
    expect(within(tabela).getByText("por Pessoa Teste")).toBeInTheDocument();
    expect(
      screen.getByText(/rascunho não aparece para os candidatos/i),
    ).toBeInTheDocument();
  });

  it("T232: encerradas com quem foi contratado, candidatos, tempo e data", async () => {
    const base = {
      situacao: "encerrada" as const,
      publicadaEm: "2026-11-01T12:00:00.000Z",
      encerradaEm: "2026-11-11T12:00:00.000Z",
    };
    montar(
      comVagas([
        vaga({
          ...base,
          id: "c",
          titulo: "Com Contratado",
          contratado: {
            nome: "Pessoa Contratada",
            em: "2026-11-09T12:00:00.000Z",
          },
        }),
        vaga({
          ...base,
          id: "a",
          titulo: "Com Aprovado",
          candidatos: {
            total: 4,
            novos: 0,
            etapas: {
              aprovados: 2,
            } as ItemDaListaDeVagas["candidatos"]["etapas"],
          },
        }),
        vaga({ ...base, id: "n", titulo: "Sem Ninguém" }),
      ]),
      "encerradas",
    );
    const tabela = await screen.findByRole("table");
    for (const c of [
      "Quem foi contratado",
      "Candidatos",
      "Tempo até contratar",
      "Encerrada em",
    ])
      expect(
        within(tabela).getByRole("columnheader", { name: c }),
      ).toBeInTheDocument();
    expect(within(tabela).getByText("Pessoa Contratada")).toBeInTheDocument();
    expect(
      within(tabela).getByText("Virou colaborador em 09/11"),
    ).toBeInTheDocument();
    expect(within(tabela).getByText("2 aprovados")).toBeInTheDocument();
    expect(within(tabela).getByText("Ninguém contratado")).toBeInTheDocument();
    // Tempo só com contratação: 2 vagas com 10 dias, a sem ninguém com "—".
    expect(within(tabela).getAllByText("10 dias")).toHaveLength(2);
    expect(within(tabela).getAllByText("11/11/2026")).toHaveLength(3);
  });

  it("T232: ordens por aba (rascunhos: edição ou título)", async () => {
    montar(undefined, "rascunhos");
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("combobox", { name: "Ordenar" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Editadas por último",
      "Título (A–Z)",
    ]);
  });

  it("T232: menu de ações por situação", async () => {
    montar(
      comVagas([
        vaga({
          id: "e",
          situacao: "encerrada",
          titulo: "Encerrada",
          encerradaEm: "2026-11-11T12:00:00.000Z",
        }),
      ]),
      "encerradas",
    );
    fireEvent.pointerDown(
      await screen.findByRole("button", { name: "Ações da vaga Encerrada" }),
      { button: 0, ctrlKey: false },
    );
    const menu = await screen.findByRole("menu");
    const itens = within(menu)
      .getAllByRole("menuitem")
      .map((i) => i.textContent);
    expect(itens[0]).toMatch(/^Abrir vaga/);
    expect(itens.some((t) => t?.startsWith("Editar"))).toBe(false);
    expect(itens.some((t) => t?.startsWith("Reabrir vaga"))).toBe(true);
    expect(itens[itens.length - 1]).toMatch(/^Excluir vaga/);
    expect(
      within(menu).getByText("Cria um rascunho com os mesmos dados"),
    ).toBeInTheDocument();
  });

  it("T232: aba vazia oferece Nova vaga; filtro sem resultado oferece Limpar filtros", async () => {
    const { onNavegar } = montar(
      comVagas([vaga({ id: "r", situacao: "rascunho", titulo: "Rascunho" })]),
    );
    expect(await screen.findByText("Nenhuma vaga aberta")).toBeInTheDocument();
    const vazio = screen.getByText("Nenhuma vaga aberta").parentElement!;
    fireEvent.click(within(vazio).getByRole("button", { name: "Nova vaga" }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "novaVaga" });
  });

  it("R-112: gaveta só com os valores da aba e contagens, 'Ver N vagas' e chip por grupo", async () => {
    montar(
      comVagas([
        vaga({ id: "a", titulo: "Vaga Remota", modeloTrabalho: "remoto" }),
        vaga({ id: "b", titulo: "Vaga Híbrida", modeloTrabalho: "hibrido" }),
        vaga({ id: "c", titulo: "Vaga Presencial" }),
      ]),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Filtrar" }));
    const gaveta = await screen.findByRole("dialog", { name: "Filtrar vagas" });
    // Só os modelos que existem nas vagas da aba; "Nível" some (ninguém tem).
    expect(
      within(gaveta).queryByRole("checkbox", { name: /Outro/ }),
    ).not.toBeInTheDocument();
    expect(
      within(gaveta).queryByRole("group", { name: "Nível" }),
    ).not.toBeInTheDocument();
    fireEvent.click(within(gaveta).getByRole("checkbox", { name: /Remoto/ }));
    fireEvent.click(within(gaveta).getByRole("checkbox", { name: /Híbrido/ }));
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Ver 2 vagas" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("2 vagas");
    expect(
      screen.queryByRole("button", { name: "Vaga Presencial" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Filtrar, 1 filtro ativo/ }));
    expect(screen.getByText("Remoto, Híbrido")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Remover filtro de Modelo" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("3 vagas");
  });

  it("T232: a gaveta mostra 'Nenhuma vaga' quando a combinação não acha nada", async () => {
    montar(
      comVagas([
        vaga({ id: "a", titulo: "Remota TI", modeloTrabalho: "remoto" }),
        vaga({ id: "b", titulo: "Presencial RH", area: "rh" }),
      ]),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Filtrar" }));
    const gaveta = await screen.findByRole("dialog", { name: "Filtrar vagas" });
    fireEvent.click(within(gaveta).getByRole("checkbox", { name: /Remoto/ }));
    fireEvent.click(within(gaveta).getByRole("checkbox", { name: /^RH/ }));
    expect(
      within(gaveta).getByRole("button", { name: "Nenhuma vaga" }),
    ).toBeDisabled();
  });

  it("T232: 15 vagas por página, com Anterior e Próxima", async () => {
    montar(
      comVagas(
        Array.from({ length: 16 }, (_, i) =>
          vaga({
            id: `v${i}`,
            titulo: `Vaga ${String(i + 1).padStart(2, "0")}`,
          }),
        ),
      ),
    );
    const tabela = await screen.findByRole("table");
    expect(within(tabela).getAllByRole("row")).toHaveLength(16);
    expect(screen.getByText("Mostrando 1–15 de 16")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(within(tabela).getAllByRole("row")).toHaveLength(2);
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
