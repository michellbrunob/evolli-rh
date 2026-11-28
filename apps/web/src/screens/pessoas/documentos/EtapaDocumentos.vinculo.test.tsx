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
        "0 de 3 obrigatórios escolhidos. Os arquivos sobem quando o cadastro for concluído.",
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
    expect(onEscolherArquivo).toHaveBeenCalledWith(
      "personalizado:t9",
      arquivo,
      {
        categoria: "personalizado",
        tipoPersonalizadoId: "t9",
        rotulo: "Seguro de estágio",
      },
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
