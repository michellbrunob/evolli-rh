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
  listarDocumentosDoColaborador,
  listarDocumentosEsperados,
  listarTiposDeDocumento,
  obterModeloDoTipo,
  responderDocumentoEmTexto,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import { baixarArquivo } from "../../dashboard/exportacao";
import { ArquivosDoColaborador } from "./ArquivosDoColaborador";
import { arquivoSintetico } from "../../../test/arquivosSinteticos";

/**
 * T217 (R1-06) — a edição › Documentos com as opções do tipo próprio:
 * resposta em texto (Preencher, Alterar resposta), frente e verso (uma linha
 * por lado), formatos aceitos pelo tipo e "Baixar modelo". API simulada.
 */
vi.mock("../../../api/colaboradoresClient");
vi.mock("../../dashboard/exportacao", () => ({ baixarArquivo: vi.fn() }));

const COLABORADOR = "44444444-4444-4444-4444-444444444444";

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
  exigencia: "opcional",
  dica: null,
  norma: null,
  ...sobre,
});

const LISTA: ListaEsperadaApi = {
  tipoVinculo: "clt",
  itens: [
    proprio("sus", "Cartão do SUS", { resposta: "texto" }),
    proprio("crm", "Carteira do conselho", {
      frenteVerso: true,
      formatos: ["png"],
    }),
    proprio("termo", "Termo de confidencialidade", { temModelo: true }),
  ],
};

const doc = (
  id: string,
  sobre: Partial<DocumentoColaboradorApi>,
): DocumentoColaboradorApi => ({
  id,
  categoria: "personalizado",
  nome: null,
  estado: "aprovado",
  formato: "png",
  tamanhoBytes: 2048,
  versao: 1,
  enviadoEm: "2026-11-28T12:00:00.000Z",
  verificadoEm: "2026-11-28T12:00:01.000Z",
  ...sobre,
});

const linhaDe = (nome: string) =>
  screen.getByText(nome, { selector: ".documentos__nome" }).closest("li")!;

const montar = () =>
  render(<ArquivosDoColaborador colaboradorId={COLABORADOR} podeOperar />);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperados).mockResolvedValue(LISTA);
  vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([]);
  vi.mocked(listarTiposDeDocumento).mockResolvedValue([]);
});

