/**
 * Navegação do painel (T044, reorganizada na T159).
 *
 * O que estes testes prendem:
 *
 *  - **menu não promete capacidade que não existe**: todo destino do grupo
 *    Demonstração é declarado `demonstrativo`, e o grupo se identifica como
 *    tal para quem usa leitor de tela;
 *  - **o estado declarado bate com o código**: uma tela demonstrativa que
 *    passasse a falar com a API — ou o contrário — quebra o teste antes de o
 *    menu mentir. É a asserção mais importante do arquivo, porque é a única
 *    que impede o mapa de envelhecer em silêncio;
 *  - **visibilidade por capacidade**: destino com `papeis` só aparece para
 *    quem o servidor atende; sem papel conhecido, não aparece;
 *  - semântica de item ativo, grupos, teclado e `onSelecionar`.
 */
import { fireEvent, screen, within } from "@testing-library/react";
import { renderComMenuAberto as render } from "../test/menuLateral";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PainelNavigation } from "./PainelNavigation";
import { MENU_LATERAL } from "./menuLateral";
import {
  DESTINOS,
  GRUPOS,
  PAPEIS_ADMINISTRACAO_LIDERANCA,
  PAPEIS_MINHA_EQUIPE,
  destinoInicialPara,
  destinoPorId,
  destinoVisivelPara,
  itemDaBarraPara,
  tituloDoGrupoDe,
} from "./mapaNavegacao";

function navegacao() {
  return screen.getByRole("navigation", { name: "Navegação do painel" });
}

/**
 * Botões que levam a um destino — exclui o cabeçalho do módulo expansível,
 * que abre e fecha o submenu em vez de navegar.
 */
function botoesDeDestino(): HTMLElement[] {
  // T209 — itens em desenvolvimento (`aria-disabled`) não são destinos.
  return [...navegacao().querySelectorAll<HTMLElement>("button")].filter(
    (botao) =>
      !botao.hasAttribute("aria-expanded") &&
      !botao.hasAttribute("aria-disabled"),
  );
}

