import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  enviarDocumentoDoColaborador,
  trocarDocumentoDoColaborador,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
} from "../../../api/colaboradoresClient";
import { EnviarVariosDocumentos } from "./EnviarVariosDocumentos";
import { arquivoSintetico } from "../../../test/arquivosSinteticos";

/**
 * T217 — enviar vários de uma vez: tipo sugerido pelo nome (editável), erro
 * por arquivo, confirmação só sem pendência, envio um a um com chave própria
 * e falha de um que não derruba os outros. Arquivos sintéticos.
 */
vi.mock("../../../api/colaboradoresClient", async (original) => ({
  ...(await original<typeof import("../../../api/colaboradoresClient")>()),
  enviarDocumentoDoColaborador: vi.fn(),
  trocarDocumentoDoColaborador: vi.fn(),
}));

const COLABORADOR = "33333333-3333-3333-3333-333333333333";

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
  grupo: "lei",
  exigencia: "obrigatorio",
  dica: null,
  norma: null,
  ...sobre,
});

const ITENS = [
  item("rg", "RG"),
  item("cpf", "CPF"),
  item("foto_3x4", "Foto 3x4", { grupo: "empresa" }),
  item("personalizado:t1", "Certificado de NR-35", { grupo: "empresa" }),
];

const pdf = (nome: string) => arquivoSintetico(nome, "pdf", "application/pdf");

const gravado = (id: string): DocumentoColaboradorApi => ({
  id,
  categoria: "rg",
  nome: null,
  estado: "aprovado",
  formato: "pdf",
  tamanhoBytes: 8,
  versao: 1,
  enviadoEm: "2026-11-28T12:00:00.000Z",
  verificadoEm: "2026-11-28T12:00:01.000Z",
});

function montar(
  onEnviados = vi.fn(),
  onFechar = vi.fn(),
  extra: {
    itens?: readonly DocumentoEsperadoApi[];
    documentos?: readonly DocumentoColaboradorApi[];
    tipoVinculo?: "pj" | "clt";
  } = {},
) {
  render(
    <EnviarVariosDocumentos
      aberto
      colaboradorId={COLABORADOR}
      {...(extra.tipoVinculo ? { tipoVinculo: extra.tipoVinculo } : {})}
      itens={extra.itens ?? ITENS}
      documentos={extra.documentos ?? []}
      onFechar={onFechar}
      onEnviados={onEnviados}
    />,
  );
  return { onEnviados, onFechar };
}

/** Quantos arquivos já estão na lista do lote. */
const naLista = () =>
  document.querySelectorAll(".documentos__lote-item").length;

/** R3-02 — o conteúdo é lido antes de o arquivo entrar na lista: espera. */
const escolher = async (...arquivos: File[]) => {
  const antes = naLista();
  fireEvent.change(screen.getByLabelText("Arquivos dos documentos"), {
    target: { files: arquivos },
  });
  await waitFor(() => expect(naLista()).toBe(antes + arquivos.length));
};

const seletorDe = (nome: string) =>
  screen.getByRole("combobox", { name: `Qual documento é ${nome}?` });

