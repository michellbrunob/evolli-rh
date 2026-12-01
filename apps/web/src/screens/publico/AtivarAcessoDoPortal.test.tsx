/**
 * T224 — D3: ativação em 2 etapas e "Primeiro acesso". Dados sintéticos.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AtivarAcessoDoPortal,
  forcaDaSenha,
  mascararCpf,
  mascararTelefone,
  regrasDaSenha,
} from "./AtivarAcessoDoPortal";
import { PrimeiroAcessoDoPortal } from "./PrimeiroAcessoDoPortal";
import {
  abrirConvite,
  concluirAtivacao,
  confirmarIdentidade,
  ErroDoPortal,
  pedirPrimeiroAcesso,
} from "../../api/portalClient";
import { telaPublicaDoPortal, tokenDaAtivacao } from "../../app/rotaPublica";

vi.mock("../../api/portalClient", async () => {
  const actual = await vi.importActual<typeof import("../../api/portalClient")>(
    "../../api/portalClient",
  );
  return {
    ...actual,
    abrirConvite: vi.fn(),
    confirmarIdentidade: vi.fn(),
    concluirAtivacao: vi.fn(),
    pedirPrimeiroAcesso: vi.fn(),
  };
});

const HASH = "#/portal/ativar?token=tok-sintetico";

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
  vi.mocked(abrirConvite).mockResolvedValue({
    primeiroNome: "Pessoa",
    empresa: "Empresa Exemplo",
  });
});

describe("T224 — regras e máscaras", () => {
  it("rotas públicas do Portal", () => {
    expect(telaPublicaDoPortal(HASH)).toBe("ativar");
    expect(telaPublicaDoPortal("#/portal/ativar")).toBe("ativar");
    expect(telaPublicaDoPortal("#/portal/primeiro-acesso")).toBe(
      "primeiro-acesso",
    );
    expect(telaPublicaDoPortal("#/portal/inicio")).toBeNull();
    expect(tokenDaAtivacao("#/portal/ativar?token=a%2Bb")).toBe("a+b");
    expect(tokenDaAtivacao("#/portal/ativar")).toBeNull();
  });

  it("máscaras descartam letras", () => {
    expect(mascararCpf("529abc98224725")).toBe("529.982.247-25");
    expect(mascararCpf("5299")).toBe("529.9");
    expect(mascararTelefone("21988887777")).toBe("(21) 98888-7777");
    expect(mascararTelefone("+5521988887777")).toBe("(21) 98888-7777");
    expect(mascararTelefone("x")).toBe("");
  });

  it("regras da senha e força", () => {
    expect(regrasDaSenha("abc", "abc")).toEqual({
      tamanho: false,
      letraENumero: false,
      iguais: true,
    });
    expect(regrasDaSenha("Sintetica9", "Sintetica9")).toEqual({
      tamanho: true,
      letraENumero: true,
      iguais: true,
    });
    expect(forcaDaSenha("")).toBe(0);
    expect(forcaDaSenha("abcdefgh")).toBe(1);
    expect(forcaDaSenha("Sintetica9!xyz")).toBe(4);
  });
});

describe("T224 — ativação", () => {
  it("o token sai do endereço; link inválido mostra o caminho", async () => {
    vi.mocked(abrirConvite).mockRejectedValue(
      new ErroDoPortal(404, { codigo: "convite_invalido" }),
    );
    window.history.replaceState(null, "", `/${HASH}`);
    render(<AtivarAcessoDoPortal hashInicial={HASH} />);
    expect(
      await screen.findByRole("heading", { name: "Este link não vale" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#/portal/ativar");
    expect(
      screen.getByRole("link", { name: "Pedir um link novo" }),
    ).toHaveAttribute("href", "#/portal/primeiro-acesso");
  });

  it("vencido e já usado têm textos próprios", async () => {
    vi.mocked(abrirConvite).mockRejectedValueOnce(
      new ErroDoPortal(410, { codigo: "convite_expirado" }),
    );
    const { unmount } = render(<AtivarAcessoDoPortal hashInicial={HASH} />);
    expect(
      await screen.findByRole("heading", { name: "Este link venceu" }),
    ).toBeInTheDocument();
    unmount();
    vi.mocked(abrirConvite).mockRejectedValueOnce(
      new ErroDoPortal(410, { codigo: "convite_usado" }),
    );
    render(<AtivarAcessoDoPortal hashInicial={HASH} />);
    expect(
      await screen.findByRole("heading", { name: "Este link já foi usado" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Pedir um link novo" }),
    ).not.toBeInTheDocument();
  });

  it("etapa 1: CPF incompleto avisa sem enviar; errado diz quantas tentativas restam", async () => {
    render(<AtivarAcessoDoPortal hashInicial={HASH} />);
    expect(
      await screen.findByRole("heading", { name: "Olá, Pessoa!" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Empresa Exemplo convidou você"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Etapa 1 de 2: Confirmar identidade" }),
    ).toBeInTheDocument();
    const cpf = screen.getByLabelText("CPF");
    expect(cpf).toHaveAttribute("inputmode", "numeric");
    fireEvent.change(cpf, { target: { value: "529982" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Digite os 11 números do seu CPF.",
    );
    expect(cpf).toHaveAttribute("aria-invalid", "true");
    expect(confirmarIdentidade).not.toHaveBeenCalled();

    vi.mocked(confirmarIdentidade).mockRejectedValueOnce(
      new ErroDoPortal(422, { codigo: "cpf_nao_confere", restantes: 1 }),
    );
    fireEvent.change(cpf, { target: { value: "12345678909" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "O CPF não confere com o cadastro. Resta 1 tentativa.",
    );
  });

  it("etapa 2: só habilita com tudo certo e cria o acesso", async () => {
    vi.mocked(confirmarIdentidade).mockResolvedValue({
      emailLogin: "pessoa@example.test",
      telefone: "+5511900000000",
    });
    vi.mocked(concluirAtivacao).mockResolvedValue();
    render(<AtivarAcessoDoPortal hashInicial={HASH} />);
    fireEvent.change(await screen.findByLabelText("CPF"), {
      target: { value: "529.982.247-25" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(
      await screen.findByRole("heading", { name: "Crie seu acesso" }),
    ).toBeInTheDocument();
    expect(confirmarIdentidade).toHaveBeenCalledWith(
      "tok-sintetico",
      "52998224725",
    );
    expect(screen.getByLabelText("E-mail para avisos")).toHaveValue(
      "pessoa@example.test",
    );
    expect(screen.getByLabelText("Celular")).toHaveValue("(11) 90000-0000");

    const criar = screen.getByRole("button", { name: "Criar conta e entrar" });
    expect(criar).toBeDisabled();
    expect(
      screen.getByText("Crie uma senha que siga as regras."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "Sintetica9" },
    });
    expect(screen.getByText("Força da senha: Razoável")).toBeInTheDocument();
    expect(
      screen.getByText("Confirme a senha para continuar."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Confirmar senha"), {
      target: { value: "Sintetica9" },
    });
    expect(
      screen.getByText("Aceite os termos de uso e a política de privacidade."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(criar).toBeEnabled();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Mostrar senha" })[0]!,
    );
    expect(screen.getByLabelText("Senha")).toHaveAttribute("type", "text");
    fireEvent.click(criar);
    await waitFor(() =>
      expect(concluirAtivacao).toHaveBeenCalledWith({
        token: "tok-sintetico",
        cpf: "52998224725",
        senha: "Sintetica9",
        emailAvisos: "pessoa@example.test",
        telefone: "11900000000",
      }),
    );
    await waitFor(() => expect(window.location.hash).toBe("#/portal/inicio"));
  });

  it("termos e privacidade abrem em janela", async () => {
    vi.mocked(confirmarIdentidade).mockResolvedValue({
      emailLogin: "pessoa@example.test",
      telefone: null,
    });
    render(<AtivarAcessoDoPortal hashInicial={HASH} />);
    fireEvent.change(await screen.findByLabelText("CPF"), {
      target: { value: "52998224725" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Política de privacidade" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Política de privacidade" }),
    ).toHaveTextContent("Você vê só as suas informações.");
  });
});

describe("T224 — primeiro acesso", () => {
  it("botão só com e-mail; resposta sempre neutra", async () => {
    vi.mocked(pedirPrimeiroAcesso).mockResolvedValue();
    render(<PrimeiroAcessoDoPortal />);
    const enviar = screen.getByRole("button", {
      name: "Enviar link de acesso",
    });
    expect(enviar).toBeDisabled();
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "pessoa@example.test" },
    });
    fireEvent.click(enviar);
    expect(
      await screen.findByRole("heading", { name: "Confira o seu e-mail" }),
    ).toBeInTheDocument();
    expect(pedirPrimeiroAcesso).toHaveBeenCalledWith("pessoa@example.test");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Se este e-mail estiver no cadastro",
    );
  });

  it("e-mail fora da forma é avisado antes de enviar", () => {
    render(<PrimeiroAcessoDoPortal />);
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "sem-arroba" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Enviar link de acesso" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Informe um e-mail válido.",
    );
    expect(pedirPrimeiroAcesso).not.toHaveBeenCalled();
  });
});
