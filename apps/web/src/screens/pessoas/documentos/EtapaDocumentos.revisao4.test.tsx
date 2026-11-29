import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listarDocumentosEsperadosDoVinculo,
  type DocumentoEsperadoApi,
} from "../../../api/colaboradoresClient";
import { EtapaDocumentos, type DocumentoDaEtapa } from "./EtapaDocumentos";
import { arquivoSintetico } from "../../../test/arquivosSinteticos";

/**
 * T217 — 4ª revisão da etapa 4 do Novo colaborador: a coluna das ações com
 * a largura do "Enviar arquivo" em todas as linhas (R4-01: o modelo ao lado
 * do nome, o "Remover da lista" na coluna da exigência), o "Adicionar" com
 * a largura e a borda dos "Enviar arquivo" (R4-02) e o "Ver" só para PDF e
 * imagem (R4-03). Arquivos sintéticos; API simulada.
 */
vi.mock("../../../api/colaboradoresClient", async (original) => ({
  ...(await original<typeof import("../../../api/colaboradoresClient")>()),
  listarDocumentosEsperadosDoVinculo: vi.fn(),
}));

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

const OUTRO: DocumentoDaEtapa = {
  id: "outro-1",
  categoria: "outros",
  nome: "Contrato de experiência",
  arquivo: null,
  chaveDeEnvio: null,
};

const linhaDe = (nome: string) =>
  screen.getByText(nome, { selector: ".documentos__nome" }).closest("li")!;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperadosDoVinculo).mockResolvedValue({
    tipoVinculo: "clt",
    itens: ITENS,
  });
});

