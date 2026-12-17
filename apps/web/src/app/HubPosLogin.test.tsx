/**
 * Hub pós-login (T162) e contexto empresarial ativo (T163).
 *
 * O que estes testes prendem, em uma frase cada:
 *
 * - **Capacidade** — o Hub oferece exatamente os produtos que o `rbac.evaluator`
 *   concede ao papel, e nenhum a mais. A tabela de referência aqui é escrita à
 *   mão de propósito: se alguém editar `CAPACIDADE_FUNCIONAL_POR_PAPEL` sem
 *   decisão, o teste reprova em vez de concordar com a edição.
 * - **Quem troca, e quem não troca** (T163) — o seletor só existe quando o
 *   SERVIDOR diz que o papel seleciona, e a lista de empresas nunca é pedida
 *   por quem não seleciona.
 * - **O navegador não é autoridade** (T163) — nada de `localStorage`,
 *   `sessionStorage`, query string ou cookie para escolher empresa. Há teste
 *   que varre o módulo atrás disso.
 * - **A troca não é otimista** — a tela só muda depois de o servidor
 *   confirmar, e quem avisa a troca é o componente de cima, que remonta tudo.
 * - **Fail-closed** — falha ao carregar ou ao trocar não esconde o problema e
 *   não monta nada funcional.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, vi } from "vitest";
import { assentar, it } from "../test/itAssentado";
import { HubPosLogin } from "./HubPosLogin";
import {
  capacidadeFuncionalDe,
  DESTINOS,
  DESTINOS_DEMONSTRATIVOS,
  destinoInicialPara,
  DESTINO_SEM_CAPACIDADE,
} from "./mapaNavegacao";
import { readFileSync } from "node:fs";
import {
  listarEmpresasDoContexto,
  trocarEmpresaDoContexto,
} from "../api/contextoEmpresarialClient";

vi.mock("../api/contextoEmpresarialClient", async () => {
  const actual = await vi.importActual<
    typeof import("../api/contextoEmpresarialClient")
  >("../api/contextoEmpresarialClient");
  return {
    ...actual,
    listarEmpresasDoContexto: vi.fn(),
    trocarEmpresaDoContexto: vi.fn(),
  };
});

const EMAIL_SINTETICO = "pessoa.teste@example.test";

/** Duas empresas sintéticas distintas, como no E2E. */
const EMPRESA_B = {
  id: "22222222-2222-4222-8222-222222222222",
  codigo: "EMPB",
  nome: "Empresa B",
};
const EMPRESA_D = {
  id: "44444444-4444-4444-8444-444444444444",
  codigo: "EMPD",
  nome: "Empresa D",
};

interface Opcoes {
  readonly papel: string;
  readonly empresaAtiva?: { id: string; codigo: string; nome: string } | null;
  readonly podeTrocarEmpresa?: boolean;
  readonly onAbrirDestino?: (id: string) => void;
  readonly onEmpresaTrocada?: (empresa: {
    id: string;
    codigo: string;
    nome: string;
  }) => void;
  readonly onLogout?: () => void;
}

function montar({
  papel,
  empresaAtiva = EMPRESA_B,
  podeTrocarEmpresa = papel === "rh" || papel === "master_tecnico",
  onAbrirDestino = () => undefined,
  onEmpresaTrocada = () => undefined,
  onLogout = () => undefined,
}: Opcoes) {
  return render(
    <HubPosLogin
      papelDoAtor={papel}
      empresaAtiva={empresaAtiva}
      podeTrocarEmpresa={podeTrocarEmpresa}
      emailDoAtor={EMAIL_SINTETICO}
      onAbrirDestino={onAbrirDestino}
      onEmpresaTrocada={onEmpresaTrocada}
      onLogout={onLogout}
    />,
  );
}

/** Rótulos dos cartões de produto hoje na tela, na ordem em que aparecem. */
function cartoesVisiveis(): string[] {
  return screen
    .getAllByRole("button")
    .filter((b) => b.classList.contains("hub__cartao"))
    .map((b) => b.querySelector(".hub__cartao-titulo")?.textContent ?? "");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarEmpresasDoContexto).mockResolvedValue([EMPRESA_B, EMPRESA_D]);
  vi.mocked(trocarEmpresaDoContexto).mockResolvedValue(EMPRESA_D);
});

