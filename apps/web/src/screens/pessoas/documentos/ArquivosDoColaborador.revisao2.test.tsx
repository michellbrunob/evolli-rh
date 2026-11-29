import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  enviarDocumentoDoColaborador,
  listarDocumentosDoColaborador,
  listarDocumentosEsperados,
  listarTiposDeDocumento,
  obterModeloDoTipo,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import { baixarArquivo } from "../../dashboard/exportacao";
import { ArquivosDoColaborador } from "./ArquivosDoColaborador";
import { pedirFocoNoDocumento } from "./documentosDoColaborador";

/**
 * T217 — 2ª revisão lado a lado da edição › Documentos: foco pedido pela
 * ficha no StrictMode (R2-01), o lado em nomes e janelas (R2-02), "basta um
 * lado" (R2-03), "Baixar modelo" fora do caminho do Baixar (R2-04), ícone da
 * resposta em texto (R2-06), lista de formatos (R2-07), orientação ao
 * preencher (R2-13) e a coluna do rótulo (R2-16). Arquivos sintéticos.
 */
vi.mock("../../../api/colaboradoresClient");
vi.mock("../../dashboard/exportacao", () => ({ baixarArquivo: vi.fn() }));

const COLABORADOR = "55555555-5555-5555-5555-555555555555";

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

const LISTA: ListaEsperadaApi = {
  tipoVinculo: "clt",
  itens: [
    {
      ...proprio("rg", "RG"),
      chave: "rg",
      categoria: "rg",
      tipoPersonalizadoId: null,
    },
    proprio("crm", "Carteira do conselho", { frenteVerso: true }),
    proprio("sus", "Cartão do SUS", {
      resposta: "texto",
      exigencia: "opcional",
      dica: "Os 15 números do cartão.",
    }),
    proprio("termo", "Termo de sigilo", {
      temModelo: true,
      exigencia: "opcional",
    }),
    proprio("foto", "Foto da fachada", {
      formatos: ["pdf", "png"],
      exigencia: "opcional",
    }),
    proprio("img", "Imagem do crachá", {
      formatos: ["pdf", "jpg", "webp"],
      exigencia: "opcional",
    }),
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
  formato: "pdf",
  tamanhoBytes: 2048,
  versao: 1,
  enviadoEm: "2026-11-28T12:00:00.000Z",
  verificadoEm: "2026-11-28T12:00:01.000Z",
  ...sobre,
});

const frente = () =>
  doc("d-crm-f", {
    tipoPersonalizadoId: "crm",
    nome: "Carteira do conselho",
    lado: "frente",
    nomeArquivo: "conselho-frente.pdf",
  });

const linhaDe = (nome: string) =>
  screen.getByText(nome, { selector: ".documentos__nome" }).closest("li")!;

const abrirMenu = (botao: HTMLElement) =>
  fireEvent.pointerDown(botao, {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });

const montar = () =>
  render(<ArquivosDoColaborador colaboradorId={COLABORADOR} podeOperar />);

const css = () =>
  readFileSync(
    "src/screens/pessoas/documentos/documentos.css",
    "utf-8",
  ).replace(/\r\n/g, "\n");

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperados).mockResolvedValue(LISTA);
  vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([]);
  vi.mocked(listarTiposDeDocumento).mockResolvedValue([]);
});