describe("EtapaDocumentos (T217) — 4ª revisão", () => {
  it("R4-01: sem arquivo, o 'Baixar modelo' fica ao lado do nome (não nas ações)", async () => {
    montar();
    await screen.findByText("Termo de sigilo");
    const botao = within(linhaDe("Termo de sigilo")).getByRole("button", {
      name: "Baixar modelo de Termo de sigilo",
    });
    expect(botao.closest(".documentos__nome-linha")).not.toBeNull();
    expect(botao.closest(".documentos__acoes")).toBeNull();
  });

  it("R4-01: a coluna das ações da linha sem arquivo só tem o 'Enviar arquivo'", async () => {
    montar();
    await screen.findByText("Termo de sigilo");
    const acoes = linhaDe("Termo de sigilo").querySelector<HTMLElement>(
      ":scope > .documentos__acoes",
    )!;
    expect(within(acoes).getAllByRole("button")).toHaveLength(1);
    expect(within(acoes).getByRole("button")).toHaveAccessibleName(
      "Enviar arquivo de Termo de sigilo",
    );
  });

  it("R4-01: o item com norma mostra o selo, e não o modelo, ao lado do nome", async () => {
    montar();
    await screen.findByText("Exame admissional (ASO)");
    const nome = linhaDe("Exame admissional (ASO)").querySelector<HTMLElement>(
      ".documentos__nome-linha",
    )!;
    expect(nome).toHaveTextContent("NR-7");
    expect(within(nome).queryByRole("button")).toBeNull();
  });

  it("R4-01: com arquivo, o modelo sai de perto do nome e vai para o '⋯'", async () => {
    montar([
      {
        id: "personalizado:termo",
        categoria: "personalizado",
        tipoPersonalizadoId: "termo",
        rotulo: "Termo de sigilo",
        arquivo: arquivoSintetico("termo.pdf", "pdf"),
        chaveDeEnvio: "k",
      } as DocumentoDaEtapa,
    ]);
    await screen.findByText("Termo de sigilo");
    expect(
      within(linhaDe("Termo de sigilo")).queryByRole("button", {
        name: "Baixar modelo de Termo de sigilo",
      }),
    ).toBeNull();
  });

  it("R4-01: o 'Remover da lista' do Outro sem arquivo fica na coluna da exigência", async () => {
    const { onRemoverOutro } = montar([OUTRO]);
    const remover = await screen.findByRole("button", {
      name: "Remover Contrato de experiência da lista",
    });
    expect(remover.closest(".documentos__exigencia")).not.toBeNull();
    expect(remover.closest(".documentos__acoes")).toBeNull();
    expect(remover).toHaveAttribute("title", "Remover da lista");
    fireEvent.click(remover);
    expect(onRemoverOutro).toHaveBeenCalledWith("outro-1");
  });

  it("R4-01: Outro com arquivo não tem o botão na coluna da exigência", async () => {
    montar([{ ...OUTRO, arquivo: arquivoSintetico("contrato.pdf", "pdf") }]);
    await screen.findByText("Contrato de experiência");
    expect(
      linhaDe("Contrato de experiência").querySelector(
        ".documentos__exigencia",
      ),
    ).toBeNull();
  });

  it("R4-02: o campo e o 'Adicionar' ficam juntos, e o botão tem a classe do botão principal", async () => {
    montar();
    await screen.findByText("Termo de sigilo");
    const campo = screen.getByLabelText("Nome do documento");
    const grupo = campo.closest(".documentos__novo-campo")!;
    expect(grupo).not.toBeNull();
    const adicionar = within(grupo as HTMLElement).getByRole("button", {
      name: "Adicionar",
    });
    expect(adicionar).toHaveClass("documentos__acao-principal");
    expect(campo.nextElementSibling).toBe(adicionar);
  });

  it("R4-02: o 'Enviar arquivo' também é botão principal (mesma largura do 'Adicionar')", async () => {
    montar();
    await screen.findByText("Termo de sigilo");
    for (const nome of ["RG", "Termo de sigilo", "Exame admissional (ASO)"]) {
      expect(
        within(linhaDe(nome)).getByRole("button", {
          name: `Enviar arquivo de ${nome}`,
        }),
      ).toHaveClass("documentos__acao-principal");
    }
  });

  it.each([
    ["contrato.doc", "doc"],
    ["contrato.docx", "docx"],
  ] as const)(
    "R4-03: %s escolhido não tem 'Ver' (o navegador não abre)",
    async (nome, formato) => {
      montar([{ ...OUTRO, arquivo: arquivoSintetico(nome, formato) }]);
      await screen.findByText("Contrato de experiência");
      const linha = linhaDe("Contrato de experiência");
      expect(
        within(linha).queryByRole("button", {
          name: "Ver Contrato de experiência",
        }),
      ).toBeNull();
      expect(
        within(linha).getByRole("button", {
          name: /Mais ações/,
        }),
      ).toBeInTheDocument();
    },
  );

  it.each([
    ["contrato.pdf", "pdf"],
    ["foto.jpg", "jpg"],
    ["foto.jpeg", "jpg"],
    ["foto.png", "png"],
    ["foto.webp", "webp"],
  ] as const)("R4-03: %s escolhido tem 'Ver'", async (nome, formato) => {
    montar([{ ...OUTRO, arquivo: arquivoSintetico(nome, formato) }]);
    await screen.findByText("Contrato de experiência");
    expect(
      within(linhaDe("Contrato de experiência")).getByRole("button", {
        name: "Ver Contrato de experiência",
      }),
    ).toBeInTheDocument();
  });

  it("R4-03: depois de escolher um DOCX, o foco vai ao '⋯' da linha (não há 'Ver')", async () => {
    function ComEstado() {
      const [documentos, setDocumentos] = useState<DocumentoDaEtapa[]>([OUTRO]);
      return (
        <EtapaDocumentos
          documentos={documentos}
          tipoVinculo="clt"
          onEscolherArquivo={(id, arquivo) =>
            setDocumentos((atual) =>
              atual.map((d) => (d.id === id ? { ...d, arquivo } : d)),
            )
          }
          onTirarArquivo={vi.fn()}
          onAdicionarOutro={vi.fn()}
          onRemoverOutro={vi.fn()}
        />
      );
    }
    render(<ComEstado />);
    await screen.findByText("Contrato de experiência");
    fireEvent.change(
      screen.getByLabelText("Arquivo de Contrato de experiência"),
      { target: { files: [arquivoSintetico("contrato.docx", "docx")] } },
    );
    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName(
        "Mais ações: Contrato de experiência",
      ),
    );
  });
});