describe("T162 — o Hub oferece só o que o servidor autoriza", () => {
  /**
   * Tabela de referência INDEPENDENTE da implementação — conferida em
   * `rbac.evaluator.ts`, recurso por recurso, contra a aba padrão de cada
   * destino. Ver o bloco de `capacidadeFuncionalDe`.
   */
  const ESPERADO: ReadonlyArray<readonly [string, readonly string[]]> = [
    // T205 — o Dashboard lê `colaborador` (e movimentações): rh, dp e
    // master_tecnico.
    [
      "rh",
      [
        "Dashboard",
        "Colaboradores",
        // T211 — Escala de trabalho e Organograma, no grupo de Colaboradores.
        "Escala de trabalho",
        // T215 — os turnos, sub-página do quadro.
        "Turnos",
        // T215 — Regras da escala e Planejar a transição.
        "Regras da escala",
        "Planejar a transição",
        // T215 — Aplicar modelo (quem opera a escala).
        "Aplicar modelo",
        "Organograma",
        // T230 — a Estrutura organizacional volta ao próprio nome.
        "Estrutura organizacional",
        // T218 — Desenvolvimento (PDI), no grupo de Colaboradores.
        "Desenvolvimento",
        "Novo colaborador",
        // T209 (Bloco C) — importação por planilha: a mesma capacidade.
        "Importar planilha",
        // T215 — Políticas de férias, a mesma capacidade da ficha.
        "Políticas de férias",
        "Jornada",
        // T258 — Folha de Pagamento (grupo próprio, antes de Benefícios).
        "Folha de Pagamento",
        // T215 — Benefícios (grupo próprio, depois de Jornada).
        "Benefícios",
        // T229 — Recrutamento (só RH e master): Vagas e Banco de talentos.
        "Vagas",
        // T232 — Página de carreiras, entre Vagas e Banco de talentos.
        "Página de carreiras",
        "Banco de talentos",
        // T216 — Pesquisas (grupo próprio, depois de Benefícios).
        "Pesquisas",
        // T234 — Calendário (grupo próprio, depois de Pesquisas).
        "Calendário",
        "Minha equipe",
        "Administração da liderança",
        // T215 — Segurança (Sessões ativas) e Permissões de acesso (as
        // Contas de acesso, que saíram de Configurações).
        // T224 — Portal do colaborador (lado do RH).
        "Portal do colaborador",
        // T238 — Suporte (toda conta do painel; o master atende).
        "Suporte",
        "Segurança",
        "Permissões de acesso",
        // T241 — Roadmap (toda conta do painel; o master cura).
        "Roadmap",
        "Configurações",
        // T209 — Empresas e Nova empresa.
        "Empresas",
        "Nova empresa",
      ],
    ],
    // T182 — o DP consulta as jornadas e, sem a aba Horários, a aba padrão
    // de Estrutura passou a ser a organizacional, que ele lê.
    [
      "dp",
      [
        "Dashboard",
        "Colaboradores",
        // T211 — Escala de trabalho e Organograma, no grupo de Colaboradores.
        "Escala de trabalho",
        // T215 — os turnos, sub-página do quadro.
        "Turnos",
        // T215 — Regras da escala e Planejar a transição.
        "Regras da escala",
        "Planejar a transição",
        // T215 — Aplicar modelo (quem opera a escala).
        "Aplicar modelo",
        "Organograma",
        // T230 — a Estrutura organizacional volta ao próprio nome.
        "Estrutura organizacional",
        // T218 — Desenvolvimento (PDI), no grupo de Colaboradores.
        "Desenvolvimento",
        "Novo colaborador",
        // T209 (Bloco C) — importação por planilha: a mesma capacidade.
        "Importar planilha",
        // T215 — Políticas de férias, a mesma capacidade da ficha.
        "Políticas de férias",
        "Jornada",
        // T258 — Folha de Pagamento (grupo próprio, antes de Benefícios).
        "Folha de Pagamento",
        // T215 — Benefícios (grupo próprio, depois de Jornada).
        "Benefícios",
        // T216 — Pesquisas (grupo próprio, depois de Benefícios).
        "Pesquisas",
        // T234 — Calendário (grupo próprio, depois de Pesquisas).
        "Calendário",
        // T224 — Portal do colaborador (lado do RH).
        "Portal do colaborador",
        // T238 — Suporte (toda conta do painel; o master atende).
        "Suporte",
        "Segurança",
        "Permissões de acesso",
        // T241 — Roadmap (toda conta do painel; o master cura).
        "Roadmap",
        "Configurações",
        // T209 — Configurações › Empresas (o DP vê a própria).
        "Empresas",
      ],
    ],
    // T221 — o master_tecnico tem tudo o que o RH e o DP têm, mais a
    // Administração do Sistema.
    [
      "master_tecnico",
      [
        "Dashboard",
        "Colaboradores",
        // T211 — Escala de trabalho e Organograma, no grupo de Colaboradores.
        "Escala de trabalho",
        "Turnos",
        "Regras da escala",
        "Planejar a transição",
        "Aplicar modelo",
        "Organograma",
        // T230 — a Estrutura organizacional volta ao próprio nome.
        "Estrutura organizacional",
        "Desenvolvimento",
        "Novo colaborador",
        "Importar planilha",
        "Políticas de férias",
        "Jornada",
        // T258 — Folha de Pagamento (master = cargo de confiança).
        "Folha de Pagamento",
        "Benefícios",
        // T229 — Recrutamento.
        "Vagas",
        // T232 — Página de carreiras, entre Vagas e Banco de talentos.
        "Página de carreiras",
        "Banco de talentos",
        "Pesquisas",
        "Calendário",
        "Minha equipe",
        "Administração da liderança",
        // T224 — Portal do colaborador (lado do RH).
        "Portal do colaborador",
        // T238 — Suporte (toda conta do painel; o master atende).
        "Suporte",
        "Segurança",
        "Permissões de acesso",
        // T241 — Roadmap (toda conta do painel; o master cura).
        "Roadmap",
        // T221 — Administração do Sistema e as seções (só master_tecnico).
        "Administração do Sistema",
        "E-mail",
        "Armazenamento",
        "Operação",
        "Contas internas",
        "Configurações",
        // T209 — Empresas e Nova empresa (quem cria).
        "Empresas",
        "Nova empresa",
      ],
    ],
    // T208 — Configurações (Meu perfil) é de toda conta: `own_account` vale
    // para qualquer papel, e a tela só mostra o que `/users/me` já trouxe.
    // T215 — Segurança (Sessões ativas da própria conta) também é de toda conta.
    // T218 — o gestor conduz os PDIs do time (Desenvolvimento).
    [
      "gestor",
      [
        "Desenvolvimento",
        "Minha equipe",
        "Suporte",
        "Segurança",
        // T241 — Roadmap.
        "Roadmap",
        "Configurações",
      ],
    ],
    // T238 — Suporte para todo papel do painel; o colaborador não tem.
    // T241 — o Roadmap também.
    // T258 — a Folha de Pagamento, só leitura (14/12/2026).
    [
      "financeiro",
      [
        "Folha de Pagamento",
        "Suporte",
        "Segurança",
        "Roadmap",
        "Configurações",
      ],
    ],
    ["colaborador", ["Segurança", "Configurações"]],
    ["auditor", ["Suporte", "Segurança", "Roadmap", "Configurações"]],
    ["dpo", ["Suporte", "Segurança", "Roadmap", "Configurações"]],
    ["admin_tecnico", ["Suporte", "Segurança", "Roadmap", "Configurações"]],
  ];

  it.each(ESPERADO)(
    "%s vê exatamente os produtos que o RBAC concede",
    async (papel, esperado) => {
      montar({ papel });
      await waitFor(() => expect(cartoesVisiveis()).toEqual([...esperado]));
    },
  );

  it("T210 — Aparência não vira cartão do Hub (é preferência de conta, aberta por Configurações)", async () => {
    for (const papel of ["rh", "colaborador"]) {
      const { unmount } = montar({ papel, podeTrocarEmpresa: false });
      await waitFor(() => expect(cartoesVisiveis()).toContain("Configurações"));
      expect(cartoesVisiveis()).not.toContain("Aparência");
      unmount();
    }
  });

  it("papel desconhecido não recebe nada: vê o aviso, e nenhum cartão", async () => {
    montar({ papel: "papel_desconhecido", podeTrocarEmpresa: false });
    expect(
      await screen.findByText(/Nenhum produto está liberado para o seu papel/i),
    ).toBeInTheDocument();
    expect(cartoesVisiveis()).toEqual([]);
  });

  it("T208 — quem chega pelo Hub abre Configurações pelo cartão, que diz o que mostra", async () => {
    const abrir = vi.fn();
    montar({
      papel: "colaborador",
      podeTrocarEmpresa: false,
      onAbrirDestino: abrir,
    });
    // T215 — Segurança vem antes, também de toda conta.
    await waitFor(() =>
      expect(cartoesVisiveis()).toEqual(["Segurança", "Configurações"]),
    );
    const cartao = screen
      .getAllByRole("button")
      .find(
        (b) =>
          b.classList.contains("hub__cartao") &&
          /Configurações/.test(b.textContent ?? ""),
      )!;
    expect(cartao.querySelector(".hub__cartao-descricao")).toHaveTextContent(
      /^Meu perfil: a sua foto, o seu nome de exibição e os dados da sua conta de acesso\.$/,
    );
    fireEvent.click(cartao);
    expect(abrir).toHaveBeenCalledWith("configuracoes");
    expect(
      screen.queryByText(/Nenhum produto está liberado/i),
    ).not.toBeInTheDocument();
  });

  it("T208 (MP-8) — o contexto da sessão diz Papel, não Perfil", async () => {
    montar({ papel: "dp", podeTrocarEmpresa: false });
    await screen.findByText("Empresa B");
    const contexto = document.querySelector(".hub__contexto")!;
    const rotulos = [...contexto.querySelectorAll("dt")].map(
      (dt) => dt.textContent,
    );
    expect(rotulos).toContain("Papel");
    expect(rotulos).not.toContain("Perfil");
    expect(
      screen.getByText(/não está liberado para o seu papel/i),
    ).toBeInTheDocument();
  });

  it("nenhum papel recebe cartão de destino demonstrativo", () => {
    const rotulosDemo = DESTINOS_DEMONSTRATIVOS.map((d) => d.label);
    for (const [papel] of ESPERADO) {
      const { unmount } = montar({ papel });
      for (const rotulo of cartoesVisiveis()) {
        expect(rotulosDemo).not.toContain(rotulo);
      }
      unmount();
    }
  });

  it("todo id da tabela de capacidade existe no mapa e é funcional", () => {
    for (const [papel] of ESPERADO) {
      for (const destino of capacidadeFuncionalDe(papel)) {
        expect(DESTINOS).toContain(destino);
        expect(destino.estado).toBe("funcional");
      }
    }
  });

  it("o destino inicial de cada papel está na capacidade dele, ou não chama nada", () => {
    // Guarda de coerência entre as duas tabelas: `destinoInicialPara` escolhe
    // onde o shell monta; `capacidadeFuncionalDe` escolhe o que o Hub oferece.
    // Divergir significaria aterrissar onde o Hub não oferece — ou, pior, num
    // destino que o papel não abre.
    for (const [papel] of ESPERADO) {
      const inicial = destinoInicialPara(papel);
      if (inicial === DESTINO_SEM_CAPACIDADE) continue;
      expect(capacidadeFuncionalDe(papel).map((d) => d.id)).toContain(inicial);
    }
  });

  it("o cartão abre o destino correspondente", async () => {
    const abrir = vi.fn();
    montar({ papel: "gestor", onAbrirDestino: abrir });
    fireEvent.click(screen.getByRole("button", { name: /Minha equipe/ }));
    expect(abrir).toHaveBeenCalledTimes(1);
    expect(abrir).toHaveBeenCalledWith("equipe");
  });

  it("T200 — 'Pular para o conteúdo' foca a área do Hub sem mudar a URL nem criar entrada no histórico", () => {
    montar({ papel: "rh" });
    const entradas = window.history.length;
    const url = window.location.href;
    const link = screen.getByRole("link", { name: "Pular para o conteúdo" });
    // `false`: o padrão do link (navegar até a âncora) foi impedido.
    expect(fireEvent.click(link)).toBe(false);
    expect(window.history.length).toBe(entradas);
    expect(window.location.href).toBe(url);
    expect(document.getElementById("hub-conteudo")).toHaveFocus();
  });

  it("o bloco de Demonstração é nomeado como tal e não promete produto", async () => {
    montar({ papel: "rh" });
    expect(
      screen.getByRole("heading", { name: "Demonstração", level: 2 }),
    ).toBeInTheDocument();
    expect(screen.getByText(/não são produtos entregues/i)).toBeInTheDocument();
    // Nada de "em breve", "disponível em" ou promessa equivalente.
    expect(document.body.textContent ?? "").not.toMatch(
      /em breve|próximamente|proximamente/i,
    );
    await assentar();
  });
});

