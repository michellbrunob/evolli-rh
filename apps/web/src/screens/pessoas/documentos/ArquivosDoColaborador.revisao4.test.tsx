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
  removerDocumentoDoColaborador,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import { ArquivosDoColaborador } from "./ArquivosDoColaborador";
import { arquivoSintetico } from "../../../test/arquivosSinteticos";

/**
 * T217 — 4ª revisão lado a lado da edição › Documentos: a grade com o
 * rótulo de 15rem a 18.5rem e as ações sempre da largura do "Enviar
 * arquivo" (R4-01: o modelo ao lado do nome), o "Adicionar" alinhado aos
 * "Enviar arquivo" (R4-02), o aviso de remoção único (R4-06), a
 * confirmação como `alertdialog` e o aviso do "Enviar vários" só depois de
 * a lista atualizar. Arquivos sintéticos.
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

/** O corpo da regra CSS com exatamente este seletor (no começo da linha). */
const regra = (seletor: string) => {
  const texto = css();
  const inicio = texto.indexOf(`\n${seletor} {`);
  if (inicio === -1) return "";
  return texto.slice(inicio, texto.indexOf("}", inicio));
};

const RG_ENVIADO = doc("d-rg", {
  categoria: "rg",
  tipoPersonalizadoId: null,
  nomeArquivo: "rg.pdf",
});