describe("ArquivosDoColaborador (T217, R1-06) — tipo próprio", () => {
  it("texto: Preencher abre a janela com foco no campo e salva a resposta aparada", async () => {
    vi.mocked(responderDocumentoEmTexto).mockResolvedValue(
      doc("d-sus", {
        formato: null,
        tamanhoBytes: null,
        resposta: "texto",
        valor: "898 0000 0000 0001",
        tipoPersonalizadoId: "sus",
      }),
    );
    montar();
    await screen.findByText("Vínculo:");
    expect(linhaDe("Cartão do SUS")).toHaveTextContent("Sem resposta");
    fireEvent.click(
      within(linhaDe("Cartão do SUS")).getByRole("button", {
        name: "Preencher Cartão do SUS",
      }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Preencher Cartão do SUS",
    });
    const campo = within(janela).getByLabelText("Resposta");
    await waitFor(() => expect(campo).toHaveFocus());
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    expect(within(janela).getByRole("alert")).toHaveTextContent(
      "Escreva a resposta.",
    );
    fireEvent.change(campo, { target: { value: "  898 0000 0000 0001 " } });
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(responderDocumentoEmTexto).toHaveBeenCalledWith(
        COLABORADOR,
        "sus",
        "898 0000 0000 0001",
      ),
    );
    expect(
      await screen.findByText("Cartão do SUS: resposta salva."),
    ).toBeInTheDocument();
  });

  it("texto respondido: mostra o valor, sem Ver nem Baixar, e o menu oferece Alterar resposta", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-sus", {
        formato: null,
        tamanhoBytes: null,
        resposta: "texto",
        valor: "898 0000 0000 0001",
        tipoPersonalizadoId: "sus",
      }),
    ]);
    montar();
    await screen.findByText("Vínculo:");
    const linha = linhaDe("Cartão do SUS");
    expect(linha).toHaveTextContent("898 0000 0000 0001");
    expect(within(linha).queryByRole("button", { name: /^Ver / })).toBeNull();
    expect(
      within(linha).queryByRole("button", { name: /^Baixar / }),
    ).toBeNull();
    fireEvent.pointerDown(
      within(linha).getByRole("button", { name: "Mais ações: Cartão do SUS" }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    const itens = await screen.findAllByRole("menuitem");
    expect(itens.map((i) => i.textContent)).toEqual([
      "Alterar resposta",
      "Remover",
    ]);
    fireEvent.click(itens[0]!);
    const janela = await screen.findByRole("dialog", {
      name: "Preencher Cartão do SUS",
    });
    expect(within(janela).getByLabelText("Resposta")).toHaveValue(
      "898 0000 0000 0001",
    );
  });

  it("frente e verso: uma linha por lado; o verso sobe com o lado", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-frente", {
        lado: "frente",
        tipoPersonalizadoId: "crm",
        nomeArquivo: "frente.png",
      }),
    ]);
    vi.mocked(enviarDocumentoDoColaborador).mockResolvedValue(
      doc("d-verso", { lado: "verso", tipoPersonalizadoId: "crm" }),
    );
    const { container } = montar();
    await screen.findByText("Vínculo:");
    expect(linhaDe("Carteira do conselho — frente")).toHaveTextContent(
      "frente.png",
    );
    fireEvent.click(
      within(linhaDe("Carteira do conselho — verso")).getByRole("button", {
        name: "Enviar arquivo de Carteira do conselho — verso",
      }),
    );
    const campo =
      container.querySelector<HTMLInputElement>('input[type="file"]')!;
    // O campo oferece só os formatos do tipo.
    expect(campo.accept).toBe(".png");
    fireEvent.change(campo, {
      target: {
        files: [arquivoSintetico("verso.png", "png", "image/png")],
      },
    });
    await waitFor(() =>
      expect(enviarDocumentoDoColaborador).toHaveBeenCalledWith(
        COLABORADOR,
        expect.objectContaining({
          categoria: "personalizado",
          tipoPersonalizadoId: "crm",
          lado: "verso",
        }),
      ),
    );
  });

  it("formato fora dos aceitos pelo tipo: erro na linha e nada sobe", async () => {
    const { container } = montar();
    await screen.findByText("Vínculo:");
    fireEvent.click(
      within(linhaDe("Carteira do conselho — frente")).getByRole("button", {
        name: "Enviar arquivo de Carteira do conselho — frente",
      }),
    );
    fireEvent.change(
      container.querySelector<HTMLInputElement>('input[type="file"]')!,
      {
        target: {
          files: [
            new File(["%PDF"], "frente.pdf", { type: "application/pdf" }),
          ],
        },
      },
    );
    expect(
      await within(linhaDe("Carteira do conselho — frente")).findByRole(
        "alert",
      ),
    ).toHaveTextContent("Este documento aceita só PNG.");
    expect(enviarDocumentoDoColaborador).not.toHaveBeenCalled();
  });

  it("tipo com arquivo-modelo: Baixar modelo baixa pela rota do tipo", async () => {
    const blob = new Blob(["%PDF"], { type: "application/pdf" });
    vi.mocked(obterModeloDoTipo).mockResolvedValue({
      blob,
      nome: "modelo.pdf",
    });
    montar();
    await screen.findByText("Vínculo:");
    expect(
      within(linhaDe("Cartão do SUS")).queryByRole("button", {
        name: /Baixar modelo/,
      }),
    ).toBeNull();
    fireEvent.click(
      within(linhaDe("Termo de confidencialidade")).getByRole("button", {
        name: "Baixar modelo de Termo de confidencialidade",
      }),
    );
    await waitFor(() =>
      expect(baixarArquivo).toHaveBeenCalledWith(
        blob,
        "modelo.pdf",
        "application/pdf",
      ),
    );
    expect(obterModeloDoTipo).toHaveBeenCalledWith("termo");
  });
});
