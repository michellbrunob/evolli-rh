import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AlteracaoDeDados,
  PessoaDoConvite,
  ResumoDosConvites,
} from "../../api/portalClient";

const api = vi.hoisted(() => ({
  obterConvites: vi.fn(),
  enviarConvites: vi.fn(),
  revogarConvite: vi.fn(),
  previaDoConvite: vi.fn(),
  listarAlteracoes: vi.fn(),
  aprovarAlteracao: vi.fn(),
  recusarAlteracao: vi.fn(),
  listarPedidosDoPortal: vi.fn(),
  aprovarPedidoDoPortal: vi.fn(),
  recusarPedidoDoPortal: vi.fn(),
}));
vi.mock("../../api/portalClient", () => api);
const usuarios = vi.hoisted(() => ({ obterUsuarioAtual: vi.fn() }));
vi.mock("../../api/usersClient", () => usuarios);
// Os cartões que vêm de outras partes da tela têm testes próprios.
vi.mock("./AniversariantesDoPortal", () => ({
  AniversariantesDoPortal: () => (
    <section aria-label="Aniversariantes">Aniversariantes</section>
  ),
}));
vi.mock("./AtualizarEmails", () => ({ AtualizarEmails: () => null }));
// T225 — o mural da página fala com um cliente em memória.
vi.mock("../../api/muralClient", async () => {
  const { clienteDeTeste } = await import("../mural/clienteDeTeste");
  return { clienteDoMural: () => clienteDeTeste("rh") };
});

import { PortalRhScreen, prazoDoConvite } from "./PortalRhScreen";
import {
  ProvedorDeTrilhaComplementar,
  useComplementoDaTrilha,
} from "../../app/trilhaComplementar";

/** A trilha que a página declara para a barra do topo. */
function TrilhaDeclarada() {
  const c = useComplementoDaTrilha();
  return (
    <p data-testid="trilha">
      {c ? c.niveis.map((n) => n.rotulo).join(" / ") : "(nenhuma)"}
    </p>
  );
}

function comTrilha(ui: ReactElement) {
  return (
    <ProvedorDeTrilhaComplementar>
      {ui}
      <TrilhaDeclarada />
    </ProvedorDeTrilhaComplementar>
  );
}
import { CHAVE_PRIMEIROS_PASSOS } from "./InicioDoPortalRh";

const pessoa = (
  id: string,
  nome: string,
  situacao: PessoaDoConvite["situacao"],
  extra: Partial<PessoaDoConvite> = {},
): PessoaDoConvite => ({
  colaboradorId: id,
  nome,
  cargo: "Analista",
  departamento: "Operações",
  email: situacao === "sem_email" ? null : `${id}@example.test`,
  situacao,
  convidadoEm: null,
  expiraEm: null,
  ...extra,
});

// 6 ativos: 2 podem receber agora (a, b), 1 já convidada (c), 1 sem e-mail,
// 1 no Portal e 1 que acessa por outra conta (fora da gaveta).
const RESUMO: ResumoDosConvites = {
  resumo: {
    ativos: 6,
    comEmail: 2,
    comEmailNoCadastro: 5,
    semEmail: 1,
    noPortal: 1,
    prontos: 2,
    convidados: 1,
  },
  pessoas: [
    pessoa("b", "Bruno Sintético", "expirado"),
    pessoa("a", "Ana Sintética", "nao_convidado"),
    pessoa("c", "Carla Sintética", "convidado", {
      convidadoEm: "2026-12-01T12:00:00.000Z",
      expiraEm: "2026-12-08T12:00:00.000Z",
    }),
    pessoa("d", "Davi Sintético", "sem_email", {
      cargo: null,
      departamento: null,
    }),
    pessoa("e", "Eva Sintética", "no_portal"),
    pessoa("f", "Fábio Sintético", "outra_conta"),
  ],
};