const botaoEnviar = () =>
  screen.getByRole("button", { name: /^Enviar( \d+)?$|^Enviando…$/ });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("EnviarVariosDocumentos (T217)", () => {
  it("o campo aceita vários arquivos", async () => {
    montar();
    expect(screen.getByLabelText("Arquivos dos documentos")).toHaveAttribute(
      "multiple",
    );
  });

  it("sugere o tipo pelo nome de cada arquivo; sem pista, fica sem tipo", async () => {
    montar();
    await escolher(pdf("rg-frente.pdf"), pdf("foto.pdf"), pdf("scan001.pdf"));
    expect(seletorDe("rg-frente.pdf")).toHaveValue("rg");
    expect(seletorDe("foto.pdf")).toHaveValue("foto_3x4");
    expect(seletorDe("scan001.pdf")).toHaveValue("");
  });

  it("o tipo sugerido é editável antes de confirmar", async () => {
    montar();
    await escolher(pdf("rg.pdf"));
    fireEvent.change(seletorDe("rg.pdf"), { target: { value: "cpf" } });
    expect(seletorDe("rg.pdf")).toHaveValue("cpf");
  });

  it("rodapé conta arquivos, sem tipo e com problema; Enviar desligado enquanto houver", async () => {
    montar();
    await escolher(
      pdf("rg.pdf"),
      pdf("scan.pdf"),
      new File(["texto"], "nota.txt", { type: "text/plain" }),
    );
    expect(
      screen.getByText("3 arquivos · 2 sem tipo · 1 com problema"),
    ).toBeInTheDocument();
    expect(botaoEnviar()).toBeDisabled();
    expect(
      within(
        screen.getByRole("list", { name: "Arquivos escolhidos" }),
      ).getByText("Envie o arquivo em PDF, DOC, DOCX, JPG, PNG ou WebP."),
    ).toBeInTheDocument();
  });

  it("tirar o arquivo com problema e escolher o tipo libera o envio", async () => {
    montar();
    await escolher(
      pdf("rg.pdf"),
      pdf("scan.pdf"),
      new File(["texto"], "nota.txt", { type: "text/plain" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Tirar nota.txt" }));
    fireEvent.change(seletorDe("scan.pdf"), { target: { value: "cpf" } });
    expect(screen.getByText("2 arquivos")).toBeInTheDocument();
    expect(botaoEnviar()).toBeEnabled();
    expect(botaoEnviar()).toHaveTextContent("Enviar 2");
  });

  it("arquivo acima de 10 MB é marcado com problema", async () => {
    montar();
    const grande = pdf("rg.pdf");
    Object.defineProperty(grande, "size", { value: 11 * 1024 * 1024 });
    await escolher(grande);
    expect(screen.getByText("1 arquivo · 1 com problema")).toBeInTheDocument();
  });

  it("envia um a um com a categoria, o tipo próprio e uma chave para cada; ao fim, avisa e fecha", async () => {
    vi.mocked(enviarDocumentoDoColaborador)
      .mockResolvedValueOnce(gravado("a"))
      .mockResolvedValueOnce(gravado("b"));
    const { onEnviados, onFechar } = montar();
    await escolher(pdf("rg.pdf"), pdf("certificado nr 35.pdf"));
    fireEvent.click(botaoEnviar());
    await waitFor(() => expect(onEnviados).toHaveBeenCalledWith(2));
    const chamadas = vi.mocked(enviarDocumentoDoColaborador).mock.calls;
    expect(chamadas.map(([, p]) => p.categoria)).toEqual([
      "rg",
      "personalizado",
    ]);
    expect(chamadas[1]![1].tipoPersonalizadoId).toBe("t1");
    expect(chamadas[0]![1].chaveIdempotencia).not.toBe(
      chamadas[1]![1].chaveIdempotencia,
    );
    expect(onFechar).toHaveBeenCalled();
  });

  it("T224: holerite pede o mês e vai com a competência", async () => {
    vi.mocked(enviarDocumentoDoColaborador).mockResolvedValueOnce({
      ...gravado("h"),
      categoria: "holerite",
      competencia: "2026-10",
    });
    const { onEnviados } = montar();
    await escolher(pdf("contracheque.pdf"));
    fireEvent.change(seletorDe("contracheque.pdf"), {
      target: { value: "holerite" },
    });
    // Sem o mês, fica "sem tipo" e não envia.
    expect(botaoEnviar()).toBeDisabled();
    fireEvent.change(
      screen.getByLabelText("Mês do holerite contracheque.pdf"),
      { target: { value: "2026-10" } },
    );
    expect(botaoEnviar()).toBeEnabled();
    fireEvent.click(botaoEnviar());
    await waitFor(() => expect(onEnviados).toHaveBeenCalledWith(1));
    expect(
      vi.mocked(enviarDocumentoDoColaborador).mock.calls[0]![1],
    ).toMatchObject({
      categoria: "holerite",
      competencia: "2026-10",
    });
  });

  it("falha de um não impede os outros: o que falhou fica com o motivo e pode ir de novo com a mesma chave", async () => {
    vi.mocked(enviarDocumentoDoColaborador)
      .mockRejectedValueOnce(new ApiError(503, "x"))
      .mockResolvedValueOnce(gravado("b"))
      .mockResolvedValueOnce(gravado("a"));
    const { onEnviados, onFechar } = montar();
    await escolher(pdf("rg.pdf"), pdf("cpf.pdf"));
    fireEvent.click(botaoEnviar());
    await waitFor(() => expect(onEnviados).toHaveBeenCalledWith(1));
    expect(onFechar).not.toHaveBeenCalled();
    expect(screen.getByText("Recebido")).toBeInTheDocument();
    expect(screen.getByText(/Tentar de novo é seguro/)).toBeInTheDocument();
    expect(screen.getByText("1 arquivo")).toBeInTheDocument();
    const primeiraChave = vi.mocked(enviarDocumentoDoColaborador).mock
      .calls[0]![1].chaveIdempotencia;
    fireEvent.click(botaoEnviar());
    await waitFor(() => expect(onFechar).toHaveBeenCalled());
    expect(
      vi.mocked(enviarDocumentoDoColaborador).mock.calls[2]![1]
        .chaveIdempotencia,
    ).toBe(primeiraChave);
  });

  it("R3-02: arquivo com conteúdo falso entra na lista já recusado e nunca sobe", async () => {
    vi.mocked(enviarDocumentoDoColaborador).mockResolvedValue(gravado("a"));
    montar();
    await escolher(
      new File(["texto fictício, não é PDF"], "rg.pdf", {
        type: "application/pdf",
      }),
      pdf("cpf.pdf"),
    );
    expect(
      screen.getByText(
        "O conteúdo do arquivo não corresponde a um PDF, DOC, DOCX, JPG, PNG ou WebP. Escolha outro arquivo.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("2 arquivos · 1 com problema")).toBeInTheDocument();
    expect(botaoEnviar()).toBeDisabled();
    expect(enviarDocumentoDoColaborador).not.toHaveBeenCalled();
  });

  it("R3-02: arrastar um arquivo falso também é recusado na hora", async () => {
    montar();
    const area = screen.getByRole("button", { name: /Escolher arquivos/ });
    fireEvent.drop(area, {
      dataTransfer: {
        files: [new File(["não é imagem"], "foto.png", { type: "image/png" })],
      },
    });
    expect(
      await screen.findByText(/O conteúdo do arquivo não corresponde/),
    ).toBeInTheDocument();
    expect(screen.getByText("1 arquivo · 1 com problema")).toBeInTheDocument();
  });

  it("R3-02: DOCX e WebP com conteúdo de outro formato também ficam com problema", async () => {
    montar();
    await escolher(
      arquivoSintetico("contrato.docx", "pdf"),
      arquivoSintetico("foto.webp", "png", "image/webp"),
      arquivoSintetico("rg.doc", "doc", "application/msword"),
    );
    expect(
      screen.getAllByText(/O conteúdo do arquivo não corresponde/),
    ).toHaveLength(2);
    expect(
      screen.getByText(/3 arquivos · .*2 com problema/),
    ).toBeInTheDocument();
  });

  it("arrastar e soltar acrescenta os arquivos", async () => {
    montar();
    const area = screen.getByRole("button", { name: /Escolher arquivos/ });
    fireEvent.dragOver(area, { dataTransfer: { files: [] } });
    expect(area).toHaveAttribute("data-arrastando", "true");
    fireEvent.drop(area, { dataTransfer: { files: [pdf("cpf.pdf")] } });
    expect(area).toHaveAttribute("data-arrastando", "false");
    expect(
      await screen.findByRole("combobox", {
        name: "Qual documento é cpf.pdf?",
      }),
    ).toHaveValue("cpf");
  });

  it("aceita DOC, DOCX e WebP; o texto da área cita os formatos novos", async () => {
    montar();
    expect(
      screen.getByText(/PDF, DOC, DOCX, JPG, PNG ou WebP, até 10 MB cada/),
    ).toBeInTheDocument();
    await escolher(
      arquivoSintetico(
        "contrato.docx",
        "docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
      arquivoSintetico("foto.webp", "webp", "image/webp"),
      arquivoSintetico("rg.doc", "doc", "application/msword"),
    );
    expect(screen.getByText("3 arquivos · 1 sem tipo")).toBeInTheDocument();
    expect(seletorDe("foto.webp")).toHaveValue("foto_3x4");
    expect(seletorDe("rg.doc")).toHaveValue("rg");
  });

  it("DOCX com macro recusado pelo servidor: mensagem própria no item", async () => {
    vi.mocked(enviarDocumentoDoColaborador).mockRejectedValueOnce(
      new ApiError(422, "x", { codigo: "documento_com_macro" }),
    );
    montar();
    await escolher(
      arquivoSintetico(
        "rg.docx",
        "docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    );
    fireEvent.click(botaoEnviar());
    expect(
      await screen.findByText(/Documentos do Word com macro não são aceitos/),
    ).toBeInTheDocument();
  });

  it("cada item mostra o nome original do arquivo", async () => {
    montar();
    await escolher(pdf("Comprovante Água Março.pdf"));
    expect(
      within(
        screen.getByRole("list", { name: "Arquivos escolhidos" }),
      ).getByText("Comprovante Água Março.pdf"),
    ).toBeInTheDocument();
  });

  describe("1ª revisão (R1-01, R1-11)", () => {
    const RG_ATUAL: DocumentoColaboradorApi = {
      ...gravado("rg-atual"),
      categoria: "rg",
    };

    it("R1-01: tipo que já tem documento: avisa que substitui e envia como versão nova", async () => {
      vi.mocked(trocarDocumentoDoColaborador).mockResolvedValue(
        gravado("rg-atual"),
      );
      const { onEnviados } = montar(vi.fn(), vi.fn(), {
        documentos: [RG_ATUAL],
      });
      await escolher(pdf("rg.pdf"));
      expect(screen.getByText(/substitui o arquivo atual/)).toBeInTheDocument();
      fireEvent.click(botaoEnviar());
      await waitFor(() => expect(onEnviados).toHaveBeenCalledWith(1));
      expect(trocarDocumentoDoColaborador).toHaveBeenCalledWith(
        COLABORADOR,
        "rg-atual",
        expect.any(File),
        expect.any(String),
      );
      expect(enviarDocumentoDoColaborador).not.toHaveBeenCalled();
    });

    it("R1-01: se o tipo ganhou documento no meio do caminho (409), vira versão nova dele", async () => {
      vi.mocked(enviarDocumentoDoColaborador).mockRejectedValueOnce(
        new ApiError(409, "x", {
          codigo: "documento_tipo_ja_enviado",
          documentoId: "rg-novo",
        }),
      );
      vi.mocked(trocarDocumentoDoColaborador).mockResolvedValue(
        gravado("rg-novo"),
      );
      const { onEnviados } = montar();
      await escolher(pdf("rg.pdf"));
      fireEvent.click(botaoEnviar());
      await waitFor(() => expect(onEnviados).toHaveBeenCalledWith(1));
      const [, documentoId, , chave] = vi.mocked(trocarDocumentoDoColaborador)
        .mock.calls[0]!;
      expect(documentoId).toBe("rg-novo");
      expect(chave).toBe(
        vi.mocked(enviarDocumentoDoColaborador).mock.calls[0]![1]
          .chaveIdempotencia,
      );
    });

    it("R1-01: dois arquivos do lote para o mesmo tipo: o segundo é problema", async () => {
      montar();
      await escolher(pdf("rg.pdf"), pdf("rg verso.pdf"));
      expect(
        screen.getByText("Outro arquivo da lista já vai para este documento."),
      ).toBeInTheDocument();
      expect(
        screen.getByText("2 arquivos · 1 com problema"),
      ).toBeInTheDocument();
      expect(botaoEnviar()).toBeDisabled();
    });

    it("R1-11: recusa definitiva vira problema do arquivo, fora do Enviar N; trocar o tipo limpa", async () => {
      vi.mocked(enviarDocumentoDoColaborador)
        .mockRejectedValueOnce(
          new ApiError(422, "x", { codigo: "documento_formato_invalido" }),
        )
        .mockResolvedValueOnce(gravado("b"));
      const { onEnviados, onFechar } = montar();
      await escolher(pdf("rg.pdf"), pdf("cpf.pdf"));
      fireEvent.click(botaoEnviar());
      await waitFor(() => expect(onEnviados).toHaveBeenCalledWith(1));
      expect(onFechar).not.toHaveBeenCalled();
      expect(
        screen.getByText(
          /não corresponde a um PDF, DOC, DOCX, JPG, PNG ou WebP/,
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText("1 arquivo · 1 com problema"),
      ).toBeInTheDocument();
      expect(botaoEnviar()).toBeDisabled();
      expect(botaoEnviar()).toHaveTextContent(/^Enviar$/);
      fireEvent.change(seletorDe("rg.pdf"), {
        target: { value: "foto_3x4" },
      });
      expect(screen.getByText("1 arquivo")).toBeInTheDocument();
      expect(botaoEnviar()).toHaveTextContent("Enviar 1");
    });

    it("R1-11: Outro documento pede um nome e sobe em Outros com ele", async () => {
      vi.mocked(enviarDocumentoDoColaborador).mockResolvedValue(gravado("o"));
      const { onEnviados } = montar();
      await escolher(pdf("scan.pdf"));
      fireEvent.change(seletorDe("scan.pdf"), { target: { value: "outros" } });
      expect(screen.getByText("1 arquivo · 1 sem tipo")).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Nome do documento scan.pdf"), {
        target: { value: "  Termo de uso de EPI " },
      });
      expect(botaoEnviar()).toHaveTextContent("Enviar 1");
      fireEvent.click(botaoEnviar());
      await waitFor(() => expect(onEnviados).toHaveBeenCalledWith(1));
      expect(
        vi.mocked(enviarDocumentoDoColaborador).mock.calls[0]![1],
      ).toMatchObject({ categoria: "outros", nome: "Termo de uso de EPI" });
    });

    it("R1-06: tipo de texto fica fora; frente e verso tem uma opção por lado; formato do tipo é conferido", async () => {
      vi.mocked(enviarDocumentoDoColaborador).mockResolvedValue(gravado("f"));
      const itens = [
        ...ITENS,
        item("personalizado:sus", "Cartão do SUS", { resposta: "texto" }),
        item("personalizado:crm", "Carteira do conselho", {
          frenteVerso: true,
          formatos: ["png"],
        }),
      ];
      const { onEnviados } = montar(vi.fn(), vi.fn(), { itens });
      await escolher(pdf("conselho.pdf"));
      const opcoes = Array.from(
        seletorDe("conselho.pdf").querySelectorAll("option"),
      ).map((o) => o.textContent);
      expect(opcoes).not.toContain("Cartão do SUS");
      expect(opcoes).toContain("Carteira do conselho — frente");
      expect(opcoes).toContain("Carteira do conselho — verso");
      fireEvent.change(seletorDe("conselho.pdf"), {
        target: { value: "personalizado:crm#verso" },
      });
      expect(
        screen.getByText("Carteira do conselho aceita só PNG."),
      ).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: "Tirar conselho.pdf" }),
      );
      await escolher(arquivoSintetico("conselho.png", "png", "image/png"));
      fireEvent.change(seletorDe("conselho.png"), {
        target: { value: "personalizado:crm#verso" },
      });
      fireEvent.click(botaoEnviar());
      await waitFor(() => expect(onEnviados).toHaveBeenCalledWith(1));
      expect(
        vi.mocked(enviarDocumentoDoColaborador).mock.calls[0]![1],
      ).toMatchObject({
        categoria: "personalizado",
        tipoPersonalizadoId: "crm",
        lado: "verso",
      });
    });

    it.each([
      [["pdf", "png"], "Carteira do conselho aceita só PDF ou PNG."],
      [["jpg", "webp"], "Carteira do conselho aceita só JPG ou WebP."],
      [
        ["pdf", "jpg", "png"],
        "Carteira do conselho aceita só PDF, JPG ou PNG.",
      ],
    ] as const)(
      "R2-07: formatos %j listados com vírgulas e 'ou'",
      async (formatos, texto) => {
        montar(vi.fn(), vi.fn(), {
          itens: [
            item("personalizado:crm", "Carteira do conselho", {
              formatos: [...formatos],
            }),
          ],
        });
        await escolher(arquivoSintetico("conselho.docx", "docx", ""));
        fireEvent.change(seletorDe("conselho.docx"), {
          target: { value: "personalizado:crm" },
        });
        expect(screen.getByText(texto)).toBeInTheDocument();
      },
    );

    it("R2-05: no PJ, o grupo dos necessários aparece como 'Necessários para o contrato'", async () => {
      montar(vi.fn(), vi.fn(), {
        tipoVinculo: "pj",
        itens: [
          item("cartao_cnpj", "Cartão CNPJ"),
          item("certidoes_negativas", "Certidões negativas", {
            grupo: "empresa",
          }),
        ],
      });
      await escolher(pdf("cnpj.pdf"));
      const grupos = Array.from(
        seletorDe("cnpj.pdf").querySelectorAll("optgroup"),
      ).map((g) => g.getAttribute("label"));
      expect(grupos).toContain("Necessários para o contrato");
      expect(grupos).toContain("Pedidos pela empresa");
      expect(grupos).not.toContain("Exigidos por lei");
    });
  });

  describe("4ª revisão (R4-05)", () => {
    const COM_LADOS = [
      ...ITENS,
      item("personalizado:crm", "Carteira do conselho", {
        grupo: "empresa",
        frenteVerso: true,
      }),
    ];

    it("R4-05: o lado sai da pista do nome ('verso')", async () => {
      montar(vi.fn(), vi.fn(), { itens: COM_LADOS });
      await escolher(pdf("carteira-conselho-verso.pdf"));
      expect(seletorDe("carteira-conselho-verso.pdf")).toHaveValue(
        "personalizado:crm#verso",
      );
    });

    it("R4-05: sem a pista, o lado sugerido é a frente", async () => {
      montar(vi.fn(), vi.fn(), { itens: COM_LADOS });
      await escolher(pdf("carteira do conselho.pdf"));
      expect(seletorDe("carteira do conselho.pdf")).toHaveValue(
        "personalizado:crm#frente",
      );
    });

    it("R4-05: tipo da empresa sugerido pela 1ª palavra do nome", async () => {
      montar();
      await escolher(pdf("certificado.pdf"));
      expect(seletorDe("certificado.pdf")).toHaveValue("personalizado:t1");
    });
  });
});
