/**
 * T208 — Configurações › Meu perfil no shell: rota (`#/configuracoes/meu-perfil`
 * e o atalho `#/configuracoes`), todos os papéis, menu (item próprio, trilho
 * recolhido e gaveta do celular), histórico, recarga, URL inválida, papel
 * desconhecido, foco no título, link de pular e a guarda de saída.
 */
import { act, fireEvent, screen, within } from "@testing-library/react";
import { renderComMenuAberto as render } from "../test/menuLateral";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import { it } from "../test/itAssentado";
import { App } from "./App";
import { useEdicaoEmAndamento } from "./edicoesPendentes";
import { ComGuardaDeSaida } from "../test/ComGuardaDeSaida";
import {
  definirLarguraDaJanela,
  redefinirLarguraDaJanela,
} from "../test/viewport";
import type { ContaDoMeuPerfil } from "../screens/configuracoes/MeuPerfilScreen";
import {
  atualizarPerfilProprio,
  type SafeAccessUserApi,
} from "../api/usersClient";

vi.mock("../api/usersClient", async () => {
  const actual =
    await vi.importActual<typeof import("../api/usersClient")>(
      "../api/usersClient",
    );
  return { ...actual, atualizarPerfilProprio: vi.fn() };
});

vi.mock("../api/contextoEmpresarialClient", async () => {
  const actual = await vi.importActual<
    typeof import("../api/contextoEmpresarialClient")
  >("../api/contextoEmpresarialClient");
  return {
    ...actual,
    listarEmpresasDoContexto: vi.fn().mockResolvedValue([]),
    trocarEmpresaDoContexto: vi.fn(),
  };
});

const ROTA = "#/configuracoes/meu-perfil";
const EMPRESA = {
  id: "empresa-sintetica",
  codigo: "ALFA",
  nome: "Empresa Alfa",
};
const CONTA: ContaDoMeuPerfil = {
  email: "pessoa.teste@example.test",
  role: "rh",
  createdAt: "2026-03-15T12:00:00.000Z",
  empresaAtiva: EMPRESA,
  nomeExibicao: null,
  perfilAtualizadoEm: null,
};

const PAPEIS = [
  "rh",
  "dp",
  "master_tecnico",
  "gestor",
  "financeiro",
  "colaborador",
  "auditor",
  "dpo",
  "admin_tecnico",
] as const;

beforeEach(() => {
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  redefinirLarguraDaJanela();
  window.history.replaceState(null, "", "/");
});

function montar(
  rota: string | null,
  papel: string,
  opcoes: {
    focarTitulo?: boolean;
    recolhido?: boolean;
    conta?: ContaDoMeuPerfil;
  } = {},
) {
  window.history.replaceState(null, "", rota === null ? "/" : `/${rota}`);
  return render(
    <ComGuardaDeSaida>
      <App
        papelDoAtor={papel}
        empresaAtiva={EMPRESA}
        contaDoAtor={opcoes.conta ?? { ...CONTA, role: papel }}
        focarTituloAoAbrir={opcoes.focarTitulo ?? false}
        {...(opcoes.recolhido ? { menuRecolhido: true } : {})}
      />
    </ComGuardaDeSaida>,
  );
}

const tituloDeConfiguracoes = () =>
  screen.queryByRole("heading", { level: 1, name: "Configurações" });
const navegacao = () =>
  screen.getByRole("navigation", { name: "Navegação do painel" });
const itemDoMenu = () =>
  within(navegacao()).getByRole("button", { name: /^Configurações/ });

