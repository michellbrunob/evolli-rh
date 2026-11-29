import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listarTiposDeDocumento,
  type TipoDocumentoPersonalizadoApi,
} from "../../../api/colaboradoresClient";
import { TiposDeDocumentoDaEmpresa } from "./TiposDeDocumentoDaEmpresa";

/**
 * T217 (R4-04) — a prévia do "Novo tipo" igual à linha real: "Enviar
 * arquivo" com o visual do botão secundário (e o ícone), "Baixar modelo"
 * como botão de ícone ao lado do nome.
 */
vi.mock("../../../api/colaboradoresClient", async (original) => ({
  ...(await original<typeof import("../../../api/colaboradoresClient")>()),
  listarTiposDeDocumento: vi.fn(),
  criarTipoDeDocumento: vi.fn(),
  alterarTipoDeDocumento: vi.fn(),
  arquivarTipoDeDocumento: vi.fn(),
  enviarModeloDoTipo: vi.fn(),
  removerModeloDoTipo: vi.fn(),
}));

const tipo = (
  sobre: Partial<TipoDocumentoPersonalizadoApi> = {},
): TipoDocumentoPersonalizadoApi => ({
  id: "t1",
  nome: "Certificado de NR-35",
  orientacao: "Válido por 2 anos.",
  grupo: "empresa",
  vinculos: ["clt"],
  obrigatorio: true,
  arquivado: false,
  arquivadoEm: null,
  criadoEm: "2026-11-28T12:00:00.000Z",
  ...sobre,
});

function montar(
  props: Partial<Parameters<typeof TiposDeDocumentoDaEmpresa>[0]> = {},
) {
  const onMudou = vi.fn();
  const onFechar = vi.fn();
  render(
    <TiposDeDocumentoDaEmpresa
      aberto
      tipoVinculo="estagio"
      onFechar={onFechar}
      onMudou={onMudou}
      {...props}
    />,
  );
  return { onMudou, onFechar };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarTiposDeDocumento).mockResolvedValue([
    tipo(),
    tipo({ id: "t2", nome: "Laudo antigo", arquivado: true }),
  ]);
});

const previa = () =>
  screen.getByRole("region", { name: "Prévia na lista de documentos" });

async function abrirNovo() {
  montar({ novoNoGrupo: null });
  fireEvent.click(await screen.findByRole("button", { name: "Novo tipo" }));
}

const escolherModelo = () =>
  fireEvent.change(screen.getByLabelText("Arquivo para baixar"), {
    target: {
      files: [new File(["%PDF"], "t.pdf", { type: "application/pdf" })],
    },
  });

describe("TiposDeDocumentoDaEmpresa (T217) — 4ª revisão", () => {
  it("R4-04: 'Enviar arquivo' da prévia tem o visual do botão secundário e o ícone de envio", async () => {
    await abrirNovo();
    const acao = within(previa()).getByText("Enviar arquivo");
    expect(acao).toHaveClass("documentos__previa-acao");
    expect(acao).not.toHaveClass("documentos__previa-acao--secundaria");
    expect(acao.querySelector("svg")).not.toBeNull();
  });

  it("R4-04: 'Baixar modelo' na prévia é um botão de ícone ao lado do nome", async () => {
    await abrirNovo();
    expect(previa().querySelector('[title="Baixar modelo"]')).toBeNull();
    escolherModelo();
    const modelo = previa().querySelector('[title="Baixar modelo"]')!;
    expect(modelo).not.toBeNull();
    expect(modelo).toHaveClass("documentos__botao-icone");
    expect(modelo.closest(".documentos__nome-linha")).not.toBeNull();
    expect(modelo.querySelector("svg")).not.toBeNull();
    expect(modelo).toHaveTextContent("");
  });

  it("R4-04: 'Baixar modelo' não fica entre as ações da prévia", async () => {
    await abrirNovo();
    escolherModelo();
    expect(
      previa().querySelector(
        '.documentos__previa-acoes [title="Baixar modelo"]',
      ),
    ).toBeNull();
    expect(
      previa().querySelectorAll(".documentos__previa-acoes > *"),
    ).toHaveLength(1);
  });

  it("R4-04: a prévia não é lida pelo leitor de tela como botões de verdade", async () => {
    await abrirNovo();
    escolherModelo();
    expect(within(previa()).queryAllByRole("button")).toHaveLength(0);
    expect(previa().querySelector('[title="Baixar modelo"]')).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });
});
