import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentoDoPortal } from "../../api/portalClient";
import { expectSemIsoVisivel } from "../../test/semIsoVisivel";
import { DocumentosPortal, filtrar, seloDoDocumento } from "./DocumentosPortal";

vi.mock("../../api/portalClient", async () => {
  const real = await vi.importActual<typeof import("../../api/portalClient")>(
    "../../api/portalClient",
  );
  return {
    ...real,
    listarDocumentos: vi.fn(),
    anexarDocumento: vi.fn(),
  };
});
vi.mock("./arquivosDoPortal", () => ({ verArquivo: vi.fn(async () => true) }));
import { verArquivo } from "./arquivosDoPortal";
import {
  anexarDocumento,
  ErroDoPortal,
  listarDocumentos,
} from "../../api/portalClient";

/** T224 — Documentos do Portal. Dados sintéticos. */
const doc = (extra: Partial<DocumentoDoPortal>): DocumentoDoPortal => ({
  id: "d1",
  categoria: "rg",
  nome: null,
  origem: "rh",
  revisao: { situacao: "aprovado", motivo: null },
  nomeArquivo: "rg-frente.pdf",
  formato: "pdf",
  estado: "aprovado",
  enviadoEm: "2026-11-10T13:00:00.000Z",
  ...extra,
});

const DOCS = [
  doc({ id: "d1" }),
  doc({
    id: "d2",
    categoria: "comprovante_endereco",
    origem: "portal",
    revisao: { situacao: "aguardando_revisao", motivo: null },
  }),
  doc({
    id: "d3",
    categoria: "outros",
    nome: "Curso sintético",
    origem: "portal",
    estado: "em_verificacao",
    formato: null,
  }),
];

