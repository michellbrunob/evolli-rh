import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listarDocumentosDoColaborador,
  removerDocumentoDoColaborador,
  type DocumentoColaboradorApi,
} from "../../../api/colaboradoresClient";
import { readFileSync } from "node:fs";
import { TabelaDeDocumentosDaFicha } from "./TabelaDeDocumentosDaFicha";

/**
 * T217 — 4ª revisão da aba Documentos da ficha: a 375 px o tipo usa a
 * largura que as ações deixam (R4-07), o aviso de remoção com o nome do
 * documento, o mesmo da edição (R4-06), e a confirmação como `alertdialog`.
 * API simulada.
 */
vi.mock("../../../api/colaboradoresClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../../api/colaboradoresClient")
  >("../../../api/colaboradoresClient");
  return {
    ...actual,
    listarDocumentosDoColaborador: vi.fn(),
    obterArquivoDoDocumento: vi.fn(),
    removerDocumentoDoColaborador: vi.fn(),
    verDocumentoDoColaborador: vi.fn(),
    verificarDocumentoDeNovo: vi.fn(),
  };
});
vi.mock("../../dashboard/exportacao", () => ({ baixarArquivo: vi.fn() }));

const COLABORADOR = "11111111-1111-1111-1111-111111111111";

const doc = (
  id: string,
  extra: Partial<DocumentoColaboradorApi> = {},
): DocumentoColaboradorApi => ({
  id,
  categoria: "rg",
  nome: null,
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

const LISTA: DocumentoColaboradorApi[] = [
  doc("rg"),
  doc("contrato", {
    categoria: "outros",
    nome: "Contrato de experiência",
    nomeArquivo: "contrato.docx",
    formato: "docx",
  }),
  doc("cpf", { categoria: "cpf", estado: "em_verificacao" }),
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosDoColaborador).mockResolvedValue(LISTA);
});

const abrirMenu = (nome: string) =>
  fireEvent.pointerDown(screen.getByRole("button", { name: nome }), {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });

describe("TabelaDeDocumentosDaFicha (T217) — 4ª revisão", () => {
  it.each([
    ["RG", "3"],
    ["Contrato de experiência", "2"],
    ["CPF", "1"],
  ])(
    "R4-07: a linha de %s diz quantas ações tem (%s)",
    async (rotulo, quantas) => {
      montar();
      await screen.findByText("rg.pdf");
      const linha = linhaDe(rotulo);
      expect(linha.style.getPropertyValue("--acoes-da-linha")).toBe(quantas);
      expect(
        within(
          linha.querySelector(".tabela-documentos__acoes") as HTMLElement,
        ).getAllByRole("button"),
      ).toHaveLength(Number(quantas));
    },
  );

  it("R4-07: a 375 px a folga à direita do tipo segue o número de ações da linha", () => {
    const estreita = css().slice(css().indexOf("@media (max-width: 40rem)"));
    expect(estreita).toMatch(
      /\.tabela-documentos__tipo \{[^}]*padding-right: calc\(\s*var\(--acoes-da-linha, 3\) \*\s*\(var\(--tabela-documentos-acao\) \+ var\(--space-xxs\)\) \+\s*var\(--space-xxs\)\s*\);/,
    );
    expect(estreita).not.toMatch(/calc\(3 \* var\(--touch-target\)/);
  });

  it("R4-07: a largura de cada ação é a do botão de ícone (44 px no toque)", () => {
    expect(css()).toMatch(
      /\n\.tabela-documentos \{[^}]*--tabela-documentos-acao: var\(--botao-icone\);/,
    );
    const toque = css().slice(css().indexOf("@media (pointer: coarse) {"));
    expect(toque).toMatch(
      /^@media \(pointer: coarse\) \{\s*\.tabela-documentos \{\s*--tabela-documentos-acao: var\(--touch-target\);/,
    );
  });

  it("R4-06: o aviso da remoção cita o documento (o mesmo texto da edição)", async () => {
    vi.mocked(removerDocumentoDoColaborador).mockResolvedValue();
    montar();
    await screen.findByText("rg.pdf");
    abrirMenu("Mais ações: RG");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remover" }));
    fireEvent.click(
      within(
        await screen.findByRole("alertdialog", { name: "Remover documento?" }),
      ).getByRole("button", { name: "Remover" }),
    );
    expect(
      await screen.findByText("RG saiu da lista de documentos."),
    ).toBeVisible();
    expect(screen.queryByText(/removido da ficha/)).toBeNull();
  });

  it("menor: a confirmação de remover é um alertdialog (e não um dialog comum)", async () => {
    montar();
    await screen.findByText("rg.pdf");
    abrirMenu("Mais ações: RG");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remover" }));
    const janela = await screen.findByRole("alertdialog", {
      name: "Remover documento?",
    });
    expect(janela).toHaveAttribute("aria-modal", "true");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
