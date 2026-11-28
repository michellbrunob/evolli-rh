import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  enviarDocumentoDoColaborador,
  listarDocumentosDoColaborador,
  listarDocumentosEsperados,
  listarTiposDeDocumento,
  trocarDocumentoDoColaborador,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import { ArquivosDoColaborador } from "./ArquivosDoColaborador";
import { arquivoSintetico } from "../../../test/arquivosSinteticos";

/**
 * T217 — 3ª revisão lado a lado da edição › Documentos: a grade comum das
 * listas e o selo sempre no mesmo lugar (R3-01, R3-04), a recusa na hora do
 * conteúdo falso (R3-02), a prévia do "Novo tipo" (R3-03) e o rótulo antes
 * da orientação no "Preencher" (R3-05). Arquivos sintéticos.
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

const RECUSA =
  "O conteúdo do arquivo não corresponde a um PDF, DOC, DOCX, JPG, PNG ou WebP. Escolha outro arquivo.";

/** Pede o arquivo pelo "Enviar arquivo" da linha e escolhe `arquivo`. */
function enviarNaLinha(container: HTMLElement, nome: string, arquivo: File) {
  fireEvent.click(
    within(linhaDe(nome)).getByRole("button", {
      name: `Enviar arquivo de ${nome}`,
    }),
  );
  fireEvent.change(
    container.querySelector<HTMLInputElement>('input[type="file"]')!,
    { target: { files: [arquivo] } },
  );
}

/** O corpo da regra CSS com exatamente este seletor (no começo da linha). */
const regra = (seletor: string) => {
  const texto = css();
  const inicio = texto.indexOf(`\n${seletor} {`);
  if (inicio === -1) return "";
  return texto.slice(inicio, texto.indexOf("}", inicio));
};

