/**
 * T221 — Administração do Sistema: só o master técnico vê o menu e as rotas;
 * navegação entre as seções; o que não existe aparece "Em desenvolvimento";
 * a senha do SMTP só se escreve; nenhum botão finge testar sem executar; e
 * a moldura vira uma coluna abaixo de 720 px (375 px sem rolagem lateral).
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../app/App";
import { capacidadeFuncionalDe } from "../../app/mapaNavegacao";
import { destinoDaRota, rotaDoDestino } from "../../app/rotasDoShell";
import { listarEmpresasDoContexto } from "../../api/contextoEmpresarialClient";
import type { EstadoDoEmail, ServicoDoSistema } from "../../api/sistemaClient";
import { AdministracaoDoSistema, rotaDaSecao } from "./AdministracaoDoSistema";

vi.mock("../../api/contextoEmpresarialClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../api/contextoEmpresarialClient")
  >("../../api/contextoEmpresarialClient");
  return {
    ...actual,
    listarEmpresasDoContexto: vi.fn(),
    trocarEmpresaDoContexto: vi.fn(),
  };
});

const PAPEIS_SEM_ACESSO = [
  "admin_tecnico",
  "rh",
  "dp",
  "gestor",
  "financeiro",
  "colaborador",
  "auditor",
  "dpo",
];

const DESTINOS_DA_AREA = [
  "administracao-sistema",
  "sistema-email",
  "sistema-armazenamento",
  "sistema-operacao",
  "sistema-contas-internas",
];

function estadoDoEmail(x: Partial<EstadoDoEmail> = {}): EstadoDoEmail {
  return {
    origem: "nenhuma",
    configurado: false,
    faltas: ["SMTP_HOST", "EMAIL_REMETENTE", "EMAIL_URL_DO_SISTEMA"],
    modoTeste: true,
    limite24h: 100,
    usados24h: 1,
    pendentes: 3,
    falhas24h: 0,
    bloqueados24h: 2,
    chaveDeSegredos: true,
    tela: null,
    ambiente: [
      { nome: "SMTP_HOST", presente: false },
      { nome: "SMTP_SENHA", presente: true },
    ],
    ...x,
  };
}

function servicoFalso(email = estadoDoEmail()): ServicoDoSistema {
  return {
    integracoes: vi.fn(async () => [
      {
        id: "secullum",
        nome: "Secullum",
        descricao: "Ponto eletrônico",
        estado: "em_desenvolvimento" as const,
      },
    ]),
    email: vi.fn(async () => email),
    salvarEmail: vi.fn(async () => email),
    testarEmail: vi.fn(async () => ({
      id: "e1",
      situacao: "pendente" as const,
      tentativas: 0,
      ultimoErro: null,
      enviadoEm: null,
    })),
    andamentoDoTeste: vi.fn(),
    armazenamento: vi.fn(async () => ({
      modo: "r2" as const,
      estado: "nao_configurado" as const,
      variaveis: [{ nome: "R2_BUCKET", presente: false }],
    })),
    operacao: vi.fn(async () => ({
      versao: "1.2.3",
      ambiente: "development",
      iniciadaEm: "2026-11-30T12:00:00.000Z",
      servicos: {
        api: "ok" as const,
        banco: "ok" as const,
        email: "nao_configurado" as const,
        armazenamento: "nao_configurado" as const,
        antivirus: "falso" as const,
      },
    })),
    contasInternas: vi.fn(async () => [
      {
        id: "m1",
        nome: "Ana Sintética",
        email: "ana.master@example.test",
        ativa: true,
        ultimoAcesso: null,
      },
    ]),
  };
}

beforeEach(() => {
  vi.mocked(listarEmpresasDoContexto).mockReset();
  vi.mocked(listarEmpresasDoContexto).mockResolvedValue([]);
  window.history.replaceState(null, "", window.location.pathname);
});
afterEach(() => {
  window.history.replaceState(null, "", window.location.pathname);
});

describe("T221 — quem vê a Administração do Sistema", () => {
  it("só o master técnico tem a capacidade de todos os destinos da área", () => {
    const doMaster = capacidadeFuncionalDe("master_tecnico").map((d) => d.id);
    for (const id of DESTINOS_DA_AREA) expect(doMaster).toContain(id);
    for (const papel of PAPEIS_SEM_ACESSO) {
      const ids = capacidadeFuncionalDe(papel).map((d) => d.id);
      for (const id of DESTINOS_DA_AREA)
        expect([papel, ids.includes(id)]).toEqual([papel, false]);
    }
  });

  it("cada seção tem rota própria, e #/sistema abre Integrações", () => {
    expect(rotaDoDestino("administracao-sistema")).toBe(
      "#/sistema/integracoes",
    );
    expect(destinoDaRota("#/sistema/email")).toBe("sistema-email");
    expect(destinoDaRota("#/sistema")).toBe("administracao-sistema");
  });

  it("o menu mostra a área ao master e a esconde dos demais papéis", () => {
    const { unmount } = render(<App papelDoAtor="master_tecnico" />);
    const nav = screen.getByRole("navigation", { name: "Navegação do painel" });
    expect(
      within(nav).getAllByRole("button", { name: /Administração do Sistema/ })
        .length,
    ).toBeGreaterThan(0);
    unmount();
    for (const papel of ["rh", "dp", "admin_tecnico"]) {
      const r = render(<App papelDoAtor={papel} />);
      const n = screen.getByRole("navigation", { name: "Navegação do painel" });
      expect(
        within(n).queryByRole("button", { name: /Administração do Sistema/ }),
      ).toBeNull();
      r.unmount();
    }
  });

  it("a rota da área aberta por outro papel não mostra a tela", () => {
    window.history.replaceState(null, "", "#/sistema/email");
    render(<App papelDoAtor="rh" />);
    expect(
      screen.queryByRole("heading", {
        level: 1,
        name: "Administração do Sistema",
      }),
    ).toBeNull();
  });
});

describe("T221 — as seções", () => {
  it("navegação: a seção atual é marcada e as demais levam às rotas", async () => {
    render(
      <AdministracaoDoSistema secao="integracoes" servico={servicoFalso()} />,
    );
    const nav = screen.getByRole("navigation", {
      name: "Administração do Sistema",
    });
    const atual = within(nav).getByRole("link", { name: "Integrações" });
    expect(atual).toHaveAttribute("aria-current", "page");
    for (const [nome, secao] of [
      ["E-mail", "email"],
      ["Armazenamento", "armazenamento"],
      ["Operação", "operacao"],
      ["Contas internas", "contas-internas"],
    ] as const) {
      const link = within(nav).getByRole("link", { name: nome });
      expect(link).toHaveAttribute("href", rotaDaSecao(secao));
      expect(link).not.toHaveAttribute("aria-current");
    }
    expect(
      await screen.findByText("Secullum · Ponto eletrônico"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Em desenvolvimento")).toHaveLength(2);
    // Integrações não têm botão de conectar ou testar.
    expect(
      screen.queryByRole("button", { name: /conectar|testar/i }),
    ).toBeNull();
  });

  it("E-mail sem configuração: estado, plural, variáveis só por nome; teste desabilitado com motivo", async () => {
    render(<AdministracaoDoSistema secao="email" servico={servicoFalso()} />);
    expect(await screen.findByText("Não configurado")).toBeInTheDocument();
    expect(screen.getByText("1 de 100 e-mails")).toBeInTheDocument();
    expect(screen.getByText("3 e-mails pendentes")).toBeInTheDocument();
    expect(
      screen.getByText("0 falhas · 2 bloqueados pelo modo de teste"),
    ).toBeInTheDocument();
    const botao = screen.getByRole("button", {
      name: "Enviar e-mail de teste",
    });
    expect(botao).toBeDisabled();
    expect(
      screen.getByText("Disponível quando o e-mail estiver configurado."),
    ).toBeInTheDocument();
    expect(screen.getByText("SMTP_SENHA")).toBeInTheDocument();
    // Sem alteração, não há "Salvar".
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull();
  });

  it("a senha só se escreve: nunca preenchida; sem a chave, o campo fica desligado com aviso", async () => {
    const com = estadoDoEmail({
      configurado: true,
      origem: "tela",
      faltas: [],
      tela: {
        host: "smtp.example.test",
        porta: 587,
        seguranca: "starttls",
        usuario: "envio@example.test",
        senhaDefinida: true,
        senhaDefinidaEm: "2026-11-30T12:00:00.000Z",
        remetenteNome: "Evolli",
        remetenteEndereco: "envio@example.test",
        urlDoSistema: "https://rh.example.test",
        destinosPermitidos: ["@example.test"],
        limite24h: 100,
        atualizadoEm: "2026-11-30T12:00:00.000Z",
      },
    });
    const { unmount } = render(
      <AdministracaoDoSistema secao="email" servico={servicoFalso(com)} />,
    );
    const senha = (await screen.findByLabelText("Senha")) as HTMLInputElement;
    expect(senha.value).toBe("");
    expect(senha.type).toBe("password");
    expect(screen.getByText(/Definida em 30\/11/)).toBeInTheDocument();
    unmount();
    render(
      <AdministracaoDoSistema
        secao="email"
        servico={servicoFalso({ ...com, chaveDeSegredos: false })}
      />,
    );
    const semChave = (await screen.findByLabelText(
      "Senha",
    )) as HTMLInputElement;
    expect(semChave).toBeDisabled();
    expect(
      screen.getByText(/falta a chave EVOLLI_CHAVE_SEGREDOS/),
    ).toBeInTheDocument();
  });

  it("salvar manda o que foi digitado e some com a senha do estado", async () => {
    const servico = servicoFalso();
    render(<AdministracaoDoSistema secao="email" servico={servico} />);
    fireEvent.change(await screen.findByLabelText("Servidor"), {
      target: { value: "smtp.example.test" },
    });
    fireEvent.change(screen.getByLabelText("Senha"), {
      target: { value: "senha-sintetica" },
    });
    fireEvent.change(screen.getByLabelText("Lista permitida"), {
      target: { value: "ana@example.test\n@example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(servico.salvarEmail).toHaveBeenCalled());
    expect(vi.mocked(servico.salvarEmail).mock.calls[0]![0]).toMatchObject({
      host: "smtp.example.test",
      senha: "senha-sintetica",
      destinosPermitidos: ["ana@example.test", "@example.test"],
    });
    await waitFor(() =>
      expect((screen.getByLabelText("Senha") as HTMLInputElement).value).toBe(
        "",
      ),
    );
  });

  it("configurado: o teste executa de verdade e mostra o andamento", async () => {
    const servico = servicoFalso(
      estadoDoEmail({ configurado: true, origem: "ambiente", faltas: [] }),
    );
    render(<AdministracaoDoSistema secao="email" servico={servico} />);
    const botao = await screen.findByRole("button", {
      name: "Enviar e-mail de teste",
    });
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    await waitFor(() => expect(servico.testarEmail).toHaveBeenCalledWith(""));
    expect(
      await screen.findByText("Na fila, aguardando o envio."),
    ).toBeInTheDocument();
  });

  it("Armazenamento, Operação e Contas internas: só nomes e estados, só leitura", async () => {
    const servico = servicoFalso();
    const a = render(
      <AdministracaoDoSistema secao="armazenamento" servico={servico} />,
    );
    expect(await screen.findByText("R2_BUCKET")).toBeInTheDocument();
    expect(screen.getByText("Ausente")).toBeInTheDocument();
    a.unmount();
    const o = render(
      <AdministracaoDoSistema secao="operacao" servico={servico} />,
    );
    expect(await screen.findByText("1.2.3")).toBeInTheDocument();
    expect(screen.getByText("Simulado (só teste)")).toBeInTheDocument();
    o.unmount();
    render(
      <AdministracaoDoSistema secao="contas-internas" servico={servico} />,
    );
    expect(await screen.findByText("Ana Sintética")).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

describe("T221 — 375 px", () => {
  it("a moldura é uma coluna só abaixo de 720 px e as linhas não forçam largura", () => {
    const css = readFileSync(
      join(__dirname, "..", "configuracoes", "MeuPerfilScreen.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\.configuracoes__corpo \{[^}]*grid-template-columns: minmax\(0, 1fr\);/,
    );
    expect(css).toMatch(
      /@media \(min-width: 720px\) \{\s*\.configuracoes__corpo \{\s*grid-template-columns: minmax\(0, 13rem\) minmax\(0, 1fr\);/,
    );
    expect(css).toMatch(
      /\.configuracoes__dado dd \{[^}]*overflow-wrap: anywhere;/,
    );
  });
});