const ALTERACAO: AlteracaoDeDados = {
  id: "alt1",
  colaborador: { id: "a", nome: "Ana Sintética" },
  situacao: "pendente",
  mudancas: [
    { campo: "cep", rotulo: "CEP", de: "01001000", para: "20040002" },
    { campo: "genero", rotulo: "Gênero", de: null, para: "feminino" },
  ],
  pedidoEm: "2026-12-01T12:00:00.000Z",
  decididoEm: null,
  motivoRecusa: null,
};

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset();
  usuarios.obterUsuarioAtual.mockReset();
  usuarios.obterUsuarioAtual.mockResolvedValue({
    nomeExibicao: "Rita Sintética",
  });
  api.obterConvites.mockResolvedValue(RESUMO);
  api.enviarConvites.mockResolvedValue({ enviados: 2, resultados: [] });
  api.listarAlteracoes.mockResolvedValue({ itens: [ALTERACAO], pendentes: 1 });
  api.listarPedidosDoPortal.mockResolvedValue({ itens: [], pendentes: 3 });
  api.aprovarAlteracao.mockResolvedValue({
    ...ALTERACAO,
    situacao: "aprovada",
  });
  api.recusarAlteracao.mockResolvedValue({
    ...ALTERACAO,
    situacao: "recusada",
  });
  window.history.replaceState(null, "", "/#/portal-do-colaborador");
  try {
    window.localStorage.removeItem(CHAVE_PRIMEIROS_PASSOS);
  } catch {
    // sem armazenamento
  }
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("T224 — Portal do colaborador (RH): página inicial", () => {
  it("data, saudação, primeiros passos e o cartão Convites do Portal", async () => {
    const titulo = vi.fn();
    render(<PortalRhScreen onTituloIdChange={titulo} />);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Boas-vindas ao mural, Rita!",
      }),
    ).toBeInTheDocument();
    expect(titulo).toHaveBeenCalledWith("portal-rh-titulo");
    expect(
      screen.getByText(
        /^(Segunda|Terça|Quarta|Quinta|Sexta)-feira, |^(Sábado|Domingo), /,
      ),
    ).toBeInTheDocument();
    expect(document.title).toBe("Portal · Evolli");
    const passos = screen.getByRole("region", {
      name: /Seu mural está pronto/,
    });
    const numeros = within(passos).getByRole("list", {
      name: "Situação do time",
    });
    // F-08 — o número separado do rótulo (número grande, rótulo menor).
    expect(numeros).toHaveTextContent("2com e-mailrecebem o convite agora");
    expect(numeros).toHaveTextContent("1sem e-mailcomplete o cadastro");
    expect(numeros).toHaveTextContent("1no Portalpessoa já entrou");
    expect(numeros.querySelectorAll(".portal-rh-passos__numero")).toHaveLength(
      3,
    );
    // F-11 — "Como funciona" é link (abre em outra aba também).
    expect(
      within(passos).getByRole("link", { name: "Como funciona" }),
    ).toHaveAttribute("href", "#/portal-do-colaborador/convidar");
    // F-06 — a ilustração (SVG próprio) com o contador do envelope.
    expect(
      passos.querySelector(".portal-rh-passos__ilustracao svg"),
    ).not.toBeNull();
    expect(
      within(passos).getByRole("button", { name: "Convidar 2 colaboradores" }),
    ).toBeEnabled();
    // Lateral: com e-mail e sem conta, inclusive quem já tem convite.
    const lateral = screen.getByRole("region", { name: "Convites do Portal" });
    const nomes = within(lateral)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(nomes).toEqual([
      "ASAna SintéticaAnalista · Operações",
      "BSBruno SintéticoAnalista · Operações",
      "CSCarla SintéticaAnalista · Operações",
    ]);
    expect(lateral).toHaveTextContent("válido por 7 dias");
    expect(
      within(lateral).getByRole("button", { name: "Convidar 3 pessoas" }),
    ).toBeEnabled();
    // F-13 / T225 — imagem fixada, próximos eventos, aniversariantes e,
    // por último, Convites do Portal.
    const aside = lateral.closest("aside")!;
    await waitFor(() =>
      expect(
        [...aside.querySelectorAll(":scope > section")].map(
          (s) =>
            s.getAttribute("aria-label") ?? s.getAttribute("aria-labelledby"),
        ),
      ).toEqual([
        "Imagem fixada no mural",
        "portal-rh-eventos-titulo",
        "Aniversariantes",
        "portal-rh-convites-titulo",
      ]),
    );
  });

  it("singular nos números e saudação sem nome", async () => {
    usuarios.obterUsuarioAtual.mockResolvedValue({ nomeExibicao: null });
    api.obterConvites.mockResolvedValue({
      ...RESUMO,
      resumo: { ...RESUMO.resumo, comEmail: 1, prontos: 1, noPortal: 2 },
      pessoas: RESUMO.pessoas.filter((p) => p.colaboradorId !== "b"),
    });
    render(<PortalRhScreen />);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Boas-vindas ao mural!",
      }),
    ).toBeInTheDocument();
    const numeros = screen.getByRole("list", { name: "Situação do time" });
    expect(numeros).toHaveTextContent("1com e-mailrecebe o convite agora");
    expect(numeros).toHaveTextContent("2no Portalpessoas já entraram");
    expect(
      screen.getByRole("button", { name: "Convidar 1 colaborador" }),
    ).toBeEnabled();
  });

  it("Convidar N colaboradores: só os prontos, com confirmação e o resultado", async () => {
    api.enviarConvites.mockResolvedValue({
      enviados: 1,
      resultados: [
        { colaboradorId: "a", resultado: "enviado" },
        { colaboradorId: "b", resultado: "nao_enfileirado" },
      ],
    });
    render(<PortalRhScreen />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Convidar 2 colaboradores" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Enviar 2 convites?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Enviar 2 convites" }),
    );
    await waitFor(() =>
      expect(api.enviarConvites).toHaveBeenCalledWith(["a", "b"]),
    );
    const aviso = await screen.findByRole("status");
    expect(aviso).toHaveTextContent(
      "1 convite enviado. 1 convite ficou para depois",
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(aviso).toHaveClass("aviso-flutuante");
  });

  it("Lembrar depois esconde os primeiros passos (e dá para mostrar de novo)", async () => {
    render(<PortalRhScreen />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Lembrar depois" }),
    );
    expect(
      screen.queryByRole("region", { name: /Seu mural está pronto/ }),
    ).toBeNull();
    expect(window.localStorage.getItem(CHAVE_PRIMEIROS_PASSOS)).toBe("oculto");
    fireEvent.click(
      screen.getByRole("button", { name: "Mostrar os primeiros passos" }),
    );
    expect(
      screen.getByRole("region", { name: /Seu mural está pronto/ }),
    ).toBeInTheDocument();
  });

  it("aprovações com contador nas abas", async () => {
    render(<PortalRhScreen />);
    const alteracoes = await screen.findByRole("tab", {
      name: /Alterações de dados/,
    });
    await waitFor(() =>
      expect(within(alteracoes).getByLabelText("1 pendente")).toHaveTextContent(
        "1",
      ),
    );
    expect(
      within(
        screen.getByRole("tab", { name: /Pedidos do Portal/ }),
      ).getByLabelText("3 pendentes"),
    ).toBeInTheDocument();
  });
});