describe("ArquivosDoColaborador (T217) — 2ª revisão", () => {
  it("R2-01: no StrictMode, o foco pedido pela ficha chega ao ⋯ da linha", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-rg", { categoria: "rg", tipoPersonalizadoId: null }),
      frente(),
    ]);
    pedirFocoNoDocumento(COLABORADOR, "d-crm-f");
    render(
      <StrictMode>
        <ArquivosDoColaborador colaboradorId={COLABORADOR} podeOperar />
      </StrictMode>,
    );
    await screen.findByText("Vínculo:");
    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: "Mais ações: Carteira do conselho — frente",
        }),
      ).toHaveFocus(),
    );
  });

  it("R2-01: o pedido vale uma vez (montar de novo não move o foco)", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([frente()]);
    pedirFocoNoDocumento(COLABORADOR, "d-crm-f");
    const primeira = render(
      <StrictMode>
        <ArquivosDoColaborador colaboradorId={COLABORADOR} podeOperar />
      </StrictMode>,
    );
    await screen.findByText("Vínculo:");
    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: "Mais ações: Carteira do conselho — frente",
        }),
      ).toHaveFocus(),
    );
    primeira.unmount();
    montar();
    await screen.findByText("Vínculo:");
    await new Promise((r) => setTimeout(r, 20));
    expect(document.body).toHaveFocus();
  });

  it("R2-02: o lado aparece na janela de remover e no aviso", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([frente()]);
    montar();
    await screen.findByText("Vínculo:");
    abrirMenu(
      screen.getByRole("button", {
        name: "Mais ações: Carteira do conselho — frente",
      }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remover" }));
    const janela = await screen.findByRole("alertdialog", {
      name: "Remover documento?",
    });
    expect(janela).toHaveTextContent(
      "Carteira do conselho — frente (conselho-frente.pdf)",
    );
  });

  it("R2-15: a janela de remover abre com o foco em Cancelar (ação segura)", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([frente()]);
    montar();
    await screen.findByText("Vínculo:");
    abrirMenu(
      screen.getByRole("button", {
        name: "Mais ações: Carteira do conselho — frente",
      }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remover" }));
    const janela = await screen.findByRole("alertdialog", {
      name: "Remover documento?",
    });
    await waitFor(() =>
      expect(
        within(janela).getByRole("button", { name: "Cancelar" }),
      ).toHaveFocus(),
    );
  });

  it("R2-03: com a frente enviada, o verso fica 'Sem arquivo' e sem selo de obrigatório", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([frente()]);
    montar();
    await screen.findByText("Vínculo:");
    const verso = linhaDe("Carteira do conselho — verso");
    expect(verso).toHaveTextContent("Sem arquivo");
    expect(verso).not.toHaveTextContent("Pendente");
    expect(verso).not.toHaveTextContent("Obrigatório");
    expect(verso.querySelector(".documentos__exigencia")).toHaveTextContent(
      "Opcional",
    );
  });

  it("R2-03: sem nenhum lado, os dois seguem Pendente e Obrigatório", async () => {
    montar();
    await screen.findByText("Vínculo:");
    for (const lado of ["frente", "verso"]) {
      const linha = linhaDe(`Carteira do conselho — ${lado}`);
      expect(linha).toHaveTextContent("Pendente");
      expect(linha).toHaveTextContent("Obrigatório");
    }
  });

  it("R2-03: lado reprovado pelo antivírus não dispensa o outro", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      { ...frente(), estado: "reprovado" },
    ]);
    montar();
    await screen.findByText("Vínculo:");
    const verso = linhaDe("Carteira do conselho — verso");
    expect(verso).toHaveTextContent("Pendente");
    expect(verso).toHaveTextContent("Obrigatório");
  });

  it("R2-03: lado com correção pedida não dispensa o outro", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      {
        ...frente(),
        revisao: {
          situacao: "correcao_pedida",
          motivo: "Foto cortada.",
          revisadoEm: "2026-11-28T13:00:00.000Z",
        },
      },
    ]);
    montar();
    await screen.findByText("Vínculo:");
    expect(linhaDe("Carteira do conselho — verso")).toHaveTextContent(
      "Pendente",
    );
  });

  it("R2-04: com arquivo, 'Baixar modelo' vai para o ⋯ (só um ícone de baixar na linha)", async () => {
    vi.mocked(obterModeloDoTipo).mockResolvedValue({
      blob: new Blob(["%PDF-1.4"], { type: "application/pdf" }),
      nome: "termo-de-sigilo.pdf",
    });
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-termo", { tipoPersonalizadoId: "termo", nome: "Termo de sigilo" }),
    ]);
    montar();
    await screen.findByText("Vínculo:");
    const linha = linhaDe("Termo de sigilo");
    expect(
      within(linha).queryByRole("button", { name: /Baixar modelo/ }),
    ).toBeNull();
    expect(
      within(linha).getByRole("button", { name: "Baixar Termo de sigilo" }),
    ).toBeInTheDocument();
    abrirMenu(
      within(linha).getByRole("button", {
        name: "Mais ações: Termo de sigilo",
      }),
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Baixar modelo" }),
    );
    await waitFor(() =>
      expect(baixarArquivo).toHaveBeenCalledWith(
        expect.any(Blob),
        "termo-de-sigilo.pdf",
        "application/pdf",
      ),
    );
  });

  it("R2-04: sem arquivo, o 'Baixar modelo' segue como botão na linha", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(
      within(linhaDe("Termo de sigilo")).getByRole("button", {
        name: "Baixar modelo de Termo de sigilo",
      }),
    ).toBeInTheDocument();
  });

  it("R2-06: a resposta em texto tem ícone próprio (não o de arquivo)", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-sus", {
        tipoPersonalizadoId: "sus",
        nome: "Cartão do SUS",
        formato: null,
        tamanhoBytes: null,
        resposta: "texto",
        valor: "898 0000 0000 0001",
      }),
      doc("d-termo", { tipoPersonalizadoId: "termo", nome: "Termo de sigilo" }),
    ]);
    montar();
    await screen.findByText("Vínculo:");
    expect(
      linhaDe("Cartão do SUS").querySelector(".documentos__arquivo-icone"),
    ).toHaveAttribute("data-icone", "texto");
    expect(
      linhaDe("Termo de sigilo").querySelector(".documentos__arquivo-icone"),
    ).toHaveAttribute("data-icone", "arquivo");
  });

  it.each([
    ["Foto da fachada", "Este documento aceita só PDF ou PNG."],
    ["Imagem do crachá", "Este documento aceita só PDF, JPG ou WebP."],
  ])(
    "R2-07: %s recusa formato fora do tipo com a lista certa",
    async (nome, texto) => {
      const { container } = montar();
      await screen.findByText("Vínculo:");
      fireEvent.click(
        within(linhaDe(nome)).getByRole("button", {
          name: `Enviar arquivo de ${nome}`,
        }),
      );
      const campo =
        container.querySelector<HTMLInputElement>('input[type="file"]')!;
      fireEvent.change(campo, {
        target: {
          files: [new File(["x"], "contrato.docx", { type: "" })],
        },
      });
      expect(await within(linhaDe(nome)).findByRole("alert")).toHaveTextContent(
        texto,
      );
      expect(enviarDocumentoDoColaborador).not.toHaveBeenCalled();
    },
  );

  it("R2-13: a janela Preencher mostra a orientação do tipo", async () => {
    montar();
    await screen.findByText("Vínculo:");
    fireEvent.click(
      within(linhaDe("Cartão do SUS")).getByRole("button", {
        name: "Preencher Cartão do SUS",
      }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Preencher Cartão do SUS",
    });
    expect(janela).toHaveTextContent("Os 15 números do cartão.");
  });

  it("R2-16: a coluna do rótulo ganha espaço a 1366 px (a dica não quebra em 4 linhas)", () => {
    // R3-01 — o rótulo tem mínimo e a dica ocupa o rótulo e o arquivo.
    // R5-01 — o rótulo é fixo (18.25rem: o nome mais longo da lista).
    expect(css()).toMatch(/--documentos-rotulo: 18\.25rem;/);
    expect(css()).toMatch(
      /\.documentos__detalhe-da-linha \{\s*grid-row: 2;\s*grid-column: 1 \/ 3;/,
    );
  });

  it("extra: botões só de ícone herdam a fonte (nada de 13,33 px do navegador)", () => {
    expect(css().match(/\n\.documentos__botao-icone \{([^}]*)\}/)?.[1]).toMatch(
      /font: inherit;/,
    );
  });
});