/** O que o navegador faz no "voltar"/"avançar": a URL, e `popstate`. */
function navegadorVaiPara(fragmento: string) {
  act(() => {
    window.history.replaceState(null, "", `/${fragmento}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

describe("T208 — rota e papéis", () => {
  it.each(PAPEIS)(
    "%s abre Meu perfil pela rota direta, na forma canônica",
    (papel) => {
      montar(ROTA, papel);
      expect(tituloDeConfiguracoes()).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 2, name: "Meu perfil" }),
      ).toBeInTheDocument();
      expect(window.location.hash).toBe(ROTA);
    },
  );

  it("`#/configuracoes` abre Meu perfil e a URL é corrigida no lugar", () => {
    montar("#/configuracoes", "dp");
    expect(tituloDeConfiguracoes()).toBeInTheDocument();
    expect(window.location.hash).toBe(ROTA);
  });

  it("caminho sem tela (`#/configuracoes/seguranca`) não é rota: nada de Configurações", () => {
    montar("#/configuracoes/seguranca", "colaborador");
    expect(tituloDeConfiguracoes()).toBeNull();
    // Cai no destino inicial do papel (a Visão geral, que não chama nada).
    expect(screen.getByRole("main")).toHaveAttribute(
      "aria-labelledby",
      "inicio-visao-geral-titulo",
    );
  });

  it("papel desconhecido não abre Configurações pela rota (negação por padrão)", () => {
    montar(ROTA, "papel_desconhecido");
    expect(tituloDeConfiguracoes()).toBeNull();
    expect(window.location.hash).not.toBe(ROTA);
  });

  it("recarregar a rota abre Meu perfil de novo", () => {
    const { unmount } = montar(ROTA, "gestor");
    expect(tituloDeConfiguracoes()).toBeInTheDocument();
    unmount();
    montar(ROTA, "gestor");
    expect(tituloDeConfiguracoes()).toBeInTheDocument();
    expect(window.location.hash).toBe(ROTA);
  });
});

describe("T208 — menu, histórico e foco", () => {
  it.each(PAPEIS)(
    "%s tem Configurações como item próprio do menu, na lista da conta",
    (papel) => {
      montar(ROTA, papel);
      const item = itemDoMenu();
      expect(item.closest("ul")).toHaveClass("painel-nav__modulos--conta");
      expect(item).toHaveAttribute("aria-current", "page");
      expect(item).toHaveAttribute("type", "button");
    },
  );

  it("pelo menu: abre Meu perfil e empilha a rota; voltar e avançar percorrem", () => {
    montar(null, "colaborador");
    expect(tituloDeConfiguracoes()).toBeNull();
    fireEvent.click(itemDoMenu());
    expect(tituloDeConfiguracoes()).toBeInTheDocument();
    expect(window.location.hash).toBe(ROTA);

    navegadorVaiPara("");
    expect(tituloDeConfiguracoes()).toBeNull();

    navegadorVaiPara(ROTA);
    expect(tituloDeConfiguracoes()).toBeInTheDocument();
  });

  it("ao abrir com o pedido de foco, o título recebe o foco", () => {
    montar(ROTA, "rh", { focarTitulo: true });
    expect(document.activeElement).toBe(tituloDeConfiguracoes());
    expect(screen.getByRole("main")).toHaveAttribute(
      "aria-labelledby",
      "configuracoes-titulo",
    );
  });

  it("recarga (sem foco em lugar nenhum): o título recebe o foco", () => {
    (document.activeElement as HTMLElement | null)?.blur();
    montar(ROTA, "dp");
    expect(document.activeElement).toBe(tituloDeConfiguracoes());
  });

  it("pelo menu: o foco fica no item do menu, não é tomado pela tela", () => {
    montar(null, "colaborador");
    const item = itemDoMenu();
    act(() => item.focus());
    fireEvent.click(item);
    expect(tituloDeConfiguracoes()).toBeInTheDocument();
    expect(document.activeElement).toBe(itemDoMenu());
  });

  it("o link de pular leva o foco ao conteúdo sem trocar de tela", () => {
    montar(ROTA, "rh");
    fireEvent.click(
      screen.getByRole("link", { name: "Pular para o conteúdo" }),
    );
    expect(document.activeElement).toBe(screen.getByRole("main"));
    expect(tituloDeConfiguracoes()).toBeInTheDocument();
    expect(window.location.hash).toBe(ROTA);
  });

  it("teclado: o item do menu é botão nativo e a navegação interna é um link com aria-current", () => {
    montar(ROTA, "rh");
    const interna = screen.getByRole("navigation", { name: "Configurações" });
    const links = within(interna).getAllByRole("link");
    // T209 — o RH vê também "Empresas", no grupo Empresa; T210 — e
    // "Aparência", em Sua conta.
    // T211 — "Equipe e permissões" entrou no grupo Empresa; T215 — saiu
    // para o módulo Segurança (Permissões de acesso).
    // T227 — e "Novidades", no grupo Evolli, por último.
    expect(links).toHaveLength(4);
    expect(links[3]).toHaveAccessibleName("Novidades");
    expect(links[3]).toHaveAttribute("href", "#/configuracoes/novidades");
    expect(links[1]).toHaveAccessibleName("Aparência");
    expect(links[1]).toHaveAttribute("href", "#/configuracoes/aparencia");
    expect(links[2]).toHaveAccessibleName("Empresas");
    expect(links[2]).not.toHaveAttribute("aria-current");
    expect(links[0]).toHaveAccessibleName("Meu perfil");
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(links[0]).toHaveAttribute("href", ROTA);
    expect(itemDoMenu().tagName).toBe("BUTTON");
  });

  it("menu recolhido: Configurações vira ícone do trilho, com o nome acessível e a dica", () => {
    montar(ROTA, "rh", { recolhido: true });
    const item = itemDoMenu();
    expect(item).toHaveAttribute("data-dica", "Configurações");
    expect(item.querySelector("svg.painel-nav__icone")).not.toBeNull();
    expect(item).toHaveAttribute("aria-current", "page");
  });

  it("gaveta do celular (375 px): escolher Configurações abre Meu perfil e fecha a gaveta", () => {
    definirLarguraDaJanela(375);
    montar(null, "colaborador");
    const menu = screen.getByRole("button", { name: "Menu" });
    fireEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(itemDoMenu());
    expect(tituloDeConfiguracoes()).toBeInTheDocument();
    expect(menu).toHaveAttribute("aria-expanded", "false");
  });
});