describe("T224 — Documentos do Portal", () => {
  beforeEach(() => {
    vi.mocked(listarDocumentos).mockReset();
    vi.mocked(anexarDocumento).mockReset();
    vi.mocked(listarDocumentos).mockResolvedValue(DOCS);
  });

  it("selos: verificação e revisão do RH", () => {
    expect(seloDoDocumento(DOCS[0]!)).toBeNull();
    expect(seloDoDocumento(DOCS[1]!)).toEqual({
      variante: "warning",
      rotulo: "Aguardando o RH",
    });
    expect(seloDoDocumento(DOCS[2]!)?.rotulo).toBe("Em verificação");
    expect(
      seloDoDocumento(
        doc({
          origem: "portal",
          revisao: { situacao: "reprovado", motivo: "x" },
        }),
      )?.rotulo,
    ).toBe("Recusado");
    expect(filtrar(DOCS, "voce").map((d) => d.id)).toEqual(["d2", "d3"]);
    expect(filtrar(DOCS, "rh").map((d) => d.id)).toEqual(["d1"]);
  });

  it("lista com filtros; baixar só o verificado", async () => {
    render(<DocumentosPortal />);
    expect(await screen.findByText("3 documentos")).toBeInTheDocument();
    // Título da seção com subtítulo; filtros e "Anexar" na mesma barra.
    expect(
      screen.getByRole("heading", { level: 2, name: "Seus documentos" }),
    ).toBeInTheDocument();
    const barra = screen
      .getByRole("group", { name: "Filtrar documentos" })
      .closest(".portal-documentos__barra") as HTMLElement;
    expect(
      within(barra).getByRole("button", { name: /Anexar documento/ }),
    ).toBeInTheDocument();
    // Tabela: Documento, Enviado por, Data e ações.
    expect(
      screen.getAllByRole("columnheader").map((c) => c.textContent),
    ).toEqual(["Documento", "Enviado por", "Data", "Ações"]);
    const linhas = () => screen.getAllByRole("row").slice(1);
    const baixar = screen.getAllByRole("link", { name: /^Baixar/ });
    expect(baixar).toHaveLength(2);
    expect(baixar[0]).toHaveAttribute(
      "href",
      "/v1/portal/eu/documentos/d1/arquivo",
    );
    // T224 — formato, tipo, nome do arquivo, enviado por e data; Ver.
    const linha = linhas()[0]!;
    expect(linha).toHaveTextContent("PDF");
    expect(linha).toHaveTextContent("RG");
    expect(linha).toHaveTextContent("rg-frente.pdf");
    expect(linha).toHaveTextContent("RH");
    expect(linha).toHaveTextContent("10/11/2026");
    expect(linhas()[1]).toHaveTextContent("Você");
    // R-146 — documento do RH: cadeado com a dica (não é botão).
    expect(linha).toHaveTextContent("Só o RH pode remover este documento");
    expect(linhas()[1]).not.toHaveTextContent("Só o RH pode remover");
    fireEvent.click(screen.getAllByRole("button", { name: /^Ver / })[0]!);
    await waitFor(() =>
      expect(verArquivo).toHaveBeenCalledWith(
        "/v1/portal/eu/documentos/d1/arquivo",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Pelo RH" }));
    expect(screen.getByText("1 documento")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enviados por você" }));
    expect(screen.getByText("2 documentos")).toBeInTheDocument();
    expect(screen.getByText("Outros · Curso sintético")).toBeInTheDocument();
    expectSemIsoVisivel(document.body);
  });

  it("anexar: só envia com tipo e arquivo; 409 vira mensagem própria", async () => {
    vi.mocked(anexarDocumento).mockRejectedValueOnce(
      new ErroDoPortal(409, { codigo: "documento_tipo_ja_enviado" }),
    );
    vi.mocked(anexarDocumento).mockResolvedValueOnce(DOCS[1]!);
    render(<DocumentosPortal />);
    await screen.findByText("3 documentos");
    fireEvent.click(screen.getByRole("button", { name: /Anexar documento/ }));
    const enviar = await screen.findByRole("button", {
      name: "Enviar arquivo",
    });
    expect(enviar).toBeDisabled();
    fireEvent.click(
      screen.getByRole("combobox", { name: /Tipo de documento/ }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "CPF" }));
    expect(enviar).toBeDisabled();
    const arquivo = new File(["%PDF-1.4"], "cpf.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(screen.getByLabelText(/^Arquivo/), {
      target: { files: [arquivo] },
    });
    expect(enviar).toBeEnabled();
    fireEvent.click(enviar);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Já existe um documento desse tipo",
    );
    fireEvent.click(enviar);
    await waitFor(() =>
      expect(anexarDocumento).toHaveBeenLastCalledWith({
        categoria: "cpf",
        arquivo,
      }),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    const aviso = (await screen.findByText("Documento enviado.")).closest(
      ".aviso-flutuante",
    );
    expect(aviso).not.toBeNull();
    expect(aviso).toHaveTextContent("Ele aguarda a revisão do RH.");
  });

  it("P-05/P-15: cabeçalho fora de cartão, filtro segmentado e anexar em gaveta", async () => {
    render(<DocumentosPortal />);
    const titulo = await screen.findByRole("heading", {
      level: 2,
      name: "Seus documentos",
    });
    expect(titulo.closest(".portal-cartao")).toBeNull();
    expect(screen.getByRole("button", { name: "Pelo RH" }).className).toContain(
      "portal-segmentado__opcao",
    );
    fireEvent.click(screen.getByRole("button", { name: /Anexar documento/ }));
    const gaveta = await screen.findByRole("dialog", {
      name: "Anexar documento",
    });
    expect(gaveta).toHaveTextContent("até 10 MB");
    expect(within(gaveta).getByLabelText(/^Arquivos/)).toBeInTheDocument();
    expect(gaveta).toHaveTextContent("Solte o arquivo aqui");
    expect(gaveta).toHaveTextContent("ou clique para escolher do seu aparelho");
    expect(within(gaveta).getByLabelText(/Nome do documento/)).toHaveAttribute(
      "placeholder",
      "Ex.: Certificado do curso de planilhas",
    );
    const botoes = within(gaveta)
      .getAllByRole("button")
      .filter((b) => /^(Cancelar|Enviar arquivo)$/.test(b.textContent ?? ""));
    expect(botoes.map((b) => b.textContent)).toEqual([
      "Cancelar",
      "Enviar arquivo",
    ]);
  });

  it("arquivo fora do formato ou grande demais é recusado na tela", async () => {
    render(<DocumentosPortal />);
    await screen.findByText("3 documentos");
    fireEvent.click(screen.getByRole("button", { name: /Anexar documento/ }));
    const campo = await screen.findByLabelText(/^Arquivo/);
    fireEvent.change(campo, {
      target: { files: [new File(["x"], "planilha.xlsx")] },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Envie PDF, DOC, DOCX, JPG, PNG, WebP ou HEIC.",
    );
    // T224 — DOCX, WebP e HEIC são aceitos.
    for (const nome of ["carta.docx", "foto.webp", "foto.heic"]) {
      fireEvent.change(campo, { target: { files: [new File(["x"], nome)] } });
      expect(screen.queryByRole("alert")).toBeNull();
    }
    const grande = new File(["x"], "grande.pdf", { type: "application/pdf" });
    Object.defineProperty(grande, "size", { value: 11 * 1024 * 1024 });
    fireEvent.change(campo, { target: { files: [grande] } });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "O arquivo passa de 10 MB.",
    );
  });

  it("outros pede o nome do documento", async () => {
    render(<DocumentosPortal />);
    await screen.findByText("3 documentos");
    fireEvent.click(screen.getByRole("button", { name: /Anexar documento/ }));
    fireEvent.click(
      await screen.findByRole("combobox", { name: /Tipo de documento/ }),
    );
    fireEvent.click(await screen.findByRole("option", { name: "Outros" }));
    fireEvent.change(screen.getByLabelText(/^Arquivo/), {
      target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
    });
    const enviar = screen.getByRole("button", { name: "Enviar arquivo" });
    expect(enviar).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Nome do documento/), {
      target: { value: "Certificado sintético" },
    });
    expect(enviar).toBeEnabled();
  });
});

describe("T224 — anexar: tipos novos, nome opcional e área de soltar", () => {
  beforeEach(() => {
    vi.mocked(listarDocumentos).mockResolvedValue([]);
    vi.mocked(anexarDocumento).mockReset();
    vi.mocked(anexarDocumento).mockResolvedValue(DOCS[0]!);
  });

  it("CNH com nome opcional e arquivo solto na área", async () => {
    render(<DocumentosPortal />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Anexar documento/ }),
    );
    fireEvent.click(
      await screen.findByRole("combobox", { name: /Tipo de documento/ }),
    );
    for (const nome of ["CNH", "Diploma ou certificado", "Atestado médico"]) {
      expect(screen.getByRole("option", { name: nome })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("option", { name: "CNH" }));
    const nome = screen.getByLabelText(/Nome do documento/);
    expect(nome).not.toBeRequired();
    fireEvent.change(nome, { target: { value: "CNH renovada" } });
    const area = screen.getByRole("button", {
      name: /Solte o arquivo aqui ou clique para escolher/,
    });
    const arquivo = new File(["%PDF"], "cnh.pdf", { type: "application/pdf" });
    fireEvent.drop(area, { dataTransfer: { files: [arquivo] } });
    expect(screen.getByText("Escolhido: cnh.pdf")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enviar arquivo" }));
    await waitFor(() =>
      expect(anexarDocumento).toHaveBeenCalledWith({
        categoria: "cnh",
        nome: "CNH renovada",
        arquivo,
      }),
    );
  });
});
