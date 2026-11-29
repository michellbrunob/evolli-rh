import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listarDocumentosDoColaborador,
  listarDocumentosEsperados,
  listarTiposDeDocumento,
  removerDocumentoDoColaborador,
  revisarDocumentoDoColaborador,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import { ArquivosDoColaborador } from "./ArquivosDoColaborador";
import { pedirFocoNoDocumento } from "./documentosDoColaborador";

/**
 * T217 — 1ª revisão lado a lado da edição › Documentos: menu agrupado
 * (R1-09), avisos flutuantes (R1-08), recusas da revisão (R1-04), janela de
 * motivo (R1-11), foco pedido pela ficha (R1-12), nomes acessíveis (R1-14)
 * e o hover dos botões de ícone (R1-13). Arquivos sintéticos; API simulada.
 */
vi.mock("../../../api/colaboradoresClient");

const COLABORADOR = "33333333-3333-3333-3333-333333333333";

const esperado = (
  chave: DocumentoEsperadoApi["categoria"],
  rotulo: string,
): DocumentoEsperadoApi => ({
  chave,
  categoria: chave,
  tipoPersonalizadoId: null,
  rotulo,
  grupo: "lei",
  exigencia: "obrigatorio",
  dica: null,
  norma: null,
});

const CLT: ListaEsperadaApi = {
  tipoVinculo: "clt",
  itens: [esperado("rg", "RG"), esperado("cpf", "CPF")],
};

const doc = (
  id: string,
  categoria: DocumentoColaboradorApi["categoria"],
  sobre: Partial<DocumentoColaboradorApi> = {},
): DocumentoColaboradorApi => ({
  id,
  categoria,
  nome: null,
  estado: "aprovado",
  formato: "pdf",
  tamanhoBytes: 2048,
  versao: 1,
  enviadoEm: "2026-11-28T12:00:00.000Z",
  verificadoEm: "2026-11-28T12:00:01.000Z",
  ...sobre,
});

const aguardandoRg = () =>
  doc("d-rg", "rg", {
    origem: "portal",
    nomeArquivo: "rg.pdf",
    revisao: { situacao: "aguardando_revisao", motivo: null, revisadoEm: null },
  });

const linhaDe = (nome: string) =>
  screen.getByText(nome, { selector: ".documentos__nome" }).closest("li")!;

const abrirMenu = (botao: HTMLElement) =>
  fireEvent.pointerDown(botao, {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });

const itensDoMenu = async (nome: string) => {
  abrirMenu(
    within(linhaDe(nome)).getByRole("button", { name: `Mais ações: ${nome}` }),
  );
  return screen.findAllByRole("menuitem");
};

const montar = () =>
  render(<ArquivosDoColaborador colaboradorId={COLABORADOR} podeOperar />);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperados).mockResolvedValue(CLT);
  vi.mocked(listarTiposDeDocumento).mockResolvedValue([]);
  vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([aguardandoRg()]);
});