describe("ArquivosDoColaborador (T217) — 3ª revisão", () => {
  it("R3-02: PDF falso é recusado na hora, na linha, e nada vai ao servidor", async () => {
    const { container } = montar();
    await screen.findByText("Vínculo:");
    enviarNaLinha(
      container,
      "RG",
      new File(["texto fictício"], "rg.pdf", { type: "application/pdf" }),
    );
    expect(await within(linhaDe("RG")).findByRole("alert")).toHaveTextContent(
      RECUSA,
    );
    expect(enviarDocumentoDoColaborador).not.toHaveBeenCalled();
  });

  it("R3-02: PNG com conteúdo de JPEG também é recusado antes do envio", async () => {
    const { container } = montar();
    await screen.findByText("Vínculo:");
    enviarNaLinha(
      container,
      "Foto da fachada",
      arquivoSintetico("fachada.png", "jpg", "image/png"),
    );
    expect(
      await within(linhaDe("Foto da fachada")).findByRole("alert"),
    ).toHaveTextContent(RECUSA);
    expect(enviarDocumentoDoColaborador).not.toHaveBeenCalled();
  });

  it("R3-02: conteúdo verdadeiro segue para o servidor", async () => {
    vi.mocked(enviarDocumentoDoColaborador).mockResolvedValue(
      doc("d-rg", { categoria: "rg", tipoPersonalizadoId: null }),
    );
    const { container } = montar();
    await screen.findByText("Vínculo:");
    enviarNaLinha(
      container,
      "RG",
      arquivoSintetico("rg.pdf", "pdf", "application/pdf"),
    );
    await waitFor(() =>
      expect(enviarDocumentoDoColaborador).toHaveBeenCalledWith(
        COLABORADOR,
        expect.objectContaining({ categoria: "rg" }),
      ),
    );
  });

  it("R3-02: trocar o arquivo por um falso também é recusado na hora (nada de versão nova)", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([frente()]);
    const { container } = montar();
    await screen.findByText("conselho-frente.pdf");
    abrirMenu(
      within(linhaDe("Carteira do conselho — frente")).getByRole("button", {
        name: "Mais ações: Carteira do conselho — frente",
      }),
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Trocar arquivo" }),
    );
    fireEvent.change(
      container.querySelector<HTMLInputElement>('input[type="file"]')!,
      { target: { files: [new File(["não é pdf"], "nova.pdf")] } },
    );
    expect(
      await within(linhaDe("Carteira do conselho — frente")).findByRole(
        "alert",
      ),
    ).toHaveTextContent(RECUSA);
    expect(trocarDocumentoDoColaborador).not.toHaveBeenCalled();
  });

  it("R3-02: em 'Outros documentos', o arquivo falso é recusado antes de subir", async () => {
    const { container } = montar();
    await screen.findByText("Vínculo:");
    fireEvent.change(screen.getByLabelText("Nome do documento"), {
      target: { value: "Contrato de experiência" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    fireEvent.change(
      container.querySelector<HTMLInputElement>('input[type="file"]')!,
      { target: { files: [new File(["não é docx"], "contrato.docx")] } },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(RECUSA);
    expect(enviarDocumentoDoColaborador).not.toHaveBeenCalled();
  });

  it("R3-01/R3-04: o selo vem DEPOIS do nome e do tamanho (sempre embaixo), em arquivo e em texto", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      frente(),
      doc("d-sus", {
        tipoPersonalizadoId: "sus",
        nome: "Cartão do SUS",
        formato: null,
        tamanhoBytes: null,
        valor: "123456789012345",
      }),
    ]);
    montar();
    await screen.findByText("conselho-frente.pdf");
    for (const nome of ["Carteira do conselho — frente", "Cartão do SUS"]) {
      const arquivo = linhaDe(nome).querySelector(".documentos__arquivo")!;
      expect(arquivo.children[0]).toHaveClass("documentos__arquivo-icone");
      expect(arquivo.children[1]).toHaveClass("documentos__arquivo-texto");
      // O 3º é o selo: a grade o põe na linha de baixo, no começo da coluna.
      expect(arquivo.children[2]).toHaveTextContent("Aprovado");
    }
  });

  it("R3-01: o 'Baixar modelo' ao lado do Enviar arquivo marca a coluna das ações para crescer", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(
      within(linhaDe("Termo de sigilo")).getByRole("button", {
        name: "Baixar modelo de Termo de sigilo",
      }),
    ).toHaveClass("documentos__acao-extra");
  });

  it("R3-01: 'Outros documentos' é um cartão como os grupos", async () => {
    montar();
    const titulo = await screen.findByRole("heading", {
      level: 3,
      name: "Outros documentos",
    });
    const cartao = titulo.closest("section")!;
    expect(cartao).toHaveClass("documentos__grupo");
    expect(cartao).toHaveAttribute("aria-labelledby", titulo.id);
    expect(within(cartao).getByLabelText("Nome do documento")).toBeVisible();
  });

  it("R3-05: no Preencher, o rótulo 'Resposta' vem antes da orientação, que descreve o campo", async () => {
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
    const rotulo = within(janela).getByText("Resposta", { selector: "label" });
    const orientacao = within(janela).getByText("Os 15 números do cartão.");
    expect(
      rotulo.compareDocumentPosition(orientacao) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const campo = within(janela).getByRole("textbox", { name: "Resposta" });
    expect(campo.getAttribute("aria-describedby")).toContain(orientacao.id);
    expect(campo).toHaveAccessibleDescription("Os 15 números do cartão.");
  });

  it("R3-05: no campo da resposta, o rótulo é o primeiro e a orientação vem logo depois dele", async () => {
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
    const campo = within(janela).getByRole("textbox", { name: "Resposta" });
    const bloco = campo.closest(".documentos__campo")!;
    expect(bloco.firstElementChild?.tagName).toBe("LABEL");
    expect(bloco.children[1]).toHaveTextContent("Os 15 números do cartão.");
    expect(bloco.children[2]).toBe(campo);
  });

  it("R3-05: nada de orientação antes do rótulo 'Resposta'", async () => {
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
    expect(
      within(janela).getByText("Resposta", { selector: "label" })
        .previousElementSibling,
    ).toBeNull();
  });

  it("R3-01: na edição, a dica da linha sem arquivo fica na célula própria", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(
      within(linhaDe("Cartão do SUS")).getByText("Os 15 números do cartão."),
    ).toHaveClass("documentos__detalhe-da-linha");
  });

  describe("CSS (R3-01, R3-03, R3-04)", () => {
    const COLUNAS =
      /grid-template-columns:\s*var\(--documentos-rotulo\) var\(--documentos-estado\)\s*var\(--documentos-acoes\) var\(--documentos-exigencia\);/;

    it("R3-01: colunas fixas comuns a todas as listas (ações e exigência fixas, rótulo com mínimo)", () => {
      const raiz = regra(".documentos");
      expect(raiz).toMatch(/--documentos-rotulo: minmax\(12rem, 1fr\);/);
      expect(raiz).toMatch(/--documentos-acoes: 10\.25rem;/);
      expect(raiz).toMatch(/--documentos-exigencia: 6rem;/);
      expect(raiz).toMatch(/container: documentos \/ inline-size;/);
      expect(regra(".documentos__linha")).toMatch(COLUNAS);
      expect(regra(".documentos__novo")).toMatch(COLUNAS);
      expect(css()).not.toMatch(/documentos__linha--com-exigencia \{/);
    });

    it("R3-01: com um botão extra em alguma linha, a coluna das ações cresce na página toda", () => {
      expect(regra(".documentos:has(.documentos__acao-extra)")).toMatch(
        /--documentos-acoes: calc\(10\.25rem \+ var\(--space-xs\) \+ var\(--touch-target\)\);/,
      );
    });

    it("R3-01: cada célula tem lugar fixo na linha (nada muda de coluna)", () => {
      expect(regra(".documentos__linha > .documentos__estado-celula")).toMatch(
        /grid-row: 1;\s*grid-column: 2;/,
      );
      expect(regra(".documentos__linha > .documentos__acoes")).toMatch(
        /grid-row: 1;\s*grid-column: 3;/,
      );
      expect(regra(".documentos__linha > .documentos__exigencia")).toMatch(
        /grid-row: 1;\s*grid-column: 4;/,
      );
      expect(regra(".documentos__linha > .documentos__identificacao")).toMatch(
        /display: contents;/,
      );
    });

    it("R3-04: o selo do arquivo ocupa a linha de baixo, do começo da coluna", () => {
      expect(regra(".documentos__arquivo > :nth-child(n + 3)")).toMatch(
        /grid-column: 1 \/ -1;/,
      );
      expect(regra(".documentos__arquivo")).toMatch(/justify-items: start;/);
    });

    it("R3-04: estreito, o arquivo fica com a largura toda e as ações na linha de baixo", () => {
      const estreito = css().slice(
        css().indexOf("@container documentos (max-width: 42rem) {"),
      );
      expect(estreito).toMatch(
        /\.documentos__linha > \.documentos__estado-celula \{\s*grid-row: 3;\s*grid-column: 1 \/ -1;/,
      );
      expect(estreito).toMatch(
        /\.documentos__linha > \.documentos__acoes \{\s*grid-row: 4;\s*grid-column: 1 \/ -1;/,
      );
    });

    it("R3-01: a linha do documento usa a grade comum, sem 'auto' nas ações", () => {
      const linha = regra(".documentos__linha");
      expect(linha).toMatch(COLUNAS);
      expect(linha).not.toMatch(/auto/);
    });

    it("R3-01: o 'Nome do documento' de Outros usa a mesma grade, com o botão nas duas últimas colunas", () => {
      expect(regra(".documentos__novo")).toMatch(COLUNAS);
      expect(regra(".documentos__novo > :nth-child(3)")).toMatch(
        /grid-column: 3 \/ 5;\s*justify-self: end;/,
      );
    });

    it("R3-04: estreito, o rótulo não divide a largura com o botão (ocupa duas trilhas)", () => {
      const estreito = css().slice(
        css().indexOf("@container documentos (max-width: 42rem) {"),
      );
      expect(estreito).toMatch(
        /\.documentos__linha \{\s*grid-template-columns: minmax\(0, 1fr\) auto auto;/,
      );
      expect(estreito).toMatch(
        /\.documentos__nome-linha \{\s*grid-column: 1 \/ 3;/,
      );
    });

    it("R3-03: na prévia, o texto cresce e os botões ficam no começo quando empilham", () => {
      expect(
        regra(".documentos__previa-linha > .documentos__identificacao"),
      ).toMatch(/flex: 1 1 auto;/);
      const estreita = css().slice(
        css().indexOf("@container previa (max-width: 30rem) {"),
      );
      expect(estreita).toMatch(
        /\.documentos__previa-acoes \{\s*justify-content: flex-start;/,
      );
      expect(estreita).toMatch(/align-items: stretch;/);
    });

    it("R3-01: três botões de ícone cabem na coluna das ações", () => {
      const valor = regra(".documentos").match(
        /--documentos-acoes: ([\d.]+)rem;/,
      );
      expect(valor).not.toBeNull();
      // 3 × 44 px + 2 × 8 px = 148 px ≤ a coluna (rem de 16 px).
      expect(Number(valor![1]) * 16).toBeGreaterThanOrEqual(3 * 44 + 2 * 8);
    });

    it("R3-01: a coluna larga parte da mesma largura base", () => {
      const base = regra(".documentos").match(
        /--documentos-acoes: ([\d.]+rem);/,
      )?.[1];
      expect(base).toBeDefined();
      expect(regra(".documentos:has(.documentos__acao-extra)")).toContain(
        `calc(${base} +`,
      );
    });

    it("R3-04: o selo pode ir para a linha de baixo porque o arquivo é uma grade", () => {
      expect(regra(".documentos__arquivo")).toMatch(/display: grid;/);
      expect(regra(".documentos__arquivo")).not.toMatch(/flex-wrap/);
    });

    it("R3-04: estreito, as posições cabem nas trilhas (ações sem arquivo vão da 2ª à 4ª linha de grade)", () => {
      const estreito = css().slice(
        css().indexOf("@container documentos (max-width: 42rem) {"),
      );
      const trilhas = estreito
        .match(/\.documentos__linha \{\s*grid-template-columns: ([^;]+);/)![1]!
        .trim()
        .split(/\s+(?![^(]*\))/);
      expect(trilhas).toHaveLength(3);
      expect(estreito).toMatch(
        /:not\(:has\(\.documentos__arquivo\)\) > \.documentos__acoes \{\s*grid-row: 3;\s*grid-column: 2 \/ 4;/,
      );
    });

    it("R3-04: estreito, a exigência fica na 3ª trilha, à direita do rótulo", () => {
      const estreito = css().slice(
        css().indexOf("@container documentos (max-width: 42rem) {"),
      );
      expect(estreito).toMatch(
        /\.documentos__linha \{\s*grid-template-columns: minmax\(0, 1fr\) auto auto;/,
      );
      expect(estreito).toMatch(
        /\.documentos__linha > \.documentos__exigencia \{\s*grid-row: 1;\s*grid-column: 3;/,
      );
    });

    it("R3-03: a regra estreita usa o contêiner 'previa' (não a janela)", () => {
      expect(css()).toContain("@container previa (");
    });

    it("R3-03: prévia estreita empilha os botões embaixo do texto", () => {
      expect(regra(".documentos__previa")).toMatch(
        /container: previa \/ inline-size;/,
      );
      expect(css()).toMatch(
        /@container previa \(max-width: 30rem\) \{\s*\.documentos__previa-linha \{\s*flex-direction: column;/,
      );
    });
  });
});