describe("T224 — gaveta Quem ainda não está no Portal", () => {
  it("linhas limpas, estado em texto, filtros e o lote que reenvia", async () => {
    api.enviarConvites.mockResolvedValue({
      enviados: 2,
      resultados: [
        { colaboradorId: "a", resultado: "enviado" },
        { colaboradorId: "b", resultado: "enviado" },
        { colaboradorId: "c", resultado: "recente" },
      ],
    });
    render(<PortalRhScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver todos" }));
    const gaveta = await screen.findByRole("dialog", {
      name: "Quem ainda não está no Portal",
    });
    expect(gaveta).toHaveTextContent("4 pessoas ainda não criaram a conta");
    // Organização da referência: avião no cabeçalho; filtros logo abaixo,
    // em pílulas de texto, nesta ordem.
    expect(gaveta.querySelector(".portal-rh-gaveta__icone svg")).not.toBeNull();
    const filtros = gaveta.querySelector(".portal-rh-gaveta__filtros")!;
    expect(
      [...filtros.querySelectorAll("button")].map((b) => b.textContent),
    ).toEqual([
      "Todos · 4",
      "Não convidados · 2",
      "Convite enviado · 1",
      "Sem e-mail · 1",
    ]);
    expect(filtros.querySelector("[aria-pressed='true']")).toHaveClass(
      "portal-rh-gaveta__filtro",
    );
    // Sem caixa, sem busca, sem paginação, sem botões por linha.
    expect(within(gaveta).queryByRole("checkbox")).toBeNull();
    expect(within(gaveta).queryByRole("searchbox")).toBeNull();
    const linhas = within(gaveta).getAllByRole("link");
    expect(linhas.map((l) => l.textContent)).toEqual([
      "ASAna SintéticaAnalista · OperaçõesAinda sem convite",
      "BSBruno SintéticoAnalista · OperaçõesAinda sem convite",
      "CSCarla SintéticaAnalista · OperaçõesConvite enviado em 01/12",
      "DSDavi SintéticoNão informadoSem e-mail no cadastro",
    ]);
    expect(linhas[0]).toHaveAttribute(
      "href",
      "#/pessoas/colaboradores/a/dados",
    );
    for (const [nome, n] of [
      ["Todos", 4],
      ["Não convidados", 2],
      ["Convite enviado", 1],
      ["Sem e-mail", 1],
    ] as const) {
      expect(
        within(gaveta).getByRole("button", { name: `${nome} · ${n}` }),
      ).toBeInTheDocument();
    }
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Convite enviado · 1" }),
    );
    expect(within(gaveta).getAllByRole("link")).toHaveLength(1);
    expect(gaveta).toHaveTextContent(
      "A pessoa sem e-mail fica de fora do envio.",
    );
    // F-14 — avatar com tom por pessoa.
    expect(
      within(gaveta)
        .getAllByRole("link")[0]!
        .querySelector("[class*='portal-rh__avatar--tom-']"),
    ).not.toBeNull();
    // O mesmo N em qualquer filtro: todos com e-mail e sem conta.
    fireEvent.click(
      within(gaveta).getByRole("button", { name: "Convidar 3 pessoas" }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Enviar 3 convites?",
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Enviar 3 convites" }),
    );
    await waitFor(() =>
      expect(api.enviarConvites).toHaveBeenCalledWith(["a", "b", "c"]),
    );
    const aviso = await screen.findByRole("status");
    expect(aviso).toHaveTextContent(
      "2 convites enviados. 1 pessoa recebeu o convite há menos de 5 minutos e fica para depois.",
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(aviso).toHaveClass("aviso-flutuante");
  });
});

describe("T224 — Convidar o time para o Portal", () => {
  it("Como funciona abre a página; números, cobertura, passos e regras", async () => {
    render(comTrilha(<PortalRhScreen />));
    expect(await screen.findByTestId("trilha")).toHaveTextContent("(nenhuma)");
    fireEvent.click(await screen.findByRole("link", { name: "Como funciona" }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Convidar o time para o Portal",
      }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#/portal-do-colaborador/convidar");
    // F-03 — a trilha fica só na barra do topo ("Portal / Convidar o time").
    expect(screen.queryByRole("navigation", { name: "Trilha" })).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("trilha")).toHaveTextContent("Convidar o time"),
    );
    expect(document.title).toBe("Convidar o time para o Portal · Evolli");
    const numeros = screen.getByRole("list", { name: "Números do Portal" });
    expect(numeros).toHaveTextContent(
      "Colaboradores ativos6Base para o convite",
    );
    expect(numeros).toHaveTextContent("Com e-mail2Mais 1 já convidado");
    expect(numeros).toHaveTextContent("Sem e-mail1Precisa de cadastro antes");
    expect(numeros).toHaveTextContent("No Portal1Já criou a conta");
    expect(
      screen.getByRole("heading", {
        name: "83% do time já tem e-mail cadastrado",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("5 com e-mail")).toBeInTheDocument();
    for (let i = 1; i <= 4; i += 1) {
      expect(screen.getByText(`Passo ${i}`)).toBeInTheDocument();
    }
    for (const regra of [
      "O link vale 7 dias",
      "E-mail é obrigatório",
      "Dá para reenviar",
    ]) {
      expect(screen.getByText(regra)).toBeInTheDocument();
    }
    expect(
      screen.getByRole("heading", {
        name: "Tudo pronto para convidar 2 pessoas",
      }),
    ).toBeInTheDocument();
    // Sem lista de pessoas nesta página.
    expect(screen.queryByText("Ana Sintética")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Agora não" }));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Boas-vindas ao mural/,
      }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("#/portal-do-colaborador");
    expect(screen.getByTestId("trilha")).toHaveTextContent("(nenhuma)");
  });

  it("o endereço abre direto a página e voltar do navegador troca de página", async () => {
    window.history.replaceState(null, "", "/#/portal-do-colaborador/convidar");
    render(<PortalRhScreen />);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Convidar o time para o Portal",
      }),
    ).toBeInTheDocument();
    window.history.replaceState(null, "", "/#/portal-do-colaborador");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Boas-vindas ao mural/,
      }),
    ).toBeInTheDocument();
  });

  it("F-05 — trocar de página pelo endereço fecha a gaveta e volta ao topo", async () => {
    const rolar = vi.fn();
    window.scrollTo = rolar as unknown as typeof window.scrollTo;
    render(<PortalRhScreen />);
    fireEvent.click(await screen.findByRole("button", { name: "Ver todos" }));
    await screen.findByRole("dialog", {
      name: "Quem ainda não está no Portal",
    });
    window.history.replaceState(null, "", "/#/portal-do-colaborador/convidar");
    fireEvent(window, new HashChangeEvent("hashchange"));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: "Quem ainda não está no Portal",
        }),
      ).toBeNull(),
    );
    expect(rolar).toHaveBeenCalled();
  });

  it("prazo do convite, com plural", () => {
    const agora = new Date("2026-12-02T12:00:00.000Z");
    expect(prazoDoConvite("2026-12-08T12:00:00.000Z", agora)).toBe(
      "expira em 6 dias",
    );
    expect(prazoDoConvite("2026-12-03T12:00:00.000Z", agora)).toBe(
      "expira em 1 dia",
    );
    expect(prazoDoConvite("2026-12-01T12:00:00.000Z", agora)).toBe("vencido");
  });

  it("prévia do e-mail num iframe isolado", async () => {
    api.previaDoConvite.mockResolvedValue({
      assunto: "Assunto sintético",
      para: null,
      html: "<p>oi</p>",
    });
    window.history.replaceState(null, "", "/#/portal-do-colaborador/convidar");
    render(<PortalRhScreen />);
    fireEvent.click(
      (
        await screen.findAllByRole("button", { name: "Ver prévia do e-mail" })
      )[0]!,
    );
    const janela = await screen.findByRole("dialog");
    const quadro = await within(janela).findByTitle("E-mail do convite");
    expect(quadro).toHaveAttribute("sandbox", "");
    expect(
      within(janela).getAllByText("Assunto sintético").length,
    ).toBeGreaterThan(0);
  });
});

