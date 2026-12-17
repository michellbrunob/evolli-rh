/**
 * T221 — R-05: "Esqueci minha senha" no login (resposta neutra) e a tela de
 * redefinição pelo link (o token sai do endereço; mensagens genéricas).
 */
import { StrictMode } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import { it } from "../test/itAssentado";
import { LoginScreen } from "./LoginScreen";
import { RedefinirSenha } from "./RedefinirSenha";
import {
  definirLarguraDaJanela,
  redefinirLarguraDaJanela,
} from "../test/viewport";
import {
  conviteDaPesquisaPublica,
  ehConviteDeConta,
  ehRedefinicaoDeSenha,
  tokenDaPesquisaPublica,
  tokenDaRedefinicao,
} from "./rotaPublica";
import {
  ApiError,
  redefinirSenha,
  solicitarRedefinicaoDeSenha,
} from "../api/authClient";

vi.mock("../api/authClient", async () => {
  const actual =
    await vi.importActual<typeof import("../api/authClient")>(
      "../api/authClient",
    );
  return {
    ...actual,
    solicitarRedefinicaoDeSenha: vi.fn(),
    redefinirSenha: vi.fn(),
  };
});

const SENHA_NOVA = "uma frase sintetica bem longa 2026";

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", window.location.pathname);
});

describe("T221 — rotas públicas", () => {
  it("reconhece a redefinição e o token", () => {
    expect(ehRedefinicaoDeSenha("#/redefinir-senha?token=abc")).toBe(true);
    expect(ehRedefinicaoDeSenha("#/redefinir-senha")).toBe(true);
    expect(ehRedefinicaoDeSenha("#/pessoas")).toBe(false);
    expect(tokenDaRedefinicao("#/redefinir-senha?token=a%2Db")).toBe("a-b");
    expect(tokenDaRedefinicao("#/redefinir-senha")).toBeNull();
  });

  it("o convite do link (c=) é lido sem atrapalhar o token e a rodada", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(tokenDaPesquisaPublica(`#/p/abc?rodada=30&c=${id}`)).toBe("abc");
    expect(conviteDaPesquisaPublica(`#/p/abc?rodada=30&c=${id}`)).toBe(id);
    expect(conviteDaPesquisaPublica(`#/p/abc?c=${id}`)).toBe(id);
    expect(conviteDaPesquisaPublica("#/p/abc")).toBeNull();
  });
});

describe("T221 — Esqueci minha senha", () => {
  it("pede o link e responde sempre igual (sem dizer se a conta existe)", async () => {
    vi.mocked(solicitarRedefinicaoDeSenha).mockResolvedValue();
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Esqueci minha senha" }),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Esqueci minha senha" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/E-mail/), {
      target: { value: "pessoa@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar link" }));
    await waitFor(() =>
      expect(solicitarRedefinicaoDeSenha).toHaveBeenCalledWith(
        "pessoa@example.test",
      ),
    );
    expect(
      await screen.findByText(/Se houver uma conta com este e-mail/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Voltar para a entrada" }),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Entrar" }),
    ).toBeInTheDocument();
  });

  it("429 vira aviso de muitas tentativas", async () => {
    vi.mocked(solicitarRedefinicaoDeSenha).mockRejectedValue(
      new ApiError(429, "x"),
    );
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Esqueci minha senha" }),
    );
    fireEvent.change(screen.getByLabelText(/E-mail/), {
      target: { value: "pessoa@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Muitas tentativas",
    );
  });
});

