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
  type DocumentoEsperadoApi,
} from "../../../api/colaboradoresClient";
import { EtapaDocumentos, type DocumentoDaEtapa } from "./EtapaDocumentos";
import { arquivoSintetico } from "../../../test/arquivosSinteticos";

/**
 * T217 — 3ª revisão da etapa 4 do Novo colaborador: a recusa NA HORA do
 * conteúdo falso (R3-02) e a grade comum das listas (R3-01). Arquivos
 * sintéticos; API simulada.
 */
vi.mock("../../../api/colaboradoresClient", async (original) => ({
  ...(await original<typeof import("../../../api/colaboradoresClient")>()),
  listarDocumentosEsperadosDoVinculo: vi.fn(),
}));

const RECUSA =
  "O conteúdo do arquivo não corresponde a um PDF, DOC, DOCX, JPG, PNG ou WebP. Escolha outro arquivo.";

const ITENS: DocumentoEsperadoApi[] = [
  {
    chave: "rg",
    categoria: "rg",
    tipoPersonalizadoId: null,
    rotulo: "RG",
    grupo: "lei",
    exigencia: "obrigatorio",
    dica: null,
    norma: null,
  },
  {
    chave: "exame_admissional",
    categoria: "exame_admissional",
    tipoPersonalizadoId: null,
    rotulo: "Exame admissional (ASO)",
    grupo: "lei",
    exigencia: "obrigatorio",
    dica: "Atestado de saúde ocupacional feito antes do primeiro dia.",
    norma: "NR-7",
  },
  {
    chave: "personalizado:termo",
    categoria: "personalizado",
    tipoPersonalizadoId: "termo",
    rotulo: "Termo de sigilo",
    grupo: "empresa",
    exigencia: "opcional",
    dica: "Assinado pela pessoa.",
    norma: null,
    temModelo: true,
  },
];

function montar(documentos: DocumentoDaEtapa[] = []) {
  const onEscolherArquivo = vi.fn();
  const onRemoverOutro = vi.fn();
  const vista = render(
    <EtapaDocumentos
      documentos={documentos}
      tipoVinculo="clt"
      onEscolherArquivo={onEscolherArquivo}
      onTirarArquivo={vi.fn()}
      onAdicionarOutro={vi.fn()}
      onRemoverOutro={onRemoverOutro}
    />,
  );
  return { onEscolherArquivo, onRemoverOutro, ...vista };
}

const linhaDe = (nome: string) =>
  screen.getByText(nome, { selector: ".documentos__nome" }).closest("li")!;

const escolher = (nome: string, arquivo: File) =>
  fireEvent.change(screen.getByLabelText(`Arquivo de ${nome}`), {
    target: { files: [arquivo] },
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperadosDoVinculo).mockResolvedValue({
    tipoVinculo: "clt",
    itens: ITENS,
  });
});