/** T189 — o botão do `SeletorEmpresaAtiva` (o mesmo do menu lateral). */
const botaoDaEmpresa = () =>
  screen.findByRole("button", { name: /Empresa ativa/ });

async function abrirListaDeEmpresas() {
  fireEvent.click(await botaoDaEmpresa());
  await screen.findByRole("list", { name: "Empresas da conta" });
}

describe("T163/T189 — quem troca de empresa, e quem não troca", () => {
  it("rh vê a empresa ativa e, aberto, as autorizadas com a atual marcada", async () => {
    montar({ papel: "rh" });
    const botao = await botaoDaEmpresa();
    expect(botao).toHaveTextContent("Empresa B");
    expect(botao).not.toHaveTextContent("Código");
    await abrirListaDeEmpresas();
    const lista = screen.getByRole("list", { name: "Empresas da conta" });
    expect(
      [...lista.querySelectorAll(".seletor-empresa__opcao-nome")].map(
        (n) => n.textContent,
      ),
    ).toEqual(["Empresa B", "Empresa D"]);
    expect(screen.getByRole("button", { name: /^Empresa B/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("o Hub usa o MESMO componente do menu lateral — não há select próprio", async () => {
    const { container } = montar({ papel: "rh" });
    await botaoDaEmpresa();
    expect(container.querySelector(".seletor-empresa--hub")).not.toBeNull();
    expect(container.querySelector("select")).toBeNull();
  });

  it.each(["dp", "gestor", "colaborador", "financeiro", "auditor", "dpo"])(
    "%s NÃO vê seletor e NÃO pede a lista de empresas",
    async (papel) => {
      montar({ papel, podeTrocarEmpresa: false });
      await screen.findByText("Empresa B");
      expect(
        screen.queryByRole("button", { name: /Empresa ativa/ }),
      ).not.toBeInTheDocument();
      expect(listarEmpresasDoContexto).not.toHaveBeenCalled();
    },
  );

  it("quem não troca vê a empresa como TEXTO, não como controle", async () => {
    montar({ papel: "dp", podeTrocarEmpresa: false });
    const valor = await screen.findByText("Empresa B");
    expect(valor.closest("button")).toBeNull();
    expect(valor.closest("select")).toBeNull();
    expect(valor.closest("a")).toBeNull();
  });

  it("sem empresa ativa e sem poder de troca, diz indisponível — não inventa nome", async () => {
    montar({ papel: "gestor", empresaAtiva: null, podeTrocarEmpresa: false });
    expect(
      await screen.findByText(/Não disponível para o seu perfil/i),
    ).toBeInTheDocument();
    expect(listarEmpresasDoContexto).not.toHaveBeenCalled();
  });

  it("master_tecnico sem seleção mostra o escopo global, sem empresa marcada", async () => {
    montar({ papel: "master_tecnico", empresaAtiva: null });
    expect(await botaoDaEmpresa()).toHaveTextContent(/Acesso global/);
    await abrirListaDeEmpresas();
    expect(
      screen
        .getAllByRole("button")
        .some((b) => b.getAttribute("aria-current") === "true"),
    ).toBe(false);
  });

  it("empresa única: só leitura, sem lista", async () => {
    vi.mocked(listarEmpresasDoContexto).mockResolvedValue([EMPRESA_B]);
    montar({ papel: "rh" });
    await waitFor(() => expect(listarEmpresasDoContexto).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByText("Carregando empresas…")).toBeNull(),
    );
    expect(
      screen.queryByRole("button", { name: /Empresa ativa/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Empresa B")).toBeInTheDocument();
  });
});

describe("T163/T189 — a troca passa pelo servidor, e nada nela é otimista", () => {
  it("escolher outra empresa chama o servidor com o id certo", async () => {
    montar({ papel: "rh" });
    await abrirListaDeEmpresas();
    fireEvent.click(screen.getByRole("button", { name: /^Empresa D/ }));
    await waitFor(() =>
      expect(trocarEmpresaDoContexto).toHaveBeenCalledWith(EMPRESA_D.id),
    );
  });

  it("só avisa a troca DEPOIS de o servidor confirmar, e com a empresa confirmada", async () => {
    let confirmar!: (e: typeof EMPRESA_D) => void;
    vi.mocked(trocarEmpresaDoContexto).mockReturnValue(
      new Promise((r) => {
        confirmar = r;
      }),
    );
    const avisou = vi.fn();
    montar({ papel: "rh", onEmpresaTrocada: avisou });
    await abrirListaDeEmpresas();
    fireEvent.click(screen.getByRole("button", { name: /^Empresa D/ }));
    // Servidor ainda pensando: ninguém foi avisado, e as opções estão inertes.
    await screen.findByText(/Trocando para Empresa D/i);
    expect(avisou).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^Empresa D/ })).toBeDisabled();

    confirmar(EMPRESA_D);
    await waitFor(() => expect(avisou).toHaveBeenCalledWith(EMPRESA_D));
  });

  it("escolher a empresa que já está ativa não chama o servidor", async () => {
    montar({ papel: "rh" });
    await abrirListaDeEmpresas();
    fireEvent.click(screen.getByRole("button", { name: /^Empresa B/ }));
    expect(trocarEmpresaDoContexto).not.toHaveBeenCalled();
  });

  it("troca recusada pelo servidor avisa, e NÃO finge que trocou", async () => {
    vi.mocked(trocarEmpresaDoContexto).mockRejectedValue(
      new Error("500 — detalhe interno"),
    );
    const avisou = vi.fn();
    montar({ papel: "rh", onEmpresaTrocada: avisou });
    await abrirListaDeEmpresas();
    fireEvent.click(screen.getByRole("button", { name: /^Empresa D/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Não foi possível trocar de empresa/i,
    );
    expect(avisou).not.toHaveBeenCalled();
    // O corpo do erro do servidor nunca chega à tela.
    expect(document.body.textContent ?? "").not.toMatch(/500|detalhe interno/);
  });

  it("falha ao CARREGAR as opções oferece retry, e os produtos continuam", async () => {
    vi.mocked(listarEmpresasDoContexto).mockRejectedValueOnce(
      new Error("rede"),
    );
    montar({ papel: "rh" });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Não foi possível carregar as empresas/i,
    );
    expect(cartoesVisiveis().length).toBeGreaterThan(0);

    vi.mocked(listarEmpresasDoContexto).mockResolvedValue([
      EMPRESA_B,
      EMPRESA_D,
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await botaoDaEmpresa()).toBeInTheDocument();
  });

  it("montagem comum não mexe no foco (só depois de uma troca)", async () => {
    montar({ papel: "rh" });
    // Montagem comum: o foco não é mexido.
    expect(document.activeElement).not.toBe(
      screen.getByRole("heading", { level: 1 }),
    );
    await assentar();
  });
});

describe("T163 — o navegador não é autoridade sobre a empresa", () => {
  /**
   * Varredura do PRÓPRIO módulo, não do comportamento em tempo de execução.
   *
   * Um teste de comportamento diria "não gravou em localStorage nesta
   * sequência de cliques"; este diz "o código não tem como gravar". É a
   * diferença entre não ter acontecido e não ser possível — e o requisito é
   * o segundo.
   */
  const FONTE = readFileSync("src/app/HubPosLogin.tsx", "utf8");
  const semComentarios = FONTE.replace(/\/\*[\s\S]*?\*\//g, "").replace(
    /^\s*\/\/.*$/gm,
    "",
  );

  it.each([
    ["localStorage", /\blocalStorage\b/],
    ["sessionStorage", /\bsessionStorage\b/],
    ["document.cookie", /document\s*\.\s*cookie/],
    ["URLSearchParams", /\bURLSearchParams\b/],
    ["window.location", /\bwindow\s*\.\s*location\b/],
    ["history", /\bhistory\s*\.\s*(push|replace)State\b/],
  ])("o Hub não usa %s para escolher empresa", (_nome, padrao) => {
    expect(semComentarios).not.toMatch(padrao);
  });

  it("o Hub não lê mais `/v1/empresas` — a ressalva R-2 da T162", () => {
    // A leitura por montagem gerava um registro de auditoria por visita.
    // O nome da empresa ativa agora chega dentro de `/users/me`.
    expect(semComentarios).not.toMatch(/organizacaoClient/);
    expect(semComentarios).not.toMatch(/\blistarEmpresas\b/);
  });

  it("nenhum nome de empresa é escrito no código do Hub", () => {
    // A tela só exibe o que o servidor devolveu; empresa fictícia não existe.
    expect(semComentarios).not.toMatch(/Empresa\s+[A-Z]\b/);
  });
});

describe("T162 — acessibilidade e estrutura", () => {
  it("há exatamente um h1", async () => {
    montar({ papel: "rh" });
    await botaoDaEmpresa();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("cada cartão tem nome acessível com o rótulo do produto", async () => {
    montar({ papel: "rh" });
    // T209 — 13 com Empresas e Nova empresa. T215 — 14 com Segurança e 15
    // com Turnos (sub-página do quadro da escala).
    // T215 — mais Regras da escala, Planejar a transição, Aplicar modelo e
    // Políticas de férias e Benefícios: 20. T216 — e Pesquisas: 21.
    // T218 — e Desenvolvimento: 22. T224 — e o Portal do colaborador: 23.
    // T229 — e Vagas e Banco de talentos: 25. T230 — e o Organograma: 26.
    // T232 — e a Página de carreiras: 27. T234 — e o Calendário: 28.
    // T238 — e o Suporte: 29. T241 — e o Roadmap: 30. T258 — e a Folha: 31.
    await waitFor(() => expect(cartoesVisiveis().length).toBe(31));
    // T210 — Aparência fica fora do Hub (preferência de conta); T227 —
    // Novidades também.
    for (const destino of capacidadeFuncionalDe("rh").filter(
      (d) =>
        d.id !== "configuracoes-aparencia" &&
        d.id !== "configuracoes-novidades",
    )) {
      // T182 — "Jornada" também casa com "Jornadas de trabalho".
      expect(
        screen.getAllByRole("button", { name: new RegExp(destino.label) })
          .length,
      ).toBeGreaterThan(0);
    }
  });

  it("T176 — o cartão Nova admissão diz o que faz, sem prometer dado novo", async () => {
    for (const papel of ["rh", "dp"]) {
      const { unmount } = montar({ papel });
      await waitFor(() =>
        expect(cartoesVisiveis()).toContain("Novo colaborador"),
      );
      const cartao = screen
        .getAllByRole("button")
        .find(
          (b) =>
            b.querySelector(".hub__cartao-titulo")?.textContent ===
            "Novo colaborador",
        )!;
      const descricao = cartao.querySelector(".hub__cartao-descricao");
      expect(descricao).not.toBeNull();
      expect(descricao).toHaveTextContent(
        "Admissão em página própria: cria o colaborador, o vínculo previsto e o ato de admissão na empresa ativa.",
      );
      unmount();
    }
  });

  it("o estado de carregamento das opções é anunciado", () => {
    vi.mocked(listarEmpresasDoContexto).mockReturnValue(
      new Promise(() => undefined),
    );
    montar({ papel: "rh" });
    expect(screen.getByRole("status")).toHaveTextContent(/Carregando/i);
  });

  it("o seletor é alcançável por teclado e tem nome acessível", async () => {
    montar({ papel: "rh" });
    const seletor = await botaoDaEmpresa();
    // Um `<button>` com aria-expanded: Enter e Espaço vêm do navegador.
    expect(seletor.tagName).toBe("BUTTON");
    expect(seletor).not.toHaveAttribute("tabindex", "-1");
    expect(seletor).toHaveAttribute("aria-expanded", "false");
    expect(seletor).toHaveAccessibleName(/Empresa ativa.*Empresa B/);
    seletor.focus();
    expect(document.activeElement).toBe(seletor);
  });

  it("T189 — com o pedido de foco, o título recebe o foco ao montar", async () => {
    render(
      <HubPosLogin
        papelDoAtor="rh"
        empresaAtiva={EMPRESA_D}
        podeTrocarEmpresa
        emailDoAtor={EMAIL_SINTETICO}
        onAbrirDestino={() => undefined}
        onEmpresaTrocada={() => undefined}
        onLogout={() => undefined}
        focarTituloAoAbrir
      />,
    );
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { level: 1, name: "Seu acesso" }),
    );
    await assentar();
  });

  it("Sair chama o encerramento da sessão", async () => {
    const sair = vi.fn();
    montar({ papel: "rh", onLogout: sair });
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(sair).toHaveBeenCalledTimes(1);
    await assentar();
  });
});