describe("ArquivosDoColaborador (T217) — 4ª revisão", () => {
  describe("CSS da grade (R4-01, R4-02)", () => {
    it("R4-01: rótulo de 15rem a 18.5rem, estado com mínimo e o resto", () => {
      const raiz = regra(".documentos");
      expect(raiz).toMatch(/--documentos-rotulo: minmax\(15rem, 18\.5rem\);/);
      expect(raiz).toMatch(/--documentos-estado: minmax\(7\.5rem, 1fr\);/);
      expect(raiz).toMatch(/--documentos-exigencia: 6rem;/);
    });

    it("R4-01: as ações têm sempre a largura do botão principal (nada cresce por página)", () => {
      const raiz = regra(".documentos");
      expect(raiz).toMatch(/--documentos-botao: 10\.25rem;/);
      expect(raiz).toMatch(/--documentos-acoes: var\(--documentos-botao\);/);
      expect(css()).not.toMatch(/\.documentos:has\(/);
      expect(css()).not.toMatch(/--documentos-acoes: calc\(/);
    });

    it("R4-01: três botões de ícone (Ver, Baixar, ⋯) cabem na coluna das ações", () => {
      const rem = Number(
        regra(".documentos").match(/--documentos-botao: ([\d.]+)rem;/)![1],
      );
      expect(rem * 16).toBeGreaterThanOrEqual(3 * 44 + 2 * 8);
    });

    it("R4-01: abaixo de 44rem a lista vira a forma estreita (os mínimos já não cabem)", () => {
      expect(css()).toContain("@container documentos (max-width: 44rem) {");
      expect(css()).not.toContain("(max-width: 42rem)");
      // 15rem + 7.5rem + 10.25rem + 6rem + 3 vãos de 12 px + 2 × 17 px.
      expect((15 + 7.5 + 10.25 + 6) * 16 + 3 * 12 + 2 * 17).toBeLessThanOrEqual(
        44 * 16,
      );
    });

    it("R4-01: o nome longo do arquivo corta dentro da coluna (a trilha não cresce)", () => {
      expect(regra(".documentos__arquivo-texto")).toMatch(
        /grid-template-columns: minmax\(0, 1fr\);/,
      );
    });

    it("R4-02: o campo e o 'Adicionar' ocupam estado e ações; o botão tem a largura do principal", () => {
      expect(regra(".documentos__novo-campo")).toMatch(/grid-column: 2 \/ 4;/);
      expect(regra(".documentos__novo-campo")).toMatch(
        /gap: var\(--space-sm\);/,
      );
      expect(regra(".documentos__novo-campo input")).toMatch(/flex: 1 1 0;/);
      expect(
        regra(".documentos__acao-principal.documentos__acao-principal"),
      ).toMatch(/min-width: var\(--documentos-botao\);/);
      expect(css()).not.toMatch(/\.documentos__novo > :nth-child/);
    });
  });

  it("R4-01: sem arquivo, o 'Baixar modelo' fica ao lado do nome e as ações só têm o 'Enviar arquivo'", async () => {
    montar();
    await screen.findByText("Vínculo:");
    const linha = linhaDe("Termo de sigilo");
    const modelo = within(linha).getByRole("button", {
      name: "Baixar modelo de Termo de sigilo",
    });
    expect(modelo.closest(".documentos__nome-linha")).not.toBeNull();
    const acoes = linha.querySelector<HTMLElement>(
      ":scope > .documentos__acoes",
    )!;
    expect(within(acoes).getAllByRole("button")).toHaveLength(1);
    expect(within(acoes).getByRole("button")).toHaveClass(
      "documentos__acao-principal",
    );
  });

  it("R4-01: sem permissão de operar, nem o modelo ao lado do nome", async () => {
    render(
      <ArquivosDoColaborador colaboradorId={COLABORADOR} podeOperar={false} />,
    );
    await screen.findByText("Vínculo:");
    expect(
      within(linhaDe("Termo de sigilo")).queryByRole("button", {
        name: "Baixar modelo de Termo de sigilo",
      }),
    ).toBeNull();
  });

  it("R4-02: 'Preencher' também é botão principal (mesma largura)", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(
      within(linhaDe("Cartão do SUS")).getByRole("button", {
        name: "Preencher Cartão do SUS",
      }),
    ).toHaveClass("documentos__acao-principal");
  });

  it("R4-02: 'Nome do documento' e 'Adicionar' ficam juntos; o exemplo é curto", async () => {
    montar();
    await screen.findByText("Vínculo:");
    const campo = screen.getByLabelText("Nome do documento");
    const adicionar = within(
      campo.closest<HTMLElement>(".documentos__novo-campo")!,
    ).getByRole("button", { name: "Adicionar" });
    expect(adicionar).toHaveClass("documentos__acao-principal");
    expect(campo).toHaveAttribute("placeholder", "Ex.: Crachá");
  });

  it("R4-06: o aviso da remoção cita o documento, sem falar em ficha", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([RG_ENVIADO]);
    vi.mocked(removerDocumentoDoColaborador).mockResolvedValue();
    montar();
    await screen.findByText("Vínculo:");
    abrirMenu(
      within(linhaDe("RG")).getByRole("button", { name: "Mais ações: RG" }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remover" }));
    fireEvent.click(
      within(
        await screen.findByRole("alertdialog", { name: "Remover documento?" }),
      ).getByRole("button", { name: "Remover" }),
    );
    expect(
      await screen.findByText("RG saiu da lista de documentos."),
    ).toBeVisible();
    expect(screen.queryByText(/removido/)).toBeNull();
  });

  it("menor: a confirmação de remover na edição é um alertdialog", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([RG_ENVIADO]);
    montar();
    await screen.findByText("Vínculo:");
    abrirMenu(
      within(linhaDe("RG")).getByRole("button", { name: "Mais ações: RG" }),
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remover" }));
    expect(
      await screen.findByRole("alertdialog", { name: "Remover documento?" }),
    ).toHaveTextContent("RG (rg.pdf");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("menor: no 'Enviar vários', o aviso de recebidos só aparece depois de a lista atualizar", async () => {
    let soltar: (lista: DocumentoColaboradorApi[]) => void = () => {};
    vi.mocked(enviarDocumentoDoColaborador).mockResolvedValue(RG_ENVIADO);
    montar();
    await screen.findByText("Vínculo:");
    vi.mocked(listarDocumentosDoColaborador).mockImplementation(
      () =>
        new Promise<DocumentoColaboradorApi[]>((resolver) => {
          soltar = resolver;
        }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Enviar vários/ }));
    fireEvent.change(await screen.findByLabelText("Arquivos dos documentos"), {
      target: { files: [arquivoSintetico("rg.pdf", "pdf", "application/pdf")] },
    });
    const enviar = await screen.findByRole("button", { name: /^Enviar( 1)?$/ });
    await waitFor(() => expect(enviar).toBeEnabled());
    fireEvent.click(enviar);
    await waitFor(() =>
      expect(enviarDocumentoDoColaborador).toHaveBeenCalledTimes(1),
    );
    await waitFor(() =>
      expect(listarDocumentosDoColaborador).toHaveBeenCalledTimes(2),
    );
    expect(screen.queryByText("1 arquivo recebido.")).toBeNull();
    soltar([RG_ENVIADO]);
    expect(await screen.findByText("1 arquivo recebido.")).toBeVisible();
  });
});
