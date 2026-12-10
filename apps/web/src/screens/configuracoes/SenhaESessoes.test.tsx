/**
 * T242 (R-225) — Meu perfil: a própria pessoa troca a senha e sai de todos
 * os dispositivos. Dados sintéticos.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, alterarMinhaSenha } from "../../api/usersClient";
import { sairDeTodosOsDispositivos } from "../../api/sessoesClient";
import { SenhaESessoes } from "./SenhaESessoes";

vi.mock("../../api/usersClient", async () => {
  const actual = await vi.importActual<typeof import("../../api/usersClient")>(
    "../../api/usersClient",
  );
  return { ...actual, alterarMinhaSenha: vi.fn() };
});
vi.mock("../../api/sessoesClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../api/sessoesClient")
  >("../../api/sessoesClient");
  return { ...actual, sairDeTodosOsDispositivos: vi.fn() };
});

const SENHA_ATUAL = "Atual!Sintetica2026#Teste";
const SENHA_NOVA = "Nova!Sintetica2026#Trocada";

beforeEach(() => {
  vi.mocked(alterarMinhaSenha).mockReset();
  vi.mocked(sairDeTodosOsDispositivos).mockReset();
});

async function abrirTroca() {
  fireEvent.click(screen.getByRole("button", { name: "Alterar senha" }));
  return screen.findByRole("dialog", { name: "Alterar senha" });
}

function preencher(
  janela: HTMLElement,
  atual: string,
  nova: string,
  confirmacao = nova,
) {
  fireEvent.change(within(janela).getByLabelText(/^Senha atual/), {
    target: { value: atual },
  });
  fireEvent.change(within(janela).getByLabelText(/^Nova senha/), {
    target: { value: nova },
  });
  fireEvent.change(within(janela).getByLabelText(/^Confirme a nova senha/), {
    target: { value: confirmacao },
  });
}

const salvar = (janela: HTMLElement) =>
  fireEvent.click(within(janela).getByRole("button", { name: "Salvar senha" }));

describe("T242 (R-225) — alterar senha", () => {
  it("abre a janela com os três campos de senha, sem nada preenchido", async () => {
    render(<SenhaESessoes onSessaoEncerrada={vi.fn()} />);
    const janela = await abrirTroca();
    for (const rotulo of [
      /^Senha atual/,
      /^Nova senha/,
      /^Confirme a nova senha/,
    ]) {
      const campo = within(janela).getByLabelText(rotulo) as HTMLInputElement;
      expect(campo.type).toBe("password");
      expect(campo.value).toBe("");
    }
    expect(janela).toHaveTextContent(
      "As outras sessões da sua conta são encerradas. Você continua conectado aqui.",
    );
  });

  it("mostra a regra única de senha (T243) no campo da nova senha", async () => {
    render(<SenhaESessoes onSessaoEncerrada={vi.fn()} />);
    const janela = await abrirTroca();
    expect(janela).toHaveTextContent(
      "Use pelo menos 12 caracteres, com letra e número. Evite senhas comuns.",
    );
  });

  it("confere a regra única e a confirmação antes de enviar", async () => {
    render(<SenhaESessoes onSessaoEncerrada={vi.fn()} />);
    const janela = await abrirTroca();

    preencher(janela, SENHA_ATUAL, "curta");
    salvar(janela);
    expect(
      await within(janela).findByText(
        "A senha precisa ter pelo menos 12 caracteres e um número.",
      ),
    ).toBeInTheDocument();

    // 12 caracteres sem número: a regra única também recusa.
    preencher(janela, SENHA_ATUAL, "SoLetrasAqui");
    salvar(janela);
    expect(
      await within(janela).findByText("A senha precisa ter um número."),
    ).toBeInTheDocument();

    preencher(janela, SENHA_ATUAL, SENHA_NOVA, `${SENHA_NOVA}x`);
    salvar(janela);
    expect(
      await within(janela).findByText("As duas senhas precisam ser iguais."),
    ).toBeInTheDocument();
    expect(alterarMinhaSenha).not.toHaveBeenCalled();
  });

  it("salva, fecha a janela e avisa", async () => {
    vi.mocked(alterarMinhaSenha).mockResolvedValue(undefined);
    render(<SenhaESessoes onSessaoEncerrada={vi.fn()} />);
    const janela = await abrirTroca();
    preencher(janela, SENHA_ATUAL, SENHA_NOVA);
    salvar(janela);

    await waitFor(() =>
      expect(alterarMinhaSenha).toHaveBeenCalledWith(SENHA_ATUAL, SENHA_NOVA),
    );
    expect(
      await screen.findByRole("status", { name: "Senha alterada" }),
    ).toHaveTextContent("As outras sessões da sua conta foram encerradas.");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Alterar senha" }),
      ).toBeNull(),
    );
  });

  it("senha atual errada: o erro fica no campo da senha atual", async () => {
    vi.mocked(alterarMinhaSenha).mockRejectedValue(
      new ApiError(422, "x", "conta_senha_atual_incorreta"),
    );
    render(<SenhaESessoes onSessaoEncerrada={vi.fn()} />);
    const janela = await abrirTroca();
    preencher(janela, SENHA_ATUAL, SENHA_NOVA);
    salvar(janela);

    const campo = within(janela).getByLabelText(/^Senha atual/);
    await waitFor(() => expect(campo).toHaveAttribute("aria-invalid", "true"));
    expect(janela).toHaveTextContent("A senha atual não confere.");
  });

  it("senha recusada pela regra, ou tentativas demais: a janela explica", async () => {
    vi.mocked(alterarMinhaSenha)
      .mockRejectedValueOnce(
        new ApiError(422, "x", "senha_fraca", ["common_password"]),
      )
      .mockRejectedValueOnce(
        new ApiError(422, "x", "senha_fraca", ["same_as_current"]),
      );
    render(<SenhaESessoes onSessaoEncerrada={vi.fn()} />);
    const janela = await abrirTroca();
    preencher(janela, SENHA_ATUAL, SENHA_NOVA);
    salvar(janela);
    const campo = within(janela).getByLabelText(/^Nova senha/);
    await waitFor(() => expect(campo).toHaveAttribute("aria-invalid", "true"));
    expect(janela).toHaveTextContent(
      "Essa senha é comum demais. Escolha outra.",
    );

    salvar(janela);
    expect(
      await within(janela).findByText(
        "A senha nova precisa ser diferente da atual.",
      ),
    ).toBeInTheDocument();

    vi.mocked(alterarMinhaSenha).mockRejectedValueOnce(
      new ApiError(429, "Muitas requisições."),
    );
    salvar(janela);
    await waitFor(() =>
      expect(within(janela).getByRole("alert")).toHaveTextContent(
        "Muitas tentativas. Espere alguns minutos e tente de novo.",
      ),
    );
  });

  it("sessão expirada (401) volta para a entrada", async () => {
    vi.mocked(alterarMinhaSenha).mockRejectedValue(new ApiError(401, "x"));
    const encerrada = vi.fn();
    render(<SenhaESessoes onSessaoEncerrada={encerrada} />);
    const janela = await abrirTroca();
    preencher(janela, SENHA_ATUAL, SENHA_NOVA);
    salvar(janela);
    await waitFor(() => expect(encerrada).toHaveBeenCalledTimes(1));
  });
});

describe("T242 (R-225) — sair de todos os dispositivos", () => {
  async function abrirConfirmacao() {
    fireEvent.click(
      screen.getByRole("button", { name: "Sair de todos os dispositivos" }),
    );
    return screen.findByRole("alertdialog", {
      name: "Sair de todos os dispositivos?",
    });
  }

  it("pede confirmação, com o foco em Cancelar; cancelar não sai", async () => {
    render(<SenhaESessoes onSessaoEncerrada={vi.fn()} />);
    const janela = await abrirConfirmacao();
    expect(janela).toHaveTextContent("inclusive esta");
    await waitFor(() =>
      expect(
        within(janela).getByRole("button", { name: "Cancelar" }),
      ).toHaveFocus(),
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(sairDeTodosOsDispositivos).not.toHaveBeenCalled();
  });

  it("confirmar encerra todas as sessões e volta para a entrada", async () => {
    vi.mocked(sairDeTodosOsDispositivos).mockResolvedValue(undefined);
    const encerrada = vi.fn();
    render(<SenhaESessoes onSessaoEncerrada={encerrada} />);
    const janela = await abrirConfirmacao();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Sair de todos" }),
    );
    await waitFor(() =>
      expect(sairDeTodosOsDispositivos).toHaveBeenCalledTimes(1),
    );
    await waitFor(() => expect(encerrada).toHaveBeenCalledTimes(1));
  });

  it("falha fica na janela e não sai", async () => {
    vi.mocked(sairDeTodosOsDispositivos).mockRejectedValue(
      new ApiError(500, "x"),
    );
    const encerrada = vi.fn();
    render(<SenhaESessoes onSessaoEncerrada={encerrada} />);
    const janela = await abrirConfirmacao();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Sair de todos" }),
    );
    expect(await within(janela).findByRole("alert")).toHaveTextContent(
      "Não foi possível encerrar as sessões. Tente de novo.",
    );
    expect(encerrada).not.toHaveBeenCalled();
  });
});

describe("T242 (R-225) — em Meu perfil", () => {
  it("a seção Formas de entrada oferece as duas ações; sem conta, nenhuma", async () => {
    const { MeuPerfilScreen } = await import("./MeuPerfilScreen");
    const conta = {
      email: "pessoa.teste@example.test",
      role: "rh",
      createdAt: "2026-03-15T12:00:00.000Z",
      empresaAtiva: null,
      nomeExibicao: null,
      perfilAtualizadoEm: null,
    };
    const { unmount } = render(<MeuPerfilScreen conta={conta} />);
    const secao = screen
      .getByRole("heading", { name: "Formas de entrada" })
      .closest("section")!;
    expect(
      within(secao).getByRole("button", { name: "Alterar senha" }),
    ).toBeInTheDocument();
    expect(
      within(secao).getByRole("button", {
        name: "Sair de todos os dispositivos",
      }),
    ).toBeInTheDocument();
    unmount();

    render(<MeuPerfilScreen conta={null} />);
    expect(screen.queryByRole("button", { name: "Alterar senha" })).toBeNull();
  });
});
