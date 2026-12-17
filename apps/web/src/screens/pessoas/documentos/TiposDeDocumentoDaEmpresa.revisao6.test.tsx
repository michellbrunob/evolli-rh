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
import { TiposDeDocumentoDaEmpresa } from "./TiposDeDocumentoDaEmpresa";

/**
 * T217 — 6ª revisão dos tipos da empresa: arquivar um tipo de resposta em
 * texto fala das respostas já enviadas (não de arquivos); o tipo de arquivo
 * continua falando dos arquivos.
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
    tipo({ id: "t2", nome: "Número do conselho", resposta: "texto" }),
    tipo({ id: "t3", nome: "Laudo", resposta: "arquivo" }),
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

const pedirArquivar = async (nome: string) => {
  fireEvent.click(
    await screen.findByRole("button", { name: `Arquivar ${nome}` }),
  );
  return screen.findByRole("alertdialog", {
    name: "Arquivar tipo de documento?",
  });
};

describe("TiposDeDocumentoDaEmpresa (T217) — 6ª revisão", () => {
  describe("arquivar: o texto conforme o tipo de resposta", () => {
    it("tipo em texto: as respostas já enviadas continuam na ficha", async () => {
      montar();
      const janela = await pedirArquivar("Número do conselho");
      expect(janela).toHaveTextContent(
        "As respostas já enviadas continuam na ficha",
      );
      expect(janela).not.toHaveTextContent(/arquivos já enviados/i);
    });

    it("tipo de arquivo: os arquivos já enviados continuam na ficha", async () => {
      montar();
      const janela = await pedirArquivar("Laudo");
      expect(janela).toHaveTextContent(
        "Os arquivos já enviados continuam na ficha",
      );
      expect(janela).not.toHaveTextContent(/respostas já enviadas/i);
    });

    it("tipo sem a resposta informada (antigo) é de arquivo", async () => {
      montar();
      const janela = await pedirArquivar("Certificado de NR-35");
      expect(janela).toHaveTextContent(
        "Os arquivos já enviados continuam na ficha",
      );
    });

    it("a janela mantém o nome e a reativação depois", async () => {
      montar();
      const janela = await pedirArquivar("Número do conselho");
      expect(janela).toHaveTextContent(
        "Número do conselho deixa de ser pedido nas listas de documentos. As respostas já enviadas continuam na ficha, e o tipo pode ser reativado depois.",
      );
    });

    it("o aviso depois de arquivar um tipo em texto também fala das respostas", async () => {
      montar();
      const janela = await pedirArquivar("Número do conselho");
      fireEvent.click(within(janela).getByRole("button", { name: "Arquivar" }));
      await waitFor(() =>
        expect(arquivarTipoDeDocumento).toHaveBeenCalledWith("t2", true),
      );
      expect(
        await screen.findByText(
          "Número do conselho: arquivado. As respostas já enviadas continuam na ficha.",
        ),
      ).toBeInTheDocument();
    });

    it("o aviso depois de arquivar um tipo de arquivo continua falando dos arquivos", async () => {
      montar();
      const janela = await pedirArquivar("Laudo");
      fireEvent.click(within(janela).getByRole("button", { name: "Arquivar" }));
      // T247 (AJ-24): êxito no aviso flutuante.
      expect(
        (
          await screen.findByText(
            "Laudo: arquivado. Os arquivos já enviados continuam na ficha.",
          )
        ).closest(".aviso-flutuante"),
      ).not.toBeNull();
    });
    it("o aviso do tipo em texto não fala de arquivos", async () => {
      montar();
      const janela = await pedirArquivar("Número do conselho");
      fireEvent.click(within(janela).getByRole("button", { name: "Arquivar" }));
      const aviso = await screen.findByText(/^Número do conselho: arquivado\./);
      expect(aviso).not.toHaveTextContent(/arquivos já enviados/i);
      expect(aviso).toHaveTextContent(/respostas já enviadas/);
    });

    it("o aviso repete a frase da janela", async () => {
      montar();
      const janela = await pedirArquivar("Número do conselho");
      const frase =
        /(As respostas já enviadas|Os arquivos já enviados) continuam na ficha/.exec(
          janela.textContent ?? "",
        )![0];
      fireEvent.click(within(janela).getByRole("button", { name: "Arquivar" }));
      const aviso = await screen.findByText(/^Número do conselho: arquivado\./);
      expect(aviso.textContent).toContain(frase);
      expect(frase).toBe("As respostas já enviadas continuam na ficha");
    });

    it("cancelar um tipo de arquivo e abrir um em texto troca a frase", async () => {
      montar();
      const primeira = await pedirArquivar("Laudo");
      expect(primeira).toHaveTextContent("Os arquivos já enviados");
      fireEvent.click(
        within(primeira).getByRole("button", { name: "Cancelar" }),
      );
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      const segunda = await pedirArquivar("Número do conselho");
      expect(segunda).toHaveTextContent("As respostas já enviadas");
      expect(segunda).not.toHaveTextContent("Os arquivos já enviados");
    });
  });
});
