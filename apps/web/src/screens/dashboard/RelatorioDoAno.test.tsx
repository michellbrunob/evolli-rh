/**
 * T223 — a janela do relatório do ano (R-02 a R-06): prévia com período,
 * empresa, capítulos com selo e páginas reais; geração ocupada e com
 * confirmação para fechar; "Relatório pronto" com baixar de novo (sem gerar
 * outra vez) e abrir. Dados sintéticos.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RelatorioDoAno, plural, tamanhoDoArquivo } from "./RelatorioDoAno";
import type { PreviaDoRelatorioApi } from "../../api/relatorioAnualClient";

const PREVIA: PreviaDoRelatorioApi = {
  ano: 2026,
  periodo: { inicio: "2026-01-01", fim: "2026-12-01", ateHoje: true },
  empresa: { nome: "Empresa Sintética Alfa", cnpj: "11.222.333/0001-81" },
  capitulos: [
    {
      numero: "01",
      titulo: "Visão geral",
      selo: { tipo: "parcial", texto: "Dados parciais" },
      paginaInicial: 4,
      paginaFinal: 6,
    },
    {
      numero: "02",
      titulo: "Pessoas",
      selo: { tipo: "completo", texto: "Completo" },
      paginaInicial: 7,
      paginaFinal: 9,
    },
    {
      numero: "03",
      titulo: "Movimentação",
      selo: { tipo: "parcial", texto: "Dados parciais" },
      paginaInicial: 10,
      paginaFinal: 12,
    },
    {
      numero: "04",
      titulo: "Remuneração",
      selo: { tipo: "aguardando", texto: "Aguardando fonte" },
      paginaInicial: 13,
      paginaFinal: 14,
    },
    {
      numero: "05",
      titulo: "Clima e saúde",
      selo: { tipo: "pesquisas", aFazer: 2, texto: "2 pesquisas a fazer" },
      paginaInicial: 15,
      paginaFinal: 18,
    },
  ],
  paginas: 20,
  nomeDoArquivo: "relatorio-do-time-empresa-sintetica-alfa-2026-ate-01-12.pdf",
  segundosEstimados: 3,
};

const NOME = PREVIA.nomeDoArquivo;

function resposta(corpo: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(corpo), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

function pdf() {
  return new Response("%PDF-1.4 sintetico".padEnd(2048, " "), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${NOME}"; filename*=UTF-8''${NOME}`,
      "x-evolli-paginas": "20",
    },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;
let cliques: string[];

beforeEach(() => {
  cliques = [];
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:sintetico"),
      revokeObjectURL: vi.fn(),
    }),
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    cliques.push(this.download);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const rotaDe = (k: number) => String(fetchMock.mock.calls[k]?.[0]);

describe("T223 — janela do relatório do ano", () => {
  it("prévia: período, empresa, CNPJ, capítulos com selo e o rodapé com as páginas", async () => {
    fetchMock.mockResolvedValueOnce(resposta(PREVIA));
    render(<RelatorioDoAno aberto ano={2026} onFechar={() => {}} />);
    const janela = await screen.findByRole("dialog", {
      name: "Relatório do ano 2026",
    });
    await within(janela).findByText("Empresa Sintética Alfa");
    expect(rotaDe(0)).toBe("/v1/dashboard/relatorio-anual/previa?ano=2026");
    expect(
      within(janela).getAllByText("De 1º de janeiro até hoje (01/12/2026)")
        .length,
    ).toBeGreaterThan(0);
    expect(
      within(janela).getByText("CNPJ 11.222.333/0001-81"),
    ).toBeInTheDocument();
    const itens = within(janela).getAllByRole("listitem");
    expect(itens).toHaveLength(5);
    expect(itens[0]).toHaveTextContent("Visão geral");
    expect(itens[0]).toHaveTextContent("Dados parciais");
    expect(itens[0]).toHaveTextContent("págs. 04–06");
    expect(itens[3]).toHaveTextContent("Aguardando fonte");
    expect(itens[4]).toHaveTextContent("2 pesquisas a fazer");
    expect(
      within(janela).getByText("20 páginas · A4 deitado · cerca de 3 segundos"),
    ).toBeInTheDocument();
    expect(
      within(janela).getByRole("button", { name: "Gerar PDF" }),
    ).toBeEnabled();
  });

  it("ano encerrado: até 31 de dezembro", async () => {
    fetchMock.mockResolvedValueOnce(
      resposta({
        ...PREVIA,
        ano: 2025,
        periodo: { inicio: "2025-01-01", fim: "2025-12-31", ateHoje: false },
      }),
    );
    render(<RelatorioDoAno aberto ano={2025} onFechar={() => {}} />);
    expect(
      (await screen.findAllByText("De 1º de janeiro a 31 de dezembro de 2025"))
        .length,
    ).toBeGreaterThan(0);
  });

  it("gerando: botão ocupado; fechar pede confirmação e continuar mantém a janela", async () => {
    fetchMock.mockResolvedValueOnce(resposta(PREVIA));
    fetchMock.mockReturnValueOnce(new Promise<Response>(() => {}));
    const fechar = vi.fn();
    render(<RelatorioDoAno aberto ano={2026} onFechar={fechar} />);
    const janela = await screen.findByRole("dialog", {
      name: "Relatório do ano 2026",
    });
    await within(janela).findByText("Empresa Sintética Alfa");
    fireEvent.click(within(janela).getByRole("button", { name: "Gerar PDF" }));
    const ocupado = await within(janela).findByRole("button", {
      name: "Gerando…",
    });
    expect(ocupado).toHaveAttribute("aria-busy", "true");
    expect(rotaDe(1)).toBe("/v1/dashboard/relatorio-anual.pdf?ano=2026");
    fireEvent.click(within(janela).getByRole("button", { name: "Cancelar" }));
    const confirmacao = await screen.findByRole("alertdialog");
    expect(confirmacao).toHaveTextContent(
      "O relatório ainda está sendo gerado. Cancelar a geração?",
    );
    fireEvent.click(
      within(confirmacao).getByRole("button", { name: "Continuar gerando" }),
    );
    expect(fechar).not.toHaveBeenCalled();
    fireEvent.click(within(janela).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Cancelar geração",
      }),
    );
    expect(fechar).toHaveBeenCalledTimes(1);
  });

  it("pronto: nome, páginas e tamanho; baixar de novo sem gerar outra vez; abrir", async () => {
    fetchMock.mockResolvedValueOnce(resposta(PREVIA));
    fetchMock.mockResolvedValueOnce(pdf());
    const abrir = vi.spyOn(window, "open").mockImplementation(() => null);
    const anunciar = vi.fn();
    render(
      <RelatorioDoAno
        aberto
        ano={2026}
        onFechar={() => {}}
        anunciar={anunciar}
      />,
    );
    const janela = await screen.findByRole("dialog", {
      name: "Relatório do ano 2026",
    });
    await within(janela).findByText("Empresa Sintética Alfa");
    fireEvent.click(within(janela).getByRole("button", { name: "Gerar PDF" }));
    const pronto = await screen.findByRole("dialog", {
      name: "Relatório pronto",
    });
    expect(within(pronto).getByText(NOME)).toBeInTheDocument();
    expect(
      within(pronto).getByText("20 páginas · 2 KB · A4 deitado"),
    ).toBeInTheDocument();
    expect(cliques).toEqual([NOME]);
    expect(anunciar).toHaveBeenLastCalledWith(`Relatório pronto: ${NOME}.`);
    fireEvent.click(
      within(pronto).getByRole("button", { name: "Baixar de novo" }),
    );
    expect(cliques).toEqual([NOME, NOME]);
    // Nada foi gerado de novo: só a prévia e um PDF.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fireEvent.click(within(pronto).getByRole("button", { name: "Abrir" }));
    expect(abrir).toHaveBeenCalledWith("blob:sintetico", "_blank", "noopener");
  });

  it("falha na prévia: alerta e tentar de novo; falha na geração: alerta", async () => {
    fetchMock.mockResolvedValueOnce(resposta({}, { status: 500 }));
    render(<RelatorioDoAno aberto ano={2026} onFechar={() => {}} />);
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível ler os dados do ano.");
    fetchMock.mockResolvedValueOnce(resposta(PREVIA));
    fireEvent.click(
      within(alerta).getByRole("button", { name: "Tentar de novo" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Relatório do ano 2026",
    });
    await within(janela).findByText("Empresa Sintética Alfa");
    fetchMock.mockResolvedValueOnce(resposta({}, { status: 403 }));
    await act(async () => {
      fireEvent.click(
        within(janela).getByRole("button", { name: "Gerar PDF" }),
      );
    });
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Não foi possível gerar o relatório.",
      ),
    );
  });

  it("plural e tamanho em português", () => {
    expect(plural(1, "página", "páginas")).toBe("1 página");
    expect(plural(20, "página", "páginas")).toBe("20 páginas");
    expect(tamanhoDoArquivo(320_512)).toBe("313 KB");
    expect(tamanhoDoArquivo(1_500_000)).toBe("1,4 MB");
    expect(tamanhoDoArquivo(1)).toBe("1 byte");
  });
});
