import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  enviarDocumentoDoColaborador,
  listarDocumentosEsperadosDoVinculo,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
} from "../../../api/colaboradoresClient";
import {
  EtapaDocumentos,
  documentosIniciais,
  type DocumentoDaEtapa,
} from "./EtapaDocumentos";
import { enviarDocumentoDaEtapa } from "./EnvioDosDocumentos";
import { arquivoSintetico } from "../../../test/arquivosSinteticos";

/**
 * T217 — etapa 4 do Novo colaborador com a lista do vínculo escolhido na
 * etapa 2. Arquivos sintéticos; a API é simulada.
 */
vi.mock("../../../api/colaboradoresClient", async (original) => ({
  ...(await original<typeof import("../../../api/colaboradoresClient")>()),
  listarDocumentosEsperadosDoVinculo: vi.fn(),
  enviarDocumentoDoColaborador: vi.fn(),
}));

const item = (
  chave: string,
  rotulo: string,
  sobre: Partial<DocumentoEsperadoApi> = {},
): DocumentoEsperadoApi => ({
  chave,
  categoria: (chave.startsWith("personalizado:")
    ? "personalizado"
    : chave) as DocumentoEsperadoApi["categoria"],
  tipoPersonalizadoId: chave.startsWith("personalizado:")
    ? chave.slice("personalizado:".length)
    : null,
  rotulo,
  grupo: "empresa",
  exigencia: "obrigatorio",
  dica: null,
  norma: null,
  ...sobre,
});

const ESTAGIO = {
  tipoVinculo: "estagio" as const,
  itens: [
    item("termo_compromisso_estagio", "Termo de compromisso de estágio", {
      grupo: "lei",
      norma: "Lei 11.788/2008",
    }),
    item("rg", "RG", { grupo: "lei" }),
    item("historico_escolar", "Histórico escolar", { exigencia: "opcional" }),
    item("personalizado:t9", "Seguro de estágio"),
  ],
};

const PDF = (nome = "termo.pdf") =>
  new File(["%PDF-1.4 %%EOF"], nome, { type: "application/pdf" });

function montar(documentos: DocumentoDaEtapa[] = documentosIniciais()) {
  const onEscolherArquivo = vi.fn();
  render(
    <EtapaDocumentos
      documentos={documentos}
      tipoVinculo="estagio"
      onEscolherArquivo={onEscolherArquivo}
      onTirarArquivo={vi.fn()}
      onAdicionarOutro={vi.fn()}
      onRemoverOutro={vi.fn()}
    />,
  );
  return { onEscolherArquivo };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperadosDoVinculo).mockResolvedValue(ESTAGIO);
});

describe("EtapaDocumentos (T217) — lista do vínculo", () => {
  it("busca a lista do vínculo escolhido e mostra os grupos dela, sem Carteira de Trabalho", async () => {
    montar();
    await screen.findByText("Termo de compromisso de estágio");
    expect(listarDocumentosEsperadosDoVinculo).toHaveBeenCalledWith("estagio");
    expect(screen.queryByText("Carteira de Trabalho")).toBeNull();
    expect(
      screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent),
    ).toEqual(["Exigidos por lei", "Pedidos pela empresa"]);
  });

  it("contagem só dos obrigatórios; opcional fica 'Sem arquivo', não Pendente", async () => {
    montar();
    await screen.findByText("Termo de compromisso de estágio");
    expect(
      screen.getByText(
        // Observação da 3ª revisão: a frase do envio fica só no cabeçalho.
        "0 de 3 obrigatórios escolhidos.",
      ),
    ).toBeInTheDocument();
    const historico = screen
      .getByText("Histórico escolar", { selector: ".documentos__nome" })
      .closest("li")!;
    expect(historico).toHaveTextContent("Sem arquivo");
    expect(historico).toHaveTextContent("Opcional");
  });

  it("escolher num item novo manda a base dele (categoria e tipo próprio)", async () => {
    const { onEscolherArquivo } = montar();
    await screen.findByText("Seguro de estágio");
    const linha = screen
      .getByText("Seguro de estágio", { selector: ".documentos__nome" })
      .closest("li")!;
    const arquivo = PDF("seguro.pdf");
    fireEvent.change(
      within(linha).getByLabelText("Arquivo de Seguro de estágio"),
      {
        target: { files: [arquivo] },
      },
    );
    await waitFor(() =>
      expect(onEscolherArquivo).toHaveBeenCalledWith(
        "personalizado:t9",
        arquivo,
        {
          categoria: "personalizado",
          tipoPersonalizadoId: "t9",
          rotulo: "Seguro de estágio",
        },
      ),
    );
  });

  it("arquivo escolhido de categoria que o novo vínculo não pede vai para Outros", async () => {
    montar([
      {
        id: "carteira_trabalho",
        categoria: "carteira_trabalho",
        arquivo: PDF("ctps.pdf"),
        chaveDeEnvio: "c1",
      },
    ]);
    await screen.findByText("Termo de compromisso de estágio");
    expect(screen.getByText("Carteira de Trabalho")).toBeInTheDocument();
  });

  it("sem lista do servidor: os cinco principais continuam", async () => {
    vi.mocked(listarDocumentosEsperadosDoVinculo).mockRejectedValue(
      new Error("rede"),
    );
    montar();
    await waitFor(() =>
      expect(listarDocumentosEsperadosDoVinculo).toHaveBeenCalled(),
    );
    expect(screen.getByText("Carteira de Trabalho")).toBeInTheDocument();
    expect(screen.getByText("Certidões")).toBeInTheDocument();
  });
});