describe("estrutura dos grupos", () => {
  // T205 — o Dashboard vem antes de todos (D-9).
  // T211 — Estrutura entrou em Gestão de Pessoas; Administração (Contas de
  // acesso) entrou em Configurações.
  it("o Dashboard e os módulos operacionais, depois Configurações (T208), vêm antes de Demonstração", () => {
    expect(GRUPOS.map((g) => g.titulo)).toEqual([
      "Dashboard",
      "Gestão de Pessoas",
      "Jornada",
      // T215 — Benefícios (Remuneração › Benefícios).
      "Benefícios",
      // T229 — Recrutamento (Vagas e Banco de talentos).
      "Recrutamento",
      // T216 — Pesquisas (Pessoas › Pesquisas).
      "Pesquisas",
      // T234 — Calendário (Pessoas › Calendário).
      "Calendário",
      "Liderança",
      // T224 — Portal do colaborador (lado do RH).
      "Portal do colaborador",
      // T238 — Suporte (chamados; o master técnico atende).
      "Suporte",
      // T215 — Segurança (Sessões ativas e Permissões de acesso).
      "Segurança",
      // T241 — Roadmap (quadro do produto; o master cura).
      "Roadmap",
      // T221 — Administração do Sistema (só master_tecnico).
      "Administração do Sistema",
      "Configurações",
      "Demonstração",
    ]);
  });

  it("T208 — Configurações é grupo da conta; T209: Empresas e Nova empresa como sub-páginas; T215: Segurança também é da conta", () => {
    const daConta = GRUPOS.filter((g) => g.daConta);
    expect(daConta.map((g) => g.titulo)).toEqual([
      // T238 — Suporte também é da conta (todo papel do painel).
      "Suporte",
      "Segurança",
      // T241 — Roadmap também é da conta (todo papel do painel).
      "Roadmap",
      // T221 — Administração do Sistema também é da conta (só master_tecnico).
      "Administração do Sistema",
      "Configurações",
    ]);
    expect(daConta.every((g) => !g.secundario)).toBe(true);
    // T215 — Segurança abre em Sessões ativas; as Contas de acesso viram
    // Permissões de acesso, sub-página do módulo.
    expect(
      daConta[1]!.destinos.map((d) => [d.id, d.label, d.papeis, d.agrupadoEm]),
    ).toEqual([
      ["seguranca", "Segurança", undefined, undefined],
      ["contas-acesso", "Permissões de acesso", undefined, "seguranca"],
      // T250 — Registros de auditoria (só o master técnico).
      ["auditoria", "Registros de auditoria", undefined, "seguranca"],
      // T253 — Sessões no sistema (só o master técnico).
      ["sessoes-sistema", "Sessões no sistema", undefined, "seguranca"],
    ]);
    expect(
      daConta[4]!.destinos.map((d) => [
        d.id,
        d.label,
        d.estado,
        d.papeis,
        d.agrupadoEm,
      ]),
    ).toEqual([
      ["configuracoes", "Configurações", "funcional", undefined, undefined],
      [
        "configuracoes-aparencia",
        "Aparência",
        "funcional",
        undefined,
        "configuracoes",
      ],
      [
        "configuracoes-novidades",
        "Novidades",
        "funcional",
        undefined,
        "configuracoes",
      ],
      [
        "configuracoes-empresas",
        "Empresas",
        "funcional",
        ["rh", "dp", "master_tecnico"],
        "configuracoes",
      ],
      [
        "nova-empresa",
        "Nova empresa",
        "funcional",
        ["rh", "master_tecnico"],
        "configuracoes-empresas",
      ],
    ]);
  });

  it("só Demonstração tem descrição, e ela diz que nada ali grava", () => {
    const comDescricao = GRUPOS.filter((g) => g.descricao);
    expect(comDescricao).toHaveLength(1);
    expect(comDescricao[0]!.titulo).toBe("Demonstração");
    expect(comDescricao[0]!.descricao).toMatch(/Nada aqui grava/);
  });

  it("nenhum destino funcional está em Demonstração, e vice-versa", () => {
    const demo = GRUPOS.find((g) => g.titulo === "Demonstração")!;
    expect(demo.destinos.every((d) => d.estado === "demonstrativo")).toBe(true);
    for (const grupo of GRUPOS.filter((g) => g.titulo !== "Demonstração")) {
      expect(grupo.destinos.every((d) => d.estado === "funcional")).toBe(true);
    }
  });

  it("T211 — o grupo Demonstração fica fora do menu (as telas seguem no mapa)", () => {
    render(
      <PainelNavigation destinoAtivoId="pessoas" onSelecionar={() => {}} />,
    );
    expect(
      navegacao().querySelector('ul[aria-labelledby="nav-grupo-Demonstração"]'),
    ).toBeNull();
    expect(GRUPOS.some((g) => g.titulo === "Demonstração")).toBe(true);
  });
});