describe("T208 — gaveta do celular alcança o pé do menu (CSS)", () => {
  it("presa entre o topo e o pé da tela, a gaveta estica (align-self) e rola: Configurações e Demonstração ficam alcançáveis", () => {
    const css = readFileSync("src/app/app-shell.css", "utf8");
    const movel = css.slice(css.indexOf("@media (max-width: 834px)"));
    const inicio = movel.indexOf("\n  .app-shell__sidebar {");
    const regra = movel.slice(inicio, movel.indexOf("}", inicio));
    expect(regra).toMatch(/position:\s*fixed/);
    expect(regra).toMatch(/top:\s*0/);
    expect(regra).toMatch(/bottom:\s*0/);
    // Sem isto, o `align-self: flex-start` do desktop faz a gaveta crescer
    // com o conteúdo (o navegador aplica `align-self` a caixas fixas) e o
    // que passa da altura da tela deixa de ser alcançável.
    expect(regra).toMatch(/align-self:\s*stretch/);
  });
});

function EdicaoPendente() {
  useEdicaoEmAndamento("Formulário sintético", {
    pendente: true,
    salvando: false,
  });
  return null;
}

describe("T208 — guarda de saída sem regressão", () => {
  it("com edição pendente, ir a Configurações pergunta; só sai com 'Sair sem salvar'", () => {
    window.history.replaceState(null, "", "/");
    render(
      <ComGuardaDeSaida>
        <EdicaoPendente />
        <App
          papelDoAtor="colaborador"
          empresaAtiva={EMPRESA}
          contaDoAtor={CONTA}
        />
      </ComGuardaDeSaida>,
    );
    fireEvent.click(itemDoMenu());
    const dialogo = screen.getByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Formulário sintético");
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Continuar editando" }),
    );
    expect(tituloDeConfiguracoes()).toBeNull();

    fireEvent.click(itemDoMenu());
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Sair sem salvar",
      }),
    );
    expect(tituloDeConfiguracoes()).toBeInTheDocument();
  });
});

