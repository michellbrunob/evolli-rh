import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import { it } from "../test/itAssentado";
import { readFileSync } from "node:fs";
import { LoginScreen } from "./LoginScreen";
import { ApiError, login, verifyMfa } from "../api/authClient";
import {
  definirLarguraDaJanela,
  redefinirLarguraDaJanela,
} from "../test/viewport";

vi.mock("../api/authClient", async () => {
  const actual =
    await vi.importActual<typeof import("../api/authClient")>(
      "../api/authClient",
    );
  return {
    ...actual,
    login: vi.fn(),
    verifyMfa: vi.fn(),
  };
});

const EMAIL_SINTETICO = "pessoa.teste@example.test";
const SENHA_SINTETICA = "SenhaSintetica123!";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("LoginScreen (T116)", () => {
  it("tem um único h1 'Entrar'", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);

    expect(
      screen.getAllByRole("heading", { level: 1, name: "Entrar" }),
    ).toHaveLength(1);
  });

  it("expõe os campos E-mail e Senha por label, com tipo e autocomplete corretos", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);

    const campoEmail = screen.getByLabelText(/^E-mail\b/i);
    const campoSenha = screen.getByLabelText(/^Senha\b/i);

    expect(campoEmail).toHaveAttribute("type", "email");
    expect(campoEmail).toHaveAttribute("autoComplete", "username");
    expect(campoSenha).toHaveAttribute("type", "password");
    expect(campoSenha).toHaveAttribute("autoComplete", "current-password");
  });

  it("envia e-mail e senha ao backend e chama onLoginSuccess ao entrar com sucesso", async () => {
    vi.mocked(login).mockResolvedValueOnce({ mfaRequerido: false });
    const onLoginSuccess = vi.fn();

    render(<LoginScreen onLoginSuccess={onLoginSuccess} />);

    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: SENHA_SINTETICA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({
        email: EMAIL_SINTETICO,
        password: SENHA_SINTETICA,
      }),
    );
    await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledTimes(1));
  });

  it("desabilita o botão e mostra 'Entrando…' durante o envio", async () => {
    // Em uso real, sucesso troca `onLoginSuccess` -> o pai desmonta esta
    // tela (vira o shell autenticado); aqui o pai é um mock que não desmonta
    // nada, então o teste verifica só o estado ENQUANTO a chamada está
    // pendente — não o que acontece depois que ela resolve.
    vi.mocked(login).mockReturnValueOnce(new Promise(() => {}));

    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: SENHA_SINTETICA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    expect(
      await screen.findByRole("button", { name: "Entrando…" }),
    ).toBeDisabled();
  });

  it("mostra mensagem genérica em falha de credencial (401) — nunca indica o motivo específico", async () => {
    vi.mocked(login).mockRejectedValueOnce(
      new ApiError(401, "Não autorizado."),
    );

    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: "senha-errada" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    const erro = await screen.findByRole("alert");
    expect(erro).toHaveTextContent("E-mail ou senha inválidos.");
    // Nunca indica se o e-mail existe, se a senha falhou ou se a conta está
    // bloqueada — a mesma mensagem serve para todos os três casos.
    expect(erro.textContent).not.toMatch(
      /existe|cadastrad|bloquead|desativad/i,
    );
  });

  it("mostra mensagem distinta de limite de tentativas em 429, sem relacionar a uma conta específica", async () => {
    vi.mocked(login).mockRejectedValueOnce(
      new ApiError(429, "Muitas requisições."),
    );

    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: SENHA_SINTETICA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
    );
  });

  it("mostra mensagem de indisponibilidade (não de credencial) para erro de servidor (500) — nunca sugere e-mail ou senha errados", async () => {
    vi.mocked(login).mockRejectedValueOnce(new ApiError(500, "Erro interno."));

    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: SENHA_SINTETICA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    const erro = await screen.findByRole("alert");
    expect(erro).toHaveTextContent(
      "Não foi possível entrar. Tente novamente em instantes.",
    );
    expect(erro.textContent).not.toMatch(/e-mail ou senha/i);
  });

  it("mostra mensagem de conectividade para falha inesperada (ex.: rede fora do ar)", async () => {
    vi.mocked(login).mockRejectedValueOnce(new Error("network down"));

    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: SENHA_SINTETICA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível entrar. Verifique sua conexão e tente novamente.",
    );
  });

  it("limpa o campo de senha após uma tentativa que falhou, mantém o e-mail", async () => {
    vi.mocked(login).mockRejectedValueOnce(
      new ApiError(401, "Não autorizado."),
    );

    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: "senha-errada" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    await screen.findByRole("alert");
    expect(screen.getByLabelText(/^Senha\b/i)).toHaveValue("");
    expect(screen.getByLabelText(/^E-mail\b/i)).toHaveValue(EMAIL_SINTETICO);
  });

  it("nunca grava e-mail ou senha em localStorage ou sessionStorage", async () => {
    const localStorageSpy = vi.spyOn(Storage.prototype, "setItem");
    vi.mocked(login).mockResolvedValueOnce({ mfaRequerido: false });

    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: SENHA_SINTETICA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(login).toHaveBeenCalled());
    expect(localStorageSpy).not.toHaveBeenCalled();
  });

  it("não referencia cadastro público, gestão de usuários, MFA ou SSO", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);

    const texto = document.body.innerHTML.toLowerCase();

    // T221 (R-05) — "Esqueci minha senha" passou a existir: o servidor agora
    // honra o pedido do link (fase "esqueci" + tela RedefinirSenha). O resto
    // continua proibido.
    // Prefixos: pegam a família inteira da palavra ("cadastro", "cadastre-se",
    // "cadastrar"), que é o ponto — a ação não entra sob nenhuma flexão.
    for (const trechoProibido of [
      "cadastr",
      "redefinir",
      "recuper",
      "cpf",
      // T160 — a renovação visual não pode trazer ação sem contrato junto.
      // Cada um destes é uma promessa que o servidor não honra hoje.
      "captcha",
      "lembrar",
      "registro de ponto",
      "bater ponto",
      "google",
      "microsoft",
    ]) {
      expect(texto).not.toContain(trechoProibido);
    }

    // Palavras inteiras: "sso" e "mfa" são siglas, e como trecho solto davam
    // falso positivo em palavra legítima — "acesso" contém "sso". Medido
    // na T160: a guarda por trecho reprovava a frase "acesso restrito".
    for (const siglaProibida of ["sso", "mfa"]) {
      expect(texto).not.toMatch(new RegExp(`\b${siglaProibida}\b`));
    }
  });

  describe("segundo fator (T126)", () => {
    async function entrarComMfaRequerido() {
      vi.mocked(login).mockResolvedValueOnce({
        mfaRequerido: true,
        challengeToken: "challenge-opaco-123",
      });
      render(<LoginScreen onLoginSuccess={vi.fn()} />);
      fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
        target: { value: EMAIL_SINTETICO },
      });
      fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
        target: { value: SENHA_SINTETICA },
      });
      fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
      await screen.findByRole("heading", {
        level: 1,
        name: "Verificação em duas etapas",
      });
    }

    it("MFA requerido: troca para a etapa do 2º fator, com h1 único e sem shell", async () => {
      await entrarComMfaRequerido();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(
        screen.getByLabelText(/Código de verificação/i),
      ).toBeInTheDocument();
      // Nenhuma sessão plena: onLoginSuccess não foi chamado ainda.
      expect(
        screen.queryByRole("navigation", { name: "Navegação do painel" }),
      ).not.toBeInTheDocument();
    });

    it("verificação válida chama verifyMfa com o challenge e libera onLoginSuccess", async () => {
      vi.mocked(login).mockResolvedValueOnce({
        mfaRequerido: true,
        challengeToken: "challenge-opaco-123",
      });
      vi.mocked(verifyMfa).mockResolvedValueOnce(undefined);
      const onLoginSuccess = vi.fn();
      render(<LoginScreen onLoginSuccess={onLoginSuccess} />);
      fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
        target: { value: EMAIL_SINTETICO },
      });
      fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
        target: { value: SENHA_SINTETICA },
      });
      fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
      await screen.findByLabelText(/Código de verificação/i);

      fireEvent.change(screen.getByLabelText(/Código de verificação/i), {
        target: { value: "123456" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Verificar" }));

      await waitFor(() =>
        expect(verifyMfa).toHaveBeenCalledWith({
          challengeToken: "challenge-opaco-123",
          code: "123456",
        }),
      );
      await waitFor(() => expect(onLoginSuccess).toHaveBeenCalledTimes(1));
    });

    it("verificação inválida (401): erro genérico e limpa o campo de código, sem liberar sessão", async () => {
      await entrarComMfaRequerido();
      vi.mocked(verifyMfa).mockRejectedValueOnce(
        new ApiError(401, "Não autorizado."),
      );

      fireEvent.change(screen.getByLabelText(/Código de verificação/i), {
        target: { value: "000000" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Verificar" }));

      const erro = await screen.findByRole("alert");
      expect(erro).toHaveTextContent("Código inválido ou expirado.");
      expect(erro.textContent).not.toMatch(
        /conta|usad|existe|expirou o token/i,
      );
      expect(screen.getByLabelText(/Código de verificação/i)).toHaveValue("");
    });

    it("'Voltar' retorna à etapa de credenciais e limpa código/challenge", async () => {
      await entrarComMfaRequerido();
      fireEvent.change(screen.getByLabelText(/Código de verificação/i), {
        target: { value: "999999" },
      });

      fireEvent.click(screen.getByRole("button", { name: "Voltar" }));

      expect(
        screen.getByRole("heading", { level: 1, name: "Entrar" }),
      ).toBeInTheDocument();
      // Senha foi limpa; e-mail preservado.
      expect(screen.getByLabelText(/^Senha\b/i)).toHaveValue("");
    });

    it("nunca grava challenge ou código em localStorage/sessionStorage", async () => {
      const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
      await entrarComMfaRequerido();
      vi.mocked(verifyMfa).mockResolvedValueOnce(undefined);
      fireEvent.change(screen.getByLabelText(/Código de verificação/i), {
        target: { value: "123456" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Verificar" }));
      await waitFor(() => expect(verifyMfa).toHaveBeenCalled());

      expect(setItemSpy).not.toHaveBeenCalled();
      // O challenge não aparece em nenhum atributo de DOM persistente.
      expect(document.body.innerHTML).not.toContain("challenge-opaco-123");
    });
  });
});

/**
 * T160 — composição institucional da porta de entrada.
 *
 * O que estes testes prendem não é estética: é que a renovação visual **não
 * trouxe promessa junto**. Uma tela de login é o lugar mais fácil do produto
 * para alguém acrescentar "entrar com Google", "lembrar-me" ou "esqueci minha
 * senha" — nenhum dos três tem contrato, e os três parecem inofensivos.
 */
describe("LoginScreen — composição institucional (T160)", () => {
  // T248 — o painel mora em `painelEntrada/`, compartilhado com as telas
  // públicas; o contrato visual vale para os dois arquivos juntos.
  const css = [
    readFileSync("src/app/LoginScreen.css", "utf8"),
    readFileSync("src/app/painelEntrada/PainelDaEntrada.css", "utf8"),
  ].join("\n");

  it("a marca azul abre a área do formulário; no painel marinho, só o símbolo branco, decorativo", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const marca = screen.getByRole("img", { name: "Evolli" });
    expect(marca.getAttribute("src")).toMatch(/evolli-horizontal\.svg$/);
    expect(screen.getByRole("main")).toContainElement(marca);
    const painel = document.querySelector(".painel-entrada")!;
    const simbolo = painel.querySelector("img")!;
    expect(simbolo.getAttribute("src")).toMatch(/evolli-symbol-branco\.svg$/);
    expect(simbolo).toHaveAttribute("alt", "");
    expect(document.body.textContent).not.toContain("Evolli RH");
    // Só os arquivos locais da marca, nenhuma outra imagem.
    expect(document.querySelectorAll("img")).toHaveLength(2);
  });

  it("pouco texto, e com sentido: uma frase em destaque no painel, como pedir acesso e o aviso de acesso restrito", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const painel = document.querySelector<HTMLElement>(".painel-entrada")!;
    // T248 — o painel mostra uma frase por vez (a primeira ao abrir).
    expect(painel.querySelector(".painel-entrada__frase")).toHaveTextContent(
      "A escala da equipe, clara de ponta a ponta.",
    );
    // O painel não é região nem título: é apresentação, fora da leitura
    // principal da tela.
    expect(within(painel).queryAllByRole("heading")).toHaveLength(0);
    const principal = screen.getByRole("main");
    expect(principal).toHaveTextContent(
      "Use o e-mail e a senha da sua conta. Serve para o painel do RH e para o Portal do colaborador.",
    );
    expect(principal).toHaveTextContent(
      "Ainda não tem acesso? Peça a quem administra o Evolli na sua empresa. Recebeu o convite do Portal e ainda não criou a senha? Primeiro acesso",
    );
    expect(principal).toHaveTextContent(
      "Acesso restrito a contas autorizadas.",
    );
  });

  it("T227 — a versão em uso, discreta, no pé do acesso", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    expect(screen.getByRole("main")).toHaveTextContent(/Evolli v\d+\.\d+\.\d+/);
  });

  it("mostrar a senha: alterna o tipo do campo, diz o estado e volta a esconder ao entrar", async () => {
    vi.mocked(login).mockRejectedValueOnce(new ApiError(401, "nao importa"));
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const campo = screen.getByLabelText(/^Senha\b/i);
    const olho = screen.getByRole("button", { name: "Mostrar senha" });
    expect(olho).toHaveAttribute("type", "button");
    expect(olho).toHaveAttribute("aria-pressed", "false");
    expect(olho).toHaveAttribute("aria-controls", campo.id);

    fireEvent.click(olho);
    expect(campo).toHaveAttribute("type", "text");
    expect(campo).toHaveAttribute("autoComplete", "current-password");
    // Botão de alternância: o nome fica, o estado vem de aria-pressed.
    expect(olho).toHaveAttribute("aria-pressed", "true");
    expect(olho).toHaveAccessibleName("Mostrar senha");
    fireEvent.click(olho);
    expect(campo).toHaveAttribute("type", "password");

    fireEvent.click(olho);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(campo, { target: { value: SENHA_SINTETICA } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await screen.findByRole("alert");
    // Nunca fica à mostra depois de uma tentativa.
    expect(screen.getByLabelText(/^Senha\b/i)).toHaveAttribute(
      "type",
      "password",
    );
    expect(
      screen.getByRole("button", { name: "Mostrar senha" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("T248 — o fundo é a grade de um mês desenhada aqui: nada de imagem, vídeo ou recurso externo", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const grade = document.querySelector<HTMLElement>(".painel-entrada__mes")!;
    expect(grade).toBeInTheDocument();
    // Decoração: fora da árvore de acessibilidade.
    expect(grade).toHaveAttribute("aria-hidden", "true");

    // Cinco semanas de sete dias; os dias 1 a 31 do mês, em ordem.
    const casas = grade.querySelectorAll(".painel-entrada__dia");
    expect(casas).toHaveLength(35);
    const numeros = [...casas]
      .map((c) => c.textContent)
      .filter((t): t is string => Boolean(t));
    expect(numeros).toEqual(
      Array.from({ length: 31 }, (_, i) => String(i + 1)),
    );

    // Nada que puxe arquivo de fora.
    expect(
      grade.querySelectorAll("img, image, use, video, iframe, canvas"),
    ).toHaveLength(0);
    expect(grade.innerHTML).not.toMatch(/https?:/);
    expect(grade.innerHTML).not.toMatch(/url\(/);
  });

  it("T248 — os dias acendem em ondas: o atraso cresce na diagonal da grade", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const casas = [
      ...document.querySelectorAll<HTMLElement>(".painel-entrada__dia"),
    ];
    const atraso = (i: number) =>
      Number.parseFloat(casas[i]!.style.getPropertyValue("--atraso"));
    // Mesma diagonal (linha + coluna), mesmo tempo; a seguinte, mais tarde.
    expect(atraso(1)).toBe(atraso(7));
    expect(atraso(2)).toBeGreaterThan(atraso(1));
    expect(atraso(34)).toBeGreaterThan(atraso(0));
    // Alguns dias acendem com a cor de ação do tema da conta.
    expect(
      document.querySelectorAll(".painel-entrada__dia--acao").length,
    ).toBeGreaterThan(0);
  });

  it("o fundo abstrato é decorativo e não entra na árvore de acessibilidade", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const decorativos = document.querySelectorAll("svg");
    expect(decorativos.length).toBeGreaterThan(0);
    for (const svg of decorativos) {
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("focusable", "false");
    }
    // T210 — a única imagem com papel é a marca, com o nome "Evolli".
    expect(
      screen.queryAllByRole("img").map((i) => i.getAttribute("alt")),
    ).toEqual(["Evolli"]);
  });

  it("o conteúdo da entrada vive num <main>, com um único h1", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const principal = screen.getByRole("main");
    const titulos = screen.getAllByRole("heading", { level: 1 });
    expect(titulos).toHaveLength(1);
    expect(principal).toContainElement(titulos[0]!);
  });

  it("o painel institucional não vira segundo h1", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("o único link da porta de entrada é o Primeiro acesso ao Portal (T224)", () => {
    // Nenhuma saída para fora do produto: só a tela pública do Portal, que
    // tem contrato no servidor (resposta neutra).
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent("Primeiro acesso");
    expect(links[0]).toHaveAttribute("href", "#/portal/primeiro-acesso");
  });

  it("na etapa de credenciais, só mostrar a senha, Entrar e Esqueci minha senha", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    expect(
      within(screen.getByRole("main"))
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") ?? b.textContent),
    ).toEqual(["Mostrar senha", "Entrar", "Esqueci minha senha"]);
  });

  it("a ordem de foco é e-mail, senha, mostrar a senha, Entrar, Esqueci minha senha", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const formulario = screen.getByRole("form", { name: /login/i });
    const focaveis = [
      ...formulario.querySelectorAll<HTMLElement>("input, button"),
    ];
    expect(focaveis).toHaveLength(5);
    expect(focaveis[0]).toHaveAttribute("type", "email");
    expect(focaveis[1]).toHaveAttribute("type", "password");
    expect(focaveis[2]).toHaveAccessibleName("Mostrar senha");
    expect(focaveis[3]).toHaveTextContent("Entrar");
    expect(focaveis[4]).toHaveTextContent("Esqueci minha senha");
    for (const elemento of focaveis) {
      expect(elemento.getAttribute("tabindex")).not.toBe("-1");
    }
  });

  it("o painel institucional continua na etapa do 2º fator", async () => {
    vi.mocked(login).mockResolvedValueOnce({
      mfaRequerido: true,
      challengeToken: "challenge-opaco-123",
    });
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: SENHA_SINTETICA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await screen.findByRole("heading", {
      level: 1,
      name: "Verificação em duas etapas",
    });

    expect(screen.getByRole("img", { name: "Evolli" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("o erro continua anunciado por role=alert dentro do cartão", async () => {
    vi.mocked(login).mockRejectedValueOnce(new ApiError(401, "nao importa"));
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^E-mail\b/i), {
      target: { value: EMAIL_SINTETICO },
    });
    fireEvent.change(screen.getByLabelText(/^Senha\b/i), {
      target: { value: SENHA_SINTETICA },
    });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("E-mail ou senha inválidos.");
    expect(within(screen.getByRole("main")).getByRole("alert")).toBe(alerta);
  });

  describe("contrato visual escrito no CSS", () => {
    /** O CSS sem comentários — o que o navegador de fato aplica. */
    const cssSemComentarios = css.replace(/\/\*[\s\S]*?\*\//g, "");

    /** Seletores (ou quadros de `@keyframes`) cujo bloco casa `padrao`. */
    function seletoresCom(padrao: RegExp): Set<string> {
      return new Set(
        [...cssSemComentarios.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
          .filter((m) => padrao.test(m[2]!))
          .map((m) => m[1]!.trim()),
      );
    }

    /** Conteúdo exato de um bloco `@media`, por casamento de chaves. */
    function blocoDeMedia(consulta: RegExp): string {
      const fonte = cssSemComentarios;
      const encontrado = consulta.exec(fonte);
      if (!encontrado) throw new Error(`bloco ausente: ${consulta}`);
      const abre = encontrado.index + encontrado[0].length - 1;
      let profundidade = 0;
      for (let i = abre; i < fonte.length; i += 1) {
        if (fonte[i] === "{") profundidade += 1;
        else if (fonte[i] === "}") {
          profundidade -= 1;
          if (profundidade === 0) return fonte.slice(abre + 1, i);
        }
      }
      throw new Error(`bloco não fecha: ${consulta}`);
    }

    it("nenhum ativo de terceiro: sem @import, sem url() remota, sem fonte externa", () => {
      // Sem os comentários: o cabeçalho do arquivo *fala sobre* `@import` para
      // explicar a regra, e uma guarda que lê comentário reprova a própria
      // documentação dela. Medido na T160.
      expect(cssSemComentarios).not.toMatch(/@import/);
      expect(cssSemComentarios).not.toMatch(/url\(\s*["']?https?:/);
      expect(cssSemComentarios).not.toMatch(
        /fonts\.googleapis|typekit|fontawesome/i,
      );
    });

    it("sem gradiente decorativo — a fundação do produto não os usa", () => {
      expect(cssSemComentarios).not.toMatch(
        /linear-gradient|radial-gradient|conic-gradient/,
      );
    });

    it("toda animação está atrás de prefers-reduced-motion", () => {
      // Hoje esta tela não tem movimento nenhum, e a asserção continua
      // valendo: o que ela proíbe é movimento FORA do bloco de preferência.
      // Com o bloco ausente, `foraDoBloco` é o arquivo inteiro — então
      // qualquer `transition` acrescentada em qualquer lugar reprova.
      const consulta =
        /@media\s*\(\s*prefers-reduced-motion:\s*no-preference\s*\)\s*\{/;
      const comMovimento = consulta.test(cssSemComentarios)
        ? blocoDeMedia(consulta)
        : "";
      const foraDoBloco = comMovimento
        ? cssSemComentarios.replace(comMovimento, "")
        : cssSemComentarios;

      expect(foraDoBloco).not.toMatch(/\btransition\s*:/);
      expect(foraDoBloco).not.toMatch(/\banimation\s*:/);
      if (comMovimento) {
        // Se o bloco existir, o extrator precisa ter delimitado mesmo.
        expect(comMovimento.length).toBeLessThan(cssSemComentarios.length);
      }
    });

    it("T248 — o único laço é a luz dos dias, e ele para com a pausa", () => {
      // Movimento perpétuo por mais de cinco segundos exige pausa (WCAG
      // 2.2.2). O laço mora só na luz dos dias; a pausa congela essa luz.
      expect(cssSemComentarios).toMatch(/@keyframes\s+painel-entrada-sobe/);
      const lacos = [
        ...cssSemComentarios.matchAll(/([^{}]+)\{[^{}]*\binfinite\b[^{}]*\}/g),
      ].map((m) => m[1]!.trim());
      expect(lacos).toEqual([".painel-entrada__dia::after"]);
      expect(cssSemComentarios).toMatch(
        /\.painel-entrada--pausado\s+\.painel-entrada__dia::after\s*\{[^}]*animation-play-state:\s*paused/,
      );
    });

    it("animação que não avança não pode esconder a marca", () => {
      // Medido no navegador, e é o motivo de esta asserção existir: com
      // `opacity: 0` no quadro inicial e `fill-mode: both`, uma animação que
      // não avança — documento sem pintar — prende o conteúdo em
      // transparente, e a marca some por tempo indefinido. Animando só o
      // deslocamento, o pior caso é o texto 10px mais baixo.
      //
      // A guarda cobre o arquivo inteiro de propósito: nem dentro do bloco de
      // movimento pode haver `opacity` ou `visibility` animados.
      //
      // T248 — a única exceção é a luz dos dias: uma camada decorativa
      // (`::after`) sem texto, cujo apagado é o próprio estado de repouso.
      expect(cssSemComentarios).not.toMatch(/visibility:\s*hidden/);
      const comOpacidade = [...seletoresCom(/\bopacity\b/)].filter(
        (seletor) => !/^[\d%,\s]+$/.test(seletor),
      );
      expect(new Set(comOpacidade)).toEqual(
        new Set([
          ".painel-entrada__dia::after",
          ".painel-entrada__dia--fixo::after",
        ]),
      );

      const consulta =
        /@media\s*\(\s*prefers-reduced-motion:\s*no-preference\s*\)\s*\{/;
      const comMovimento = blocoDeMedia(consulta);
      // A entrada mexe só em transform — e o quadro inicial existe.
      expect(comMovimento).toMatch(/transform:\s*translateY\(/);
      expect(comMovimento).not.toMatch(/\bvisibility\b/);
    });

    it("nenhuma regra usa visibility ou translateX, e opacity só na luz dos dias", () => {
      // As três compartilham o mesmo modo de falhar: escondem conteúdo ou
      // empurram a página para o lado quando a animação não avança.
      expect(cssSemComentarios).not.toMatch(/\bvisibility\b/);
      expect(cssSemComentarios).not.toMatch(/translateX|translate3d/);
      for (const seletor of seletoresCom(/\bopacity\b/)) {
        expect(seletor).not.toMatch(/frase|simbolo|ponto|pausa|destaque/);
      }
    });

    it("sem animação, o painel já está no estado final", () => {
      // É isto que garante a regra de `prefers-reduced-motion: reduce`: fora
      // do bloco de movimento nada declara `transform`, então quem não roda
      // animação nenhuma vê exatamente o quadro `to` — painel completo, no
      // lugar certo.
      const consulta =
        /@media\s*\(\s*prefers-reduced-motion:\s*no-preference\s*\)\s*\{/;
      const comMovimento = blocoDeMedia(consulta);
      const foraDoBloco = cssSemComentarios.replace(comMovimento, "");

      // T248 — a única transformação fixa é a inclinação da grade do mês,
      // que é o próprio desenho (não um quadro de animação).
      expect(
        [...foraDoBloco.matchAll(/\btransform\s*:\s*([^;]+);/g)].map(
          (m) => m[1],
        ),
      ).toEqual(["rotate(-9deg)"]);
      expect(foraDoBloco).not.toMatch(/\banimation\b/);
      expect(comMovimento).toMatch(/transform:\s*none/);
    });

    it("T248 — sem movimento, alguns dias ficam acesos, parados", () => {
      // Fora do bloco de movimento, `--fixo` acende; dentro dele, a luz é a
      // animação. Quem pede movimento reduzido vê a grade com dias marcados.
      const consulta =
        /@media\s*\(\s*prefers-reduced-motion:\s*no-preference\s*\)\s*\{/;
      const comMovimento = blocoDeMedia(consulta);
      const foraDoBloco = cssSemComentarios.replace(comMovimento, "");
      expect(foraDoBloco).toMatch(
        /\.painel-entrada__dia--fixo::after\s*\{[^}]*opacity:\s*0\.\d+/,
      );
      expect(comMovimento).toMatch(/@keyframes\s+painel-entrada-dia/);
    });

    it("nada força largura maior que a tela em 375px", () => {
      // Rolagem horizontal no mobile nasce de largura fixa e de deslocamento
      // lateral. O lateral está coberto pela guarda acima; aqui fica a
      // largura fixa. Sem comentários, pelo mesmo motivo do `@import`: o
      // arquivo EXPLICA o que é proibido, e a guarda não pode reprovar a
      // própria explicação.
      expect(cssSemComentarios).not.toMatch(/min-width:\s*\d{3,}px\s*;/);
    });
  });
});

/**
 * T248 — o painel da entrada ganha vida: a grade de um mês acendendo em
 * ondas e uma frase em destaque que se alterna, com pontinhos e pausa.
 */
describe("LoginScreen — painel com animação própria (T248)", () => {
  const FRASES = [
    "A escala da equipe, clara de ponta a ponta.",
    "Da admissão ao último dia, cada etapa no lugar.",
    "Férias, ausências e feriados num só calendário.",
  ];

  const painel = () => document.querySelector<HTMLElement>(".painel-entrada")!;
  const frase = () =>
    painel().querySelector(".painel-entrada__frase")!.textContent;

  let restaurarMovimento: () => void = () => undefined;

  function comMovimentoReduzido() {
    const original = window.matchMedia;
    window.matchMedia = ((consulta: string) => {
      if (!consulta.includes("prefers-reduced-motion"))
        return original(consulta);
      return {
        matches: consulta.includes("reduce"),
        media: consulta,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      } as unknown as MediaQueryList;
    }) as typeof window.matchMedia;
    restaurarMovimento = () => {
      window.matchMedia = original;
    };
  }

  afterEach(() => {
    restaurarMovimento();
    restaurarMovimento = () => undefined;
    redefinirLarguraDaJanela();
    vi.useRealTimers();
  });

  it("pontinhos: um botão por frase, com nome e a atual marcada", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const grupo = within(painel()).getByRole("group", {
      name: "Frases em destaque",
    });
    const pontos = within(grupo).getAllByRole("button");
    expect(pontos.map((p) => p.getAttribute("aria-label"))).toEqual([
      "Frase 1 de 3",
      "Frase 2 de 3",
      "Frase 3 de 3",
    ]);
    expect(pontos.map((p) => p.getAttribute("aria-current"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    for (const ponto of pontos) expect(ponto).toHaveAttribute("type", "button");

    fireEvent.click(pontos[2]!);
    expect(frase()).toBe(FRASES[2]);
    expect(pontos[2]).toHaveAttribute("aria-current", "true");
    expect(pontos[0]).toHaveAttribute("aria-current", "false");
    // Escolha da pessoa: anunciada com educação.
    expect(painel().querySelector(".painel-entrada__frase")).toHaveAttribute(
      "aria-live",
      "polite",
    );
  });

  it("a frase se alterna sozinha a cada 6 segundos, sem anunciar", () => {
    vi.useFakeTimers();
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    expect(frase()).toBe(FRASES[0]);
    act(() => vi.advanceTimersByTime(5999));
    expect(frase()).toBe(FRASES[0]);
    act(() => vi.advanceTimersByTime(1));
    expect(frase()).toBe(FRASES[1]);
    expect(painel().querySelector(".painel-entrada__frase")).toHaveAttribute(
      "aria-live",
      "off",
    );
    act(() => vi.advanceTimersByTime(6000));
    expect(frase()).toBe(FRASES[2]);
    act(() => vi.advanceTimersByTime(6000));
    // Depois da última, volta à primeira.
    expect(frase()).toBe(FRASES[0]);
  });

  it("pausar para a grade e a troca de frases; retomar volta", () => {
    vi.useFakeTimers();
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const pausa = within(painel()).getByRole("button", {
      name: "Pausar animação",
    });
    expect(pausa).toHaveAttribute("type", "button");
    fireEvent.click(pausa);

    expect(painel()).toHaveClass("painel-entrada--pausado");
    expect(pausa).toHaveAccessibleName("Retomar animação");
    act(() => vi.advanceTimersByTime(30000));
    expect(frase()).toBe(FRASES[0]);

    // Pausado, os pontinhos continuam trocando a frase.
    fireEvent.click(
      within(painel()).getByRole("button", { name: "Frase 2 de 3" }),
    );
    expect(frase()).toBe(FRASES[1]);
    act(() => vi.advanceTimersByTime(30000));
    expect(frase()).toBe(FRASES[1]);

    fireEvent.click(pausa);
    expect(painel()).not.toHaveClass("painel-entrada--pausado");
    expect(pausa).toHaveAccessibleName("Pausar animação");
    act(() => vi.advanceTimersByTime(6000));
    expect(frase()).toBe(FRASES[2]);
  });

  it("com movimento reduzido: nada troca sozinho, sem botão de pausa, e os pontinhos seguem", () => {
    comMovimentoReduzido();
    vi.useFakeTimers();
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    expect(
      within(painel()).queryByRole("button", { name: /animação/ }),
    ).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(60000));
    expect(frase()).toBe(FRASES[0]);
    fireEvent.click(
      within(painel()).getByRole("button", { name: "Frase 3 de 3" }),
    );
    expect(frase()).toBe(FRASES[2]);
    // Alguns dias ficam acesos, fixos (o CSS acende `--fixo`).
    expect(
      document.querySelectorAll(".painel-entrada__dia--fixo").length,
    ).toBeGreaterThan(0);
  });

  it("no celular o painel não existe: só o formulário", () => {
    definirLarguraDaJanela(375);
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    expect(document.querySelector(".painel-entrada")).toBeNull();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Frase/ })).toBeNull();
  });

  it("ao alargar a janela até o desktop, o painel aparece", () => {
    definirLarguraDaJanela(375);
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    expect(document.querySelector(".painel-entrada")).toBeNull();
    act(() => definirLarguraDaJanela(1280));
    expect(painel()).toBeInTheDocument();
  });

  it("o painel fica depois do formulário na ordem de foco", () => {
    render(<LoginScreen onLoginSuccess={vi.fn()} />);
    const principal = screen.getByRole("main");
    expect(
      principal.compareDocumentPosition(painel()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
