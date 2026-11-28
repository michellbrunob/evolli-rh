import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listarDocumentosDoColaborador,
  type DocumentoColaboradorApi,
} from "../../../api/colaboradoresClient";
import { TabelaDeDocumentosDaFicha } from "./TabelaDeDocumentosDaFicha";

/**
 * T217 — 2ª revisão da aba Documentos da ficha: o lado em cada linha, nome
 * acessível e janela (R2-02), "documentos" no resumo e ícone próprio da
 * resposta em texto (R2-06), o nome do arquivo com a largura toda a 375 px
 * (R2-14) e a fonte herdada nos botões de ícone. API simulada.
 */
vi.mock("../../../api/colaboradoresClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../../api/colaboradoresClient")
  >("../../../api/colaboradoresClient");
  return { ...actual, listarDocumentosDoColaborador: vi.fn() };
});

const COLABORADOR = "66666666-6666-6666-6666-666666666666";

const doc = (
  id: string,
  extra: Partial<DocumentoColaboradorApi> = {},
): DocumentoColaboradorApi => ({
  id,
  categoria: "personalizado",
  tipoPersonalizadoId: "crm",
  nome: "Carteira do conselho",
  nomeArquivo: `${id}.pdf`,
  enviadoPor: { nome: "Ana Souza", papel: "rh" },
  estado: "aprovado",
  formato: "pdf",
  tamanhoBytes: 2048,
  versao: 1,
  enviadoEm: "2026-11-20T12:00:00.000Z",
  verificadoEm: "2026-11-20T12:00:01.000Z",
  ...extra,
});

const LISTA = [
  doc("frente", { lado: "frente", enviadoEm: "2026-11-21T12:00:00.000Z" }),
  doc("verso", { lado: "verso" }),
  doc("sus", {
    tipoPersonalizadoId: "sus",
    nome: "Cartão do SUS",
    nomeArquivo: null,
    formato: null,
    tamanhoBytes: null,
    resposta: "texto",
    valor: "898 0000 0000 0001",
    enviadoEm: "2026-11-19T12:00:00.000Z",
  }),
];

const montar = () =>
  render(
    <TabelaDeDocumentosDaFicha
      colaboradorId={COLABORADOR}
      podeOperar
      onEnviar={vi.fn()}
    />,
  );

const linhaDe = (rotulo: string) =>
  screen.getByText(rotulo, { selector: "strong" }).closest("tr")!;

const css = () =>
  readFileSync(
    "src/screens/pessoas/documentos/TabelaDeDocumentosDaFicha.css",
    "utf-8",
  ).replace(/\r\n/g, "\n");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosDoColaborador).mockResolvedValue(LISTA);
});

describe("TabelaDeDocumentosDaFicha (T217) — 2ª revisão", () => {
  it("R2-02: frente e verso viram linhas distintas, com o lado no tipo", async () => {
    montar();
    expect(
      await screen.findByText("Carteira do conselho — frente", {
        selector: "strong",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Carteira do conselho — verso", { selector: "strong" }),
    ).toBeInTheDocument();
  });

  it("R2-02: nomes acessíveis com o lado (Ver, Baixar, Mais ações)", async () => {
    montar();
    await screen.findByText("frente.pdf");
    const linha = linhaDe("Carteira do conselho — verso");
    for (const nome of [
      "Ver Carteira do conselho — verso",
      "Baixar Carteira do conselho — verso",
      "Mais ações: Carteira do conselho — verso",
    ]) {
      expect(within(linha).getByRole("button", { name: nome })).toBeVisible();
    }
  });

  it("R2-02: a janela de remover diz o lado", async () => {
    montar();
    await screen.findByText("frente.pdf");
    fireEvent.pointerDown(
      screen.getByRole("button", {
        name: "Mais ações: Carteira do conselho — frente",
      }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remover" }));
    expect(
      await screen.findByRole("dialog", { name: "Remover documento?" }),
    ).toHaveTextContent("Carteira do conselho — frente (frente.pdf)");
  });

  it("R2-06: o resumo conta documentos (a resposta em texto também), no plural certo", async () => {
    montar();
    expect(
      await screen.findByText("3 documentos · último envio em 21/11/2026"),
    ).toBeInTheDocument();
  });

  it("R2-06: resposta em texto com ícone próprio; arquivo com o de documento", async () => {
    montar();
    await screen.findByText("frente.pdf");
    expect(
      linhaDe("Cartão do SUS").querySelector(".tabela-documentos__icone"),
    ).toHaveAttribute("data-icone", "texto");
    expect(
      linhaDe("Carteira do conselho — frente").querySelector(
        ".tabela-documentos__icone",
      ),
    ).toHaveAttribute("data-icone", "arquivo");
  });

  it("R2-14: a 375 px o tipo divide a 1ª linha com as ações e o nome do arquivo usa a largura toda", () => {
    const estreita = css().slice(css().indexOf("@media (max-width: 40rem)"));
    expect(estreita).toMatch(
      /\.tabela-documentos__celula--documento \{\s*padding-right: 0;/,
    );
    expect(estreita).toMatch(
      /\.tabela-documentos__tipo \{[^}]*min-height: var\(--touch-target\);[^}]*padding-right: calc\(3 \* var\(--touch-target\) \+ var\(--space-sm\)\);/,
    );
    expect(estreita).toMatch(
      /\.tabela-documentos__documento \{\s*align-items: flex-start;/,
    );
  });

  it("extra: botões só de ícone da tabela herdam a fonte", () => {
    expect(
      css().match(/\n\.tabela-documentos__botao,\n[^{]*\{([^}]*)\}/)?.[1],
    ).toMatch(/font: inherit;/);
  });
});