describe("o estado declarado bate com o código", () => {
  /**
   * Fonte da verdade: a tela importa um cliente de `src/api/`? Se importa,
   * fala com o servidor e é funcional. Se não, é maquete.
   */
  function usaApi(caminho: string): boolean {
    // T209 — telas em subpasta (`pessoas/importacao/`) sobem um nível a mais.
    return /from "(?:\.\.\/)+api\//.test(readFileSync(caminho, "utf8"));
  }

  /** Tela que cada destino abre por padrão. */
  const TELA_PADRAO: Readonly<Record<string, string>> = {
    // T205 — o Dashboard lê colaboradores e movimentações: funcional.
    dashboard: "src/screens/dashboard/DashboardScreen.tsx",
    // T208 — Meu perfil mostra o que `GET /v1/users/me` trouxe na sessão:
    // depende do contrato e dos rótulos de `usersClient`, sem requisição
    // própria. Funcional: dado real do servidor, não fixture.
    configuracoes: "src/screens/configuracoes/MeuPerfilScreen.tsx",
    // T210 — Configurações › Aparência.
    "configuracoes-aparencia": "src/screens/configuracoes/AparenciaScreen.tsx",
    // T227 — Configurações › Novidades (conteúdo versionado no bundle).
    "configuracoes-novidades": "src/screens/configuracoes/NovidadesScreen.tsx",
    // T209 — Configurações › Empresas e Nova empresa.
    "configuracoes-empresas": "src/screens/configuracoes/EmpresasScreen.tsx",
    "nova-empresa": "src/screens/configuracoes/NovaEmpresaScreen.tsx",
    pessoas: "src/screens/pessoas/ColaboradoresScreen.tsx",
    "nova-admissao": "src/screens/pessoas/NovaAdmissaoScreen.tsx",
    "importar-colaboradores":
      "src/screens/pessoas/importacao/ImportarColaboradoresScreen.tsx",
    beneficios: "src/screens/beneficios/BeneficiosModulo.tsx",
    // T216 — Pesquisas (lista, galeria, assistente e resultados).
    pesquisas: "src/screens/pesquisas/PesquisasModulo.tsx",
    // T234 — Calendário do RH (`/v1/calendario/*`).
    calendario: "src/screens/calendario/CalendarioModulo.tsx",
    // T238 — Suporte (`/v1/suporte/*`): lista, novo e chamado.
    suporte: "src/screens/suporte/SuporteModulo.tsx",
    // T241 — Roadmap (`/v1/roadmap/*`): quadro e curadoria.
    roadmap: "src/screens/roadmap/RoadmapModulo.tsx",
    // T218 — Desenvolvimento abre na lista de PDIs.
    desenvolvimento: "src/screens/desenvolvimento/ListaDePdis.tsx",
    // T229 — Recrutamento: a lista de vagas e o banco de talentos.
    recrutamento: "src/screens/recrutamento/ListaDeVagas.tsx",
    "pagina-de-carreiras": "src/screens/recrutamento/PaginaDeCarreiras.tsx",
    "banco-de-talentos": "src/screens/recrutamento/BancoDeTalentos.tsx",
    "politicas-ferias":
      "src/screens/pessoas/ferias/politicas/PoliticasFeriasScreen.tsx",
    cadastros: "src/screens/horarios/EstruturaOrganizacionalScreen.tsx",
    // T230 — a aba Organograma da listagem de Colaboradores.
    organograma: "src/screens/pessoas/organograma/OrganogramaAba.tsx",
    // T215 — "Escala de trabalho" abre o quadro; Turnos é sub-página dele.
    "jornadas-trabalho": "src/screens/horarios/quadro/QuadroDaEscalaScreen.tsx",
    "turnos-escala": "src/screens/horarios/turnos/TurnosScreen.tsx",
    "regras-escala": "src/screens/horarios/quadro/RegrasDaEscalaScreen.tsx",
    "transicao-escala":
      "src/screens/horarios/quadro/PlanejarTransicaoScreen.tsx",
    "modelo-escala": "src/screens/horarios/quadro/AplicarModeloScreen.tsx",
    ponto: "src/screens/ponto/VisaoPeriodoScreen.tsx",
    equipe: "src/screens/equipe/EquipeScreen.tsx",
    "administracao-lideranca":
      "src/screens/administracao/AdministracaoLiderancaScreen.tsx",
    "contas-acesso": "src/screens/administracao/ContasAcessoScreen.tsx",
    // T215 — Segurança › Sessões ativas (`GET /v1/auth/sessions`).
    seguranca: "src/app/SessoesAtivasPanel.tsx",
    // T250 — Segurança › Registros de auditoria (`GET /v1/audit/events`).
    auditoria: "src/screens/seguranca/RegistrosDeAuditoriaScreen.tsx",
    // T253 — Segurança › Sessões no sistema (`GET /v1/sistema/sessoes`).
    "sessoes-sistema": "src/screens/seguranca/SessoesNoSistemaScreen.tsx",
    inicio: "src/screens/inicio/InicioVisaoGeralScreen.tsx",
    "pessoas-demonstracao": "src/screens/pessoas/BeneficiosScreen.tsx",
    "cadastros-demonstracao":
      "src/screens/horarios/CalendarioFeriadosScreen.tsx",
    "ponto-demonstracao": "src/screens/ponto/VerificarFolhasScreen.tsx",
    documentos: "src/screens/documentos/DocumentosMetadadosScreen.tsx",
    "solicitacoes-rh":
      "src/screens/solicitacoes-rh/CentralSolicitacoesRHScreen.tsx",
    relatorios: "src/screens/relatorios/ExcecoesPontoScreen.tsx",
    // T224 — Portal do colaborador (lado do RH): `/v1/portal/*`.
    "portal-colaborador": "src/screens/portal-rh/PortalRhScreen.tsx",
    // T221 — Administração do Sistema (`/v1/sistema/*`); as seções são
    // sub-páginas da mesma tela.
    "administracao-sistema": "src/screens/sistema/AdministracaoDoSistema.tsx",
    "sistema-email": "src/screens/sistema/AdministracaoDoSistema.tsx",
    "sistema-armazenamento": "src/screens/sistema/AdministracaoDoSistema.tsx",
    "sistema-operacao": "src/screens/sistema/AdministracaoDoSistema.tsx",
    "sistema-contas-internas": "src/screens/sistema/AdministracaoDoSistema.tsx",
  };

  /**
   * T227 — funcionais sem servidor: Novidades mostra o histórico de versões,
   * conteúdo real publicado no próprio bundle (não é maquete nem fixture).
   */
  const FUNCIONAIS_SEM_API: ReadonlySet<string> = new Set([
    "configuracoes-novidades",
  ]);

  it("cobre todos os destinos do mapa", () => {
    expect(Object.keys(TELA_PADRAO).sort()).toEqual(
      DESTINOS.map((d) => d.id).sort(),
    );
  });

  for (const destino of DESTINOS) {
    it(`${destino.id}: declarado ${destino.estado} e a tela confirma`, () => {
      if (FUNCIONAIS_SEM_API.has(destino.id)) {
        expect(destino.estado).toBe("funcional");
        expect(usaApi(TELA_PADRAO[destino.id]!)).toBe(false);
        return;
      }
      expect(usaApi(TELA_PADRAO[destino.id]!)).toBe(
        destino.estado === "funcional",
      );
    });
  }

  it("`inicio` não chama nada — por isso serve de aterrissagem segura", () => {
    expect(usaApi("src/screens/inicio/InicioVisaoGeralScreen.tsx")).toBe(false);
    expect(destinoInicialPara("colaborador")).toBe("inicio");
  });
});