describe("ArquivosDoColaborador (T217) — 1ª revisão", () => {
  it("R1-09: revisão e arquivo em grupos separados; Remover em perigo com lixeira; Trocar com ícone", async () => {
    montar();
    await screen.findByText("Vínculo:");
    const itens = await itensDoMenu("RG");
    expect(itens.map((i) => i.textContent)).toEqual([
      "Aprovar",
      "Reprovar",
      "Pedir correção",
      "Trocar arquivo",
      "Remover",
    ]);
    const menu = screen.getByRole("menu");
    const filhos = Array.from(menu.children);
    const separador = within(menu).getByRole("separator");
    expect(filhos.indexOf(separador)).toBe(filhos.indexOf(itens[3]!) - 1);
    expect(itens[4]).toHaveClass("documentos__item-perigo");
    expect(itens[4]!.querySelector("[data-icone-do-item] svg")).not.toBeNull();
    expect(itens[3]!.querySelector("[data-icone-do-item] svg")).not.toBeNull();
  });

  it("R1-09: sem revisão pendente, nenhum separador antes de Trocar arquivo", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-rg", "rg"),
    ]);
    montar();
    await screen.findByText("Vínculo:");
    const itens = await itensDoMenu("RG");
    expect(itens.map((i) => i.textContent)).toEqual([
      "Trocar arquivo",
      "Remover",
    ]);
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("R1-14: Ver e Baixar com o mesmo nome acessível da ficha", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(
      within(linhaDe("RG")).getByRole("button", { name: "Ver RG" }),
    ).toBeInTheDocument();
    expect(
      within(linhaDe("RG")).getByRole("button", { name: "Baixar RG" }),
    ).toBeInTheDocument();
  });

  it("R1-04: revisão já feita por outra pessoa: aviso de erro claro e lista recarregada", async () => {
    vi.mocked(revisarDocumentoDoColaborador).mockRejectedValue(
      Object.assign(new Error("x"), {
        status: 422,
        codigo: "documento_revisao_indisponivel",
      }),
    );
    montar();
    await screen.findByText("Vínculo:");
    await itensDoMenu("RG");
    fireEvent.click(screen.getByRole("menuitem", { name: "Aprovar" }));
    const aviso = (
      await screen.findByText(
        "Este documento já foi revisado. A lista foi atualizada.",
      )
    ).closest('[role="alert"]');
    expect(aviso).toHaveClass("aviso-flutuante--erro");
    await waitFor(() =>
      expect(listarDocumentosDoColaborador).toHaveBeenCalledTimes(2),
    );
    expect(screen.queryByText(/Tente de novo/)).toBeNull();
  });

  it("R1-08: remover com sucesso mostra o aviso flutuante de sucesso; nada de texto solto no topo", async () => {
    vi.mocked(removerDocumentoDoColaborador).mockResolvedValue();
    const { container } = montar();
    await screen.findByText("Vínculo:");
    await itensDoMenu("RG");
    fireEvent.click(screen.getByRole("menuitem", { name: "Remover" }));
    fireEvent.click(
      within(
        await screen.findByRole("alertdialog", { name: "Remover documento?" }),
      ).getByRole("button", { name: "Remover" }),
    );
    const aviso = (
      await screen.findByText("RG saiu da lista de documentos.")
    ).closest('[role="status"]');
    expect(aviso).toHaveClass("aviso-flutuante");
    expect(
      container.querySelector('.documentos__secao [aria-live="polite"]'),
    ).toBeNull();
  });

  it("R1-08: falha ao remover vira aviso flutuante de erro", async () => {
    vi.mocked(removerDocumentoDoColaborador).mockRejectedValue(
      Object.assign(new Error("x"), { status: 500 }),
    );
    montar();
    await screen.findByText("Vínculo:");
    await itensDoMenu("RG");
    fireEvent.click(screen.getByRole("menuitem", { name: "Remover" }));
    fireEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Remover",
      }),
    );
    expect(
      (
        await screen.findByText(
          "Não foi possível concluir agora. Tente de novo.",
        )
      ).closest('[role="alert"]'),
    ).toHaveClass("aviso-flutuante--erro");
  });

  it.each([
    ["Reprovar", "Reprovar documento?"],
    ["Pedir correção", "Pedir correção?"],
  ])(
    "R1-11: %s diz qual documento e põe o foco no Motivo",
    async (acao, titulo) => {
      montar();
      await screen.findByText("Vínculo:");
      await itensDoMenu("RG");
      fireEvent.click(screen.getByRole("menuitem", { name: acao }));
      const janela = await screen.findByRole("dialog", { name: titulo });
      expect(janela).toHaveTextContent("RG: ");
      await waitFor(() =>
        expect(within(janela).getByLabelText("Motivo")).toHaveFocus(),
      );
    },
  );

  it("R1-12: o foco pedido pela ficha vai ao ⋯ da linha do documento", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-cpf", "cpf"),
      aguardandoRg(),
    ]);
    pedirFocoNoDocumento(COLABORADOR, "d-rg");
    montar();
    await screen.findByText("Vínculo:");
    await waitFor(() =>
      expect(
        within(linhaDe("RG")).getByRole("button", { name: "Mais ações: RG" }),
      ).toHaveFocus(),
    );
  });

  it("R1-12: pedido de outro colaborador não move o foco", async () => {
    pedirFocoNoDocumento("outro-colaborador", "d-rg");
    montar();
    await screen.findByText("Vínculo:");
    await new Promise((r) => setTimeout(r, 20));
    expect(
      within(linhaDe("RG")).getByRole("button", { name: "Mais ações: RG" }),
    ).not.toHaveFocus();
  });

  it("R1-13: hover do botão de ícone um tom acima da superfície da linha", () => {
    const css = readFileSync(
      "src/screens/pessoas/documentos/documentos.css",
      "utf-8",
    );
    const hover = css.match(/\.documentos__botao-icone:hover \{([^}]*)\}/)?.[1];
    expect(hover).toMatch(/color-mix\(in srgb, var\(--color-ink\)/);
    expect(hover).not.toMatch(/surface-neutral/);
  });

  it("R1-13: a 1366 px o nome do arquivo fica com o espaço e a data não quebra", () => {
    const css = readFileSync(
      "src/screens/pessoas/documentos/documentos.css",
      "utf-8",
    );
    // R3-01 — a grade comum de colunas fixas (substitui o "auto" das ações).
    expect(css).toMatch(
      /\.documentos__linha \{[^}]*grid-template-columns:\s*var\(--documentos-rotulo\) var\(--documentos-estado\)\s*var\(--documentos-acoes\) var\(--documentos-exigencia\);/,
    );
    expect(css.match(/\.documentos__arquivo-tamanho \{([^}]*)\}/)?.[1]).toMatch(
      /white-space: nowrap/,
    );
    // O nome com a largura toda; o selo sempre na linha de baixo.
    expect(css.match(/\.documentos__arquivo \{([^}]*)\}/)?.[1]).toMatch(
      /grid-template-columns: auto minmax\(0, 1fr\);/,
    );
  });
});