describe("T224 — aprovações no Portal do RH", () => {
  it("alterações de dados: aprovar e recusar (motivo obrigatório)", async () => {
    render(<PortalRhScreen />);
    const cartao = await screen.findByRole("article", {
      name: "Ana Sintética",
    });
    const tabela = within(cartao).getByRole("table");
    expect(tabela).toHaveTextContent("CEP01001-00020040-002");
    expect(tabela).toHaveTextContent("Gênero—Feminino");
    fireEvent.click(within(cartao).getByRole("button", { name: "Recusar" }));
    const janela = await screen.findByRole("dialog", {
      name: /Recusar a alteração/,
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Recusar alteração" }),
    );
    expect(await within(janela).findByRole("alert")).toHaveTextContent(
      "Diga o motivo",
    );
    expect(api.recusarAlteracao).not.toHaveBeenCalled();
    fireEvent.change(within(janela).getByLabelText(/Motivo/), {
      target: { value: "Envie o comprovante." },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Recusar alteração" }),
    );
    await waitFor(() =>
      expect(api.recusarAlteracao).toHaveBeenCalledWith(
        "alt1",
        "Envie o comprovante.",
      ),
    );
    expect(
      (await screen.findByText("Alteração de Ana Sintética recusada.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });

  it("aprovar grava e avisa", async () => {
    render(<PortalRhScreen />);
    const cartao = await screen.findByRole("article", {
      name: "Ana Sintética",
    });
    fireEvent.click(within(cartao).getByRole("button", { name: "Aprovar" }));
    await waitFor(() =>
      expect(api.aprovarAlteracao).toHaveBeenCalledWith("alt1"),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (
        await screen.findByText(
          "Alteração de Ana Sintética aprovada e gravada no cadastro.",
        )
      ).closest(".aviso-flutuante"),
    ).not.toBeNull();
  });

  it("pedidos do Portal: conteúdo legível, aprovar e recusar com motivo", async () => {
    const conta = {
      id: "p1",
      tipo: "conta_bancaria" as const,
      situacao: "pendente" as const,
      conteudo: {
        banco: "Banco Sintético",
        tipo: "corrente",
        agencia: "0001",
        conta: "12345-6",
        pix: null,
        principal: true,
      },
      colaborador: { id: "c1", nome: "Ana Sintética" },
      documentoId: null,
      pedidoEm: "2026-12-01T12:00:00.000Z",
      decididoEm: null,
      motivoRecusa: null,
    };
    const troca = {
      ...conta,
      id: "p2",
      tipo: "troca_escala" as const,
      situacao: "aguardando_gestor" as const,
      conteudo: {
        tipo: "folga",
        dia: "2026-12-10",
        diaDesejado: null,
        mensagem: "Consulta sintética",
      },
    };
    api.listarPedidosDoPortal.mockResolvedValue({
      itens: [conta, troca],
      pendentes: 2,
    });
    api.aprovarPedidoDoPortal.mockResolvedValue({
      ...conta,
      situacao: "aprovada",
    });
    api.recusarPedidoDoPortal.mockResolvedValue({
      ...troca,
      situacao: "recusada",
    });
    render(<PortalRhScreen />);
    fireEvent.click(
      await screen.findByRole("tab", { name: /Pedidos do Portal/ }),
    );
    const cartao = await screen.findByRole("article", {
      name: "Conta bancária · Ana Sintética",
    });
    expect(cartao).toHaveTextContent("Banco Sintético");
    expect(cartao).toHaveTextContent("Corrente");
    expect(
      screen.getByRole("button", { name: "Pendentes · 2" }),
    ).toBeInTheDocument();
    const outro = screen.getByRole("article", {
      name: "Troca na escala · Ana Sintética",
    });
    expect(outro).toHaveTextContent("Troca de folga");
    expect(outro).toHaveTextContent("10/12/2026");
    expect(outro).toHaveTextContent("Aguardando o gestor");
    fireEvent.click(within(cartao).getByRole("button", { name: "Aprovar" }));
    await waitFor(() =>
      expect(api.aprovarPedidoDoPortal).toHaveBeenCalledWith("p1"),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (
        await screen.findByText(
          "Pedido de conta bancária de Ana Sintética aprovado e gravado no cadastro.",
        )
      ).closest(".aviso-flutuante"),
    ).not.toBeNull();
    fireEvent.click(within(outro).getByRole("button", { name: "Recusar" }));
    const janela = await screen.findByRole("dialog");
    fireEvent.click(
      within(janela).getByRole("button", { name: "Recusar pedido" }),
    );
    expect(within(janela).getByRole("alert")).toHaveTextContent(
      "Diga o motivo",
    );
    fireEvent.change(within(janela).getByLabelText(/Motivo/), {
      target: { value: "Sem cobertura no dia." },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Recusar pedido" }),
    );
    await waitFor(() =>
      expect(api.recusarPedidoDoPortal).toHaveBeenCalledWith(
        "p2",
        "Sem cobertura no dia.",
      ),
    );
    expect(
      (await screen.findByText("Pedido de Ana Sintética recusado.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });
});