describe("T221 — Criar senha nova pelo link", () => {
  it("tira o token do endereço e cria a senha", async () => {
    window.history.replaceState(
      null,
      "",
      "#/redefinir-senha?token=tok-sintetico",
    );
    vi.mocked(redefinirSenha).mockResolvedValue();
    render(<RedefinirSenha />);
    expect(window.location.hash).toBe("#/redefinir-senha");
    fireEvent.change(screen.getByLabelText(/^Senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.change(screen.getByLabelText(/Repita a senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar senha nova" }));
    await waitFor(() =>
      expect(redefinirSenha).toHaveBeenCalledWith("tok-sintetico", SENHA_NOVA),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Senha alterada",
    );
  });

  it("T243 — uma regra só na ajuda, sem a regra antiga de cada conta", () => {
    render(<RedefinirSenha hashInicial="#/redefinir-senha?token=t" />);
    expect(
      screen.getByText(
        "Use pelo menos 8 caracteres, com letra e número. Evite senhas comuns.",
      ),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(
      /15 caracteres|12 caracteres/,
    );
  });

  it("T246 — diz o que faltou antes de enviar: 7 caracteres e 8 sem número", () => {
    render(<RedefinirSenha hashInicial="#/redefinir-senha?token=t" />);
    const tentar = (senha: string) => {
      fireEvent.change(screen.getByLabelText(/^Senha nova/), {
        target: { value: senha },
      });
      fireEvent.change(screen.getByLabelText(/Repita a senha nova/), {
        target: { value: senha },
      });
      fireEvent.click(
        screen.getByRole("button", { name: "Salvar senha nova" }),
      );
    };
    tentar("Sinte1a");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A senha precisa ter pelo menos 8 caracteres.",
    );
    tentar("Sinteabc");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A senha precisa ter um número.",
    );
    expect(redefinirSenha).not.toHaveBeenCalled();
  });

  it("T243 — a recusa do servidor diz exatamente o que faltou", async () => {
    vi.mocked(redefinirSenha).mockRejectedValue(
      new ApiError(422, "x", ["common_password"]),
    );
    render(<RedefinirSenha hashInicial="#/redefinir-senha?token=t" />);
    fireEvent.change(screen.getByLabelText(/^Senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.change(screen.getByLabelText(/Repita a senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar senha nova" }));
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(
      "Essa senha é comum demais. Escolha outra.",
    );
    expect(alerta).not.toHaveTextContent(/painel|Portal/);
  });

  it("confere tamanho e confirmação antes de enviar", () => {
    render(<RedefinirSenha hashInicial="#/redefinir-senha?token=t" />);
    fireEvent.change(screen.getByLabelText(/^Senha nova/), {
      target: { value: "curta" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar senha nova" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A senha precisa ter pelo menos 8 caracteres e um número.",
    );
    fireEvent.change(screen.getByLabelText(/^Senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.change(screen.getByLabelText(/Repita a senha nova/), {
      target: { value: `${SENHA_NOVA}x` },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar senha nova" }));
    expect(screen.getByRole("alert")).toHaveTextContent("não são iguais");
    expect(redefinirSenha).not.toHaveBeenCalled();
  });

  it("link vencido ou usado: mensagem genérica", async () => {
    vi.mocked(redefinirSenha).mockRejectedValue(new ApiError(400, "x"));
    render(<RedefinirSenha hashInicial="#/redefinir-senha?token=t" />);
    fireEvent.change(screen.getByLabelText(/^Senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.change(screen.getByLabelText(/Repita a senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar senha nova" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "O link é inválido, venceu ou já foi usado.",
    );
  });

  it("T243 — no StrictMode (prévia de desenvolvimento) o token do convite não se perde", async () => {
    window.history.replaceState(
      null,
      "",
      "#/redefinir-senha?token=tok-strict&convite=1",
    );
    vi.mocked(redefinirSenha).mockResolvedValue();
    render(
      <StrictMode>
        <RedefinirSenha />
      </StrictMode>,
    );
    expect(
      screen.getByRole("heading", { name: "Criar sua senha" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#/redefinir-senha");
    fireEvent.change(screen.getByLabelText(/^Senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.change(screen.getByLabelText(/Repita a senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar senha nova" }));
    await waitFor(() =>
      expect(redefinirSenha).toHaveBeenCalledWith("tok-strict", SENHA_NOVA),
    );
  });

  it("sem token: explica e leva de volta", () => {
    render(<RedefinirSenha hashInicial="#/redefinir-senha" />);
    expect(screen.getByRole("alert")).toHaveTextContent("não está completo");
  });
});

describe("T226 — D6: convite de conta do painel (criar a 1ª senha)", () => {
  it("o link do convite é reconhecido e o token é lido", () => {
    const h = "#/redefinir-senha?token=a%2Db&convite=1";
    expect(ehRedefinicaoDeSenha(h)).toBe(true);
    expect(tokenDaRedefinicao(h)).toBe("a-b");
    expect(ehConviteDeConta(h)).toBe(true);
    expect(ehConviteDeConta("#/redefinir-senha?token=a")).toBe(false);
  });

  it("mostra 'Criar sua senha', tira o token do endereço e confirma a criação", async () => {
    window.history.replaceState(
      null,
      "",
      "#/redefinir-senha?token=tok-convite&convite=1",
    );
    vi.mocked(redefinirSenha).mockResolvedValue();
    render(<RedefinirSenha />);
    expect(
      screen.getByRole("heading", { name: "Criar sua senha" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#/redefinir-senha");
    fireEvent.change(screen.getByLabelText(/^Senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.change(screen.getByLabelText(/Repita a senha nova/), {
      target: { value: SENHA_NOVA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar senha nova" }));
    await waitFor(() =>
      expect(redefinirSenha).toHaveBeenCalledWith("tok-convite", SENHA_NOVA),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Senha criada");
  });
});

/**
 * T248 — a redefinição e o convite de conta ganham o mesmo painel animado da
 * entrada, à direita no desktop; no celular, só o formulário.
 */
describe("T248 — painel da entrada na redefinição de senha", () => {
  afterEach(() => redefinirLarguraDaJanela());

  it("no desktop: o painel com a grade do mês, as frases e a pausa, depois do formulário", () => {
    window.history.replaceState(
      null,
      "",
      "#/redefinir-senha?token=tok-sintetico",
    );
    render(<RedefinirSenha />);
    const painel = document.querySelector<HTMLElement>(".painel-entrada")!;
    expect(painel).toBeInTheDocument();
    expect(painel.querySelectorAll(".painel-entrada__dia")).toHaveLength(35);
    expect(
      painel.querySelector('[role="group"][aria-label="Frases em destaque"]'),
    ).not.toBeNull();
    expect(
      painel.querySelector('button[aria-label="Pausar animação"]'),
    ).not.toBeNull();
    const principal = screen.getByRole("main");
    expect(
      principal.compareDocumentPosition(painel) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("no celular: sem painel", () => {
    definirLarguraDaJanela(375);
    window.history.replaceState(
      null,
      "",
      "#/redefinir-senha?token=tok-sintetico",
    );
    render(<RedefinirSenha />);
    expect(document.querySelector(".painel-entrada")).toBeNull();
    expect(screen.getByRole("main")).toBeInTheDocument();
  });
});
