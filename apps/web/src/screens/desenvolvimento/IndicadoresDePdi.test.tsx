/**
 * T218 (P2-05) — a página "Indicadores de PDI": abas Visão geral e
 * Eficácia, poucos dados (4 números e os limites), filtros e exportação.
 * Dados sintéticos.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ItemDaListaDePdis } from "../../api/listaDePdisClient";
import { MENSAGEM_EXPORTACAO_NAO_REGISTRADA } from "../../api/exportacoesClient";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../test/registroDeExportacao";
import { baixarArquivo } from "../dashboard/exportacao";
import { ProvedorDeAvisos } from "../pesquisas/avisos";
import { lerAbasXlsx } from "../pessoas/importacao/planilhaXlsx";
import {
  ITEM_ATIVO,
  ITEM_CONCLUIDO,
  ITEM_RASCUNHO,
  lista,
  servicoFalso,
} from "./dadosDeTeste";
import {
  IndicadoresDePdi,
  calcularIndicadores,
  planilhaDosIndicadores,
} from "./IndicadoresDePdi";

vi.mock("../dashboard/exportacao", async (original) => {
  const actual = await original<typeof import("../dashboard/exportacao")>();
  return { ...actual, baixarArquivo: vi.fn() };
});

const BASE = lista().indicadores;

const ativo = (id: string, extra: Partial<ItemDaListaDePdis> = {}) => ({
  ...ITEM_ATIVO,
  id,
  colaborador: { id: `pes-${id}`, nome: `Pessoa ${id} Teste` },
  ...extra,
});

const CONCLUIDO: ItemDaListaDePdis = {
  ...ITEM_CONCLUIDO,
  resultado: {
    atingidos: 1,
    parciais: 2,
    naoAtingidos: 4,
    totalPontos: 7,
    naoEntregues: 13,
  },
  entregaveis: {
    total: 16,
    concluidos: 3,
    paraConferir: 0,
    pendentes: 0,
    naoEntregues: 13,
  },
};

function montar(itens: ItemDaListaDePdis[]) {
  const servico = servicoFalso({
    listarPdis: vi.fn(async () => lista(itens, { total: itens.length })),
  });
  const onNavegar = vi.fn();
  render(
    <ProvedorDeAvisos>
      <IndicadoresDePdi servico={servico} onNavegar={onNavegar} />
    </ProvedorDeAvisos>,
  );
  return { servico, onNavegar };
}

describe("calcularIndicadores", () => {
  it("números do topo: em andamento, progresso, conversas e para conferir", () => {
    const i = calcularIndicadores(
      [
        ativo("a", { progresso: 40, conversas: { total: 3, realizadas: 1 } }),
        ativo("b", {
          progresso: 20,
          conversas: { total: 3, realizadas: 0 },
          alertas: { ...ITEM_ATIVO.alertas, semAcompanhamento: true },
          entregaveis: { ...ITEM_ATIVO.entregaveis, paraConferir: 2 },
        }),
        ITEM_RASCUNHO,
      ],
      BASE,
    );
    expect(i.emAndamento).toBe(2);
    expect(i.progressoMedio).toBe(30);
    expect(i.conversasEmDia).toBe(50);
    expect(i.paraConferir).toBe(2);
    expect(i.entregaveis).toBe(10);
    expect(i.situacao).toMatchObject({ em_andamento: 2, rascunho: 1 });
  });

  it("por gestor só com 3 PDIs ou mais; os demais contam como ocultos", () => {
    const outro = { id: "ges-2", nome: "Gestora Dois Teste" };
    const i = calcularIndicadores(
      [
        ativo("a"),
        ativo("b"),
        ativo("c", { progresso: 70 }),
        ativo("d", { gestorResponsavel: outro }),
      ],
      BASE,
    );
    expect(i.porGestor).toEqual([
      {
        id: "ges-1",
        nome: "Bruno Gestor Teste",
        pdis: 3,
        progressoMedio: 50,
        semAcompanhamento: 0,
      },
    ]);
    expect(i.gestoresOcultos).toBe(1);
  });

  it("eficácia: pontos e entregáveis dos concluídos (arquivados também)", () => {
    const i = calcularIndicadores(
      [CONCLUIDO, { ...CONCLUIDO, id: "x", arquivado: true }, ITEM_ATIVO],
      BASE,
    );
    expect(i.eficacia).toMatchObject({
      concluidos: 2,
      pontos: 14,
      atingidos: 2,
      parciais: 4,
      naoAtingidos: 8,
      entregaveis: 32,
      entregaveisConcluidos: 6,
    });
    expect(i.situacao.arquivado).toBe(1);
  });
});

describe("IndicadoresDePdi", () => {
  it("poucos dados: 4 números, os limites e a lista de PDIs em andamento", async () => {
    const { onNavegar } = montar([ITEM_ATIVO, ITEM_RASCUNHO]);
    expect(
      screen.getByRole("heading", { level: 1, name: "Indicadores de PDI" }),
    ).toBeInTheDocument();
    const numeros = await screen.findByRole("region", { name: "Números" });
    expect(numeros).toHaveTextContent("PDIs em andamento1de 7 ativos");
    expect(numeros).toHaveTextContent("Progresso médio40%");
    expect(numeros).toHaveTextContent("Conversas em dia");
    expect(numeros).toHaveTextContent("Entregáveis para conferir0");
    expect(
      screen.getByRole("heading", { name: "Ainda há poucos dados" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("A partir de 3 PDIs em andamento. Faltam 2."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ana Teste Lima/ }));
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "pdi", id: "pdi-1" });
    fireEvent.click(
      screen.getByRole("button", { name: "Voltar à lista de PDIs" }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({ tela: "lista" });
  });

  it("com 3 PDIs em andamento: situação, categorias e ritmo por gestor", async () => {
    montar([ativo("a"), ativo("b"), ativo("c")]);
    expect(
      await screen.findByRole("heading", { name: "Situação dos PDIs" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Categorias trabalhadas" }),
    ).toBeInTheDocument();
    const tabela = screen.getByRole("table");
    expect(tabela).toHaveTextContent("Bruno Gestor Teste3");
    expect(screen.queryByText("Ainda há poucos dados")).toBeNull();
  });

  it("aba Eficácia: resultado dos pontos e avaliação ainda sem dados", async () => {
    montar([CONCLUIDO]);
    await screen.findByRole("region", { name: "Números" });
    fireEvent.click(screen.getByRole("tab", { name: "Eficácia" }));
    const eficacia = screen.getByRole("region", { name: "Eficácia" });
    expect(eficacia).toHaveTextContent("PDIs concluídos1PDI");
    expect(eficacia).toHaveTextContent("Pontos atingidos14%");
    expect(eficacia).toHaveTextContent("Ainda sem dados");
    expect(
      screen.getByRole("heading", { name: "Resultado dos pontos" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/concluídos · 3 de 16 entregáveis/),
    ).toBeInTheDocument();
  });

  it("Eficácia sem concluídos: estado vazio", async () => {
    montar([ITEM_ATIVO]);
    await screen.findByRole("region", { name: "Números" });
    fireEvent.click(screen.getByRole("tab", { name: "Eficácia" }));
    expect(
      screen.getByRole("heading", { name: "Ainda sem PDIs concluídos" }),
    ).toBeInTheDocument();
  });

  it("Filtrar por gestor pede os PDIs do gestor", async () => {
    const { servico } = montar([ITEM_ATIVO]);
    await screen.findByRole("region", { name: "Números" });
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const painel = screen.getByRole("group", {
      name: "Filtros dos indicadores",
    });
    fireEvent.click(
      within(painel).getByRole("radio", { name: /Bruno Gestor Teste/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Aplicar filtros" }));
    await waitFor(() =>
      expect(vi.mocked(servico.listarPdis)).toHaveBeenLastCalledWith(
        expect.objectContaining({ gestorId: ["ges-1"] }),
      ),
    );
  });

  it("Exportar: Excel com uma aba por leitura; PDF desabilitado", async () => {
    vi.mocked(baixarArquivo).mockClear();
    montar([ITEM_ATIVO, CONCLUIDO]);
    await screen.findByRole("region", { name: "Números" });
    fireEvent.pointerDown(screen.getByRole("button", { name: /^Exportar/ }), {
      button: 0,
      ctrlKey: false,
    });
    const menu = await screen.findByRole("menu");
    expect(
      within(menu).getByRole("menuitem", { name: /Relatório em PDF/ }),
    ).toHaveAttribute("aria-disabled", "true");
    await act(async () => {
      fireEvent.click(
        within(menu).getByRole("menuitem", { name: /Dados em Excel/ }),
      );
    });
    await waitFor(() => expect(baixarArquivo).toHaveBeenCalledTimes(1));
    esperarRegistroAntesDe(baixarArquivo, "indicadores_de_pdi");
    const [bytes] = vi.mocked(baixarArquivo).mock.calls[0]!;
    const abas = await lerAbasXlsx(bytes as Uint8Array);
    expect(Object.keys(abas)).toEqual([
      "Visão geral",
      "Por gestor",
      "Eficácia",
    ]);
    expect(abas["Eficácia"]![1]).toEqual(["PDIs concluídos", "1"]);
  });

  it("Exportar sem registro na trilha: a planilha não sai e o aviso de erro aparece (R-227)", async () => {
    vi.mocked(baixarArquivo).mockClear();
    falharORegistroDaExportacao();
    montar([ITEM_ATIVO, CONCLUIDO]);
    await screen.findByRole("region", { name: "Números" });
    fireEvent.pointerDown(screen.getByRole("button", { name: /^Exportar/ }), {
      button: 0,
      ctrlKey: false,
    });
    const menu = await screen.findByRole("menu");
    await act(async () => {
      fireEvent.click(
        within(menu).getByRole("menuitem", { name: /Dados em Excel/ }),
      );
    });
    expect(
      await screen.findByText(MENSAGEM_EXPORTACAO_NAO_REGISTRADA),
    ).toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();
  });

  it("planilha dos indicadores: conversas sem dados viram '—'", async () => {
    const abas = await lerAbasXlsx(
      planilhaDosIndicadores(calcularIndicadores([ITEM_RASCUNHO], BASE)),
    );
    expect(abas["Visão geral"]).toContainEqual(["Conversas em dia (%)", "—"]);
  });
});