describe("EtapaDocumentos (T217) — 3ª revisão", () => {
  it("R3-02: PDF falso é recusado na hora, com a mensagem do servidor, e não é guardado", async () => {
    const { onEscolherArquivo } = montar();
    await screen.findByText("Exame admissional (ASO)");
    escolher(
      "RG",
      new File(["texto fictício"], "rg.pdf", { type: "application/pdf" }),
    );
    expect(await within(linhaDe("RG")).findByRole("alert")).toHaveTextContent(
      RECUSA,
    );
    expect(onEscolherArquivo).not.toHaveBeenCalled();
    expect(linhaDe("RG")).toHaveTextContent("Pendente");
  });

  it.each([
    ["foto.png", "jpg"],
    ["foto.jpg", "png"],
    ["contrato.docx", "doc"],
    ["contrato.doc", "docx"],
    ["foto.webp", "pdf"],
  ] as const)(
    "R3-02: %s com conteúdo de outro formato (%s) também é recusado",
    async (nome, conteudo) => {
      const { onEscolherArquivo } = montar();
      await screen.findByText("Exame admissional (ASO)");
      escolher("RG", arquivoSintetico(nome, conteudo));
      expect(await within(linhaDe("RG")).findByRole("alert")).toHaveTextContent(
        RECUSA,
      );
      expect(onEscolherArquivo).not.toHaveBeenCalled();
    },
  );

  it("R3-02: conteúdo verdadeiro segue (e limpa a recusa anterior)", async () => {
    const { onEscolherArquivo } = montar();
    await screen.findByText("Exame admissional (ASO)");
    escolher("RG", new File(["não é pdf"], "rg.pdf"));
    await within(linhaDe("RG")).findByRole("alert");
    const bom = arquivoSintetico("rg.pdf", "pdf", "application/pdf");
    escolher("RG", bom);
    await waitFor(() =>
      expect(onEscolherArquivo).toHaveBeenCalledWith(
        "rg",
        bom,
        expect.objectContaining({ categoria: "rg" }),
      ),
    );
    expect(within(linhaDe("RG")).queryByRole("alert")).toBeNull();
  });

  it("R3-02: duas escolhas seguidas na mesma linha — vale só a última", async () => {
    const { onEscolherArquivo } = montar();
    await screen.findByText("Exame admissional (ASO)");
    const primeiro = arquivoSintetico("rg-1.pdf", "pdf");
    const segundo = arquivoSintetico("rg-2.pdf", "pdf");
    escolher("RG", primeiro);
    escolher("RG", segundo);
    await waitFor(() => expect(onEscolherArquivo).toHaveBeenCalled());
    expect(onEscolherArquivo).toHaveBeenCalledTimes(1);
    expect(onEscolherArquivo.mock.calls[0]![1]).toBe(segundo);
  });

  it("R3-02: arquivo verdadeiro seguido de um falso na mesma linha — vale a recusa do último", async () => {
    const { onEscolherArquivo } = montar();
    await screen.findByText("Exame admissional (ASO)");
    escolher("RG", arquivoSintetico("rg.pdf", "pdf"));
    escolher("RG", new File(["não é pdf"], "rg-falso.pdf"));
    expect(await within(linhaDe("RG")).findByRole("alert")).toHaveTextContent(
      RECUSA,
    );
    expect(onEscolherArquivo).not.toHaveBeenCalled();
  });

  it("R3-02: três escolhas seguidas — só a terceira chega", async () => {
    const { onEscolherArquivo } = montar();
    await screen.findByText("Exame admissional (ASO)");
    const terceiro = arquivoSintetico("rg-3.pdf", "pdf");
    escolher("RG", arquivoSintetico("rg-1.pdf", "pdf"));
    escolher("RG", arquivoSintetico("rg-2.pdf", "pdf"));
    escolher("RG", terceiro);
    await waitFor(() => expect(onEscolherArquivo).toHaveBeenCalled());
    expect(onEscolherArquivo.mock.calls.map((c) => c[1])).toEqual([terceiro]);
  });

  it("R3-01: a dica de outro grupo também fica na célula própria", async () => {
    montar();
    await screen.findByText("Termo de sigilo");
    expect(
      within(linhaDe("Termo de sigilo")).getByText("Assinado pela pessoa."),
    ).toHaveClass("documentos__detalhe-da-linha");
  });

  it("R3-01: o 'Baixar modelo' da etapa marca a coluna das ações para crescer", async () => {
    montar();
    await screen.findByText("Termo de sigilo");
    expect(
      within(linhaDe("Termo de sigilo")).getByRole("button", {
        name: "Baixar modelo de Termo de sigilo",
      }),
    ).toHaveClass("documentos__acao-extra");
  });

  it("R3-01: a lista de Outros e o campo 'Nome do documento' ficam dentro do cartão", async () => {
    montar([
      {
        id: "outro-1",
        categoria: "outros",
        nome: "Contrato de experiência",
        arquivo: null,
        chaveDeEnvio: null,
      },
    ]);
    const linha = await screen.findByText("Contrato de experiência", {
      selector: ".documentos__nome",
    });
    expect(linha.closest("ul")!.closest(".documentos__grupo")).not.toBeNull();
    expect(
      screen
        .getByLabelText("Nome do documento")
        .closest(".documentos__novo")!
        .closest(".documentos__grupo"),
    ).not.toBeNull();
  });

  it("R3-01: cada Outro sem arquivo pede a coluna larga das ações", async () => {
    montar([
      {
        id: "outro-1",
        categoria: "outros",
        nome: "Contrato de experiência",
        arquivo: null,
        chaveDeEnvio: null,
      },
      {
        id: "outro-2",
        categoria: "outros",
        nome: "Termo aditivo",
        arquivo: null,
        chaveDeEnvio: null,
      },
    ]);
    await screen.findByText("Termo aditivo");
    for (const nome of ["Contrato de experiência", "Termo aditivo"]) {
      expect(
        linhaDe(nome).querySelector(
          ".documentos__acoes .documentos__acao-extra",
        ),
      ).not.toBeNull();
    }
  });

  it("R3-01: o cartão de Outros é uma região com o nome do título", async () => {
    montar();
    expect(
      await screen.findByRole("region", { name: "Outros documentos" }),
    ).toHaveClass("documentos__grupo");
  });

  it("R3-01: só com um Outro sem arquivo (sem modelo na lista), a página já pede a coluna larga", async () => {
    vi.mocked(listarDocumentosEsperadosDoVinculo).mockResolvedValue({
      tipoVinculo: "clt",
      itens: ITENS.filter((i) => !i.temModelo),
    });
    const { container } = montar([
      {
        id: "outro-1",
        categoria: "outros",
        nome: "Contrato de experiência",
        arquivo: null,
        chaveDeEnvio: null,
      },
    ]);
    await screen.findByText("Exame admissional (ASO)");
    expect(
      container.querySelectorAll(".documentos .documentos__acao-extra"),
    ).toHaveLength(1);
  });

  it("R3-01: só com um tipo com modelo (sem Outros), a página já pede a coluna larga", async () => {
    const { container } = montar();
    await screen.findByText("Termo de sigilo");
    expect(
      container.querySelectorAll(".documentos .documentos__acao-extra"),
    ).toHaveLength(1);
  });

  it("R3-01: a dica fica numa célula própria, abaixo do rótulo e do arquivo", async () => {
    montar();
    const nome = await screen.findByText("Exame admissional (ASO)", {
      selector: ".documentos__nome",
    });
    const dica = within(linhaDe("Exame admissional (ASO)")).getByText(
      /Atestado de saúde ocupacional/,
    );
    expect(dica).toHaveClass("documentos__detalhe-da-linha");
    expect(nome.closest(".documentos__detalhe-da-linha")).toBeNull();
  });

  it("R3-01: 'Outros documentos' é um cartão como os grupos, com o mesmo título", async () => {
    montar([
      {
        id: "outro-1",
        categoria: "outros",
        nome: "Contrato de experiência",
        arquivo: null,
        chaveDeEnvio: null,
      },
    ]);
    const titulo = await screen.findByRole("heading", {
      level: 3,
      name: "Outros documentos",
    });
    expect(titulo).toHaveClass("documentos__grupo-titulo");
    const cartao = titulo.closest("section")!;
    expect(cartao).toHaveClass("documentos__grupo");
    expect(
      within(cartao).getByText("Contrato de experiência", {
        selector: ".documentos__nome",
      }),
    ).toBeInTheDocument();
    expect(within(cartao).getByLabelText("Nome do documento")).toBeVisible();
  });

  it("R3-01: o Outro sem arquivo tira da lista por um botão de ícone (cabe na coluna das ações)", async () => {
    const { onRemoverOutro } = montar([
      {
        id: "outro-1",
        categoria: "outros",
        nome: "Contrato de experiência",
        arquivo: null,
        chaveDeEnvio: null,
      },
    ]);
    const remover = await screen.findByRole("button", {
      name: "Remover Contrato de experiência da lista",
    });
    expect(remover).toHaveClass("documentos__botao-icone");
    expect(remover).toHaveClass("documentos__acao-extra");
    expect(remover).toHaveAttribute("title", "Remover da lista");
    expect(remover).toHaveTextContent("");
    fireEvent.click(remover);
    expect(onRemoverOutro).toHaveBeenCalledWith("outro-1");
  });
});