describe("T208 — guarda de saída da própria edição de Meu perfil", () => {
  const campo = () => screen.getByRole("textbox", { name: "Nome de exibição" });
  const irParaHorario = () =>
    fireEvent.click(
      within(navegacao()).getByRole("button", { name: /^Organograma/ }),
    );

  function abrirComShell() {
    window.history.replaceState(null, "", `/${ROTA}`);
    render(
      <ComGuardaDeSaida>
        <App
          papelDoAtor="rh"
          empresaAtiva={EMPRESA}
          contaDoAtor={{ ...CONTA, nomeExibicao: "Ana" }}
        />
      </ComGuardaDeSaida>,
    );
  }

  it("formulário limpo: sair pelo menu não pergunta nada", () => {
    abrirComShell();
    irParaHorario();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(tituloDeConfiguracoes()).toBeNull();
  });

  it("nome alterado: sair pergunta; 'Continuar editando' mantém o texto; 'Sair sem salvar' sai", () => {
    abrirComShell();
    fireEvent.change(campo(), { target: { value: "Ana Lima" } });
    irParaHorario();
    const dialogo = screen.getByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Meu perfil");
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Continuar editando" }),
    );
    expect(campo()).toHaveValue("Ana Lima");

    irParaHorario();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Sair sem salvar",
      }),
    );
    expect(tituloDeConfiguracoes()).toBeNull();
  });

  it("salvando: a saída fica bloqueada até o salvamento terminar", async () => {
    let concluir!: (ator: SafeAccessUserApi) => void;
    vi.mocked(atualizarPerfilProprio).mockReturnValue(
      new Promise<SafeAccessUserApi>((resolver) => {
        concluir = resolver;
      }),
    );
    abrirComShell();
    fireEvent.change(campo(), { target: { value: "Ana Lima" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    });
    irParaHorario();
    const dialogo = screen.getByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Aguarde o salvamento terminar");
    expect(
      within(dialogo).queryByRole("button", { name: "Sair sem salvar" }),
    ).toBeNull();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Entendi" }));
    expect(tituloDeConfiguracoes()).toBeInTheDocument();

    await act(async () => {
      concluir({
        id: "conta-sintetica",
        email: CONTA.email,
        role: "rh",
        companyId: EMPRESA.id,
        unitId: null,
        teamId: null,
        status: "active",
        createdAt: CONTA.createdAt,
        empresaAtiva: EMPRESA,
        nomeExibicao: "Ana Lima",
        perfilAtualizadoEm: "2026-11-12T15:00:00.000Z",
      });
    });
    // Salvo: limpo de novo, e sair não pergunta.
    irParaHorario();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(tituloDeConfiguracoes()).toBeNull();
  });
});

describe("T208 — guarda de saída com a foto escolhida e não enviada", () => {
  beforeEach(() => {
    Object.defineProperty(URL, "createObjectURL", {
      value: vi.fn(() => "blob:previa-sintetica"),
      configurable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: vi.fn(),
      configurable: true,
    });
  });

  it("sair pelo menu pergunta; 'Continuar editando' mantém a prévia; 'Sair sem salvar' sai", async () => {
    window.history.replaceState(null, "", `/${ROTA}`);
    render(
      <ComGuardaDeSaida>
        <App papelDoAtor="rh" empresaAtiva={EMPRESA} contaDoAtor={CONTA} />
      </ComGuardaDeSaida>,
    );
    const arquivo = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    Object.defineProperty(arquivo, "files", {
      value: [new File([new Uint8Array(8)], "foto.png", { type: "image/png" })],
      configurable: true,
    });
    await act(async () => {
      fireEvent.change(arquivo);
    });
    const irParaJornada = () =>
      fireEvent.click(
        within(navegacao()).getByRole("button", { name: /^Organograma/ }),
      );
    irParaJornada();
    const dialogo = screen.getByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Meu perfil");
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Continuar editando" }),
    );
    expect(
      screen.getByRole("group", { name: "Prévia da nova foto" }),
    ).toBeInTheDocument();

    irParaJornada();
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Sair sem salvar",
      }),
    );
    expect(tituloDeConfiguracoes()).toBeNull();
  });
});
