/**
 * T231 — telas da fatia 2 com cliente falso e dados sintéticos: importar
 * currículos (conferir → importar, um arquivo por vez, consentimento
 * obrigatório) e a página de carreiras (criar com o endereço conferido;
 * salvar só com mudança, recusas por campo).
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ErroDoRecrutamento,
  type ClienteDoRecrutamento,
  type PaginaDoEditor,
} from "../../api/recrutamentoClient";
import { ImportarCurriculos } from "./ImportarCurriculos";
import { PaginaDeCarreiras } from "./PaginaDeCarreiras";

function arquivo(nome: string, bytes = 100): File {
  return new File([new Uint8Array(bytes)], nome, { type: "application/pdf" });
}

function escolher(arquivos: File[]) {
  const entrada = document.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  fireEvent.change(entrada, { target: { files: arquivos } });
}

describe("T231 — importar currículos", () => {
  it("confere, exige o consentimento e importa só os prontos e os já no banco", async () => {
    const conferirImportacao = vi.fn().mockResolvedValue({
      itens: [
        { situacao: "pronto", talentoId: null, erros: [] },
        {
          situacao: "com_problema",
          talentoId: null,
          erros: [{ campo: "email", motivo: "obrigatorio" }],
        },
      ],
    });
    const importarCurriculo = vi.fn().mockResolvedValue({
      talentoId: "t1",
      jaNoBanco: false,
      candidaturaId: null,
      curriculo: "aprovado",
    });
    const cliente = {
      conferirImportacao,
      importarCurriculo,
    } as unknown as ClienteDoRecrutamento;
    render(
      <ImportarCurriculos
        cliente={cliente}
        vagaId={null}
        onNavegar={vi.fn()}
      />,
    );
    escolher([arquivo("um.pdf"), arquivo("dois.pdf"), arquivo("tres.exe")]);
    expect(
      await screen.findByText(/tres\.exe: Formato não aceito/),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nome * (um.pdf)"), {
      target: { value: "Ana" },
    });
    fireEvent.change(screen.getByLabelText("E-mail * (um.pdf)"), {
      target: { value: "ana@exemplo.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Conferir dados" }));
    expect(await screen.findByText("Pronto")).toBeInTheDocument();
    expect(screen.getByText("Com problema")).toBeInTheDocument();
    expect(screen.getByText("Preencha este campo.")).toBeInTheDocument();

    const importar = screen.getByRole("button", {
      name: "Importar 1 currículo",
    });
    expect(importar).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(importar).toBeEnabled();
    fireEvent.click(importar);
    await waitFor(() => expect(importarCurriculo).toHaveBeenCalledTimes(1));
    expect(importarCurriculo.mock.calls[0]![0]).toEqual({
      nome: "Ana",
      email: "ana@exemplo.test",
      consentimento: true,
    });
    expect(importarCurriculo.mock.calls[0]![2]).toBeNull();
    expect(await screen.findByText("Importado")).toBeInTheDocument();
  });

  it("mudar um dado depois de conferir pede nova conferência", async () => {
    const cliente = {
      conferirImportacao: vi.fn().mockResolvedValue({
        itens: [{ situacao: "pronto", talentoId: null, erros: [] }],
      }),
      importarCurriculo: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    render(
      <ImportarCurriculos
        cliente={cliente}
        vagaId={null}
        onNavegar={vi.fn()}
      />,
    );
    escolher([arquivo("um.pdf")]);
    fireEvent.click(
      await screen.findByRole("button", { name: "Conferir dados" }),
    );
    expect(await screen.findByText("Pronto")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nome * (um.pdf)"), {
      target: { value: "Outro" },
    });
    expect(screen.queryByText("Pronto")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Importar 0 currículos" }),
    ).toBeDisabled();
  });
});

const EDITOR: PaginaDoEditor = {
  pagina: {
    codigo: "1234",
    slug: "empresa-teste",
    nomeNaPagina: null,
    frase: null,
    apresentacao: null,
    informacoes: [],
    corMarca: null,
    site: null,
    linkedin: null,
    instagram: null,
    youtube: null,
    contato: null,
    ordemVagas: "recentes",
    bancoAberto: true,
    textoConvite: null,
    logo: false,
    capa: false,
    versao: "v1",
  },
  sugestao: "empresa-teste",
  vagas: [],
};

describe("T231 — página de carreiras", () => {
  it("sem página: cria com o endereço livre", async () => {
    const criarPaginaDeCarreiras = vi
      .fn()
      .mockResolvedValue({ codigo: "1234", slug: "nova", criada: true });
    const paginaDeCarreiras = vi
      .fn()
      .mockResolvedValueOnce({ ...EDITOR, pagina: null, sugestao: "nova" })
      .mockResolvedValue(EDITOR);
    const cliente = {
      paginaDeCarreiras,
      criarPaginaDeCarreiras,
      enderecoDisponivel: vi
        .fn()
        .mockResolvedValue({ slug: "nova", disponivel: true, motivo: null }),
    } as unknown as ClienteDoRecrutamento;
    render(<PaginaDeCarreiras cliente={cliente} onNavegar={vi.fn()} />);
    const criar = await screen.findByRole("button", { name: "Criar página" });
    await waitFor(() => expect(criar).toBeEnabled(), { timeout: 2000 });
    fireEvent.click(criar);
    await waitFor(() =>
      expect(criarPaginaDeCarreiras).toHaveBeenCalledWith("nova"),
    );
    expect(
      await screen.findByRole("button", { name: "Salvar página" }),
    ).toBeDisabled();
  });

  it("endereço em uso trava a criação com o motivo", async () => {
    const cliente = {
      paginaDeCarreiras: vi
        .fn()
        .mockResolvedValue({ ...EDITOR, pagina: null, sugestao: "usada" }),
      enderecoDisponivel: vi
        .fn()
        .mockResolvedValue({
          slug: "usada",
          disponivel: false,
          motivo: "em_uso",
        }),
    } as unknown as ClienteDoRecrutamento;
    render(<PaginaDeCarreiras cliente={cliente} onNavegar={vi.fn()} />);
    expect(
      await screen.findByText(
        /já é usado por outra página/,
        {},
        { timeout: 2000 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Criar página" })).toBeDisabled();
  });

  it("salva a mudança e mostra a recusa de link no campo", async () => {
    const salvarPaginaDeCarreiras = vi
      .fn()
      .mockRejectedValueOnce(
        new ErroDoRecrutamento(422, {
          codigo: "dados_invalidos",
          camposRecusados: [{ campo: "linkedin", motivo: "invalido" }],
        }),
      )
      .mockResolvedValue({
        alterou: true,
        codigo: "1234",
        slug: "empresa-teste",
      });
    const cliente = {
      paginaDeCarreiras: vi.fn().mockResolvedValue(EDITOR),
      salvarPaginaDeCarreiras,
      enderecoDisponivel: vi.fn(),
    } as unknown as ClienteDoRecrutamento;
    render(<PaginaDeCarreiras cliente={cliente} onNavegar={vi.fn()} />);
    const salvar = await screen.findByRole("button", { name: "Salvar página" });
    expect(salvar).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^LinkedIn/), {
      target: { value: "https://exemplo.test/x" },
    });
    expect(salvar).toBeEnabled();
    fireEvent.click(salvar);
    expect(
      await screen.findByText("Use um endereço https:// do LinkedIn."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^LinkedIn/), {
      target: { value: "https://www.linkedin.com/company/x" },
    });
    fireEvent.click(salvar);
    await waitFor(() =>
      expect(salvarPaginaDeCarreiras).toHaveBeenCalledTimes(2),
    );
    expect(salvarPaginaDeCarreiras.mock.calls[1]![0].linkedin).toBe(
      "https://www.linkedin.com/company/x",
    );
    expect(await screen.findByText("Alterações salvas.")).toBeInTheDocument();
  });
});
