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
  alterarTipoDeDocumento,
  arquivarTipoDeDocumento,
  criarTipoDeDocumento,
  enviarModeloDoTipo,
  listarTiposDeDocumento,
  removerModeloDoTipo,
  type TipoDocumentoPersonalizadoApi,
} from "../../../api/colaboradoresClient";
import {
  TiposDeDocumentoDaEmpresa,
  conferirRascunhoDoTipo,
} from "./TiposDeDocumentoDaEmpresa";

/** T217 — catálogo de tipos próprios: criar, editar, arquivar e reativar. */
vi.mock("../../../api/colaboradoresClient", async (original) => ({
  ...(await original<typeof import("../../../api/colaboradoresClient")>()),
  listarTiposDeDocumento: vi.fn(),
  criarTipoDeDocumento: vi.fn(),
  alterarTipoDeDocumento: vi.fn(),
  arquivarTipoDeDocumento: vi.fn(),
  enviarModeloDoTipo: vi.fn(),
  removerModeloDoTipo: vi.fn(),
}));

const tipo = (
  sobre: Partial<TipoDocumentoPersonalizadoApi> = {},
): TipoDocumentoPersonalizadoApi => ({
  id: "t1",
  nome: "Certificado de NR-35",
  orientacao: "Válido por 2 anos.",
  grupo: "empresa",
  vinculos: ["clt"],
  obrigatorio: true,
  arquivado: false,
  arquivadoEm: null,
  criadoEm: "2026-11-28T12:00:00.000Z",
  ...sobre,
});

function montar(
  props: Partial<Parameters<typeof TiposDeDocumentoDaEmpresa>[0]> = {},
) {
  const onMudou = vi.fn();
  const onFechar = vi.fn();
  render(
    <TiposDeDocumentoDaEmpresa
      aberto
      tipoVinculo="estagio"
      onFechar={onFechar}
      onMudou={onMudou}
      {...props}
    />,
  );
  return { onMudou, onFechar };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarTiposDeDocumento).mockResolvedValue([
    tipo(),
    tipo({ id: "t2", nome: "Laudo antigo", arquivado: true }),
  ]);
});

describe("conferirRascunhoDoTipo (T217)", () => {
  it("exige nome, limita tamanhos e pede ao menos um vínculo", () => {
    expect(
      conferirRascunhoDoTipo({ nome: " ", orientacao: "", vinculos: ["clt"] }),
    ).toMatch(/nome/);
    expect(
      conferirRascunhoDoTipo({
        nome: "x".repeat(121),
        orientacao: "",
        vinculos: ["clt"],
      }),
    ).toMatch(/120/);
    expect(
      conferirRascunhoDoTipo({
        nome: "Ok",
        orientacao: "x".repeat(201),
        vinculos: ["clt"],
      }),
    ).toMatch(/200/);
    expect(
      conferirRascunhoDoTipo({ nome: "Ok", orientacao: "", vinculos: [] }),
    ).toMatch(/vínculo/);
    expect(
      conferirRascunhoDoTipo({ nome: "Ok", orientacao: "", vinculos: ["pj"] }),
    ).toBeNull();
  });
});