describe("visibilidade por capacidade", () => {
  it("sem papel conhecido, os condicionados não aparecem", () => {
    render(
      <PainelNavigation destinoAtivoId="pessoas" onSelecionar={() => {}} />,
    );
    expect(screen.queryByRole("button", { name: /Minha equipe/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Administração da liderança/ }),
    ).toBeNull();
    // Grupo que ficou vazio não vira cabeçalho órfão.
    expect(screen.queryByText("Liderança")).toBeNull();
  });

  it("gestor vê Minha equipe (o item Liderança, T211) e não vê a administração dela", () => {
    render(
      <PainelNavigation
        destinoAtivoId="equipe"
        onSelecionar={() => {}}
        papel="gestor"
      />,
    );
    expect(
      screen.getByRole("button", { name: /^Liderança/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Administração da liderança/ }),
    ).toBeNull();
  });

  it("T218 — gestor tem Desenvolvimento dentro de Liderança, ao lado de Minha equipe", () => {
    const onSelecionar = vi.fn();
    render(
      <PainelNavigation
        destinoAtivoId="desenvolvimento"
        onSelecionar={onSelecionar}
        papel="gestor"
      />,
    );
    // A tela aberta fica à vista: o submenu de Liderança abre sozinho.
    const item = screen.getByRole("button", { name: /^Desenvolvimento/ });
    expect(item).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("button", { name: /^Minha equipe/ }),
    ).toBeInTheDocument();
    // O gestor não opera Colaboradores: a entrada dele é só a de Liderança.
    expect(screen.queryByRole("button", { name: /^Colaboradores/ })).toBeNull();
    fireEvent.click(item);
    expect(onSelecionar).toHaveBeenCalledWith("desenvolvimento");
  });

  it("T218 — rh vê Desenvolvimento só em Colaboradores, nunca repetido em Liderança", () => {
    render(
      <PainelNavigation
        destinoAtivoId="desenvolvimento"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    expect(
      screen.getAllByRole("button", { name: /^Desenvolvimento/ }),
    ).toHaveLength(1);
  });

  it("T211 — rh vê Liderança (Minha equipe); a Administração da liderança fica fora do menu", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    expect(
      screen.getByRole("button", { name: /^Liderança/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Administração da liderança/ }),
    ).toBeNull();
    expect(destinoPorId("administracao-lideranca")?.foraDoMenu).toBe(true);
  });

  it("dp não vê nenhum destino de Liderança", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="dp"
      />,
    );
    expect(screen.queryByText("Liderança")).toBeNull();
  });

  it("as listas de papéis espelham o que o servidor concede", () => {
    // T221 — o master_tecnico tem os poderes do RH e do DP.
    expect(PAPEIS_MINHA_EQUIPE).toEqual(["gestor", "rh", "master_tecnico"]);
    expect(PAPEIS_ADMINISTRACAO_LIDERANCA).toEqual(["rh", "master_tecnico"]);
    expect(destinoVisivelPara(destinoPorId("equipe")!, "dp")).toBe(false);
    expect(destinoVisivelPara(destinoPorId("pessoas")!, null)).toBe(true);
  });
});

