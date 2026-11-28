import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listarDocumentosEsperadosDoVinculo,
  obterModeloDoTipo,
  type DocumentoEsperadoApi,
  type TipoVinculo,
} from "../../../api/colaboradoresClient";
import { baixarArquivo } from "../../dashboard/exportacao";
import { EtapaDocumentos, type DocumentoDaEtapa } from "./EtapaDocumentos";

/**
 * T217 — 2ª revisão da etapa 4 do Novo colaborador: "basta um lado" (R2-03),
 * PJ com "Necessários para o contrato" (R2-05), lista de formatos (R2-07) e
 * "Baixar modelo" como na edição (R2-09). Arquivos sintéticos; API simulada.
 */
vi.mock("../../../api/colaboradoresClient", async (original) => ({
  ...(await original<typeof import("../../../api/colaboradoresClient")>()),
  listarDocumentosEsperadosDoVinculo: vi.fn(),
  obterModeloDoTipo: vi.fn(),
}));
vi.mock("../../dashboard/exportacao", () => ({ baixarArquivo: vi.fn() }));

const proprio = (
  id: string,
  rotulo: string,
  sobre: Partial<DocumentoEsperadoApi> = {},
): DocumentoEsperadoApi => ({
  chave: `personalizado:${id}`,
  categoria: "personalizado",
  tipoPersonalizadoId: id,
  rotulo,
  grupo: "empresa",
  exigencia: "obrigatorio",
  dica: null,
  norma: null,
  ...sobre,
});

const ITENS: DocumentoEsperadoApi[] = [
  proprio("crm", "Carteira do conselho", { frenteVerso: true }),
  proprio("termo", "Termo de sigilo", {
    temModelo: true,
    exigencia: "opcional",
  }),
  proprio("foto", "Foto da fachada", {
    formatos: ["pdf", "png"],
    exigencia: "opcional",
  }),
];

const PDF = (nome: string) =>
  new File(["%PDF-1.4 %%EOF"], nome, { type: "application/pdf" });

function montar(
  documentos: DocumentoDaEtapa[] = [],
  tipoVinculo: TipoVinculo = "clt",
) {
  const onEscolherArquivo = vi.fn();
  render(
    <EtapaDocumentos
      documentos={documentos}
      tipoVinculo={tipoVinculo}
      onEscolherArquivo={onEscolherArquivo}
      onTirarArquivo={vi.fn()}
      onAdicionarOutro={vi.fn()}
      onRemoverOutro={vi.fn()}
    />,
  );
  return { onEscolherArquivo };
}

const linhaDe = (nome: string) =>
  screen.getByText(nome, { selector: ".documentos__nome" }).closest("li")!;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperadosDoVinculo).mockResolvedValue({
    tipoVinculo: "clt",
    itens: ITENS,
  });
});

describe("EtapaDocumentos (T217) — 2ª revisão", () => {
  it("R2-03: com a frente escolhida, o verso fica 'Sem arquivo' e sem selo de obrigatório", async () => {
    montar([
      {
        id: "personalizado:crm#frente",
        categoria: "personalizado",
        tipoPersonalizadoId: "crm",
        lado: "frente",
        arquivo: PDF("frente.pdf"),
        chaveDeEnvio: "k1",
      },
    ]);
    const verso = await waitFor(() => linhaDe("Carteira do conselho — verso"));
    expect(verso).toHaveTextContent("Sem arquivo");
    expect(verso).not.toHaveTextContent("Pendente");
    expect(verso).not.toHaveTextContent("Obrigatório");
  });

  it("R2-03: sem nenhum lado, os dois seguem Pendente", async () => {
    montar();
    await waitFor(() => linhaDe("Carteira do conselho — frente"));
    expect(linhaDe("Carteira do conselho — frente")).toHaveTextContent(
      "Pendente",
    );
    expect(linhaDe("Carteira do conselho — verso")).toHaveTextContent(
      "Obrigatório",
    );
  });

  it("R2-05: no PJ, o 1º grupo se chama 'Necessários para o contrato'", async () => {
    vi.mocked(listarDocumentosEsperadosDoVinculo).mockResolvedValue({
      tipoVinculo: "pj",
      itens: [
        { ...proprio("x", "Cartão CNPJ"), grupo: "lei" },
        proprio("y", "Inscrição municipal", { exigencia: "opcional" }),
      ],
    });
    montar([], "pj");
    expect(
      await screen.findByRole("heading", {
        name: "Necessários para o contrato",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Exigidos por lei")).toBeNull();
  });

  it("R2-07: formato fora do tipo cita 'PDF ou PNG'", async () => {
    const { onEscolherArquivo } = montar();
    await waitFor(() => linhaDe("Foto da fachada"));
    fireEvent.change(screen.getByLabelText("Arquivo de Foto da fachada"), {
      target: { files: [new File(["x"], "foto.docx", { type: "" })] },
    });
    expect(
      within(linhaDe("Foto da fachada")).getByRole("alert"),
    ).toHaveTextContent("Este documento aceita só PDF ou PNG.");
    expect(onEscolherArquivo).not.toHaveBeenCalled();
  });

  it("R2-09: o tipo com modelo oferece 'Baixar modelo', com o nome original", async () => {
    vi.mocked(obterModeloDoTipo).mockResolvedValue({
      blob: new Blob(["%PDF-1.4"], { type: "application/pdf" }),
      nome: "Termo de sigilo.pdf",
    });
    montar();
    await waitFor(() => linhaDe("Termo de sigilo"));
    fireEvent.click(
      within(linhaDe("Termo de sigilo")).getByRole("button", {
        name: "Baixar modelo de Termo de sigilo",
      }),
    );
    await waitFor(() =>
      expect(baixarArquivo).toHaveBeenCalledWith(
        expect.any(Blob),
        "Termo de sigilo.pdf",
        "application/pdf",
      ),
    );
    expect(obterModeloDoTipo).toHaveBeenCalledWith("termo");
  });

  it("R2-09: sem modelo, nada de 'Baixar modelo'", async () => {
    montar();
    await waitFor(() => linhaDe("Foto da fachada"));
    expect(
      within(linhaDe("Foto da fachada")).queryByRole("button", {
        name: /Baixar modelo/,
      }),
    ).toBeNull();
  });
});