describe("TiposDeDocumentoDaEmpresa (T217)", () => {
  it("lista ativos e arquivados, com grupo, exigência e vínculos", async () => {
    montar();
    const lista = await screen.findByRole("list", { name: "Tipos da empresa" });
    const itens = within(lista).getAllByRole("listitem");
    expect(itens[0]).toHaveTextContent(
      "Certificado de NR-35Pedidos pela empresa · Obrigatório · CLT",
    );
    expect(itens[1]).toHaveTextContent("Arquivado");
    expect(
      within(itens[1]!).getByRole("button", { name: "Reativar Laudo antigo" }),
    ).toBeInTheDocument();
    expect(
      within(itens[1]!).queryByRole("button", { name: /Editar/ }),
    ).toBeNull();
  });

  it("novo tipo: vínculo atual marcado; salva aparado e avisa quem mostra a lista", async () => {
    vi.mocked(criarTipoDeDocumento).mockResolvedValue(tipo({ id: "t3" }));
    const { onMudou } = montar();
    await screen.findByRole("list", { name: "Tipos da empresa" });
    fireEvent.click(screen.getByRole("button", { name: "Novo tipo" }));
    expect(screen.getByRole("checkbox", { name: "Estágio" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "CLT" })).not.toBeChecked();
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "  Seguro de vida  " },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "CLT" }));
    fireEvent.click(screen.getByRole("switch", { name: /Obrigatório/ }));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
    await waitFor(() =>
      expect(criarTipoDeDocumento).toHaveBeenCalledWith({
        nome: "Seguro de vida",
        orientacao: null,
        grupo: "empresa",
        vinculos: ["estagio", "clt"],
        obrigatorio: true,
        // R1-06 — sem mexer: arquivo em PDF, JPG ou PNG, sem frente e verso.
        resposta: "arquivo",
        formatos: ["pdf", "jpg", "png"],
        frenteVerso: false,
      }),
    );
    expect(enviarModeloDoTipo).not.toHaveBeenCalled();
    expect(onMudou).toHaveBeenCalled();
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Seguro de vida: tipo adicionado.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });

  it("aberto pelo grupo: já no formulário daquele grupo; ao salvar, fecha", async () => {
    vi.mocked(criarTipoDeDocumento).mockResolvedValue(tipo());
    const { onFechar } = montar({ novoNoGrupo: "se_tiver" });
    expect(
      await screen.findByRole("heading", { name: "Novo tipo de documento" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Grupo")).toHaveValue("se_tiver");
    // No grupo "Se a pessoa tiver" o tipo vale só quando se aplica.
    expect(screen.getByRole("switch", { name: /Obrigatório/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "Guarda dos filhos" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
    await waitFor(() => expect(onFechar).toHaveBeenCalled());
  });

  it("orientação tem contador até 200", async () => {
    montar({ novoNoGrupo: "empresa" });
    const campo = await screen.findByLabelText(/Orientação para quem envia/);
    expect(campo).toHaveAttribute("maxLength", "200");
    fireEvent.change(campo, { target: { value: "Frente e verso." } });
    expect(screen.getByText("15 / 200")).toBeInTheDocument();
  });

  it("sem nome: erro no formulário e nada é enviado", async () => {
    montar({ novoNoGrupo: "empresa" });
    await screen.findByLabelText("Nome");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/nome/);
    expect(criarTipoDeDocumento).not.toHaveBeenCalled();
  });

  it("nome já usado (409): mensagem própria", async () => {
    vi.mocked(criarTipoDeDocumento).mockRejectedValue(
      new ApiError(409, "x", { erros: [{ campo: "nome", motivo: "em_uso" }] }),
    );
    montar({ novoNoGrupo: "empresa" });
    fireEvent.change(await screen.findByLabelText("Nome"), {
      target: { value: "Certificado de NR-35" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Já existe um tipo ativo com esse nome.",
    );
  });

  it("editar: abre com os dados e salva as mudanças", async () => {
    vi.mocked(alterarTipoDeDocumento).mockResolvedValue(tipo());
    montar();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Editar Certificado de NR-35",
      }),
    );
    expect(screen.getByLabelText("Nome")).toHaveValue("Certificado de NR-35");
    expect(screen.getByRole("switch", { name: /Obrigatório/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.click(screen.getByRole("switch", { name: /Obrigatório/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() =>
      expect(alterarTipoDeDocumento).toHaveBeenCalledWith(
        "t1",
        expect.objectContaining({ obrigatorio: false }),
      ),
    );
  });

  it("arquivar e reativar chamam a API com a ação certa", async () => {
    vi.mocked(arquivarTipoDeDocumento).mockResolvedValue(tipo());
    const { onMudou } = montar();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Arquivar Certificado de NR-35",
      }),
    );
    // T217 (5ª revisão) — arquivar pede confirmação.
    fireEvent.click(
      within(
        await screen.findByRole("alertdialog", {
          name: "Arquivar tipo de documento?",
        }),
      ).getByRole("button", { name: "Arquivar" }),
    );
    await waitFor(() =>
      expect(arquivarTipoDeDocumento).toHaveBeenCalledWith("t1", true),
    );
    expect(
      await screen.findByText(/arquivado\. Os arquivos já enviados continuam/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Reativar Laudo antigo" }),
    );
    await waitFor(() =>
      expect(arquivarTipoDeDocumento).toHaveBeenCalledWith("t2", false),
    );
    expect(onMudou).toHaveBeenCalledTimes(2);
  });

  describe("1ª revisão (R1-06) — opções do tipo", () => {
    const novo = async () => {
      montar({ novoNoGrupo: "empresa" });
      return screen.findByLabelText("Nome");
    };

    it("sugestões ao digitar: escolher preenche nome, orientação e o jeito de responder", async () => {
      const nome = await novo();
      fireEvent.change(nome, { target: { value: "sus" } });
      const lista = screen.getByRole("list", {
        name: "Sugestões de documento",
      });
      fireEvent.click(
        within(lista).getByRole("button", { name: /Cartão do SUS/ }),
      );
      expect(nome).toHaveValue("Cartão do SUS");
      expect(screen.getByLabelText(/Orientação para quem envia/)).toHaveValue(
        "Informe os 15 números do cartão.",
      );
      expect(
        screen.getByRole("radio", { name: /Texto ou número/ }),
      ).toBeChecked();
      // Escolhida, a sugestão some.
      expect(
        screen.queryByRole("list", { name: "Sugestões de documento" }),
      ).toBeNull();
    });

    it("não sugere o que já é tipo ativo da empresa", async () => {
      vi.mocked(listarTiposDeDocumento).mockResolvedValue([
        tipo({ nome: "Cartão do SUS" }),
      ]);
      const nome = await novo();
      await waitFor(() => expect(listarTiposDeDocumento).toHaveBeenCalled());
      fireEvent.change(nome, { target: { value: "sus" } });
      expect(
        screen.queryByRole("list", { name: "Sugestões de documento" }),
      ).toBeNull();
    });

    it("texto ou número: sem formatos, frente e verso nem arquivo para baixar; salva como texto", async () => {
      vi.mocked(criarTipoDeDocumento).mockResolvedValue(tipo({ id: "t9" }));
      fireEvent.change(await novo(), { target: { value: "Chave Pix" } });
      fireEvent.click(screen.getByRole("radio", { name: /Texto ou número/ }));
      expect(screen.queryByRole("checkbox", { name: "PDF" })).toBeNull();
      expect(screen.queryByText("Pedir frente e verso")).toBeNull();
      expect(screen.queryByText(/Arquivo para baixar/)).toBeNull();
      expect(
        within(
          screen.getByRole("region", { name: "Prévia na lista de documentos" }),
        ).getByText("Preencher"),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
      await waitFor(() =>
        expect(criarTipoDeDocumento).toHaveBeenCalledWith(
          expect.objectContaining({
            resposta: "texto",
            frenteVerso: false,
          }),
        ),
      );
    });

    it("arquivo: formatos marcados, frente e verso e a prévia com eles", async () => {
      vi.mocked(criarTipoDeDocumento).mockResolvedValue(tipo({ id: "t9" }));
      fireEvent.change(await novo(), {
        target: { value: "Carteira do conselho" },
      });
      fireEvent.click(screen.getByRole("checkbox", { name: "JPG" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "WebP" }));
      fireEvent.click(
        screen.getByRole("checkbox", { name: /Pedir frente e verso/ }),
      );
      expect(
        screen.getByRole("region", { name: "Prévia na lista de documentos" }),
      ).toHaveTextContent("PDF, PNG ou WebP");
      // R5-06 — frente e verso: uma linha por lado na prévia.
      expect(
        screen.getByRole("region", { name: "Prévia na lista de documentos" }),
      ).toHaveTextContent(/— frente[\s\S]*— verso/);
      fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
      await waitFor(() =>
        expect(criarTipoDeDocumento).toHaveBeenCalledWith(
          expect.objectContaining({
            resposta: "arquivo",
            formatos: ["pdf", "png", "webp"],
            frenteVerso: true,
          }),
        ),
      );
    });

    it("sem nenhum formato: erro e nada é enviado", async () => {
      fireEvent.change(await novo(), { target: { value: "Laudo" } });
      for (const f of ["PDF", "JPG", "PNG"]) {
        fireEvent.click(screen.getByRole("checkbox", { name: f }));
      }
      fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Marque ao menos um formato aceito.",
      );
      expect(criarTipoDeDocumento).not.toHaveBeenCalled();
    });

    it("arquivo para baixar: vai depois de criar o tipo, com o id dele", async () => {
      vi.mocked(criarTipoDeDocumento).mockResolvedValue(tipo({ id: "t9" }));
      vi.mocked(enviarModeloDoTipo).mockResolvedValue(tipo({ id: "t9" }));
      fireEvent.change(await novo(), { target: { value: "Termo assinado" } });
      const modelo = new File(["%PDF-1.4"], "termo.pdf", {
        type: "application/pdf",
      });
      fireEvent.change(screen.getByLabelText("Arquivo para baixar"), {
        target: { files: [modelo] },
      });
      expect(screen.getByText("termo.pdf")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
      await waitFor(() =>
        expect(enviarModeloDoTipo).toHaveBeenCalledWith("t9", modelo),
      );
    });

    it("arquivo para baixar que não é PDF, DOC ou DOCX: erro antes de enviar", async () => {
      fireEvent.change(await novo(), { target: { value: "Termo" } });
      fireEvent.change(screen.getByLabelText("Arquivo para baixar"), {
        target: {
          files: [new File(["x"], "termo.png", { type: "image/png" })],
        },
      });
      fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
      expect(screen.getByRole("alert")).toHaveTextContent(/PDF, DOC ou DOCX/);
      expect(criarTipoDeDocumento).not.toHaveBeenCalled();
    });

    it("editar: o modelo atual aparece; Tirar remove ao salvar", async () => {
      vi.mocked(listarTiposDeDocumento).mockResolvedValue([
        tipo({
          modelo: {
            nomeArquivo: "formulario.pdf",
            formato: "pdf",
            tamanhoBytes: 2048,
            enviadoEm: "2026-11-28T12:00:00.000Z",
          },
        }),
      ]);
      vi.mocked(alterarTipoDeDocumento).mockResolvedValue(tipo());
      vi.mocked(removerModeloDoTipo).mockResolvedValue(tipo());
      montar();
      fireEvent.click(
        await screen.findByRole("button", {
          name: "Editar Certificado de NR-35",
        }),
      );
      expect(screen.getByText("formulario.pdf")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Tirar" }));
      fireEvent.click(
        screen.getByRole("button", { name: "Salvar alterações" }),
      );
      await waitFor(() =>
        expect(removerModeloDoTipo).toHaveBeenCalledWith("t1"),
      );
    });

    it("falha do modelo: o tipo fica salvo e o aviso diz que o arquivo não foi", async () => {
      vi.mocked(criarTipoDeDocumento).mockResolvedValue(tipo({ id: "t9" }));
      vi.mocked(enviarModeloDoTipo).mockRejectedValue(
        new ApiError(422, "x", {
          codigo: "documento_modelo_reprovado_antivirus",
        }),
      );
      const { onMudou } = montar({ novoNoGrupo: null });
      fireEvent.click(await screen.findByRole("button", { name: "Novo tipo" }));
      fireEvent.change(screen.getByLabelText("Nome"), {
        target: { value: "Termo" },
      });
      fireEvent.change(screen.getByLabelText("Arquivo para baixar"), {
        target: {
          files: [new File(["%PDF"], "t.pdf", { type: "application/pdf" })],
        },
      });
      fireEvent.click(screen.getByRole("button", { name: "Adicionar tipo" }));
      expect(
        await screen.findByText(
          /Termo: tipo adicionado\. O arquivo para baixar não foi salvo/,
        ),
      ).toBeInTheDocument();
      expect(onMudou).toHaveBeenCalled();
    });
  });
});

describe("TiposDeDocumentoDaEmpresa (T217) — 2ª revisão", () => {
  it("R2-11: ativos antes dos arquivados, mesmo quando a API manda misturado", async () => {
    vi.mocked(listarTiposDeDocumento).mockResolvedValue([
      tipo({ id: "a1", nome: "Laudo antigo", arquivado: true }),
      tipo({ id: "a2", nome: "Certificado de NR-35" }),
      tipo({ id: "a3", nome: "Crachá velho", arquivado: true }),
      tipo({ id: "a4", nome: "Termo de sigilo" }),
    ]);
    montar();
    const lista = await screen.findByRole("list", { name: "Tipos da empresa" });
    const nomes = within(lista)
      .getAllByRole("listitem")
      .map((i) => i.querySelector(".documentos__nome")!.textContent);
    expect(nomes).toEqual([
      "Certificado de NR-35",
      "Termo de sigilo",
      "Laudo antigo",
      "Crachá velho",
    ]);
  });

  it("R2-11: o resumo diz como responde, os formatos, frente e verso e o modelo", async () => {
    vi.mocked(listarTiposDeDocumento).mockResolvedValue([
      tipo({
        id: "b1",
        nome: "Carteira do conselho",
        resposta: "arquivo",
        formatos: ["pdf", "png"],
        frenteVerso: true,
        modelo: {
          nomeArquivo: "modelo.pdf",
          formato: "pdf",
          tamanhoBytes: 10,
          enviadoEm: "2026-11-28T12:00:00.000Z",
        },
      }),
      tipo({ id: "b2", nome: "Cartão do SUS", resposta: "texto" }),
      tipo({ id: "b3", nome: "Laudo" }),
    ]);
    montar();
    const lista = await screen.findByRole("list", { name: "Tipos da empresa" });
    const [conselho, sus, laudo] = within(lista).getAllByRole("listitem");
    expect(conselho).toHaveTextContent(
      "Arquivo: PDF ou PNG · frente e verso · com arquivo para baixar",
    );
    expect(sus).toHaveTextContent("Texto ou número");
    expect(sus).not.toHaveTextContent("Arquivo:");
    expect(laudo).toHaveTextContent("Arquivo: PDF, JPG ou PNG");
    expect(laudo).not.toHaveTextContent("frente e verso");
    expect(laudo).not.toHaveTextContent("para baixar");
  });

  it("R2-12: a prévia mostra 'Baixar modelo' quando há arquivo para baixar", async () => {
    montar({ novoNoGrupo: null });
    fireEvent.click(await screen.findByRole("button", { name: "Novo tipo" }));
    const previa = () =>
      screen.getByRole("region", { name: "Prévia na lista de documentos" });
    expect(previa().querySelector('[title="Baixar modelo"]')).toBeNull();
    fireEvent.change(screen.getByLabelText("Arquivo para baixar"), {
      target: {
        files: [new File(["%PDF"], "t.pdf", { type: "application/pdf" })],
      },
    });
    expect(previa().querySelector('[title="Baixar modelo"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tirar" }));
    expect(previa().querySelector('[title="Baixar modelo"]')).toBeNull();
  });

  it("R2-12: com resposta em texto, a prévia não oferece modelo", async () => {
    vi.mocked(listarTiposDeDocumento).mockResolvedValue([
      tipo({
        modelo: {
          nomeArquivo: "f.pdf",
          formato: "pdf",
          tamanhoBytes: 10,
          enviadoEm: "2026-11-28T12:00:00.000Z",
        },
      }),
    ]);
    montar();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Editar Certificado de NR-35",
      }),
    );
    const previa = () =>
      screen.getByRole("region", { name: "Prévia na lista de documentos" });
    expect(previa().querySelector('[title="Baixar modelo"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /Texto ou número/ }));
    expect(previa().querySelector('[title="Baixar modelo"]')).toBeNull();
  });
});