describe("destinos preservados", () => {
  // T211 — Ponto e Administração da liderança saem do menu (URL própria);
  // Contas de acesso vai para Configurações (Equipe e permissões).
  it("rh alcança pelo menu Colaboradores, Escala de trabalho, Organograma e Liderança", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    for (const rotulo of [
      "Colaboradores",
      "Escala de trabalho",
      "Organograma",
      "Liderança",
    ]) {
      expect(
        screen.getAllByRole("button", { name: new RegExp(rotulo) }).length,
      ).toBeGreaterThan(0);
    }
  });

  it("T211 — os demonstrativos continuam no mapa, fora do menu", () => {
    const demo = GRUPOS.find((g) => g.titulo === "Demonstração")!;
    // T224 — o Portal do colaborador saiu da Demonstração (módulo real).
    expect(demo.destinos).toHaveLength(7);
    render(
      <PainelNavigation destinoAtivoId="pessoas" onSelecionar={() => {}} />,
    );
    for (const d of demo.destinos) {
      expect(
        within(navegacao()).queryByRole("button", {
          name: new RegExp(`^${d.label}\b`),
        }),
        d.id,
      ).toBeNull();
    }
  });

  it("com papel que permite tudo, nenhum destino do mapa some", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    // Conta DESTINOS, não `<li>`: desde a evolução visual da T159 o módulo
    // com submenu tem um `<li>` próprio além do de cada destino, e contar
    // marcação faria o teste falhar por motivo errado.
    // T178 — sub-página (`agrupadoEm`, Nova admissão) não é item da barra.
    // T211 — nem o que está fora do menu: `foraDoMenu`, os grupos Jornada
    // (Ponto) e Demonstração. T221 — nem destino restrito a outros papéis
    // (Administração do Sistema é só do master_tecnico).
    const foraDoMenu = new Set(["Jornada", "Demonstração"]);
    expect(botoesDeDestino()).toHaveLength(
      GRUPOS.filter((g) => !foraDoMenu.has(g.titulo))
        .flatMap((g) => g.destinos)
        .filter((d) => !d.agrupadoEm && !d.foraDoMenu)
        .filter((d) => !d.papeis || d.papeis.includes("rh")).length,
    );
  });
});

