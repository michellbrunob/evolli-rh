import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  arquivarTipoDeDocumento,
  listarTiposDeDocumento,
  type TipoDocumentoPersonalizadoApi,
} from "../../../api/colaboradoresClient";
import { IconeModeloDoDocumento } from "../../../ui/icones";
import { TiposDeDocumentoDaEmpresa } from "./TiposDeDocumentoDaEmpresa";

/**
 * T217 — 5ª revisão dos tipos da empresa: a prévia com frente e verso mostra
 * as duas linhas, como a lista (R5-06), e arquivar pede confirmação na
 * janela padrão, com o foco em Cancelar.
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
  orientacao: null,
  grupo: "empresa",
  vinculos: ["clt"],
  obrigatorio: true,
  arquivado: false,
  arquivadoEm: null,
  criadoEm: "2026-11-28T12:00:00.000Z",
  ...sobre,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarTiposDeDocumento).mockResolvedValue([
    tipo(),
    tipo({ id: "t2", nome: "Laudo antigo", arquivado: true }),
  ]);
  vi.mocked(arquivarTipoDeDocumento).mockResolvedValue(
    tipo({ arquivado: true }),
  );
});

const montar = () =>
  render(
    <TiposDeDocumentoDaEmpresa
      aberto
      tipoVinculo="clt"
      onFechar={vi.fn()}
      onMudou={vi.fn()}
      novoNoGrupo={null}
    />,
  );

const previa = () =>
  screen.getByRole("region", { name: "Prévia na lista de documentos" });

async function abrirNovo() {
  montar();
  fireEvent.click(await screen.findByRole("button", { name: "Novo tipo" }));
  fireEvent.change(screen.getByLabelText("Nome"), {
    target: { value: "Carteira do conselho" },
  });
}

const marcarFrenteVerso = () =>
  fireEvent.click(screen.getByRole("checkbox", { name: /frente e verso/i }));

describe("TiposDeDocumentoDaEmpresa (T217) — 5ª revisão", () => {
  describe("R5-06: prévia com frente e verso", () => {
    it("mostra duas linhas, '— frente' e '— verso'", async () => {
      await abrirNovo();
      marcarFrenteVerso();
      const linhas = previa().querySelectorAll(".documentos__previa-linha");
      expect(linhas).toHaveLength(2);
      expect(linhas[0]).toHaveTextContent("Carteira do conselho — frente");
      expect(linhas[1]).toHaveTextContent("Carteira do conselho — verso");
    });

    it("cada linha tem o seu 'Enviar arquivo'", async () => {
      await abrirNovo();
      marcarFrenteVerso();
      expect(
        within(previa()).getAllByText("Enviar arquivo", {
          selector: ".documentos__previa-acao",
        }),
      ).toHaveLength(2);
    });

    it("sem frente e verso, uma linha só, sem lado no nome", async () => {
      await abrirNovo();
      const linhas = previa().querySelectorAll(".documentos__previa-linha");
      expect(linhas).toHaveLength(1);
      expect(linhas[0]).not.toHaveTextContent("—");
    });

    it("R5-04: o modelo na prévia tem o ícone próprio e a classe do botão do modelo", async () => {
      await abrirNovo();
      fireEvent.change(screen.getByLabelText("Arquivo para baixar"), {
        target: {
          files: [new File(["%PDF"], "t.pdf", { type: "application/pdf" })],
        },
      });
      const modelo = previa().querySelector<HTMLElement>(
        ".documentos__previa-modelo",
      )!;
      expect(modelo).toHaveClass("documentos__botao-modelo");
      const proprio = render(<IconeModeloDoDocumento tamanho={16} />).container;
      expect(modelo.querySelector("svg")!.outerHTML).toBe(
        proprio.querySelector("svg")!.outerHTML,
      );
    });

    it("desmarcar volta a uma linha só", async () => {
      await abrirNovo();
      marcarFrenteVerso();
      marcarFrenteVerso();
      expect(
        previa().querySelectorAll(".documentos__previa-linha"),
      ).toHaveLength(1);
    });
  });

  describe("arquivar pede confirmação", () => {
    const pedirArquivar = async () => {
      montar();
      fireEvent.click(
        await screen.findByRole("button", {
          name: "Arquivar Certificado de NR-35",
        }),
      );
      return screen.findByRole("alertdialog", {
        name: "Arquivar tipo de documento?",
      });
    };

    it("abre a janela padrão com o nome do tipo e o foco em Cancelar", async () => {
      const janela = await pedirArquivar();
      expect(janela).toHaveTextContent("Certificado de NR-35");
      await waitFor(() =>
        expect(
          within(janela).getByRole("button", { name: "Cancelar" }),
        ).toHaveFocus(),
      );
      expect(arquivarTipoDeDocumento).not.toHaveBeenCalled();
    });

    it("Cancelar fecha sem arquivar", async () => {
      const janela = await pedirArquivar();
      fireEvent.click(within(janela).getByRole("button", { name: "Cancelar" }));
      await waitFor(() =>
        expect(
          screen.queryByRole("alertdialog", {
            name: "Arquivar tipo de documento?",
          }),
        ).toBeNull(),
      );
      expect(arquivarTipoDeDocumento).not.toHaveBeenCalled();
    });

    it("confirmar arquiva o tipo", async () => {
      const janela = await pedirArquivar();
      fireEvent.click(within(janela).getByRole("button", { name: "Arquivar" }));
      await waitFor(() =>
        expect(arquivarTipoDeDocumento).toHaveBeenCalledWith("t1", true),
      );
    });

    it("reativar não pede confirmação", async () => {
      montar();
      fireEvent.click(
        await screen.findByRole("button", { name: "Reativar Laudo antigo" }),
      );
      await waitFor(() =>
        expect(arquivarTipoDeDocumento).toHaveBeenCalledWith("t2", false),
      );
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
  });
});
