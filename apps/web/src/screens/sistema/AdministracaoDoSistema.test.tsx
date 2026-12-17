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
import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import { it } from "../../test/itAssentado";
import { App } from "../../app/App";
import { capacidadeFuncionalDe } from "../../app/mapaNavegacao";
import { destinoDaRota, rotaDoDestino } from "../../app/rotasDoShell";
import { listarEmpresasDoContexto } from "../../api/contextoEmpresarialClient";
import type { EstadoDoEmail, ServicoDoSistema } from "../../api/sistemaClient";
import { ErroDoSuporte } from "../../api/suporteClient";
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

const antivirusLigado = {
  estado: "configurado" as const,
  variaveis: [{ nome: "CLAMAV_HOST", presente: true }],
  origem: "ambiente" as const,
  desabilitado: false,
  tela: null,
};
const antivirusDesligado = {
  estado: "desabilitado" as const,
  variaveis: [{ nome: "CLAMAV_HOST", presente: true }],
  origem: "tela" as const,
  desabilitado: true,
  tela: {
    habilitado: false,
    host: null,
    porta: null,
    tempoLimiteMs: null,
    atualizadoEm: "2026-11-30T12:00:00.000Z",
  },
};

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
      origem: "ambiente" as const,
      chaveDeSegredos: true,
      tela: null,
    })),
    salvarArmazenamento: vi.fn(async () => ({
      modo: "r2" as const,
      estado: "configurado" as const,
      variaveis: [{ nome: "R2_BUCKET", presente: false }],
      origem: "tela" as const,
      chaveDeSegredos: true,
      tela: {
        endpoint: "https://conta.r2.example.test",
        regiao: "auto",
        bucket: "evolli-teste",
        chaveDeAcesso: "chave-sintetica",
        segredoDefinido: true,
        segredoDefinidoEm: "2026-11-30T12:00:00.000Z",
        completa: true,
        atualizadoEm: "2026-11-30T12:00:00.000Z",
      },
    })),
    testarArmazenamento: vi.fn(async () => ({ ok: true, codigo: "HTTP_200" })),
    antivirus: vi.fn(async () => antivirusLigado),
    salvarAntivirus: vi.fn(async () => antivirusDesligado),
    restaurarAntivirus: vi.fn(async () => antivirusLigado),
    testarAntivirus: vi.fn(async () => ({ ok: true, codigo: "PONG" })),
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
    suporte: vi.fn(async () => ({
      whatsapp: "11987654321",
      whatsappLink: "https://wa.me/5511987654321",
      tutoriaisUrl: null,
    })),
    salvarSuporte: vi.fn(
      async (e: { whatsapp: string; tutoriaisUrl: string }) => ({
        whatsapp: e.whatsapp || null,
        whatsappLink: null,
        tutoriaisUrl: e.tutoriaisUrl || null,
      }),
    ),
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

  it("o master tem todos os destinos do RH e do DP, mais a Administração", () => {
    const ids = (papel: string) =>
      capacidadeFuncionalDe(papel).map((d) => d.id);
    const doMaster = ids("master_tecnico");
    for (const papel of ["rh", "dp"]) {
      for (const id of ids(papel)) {
        expect([papel, id, doMaster.includes(id)]).toEqual([papel, id, true]);
      }
    }
    for (const id of DESTINOS_DA_AREA) expect(doMaster).toContain(id);
  });

  it("navegação do menu do master: os módulos do RH e do DP e a Administração abre a página", async () => {
    render(<App papelDoAtor="master_tecnico" />);
    const nav = screen.getByRole("navigation", {
      name: "Navegação do painel",
    });
    for (const nome of [
      /^Colaboradores/,
      /^Pesquisas/,
      /^Benefícios/,
      /^Liderança/,
      /^Segurança/,
      /^Administração do Sistema/,
      /^Configurações/,
    ]) {
      expect(
        within(nav).getAllByRole("button", { name: nome }).length,
      ).toBeGreaterThan(0);
    }
    const item = within(nav)
      .getAllByRole("button", { name: /^Administração do Sistema/ })
      .find((b) => !b.hasAttribute("aria-expanded"))!;
    fireEvent.click(item);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Administração do Sistema",
      }),
    ).toBeInTheDocument();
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
  it("navegação: uma página com seções; a rota abre na seção pedida", async () => {
    render(<AdministracaoDoSistema secao="email" servico={servicoFalso()} />);
    const nav = screen.getByRole("navigation", {
      name: "Seções da Administração do Sistema",
    });
    const nomes = within(nav)
      .getAllByRole("link")
      .map((l) => l.textContent);
    expect(nomes).toEqual([
      "Integrações",
      "E-mail",
      "Teste de e-mail",
      "Armazenamento",
      "Antivírus",
      "Suporte",
      "Operação",
      "Contas internas",
    ]);
    expect(within(nav).getByRole("link", { name: "E-mail" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    fireEvent.click(within(nav).getByRole("link", { name: "Operação" }));
    expect(within(nav).getByRole("link", { name: "Operação" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(rotaDaSecao("operacao")).toBe("#/sistema/operacao");
    expect(
      await screen.findByText("Secullum · Ponto eletrônico"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Em desenvolvimento")).toHaveLength(2);
    // Integrações não têm botão de conectar.
    expect(screen.queryByRole("button", { name: /conectar/i })).toBeNull();
  });
  it("E-mail sem configuração: estado, plural, variáveis só por nome; teste desabilitado com motivo", async () => {
    render(<AdministracaoDoSistema secao="email" servico={servicoFalso()} />);
    const email = document.getElementById("sistema-email")!;
    expect(
      await within(email).findByText("Não configurado"),
    ).toBeInTheDocument();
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
    // Rodapé fixo: sem alteração, Salvar e Cancelar desligados.
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
    expect(screen.getByText("Ainda sem alterações.")).toBeInTheDocument();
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
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Configuração salva.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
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
    render(
      <AdministracaoDoSistema secao="armazenamento" servico={servicoFalso()} />,
    );
    expect(await screen.findByText("R2_BUCKET")).toBeInTheDocument();
    expect(await screen.findByText("1.2.3")).toBeInTheDocument();
    expect(screen.getByText("Simulado (só teste)")).toBeInTheDocument();
    expect(await screen.findByText("Ana Sintética")).toBeInTheDocument();
    const contas = document.getElementById("sistema-contas-internas")!;
    expect(within(contas).queryAllByRole("button")).toHaveLength(0);
  });

  it("Cancelar desfaz a alteração e a guarda de edição sabe que há pendência", async () => {
    render(<AdministracaoDoSistema secao="email" servico={servicoFalso()} />);
    const servidor = (await screen.findByLabelText(
      "Servidor",
    )) as HTMLInputElement;
    fireEvent.change(servidor, { target: { value: "smtp.example.test" } });
    expect(screen.getByText("Alterações não salvas.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(servidor.value).toBe("");
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
  });
});

describe("T221 — Armazenamento editável", () => {
  it("salva pelo rodapé, a chave secreta some do campo e testa a conexão só quando pedido", async () => {
    const servico = servicoFalso();
    render(<AdministracaoDoSistema secao="armazenamento" servico={servico} />);
    const sec = document.getElementById("sistema-armazenamento")!;
    fireEvent.change(await within(sec).findByLabelText("Endpoint"), {
      target: { value: "https://conta.r2.example.test" },
    });
    fireEvent.change(within(sec).getByLabelText("Bucket"), {
      target: { value: "evolli-teste" },
    });
    fireEvent.change(within(sec).getByLabelText("ID da chave de acesso"), {
      target: { value: "chave-sintetica" },
    });
    fireEvent.change(within(sec).getByLabelText("Chave secreta"), {
      target: { value: "segredo-sintetico" },
    });
    expect(servico.testarArmazenamento).not.toHaveBeenCalled();
    expect(
      within(sec).getByRole("button", { name: "Testar conexão" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(servico.salvarArmazenamento).toHaveBeenCalled());
    expect(
      vi.mocked(servico.salvarArmazenamento).mock.calls[0]![0],
    ).toMatchObject({
      endpoint: "https://conta.r2.example.test",
      bucket: "evolli-teste",
      segredo: "segredo-sintetico",
    });
    expect(servico.salvarEmail).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        (within(sec).getByLabelText("Chave secreta") as HTMLInputElement).value,
      ).toBe(""),
    );
    expect(
      await within(sec).findByText(/Definida em 30\/11/),
    ).toBeInTheDocument();
    fireEvent.click(
      within(sec).getByRole("button", { name: "Testar conexão" }),
    );
    expect(
      await within(sec).findByText("Conexão funcionando: o bucket respondeu."),
    ).toBeInTheDocument();
    expect(servico.testarArmazenamento).toHaveBeenCalledTimes(1);
  });
});

describe("T238 — Suporte (R-194)", () => {
  it("WhatsApp e tutoriais pelo rodapé; vazio apaga; recusa diz o campo", async () => {
    const servico = servicoFalso();
    render(<AdministracaoDoSistema secao="email" servico={servico} />);
    const sec = document.getElementById("sistema-suporte")!;
    const whats = await within(sec).findByLabelText("WhatsApp do suporte");
    expect((whats as HTMLInputElement).value).toBe("11987654321");
    fireEvent.change(whats, { target: { value: "" } });
    fireEvent.change(within(sec).getByLabelText("Link dos tutoriais"), {
      target: { value: "https://ajuda.example.test" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(servico.salvarSuporte).toHaveBeenCalled());
    expect(vi.mocked(servico.salvarSuporte).mock.calls[0]![0]).toEqual({
      whatsapp: "",
      tutoriaisUrl: "https://ajuda.example.test",
    });
    expect(servico.salvarEmail).not.toHaveBeenCalled();

    vi.mocked(servico.salvarSuporte).mockRejectedValueOnce(
      new ErroDoSuporte(422, {
        codigo: "campos_recusados",
        camposDoSuporte: { tutoriaisUrl: "link_invalido" },
      }),
    );
    fireEvent.change(within(sec).getByLabelText("Link dos tutoriais"), {
      target: { value: "nao-e-link" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect(
      await screen.findByText("Confira no Suporte: Link dos tutoriais."),
    ).toBeInTheDocument();
  });
});

describe("T221 — Antivírus", () => {
  it("desligar pede confirmação explícita; depois o aviso fixo aparece", async () => {
    const servico = servicoFalso();
    render(<AdministracaoDoSistema secao="antivirus" servico={servico} />);
    const sec = document.getElementById("sistema-antivirus")!;
    const caixa = (await within(sec).findByLabelText(
      /Verificar todo arquivo enviado/,
    )) as HTMLInputElement;
    expect(caixa.checked).toBe(true);
    fireEvent.click(caixa);
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const dialogo = await screen.findByRole("dialog", {
      name: "Desligar o antivírus?",
    });
    expect(servico.salvarAntivirus).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Desligar o antivírus" }),
    );
    await waitFor(() =>
      expect(servico.salvarAntivirus).toHaveBeenCalledWith(
        expect.objectContaining({
          habilitado: false,
          confirmarDesabilitar: true,
        }),
      ),
    );
    expect(
      await screen.findByText(/Arquivos enviados sem verificação de vírus/),
    ).toBeInTheDocument();
  });

  it("Manter ligado não salva nada", async () => {
    const servico = servicoFalso();
    render(<AdministracaoDoSistema secao="antivirus" servico={servico} />);
    const sec = document.getElementById("sistema-antivirus")!;
    fireEvent.click(
      await within(sec).findByLabelText(/Verificar todo arquivo enviado/),
    );
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const dialogo = await screen.findByRole("dialog", {
      name: "Desligar o antivírus?",
    });
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Manter ligado" }),
    );
    expect(servico.salvarAntivirus).not.toHaveBeenCalled();
  });

  it("Testar conexão faz o PING só quando clicado", async () => {
    const servico = servicoFalso();
    render(<AdministracaoDoSistema secao="antivirus" servico={servico} />);
    const sec = document.getElementById("sistema-antivirus")!;
    await within(sec).findByLabelText("Host");
    expect(servico.testarAntivirus).not.toHaveBeenCalled();
    fireEvent.click(
      within(sec).getByRole("button", { name: "Testar conexão" }),
    );
    expect(
      await within(sec).findByText("Conexão funcionando: o ClamAV respondeu."),
    ).toBeInTheDocument();
    expect(servico.testarAntivirus).toHaveBeenCalledTimes(1);
  });
});

describe("T221 — 375 px", () => {
  it("a página de seções é uma coluna só abaixo de 900 px e as linhas não forçam largura", () => {
    const secoes = readFileSync(
      join(__dirname, "..", "..", "components", "PaginaComSecoes.css"),
      "utf8",
    );
    expect(secoes).toMatch(
      /\.pagina-secoes \{[^}]*grid-template-columns: minmax\(0, 1fr\);/,
    );
    expect(secoes).toMatch(/@media \(min-width: 900px\)/);
    const linhas = readFileSync(
      join(__dirname, "..", "configuracoes", "MeuPerfilScreen.css"),
      "utf8",
    );
    // Rótulo e campo lado a lado só com 40rem de largura útil.
    expect(linhas).toMatch(/@container \(min-width: 40rem\)/);
    expect(linhas).toMatch(
      /\.configuracoes__dado dd \{[^}]*overflow-wrap: anywhere;/,
    );
    const propria = readFileSync(
      join(__dirname, "AdministracaoDoSistema.css"),
      "utf8",
    );
    expect(propria).toMatch(/container-type: inline-size;/);
    expect(propria).not.toMatch(/width:\s*\d+px/);
  });
});