describe("semântica de item ativo, seleção e teclado", () => {
  it("marca somente o destino ativo com aria-current='page'", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        papel="rh"
        onSelecionar={() => {}}
      />,
    );
    expect(
      screen.getByRole("button", { name: /^Colaboradores Consulta/ }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      screen.getByRole("button", { name: /^Organograma/ }),
    ).not.toHaveAttribute("aria-current");
  });

  it("chama onSelecionar com o id do destino clicado", () => {
    const onSelecionar = vi.fn();
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        papel="rh"
        onSelecionar={onSelecionar}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Organograma/ }));
    expect(onSelecionar).toHaveBeenCalledWith("organograma");
    fireEvent.click(
      screen.getByRole("button", { name: /^Estrutura organizacional/ }),
    );
    expect(onSelecionar).toHaveBeenLastCalledWith("cadastros");
  });

  it("os sub-rótulos situam o destino sem repetir o grupo", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        papel="rh"
        onSelecionar={() => {}}
      />,
    );
    expect(
      screen.getByRole("button", {
        name: /Colaboradores.*Consulta, ficha e vida funcional/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /Organograma.*Hierarquia pelo gestor direto/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: /Estrutura organizacional.*Unidades, cargos e centros de custo/,
      }),
    ).toBeInTheDocument();
  });

  it("todo botão é alcançável por teclado e tem nome", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    for (const botao of screen.getAllByRole("button")) {
      expect(botao.getAttribute("tabindex")).not.toBe("-1");
      expect(botao.textContent?.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("aterrissagem por papel", () => {
  it("gestor entra direto em Minha equipe", () => {
    expect(destinoInicialPara("gestor")).toBe("equipe");
  });

  it("quem opera pessoas entra em Pessoas", () => {
    expect(destinoInicialPara("rh")).toBe("pessoas");
    expect(destinoInicialPara("dp")).toBe("pessoas");
    expect(destinoInicialPara("master_tecnico")).toBe("pessoas");
  });

  it("quem não tem capacidade funcional entra onde nada é chamado", () => {
    // `financeiro` lê centro de custo, que é aba de Estrutura — mas não a aba
    // padrão. Mandá-lo para lá produziria 403 antes de trocar de aba.
    for (const papel of [
      "financeiro",
      "colaborador",
      "auditor",
      "dpo",
      "admin_tecnico",
      null,
    ]) {
      expect(destinoInicialPara(papel)).toBe("inicio");
    }
  });

  it("nenhum papel aterrissa num destino fora do mapa", () => {
    for (const papel of [
      "rh",
      "dp",
      "gestor",
      "financeiro",
      "colaborador",
      "master_tecnico",
      "auditor",
      "dpo",
      "admin_tecnico",
      null,
    ]) {
      expect(destinoPorId(destinoInicialPara(papel))).toBeDefined();
    }
  });
});

describe("módulo, submenu e destino ativo (T159 — evolução visual)", () => {
  it("módulo de um destino só É o destino: nenhum clique sem informação", () => {
    // T211 — Liderança mostra só Minha equipe (a administração está fora do
    // menu): o item é o destino, com o nome do módulo.
    render(
      <PainelNavigation
        destinoAtivoId="equipe"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    const lideranca = screen.getByRole("button", { name: /^Liderança/ });
    expect(lideranca).not.toHaveAttribute("aria-expanded");
    expect(lideranca).toHaveAttribute("aria-current", "page");
  });

  it.each(["rh", "dp", "master_tecnico"])(
    "T211 — %s vê Escala de trabalho e Organograma dentro de Colaboradores",
    (papel) => {
      render(
        <PainelNavigation
          destinoAtivoId="jornadas-trabalho"
          onSelecionar={() => {}}
          papel={papel}
        />,
      );
      const modulo = screen.getByRole("button", { name: "Colaboradores" });
      expect(modulo).toHaveAttribute("aria-expanded", "true");
      expect(
        screen.getByRole("button", { name: /^Organograma/ }),
      ).not.toHaveAttribute("aria-current");
      expect(
        screen.getByRole("button", { name: /^Escala de trabalho/ }),
      ).toHaveAttribute("aria-current", "page");
    },
  );

  it.each(["gestor", "financeiro", "colaborador", null])(
    "T182 — %s não vê Escala de trabalho",
    (papel) => {
      render(
        <PainelNavigation
          destinoAtivoId="inicio"
          onSelecionar={() => {}}
          papel={papel}
        />,
      );
      expect(
        screen.queryByRole("button", { name: /^Escala de trabalho/ }),
      ).toBeNull();
    },
  );

  it.each(["rh", "dp", "master_tecnico"])(
    "T178/T211 — %s vê o módulo Colaboradores com os destinos dele e sem item próprio de Nova admissão",
    (papel) => {
      render(
        <PainelNavigation
          destinoAtivoId="pessoas"
          onSelecionar={() => {}}
          papel={papel}
        />,
      );
      // Cabeçalho próprio (`sempreComoModulo`): o nome do módulo não some, e
      // é o mesmo da trilha de navegação.
      const modulo = screen.getByRole("button", { name: "Colaboradores" });
      expect(modulo).toHaveAttribute("aria-expanded", "true");
      const regiao = document.getElementById(
        modulo.getAttribute("aria-controls")!,
      )!;
      // `aria-labelledby` aponta para UM id: o título com espaços virou hífens.
      expect(regiao.querySelector("ul")!.getAttribute("aria-labelledby")).toBe(
        modulo.id,
      );
      expect(modulo.id).not.toMatch(/\s/);
      expect(
        within(regiao as HTMLElement)
          .getAllByRole("button")
          .map((b) => b.textContent),
      ).toEqual([
        "Colaboradores Consulta, ficha e vida funcional",
        "Escala de trabalho Quadro da semana e do mês",
        // T230 — o Organograma é a árvore de pessoas; a Estrutura volta ao nome.
        "Organograma Hierarquia pelo gestor direto",
        "Estrutura organizacional Unidades, cargos e centros de custo",
        // T218 — Desenvolvimento virou destino (era subitem em desenvolvimento).
        "Desenvolvimento Planos de desenvolvimento individual",
      ]);
      // Nova admissão é sub-página de Colaboradores: abre pela listagem.
      expect(
        screen.queryByRole("button", { name: /Nova admissão/ }),
      ).not.toBeInTheDocument();
    },
  );

  it("T178 — com a Nova admissão aberta, a barra marca 'Colaboradores' como atual", () => {
    render(
      <PainelNavigation
        destinoAtivoId="nova-admissao"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    const colaboradores = screen.getByRole("button", {
      name: "Colaboradores Consulta, ficha e vida funcional",
    });
    expect(colaboradores).toHaveAttribute("aria-current", "page");
    expect(colaboradores).toHaveClass("painel-nav__destino--ativo");
    for (const outro of botoesDeDestino().filter((b) => b !== colaboradores)) {
      expect(outro).not.toHaveAttribute("aria-current");
    }
  });

  it("T178 — `nova-admissao` continua no mapa, como sub-página de `pessoas`", () => {
    const novaAdmissao = destinoPorId("nova-admissao")!;
    expect(novaAdmissao.agrupadoEm).toBe("pessoas");
    expect(novaAdmissao.papeis).toEqual(["rh", "dp", "master_tecnico"]);
    expect(itemDaBarraPara("nova-admissao")).toBe("pessoas");
    expect(itemDaBarraPara("cadastros")).toBe("cadastros");
    expect(tituloDoGrupoDe("nova-admissao")).toBe("Gestão de Pessoas");
    // T211 — Escala de trabalho e Organograma no mesmo grupo.
    expect(tituloDoGrupoDe("cadastros")).toBe("Gestão de Pessoas");
    expect(tituloDoGrupoDe("jornadas-trabalho")).toBe("Gestão de Pessoas");
  });

  it("módulo com mais de um destino é um disclosure que controla o seu submenu", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    const colaboradores = screen.getByRole("button", { name: "Colaboradores" });
    expect(colaboradores).toHaveAttribute("aria-expanded", "true");

    // O cabeçalho controla a REGIÃO recolhível (aviso + lista), não só a
    // lista — ver R4.
    const regiao = document.getElementById(
      colaboradores.getAttribute("aria-controls")!,
    )!;
    const lista = regiao.querySelector("ul")!;
    expect(lista.getAttribute("aria-labelledby")).toBe(colaboradores.id);
  });

  it("fechar o módulo tira os destinos da árvore de acessibilidade e da tabulação", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    const colaboradores = screen.getByRole("button", { name: "Colaboradores" });
    fireEvent.click(colaboradores);

    expect(colaboradores).toHaveAttribute("aria-expanded", "false");
    // `hidden` no <ul> é o que remove de uma vez a árvore e a ordem de
    // tabulação — esconder só por CSS deixaria os botões alcançáveis.
    expect(
      screen.queryByRole("button", { name: /^Escala de trabalho/ }),
    ).toBeNull();
    expect(
      document.getElementById(colaboradores.getAttribute("aria-controls")!),
    ).toHaveAttribute("hidden");
  });

  it("módulo fechado que contém o ativo mantém a seleção visível no cabeçalho", () => {
    // Senão a seleção some da tela e quem navega perde a referência.
    render(
      <PainelNavigation
        destinoAtivoId="cadastros"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    const colaboradores = screen.getByRole("button", { name: "Colaboradores" });
    fireEvent.click(colaboradores);
    expect(colaboradores).toHaveClass("painel-nav__cabecalho--contem-ativo");
  });

  it("o destino ativo não depende só de cor: semântica, peso e forma juntos", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    const pessoas = screen.getByRole("button", {
      name: "Colaboradores Consulta, ficha e vida funcional",
    });
    // `aria-current` (semântica) + a classe que soma superfície, peso de
    // fonte e barra indicadora (ver PainelNavigation.css).
    expect(pessoas).toHaveAttribute("aria-current", "page");
    expect(pessoas).toHaveClass("painel-nav__destino--ativo");
    for (const outro of botoesDeDestino().filter((b) => b !== pessoas)) {
      expect(outro).not.toHaveClass("painel-nav__destino--ativo");
      expect(outro).not.toHaveAttribute("aria-current");
    }
  });

  it("cada módulo tem ícone próprio, e o ícone nunca é o nome acessível", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    const icones = navegacao().querySelectorAll("svg.painel-nav__icone");
    // T209 — um por módulo do menu e um por item em desenvolvimento de
    // primeiro nível (Portal, Recrutamento, Pesquisas, Calendário, Folha,
    // Benefícios, Hub de Benefícios, Suporte e Roadmap). T211 — módulos no
    // menu: Dashboard, Colaboradores, Liderança e Configurações. T215 — e
    // Segurança. T215 — Benefícios virou módulo (sai dos itens em
    // desenvolvimento). T216 — Pesquisas também virou módulo. T221 —
    // Administração do Sistema é módulo, mas só do master_tecnico: o rh
    // não o vê. T224 — o Portal virou módulo (sai dos em desenvolvimento).
    // T229 — Recrutamento também virou módulo. T234 — e o Calendário.
    // T236 — o Hub de Benefícios saiu do menu: sobram Folha, Suporte e
    // Roadmap em desenvolvimento. T238 — o Suporte virou módulo: sobram
    // Folha e Roadmap. T241 — o Roadmap também: sobra a Folha.
    const modulosNoMenu = MENU_LATERAL.flatMap((secao) =>
      secao.entradas.filter((e) => e.tipo === "modulo"),
    ).length;
    expect(modulosNoMenu).toBe(13);
    expect(icones.length).toBe(modulosNoMenu - 1 + 1);
    for (const icone of icones) {
      expect(icone).toHaveAttribute("aria-hidden", "true");
      expect(icone).toHaveAttribute("focusable", "false");
    }
  });
});

describe("T211 — sem Demonstração e sem Operação no menu", () => {
  function listasDeModulo() {
    return [
      ...navegacao().querySelectorAll<HTMLElement>("ul.painel-nav__modulos"),
    ];
  }

  it("listas: início, Pessoas, Remuneração e o rodapé com a própria conta", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    const listas = listasDeModulo();
    expect(listas).toHaveLength(4);
    const daConta = listas[3]!;
    expect(daConta).toHaveClass("painel-nav__modulos--conta");
    expect(daConta).toHaveClass("painel-nav__modulos--rodape");
    expect(
      within(daConta).getByRole("button", { name: /^Configurações/ }),
    ).toBeInTheDocument();
    expect(
      navegacao().querySelector(".painel-nav__modulos--secundario"),
    ).toBeNull();
  });

  it("nenhum destino demonstrativo aparece no menu, nem o aviso de Demonstração", () => {
    render(
      <PainelNavigation
        destinoAtivoId="pessoas"
        onSelecionar={() => {}}
        papel="rh"
      />,
    );
    for (const destino of DESTINOS.filter(
      (d) => d.estado === "demonstrativo",
    )) {
      expect(
        within(navegacao()).queryByRole("button", {
          name: new RegExp(`^${destino.label}\\b`),
        }),
        destino.id,
      ).toBeNull();
    }
    expect(navegacao().textContent).not.toMatch(/Nada aqui grava/);
  });
});

describe("T224 — item Portal: selo Beta e contador de pendências", () => {
  it("o Portal mostra o selo Beta e o contador vindo do shell", () => {
    render(
      <PainelNavigation
        destinoAtivoId="dashboard"
        onSelecionar={vi.fn()}
        papel="rh"
        contadores={{ "portal-colaborador": 3 }}
      />,
    );
    const item = within(navegacao()).getByRole("button", { name: /^Portal/ });
    expect(item).toHaveTextContent("Beta");
    expect(item).toHaveTextContent("3 pendentes");
    expect(item.querySelector("[data-selo='beta']")).not.toBeNull();
    // F-01 — o selo na mesma linha do nome (dentro do rótulo).
    expect(
      item.querySelector(".painel-nav__rotulo [data-selo='beta']"),
    ).not.toBeNull();
  });

  it("sem pendências, sem contador; um pendente no singular", () => {
    const { rerender } = render(
      <PainelNavigation
        destinoAtivoId="dashboard"
        onSelecionar={vi.fn()}
        papel="rh"
      />,
    );
    const item = () =>
      within(navegacao()).getByRole("button", { name: /^Portal/ });
    expect(item().querySelector(".painel-nav__contador")).toBeNull();
    rerender(
      <PainelNavigation
        destinoAtivoId="dashboard"
        onSelecionar={vi.fn()}
        papel="rh"
        contadores={{ "portal-colaborador": 1 }}
      />,
    );
    expect(item()).toHaveTextContent("1 pendente");
    expect(item()).not.toHaveTextContent("1 pendentes");
  });
});
