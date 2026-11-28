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
  listarTiposDeDocumento,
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
      }),
    );
    expect(onMudou).toHaveBeenCalled();
    expect(
      await screen.findByText("Seguro de vida: tipo adicionado."),
    ).toBeInTheDocument();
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
});