describe("enviarDocumentoDaEtapa (T217)", () => {
  it("tipo próprio sobe com o id do tipo e sem nome livre", async () => {
    vi.mocked(enviarDocumentoDoColaborador).mockResolvedValue({
      estado: "aprovado",
    } as DocumentoColaboradorApi);
    await enviarDocumentoDaEtapa("c1", {
      id: "personalizado:t9",
      categoria: "personalizado",
      tipoPersonalizadoId: "t9",
      rotulo: "Seguro de estágio",
      arquivo: PDF(),
      chaveDeEnvio: "k1",
    });
    const pedido = vi.mocked(enviarDocumentoDoColaborador).mock.calls[0]![1];
    expect(pedido).toMatchObject({
      categoria: "personalizado",
      tipoPersonalizadoId: "t9",
      chaveIdempotencia: "k1",
    });
    expect(pedido).not.toHaveProperty("nome");
  });
});

describe("EtapaDocumentos (T217, R1-06) — opções do tipo próprio", () => {
  const COM_OPCOES = {
    tipoVinculo: "clt" as const,
    itens: [
      item("personalizado:sus", "Cartão do SUS", { resposta: "texto" }),
      item("personalizado:crm", "Carteira do conselho", {
        frenteVerso: true,
        formatos: ["png"],
      }),
    ],
  };

  function montarClt(documentos: DocumentoDaEtapa[] = documentosIniciais()) {
    const onEscolherArquivo = vi.fn();
    render(
      <EtapaDocumentos
        documentos={documentos}
        tipoVinculo="clt"
        onEscolherArquivo={onEscolherArquivo}
        onTirarArquivo={vi.fn()}
        onAdicionarOutro={vi.fn()}
        onRemoverOutro={vi.fn()}
      />,
    );
    return { onEscolherArquivo };
  }

  beforeEach(() => {
    vi.mocked(listarDocumentosEsperadosDoVinculo).mockResolvedValue(COM_OPCOES);
  });

  it("texto: sem campo de arquivo; diz que a resposta é dada na edição", async () => {
    montarClt();
    expect(await screen.findByText("Cartão do SUS")).toBeInTheDocument();
    expect(screen.queryByLabelText("Arquivo de Cartão do SUS")).toBeNull();
    expect(
      screen.getByText(/Responda depois, na edição do colaborador/),
    ).toBeInTheDocument();
  });

  it("frente e verso: uma linha por lado; o verso entra com o lado e só nos formatos do tipo", async () => {
    const { onEscolherArquivo } = montarClt();
    const verso = await screen.findByLabelText(
      "Arquivo de Carteira do conselho — verso",
    );
    expect(
      screen.getByLabelText("Arquivo de Carteira do conselho — frente"),
    ).toBeInTheDocument();
    expect(verso).toHaveAttribute("accept", ".png");
    fireEvent.change(verso, { target: { files: [PDF("verso.pdf")] } });
    expect(
      await screen.findByText("Este documento aceita só PNG."),
    ).toBeInTheDocument();
    expect(onEscolherArquivo).not.toHaveBeenCalled();
    const png = arquivoSintetico("verso.png", "png", "image/png");
    fireEvent.change(verso, { target: { files: [png] } });
    await waitFor(() =>
      expect(onEscolherArquivo).toHaveBeenCalledWith(
        "personalizado:crm#verso",
        png,
        expect.objectContaining({
          categoria: "personalizado",
          tipoPersonalizadoId: "crm",
          lado: "verso",
        }),
      ),
    );
  });

  it("o envio depois do cadastro leva o lado", async () => {
    vi.mocked(enviarDocumentoDoColaborador).mockResolvedValue({
      id: "d1",
      categoria: "personalizado",
      nome: null,
      estado: "aprovado",
      formato: "png",
      tamanhoBytes: 1,
      versao: 1,
      enviadoEm: "2026-11-28T12:00:00.000Z",
      verificadoEm: "2026-11-28T12:00:01.000Z",
    } as DocumentoColaboradorApi);
    await enviarDocumentoDaEtapa("c1", {
      id: "personalizado:crm#verso",
      categoria: "personalizado",
      tipoPersonalizadoId: "crm",
      lado: "verso",
      arquivo: new File(["x"], "v.png", { type: "image/png" }),
      chaveDeEnvio: "chave",
    });
    expect(enviarDocumentoDoColaborador).toHaveBeenCalledWith(
      "c1",
      expect.objectContaining({ lado: "verso", tipoPersonalizadoId: "crm" }),
    );
  });
});
