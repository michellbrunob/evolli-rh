/**
 * T205 — tela do Dashboard (D-1 a D-12): o que se prova aqui é a tela —
 * leituras, números, unidades, frase, atalhos, série, teto, estados, foco e
 * anúncios. Rota, histórico, aterrissagem e papéis no shell estão em
 * `App.dashboard.test.tsx` e `AutenticacaoApp.test.tsx`.
 *
 * T207 — as cinco abas (V-3), os cards sem dado (V-2), "Como calculamos"
 * (V-5) e a nova Visão Geral (V-1). As garantias da T205 continuam aqui,
 * reescritas sobre a estrutura nova: nenhuma foi removida.
 */
import { readFileSync } from "node:fs";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import { it } from "../../test/itAssentado";
import {
  listarColaboradores,
  type ColaboradorListadoApi,
  type ContadoresColaboradoresApi,
  type ListagemColaboradoresApi,
  type ListarColaboradoresQuery,
} from "../../api/colaboradoresClient";
import {
  listarMovimentacoes,
  type ListarMovimentacoesQuery,
  type MovimentacaoApi,
  type ResultadoPaginado,
  type TipoMovimentacao,
} from "../../api/movimentacaoClient";
import {
  ESTADO_INICIAL_DA_LISTAGEM,
  rotaDaListagem,
} from "../../app/rotasDoShell";
import type { CustoDaFolhaApi } from "../../api/indicadoresDoDashboardClient";
import { MENSAGEM_EXPORTACAO_NAO_REGISTRADA } from "../../api/exportacoesClient";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../test/registroDeExportacao";
import {
  DashboardScreen,
  LIMITE_DA_SERIE,
  LIMITE_DA_SERIE_TEXTO,
} from "./DashboardScreen";
import {
  LARGURA_UTIL_MINIMA_DO_PAINEL,
  posicaoDoPainel,
} from "./GraficoMensal";

vi.mock("../../api/colaboradoresClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../api/colaboradoresClient")
  >("../../api/colaboradoresClient");
  return { ...actual, listarColaboradores: vi.fn() };
});

vi.mock("../../api/movimentacaoClient", async () => {
  const actual = await vi.importActual<
    typeof import("../../api/movimentacaoClient")
  >("../../api/movimentacaoClient");
  return { ...actual, listarMovimentacoes: vi.fn() };
});

/** 9 de novembro de 2026, meio-dia (relógio do navegador). */
const AGORA = new Date(2026, 10, 9, 12, 0, 0);
const EMPRESA = { nome: "Empresa Sintética Alfa" };

function contadores(
  parcial: Partial<ContadoresColaboradoresApi> = {},
): ContadoresColaboradoresApi {
  return {
    ativos: 12,
    inativos: 3,
    emAdmissao: 2,
    desligados: 3,
    total: 17,
    ativosPorTipo: {
      clt: 9,
      estagio: 3,
      aprendiz: 0,
      pj: 0,
      temporario: 0,
      outro_controlado: 0,
      part_time: 0,
      freelancer: 0,
      trainee: 0,
    },
    ...parcial,
  };
}

function listagem(c: ContadoresColaboradoresApi): ListagemColaboradoresApi {
  return {
    itens: [],
    pagina: 1,
    tamanhoPagina: 1,
    total: c.total,
    contadores: c,
  };
}

/**
 * T207 — o mesmo endpoint serve duas leituras: os contadores (uma página
 * mínima) e as pessoas ativas de hoje (`grupo: "ativos"`, de 100 em 100).
 * Cada uma tem o seu "servidor", para que as garantias da T205 sobre os
 * contadores continuem medidas só nos contadores.
 */
const servidorDosContadores =
  vi.fn<(q?: ListarColaboradoresQuery) => Promise<ListagemColaboradoresApi>>();
const servidorDosAtivos =
  vi.fn<(q?: ListarColaboradoresQuery) => Promise<ListagemColaboradoresApi>>();

function ativo(
  id: string,
  dataAdmissao: string,
  departamento: string | null,
): ColaboradorListadoApi {
  return {
    id,
    nome: `Pessoa sintética ${id}`,
    situacao: "ativo",
    criadoEm: "2026-01-01T00:00:00.000Z",
    atualizadoEm: "2026-01-01T00:00:00.000Z",
    vinculos: [
      {
        id: `v-${id}`,
        empresaId: "empresa-sintetica",
        matricula: null,
        tipo: "clt",
        situacao: "ativo",
        dataAdmissao,
        dataDesligamento: null,
        lotacaoVigente: departamento
          ? {
              cargo: null,
              departamento: {
                id: `d-${departamento}`,
                codigo: departamento.slice(0, 3).toUpperCase(),
                nome: departamento,
              },
            }
          : null,
        vigenciasDeJornada: [],
      },
    ],
  };
}

/**
 * Time sintético de hoje (9/11/2026): 5 em Operações há 18 meses, 3 em
 * Vendas há 6, 1 em Jurídico há 10 anos (departamento pequeno) e 1 sem
 * lotação vigente há 1 mês.
 */
const TIME_PADRAO = () => [
  ...Array.from({ length: 5 }, (_, i) =>
    ativo(`op-${i}`, "2025-05-09", "Operações"),
  ),
  ...Array.from({ length: 3 }, (_, i) =>
    ativo(`ve-${i}`, "2026-05-09", "Vendas"),
  ),
  ativo("ju-0", "2016-11-09", "Jurídico"),
  ativo("sem-0", "2026-10-09", null),
];

/** Pessoas ativas do "servidor", de 100 em 100. */
function servidorDeAtivos(todas: ColaboradorListadoApi[]) {
  servidorDosAtivos.mockImplementation(async (q = {}) => {
    const tamanho = q.tamanhoPagina ?? 20;
    const pagina = q.pagina ?? 1;
    return {
      itens: todas.slice((pagina - 1) * tamanho, pagina * tamanho),
      pagina,
      tamanhoPagina: tamanho,
      total: todas.length,
      contadores: contadores(),
    };
  });
}

let n = 0;
function mov(tipo: TipoMovimentacao, vigenciaInicio: string): MovimentacaoApi {
  n += 1;
  return {
    id: `m-${n}`,
    vinculoId: `v-${n}`,
    empresaId: "empresa-sintetica",
    tipo,
    status: "efetivada",
    motivoCodigo: "admissao_inicial",
    registradaEm: "2026-01-01T00:00:00.000Z",
    solicitanteUserId: "u-1",
    vigenciaInicio,
    efetivadaEm: "2026-01-01T00:00:00.000Z",
    executorUserId: "u-1",
    retificaId: null,
    destinoUnidadeOrganizacionalId: null,
    destinoDepartamentoId: null,
    destinoAreaId: null,
    destinoEquipeId: null,
    destinoCargoId: null,
    destinoCentroCustoId: null,
    criadoEm: "2026-01-01T00:00:00.000Z",
    atualizadoEm: "2026-01-01T00:00:00.000Z",
  } as MovimentacaoApi;
}

/** Movimentações do "servidor", já em ordem decrescente de vigência. */
function servidorDeMovimentacoes(todas: MovimentacaoApi[]) {
  vi.mocked(listarMovimentacoes).mockImplementation(
    async (q: ListarMovimentacoesQuery = {}) => {
      const doTipo = todas
        .filter((m) => m.tipo === q.tipo && m.status === q.status)
        .sort((a, b) => (a.vigenciaInicio < b.vigenciaInicio ? 1 : -1));
      const tamanho = q.tamanhoPagina ?? 20;
      const pagina = q.pagina ?? 1;
      return {
        itens: doTipo.slice((pagina - 1) * tamanho, pagina * tamanho),
        pagina,
        tamanhoPagina: tamanho,
        total: doTipo.length,
      };
    },
  );
}

const MOVIMENTACOES_PADRAO = () => [
  mov("admissao", "2026-01-10"),
  mov("admissao", "2026-01-20"),
  mov("admissao", "2026-03-05"),
  mov("admissao", "2026-11-09"),
  mov("admissao", "2026-11-10"), // amanhã: fora
  mov("admissao", "2025-12-30"), // ano anterior: fora
  mov("desligamento", "2026-03-31"),
];

function adiada<T>() {
  let resolver!: (v: T) => void;
  let recusar!: (e: unknown) => void;
  const promessa = new Promise<T>((ok, falha) => {
    resolver = ok;
    recusar = falha;
  });
  return { promessa, resolver, recusar };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  n = 0;
  servidorDosContadores.mockReset();
  servidorDosAtivos.mockReset();
  vi.mocked(listarColaboradores).mockImplementation((q = {}) =>
    q.grupo === "ativos" ? servidorDosAtivos(q) : servidorDosContadores(q),
  );
  servidorDosContadores.mockResolvedValue(listagem(contadores()));
  servidorDeAtivos(TIME_PADRAO());
  servidorDeMovimentacoes(MOVIMENTACOES_PADRAO());
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Deixa terminar, dentro de `act`, as leituras que o teste não esperou (as
 * que não ficaram pendentes de propósito) — nenhum desenho fora de `act`.
 */
async function assentar() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

function Tela(props: Partial<Parameters<typeof DashboardScreen>[0]> = {}) {
  return (
    <DashboardScreen
      ano={2026}
      empresaAtiva={EMPRESA}
      onTrocarAno={() => {}}
      onAbrirListagem={() => {}}
      {...props}
    />
  );
}

/** Espera a primeira leitura terminar. */
async function lido() {
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent(/lido em/),
  );
}

const bloco = (nome: RegExp | string) =>
  screen.getByRole("region", { name: nome });
const indicador = (nome: string) => screen.getByRole("article", { name: nome });
const SERIE = "Quadro de colaboradores";
/** T207 — o grupo neutro da Distribuição do time. */
const GRUPO_NEUTRO_DO_TESTE = "Outros (agrupados por privacidade)";
/** T207 — o quadro na vista de tabela (gráfico é a vista padrão). */
const EM_TABELA = { quadro: "tabela" } as const;
/** "—" à vista e "indisponível" ao leitor: o texto da célula sem fonte. */
const SEM_FONTE = "—indisponível";

function textosDoStatus(status: HTMLElement) {
  const textos: string[] = [];
  const observador = new MutationObserver(() =>
    textos.push(status.textContent ?? ""),
  );
  observador.observe(status, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  return { textos, parar: () => observador.disconnect() };
}

describe("T205 — sem empresa ativa (D-6)", () => {
  it("orienta a escolher a empresa e não consulta nada", async () => {
    render(<Tela empresaAtiva={null} />);
    expect(
      screen.getByText(
        "Escolha uma empresa ativa no menu para ver o Dashboard.",
      ),
    ).toBeVisible();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(listarColaboradores).not.toHaveBeenCalled();
    expect(listarMovimentacoes).not.toHaveBeenCalled();
    // Nenhum controle sem dado por trás.
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

describe("T205 — leitura e resumo (E-2)", () => {
  it("lê os contadores (uma página mínima) e as movimentações efetivadas de cada tipo", async () => {
    render(<Tela />);
    await lido();
    expect(servidorDosContadores).toHaveBeenCalledTimes(1);
    expect(servidorDosContadores).toHaveBeenCalledWith({ tamanhoPagina: 1 });
    // T207 — e as pessoas ativas de hoje, uma página de 100 (são 10).
    expect(servidorDosAtivos).toHaveBeenCalledTimes(1);
    expect(servidorDosAtivos).toHaveBeenCalledWith({
      grupo: "ativos",
      pagina: 1,
      tamanhoPagina: 100,
    });
    const consultas = vi.mocked(listarMovimentacoes).mock.calls.map(([q]) => q);
    expect(consultas).toEqual(
      expect.arrayContaining([
        {
          tipo: "admissao",
          status: "efetivada",
          pagina: 1,
          tamanhoPagina: 100,
        },
        {
          tipo: "desligamento",
          status: "efetivada",
          pagina: 1,
          tamanhoPagina: 100,
        },
      ]),
    );
  });

  it("pessoas hoje × vínculos no ano, até hoje; diferença e frase com os mesmos números", async () => {
    render(<Tela />);
    await lido();
    const ativos = indicador("Colaboradores ativos");
    expect(ativos).toHaveTextContent("12 pessoas");
    // T214 — o saldo do período num selo e, ao lado, a minilinha decorativa.
    expect(ativos).toHaveTextContent("+3 no ano (saldo de vínculos)");
    expect(
      ativos.querySelector(".dashboard__variacao--alta"),
    ).toHaveTextContent("+3");
    expect(ativos.querySelector("svg.dashboard__minilinha")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    const hoje = bloco("Pessoas hoje");
    const situacao = (rotulo: RegExp) =>
      within(hoje).getByText(rotulo).closest("a, div") as HTMLElement;
    expect(situacao(/^Ativas$/)).toHaveTextContent("12");
    expect(situacao(/^Em admissão$/)).toHaveTextContent("2");
    expect(situacao(/^Desligadas$/)).toHaveTextContent("3");
    expect(situacao(/^Inativas/)).toHaveTextContent(
      "Inativasem admissão ou desligadas3",
    );
    const totais =
      bloco(SERIE).querySelector<HTMLElement>(".dashboard__totais")!;
    const total = (rotulo: string) =>
      within(totais).getByText(rotulo).closest("li") as HTMLElement;
    expect(total("Entradas")).toHaveTextContent("4");
    expect(total("Saídas")).toHaveTextContent("1");
    expect(total("Saldo")).toHaveTextContent("+3");
    const frase = bloco("Resumo do time").querySelector(".dashboard__frase")!;
    expect(frase).toHaveTextContent(
      "Seu time tem 12 pessoas ativas hoje e 2 em admissão. Em 2026, até hoje, entraram 4 e saiu 1.",
    );
    expect(
      [...frase.querySelectorAll("strong")].map((s) => s.textContent),
    ).toEqual(["12 pessoas ativas", "2 em admissão", "entraram 4", "saiu 1"]);
  });

  it("zero é zero; sem pessoas nem movimentações, frases próprias e nada de gráfico", async () => {
    servidorDosContadores.mockResolvedValue(
      listagem(
        contadores({
          ativos: 0,
          emAdmissao: 0,
          ativosPorTipo: {
            clt: 0,
            estagio: 0,
            aprendiz: 0,
            pj: 0,
            temporario: 0,
            outro_controlado: 0,
            part_time: 0,
            freelancer: 0,
            trainee: 0,
          },
        }),
      ),
    );
    servidorDeMovimentacoes([]);
    render(<Tela />);
    await lido();
    expect(indicador("Colaboradores ativos")).toHaveTextContent("0 pessoas");
    expect(
      within(bloco("Pessoas ativas por tipo de vínculo")).getByText(
        "Nenhuma pessoa ativa hoje.",
      ),
    ).toBeVisible();
    const serie = bloco(SERIE);
    expect(
      within(serie.querySelector<HTMLElement>(".dashboard__totais")!)
        .getByText("Saldo")
        .closest("li"),
    ).toHaveTextContent("0");
    expect(
      within(serie).getByText(
        "Nenhuma entrada ou saída efetivada em 2026, até hoje.",
      ),
    ).toBeVisible();
    expect(within(serie).queryByRole("table")).toBeNull();
  });
});

describe("T205 — atalhos (D-5)", () => {
  it("ativos, em admissão, desligadas e cada tipo abrem a listagem filtrada; admissões e desligamentos não são links", async () => {
    const onAbrirListagem = vi.fn();
    render(<Tela onAbrirListagem={onAbrirListagem} />);
    await lido();
    const ativosEstado = { ...ESTADO_INICIAL_DA_LISTAGEM, aba: "ativos" };
    // T214 — o card principal não tem link; a listagem de ativas abre por
    // "Pessoas hoje".
    expect(
      within(indicador("Colaboradores ativos")).queryByRole("link"),
    ).toBeNull();

    const hoje = bloco("Pessoas hoje");
    const ativas = within(hoje).getByRole("link", { name: /^Ativas/ });
    expect(ativas).toHaveAttribute(
      "href",
      rotaDaListagem(ativosEstado as never),
    );
    fireEvent.click(ativas);
    expect(onAbrirListagem).toHaveBeenLastCalledWith(ativosEstado);
    fireEvent.click(within(hoje).getByRole("link", { name: /^Em admissão/ }));
    expect(onAbrirListagem).toHaveBeenLastCalledWith({
      ...ESTADO_INICIAL_DA_LISTAGEM,
      aba: "em-admissao",
    });
    fireEvent.click(within(hoje).getByRole("link", { name: /^Desligadas/ }));
    expect(onAbrirListagem).toHaveBeenLastCalledWith({
      ...ESTADO_INICIAL_DA_LISTAGEM,
      aba: "desligados",
    });
    // "Inativas" não tem aba própria na listagem: não é link.
    expect(within(hoje).queryByRole("link", { name: /^Inativas/ })).toBeNull();

    const tipos = bloco("Pessoas ativas por tipo de vínculo");
    const links = within(tipos).getAllByRole("link");
    // Só os tipos com alguém: CLT e Estágio.
    expect(links.map((l) => l.textContent)).toEqual([
      "CLT: 9 pessoas (75%)",
      "Estágio: 3 pessoas (25%)",
    ]);
    fireEvent.click(links[1]!);
    expect(onAbrirListagem).toHaveBeenLastCalledWith({
      ...ESTADO_INICIAL_DA_LISTAGEM,
      aba: "ativos",
      filtros: { ...ESTADO_INICIAL_DA_LISTAGEM.filtros, tipos: ["estagio"] },
    });
    expect(links[1]).toHaveAttribute(
      "href",
      rotaDaListagem({
        ...ESTADO_INICIAL_DA_LISTAGEM,
        aba: "ativos",
        filtros: { ...ESTADO_INICIAL_DA_LISTAGEM.filtros, tipos: ["estagio"] },
      }),
    );

    expect(within(bloco(SERIE)).queryByRole("link")).toBeNull();
  });

  it("clique com modificador (nova aba) não é interceptado", async () => {
    const onAbrirListagem = vi.fn();
    render(<Tela onAbrirListagem={onAbrirListagem} />);
    await lido();
    fireEvent.click(
      within(bloco("Pessoas hoje")).getByRole("link", { name: /^Ativas/ }),
      { ctrlKey: true },
    );
    expect(onAbrirListagem).not.toHaveBeenCalled();
  });
});

describe("T205 — série mensal (E-4)", () => {
  it("tabela: meses do ano até o atual, entradas, saídas e total; ativos no fim e turnover sem fonte", async () => {
    render(<Tela vistas={EM_TABELA} />);
    await lido();
    const serie = bloco(SERIE);
    const tabela = within(serie).getByRole("table", {
      name: "Quadro de colaboradores por mês, em 2026, até hoje",
    });
    const linhas = within(tabela)
      .getAllByRole("row")
      .map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));
    expect(linhas[0]).toEqual([
      "Mês",
      "Ativos no fim",
      "Entradas",
      "Saídas",
      "Turnover",
    ]);
    // Janeiro a novembro (até hoje), mais o total.
    expect(linhas.slice(1, -1).map((l) => l[0])).toEqual([
      "Janeiro",
      "Fevereiro",
      "Março",
      "Abril",
      "Maio",
      "Junho",
      "Julho",
      "Agosto",
      "Setembro",
      "Outubro",
      "Novembro",
    ]);
    expect(linhas[1]).toEqual(["Janeiro", SEM_FONTE, "2", "0", SEM_FONTE]);
    expect(linhas[3]).toEqual(["Março", SEM_FONTE, "1", "1", SEM_FONTE]);
    expect(linhas[11]).toEqual(["Novembro", SEM_FONTE, "1", "0", SEM_FONTE]);
    expect(linhas.at(-1)).toEqual(["Total", SEM_FONTE, "4", "1", SEM_FONTE]);
    // Sem fonte nunca vira zero nem porcentagem.
    expect(tabela.textContent).not.toMatch(/%/);
    // Na vista de tabela, nenhum gráfico.
    expect(within(serie).queryByRole("group", { name: /por mês/ })).toBeNull();
  });

  it("gráfico: um botão por mês até hoje; barras ocultas ao leitor; nenhuma tabela", async () => {
    render(<Tela />);
    await lido();
    const serie = bloco(SERIE);
    const meses = within(serie).getByRole("group", { name: /por mês/ });
    expect(within(meses).getAllByRole("button")).toHaveLength(11);
    for (const barras of serie.querySelectorAll(".dashboard__barras")) {
      expect(barras).toHaveAttribute("aria-hidden", "true");
    }
    expect(within(serie).queryByRole("table")).toBeNull();
  });

  it("ano passado: os doze meses, sem 'até hoje'", async () => {
    servidorDeMovimentacoes([
      mov("admissao", "2025-12-31"),
      mov("desligamento", "2025-02-01"),
    ]);
    render(<Tela ano={2025} vistas={EM_TABELA} />);
    await lido();
    const tabela = screen.getByRole("table", {
      name: "Quadro de colaboradores por mês, em 2025",
    });
    expect(within(tabela).getAllByRole("row")).toHaveLength(1 + 12 + 1);
    expect(indicador("Colaboradores ativos")).toHaveTextContent("em 2025");
    expect(indicador("Colaboradores ativos")).not.toHaveTextContent("no ano");
    expect(bloco("Resumo do time")).not.toHaveTextContent("até hoje");
  });

  it("teto excedido: nenhum número de admissões ou desligamentos, aviso claro e anúncio", async () => {
    vi.mocked(listarMovimentacoes).mockImplementation(async (q = {}) => ({
      itens: Array.from({ length: 100 }, () =>
        mov(q.tipo as TipoMovimentacao, "2026-06-01"),
      ),
      pagina: q.pagina ?? 1,
      tamanhoPagina: 100,
      total: 9999,
    }));
    render(<Tela />);
    await lido();
    expect(screen.getByRole("status")).toHaveTextContent(
      "passa do limite desta visão",
    );
    // A frase fica só com as pessoas de hoje: nada de entradas ou saídas.
    expect(
      bloco("Resumo do time").querySelector(".dashboard__frase"),
    ).not.toHaveTextContent(/entr|saiu|saíram/);
    const serie = bloco(SERIE);
    expect(serie.querySelector(".dashboard__totais")).toBeNull();
    // Sem números, sem menu de ações (nada a trocar nem a exportar).
    expect(within(serie).queryByRole("button", { name: /^Ações/ })).toBeNull();
    expect(serie).toHaveTextContent(
      "Admissões e desligamentos: mais de 2.000 vínculos efetivados em 2026, até hoje, o limite desta visão. Os números não são exibidos para não mostrar um total incompleto.",
    );
    expect(within(serie).queryByRole("table")).toBeNull();
    // Sem saldo do ano no card; os totais de pessoas (outra fonte) continuam.
    expect(indicador("Colaboradores ativos")).not.toHaveTextContent(/no ano/);
    expect(indicador("Colaboradores ativos")).toHaveTextContent(
      "com vínculo ativo hoje",
    );
    expect(indicador("Colaboradores ativos")).toHaveTextContent("12 pessoas");
  });
});

describe("T205 — falhas e nova tentativa", () => {
  it("nova tentativa dos totais, troca de aba antes da resposta: o foco não pula para um título depois", async () => {
    servidorDosContadores.mockRejectedValueOnce(new Error("rede"));
    const { rerender } = render(<Tela aba="visao-geral" />);
    await lido();
    const pendente = adiada<ListagemColaboradoresApi>();
    servidorDosContadores.mockReturnValueOnce(pendente.promessa);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Tentar de novo os totais de pessoas",
      }),
    );
    rerender(<Tela aba="movimentacao" />);
    await act(async () => {
      pendente.resolver(listagem(contadores()));
    });
    const atualizar = screen.getByRole("button", { name: "Atualizar" });
    act(() => atualizar.focus());
    // A aba Pessoas tem o título que a nova tentativa pediria (mesmo id).
    rerender(<Tela aba="pessoas" />);
    await assentar();
    expect(atualizar).toHaveFocus();
    rerender(<Tela aba="visao-geral" />);
    await assentar();
    expect(atualizar).toHaveFocus();
  });

  it("nova tentativa dos totais e troca direta para Pessoas (que tem o mesmo título): o foco não é levado", async () => {
    servidorDosContadores.mockRejectedValueOnce(new Error("rede"));
    const { rerender } = render(<Tela aba="visao-geral" />);
    await lido();
    const pendente = adiada<ListagemColaboradoresApi>();
    servidorDosContadores.mockReturnValueOnce(pendente.promessa);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Tentar de novo os totais de pessoas",
      }),
    );
    rerender(<Tela aba="pessoas" />);
    const atualizar = screen.getByRole("button", { name: "Atualizar" });
    act(() => atualizar.focus());
    await act(async () => {
      pendente.resolver(listagem(contadores()));
    });
    await assentar();
    // O título "Pessoas ativas por tipo de vínculo" existe nesta aba, mas o
    // pedido foi feito na Visão Geral: o foco fica onde a pessoa está.
    expect(atualizar).toHaveFocus();
  });

  it("nova tentativa da série com o alvo ausente na aba atual: o pedido de foco é descartado", async () => {
    vi.mocked(listarMovimentacoes).mockRejectedValueOnce(new Error("rede"));
    const { rerender } = render(<Tela aba="movimentacao" />);
    await lido();
    servidorDeMovimentacoes(MOVIMENTACOES_PADRAO());
    const pendente = adiada<ResultadoPaginado<MovimentacaoApi>>();
    vi.mocked(listarMovimentacoes).mockReturnValueOnce(pendente.promessa);
    fireEvent.click(
      screen.getByRole("button", { name: "Tentar de novo as movimentações" }),
    );
    rerender(<Tela aba="pessoas" />);
    await act(async () => {
      pendente.resolver({ itens: [], pagina: 1, tamanhoPagina: 100, total: 0 });
    });
    const atualizar = screen.getByRole("button", { name: "Atualizar" });
    act(() => atualizar.focus());
    rerender(<Tela aba="movimentacao" />);
    await assentar();
    expect(atualizar).toHaveFocus();
  });

  it("totais de pessoas falham: alerta e nova tentativa no lugar; a série continua; sucesso leva o foco ao Resumo", async () => {
    servidorDosContadores.mockRejectedValueOnce(new Error("rede"));
    render(<Tela />);
    await lido();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os totais de pessoas.",
    );
    expect(indicador("Colaboradores ativos")).not.toHaveTextContent(/\d/);
    expect(
      within(bloco("Pessoas ativas por tipo de vínculo")).queryByRole("link"),
    ).toBeNull();
    expect(within(bloco("Pessoas hoje")).queryByRole("link")).toBeNull();
    expect(bloco(SERIE).querySelector(".dashboard__totais")).toBeVisible();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Tentar de novo os totais de pessoas",
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { level: 2, name: "Resumo do time" }),
      ).toHaveFocus(),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(indicador("Colaboradores ativos")).toHaveTextContent("12 pessoas");
    expect(screen.getByRole("status")).toHaveTextContent(
      /Totais de pessoas lidos em/,
    );
  });

  it("série falha: alerta e nova tentativa; o resumo não mostra admissões nem desligamentos; sucesso leva o foco à série", async () => {
    vi.mocked(listarMovimentacoes).mockRejectedValueOnce(new Error("rede"));
    render(<Tela />);
    await lido();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as movimentações de 2026.",
    );
    expect(
      bloco("Resumo do time").querySelector(".dashboard__frase"),
    ).not.toHaveTextContent(/entr|saiu|saíram/);
    expect(bloco(SERIE).querySelector(".dashboard__totais")).toBeNull();
    servidorDeMovimentacoes(MOVIMENTACOES_PADRAO());
    fireEvent.click(
      screen.getByRole("button", {
        name: "Tentar de novo as movimentações",
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { level: 2, name: SERIE }),
      ).toHaveFocus(),
    );
    expect(
      within(bloco(SERIE)).getByRole("group", { name: /por mês/ }),
    ).toBeVisible();
  });

  it("as três leituras falham: três alertas, nenhum número, nada anunciado como lido", async () => {
    servidorDosContadores.mockRejectedValueOnce(new Error("rede"));
    servidorDosAtivos.mockRejectedValueOnce(new Error("rede"));
    vi.mocked(listarMovimentacoes).mockRejectedValue(new Error("rede"));
    render(<Tela />);
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(3));
    expect(screen.getByRole("status")).toHaveTextContent("");
    expect(document.querySelector(".dashboard__frase")).toBeNull();
  });
});

describe("T205 — período, atualização, atrasos (E-1, E-5)", () => {
  it("T214 — período: botão com o ano e os meses, janela com os anos; escolher entrega o ano ao shell e devolve o foco", async () => {
    // A admissão efetivada mais antiga é de 2023: o filtro vai de 2026 a 2023.
    servidorDeMovimentacoes([
      ...MOVIMENTACOES_PADRAO(),
      mov("admissao", "2023-04-02"),
    ]);
    const onTrocarAno = vi.fn();
    const { rerender } = render(<Tela onTrocarAno={onTrocarAno} />);
    await lido();
    // Sem abrir o filtro, nenhuma leitura dos anos (só as séries do ano).
    const leiturasDosAnos = () =>
      vi
        .mocked(listarMovimentacoes)
        .mock.calls.filter(([q]) => q?.tamanhoPagina === 1);
    expect(leiturasDosAnos()).toHaveLength(0);
    // T214 — um botão com o período; a janela traz os anos.
    const botao = screen.getByRole("button", { name: /^Período consultado/ });
    expect(botao).toHaveTextContent("2026jan a nov · até hoje");
    const janela = document.getElementById(
      botao.getAttribute("aria-controls")!,
    )!;
    expect(janela).toHaveAttribute("role", "dialog");
    expect(janela).toHaveAttribute("aria-label", "Escolher o período");
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(janela).not.toBeVisible();

    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "true");
    expect(janela).toBeVisible();
    expect(janela).toHaveTextContent("Ano");
    // Enquanto busca, só o ano aberto e o aviso; depois, os anos do cadastro.
    expect(janela).toHaveTextContent("Buscando os anos com cadastro…");
    await waitFor(() =>
      expect(janela).not.toHaveTextContent("Buscando os anos"),
    );
    expect(leiturasDosAnos()).toHaveLength(2);
    const anos = within(janela).getAllByRole("button");
    expect(anos.map((a) => a.textContent)).toEqual([
      "2026jan a nov · em andamento",
      "2025ano fechado",
      "2024ano fechado",
      "2023ano fechado",
    ]);
    // O ano escolhido está marcado e recebe o foco ao abrir.
    expect(anos[0]).toHaveAttribute("aria-pressed", "true");
    expect(anos[0]).toHaveFocus();
    expect(janela).toHaveTextContent("2026 · jan a nov (em andamento)");

    // Escolher fecha, devolve o foco ao botão e entrega o ano ao shell.
    fireEvent.click(anos[1]!);
    expect(onTrocarAno).toHaveBeenLastCalledWith(2025);
    expect(janela).not.toBeVisible();
    expect(botao).toHaveFocus();

    // O mesmo ano não pede leitura nova; Escape fecha e devolve o foco.
    onTrocarAno.mockClear();
    fireEvent.click(botao);
    fireEvent.click(within(janela).getAllByRole("button")[0]!);
    expect(onTrocarAno).not.toHaveBeenCalled();
    fireEvent.click(botao);
    fireEvent.keyDown(within(janela).getAllByRole("button")[0]!, {
      key: "Escape",
    });
    expect(janela).not.toBeVisible();
    expect(botao).toHaveFocus();

    // Clique fora fecha.
    fireEvent.click(botao);
    fireEvent.mouseDown(document.body);
    expect(janela).not.toBeVisible();

    rerender(<Tela ano={2025} onTrocarAno={onTrocarAno} />);
    expect(
      screen.getByRole("button", { name: /^Período consultado/ }),
    ).toHaveTextContent("2025jan a dez · ano fechado");
    await assentar();
  });

  it("'Atualizar' relê tudo, ignora clique repetido durante a leitura e anuncia uma vez por leitura", async () => {
    render(<Tela />);
    await lido();
    const status = screen.getByRole("status");
    const visto = textosDoStatus(status);
    const leitura = adiada<ListagemColaboradoresApi>();
    servidorDosContadores.mockReturnValueOnce(leitura.promessa);
    const atualizar = screen.getByRole("button", { name: "Atualizar" });
    fireEvent.click(atualizar);
    const emCurso = screen.getByRole("button", { name: "Atualizando…" });
    expect(emCurso).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(emCurso);
    expect(servidorDosContadores).toHaveBeenCalledTimes(2);
    expect(servidorDosAtivos).toHaveBeenCalledTimes(2);
    // A série do mesmo ano fica na tela durante a releitura.
    expect(
      within(bloco(SERIE)).getByRole("group", { name: /por mês/ }),
    ).toBeVisible();
    await act(async () => {
      leitura.resolver(listagem(contadores({ ativos: 13 })));
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Atualizar" })).toBeVisible(),
    );
    visto.parar();
    expect(visto.textos.filter((t) => /lido em/.test(t))).toHaveLength(1);
    expect(indicador("Colaboradores ativos")).toHaveTextContent("13 pessoas");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toBe(status);
  });

  it("outro ano com a leitura anterior pendente: a resposta atrasada é descartada", async () => {
    const atrasada = adiada<ResultadoPaginado<MovimentacaoApi>>();
    vi.mocked(listarMovimentacoes).mockReturnValueOnce(atrasada.promessa);
    const { rerender } = render(<Tela ano={2026} vistas={EM_TABELA} />);
    rerender(<Tela ano={2025} vistas={EM_TABELA} />);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        /Dashboard de 2025 lido em/,
      ),
    );
    await act(async () => {
      atrasada.resolver({
        itens: Array.from({ length: 5 }, () => mov("admissao", "2026-01-05")),
        pagina: 1,
        tamanhoPagina: 100,
        total: 5,
      });
    });
    const tabela = screen.getByRole("table", { name: /em 2025$/ });
    // Os números são os de 2025: doze meses, 1 admissão (30/12) e nenhum
    // desligamento — não os de 2026 que chegaram atrasados.
    const corpo = within(tabela).getAllByRole("rowgroup")[1]!;
    expect(within(corpo).getAllByRole("row")).toHaveLength(12);
    expect(within(tabela).getAllByRole("row").at(-1)).toHaveTextContent(
      `Total${SEM_FONTE}10${SEM_FONTE}`,
    );
    expect(screen.getByRole("status")).toHaveTextContent(/2025/);
  });

  it("B3 — ao trocar de ano, nenhum desenho mostra os números do ano anterior com o rótulo do ano novo", async () => {
    const { rerender } = render(<Tela ano={2026} />);
    await lido();
    // A leitura de 2025 fica pendente: só o que a tela desenha ao receber
    // o ano novo importa.
    vi.mocked(listarMovimentacoes).mockReturnValue(new Promise(() => {}));
    const tela = document.querySelector<HTMLElement>(".dashboard")!;
    const observador = new MutationObserver(() => {});
    observador.observe(tela, {
      characterData: true,
      characterDataOldValue: true,
      childList: true,
      subtree: true,
    });
    rerender(<Tela ano={2025} />);
    const registros = observador.takeRecords();
    observador.disconnect();
    // Texto existente reescrito para 2025 (legenda, frase, notas dos
    // cartões) = os dados de 2026 com o rótulo de 2025.
    const reescritos = registros
      .filter((r) => r.type === "characterData")
      .map((r) => (r.target as Text).data)
      .filter((texto) => /2025/.test(texto));
    expect(reescritos).toEqual([]);
    // E, enquanto 2025 não chega, nada de vínculos na tela.
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/houve/)).toBeNull();
    expect(bloco(SERIE).querySelector(".dashboard__totais")).toBeNull();
    // T252 — a espera é o esqueleto (só visual).
    expect(bloco(SERIE).querySelector(".ev-esqueleto")).not.toBeNull();
    await assentar();
  });

  it("B3 — falha de um ano não aparece rotulada com outro ano", async () => {
    vi.mocked(listarMovimentacoes).mockRejectedValue(new Error("rede"));
    const { rerender } = render(<Tela ano={2026} />);
    await screen.findByText(
      "Não foi possível carregar as movimentações de 2026.",
    );
    vi.mocked(listarMovimentacoes).mockReturnValue(new Promise(() => {}));
    const tela = document.querySelector<HTMLElement>(".dashboard")!;
    const observador = new MutationObserver(() => {});
    observador.observe(tela, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    rerender(<Tela ano={2025} />);
    const registros = observador.takeRecords();
    observador.disconnect();
    // A falha de 2026 não é redesenhada como "… de 2025" em momento algum.
    const reescritos = registros
      .filter((r) => r.type === "characterData")
      .map((r) => (r.target as Text).data)
      .filter((texto) => /2025/.test(texto));
    expect(reescritos).toEqual([]);
    expect(
      screen.queryByText(/Não foi possível carregar as movimentações/),
    ).toBeNull();
    await assentar();
  });

  it("leitura antiga que termina antes da nova não encerra o 'Atualizando…' da nova", async () => {
    const antiga = adiada<ListagemColaboradoresApi>();
    const nova = adiada<ListagemColaboradoresApi>();
    servidorDosContadores
      .mockReturnValueOnce(antiga.promessa)
      .mockReturnValueOnce(nova.promessa);
    const { rerender } = render(<Tela ano={2026} />);
    rerender(<Tela ano={2025} />);
    await act(async () => {
      antiga.resolver(listagem(contadores()));
    });
    expect(
      screen.getByRole("button", { name: /^Atualizando/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).not.toHaveTextContent(/lido em/);
    await act(async () => {
      nova.resolver(listagem(contadores()));
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      /Dashboard de 2025 lido em/,
    );
  });

  it("outro ano no meio da paginação: a série antiga não pede a página seguinte", async () => {
    const primeira = adiada<ResultadoPaginado<MovimentacaoApi>>();
    vi.mocked(listarMovimentacoes).mockReturnValueOnce(primeira.promessa);
    const { rerender } = render(<Tela ano={2026} />);
    rerender(<Tela ano={2025} />);
    await lido();
    const antes = vi.mocked(listarMovimentacoes).mock.calls.length;
    await act(async () => {
      primeira.resolver({
        itens: Array.from({ length: 100 }, () => mov("admissao", "2026-06-01")),
        pagina: 1,
        tamanhoPagina: 100,
        total: 300,
      });
    });
    expect(vi.mocked(listarMovimentacoes).mock.calls.length).toBe(antes);
  });

  it("desmontagem no meio da paginação: nenhuma página a mais é pedida", async () => {
    const primeira = adiada<ResultadoPaginado<MovimentacaoApi>>();
    vi.mocked(listarMovimentacoes).mockReturnValueOnce(primeira.promessa);
    const { unmount } = render(<Tela />);
    // T207 — quatro séries (uma por tipo de movimentação), a primeira página
    // de cada.
    await waitFor(() => expect(listarMovimentacoes).toHaveBeenCalledTimes(4));
    unmount();
    await act(async () => {
      primeira.resolver({
        itens: Array.from({ length: 100 }, () => mov("admissao", "2026-06-01")),
        pagina: 1,
        tamanhoPagina: 100,
        total: 300,
      });
    });
    expect(listarMovimentacoes).toHaveBeenCalledTimes(4);
  });

  it("desmontagem com a leitura pendente: nada é atualizado depois", async () => {
    const leitura = adiada<ListagemColaboradoresApi>();
    servidorDosContadores.mockReturnValueOnce(leitura.promessa);
    const erros = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = render(<Tela />);
    unmount();
    await act(async () => {
      leitura.resolver(listagem(contadores()));
    });
    expect(erros).not.toHaveBeenCalled();
    erros.mockRestore();
  });
});

describe("T205 — foco, anúncio e 375 px", () => {
  it("ao abrir sem foco em lugar nenhum, o foco vai ao título; o anúncio da carga vem do único nó de status", async () => {
    render(<Tela />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Carregando o Dashboard de 2026…",
    );
    await lido();
    expect(screen.getByRole("status")).toHaveTextContent(
      /^Dashboard de 2026 lido em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}\.$/,
    );
    expect(screen.getByText(/^Dados lidos em /)).toBeVisible();
  });

  it("CSS: colunas que encolhem, tabela rolando no próprio quadro, alvos de 44 px", () => {
    // Fim de linha normalizado: há seletor de duas linhas, e a cópia de
    // trabalho no Windows pode estar em CRLF.
    const css = readFileSync(
      "src/screens/dashboard/DashboardScreen.css",
      "utf8",
    ).replace(/\r\n/g, "\n");
    const regra = (seletor: string) => {
      const inicio = css.indexOf(`${seletor} {`);
      expect(inicio).toBeGreaterThanOrEqual(0);
      return css.slice(inicio, css.indexOf("}", inicio));
    };
    expect(regra(".dashboard")).toContain(
      "grid-template-columns: minmax(0, 1fr)",
    );
    // T214 — os quatro indicadores cabem lado a lado dentro do card.
    expect(regra(".dashboard__indicadores")).toContain(
      "minmax(min(12rem, 100%), 1fr)",
    );
    expect(regra(".dashboard__quadro")).toContain("overflow-x: auto");
    // T207 — as abas rolam dentro da própria faixa, com alvos de 44 px.
    expect(regra(".dashboard__abas")).toContain("overflow-x: auto");
    for (const seletor of [
      ".dashboard__aba",
      ".dashboard__link",
      ".dashboard__situacao",
    ]) {
      expect(regra(seletor)).toContain("min-height: var(--touch-target)");
    }
    // Botão "i": 24 px de traço e 44 px de área útil.
    expect(regra(".dashboard__info-botao::after")).toContain("inset: -10px");
    expect(regra(".dashboard__ancora-info")).toContain("position: relative");
    expect(regra(".dashboard__tipo")).toContain(
      "min-height: var(--touch-target)",
    );
    // T214 — período, anos da janela e botões de ícone: alvos de 44 px; a
    // janela nunca passa da largura da tela.
    for (const seletor of [
      ".dashboard__periodo-botao",
      ".dashboard__periodo-ano-opcao",
    ]) {
      expect(regra(seletor)).toContain("min-height: var(--touch-target)");
    }
    expect(
      regra(
        ".dashboard__botao-icone,\n.dashboard__exportar .dashboard__botao-acoes",
      ),
    ).toContain("min-width: var(--touch-target)");
    expect(regra(".dashboard__periodo-janela")).toContain(
      "width: min(26rem, calc(100vw - 2 * var(--space-md)))",
    );
  });
});

describe("T207 — limite da série escrito", () => {
  it("o texto do limite é o próprio limite", () => {
    expect(LIMITE_DA_SERIE).toBe(2000);
    expect(LIMITE_DA_SERIE_TEXTO).toBe("2.000");
  });
});

describe("T207 — abas do Dashboard (V-3)", () => {
  const abas = () =>
    within(
      screen.getByRole("tablist", { name: "Seções do Dashboard" }),
    ).getAllByRole("tab");

  it("cinco abas, na ordem da rota; a aberta é selecionada e é a única na tabulação", async () => {
    render(<Tela aba="movimentacao" />);
    await lido();
    expect(abas().map((a) => a.textContent)).toEqual([
      "Visão Geral",
      "Pessoas",
      "Movimentação",
      "Remuneração",
      "Clima e saúde",
    ]);
    const selecionadas = abas().filter(
      (a) => a.getAttribute("aria-selected") === "true",
    );
    expect(selecionadas.map((a) => a.textContent)).toEqual(["Movimentação"]);
    expect(abas().map((a) => a.tabIndex)).toEqual([-1, -1, 0, -1, -1]);
    const painel = screen.getByRole("tabpanel");
    expect(painel).toHaveAccessibleName("Movimentação");
    expect(abas()[2]).toHaveAttribute("aria-controls", painel.id);
  });

  it("clique (Enter e Espaço, no botão) pede a aba ao shell; a aberta não pede nada", async () => {
    const onTrocarAba = vi.fn();
    render(<Tela onTrocarAba={onTrocarAba} />);
    await lido();
    fireEvent.click(abas()[0]!);
    expect(onTrocarAba).not.toHaveBeenCalled();
    fireEvent.click(abas()[3]!);
    expect(onTrocarAba).toHaveBeenLastCalledWith("remuneracao");
  });

  it("setas, Home e End movem o foco entre as abas (com volta), sem trocar de aba", async () => {
    const onTrocarAba = vi.fn();
    render(<Tela onTrocarAba={onTrocarAba} />);
    await lido();
    const [visao, pessoas, , , clima] = abas();
    visao!.focus();
    fireEvent.keyDown(visao!, { key: "ArrowRight" });
    expect(pessoas).toHaveFocus();
    fireEvent.keyDown(pessoas!, { key: "End" });
    expect(clima).toHaveFocus();
    fireEvent.keyDown(clima!, { key: "ArrowRight" });
    expect(visao).toHaveFocus();
    fireEvent.keyDown(visao!, { key: "ArrowLeft" });
    expect(clima).toHaveFocus();
    fireEvent.keyDown(clima!, { key: "Home" });
    expect(visao).toHaveFocus();
    expect(onTrocarAba).not.toHaveBeenCalled();
  });

  it("trocar de aba não remonta as abas: o foco continua na aba acionada", async () => {
    const { rerender } = render(<Tela aba="visao-geral" />);
    await lido();
    const pessoas = abas()[1]!;
    pessoas.focus();
    rerender(<Tela aba="pessoas" />);
    expect(abas()[1]).toBe(pessoas);
    expect(pessoas).toHaveFocus();
    expect(pessoas).toHaveAttribute("aria-selected", "true");
  });
});

describe("T207 — Visão Geral: cards honestos (V-2) e Como calculamos (V-5)", () => {
  it.each([
    ["Turnover no ano", "aguarda a regra de cálculo"],
    ["Absenteísmo", "depende da apuração do ponto"],
    ["Custo por pessoa", "a folha é feita fora do Evolli"],
  ])(
    "%s: traço oculto do leitor, o motivo numa linha, e nenhum número, porcentagem, ação ou gráfico",
    async (rotulo, motivo) => {
      render(<Tela />);
      await lido();
      const card = indicador(rotulo);
      expect(within(card).getByText("—")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(within(card).getByText(motivo)).toBeVisible();
      expect(card.textContent).not.toMatch(/\d/);
      expect(card.textContent).not.toMatch(/%/);
      expect(within(card).queryByRole("link")).toBeNull();
      expect(within(card).queryByRole("button")).toBeNull();
      expect(card.querySelector("svg, canvas, img")).toBeNull();
    },
  );

  it("T214 — um card só: o resumo do time e os quatro indicadores dentro dele", async () => {
    render(<Tela />);
    await lido();
    const card = bloco("Resumo do time");
    const lista = card.querySelector<HTMLElement>(".dashboard__indicadores")!;
    expect(
      within(lista)
        .getAllByRole("article")
        .map((a) => a.querySelector("h3")?.textContent),
    ).toEqual([
      "Colaboradores ativos",
      "Turnover no ano",
      "Absenteísmo",
      "Custo por pessoa",
    ]);
  });

  it("Como calculamos abre e fecha, com o assunto no nome, só nos indicadores reais", async () => {
    render(<Tela />);
    await lido();
    const botao = within(indicador("Colaboradores ativos")).getByRole(
      "button",
      { name: /^Como calculamos\s*:\s*colaboradores ativos$/ },
    );
    const painel = document.getElementById(
      botao.getAttribute("aria-controls")!,
    )!;
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(painel).not.toBeVisible();
    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "true");
    expect(painel).toBeVisible();
    expect(painel).toHaveTextContent("vínculo principal ativo hoje");
    fireEvent.click(botao);
    expect(painel).not.toBeVisible();
    const nomes = screen
      .getAllByRole("button", { name: /^Como calculamos/ })
      .map((b) => b.textContent);
    // Todos com o botão "i" ao lado do título, como no quadro.
    expect(nomes).toEqual([
      "iComo calculamos: pessoas hoje",
      "iComo calculamos: colaboradores ativos",
      "iComo calculamos: quadro de colaboradores",
      "iComo calculamos: distribuição do time",
      "iComo calculamos: tempo de casa",
    ]);
  });

  it.each([
    [
      "visao-geral",
      [
        ["colaboradores ativos", "Colaboradores ativos"],
        ["quadro de colaboradores", SERIE],
        ["distribuição do time", "Distribuição do time"],
        ["tempo de casa", "Tempo de casa"],
        ["pessoas hoje", "Pessoas hoje"],
      ],
    ],
    ["pessoas", [["tipo de vínculo", "Pessoas ativas por tipo de vínculo"]]],
    [
      "movimentacao",
      [["movimentação mensal", "Movimentações efetivadas por mês"]],
    ],
  ] as const)(
    "%s: cada Como calculamos é o botão i ao lado do título, com a janela fechada",
    async (aba, pares) => {
      servidorDeMovimentacoes(MOVIMENTACOES_PADRAO());
      render(<Tela aba={aba} />);
      await lido();
      expect(document.querySelector(".dashboard__como-botao")).toBeNull();
      for (const [assunto, titulo] of pares) {
        const botao = screen.getByRole("button", {
          name: `Como calculamos: ${assunto}`,
        });
        expect(botao).toHaveClass("dashboard__info-botao");
        const linha = botao.closest(".dashboard__titulo-com-info");
        expect(linha).not.toBeNull();
        expect(
          within(linha as HTMLElement).getByRole("heading", { name: titulo }),
        ).toBeInTheDocument();
        // A janela se ancora num elemento posicionado do cabeçalho.
        expect(
          botao.closest(".dashboard__ancora-info, .dashboard__bloco-cabeca"),
        ).not.toBeNull();
        const painel = document.getElementById(
          botao.getAttribute("aria-controls")!,
        )!;
        expect(painel).toHaveClass("dashboard__info-painel");
        expect(painel).not.toBeVisible();
        fireEvent.click(botao);
        expect(painel).toBeVisible();
        expect(painel).toHaveTextContent(/^Como calculamos/);
        fireEvent.click(botao);
        expect(painel).not.toBeVisible();
      }
    },
  );

  it("T247 (AJ-22) — sem os indicadores do ano, o quadro diz por que ativos no fim e turnover são “—”", async () => {
    render(<Tela />);
    await lido();
    expect(bloco(SERIE)).toHaveTextContent(
      "Ativos no fim e turnover aparecem como “—” enquanto os indicadores do ano não são lidos. Entradas e saídas são movimentações efetivadas, contadas em vínculos.",
    );
  });
});

describe("T207 — abas Pessoas e Movimentação", () => {
  it("T209 — Aprendiz na distribuição (link para a listagem filtrada) e na tabela, depois de Estágio", async () => {
    vi.mocked(listarColaboradores).mockResolvedValue(
      listagem(
        contadores({
          ativos: 16,
          ativosPorTipo: {
            clt: 9,
            estagio: 3,
            aprendiz: 4,
            pj: 0,
            temporario: 0,
            outro_controlado: 0,
            part_time: 0,
            freelancer: 0,
            trainee: 0,
          },
        }),
      ),
    );
    const onAbrirListagem = vi.fn();
    render(<Tela aba="pessoas" onAbrirListagem={onAbrirListagem} />);
    await lido();
    const painel = screen.getByRole("tabpanel");
    const links = within(painel).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "CLT: 9 pessoas (56%)",
      "Estágio: 3 pessoas (19%)",
      "Aprendiz: 4 pessoas (25%)",
    ]);
    fireEvent.click(links[2]!);
    expect(onAbrirListagem).toHaveBeenLastCalledWith({
      ...ESTADO_INICIAL_DA_LISTAGEM,
      aba: "ativos",
      filtros: { ...ESTADO_INICIAL_DA_LISTAGEM.filtros, tipos: ["aprendiz"] },
    });
    const tabela = within(painel).getByRole("table", {
      name: "Pessoas ativas hoje por tipo de vínculo",
    });
    const linhas = within(tabela)
      .getAllByRole("row")
      .map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));
    expect(linhas.slice(1, 4)).toEqual([
      ["CLT", "9", "56%"],
      ["Estágio", "3", "19%"],
      ["Aprendiz", "4", "25%"],
    ]);
    expect(
      painel.querySelector(".dashboard__barra-tipo--aprendiz"),
    ).not.toBeNull();
  });

  it("Pessoas: só a distribuição por tipo de vínculo, com tabela equivalente", async () => {
    render(<Tela aba="pessoas" />);
    await lido();
    const painel = screen.getByRole("tabpanel");
    const tabela = within(painel).getByRole("table", {
      name: "Pessoas ativas hoje por tipo de vínculo",
    });
    const linhas = within(tabela)
      .getAllByRole("row")
      .map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));
    expect(linhas[1]).toEqual(["CLT", "9", "75%"]);
    expect(linhas[2]).toEqual(["Estágio", "3", "25%"]);
    expect(linhas.at(-1)).toEqual(["Total", "12", "100%"]);
    // Nada além do tipo de vínculo nesta fatia.
    expect(within(painel).queryByText("Turnover")).toBeNull();
    expect(within(painel).queryByText(/admiss/i)).toBeNull();
  });

  it("Movimentação: os quatro tipos efetivados por mês, com totais e tabela", async () => {
    servidorDeMovimentacoes([
      ...MOVIMENTACOES_PADRAO(),
      mov("transferencia_organizacional", "2026-02-15"),
      mov("transferencia_organizacional", "2026-02-20"),
      mov("mudanca_cargo", "2026-05-02"),
    ]);
    render(<Tela aba="movimentacao" />);
    await lido();
    const painel = screen.getByRole("tabpanel");
    const totais = [...painel.querySelectorAll(".dashboard__total")].map(
      (t) => t.textContent,
    );
    expect(totais).toEqual([
      "Admissões4",
      "Desligamentos1",
      "Transferências2",
      "Mudanças de cargo1",
    ]);
    const tabela = within(painel).getByRole("table", {
      name: "Admissões, desligamentos, transferências e mudanças de cargo de vínculos efetivados por mês, em 2026, até hoje",
    });
    const linhas = within(tabela)
      .getAllByRole("row")
      .map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));
    expect(linhas[0]).toEqual([
      "Mês",
      "Admissões",
      "Desligamentos",
      "Transferências",
      "Mudanças de cargo",
      "Diferença",
    ]);
    expect(linhas[2]).toEqual(["Fevereiro", "0", "0", "2", "0", "0"]);
    expect(linhas.at(-1)).toEqual(["Total", "4", "1", "2", "1", "+3"]);
    const tipos = vi
      .mocked(listarMovimentacoes)
      .mock.calls.map(([q]) => q?.tipo);
    expect(new Set(tipos)).toEqual(
      new Set([
        "admissao",
        "desligamento",
        "mudanca_cargo",
        "transferencia_organizacional",
      ]),
    );
  });

  it("Movimentação: um tipo acima do teto esconde só o quadro, com o nome dele no aviso", async () => {
    vi.mocked(listarMovimentacoes).mockImplementation(async (q = {}) =>
      q.tipo === "mudanca_cargo"
        ? {
            itens: Array.from({ length: 100 }, () =>
              mov("mudanca_cargo", "2026-06-01"),
            ),
            pagina: q.pagina ?? 1,
            tamanhoPagina: 100,
            total: 9999,
          }
        : { itens: [], pagina: 1, tamanhoPagina: 100, total: 0 },
    );
    render(<Tela aba="movimentacao" />);
    await lido();
    const painel = screen.getByRole("tabpanel");
    expect(painel).toHaveTextContent(
      "Mudanças de cargo: mais de 2.000 vínculos",
    );
    expect(within(painel).queryByRole("table")).toBeNull();
  });
});

describe("T247 (AJ-22) — Remuneração e Clima e saúde sem permissão de leitura", () => {
  it.each([
    ["remuneracao", "Remuneração"],
    ["clima-e-saude", "Clima e saúde"],
  ] as const)(
    "%s: estado próprio, nenhum número e nenhuma leitura dos indicadores",
    async (aba, titulo) => {
      const pedido = vi.fn((_url: unknown) => new Promise<Response>(() => {}));
      vi.stubGlobal("fetch", pedido);
      try {
        render(<Tela aba={aba} />);
        await lido();
        const painel = screen.getByRole("tabpanel");
        expect(
          within(painel).getByRole("heading", { level: 2, name: titulo }),
        ).toBeVisible();
        expect(painel).toHaveTextContent(
          /lidos só pelo RH, pelo DP e pela administração do sistema/,
        );
        expect(painel.textContent).not.toMatch(/\d/);
        expect(within(painel).queryByRole("link")).toBeNull();
        expect(
          pedido.mock.calls.some(([u]) => String(u).includes("/indicadores")),
        ).toBe(false);
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
});

describe("T207 — Visão Geral ampliada: ordem e quadro mensal", () => {
  it("blocos na ordem: resumo, indicadores, movimentação, time, eNPS, quem é o time, tempo de casa, pessoas", async () => {
    render(<Tela />);
    await lido();
    const painel = screen.getByRole("tabpanel");
    expect(
      within(painel)
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent),
    ).toEqual([
      "Resumo do time",
      SERIE,
      "Distribuição do time",
      "eNPS",
      "Quem é o time",
      "Tempo de casa",
    ]);
  });

  it("quadro mensal: pessoas ativas hoje, totais do ano e nota discreta — sem série de ativos por mês", async () => {
    render(<Tela />);
    await lido();
    const serie = bloco(SERIE);
    expect(serie.querySelector(".dashboard__destaque")).toHaveTextContent(
      "12 pessoas ativas hoje",
    );
    expect(serie).toHaveTextContent(
      "enquanto os indicadores do ano não são lidos",
    );
    // Nenhum número de ativos por mês, em nenhuma vista.
    expect(serie.textContent).not.toMatch(/ativos no fim\s*\d/i);
  });

  it("uma pessoa ativa: singular no destaque", async () => {
    servidorDosContadores.mockResolvedValue(
      listagem(contadores({ ativos: 1 })),
    );
    render(<Tela />);
    await lido();
    expect(
      bloco(SERIE).querySelector(".dashboard__destaque"),
    ).toHaveTextContent("1 pessoa ativa hoje");
  });
});

describe("T207 — posição do painel do mês (nunca sobre um mês, nunca além da borda)", () => {
  it("em todo ano de 1 a 12 meses e todo mês: o lado com mais espaço, a largura limitada a ele", () => {
    for (let meses = 1; meses <= 12; meses += 1) {
      for (let i = 0; i < meses; i += 1) {
        const p = posicaoDoPainel(i, meses);
        if (meses === 1) {
          expect(p).toEqual({ lado: "abaixo", espaco: 1 });
          continue;
        }
        const direita = meses - i - 1;
        const esquerda = i;
        if (p.lado === "depois") {
          expect(p.espaco).toBe(direita);
          expect(direita).toBeGreaterThanOrEqual(esquerda);
          // Começa na borda esquerda do mês (abaixo das colunas); com no
          // máximo `espaco` colunas, termina antes da borda direita.
          expect((i + 1 + p.espaco) / meses).toBeLessThanOrEqual(1);
        } else {
          expect(p.lado).toBe("antes");
          expect(p.espaco).toBe(esquerda);
          expect(esquerda).toBeGreaterThan(direita);
          // Termina na borda direita do mês (abaixo das colunas); com no
          // máximo `espaco` colunas, começa depois da borda esquerda.
          expect((i - p.espaco) / meses).toBeGreaterThanOrEqual(0);
        }
        expect(p.espaco).toBeGreaterThan(0);
      }
    }
  });

  it("janeiro do ano corrente (um mês só): o painel abre abaixo das barras, dentro do quadro", async () => {
    vi.setSystemTime(new Date(2026, 0, 20, 12));
    servidorDeMovimentacoes([mov("admissao", "2026-01-10")]);
    render(<Tela />);
    await lido();
    const janeiro = within(bloco(SERIE)).getByRole("button", {
      name: "Janeiro de 2026",
    });
    fireEvent.mouseEnter(janeiro);
    const dica = screen.getByRole("tooltip");
    expect(dica).toHaveClass("dashboard__dica-mes--abaixo");
    expect(dica.style.getPropertyValue("--espaco")).toBe("1");
  });

  it("com a largura real do gráfico: lado só quando há largura útil; senão, abaixo", () => {
    for (const largura of [240, 291, 375, 700, 1200]) {
      for (let meses = 1; meses <= 12; meses += 1) {
        for (let i = 0; i < meses; i += 1) {
          const p = posicaoDoPainel(i, meses, largura);
          if (p.lado !== "abaixo") {
            expect((p.espaco / meses) * largura).toBeGreaterThanOrEqual(
              LARGURA_UTIL_MINIMA_DO_PAINEL,
            );
          }
        }
      }
    }
    // Ano de 3 meses a 375 px (gráfico com ~291 px): fevereiro abre abaixo.
    expect(posicaoDoPainel(1, 3, 291).lado).toBe("abaixo");
    // Sem layout medido (largura 0), vale só a regra das colunas.
    expect(posicaoDoPainel(1, 3, 0).lado).toBe("depois");
  });

  it("junho a 375 px (gráfico estreito): sem largura útil ao lado, o painel abre abaixo", async () => {
    const original = HTMLElement.prototype.getBoundingClientRect;
    const medir = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains("dashboard__area-grafico")) {
          return {
            width: 291,
            height: 144,
            top: 0,
            left: 0,
            right: 291,
            bottom: 144,
            x: 0,
            y: 0,
            toJSON: () => ({}),
          } as DOMRect;
        }
        return original.call(this);
      });
    try {
      render(<Tela />);
      await lido();
      fireEvent.mouseEnter(
        within(bloco(SERIE)).getByRole("button", { name: "Junho de 2026" }),
      );
      expect(screen.getByRole("tooltip")).toHaveClass(
        "dashboard__dica-mes--abaixo",
      );
    } finally {
      medir.mockRestore();
    }
  });

  it("M1 — 375 px (gráfico com 305 px): ao lado só com pelo menos 210 px livres; senão, largura total — o texto do painel não quebra e a vaga fica na altura-base", () => {
    // 210 px: a largura natural do painel (cerca de 195 a 204 px) mais a folga.
    for (let i = 0; i < 11; i += 1) {
      const p = posicaoDoPainel(i, 11, 305);
      if (p.lado !== "abaixo") {
        expect(
          (p.espaco / 11) * 305,
          `mês ${String(i)}`,
        ).toBeGreaterThanOrEqual(210);
      }
    }
    // Abril a agosto: largura total; janeiro a março e setembro a novembro: ao lado.
    expect(
      Array.from({ length: 11 }, (_, i) => posicaoDoPainel(i, 11, 305).lado),
    ).toEqual([
      "depois",
      "depois",
      "depois",
      "abaixo",
      "abaixo",
      "abaixo",
      "abaixo",
      "abaixo",
      "antes",
      "antes",
      "antes",
    ]);
    // A 1024 px (gráfico com ~625 px), todos os meses continuam ao lado.
    for (let i = 0; i < 11; i += 1) {
      expect(posicaoDoPainel(i, 11, 625).lado).not.toBe("abaixo");
    }
  });

  async function comGraficoDe305px(acao: () => Promise<void>) {
    const original = HTMLElement.prototype.getBoundingClientRect;
    const medir = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains("dashboard__area-grafico")) {
          return {
            width: 305,
            height: 144,
            top: 0,
            left: 0,
            right: 305,
            bottom: 144,
            x: 0,
            y: 0,
            toJSON: () => ({}),
          } as DOMRect;
        }
        return original.call(this);
      });
    try {
      await acao();
    } finally {
      medir.mockRestore();
    }
  }

  it("M1 — Movimentação a 375 px: maio e julho abrem na largura total; março e setembro continuam ao lado", async () => {
    await comGraficoDe305px(async () => {
      render(<Tela aba="movimentacao" />);
      await lido();
      const grafico = document.querySelector<HTMLElement>(
        ".dashboard__grafico",
      )!;
      const mes = (nome: string) =>
        within(grafico).getByRole("button", { name: `${nome} de 2026` });
      for (const nome of ["Maio", "Julho"]) {
        fireEvent.mouseEnter(mes(nome));
        expect(screen.getByRole("tooltip")).toHaveTextContent(
          `${nome} de 2026`,
        );
        expect(screen.getByRole("tooltip")).toHaveClass(
          "dashboard__dica-mes--abaixo",
        );
      }
      fireEvent.mouseEnter(mes("Março"));
      expect(screen.getByRole("tooltip")).toHaveClass(
        "dashboard__dica-mes--depois",
      );
      fireEvent.mouseEnter(mes("Setembro"));
      expect(screen.getByRole("tooltip")).toHaveClass(
        "dashboard__dica-mes--antes",
      );
    });
  });

  it("M1 — Visão Geral a 375 px: abril, maio, julho e agosto abrem na largura total; março e setembro continuam ao lado", async () => {
    await comGraficoDe305px(async () => {
      render(<Tela />);
      await lido();
      const mes = (nome: string) =>
        within(bloco(SERIE)).getByRole("button", { name: `${nome} de 2026` });
      for (const nome of ["Abril", "Maio", "Julho", "Agosto"]) {
        fireEvent.mouseEnter(mes(nome));
        expect(screen.getByRole("tooltip")).toHaveTextContent(
          `${nome} de 2026`,
        );
        expect(screen.getByRole("tooltip")).toHaveClass(
          "dashboard__dica-mes--abaixo",
        );
      }
      fireEvent.mouseEnter(mes("Março"));
      expect(screen.getByRole("tooltip")).toHaveClass(
        "dashboard__dica-mes--depois",
      );
      fireEvent.mouseEnter(mes("Setembro"));
      expect(screen.getByRole("tooltip")).toHaveClass(
        "dashboard__dica-mes--antes",
      );
    });
  });

  it("CSS: o painel recebe o ponteiro (WCAG 1.4.13) e fica rente ao mês, sem margem que abra caminho por outro mês", () => {
    const css = readFileSync(
      "src/screens/dashboard/DashboardScreen.css",
      "utf8",
    );
    const regra = (seletor: string) => {
      const blocos: string[] = [];
      let inicio = css.indexOf(`\n${seletor} {`);
      while (inicio >= 0) {
        blocos.push(css.slice(inicio, css.indexOf("}", inicio)));
        inicio = css.indexOf(`\n${seletor} {`, inicio + 1);
      }
      return blocos.join("\n");
    };
    expect(regra(".dashboard__dica-mes")).not.toMatch(/pointer-events:\s*none/);
    for (const lado of [
      ".dashboard__dica-mes--depois",
      ".dashboard__dica-mes--antes",
    ]) {
      expect(regra(lado), lado).not.toMatch(/margin-(left|right):/);
    }
  });

  it("CSS (G1/H1): o painel fica numa vaga reservada logo abaixo das colunas, dentro do gráfico, alinhado ao mês — sem sobrepor nada fora do bloco", () => {
    const css = readFileSync(
      "src/screens/dashboard/DashboardScreen.css",
      "utf8",
    );
    const regra = (seletor: string) => {
      const blocos: string[] = [];
      let inicio = css.indexOf(`\n${seletor} {`);
      while (inicio >= 0) {
        blocos.push(css.slice(inicio, css.indexOf("}", inicio)));
        inicio = css.indexOf(`\n${seletor} {`, inicio + 1);
      }
      return blocos.join("\n");
    };
    // A vaga: no fluxo, com a altura do painel reservada (linhas de texto,
    // intervalos, preenchimento e bordas) — o bloco cresce, nada transborda.
    const vaga = regra(".dashboard__vaga-do-painel");
    expect(vaga).toMatch(/display:\s*grid;/);
    expect(vaga).not.toMatch(/position:\s*(absolute|fixed)/);
    expect(vaga).toMatch(
      /min-height:\s*calc\(\s*var\(--linhas-do-painel\) \* 1lh \+\s*\(var\(--linhas-do-painel\) - 2\) \* 2px \+\s*var\(--space-xxs\) \+\s*2 \* var\(--space-sm\) \+\s*4px\s*\);/,
    );
    // O painel: item da vaga, no fluxo — sem posição absoluta e sem camada.
    const painel = regra(".dashboard__dica-mes");
    expect(painel).not.toMatch(/position:\s*(absolute|fixed)/);
    expect(painel).not.toMatch(/z-index/);
    expect(painel).not.toMatch(/\n\s+top:/);
    // "depois": começa na borda esquerda do mês aberto.
    expect(regra(".dashboard__dica-mes--depois")).toMatch(
      /left:\s*calc\(var\(--coluna\) \/ var\(--colunas\) \* 100%\);/,
    );
    // "antes": encostado à direita da vaga e recuado até a borda direita do mês.
    const antes = regra(".dashboard__dica-mes--antes");
    expect(antes).toMatch(/justify-self:\s*end;/);
    expect(antes).toMatch(
      /right:\s*calc\(\s*\(var\(--colunas\) - var\(--coluna\) - 1\) \/ var\(--colunas\) \* 100%\s*\);/,
    );
    // Na impressão, a vaga vazia não ocupa espaço.
    const impressao = css.slice(css.indexOf("@media print"));
    expect(impressao).toMatch(
      /\[data-bloco-impresso\] \.dashboard__vaga-do-painel[\s,{]/,
    );
  });

  it("G1/H1: a vaga do painel existe mesmo fechado, logo depois das colunas, com as linhas do painel; aberto, o painel fica nela e segue o ponteiro", async () => {
    render(<Tela />);
    await lido();
    const area = bloco(SERIE).querySelector<HTMLElement>(
      ".dashboard__area-grafico",
    )!;
    const vaga = area.querySelector<HTMLElement>(".dashboard__vaga-do-painel");
    // Fechado: a vaga já reserva o espaço (título + Entradas, Saídas, Saldo,
    // Ativos no fim e Turnover = 6 linhas).
    expect(vaga).not.toBeNull();
    // T247 (AJ-28): o título e o eixo das mini barras são decorativos.
    expect(
      [...area.children].filter(
        (c) => c.getAttribute("aria-hidden") !== "true",
      ),
    ).toEqual([area.querySelector(".dashboard__colunas"), vaga]);
    expect(vaga!.style.getPropertyValue("--linhas-do-painel")).toBe("6");
    expect(screen.queryByRole("tooltip")).toBeNull();
    for (const coluna of area.querySelectorAll(".dashboard__coluna")) {
      expect(coluna.querySelector(".dashboard__mes")).not.toBeNull();
    }
    const marco = within(bloco(SERIE)).getByRole("button", {
      name: "Março de 2026",
    });
    fireEvent.mouseEnter(marco);
    const painel = screen.getByRole("tooltip");
    expect(painel).toHaveClass("dashboard__dica-mes--depois");
    expect(painel.parentElement).toBe(vaga);
    expect(
      painel.querySelectorAll(".dashboard__dica-mes-lista > div"),
    ).toHaveLength(5);
    // O painel recebe o ponteiro: entrar nele mantém o mês.
    fireEvent.mouseEnter(painel);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Março de 2026");
    // Varredura: cada mês, um depois do outro, abre o próprio painel.
    for (const nome of ["Abril", "Maio", "Junho"]) {
      fireEvent.mouseEnter(
        within(bloco(SERIE)).getByRole("button", { name: `${nome} de 2026` }),
      );
      expect(screen.getByRole("tooltip")).toHaveTextContent(`${nome} de 2026`);
    }
    // Saindo do gráfico, o painel fecha e a vaga continua lá.
    fireEvent.mouseLeave(bloco(SERIE).querySelector(".dashboard__grafico")!);
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(area.querySelector(".dashboard__vaga-do-painel")).toBe(vaga);
  });

  it("ponteiro: do mês para o painel, o painel continua no mesmo mês; sair do gráfico fecha", async () => {
    render(<Tela />);
    await lido();
    const grafico = bloco(SERIE).querySelector<HTMLElement>(
      ".dashboard__grafico",
    )!;
    fireEvent.mouseEnter(
      within(bloco(SERIE)).getByRole("button", { name: "Março de 2026" }),
    );
    const painel = screen.getByRole("tooltip");
    // O painel está dentro do gráfico: entrar nele não é sair do gráfico.
    expect(grafico).toContainElement(painel);
    fireEvent.mouseOver(painel);
    fireEvent.mouseEnter(painel);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Março de 2026");
    fireEvent.mouseLeave(grafico);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("CSS: o conteúdo do painel encolhe e quebra (nunca transborda a caixa)", () => {
    const css = readFileSync(
      "src/screens/dashboard/DashboardScreen.css",
      "utf8",
    );
    /** Todas as regras com exatamente este seletor, juntas. */
    const regra = (seletor: string) => {
      const blocos: string[] = [];
      let inicio = css.indexOf(`\n${seletor} {`);
      while (inicio >= 0) {
        blocos.push(css.slice(inicio, css.indexOf("}", inicio)));
        inicio = css.indexOf(`\n${seletor} {`, inicio + 1);
      }
      return blocos.join("\n");
    };
    const linha = regra(".dashboard__dica-mes-lista > div");
    expect(linha).toMatch(/flex-wrap:\s*wrap/);
    expect(linha).toMatch(/min-width:\s*0/);
    for (const parte of [
      ".dashboard__dica-mes-lista dt",
      ".dashboard__dica-mes-lista dd",
      ".dashboard__dica-mes-titulo",
    ]) {
      expect(regra(parte), parte).toMatch(/min-width:\s*0/);
      expect(regra(parte), parte).toMatch(/overflow-wrap:\s*anywhere/);
    }
  });

  it("junho num ano de 11 meses: à direita, com o espaço que sobra (5 colunas), sem passar da borda", async () => {
    render(<Tela />);
    await lido();
    fireEvent.mouseEnter(
      within(bloco(SERIE)).getByRole("button", { name: "Junho de 2026" }),
    );
    const dica = screen.getByRole("tooltip");
    expect(dica).toHaveClass("dashboard__dica-mes--depois");
    expect(dica.style.getPropertyValue("--coluna")).toBe("5");
    expect(dica.style.getPropertyValue("--espaco")).toBe("5");
    expect(dica.style.getPropertyValue("--colunas")).toBe("11");
  });
});

describe("T207 — gráfico mensal interativo", () => {
  const grupoDosMeses = () =>
    within(bloco(SERIE)).getByRole("group", {
      name: "Entradas e saídas por mês — use as setas para percorrer os meses",
    });
  const mes = (nome: string) =>
    within(grupoDosMeses()).getByRole("button", { name: nome });
  const dica = () => screen.queryByRole("tooltip");

  it("um botão por mês com nome e ano; uma parada de Tab só (o mês mais recente)", async () => {
    render(<Tela />);
    await lido();
    const botoes = within(grupoDosMeses()).getAllByRole("button");
    expect(botoes.map((b) => b.textContent)).toContain("JanJaneiro de 2026");
    expect(botoes.filter((b) => b.tabIndex === 0)).toEqual([
      mes("Novembro de 2026"),
    ]);
    expect(dica()).toBeNull();
  });

  it("foco abre o painel do mês com os números reais, ligado por aria-describedby", async () => {
    render(<Tela />);
    await lido();
    const janeiro = mes("Janeiro de 2026");
    act(() => janeiro.focus());
    const painel = dica()!;
    expect(painel).toHaveTextContent(
      "Janeiro de 2026Entradas2Saídas0Saldo+2Ativos no fimindisponívelTurnoverindisponível",
    );
    expect(janeiro).toHaveAttribute("aria-describedby", painel.id);
    expect(janeiro).toHaveAccessibleDescription(
      /Janeiro de 2026.*Entradas.*2.*Saídas.*0.*Saldo.*\+2.*Ativos no fim.*indisponível.*Turnover.*indisponível/,
    );
    // Primeira metade do ano: o painel fica à direita da coluna.
    expect(painel).toHaveClass("dashboard__dica-mes--depois");
    // Nenhuma região viva: só o mês focado é descrito.
    expect(painel).not.toHaveAttribute("aria-live");
    expect(painel.closest("[aria-live]")).toBeNull();
  });

  it("setas, Home e End percorrem os meses sem dar a volta; o painel acompanha; a parada de Tab vai junto", async () => {
    render(<Tela />);
    await lido();
    const status = screen.getByRole("status");
    const anunciado = status.textContent;
    const janeiro = mes("Janeiro de 2026");
    act(() => janeiro.focus());
    fireEvent.keyDown(janeiro, { key: "ArrowLeft" });
    expect(janeiro).toHaveFocus();
    fireEvent.keyDown(janeiro, { key: "ArrowRight" });
    const fevereiro = mes("Fevereiro de 2026");
    expect(fevereiro).toHaveFocus();
    expect(dica()).toHaveTextContent("Fevereiro de 2026");
    expect(janeiro).not.toHaveAttribute("aria-describedby");
    expect(fevereiro.tabIndex).toBe(0);
    expect(janeiro.tabIndex).toBe(-1);
    fireEvent.keyDown(fevereiro, { key: "End" });
    const novembro = mes("Novembro de 2026");
    expect(novembro).toHaveFocus();
    expect(dica()).toHaveTextContent("Novembro de 2026Entradas1");
    // Segunda metade: à esquerda da coluna, dentro do quadro.
    expect(dica()).toHaveClass("dashboard__dica-mes--antes");
    fireEvent.keyDown(novembro, { key: "ArrowRight" });
    expect(novembro).toHaveFocus();
    fireEvent.keyDown(novembro, { key: "Home" });
    expect(janeiro).toHaveFocus();
    // Percorrer meses não mexe no anúncio da página.
    expect(status.textContent).toBe(anunciado);
  });

  it("Escape fecha o painel e o foco fica no mês; Escape de novo não faz nada", async () => {
    render(<Tela />);
    await lido();
    const marco = mes("Março de 2026");
    act(() => marco.focus());
    expect(dica()).not.toBeNull();
    fireEvent.keyDown(marco, { key: "Escape" });
    expect(dica()).toBeNull();
    expect(marco).toHaveFocus();
    expect(marco).not.toHaveAttribute("aria-describedby");
    fireEvent.keyDown(marco, { key: "Escape" });
    expect(dica()).toBeNull();
    expect(marco).toHaveFocus();
  });

  it("ponteiro: entrar abre o mês; sair do gráfico fecha — ou volta ao mês focado", async () => {
    render(<Tela />);
    await lido();
    const grafico = bloco(SERIE).querySelector<HTMLElement>(
      ".dashboard__grafico",
    )!;
    fireEvent.mouseEnter(mes("Abril de 2026"));
    expect(dica()).toHaveTextContent("Abril de 2026");
    fireEvent.mouseLeave(grafico);
    expect(dica()).toBeNull();

    act(() => mes("Março de 2026").focus());
    fireEvent.mouseEnter(mes("Junho de 2026"));
    expect(dica()).toHaveTextContent("Junho de 2026");
    fireEvent.mouseLeave(grafico);
    expect(dica()).toHaveTextContent("Março de 2026");
  });

  it("aberto pelo ponteiro, com o foco em outro lugar: Escape fecha o painel do mês (1.4.13) e o foco não sai", async () => {
    render(<Tela />);
    await lido();
    const resumo = screen.getByRole("heading", {
      level: 2,
      name: "Resumo do time",
    });
    act(() => resumo.focus());
    fireEvent.mouseEnter(mes("Abril de 2026"));
    expect(dica()).not.toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(dica()).toBeNull();
    expect(resumo).toHaveFocus();
  });

  it("foco sai do gráfico: o painel fecha", async () => {
    render(<Tela />);
    await lido();
    act(() => mes("Março de 2026").focus());
    expect(dica()).not.toBeNull();
    act(() =>
      screen.getByRole("heading", { level: 2, name: "Resumo do time" }).focus(),
    );
    expect(dica()).toBeNull();
  });

  it("na aba Movimentação, os quatro tipos no painel e a diferença, como na tabela", async () => {
    render(<Tela aba="movimentacao" />);
    await lido();
    const painel = screen.getByRole("tabpanel");
    const botao = within(painel).getByRole("button", {
      name: "Janeiro de 2026",
    });
    act(() => botao.focus());
    const d = dica()!;
    expect(d).toHaveTextContent("Admissões2");
    expect(d).toHaveTextContent("Mudanças de cargo0");
    expect(d).toHaveTextContent("Diferença+2");
  });
});

describe("T207 — Distribuição do time e Tempo de casa", () => {
  it.each(["pessoas", "movimentacao"] as const)(
    "%s: as pessoas ativas não são lidas (só a Visão Geral as usa), nem em Atualizar",
    async (aba) => {
      render(<Tela aba={aba} />);
      await lido();
      fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
      await lido();
      await assentar();
      expect(servidorDosAtivos).not.toHaveBeenCalled();
    },
  );

  it("chegar à Visão Geral por outra aba lê as pessoas ativas uma vez; voltar não lê de novo", async () => {
    const { rerender } = render(<Tela aba="pessoas" />);
    await lido();
    expect(servidorDosAtivos).not.toHaveBeenCalled();
    rerender(<Tela aba="visao-geral" />);
    await waitFor(() =>
      expect(bloco("Distribuição do time")).toHaveTextContent(
        "10 pessoas ativas",
      ),
    );
    expect(servidorDosAtivos).toHaveBeenCalledTimes(1);
    rerender(<Tela aba="movimentacao" />);
    rerender(<Tela aba="visao-geral" />);
    await assentar();
    expect(servidorDosAtivos).toHaveBeenCalledTimes(1);
    expect(bloco("Distribuição do time")).toHaveTextContent(
      "10 pessoas ativas",
    );
  });

  it("'Tentar de novo' do time em curso e troca de aba: ao voltar, o botão funciona de novo", async () => {
    servidorDosAtivos.mockRejectedValueOnce(new Error("rede"));
    const { rerender } = render(<Tela aba="visao-geral" />);
    await lido();
    const pendente = adiada<ListagemColaboradoresApi>();
    servidorDosAtivos.mockReturnValueOnce(pendente.promessa);
    const tentar = () =>
      screen.getByRole("button", {
        name: "Tentar de novo as pessoas ativas de hoje",
      });
    fireEvent.click(tentar());
    expect(tentar()).toHaveAttribute("aria-disabled", "true");
    rerender(<Tela aba="pessoas" />);
    // A resposta da tentativa abandonada chega depois: não vale mais.
    await act(async () => {
      pendente.resolver({
        itens: [],
        pagina: 1,
        tamanhoPagina: 100,
        total: 0,
        contadores: contadores(),
      });
    });
    rerender(<Tela aba="visao-geral" />);
    await assentar();
    expect(tentar()).not.toHaveAttribute("aria-disabled", "true");
    fireEvent.click(tentar());
    await waitFor(() =>
      expect(bloco("Distribuição do time")).toHaveTextContent(
        "10 pessoas ativas",
      ),
    );
  });

  it.each(["remuneracao", "clima-e-saude"] as const)(
    "'Tentar de novo' do time em curso → %s (sem dados) → Pessoas → Visão Geral: o botão volta habilitado e funciona",
    async (semDados) => {
      servidorDosAtivos.mockRejectedValueOnce(new Error("rede"));
      const { rerender } = render(<Tela aba="visao-geral" />);
      await lido();
      const pendente = adiada<ListagemColaboradoresApi>();
      servidorDosAtivos.mockReturnValueOnce(pendente.promessa);
      const tentar = () =>
        screen.getByRole("button", {
          name: "Tentar de novo as pessoas ativas de hoje",
        });
      fireEvent.click(tentar());
      expect(tentar()).toHaveAttribute("aria-disabled", "true");
      rerender(<Tela aba={semDados} />);
      await act(async () => {
        pendente.resolver({
          itens: [],
          pagina: 1,
          tamanhoPagina: 100,
          total: 0,
          contadores: contadores(),
        });
      });
      rerender(<Tela aba="pessoas" />);
      await lido();
      rerender(<Tela aba="visao-geral" />);
      await assentar();
      expect(tentar()).not.toHaveAttribute("aria-disabled", "true");
      fireEvent.click(tentar());
      await waitFor(() =>
        expect(bloco("Distribuição do time")).toHaveTextContent(
          "10 pessoas ativas",
        ),
      );
    },
  );

  it("sair da Visão Geral no meio da leitura do time: a leitura volta ao retornar, sem misturar", async () => {
    const pendente = adiada<ListagemColaboradoresApi>();
    servidorDosAtivos.mockReturnValueOnce(pendente.promessa);
    const { rerender } = render(<Tela aba="visao-geral" />);
    await waitFor(() => expect(servidorDosAtivos).toHaveBeenCalledTimes(1));
    rerender(<Tela aba="pessoas" />);
    await act(async () => {
      pendente.resolver({
        itens: Array.from({ length: 4 }, (_, i) =>
          ativo(`velho-${i}`, "2020-01-01", "Antigo"),
        ),
        pagina: 1,
        tamanhoPagina: 100,
        total: 4,
        contadores: contadores(),
      });
    });
    rerender(<Tela aba="visao-geral" />);
    await waitFor(() =>
      expect(bloco("Distribuição do time")).toHaveTextContent(
        "10 pessoas ativas",
      ),
    );
    expect(servidorDosAtivos).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Antigo")).toBeNull();
  });

  it("distribuição: só departamento, maior grupo primeiro; pequenos, sem departamento e (se o neutro ficaria com 1 ou 2) o menor departamento juntos e sem nome", async () => {
    render(<Tela />);
    await lido();
    const b = bloco("Distribuição do time");
    expect(b.querySelector(".dashboard__destaque")).toHaveTextContent(
      "10 pessoas ativas",
    );
    // Jurídico (1) e a pessoa sem departamento dariam um neutro de 2: Vendas
    // (o menor departamento exibido) entra nele.
    expect(
      within(b)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "Operações5 pessoas · 50%",
      `${GRUPO_NEUTRO_DO_TESTE}5 pessoas · 50%`,
    ]);
    expect(screen.queryByText(/Jurídico/)).toBeNull();
    expect(within(b).queryByText(/Vendas/)).toBeNull();
    // A quantidade de departamentos não aparece (deduziria os pequenos).
    expect(b).not.toHaveTextContent(/\d+ departamentos?/);
    expect(b).toHaveTextContent(
      "Departamentos com menos de 3 pessoas e quem não tem departamento vigente ficam num grupo sem nome; se esse grupo ficaria com 1 ou 2 pessoas, o menor departamento entra nele.",
    );
    // Nenhum nome de pessoa aparece no Dashboard.
    expect(screen.queryByText(/Pessoa sintética/)).toBeNull();
  });

  it("tempo de casa: mediana e faixas; faixa pequena junta à vizinha (nada deduzível pela diferença)", async () => {
    render(<Tela />);
    await lido();
    const b = bloco("Tempo de casa");
    expect(b.querySelector(".dashboard__destaque")).toHaveTextContent(
      "1 ano e 6 meses na mediana",
    );
    // Sem junção haveria "10 anos ou mais: 1" — a pessoa mais antiga.
    expect(
      within(b)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Menos de 1 ano4 pessoas", "1 ano ou mais6 pessoas"]);
    expect(b).not.toHaveTextContent(/menos de 3$/);
    expect(b).toHaveTextContent(
      "Faixa com menos de 3 pessoas se junta à faixa vizinha",
    );
  });

  it.each([1, 2])(
    "tempo de casa com %i pessoa(s) sem data legível: aviso sem número (nunca uma contagem de 1 ou 2)",
    async (semData) => {
      servidorDeAtivos([
        ...TIME_PADRAO(),
        ...Array.from({ length: semData }, (_, i) =>
          ativo(`sem-data-${i}`, "sem-data", "Operações"),
        ),
      ]);
      render(<Tela />);
      await lido();
      const b = bloco("Tempo de casa");
      expect(b).toHaveTextContent(
        "Há pessoas sem data de admissão legível; elas não entram no cálculo.",
      );
      expect(b).not.toHaveTextContent(/\b[12] pessoas? sem data/);
    },
  );

  it("tempo de casa com 3 ou mais ativos, mas menos de 3 com data legível: o motivo é a falta de datas, não de pessoas ativas", async () => {
    servidorDeAtivos([
      ...Array.from({ length: 2 }, (_, i) =>
        ativo(`com-data-${i}`, "2025-05-09", "Operações"),
      ),
      ...Array.from({ length: 3 }, (_, i) =>
        ativo(`sem-data-${i}`, "sem-data", "Operações"),
      ),
    ]);
    render(<Tela />);
    await lido();
    const b = bloco("Tempo de casa");
    expect(b).toHaveTextContent(
      "Com menos de 3 pessoas com data de admissão legível, o tempo de casa não é mostrado para não identificar ninguém.",
    );
    expect(b).not.toHaveTextContent("menos de 3 pessoas ativas");
    // A Distribuição, ao lado, mostra as 5 pessoas ativas.
    expect(bloco("Distribuição do time")).toHaveTextContent("5 pessoas ativas");
  });

  it("menos de 3 pessoas ativas: o tempo de casa diz que são poucas pessoas ativas", async () => {
    servidorDeAtivos(TIME_PADRAO().slice(0, 2));
    render(<Tela />);
    await lido();
    expect(bloco("Tempo de casa")).toHaveTextContent(
      "Com menos de 3 pessoas ativas, o tempo de casa não é mostrado",
    );
  });

  it("tempo de casa com 3 ou mais sem data legível: o número aparece, com concordância", async () => {
    servidorDeAtivos([
      ...TIME_PADRAO(),
      ...Array.from({ length: 3 }, (_, i) =>
        ativo(`sem-data-${i}`, "sem-data", "Operações"),
      ),
    ]);
    render(<Tela />);
    await lido();
    expect(bloco("Tempo de casa")).toHaveTextContent(
      "3 pessoas sem data de admissão legível não entram no cálculo.",
    );
  });

  it("tempo de casa usa o dia de hoje do navegador", async () => {
    vi.setSystemTime(new Date(2027, 4, 9, 12));
    render(<Tela ano={2027} />);
    await lido();
    expect(
      bloco("Tempo de casa").querySelector(".dashboard__destaque"),
    ).toHaveTextContent("2 anos na mediana");
  });

  it("dois departamentos com o mesmo nome: duas linhas, chave pelo id (sem aviso de chave repetida)", async () => {
    const comDepartamento = (id: string, depId: string) => {
      const a = ativo(id, "2025-05-09", "Operações");
      return {
        ...a,
        vinculos: [
          {
            ...a.vinculos[0]!,
            lotacaoVigente: {
              cargo: null,
              departamento: { id: depId, codigo: depId, nome: "Operações" },
            },
          },
        ],
      };
    };
    servidorDeAtivos([
      ...["a1", "a2", "a3"].map((id) => comDepartamento(id, "d-op-norte")),
      ...["b1", "b2", "b3"].map((id) => comDepartamento(id, "d-op-sul")),
    ]);
    const erros = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(<Tela />);
      await lido();
      expect(
        within(bloco("Distribuição do time"))
          .getAllByRole("listitem")
          .map((li) => li.textContent),
      ).toEqual(["Operações3 pessoas · 50%", "Operações3 pessoas · 50%"]);
      escolher("Distribuição do time", "Ver como tabela");
      expect(
        within(bloco("Distribuição do time")).getAllByRole("row"),
      ).toHaveLength(1 + 2 + 1);
      expect(erros.mock.calls.some((c) => /same key/i.test(String(c[0])))).toBe(
        false,
      );
    } finally {
      erros.mockRestore();
    }
  });

  it("menos de 3 pessoas ativas: os dois blocos não exibem nada, por privacidade", async () => {
    servidorDeAtivos(TIME_PADRAO().slice(0, 2));
    render(<Tela />);
    await lido();
    for (const nome of ["Distribuição do time", "Tempo de casa"]) {
      const b = bloco(nome);
      expect(within(b).getByText("Não exibido por privacidade")).toBeVisible();
      // T216 — o estado do bloco é o status padrão (neutro).
      expect(
        within(b)
          .getByText("Não exibido por privacidade")
          .closest(".evolli-badge"),
      ).toHaveClass("evolli-badge--neutral");
      expect(within(b).queryByRole("list")).toBeNull();
      expect(within(b).queryByRole("button")).toBeNull();
      expect(b).not.toHaveTextContent("Operações");
    }
  });

  it("mais de 2.000 pessoas ativas: aviso do limite, nenhum número parcial", async () => {
    let pedido = 0;
    servidorDosAtivos.mockImplementation(async () => {
      pedido += 1;
      return {
        itens: Array.from({ length: 100 }, (_, i) =>
          ativo(`x-${pedido}-${i}`, "2025-01-01", "Operações"),
        ),
        pagina: pedido,
        tamanhoPagina: 100,
        total: 5000,
        contadores: contadores(),
      };
    });
    render(<Tela />);
    await lido();
    expect(servidorDosAtivos).toHaveBeenCalledTimes(20);
    for (const nome of ["Distribuição do time", "Tempo de casa"]) {
      const b = bloco(nome);
      expect(b).toHaveTextContent(
        "Mais de 2.000 pessoas ativas: o limite desta visão.",
      );
      expect(within(b).queryByRole("list")).toBeNull();
      expect(b.querySelector(".dashboard__destaque")).toBeNull();
    }
  });

  it("enquanto lê: esqueleto visível, escondido do leitor (o status anuncia) — T252", async () => {
    servidorDosAtivos.mockReturnValue(new Promise(() => {}));
    render(<Tela />);
    const esqueleto = bloco("Distribuição do time").querySelector(
      ".ev-esqueleto",
    );
    expect(esqueleto).toHaveAttribute("aria-hidden", "true");
    expect(
      within(bloco("Distribuição do time")).queryByRole("status"),
    ).toBeNull();
    // As outras leituras chegam; a do time continua pendente e o bloco segue
    // com o esqueleto.
    await waitFor(() =>
      expect(bloco(SERIE).querySelector(".dashboard__totais")).not.toBeNull(),
    );
    expect(
      bloco("Distribuição do time").querySelector(".ev-esqueleto"),
    ).toBeVisible();
  });

  it("leitura falha: um único alerta e uma única nova tentativa; sucesso leva o foco à Distribuição e anuncia", async () => {
    servidorDosAtivos.mockRejectedValueOnce(new Error("rede"));
    render(<Tela />);
    await lido();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as pessoas ativas de hoje.",
    );
    expect(
      screen.getAllByRole("button", { name: /Tentar de novo/ }),
    ).toHaveLength(1);
    expect(
      within(bloco("Distribuição do time")).getByRole("alert"),
    ).toBeVisible();
    // Tempo de casa diz que depende da mesma leitura, sem repetir o alerta.
    expect(bloco("Tempo de casa")).toHaveTextContent(
      "Depende da leitura das pessoas ativas de hoje",
    );
    expect(
      bloco("Tempo de casa").querySelector(".dashboard__faixas"),
    ).toBeNull();
    // O resto do Dashboard segue com os seus números.
    expect(indicador("Colaboradores ativos")).toHaveTextContent("12 pessoas");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Tentar de novo as pessoas ativas de hoje",
      }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { level: 2, name: "Distribuição do time" }),
      ).toHaveFocus(),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(
      /Distribuição e tempo de casa lidos em/,
    );
    expect(bloco("Tempo de casa")).toHaveTextContent("na mediana");
  });

  it("clique repetido na nova tentativa durante a leitura não pede de novo", async () => {
    servidorDosAtivos.mockRejectedValueOnce(new Error("rede"));
    render(<Tela />);
    await lido();
    const pendente = adiada<ListagemColaboradoresApi>();
    servidorDosAtivos.mockReturnValueOnce(pendente.promessa);
    const tentar = screen.getByRole("button", {
      name: "Tentar de novo as pessoas ativas de hoje",
    });
    fireEvent.click(tentar);
    fireEvent.click(tentar);
    expect(servidorDosAtivos).toHaveBeenCalledTimes(2);
    expect(tentar).toHaveAttribute("aria-disabled", "true");
    await act(async () => {
      pendente.resolver({
        itens: TIME_PADRAO(),
        pagina: 1,
        tamanhoPagina: 100,
        total: 10,
        contadores: contadores(),
      });
    });
    expect(bloco("Distribuição do time")).toHaveTextContent("10 pessoas");
  });

  it("resposta atrasada de uma leitura anterior do time é descartada", async () => {
    const antiga = adiada<ListagemColaboradoresApi>();
    servidorDosAtivos.mockReturnValueOnce(antiga.promessa);
    const { rerender } = render(<Tela ano={2026} />);
    rerender(<Tela ano={2025} />);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        /Dashboard de 2025 lido em/,
      ),
    );
    expect(bloco("Distribuição do time")).toHaveTextContent(
      "10 pessoas ativas",
    );
    await act(async () => {
      antiga.resolver({
        itens: Array.from({ length: 4 }, (_, i) =>
          ativo(`velho-${i}`, "2020-01-01", "Antigo"),
        ),
        pagina: 1,
        tamanhoPagina: 100,
        total: 4,
        contadores: contadores(),
      });
    });
    expect(bloco("Distribuição do time")).toHaveTextContent(
      "10 pessoas ativas",
    );
    expect(screen.queryByText("Antigo")).toBeNull();
  });

  it("desmontagem no meio da leitura do time: nenhuma página a mais, nada atualizado", async () => {
    const primeira = adiada<ListagemColaboradoresApi>();
    servidorDosAtivos.mockReturnValueOnce(primeira.promessa);
    const erros = vi.spyOn(console, "error").mockImplementation(() => {});
    const { unmount } = render(<Tela />);
    await waitFor(() => expect(servidorDosAtivos).toHaveBeenCalledTimes(1));
    unmount();
    await act(async () => {
      primeira.resolver({
        itens: Array.from({ length: 100 }, (_, i) =>
          ativo(`p-${i}`, "2025-01-01", "Operações"),
        ),
        pagina: 1,
        tamanhoPagina: 100,
        total: 300,
        contadores: contadores(),
      });
    });
    expect(servidorDosAtivos).toHaveBeenCalledTimes(1);
    expect(erros).not.toHaveBeenCalled();
    erros.mockRestore();
  });
});

describe("T207 — eNPS e Quem é o time: indisponíveis", () => {
  it.each([
    ["eNPS", /não tem pesquisas internas/],
    ["Quem é o time", /dados pessoais restritos/],
  ])(
    "%s: selo em texto, explicação, nenhum número, gráfico ou ação",
    async (titulo, texto) => {
      render(<Tela />);
      await lido();
      const b = bloco(titulo);
      expect(within(b).getByText("Indisponível no Evolli")).toBeVisible();
      expect(b).toHaveTextContent(texto);
      expect(b.textContent).not.toMatch(/\d/);
      expect(b.textContent).not.toMatch(/%/);
      expect(within(b).queryByRole("button")).toBeNull();
      expect(within(b).queryByRole("link")).toBeNull();
      expect(b.querySelector("svg, canvas, img, ul, table")).toBeNull();
    },
  );
});

describe("T207 — Visão Geral em 375 px (CSS)", () => {
  const css = () =>
    readFileSync("src/screens/dashboard/DashboardScreen.css", "utf8");
  /** Todas as declarações de um seletor exato, somadas. */
  const regra = (seletor: string) => {
    const escapado = seletor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [
      ...css().matchAll(new RegExp(`(^|\\n)${escapado}\\s*\\{([^}]*)\\}`, "g")),
    ]
      .map((m) => m[2])
      .join("\n");
  };

  it("painel do mês: na vaga do gráfico, no fluxo (sem posição absoluta nem camada), largura limitada ao espaço do lado escolhido", () => {
    const dica = regra(".dashboard__dica-mes");
    expect(dica).not.toMatch(/position:\s*(absolute|fixed)/);
    expect(dica).not.toMatch(/z-index/);
    expect(dica).toMatch(
      /max-width:\s*min\(\s*16rem,\s*calc\(var\(--espaco\) \/ var\(--colunas\) \* 100% - var\(--space-xxs\)\)\s*\)/,
    );
    // Um mês só ou sem largura útil: a largura da vaga, abaixo das colunas.
    const abaixo = regra(".dashboard__dica-mes--abaixo");
    expect(abaixo).toMatch(/max-width:\s*100%/);
    // O painel recebe o ponteiro (WCAG 1.4.13): sem `pointer-events: none`.
    expect(dica).not.toMatch(/pointer-events:\s*none/);
    // G1/H1 — na vaga abaixo da faixa das colunas, sem cobrir mês nem bloco.
    expect(regra(".dashboard__vaga-do-painel")).toMatch(/min-height:\s*calc\(/);
    // "depois": começa na borda esquerda do próprio mês.
    expect(regra(".dashboard__dica-mes--depois")).toMatch(
      /left:\s*calc\(var\(--coluna\) \/ var\(--colunas\) \* 100%\)/,
    );
    // "antes": termina na borda direita do próprio mês.
    expect(regra(".dashboard__dica-mes--antes")).toMatch(
      /right:\s*calc\(\s*\(var\(--colunas\) - var\(--coluna\) - 1\) \/ var\(--colunas\) \* 100%\s*\)/,
    );
  });

  it("grade e quadro em uma coluna que encolhe; faixas quebram em duas linhas no celular", () => {
    expect(regra(".dashboard__grade")).toMatch(
      /grid-template-columns:\s*minmax\(0,\s*1fr\)/,
    );
    expect(regra(".dashboard__quadro-topo")).toMatch(
      /grid-template-columns:\s*minmax\(0,\s*1fr\)/,
    );
    expect(css()).toMatch(
      /@media \(max-width: 40rem\)\s*\{\s*\.dashboard__faixa\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*auto;/,
    );
    expect(regra(".dashboard__grupo-nome")).toMatch(
      /overflow-wrap:\s*anywhere/,
    );
  });
});

// ---------------------------------------------------------------------------
// T207 — refino: título e informação do quadro, menu de ações, vistas,
// CSV e PDF reais, e os mesmos números em todas as formas.
// ---------------------------------------------------------------------------

const acoesDo = (nome: string) =>
  screen.getByRole("button", { name: `Ações: ${nome}` });

function escolher(nomeDoBloco: string, acao: string) {
  fireEvent.click(acoesDo(nomeDoBloco));
  fireEvent.click(screen.getByRole("menuitem", { name: acao }));
}

/** Captura o arquivo baixado: conteúdo (com o BOM), nome e tipo. */
async function capturarDownload(acao: () => void) {
  const original = {
    criar: URL.createObjectURL,
    revogar: URL.revokeObjectURL,
  };
  const blobs: Blob[] = [];
  URL.createObjectURL = vi.fn((b: Blob) => {
    blobs.push(b);
    return "blob:sintetico";
  }) as typeof URL.createObjectURL;
  const revogadas: string[] = [];
  URL.revokeObjectURL = vi.fn((url: string) => {
    revogadas.push(url);
  });
  const nomes: string[] = [];
  const clique = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(function (this: HTMLAnchorElement) {
      nomes.push(this.download);
    });
  try {
    acao();
    // T242 (R-227): o arquivo sai depois do registro na trilha (assíncrono).
    await waitFor(() => expect(nomes.length).toBeGreaterThan(0));
  } finally {
    clique.mockRestore();
  }
  const blob = blobs[0]!;
  const bytes = await new Promise<ArrayBuffer>((ok) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(leitor.result as ArrayBuffer);
    leitor.readAsArrayBuffer(blob);
  });
  // A exportação libera o endereço num temporizador: o ambiente só volta ao
  // original depois dessa liberação (no jsdom, `revokeObjectURL` não existe;
  // restaurar antes deixaria o temporizador chamar `undefined`).
  await waitFor(() => expect(revogadas).toHaveLength(nomes.length));
  URL.createObjectURL = original.criar;
  URL.revokeObjectURL = original.revogar;
  return {
    texto: new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes),
    nome: nomes[0],
    tipo: blob.type,
    downloads: nomes.length,
    revogadas,
  };
}

const linhasDoCsv = (texto: string) =>
  texto
    .replace(/^\uFEFF/, "")
    .split("\r\n")
    .filter((l) => l.length > 0)
    .map((l) => l.split(";"));

describe("T207 — Quadro de colaboradores: título, subtítulo e informação", () => {
  const info = () =>
    screen.getByRole("button", {
      name: "Como calculamos: quadro de colaboradores",
    });
  const painelDaInfo = () =>
    document.getElementById(info().getAttribute("aria-controls")!)!;

  it("título e subtítulo do quadro; informação fechada, ligada ao painel", async () => {
    render(<Tela />);
    await lido();
    const quadro = bloco(SERIE);
    expect(
      within(quadro).getByRole("heading", { level: 2, name: SERIE }),
    ).toBeVisible();
    expect(quadro).toHaveTextContent(
      "Pessoas ativas no fim de cada mês e quem entrou e saiu",
    );
    expect(info()).toHaveAttribute("aria-expanded", "false");
    expect(painelDaInfo()).not.toBeVisible();
  });

  it("foco abre, Escape fecha e o foco fica no botão; foco fora fecha", async () => {
    render(<Tela />);
    await lido();
    act(() => info().focus());
    expect(info()).toHaveAttribute("aria-expanded", "true");
    expect(painelDaInfo()).toBeVisible();
    fireEvent.keyDown(info(), { key: "Escape" });
    expect(info()).toHaveAttribute("aria-expanded", "false");
    expect(painelDaInfo()).not.toBeVisible();
    expect(info()).toHaveFocus();

    act(() => {
      info().blur();
      info().focus();
    });
    expect(painelDaInfo()).toBeVisible();
    act(() =>
      screen.getByRole("heading", { level: 2, name: "Resumo do time" }).focus(),
    );
    expect(painelDaInfo()).not.toBeVisible();
  });

  it("aberto pelo ponteiro, com o foco em outro lugar: Escape fecha (1.4.13) e o foco não sai de onde estava", async () => {
    render(<Tela />);
    await lido();
    const resumo = screen.getByRole("heading", {
      level: 2,
      name: "Resumo do time",
    });
    act(() => resumo.focus());
    fireEvent.mouseEnter(info().parentElement!);
    expect(painelDaInfo()).toBeVisible();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(painelDaInfo()).not.toBeVisible();
    expect(resumo).toHaveFocus();
    // Fixado pelo clique, também fecha.
    fireEvent.click(info());
    act(() => resumo.focus());
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(painelDaInfo()).not.toBeVisible();
    expect(resumo).toHaveFocus();
  });

  it("pressionar o botão e soltar fora (sem clique) não impede o foco pelo teclado de abrir depois", async () => {
    render(<Tela />);
    await lido();
    fireEvent.pointerDown(info());
    fireEvent.mouseDown(info());
    act(() =>
      screen.getByRole("heading", { level: 2, name: "Resumo do time" }).focus(),
    );
    act(() => info().focus());
    expect(info()).toHaveAttribute("aria-expanded", "true");
    expect(painelDaInfo()).toBeVisible();
  });

  it("foco e clique pelo teclado: o primeiro Enter fixa, o segundo fecha", async () => {
    render(<Tela />);
    await lido();
    act(() => info().focus());
    fireEvent.click(info());
    expect(painelDaInfo()).toBeVisible();
    fireEvent.click(info());
    expect(painelDaInfo()).not.toBeVisible();
    expect(info()).toHaveFocus();
  });

  it("ponteiro: passar abre e sair fecha; clique fixa; clique de novo ou clique fora fecham", async () => {
    render(<Tela />);
    await lido();
    const raiz = info().parentElement!;
    fireEvent.mouseEnter(raiz);
    expect(painelDaInfo()).toBeVisible();
    fireEvent.mouseLeave(raiz);
    expect(painelDaInfo()).not.toBeVisible();

    fireEvent.mouseEnter(raiz);
    fireEvent.mouseDown(info());
    fireEvent.click(info());
    fireEvent.mouseLeave(raiz);
    expect(painelDaInfo()).toBeVisible();
    fireEvent.click(info());
    expect(painelDaInfo()).not.toBeVisible();

    fireEvent.mouseDown(info());
    fireEvent.click(info());
    expect(painelDaInfo()).toBeVisible();
    fireEvent.mouseDown(document.body);
    expect(painelDaInfo()).not.toBeVisible();
  });

  it("o painel explica só o que existe: entradas e saídas reais; ativos no fim e turnover aguardam fonte — sem região viva nem anúncio", async () => {
    render(<Tela />);
    await lido();
    const status = screen.getByRole("status");
    const antes = status.textContent;
    act(() => info().focus());
    const painel = painelDaInfo();
    expect(painel).toHaveTextContent("Como calculamos");
    expect(painel).toHaveTextContent(
      "Entradas: admissões efetivadas com vigência no mês",
    );
    expect(painel).toHaveTextContent("Saídas: desligamentos efetivados");
    // T247 (AJ-22): a regra de ativos no fim e do turnover do mês.
    expect(painel).toHaveTextContent(
      "Ativos no fim: admitidas até o fim do mês e sem desligamento até ele",
    );
    expect(painel).toHaveTextContent(
      "Turnover do mês: saídas ÷ média das pessoas ativas no início e no fim do mês",
    );
    expect(painel).not.toHaveAttribute("aria-live");
    expect(painel.closest("[aria-live]")).toBeNull();
    expect(painel).not.toHaveAttribute("role");
    expect(status.textContent).toBe(antes);
  });
});

describe("T207 — menu de ações do quadro", () => {
  it("botão de menu com nome e estado; abrir leva o foco à primeira ação, com descrição", async () => {
    render(<Tela />);
    await lido();
    const botao = acoesDo(SERIE);
    expect(botao).toHaveAttribute("aria-haspopup", "menu");
    expect(botao).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(botao);
    expect(botao).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: `Ações: ${SERIE}` });
    const itens = within(menu).getAllByRole("menuitem");
    expect(
      itens.map(
        (i) =>
          document.getElementById(i.getAttribute("aria-labelledby")!)!
            .textContent,
      ),
    ).toEqual(["Ver como tabela", "Baixar CSV", "Exportar PDF"]);
    expect(itens[0]).toHaveFocus();
    expect(itens[2]).toHaveAccessibleDescription(
      "Abre a impressão do navegador; no destino, escolha Salvar como PDF",
    );
    expect(itens.every((i) => i.tabIndex === -1)).toBe(true);
  });

  it("setas (com volta), Home e End; Escape fecha e devolve o foco ao botão", async () => {
    render(<Tela />);
    await lido();
    fireEvent.click(acoesDo(SERIE));
    const [tabela, csv, pdf] = screen.getAllByRole("menuitem");
    fireEvent.keyDown(tabela!, { key: "ArrowDown" });
    expect(csv).toHaveFocus();
    fireEvent.keyDown(csv!, { key: "End" });
    expect(pdf).toHaveFocus();
    fireEvent.keyDown(pdf!, { key: "ArrowDown" });
    expect(tabela).toHaveFocus();
    fireEvent.keyDown(tabela!, { key: "ArrowUp" });
    expect(pdf).toHaveFocus();
    fireEvent.keyDown(pdf!, { key: "Home" });
    expect(tabela).toHaveFocus();
    fireEvent.keyDown(tabela!, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(acoesDo(SERIE)).toHaveFocus();
    expect(acoesDo(SERIE)).toHaveAttribute("aria-expanded", "false");
  });

  it("seta para baixo no botão abre na primeira ação; seta para cima, na última", async () => {
    render(<Tela />);
    await lido();
    fireEvent.keyDown(acoesDo(SERIE), { key: "ArrowUp" });
    expect(
      screen.getByRole("menuitem", { name: "Exportar PDF" }),
    ).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Exportar PDF" }), {
      key: "Escape",
    });
    fireEvent.keyDown(acoesDo(SERIE), { key: "ArrowDown" });
    expect(
      screen.getByRole("menuitem", { name: "Ver como tabela" }),
    ).toHaveFocus();
  });

  it("clique fora, Tab e foco fora fecham o menu", async () => {
    render(<Tela />);
    await lido();
    fireEvent.click(acoesDo(SERIE));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(acoesDo(SERIE));
    fireEvent.keyDown(screen.getAllByRole("menuitem")[0]!, { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(acoesDo(SERIE));
    act(() =>
      screen.getByRole("heading", { level: 2, name: "Resumo do time" }).focus(),
    );
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("ao abrir, o menu nunca fica atrás do cabeçalho fixo, mesmo quando ele é mais alto que o normal (barra quebrada no celular)", async () => {
    const cabecalho = document.createElement("header");
    cabecalho.className = "app-shell__topbar";
    document.body.prepend(cabecalho);
    const retangulo = (topo: number, base: number) =>
      ({
        top: topo,
        bottom: base,
        left: 0,
        right: 0,
        width: 0,
        height: base - topo,
        x: 0,
        y: topo,
        toJSON: () => ({}),
      }) as DOMRect;
    const medir = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this === cabecalho) return retangulo(0, 180);
        if (this.getAttribute("role") === "menu") return retangulo(128, 330);
        if (this.classList.contains("dashboard__botao-acoes")) {
          return retangulo(100, 144);
        }
        return retangulo(0, 0);
      });
    const rolar = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    try {
      render(<Tela />);
      await lido();
      fireEvent.click(acoesDo(SERIE));
      // O botão (100) e o menu ficam abaixo de 180 + 8: a página sobe 88.
      expect(rolar).toHaveBeenCalledWith({ top: -88 });
    } finally {
      medir.mockRestore();
      rolar.mockRestore();
      cabecalho.remove();
    }
  });

  it("menu sem caixa desenhada (sem layout): a página não rola", async () => {
    const rolar = vi.spyOn(window, "scrollBy");
    try {
      render(<Tela />);
      await lido();
      fireEvent.click(acoesDo(SERIE));
      expect(screen.getByRole("menu")).toBeVisible();
      expect(rolar).not.toHaveBeenCalled();
    } finally {
      rolar.mockRestore();
    }
  });

  it("menu já visível abaixo do cabeçalho: a página não rola", async () => {
    const rolar = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const medir = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(
        () =>
          ({
            top: 300,
            bottom: 450,
            left: 0,
            right: 0,
            width: 0,
            height: 150,
            x: 0,
            y: 300,
            toJSON: () => ({}),
          }) as DOMRect,
      );
    try {
      render(<Tela />);
      await lido();
      fireEvent.click(acoesDo(SERIE));
      expect(rolar).not.toHaveBeenCalled();
    } finally {
      medir.mockRestore();
      rolar.mockRestore();
    }
  });

  it("clicar no botão com o menu aberto fecha o menu", async () => {
    render(<Tela />);
    await lido();
    fireEvent.click(acoesDo(SERIE));
    fireEvent.click(acoesDo(SERIE));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("Ver como tabela e Ver como gráfico: mesma ação, rótulo pela vista; foco volta ao botão; anúncio curto", async () => {
    render(<Tela />);
    await lido();
    escolher(SERIE, "Ver como tabela");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(acoesDo(SERIE)).toHaveFocus();
    expect(within(bloco(SERIE)).getByRole("table")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Quadro de colaboradores em tabela.",
    );
    fireEvent.click(acoesDo(SERIE));
    expect(
      screen.getByRole("menuitem", { name: "Ver como gráfico" }),
    ).toBeVisible();
    expect(
      screen.queryByRole("menuitem", { name: "Ver como tabela" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Ver como gráfico" }));
    expect(within(bloco(SERIE)).queryByRole("table")).toBeNull();
    expect(
      within(bloco(SERIE)).getByRole("group", { name: /por mês/ }),
    ).toBeVisible();
  });

  it("vista controlada por quem monta: avisa a troca e mostra o que recebe", async () => {
    const onTrocarVista = vi.fn();
    const { rerender } = render(
      <Tela onTrocarVista={onTrocarVista} vistas={{}} />,
    );
    await lido();
    escolher(SERIE, "Ver como tabela");
    expect(onTrocarVista).toHaveBeenCalledWith("quadro", "tabela");
    // Quem monta ainda não trocou: continua gráfico.
    expect(within(bloco(SERIE)).queryByRole("table")).toBeNull();
    rerender(<Tela onTrocarVista={onTrocarVista} vistas={EM_TABELA} />);
    expect(within(bloco(SERIE)).getByRole("table")).toBeVisible();
  });

  it("a vista escolhida segue ao trocar de ano (a leitura nova é desenhada nela)", async () => {
    const { rerender } = render(<Tela ano={2026} />);
    await lido();
    escolher(SERIE, "Ver como tabela");
    rerender(<Tela ano={2025} />);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        /Dashboard de 2025 lido em/,
      ),
    );
    expect(
      screen.getByRole("table", {
        name: "Quadro de colaboradores por mês, em 2025",
      }),
    ).toBeVisible();
  });

  it("só blocos com dado real têm menu: quadro, distribuição e tempo de casa — nunca cards nem blocos indisponíveis", async () => {
    render(<Tela />);
    await lido();
    expect(
      screen
        .getAllByRole("button", { name: /^Ações: / })
        .map((b) => b.textContent),
    ).toEqual([
      "Ações: Quadro de colaboradores",
      "Ações: Distribuição do time",
      "Ações: Tempo de casa",
    ]);
    for (const nome of ["eNPS", "Quem é o time"]) {
      expect(within(bloco(nome)).queryByRole("button")).toBeNull();
    }
    expect(
      within(bloco("Resumo do time")).queryByRole("button", { name: /^Ações/ }),
    ).toBeNull();
  });

  it("T214 — Exportar: ícone na barra, menu com CSV dos indicadores e impressão só da aba", async () => {
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<Tela />);
    await lido();
    const exportar = screen.getByRole("button", { name: "Exportar" });
    expect(exportar.closest(".dashboard__barra")).not.toBeNull();
    expect(exportar).toHaveAttribute("aria-haspopup", "menu");
    fireEvent.click(exportar);
    const menu = screen.getByRole("menu", { name: "Exportar" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.querySelector("span")?.textContent),
    ).toEqual(["Baixar CSV", "Imprimir ou salvar em PDF"]);

    const baixado = await capturarDownload(() =>
      fireEvent.click(within(menu).getAllByRole("menuitem")[0]!),
    );
    expect(baixado.nome).toBe("dashboard-empresa-sintetica-alfa-2026.csv");
    // O BOM (U+FEFF) no começo é o que faz a planilha ler UTF-8.
    const linhas = baixado.texto.slice(1).split("\r\n");
    expect(baixado.texto.codePointAt(0)).toBe(0xfeff);
    expect(linhas.slice(0, 6)).toEqual([
      "Indicador;Valor;Observação",
      "Colaboradores ativos (hoje);12;pessoas",
      "Em admissão (hoje);2;pessoas",
      "Entradas em 2026, até hoje;4;vínculos efetivados",
      "Saídas em 2026, até hoje;1;vínculos efetivados",
      "Saldo em 2026, até hoje;3;entradas menos saídas",
    ]);
    // Sem fonte, "—": nunca zero.
    // T247 (AJ-22): sem os indicadores do ano, "—" (nunca zero).
    expect(linhas).toContain(
      "Turnover no ano (%);—;saídas ÷ média de pessoas ativas",
    );
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Arquivo dashboard-empresa-sintetica-alfa-2026.csv baixado.",
      ),
    );

    fireEvent.click(exportar);
    fireEvent.click(
      within(screen.getByRole("menu", { name: "Exportar" })).getAllByRole(
        "menuitem",
      )[1]!,
    );
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    // Só a aba aberta vai para a impressão.
    expect(screen.getByRole("tabpanel")).toHaveAttribute("data-bloco-impresso");
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
  });

  it("T223 — Exportar: 'Relatório do ano em PDF' só para quem pode gerar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: unknown) =>
        String(url).includes("/indicadores")
          ? Promise.reject(new Error("rede"))
          : new Promise<Response>(() => {}),
      ),
    );
    try {
      render(<Tela podeGerarRelatorioAnual />);
      await lido();
      fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
      const item = within(
        screen.getByRole("menu", { name: "Exportar" }),
      ).getByRole("menuitem", { name: "Relatório do ano em PDF" });
      expect(item).toHaveAccessibleDescription(
        "Os 5 capítulos de 2026, em A4 deitado",
      );
      fireEvent.click(item);
      expect(
        await screen.findByRole("dialog", { name: "Relatório do ano 2026" }),
      ).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("carregando ou com falha: sem menu no quadro", async () => {
    vi.mocked(listarMovimentacoes).mockReturnValue(new Promise(() => {}));
    const { unmount } = render(<Tela />);
    expect(
      within(bloco(SERIE)).queryByRole("button", { name: /^Ações/ }),
    ).toBeNull();
    unmount();
    vi.mocked(listarMovimentacoes).mockRejectedValue(new Error("rede"));
    render(<Tela />);
    await waitFor(() =>
      expect(
        within(bloco(SERIE)).getByText(
          "Não foi possível carregar as movimentações de 2026.",
        ),
      ).toBeVisible(),
    );
    expect(
      within(bloco(SERIE)).queryByRole("button", { name: /^Ações/ }),
    ).toBeNull();
  });
});

describe("T207 — os mesmos números no gráfico, no painel, na tabela e no CSV", () => {
  it("cada mês: painel do gráfico = linha da tabela = linha do CSV; nenhuma linha a mais", async () => {
    render(<Tela />);
    await lido();
    // Gráfico: o painel de cada mês.
    const doGrafico: string[][] = [];
    const grupo = within(bloco(SERIE)).getByRole("group", { name: /por mês/ });
    for (const botao of within(grupo).getAllByRole("button")) {
      act(() => botao.focus());
      const dl = screen.getByRole("tooltip").querySelector("dl")!;
      const valor = (rotulo: string) =>
        [...dl.querySelectorAll("div")]
          .find((d) => d.querySelector("dt")?.textContent === rotulo)!
          .querySelector("dd")!.textContent!;
      doGrafico.push([
        valor("Ativos no fim"),
        valor("Entradas"),
        valor("Saídas"),
        valor("Turnover"),
      ]);
    }
    act(() => (document.activeElement as HTMLElement).blur());

    // Tabela.
    escolher(SERIE, "Ver como tabela");
    const corpo = within(within(bloco(SERIE)).getByRole("table")).getAllByRole(
      "rowgroup",
    )[1]!;
    const daTabela = within(corpo)
      .getAllByRole("row")
      .map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent!));

    // CSV.
    const { texto } = await capturarDownload(() =>
      escolher(SERIE, "Baixar CSV"),
    );
    const doCsv = linhasDoCsv(texto).slice(1);

    expect(doGrafico).toHaveLength(11);
    expect(daTabela).toHaveLength(11);
    expect(doCsv).toHaveLength(11);
    const comoNumero = (v: string) => (/indispon|—/.test(v) ? "sem fonte" : v);
    for (let i = 0; i < 11; i += 1) {
      const g = doGrafico[i]!.map(comoNumero);
      expect(daTabela[i]!.map(comoNumero)).toEqual(g);
      expect(doCsv[i]!.slice(1).map(comoNumero)).toEqual(g);
    }
    // Os números reais da série: janeiro 2/0, março 1/1, novembro 1/0.
    expect(doGrafico[0]).toEqual(["indisponível", "2", "0", "indisponível"]);
    expect(doGrafico[2]!.slice(1, 3)).toEqual(["1", "1"]);
    expect(doGrafico[10]!.slice(1, 3)).toEqual(["1", "0"]);
  });
});

describe("T207 — CSV real do quadro", () => {
  it("mesmo com o temporizador da liberação atrasado (máquina carregada), o ambiente só é restaurado depois dela — sem erro solto", async () => {
    render(<Tela />);
    await lido();
    const real = window.setTimeout.bind(window);
    const atrasar = vi
      .spyOn(window, "setTimeout")
      .mockImplementation(((
        fn: TimerHandler,
        ms?: number,
        ...resto: unknown[]
      ) =>
        real(
          fn,
          /revokeObjectURL/.test(String(fn)) ? 30 : ms,
          ...resto,
        )) as typeof window.setTimeout);
    try {
      const { revogadas } = await capturarDownload(() =>
        escolher(SERIE, "Baixar CSV"),
      );
      expect(revogadas).toEqual(["blob:sintetico"]);
    } finally {
      atrasar.mockRestore();
    }
  });

  it("arquivo com BOM, ponto e vírgula, cabeçalho claro, um mês por linha até hoje, empresa e ano no nome", async () => {
    render(<Tela />);
    await lido();
    const { texto, nome, tipo, downloads } = await capturarDownload(() =>
      escolher(SERIE, "Baixar CSV"),
    );
    expect(downloads).toBe(1);
    expect(nome).toBe(
      "quadro-de-colaboradores-empresa-sintetica-alfa-2026.csv",
    );
    expect(tipo).toBe("text/csv;charset=utf-8");
    expect(texto.startsWith("\uFEFF")).toBe(true);
    expect(texto.endsWith("\r\n")).toBe(true);
    const linhas = linhasDoCsv(texto);
    expect(linhas[0]).toEqual([
      "Mês",
      "Ativos no fim",
      "Entradas",
      "Saídas",
      "Turnover",
    ]);
    expect(linhas.slice(1).map((l) => l[0])).toEqual([
      "Janeiro de 2026",
      "Fevereiro de 2026",
      "Março de 2026",
      "Abril de 2026",
      "Maio de 2026",
      "Junho de 2026",
      "Julho de 2026",
      "Agosto de 2026",
      "Setembro de 2026",
      "Outubro de 2026",
      "Novembro de 2026",
    ]);
    expect(linhas[1]).toEqual(["Janeiro de 2026", "—", "2", "0", "—"]);
    // Nada inventado: sem total, sem dezembro (ainda não chegou), sem 0% como
    // ausência de dado e sem dado pessoal.
    expect(linhas).toHaveLength(12);
    expect(texto).not.toMatch(/Total|Dezembro|%/);
    expect(texto).not.toMatch(/Pessoa sintética/);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Arquivo quadro-de-colaboradores-empresa-sintetica-alfa-2026.csv baixado.",
    );
  });

  it("ano passado: os doze meses do ano e o ano no nome; na vista de tabela, o mesmo CSV", async () => {
    servidorDeMovimentacoes([
      mov("admissao", "2025-12-31"),
      mov("desligamento", "2025-02-01"),
    ]);
    render(<Tela ano={2025} vistas={EM_TABELA} />);
    await lido();
    const { texto, nome } = await capturarDownload(() =>
      escolher(SERIE, "Baixar CSV"),
    );
    expect(nome).toBe(
      "quadro-de-colaboradores-empresa-sintetica-alfa-2025.csv",
    );
    const linhas = linhasDoCsv(texto);
    expect(linhas).toHaveLength(13);
    expect(linhas[2]).toEqual(["Fevereiro de 2025", "—", "0", "1", "—"]);
    expect(linhas[12]).toEqual(["Dezembro de 2025", "—", "1", "0", "—"]);
  });

  it("outra empresa: o nome dela no arquivo", async () => {
    render(<Tela empresaAtiva={{ nome: "Empresa Sintética Beta" }} />);
    await lido();
    const { nome } = await capturarDownload(() =>
      escolher(SERIE, "Baixar CSV"),
    );
    expect(nome).toBe(
      "quadro-de-colaboradores-empresa-sintetica-beta-2026.csv",
    );
  });
});

describe("T207 — Exportar PDF (impressão do navegador)", () => {
  it("imprime só o quadro, na vista escolhida, e desfaz tudo depois da impressão", async () => {
    render(<Tela vistas={EM_TABELA} />);
    await lido();
    const quadro = bloco(SERIE);
    let naHora: {
      classe: boolean;
      bloco: boolean;
      foraResumo: boolean;
      foraDistribuicao: boolean;
      tabela: boolean;
      cabecalho: string | null;
    } | null = null;
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {
      naHora = {
        classe: document.documentElement.classList.contains(
          "evolli-imprimindo-bloco",
        ),
        bloco: quadro.hasAttribute("data-bloco-impresso"),
        foraResumo: bloco("Resumo do time").hasAttribute(
          "data-fora-da-impressao",
        ),
        foraDistribuicao: bloco("Distribuição do time")
          .closest(".dashboard__grade")!
          .hasAttribute("data-fora-da-impressao"),
        tabela: within(quadro).queryByRole("table") !== null,
        cabecalho:
          quadro.querySelector(".dashboard__so-impressao")?.textContent ?? null,
      };
    });
    escolher(SERIE, "Exportar PDF");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Impressão aberta só com o Quadro de colaboradores. No destino, escolha Salvar como PDF.",
      ),
    );
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    expect(naHora).toEqual({
      classe: true,
      bloco: true,
      foraResumo: true,
      foraDistribuicao: true,
      tabela: true,
      cabecalho:
        "Empresa Sintética Alfa · Quadro de colaboradores · Janeiro a Novembro de 2026",
    });
    // O próprio quadro e o caminho até ele ficam na impressão.
    let no: HTMLElement | null = quadro;
    while (no) {
      expect(no).not.toHaveAttribute("data-fora-da-impressao");
      no = no.parentElement;
    }

    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(document.querySelector("[data-fora-da-impressao]")).toBeNull();
    expect(document.querySelector("[data-bloco-impresso]")).toBeNull();
    expect(
      document.documentElement.classList.contains("evolli-imprimindo-bloco"),
    ).toBe(false);
    imprimir.mockRestore();
  });

  it("navegador sem 'afterprint': desmontar a tela remove as marcações da impressão", async () => {
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
    const { unmount } = render(<Tela />);
    await lido();
    escolher(SERIE, "Exportar PDF");
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    expect(document.querySelector("[data-fora-da-impressao]")).not.toBeNull();
    unmount();
    expect(document.querySelector("[data-fora-da-impressao]")).toBeNull();
    expect(document.querySelector("[data-bloco-impresso]")).toBeNull();
    expect(
      document.documentElement.classList.contains("evolli-imprimindo-bloco"),
    ).toBe(false);
    imprimir.mockRestore();
  });

  it("navegador sem 'afterprint': trocar de aba remove as marcações (o Ctrl+P seguinte imprime a página)", async () => {
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
    const { rerender } = render(<Tela aba="visao-geral" />);
    await lido();
    escolher(SERIE, "Exportar PDF");
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    rerender(<Tela aba="pessoas" />);
    expect(document.querySelector("[data-fora-da-impressao]")).toBeNull();
    expect(
      document.documentElement.classList.contains("evolli-imprimindo-bloco"),
    ).toBe(false);
    imprimir.mockRestore();
  });

  it("em janeiro do ano corrente, o cabeçalho da impressão diz só o mês (sem 'Janeiro a Janeiro')", async () => {
    vi.setSystemTime(new Date(2026, 0, 20, 12));
    servidorDeMovimentacoes([mov("admissao", "2026-01-10")]);
    let cabecalho: string | null = null;
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {
      cabecalho =
        document.querySelector("[data-bloco-impresso] .dashboard__so-impressao")
          ?.textContent ?? null;
    });
    render(<Tela />);
    await lido();
    escolher(SERIE, "Exportar PDF");
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    expect(cabecalho).toBe(
      "Empresa Sintética Alfa · Quadro de colaboradores · Janeiro de 2026",
    );
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    imprimir.mockRestore();
  });

  it("tela desmontada antes de a impressão abrir: nada é impresso nem marcado", async () => {
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
    const { unmount } = render(<Tela />);
    await lido();
    escolher(SERIE, "Exportar PDF");
    unmount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(imprimir).not.toHaveBeenCalled();
    expect(document.querySelector("[data-fora-da-impressao]")).toBeNull();
    imprimir.mockRestore();
  });
});

describe("T207 — Distribuição e Tempo de casa: gráfico, tabela e exportações", () => {
  it("distribuição em tabela: os mesmos grupos do gráfico, com o grupo neutro e sem nome de grupo pequeno", async () => {
    render(<Tela />);
    await lido();
    const doGrafico = within(bloco("Distribuição do time"))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    escolher("Distribuição do time", "Ver como tabela");
    const tabela = within(bloco("Distribuição do time")).getByRole("table", {
      name: "Pessoas ativas hoje por departamento",
    });
    const linhas = within(tabela)
      .getAllByRole("row")
      .map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));
    expect(linhas).toEqual([
      ["Grupo", "Pessoas", "Percentual"],
      ["Operações", "5", "50%"],
      [GRUPO_NEUTRO_DO_TESTE, "5", "50%"],
      ["Total", "10", "100%"],
    ]);
    expect(doGrafico).toEqual([
      "Operações5 pessoas · 50%",
      `${GRUPO_NEUTRO_DO_TESTE}5 pessoas · 50%`,
    ]);
    expect(
      within(bloco("Distribuição do time")).queryByRole("list"),
    ).toBeNull();
    expect(screen.queryByText(/Jurídico/)).toBeNull();
  });

  it("distribuição em CSV: os mesmos grupos, sem nome de pessoa nem de grupo pequeno", async () => {
    render(<Tela />);
    await lido();
    const { texto, nome } = await capturarDownload(() =>
      escolher("Distribuição do time", "Baixar CSV"),
    );
    expect(nome).toBe("distribuicao-do-time-empresa-sintetica-alfa-hoje.csv");
    expect(linhasDoCsv(texto)).toEqual([
      ["Grupo", "Pessoas", "Percentual"],
      ["Operações", "5", "50%"],
      [GRUPO_NEUTRO_DO_TESTE, "5", "50%"],
    ]);
    expect(texto).not.toMatch(/Jurídico|Pessoa sintética/);
  });

  it("tempo de casa em tabela e em CSV: as mesmas faixas agrupadas do gráfico", async () => {
    render(<Tela />);
    await lido();
    escolher("Tempo de casa", "Ver como tabela");
    const tabela = within(bloco("Tempo de casa")).getByRole("table", {
      name: "Pessoas ativas hoje por tempo de casa",
    });
    expect(
      within(tabela)
        .getAllByRole("row")
        .map((r) =>
          [...r.querySelectorAll("th, td")].map((c) => c.textContent),
        ),
    ).toEqual([
      ["Faixa de tempo de casa", "Pessoas", "Percentual"],
      ["Menos de 1 ano", "4", "40%"],
      ["1 ano ou mais", "6", "60%"],
      ["Total", "10", "100%"],
    ]);
    expect(bloco("Tempo de casa")).toHaveTextContent(
      "1 ano e 6 meses na mediana",
    );
    const { texto } = await capturarDownload(() =>
      escolher("Tempo de casa", "Baixar CSV"),
    );
    expect(linhasDoCsv(texto)).toEqual([
      ["Faixa de tempo de casa", "Pessoas", "Percentual"],
      ["Menos de 1 ano", "4", "40%"],
      ["1 ano ou mais", "6", "60%"],
    ]);
  });

  it("imprimir a distribuição: só ela vai para a impressão", async () => {
    render(<Tela />);
    await lido();
    const alvo = bloco("Distribuição do time");
    let soEla = false;
    const imprimir = vi.spyOn(window, "print").mockImplementation(() => {
      soEla =
        alvo.hasAttribute("data-bloco-impresso") &&
        bloco("eNPS").hasAttribute("data-fora-da-impressao") &&
        bloco(SERIE).hasAttribute("data-fora-da-impressao");
    });
    escolher("Distribuição do time", "Exportar PDF");
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    expect(soEla).toBe(true);
    act(() => {
      window.dispatchEvent(new Event("afterprint"));
    });
    expect(document.querySelector("[data-fora-da-impressao]")).toBeNull();
    imprimir.mockRestore();
  });

  it("menos de 3 pessoas, teto ou falha: sem menu nos blocos do time", async () => {
    servidorDeAtivos(TIME_PADRAO().slice(0, 2));
    render(<Tela />);
    await lido();
    for (const nome of ["Distribuição do time", "Tempo de casa"]) {
      expect(
        within(bloco(nome)).queryByRole("button", { name: /^Ações/ }),
      ).toBeNull();
    }
  });
});

describe("T207 — refino em 375 px (CSS)", () => {
  const css = () =>
    readFileSync("src/screens/dashboard/DashboardScreen.css", "utf8");
  const regra = (seletor: string) => {
    const escapado = seletor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [
      ...css().matchAll(new RegExp(`(^|\\n)${escapado}\\s*\\{([^}]*)\\}`, "g")),
    ]
      .map((m) => m[2])
      .join("\n");
  };

  it("menu: dentro do bloco, abaixo do cabeçalho fixo (camada baixa), largura limitada à tela, alvos de 44 px", () => {
    const menu = regra(".dashboard__menu");
    expect(menu).toMatch(/position:\s*absolute/);
    expect(menu).toMatch(/right:\s*0/);
    expect(menu).toMatch(/z-index:\s*5;/);
    expect(menu).toMatch(/max-width:\s*min\(20rem,\s*calc\(100vw/);
    expect(menu).toMatch(/scroll-margin-top:\s*calc\(var\(--topbar-altura/);
    expect(regra(".dashboard__menu-item")).toMatch(
      /min-height:\s*var\(--touch-target\)/,
    );
    expect(regra(".dashboard__botao-acoes")).toMatch(
      /min-width:\s*var\(--touch-target\)/,
    );
  });

  it("painel de informação: preso ao cabeçalho do bloco, à esquerda, nunca mais largo que o bloco", () => {
    expect(regra(".dashboard__bloco-cabeca")).toMatch(/position:\s*relative/);
    const painel = regra(".dashboard__info-painel");
    expect(painel).toMatch(/position:\s*absolute/);
    expect(painel).toMatch(/left:\s*0/);
    expect(painel).toMatch(/max-width:\s*min\(28rem,\s*100%\)/);
    expect(painel).toMatch(/z-index:\s*4;/);
  });

  it("título da tela fora da vista onde a barra do shell mostra o nome (acima de 640 px); visível abaixo", () => {
    const bloco = css().match(
      /@media \(min-width: 641px\) \{\s*\.dashboard__titulo \{([^}]*)\}/,
    );
    expect(bloco).not.toBeNull();
    expect(bloco![1]).toMatch(/position:\s*absolute/);
    expect(bloco![1]).toMatch(/clip:\s*rect\(0 0 0 0\)/);
    expect(bloco![1]).not.toMatch(/display:\s*none|visibility:\s*hidden/);
    // O mesmo corte do shell: a barra esconde o nome em até 640 px.
    expect(readFileSync("src/app/app-shell.css", "utf8")).toMatch(
      /@media \(max-width: 640px\) \{[^@]*\.app-shell__tela-atual \{\s*display: none;/,
    );
  });

  it("tabela do quadro rola no próprio quadro; impressão esconde menu e informação", () => {
    expect(regra(".dashboard__quadro")).toMatch(/overflow-x:\s*auto/);
    expect(css()).toMatch(
      /\[data-bloco-impresso\] \.dashboard__sem-impressao,[\s\S]*display:\s*none !important/,
    );
    expect(css()).toMatch(
      /\.evolli-imprimindo-bloco \[data-fora-da-impressao\]\s*\{\s*display:\s*none !important;/,
    );
  });
});

describe("T207 — hora da leitura: uma vez só em cada aba", () => {
  /** Os nós visíveis cujo texto próprio fala da leitura. */
  const horasVisiveis = () =>
    [...document.querySelectorAll<HTMLElement>(".dashboard *")]
      .filter((no) => !no.closest(".dashboard__so-leitor"))
      .filter((no) =>
        [...no.childNodes].some(
          (filho) =>
            filho.nodeType === Node.TEXT_NODE &&
            /lidos? em|ainda não lido/i.test(filho.textContent ?? ""),
        ),
      );

  it("Visão Geral: no card do Resumo, com a marca verde-água; nada ao lado de Atualizar", async () => {
    render(<Tela />);
    await lido();
    const horas = horasVisiveis();
    expect(horas.map((no) => no.textContent)).toEqual([
      expect.stringMatching(
        /^Dados lidos em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/,
      ),
    ]);
    expect(bloco("Resumo do time")).toContainElement(horas[0]!);
    expect(horas[0]).toHaveClass("dashboard__selo--leitura");
    const barra = document.querySelector<HTMLElement>(".dashboard__leitura")!;
    expect(
      within(barra).getByRole("button", { name: "Atualizar" }),
    ).toBeVisible();
    expect(barra.textContent).not.toMatch(/lido/i);
  });

  it("antes da primeira leitura, o card diz que ainda não leu", () => {
    vi.mocked(listarMovimentacoes).mockReturnValue(new Promise(() => {}));
    servidorDosContadores.mockReturnValue(new Promise(() => {}));
    servidorDosAtivos.mockReturnValue(new Promise(() => {}));
    render(<Tela />);
    expect(horasVisiveis().map((no) => no.textContent)).toEqual([
      "Ainda não lido",
    ]);
  });

  it.each(["pessoas", "movimentacao"] as const)(
    "%s (sem Resumo): a hora fica ao lado de Atualizar, uma vez só",
    async (aba) => {
      render(<Tela aba={aba} />);
      await lido();
      const horas = horasVisiveis();
      expect(horas.map((no) => no.textContent)).toEqual([
        expect.stringMatching(/^Lido em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/),
      ]);
      expect(document.querySelector(".dashboard__leitura")!).toContainElement(
        horas[0]!,
      );
    },
  );

  it("CSS: a marca verde-água é decorativa (antes do texto), e o texto não é verde-água", () => {
    const css = readFileSync(
      "src/screens/dashboard/DashboardScreen.css",
      "utf8",
    );
    const antes = css.match(/\n\.dashboard__selo--leitura::before \{([^}]*)\}/);
    expect(antes![1]).toMatch(/content:\s*""/);
    expect(antes![1]).toMatch(/background:\s*var\(--evolli-verde-agua\)/);
    const selo = css.match(/\n\.dashboard__selo--leitura \{([^}]*)\}/);
    expect(selo![1]).not.toMatch(/color:\s*var\(--evolli-verde-agua/);
    // Logo depois do título do card, à esquerda (não empurrado para a borda).
    const topo = css.match(/\n\.dashboard__resumo-topo \{([^}]*)\}/);
    expect(topo![1]).toMatch(/justify-content:\s*flex-start/);
  });
});

// ---------------------------------------------------------------------------
// T242 (R-227) — toda exportação do Dashboard (CSV e impressão) é registrada
// na trilha antes de sair; sem o registro, nada sai e o status avisa.
// ---------------------------------------------------------------------------

describe("T242 — exportações do Dashboard registradas na trilha (R-227)", () => {
  /** Simula o download: o arquivo "sai" quando o endereço é criado. */
  function simularDownload() {
    const original = {
      criar: URL.createObjectURL,
      revogar: URL.revokeObjectURL,
    };
    const criar = vi.fn(() => "blob:sintetico");
    const revogar = vi.fn();
    URL.createObjectURL = criar as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = revogar;
    const clique = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    return {
      criar,
      async restaurar() {
        if (criar.mock.calls.length > 0) {
          await waitFor(() => expect(revogar).toHaveBeenCalled());
        }
        clique.mockRestore();
        URL.createObjectURL = original.criar;
        URL.revokeObjectURL = original.revogar;
      },
    };
  }

  function escolherNoExportar(posicao: number) {
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    fireEvent.click(
      within(screen.getByRole("menu", { name: "Exportar" })).getAllByRole(
        "menuitem",
      )[posicao]!,
    );
  }

  const CSV: readonly [
    string,
    () => void,
    "dashboard" | "dashboard_time" | "quadro_de_colaboradores",
  ][] = [
    ["Dashboard", () => escolherNoExportar(0), "dashboard"],
    [
      "Distribuição do time",
      () => escolher("Distribuição do time", "Baixar CSV"),
      "dashboard_time",
    ],
    [
      "Quadro de colaboradores",
      () => escolher(SERIE, "Baixar CSV"),
      "quadro_de_colaboradores",
    ],
  ];

  const IMPRESSAO: readonly [
    string,
    () => void,
    "dashboard" | "dashboard_time" | "quadro_de_colaboradores",
  ][] = [
    ["Dashboard", () => escolherNoExportar(1), "dashboard"],
    [
      "Tempo de casa",
      () => escolher("Tempo de casa", "Exportar PDF"),
      "dashboard_time",
    ],
    [
      "Quadro de colaboradores",
      () => escolher(SERIE, "Exportar PDF"),
      "quadro_de_colaboradores",
    ],
  ];

  it.each(CSV)("%s — CSV: registra antes de baixar", async (_n, acao, tipo) => {
    render(<Tela />);
    await lido();
    const download = simularDownload();
    try {
      acao();
      await waitFor(() => expect(download.criar).toHaveBeenCalledTimes(1));
      esperarRegistroAntesDe(download.criar, tipo);
    } finally {
      await download.restaurar();
    }
  });

  it.each(CSV)(
    "%s — CSV sem registro: nada baixa e o status avisa",
    async (_n, acao) => {
      render(<Tela />);
      await lido();
      falharORegistroDaExportacao();
      const download = simularDownload();
      try {
        acao();
        await waitFor(() =>
          expect(screen.getByRole("status")).toHaveTextContent(
            MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
          ),
        );
        expect(download.criar).not.toHaveBeenCalled();
      } finally {
        await download.restaurar();
      }
    },
  );

  it.each(IMPRESSAO)(
    "%s — impressão: registra antes de imprimir",
    async (_n, acao, tipo) => {
      const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
      render(<Tela />);
      await lido();
      acao();
      await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
      esperarRegistroAntesDe(imprimir, tipo);
      act(() => {
        window.dispatchEvent(new Event("afterprint"));
      });
      imprimir.mockRestore();
    },
  );

  it.each(IMPRESSAO)(
    "%s — impressão sem registro: não imprime e o status avisa",
    async (_n, acao) => {
      const imprimir = vi.spyOn(window, "print").mockImplementation(() => {});
      render(<Tela />);
      await lido();
      falharORegistroDaExportacao();
      acao();
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(
          MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
        ),
      );
      await new Promise((ok) => setTimeout(ok, 10));
      expect(imprimir).not.toHaveBeenCalled();
      imprimir.mockRestore();
    },
  );
});

// ---------------------------------------------------------------------------
// T247 (AJ-22) — os indicadores do ano nas abas (dados sintéticos)

const com = (valor: number) => ({ valor, motivo: null });
const sem = (motivo: string) => ({ valor: null, motivo });
const dist = (
  itens: [string, number, number][],
  semDado: [string, number, number] | null = null,
) => ({
  total: itens.reduce((s, [, n]) => s + n, 0) + (semDado ? semDado[1] : 0),
  itens: itens.map(([rotulo, pessoas, percentual]) => ({
    id: rotulo,
    rotulo,
    pessoas,
    percentual,
  })),
  agrupados: null,
  semDado: semDado
    ? {
        id: "",
        rotulo: semDado[0],
        pessoas: semDado[1],
        percentual: semDado[2],
      }
    : null,
});
const pesquisa = (familia: string, resultado: number | null) => ({
  familia,
  estado: resultado === null ? "nao_aplicada" : "aplicada",
  pesquisas: resultado === null ? 0 : 1,
  respostas: resultado === null ? 0 : 9,
  adesao: resultado === null ? sem("sem pesquisa") : com(75),
  resultado: resultado === null ? sem("sem pesquisa") : com(resultado),
});

function indicadoresSinteticos() {
  const meses = Array.from({ length: 12 }, (_, mes) => ({
    mes,
    entradas: mes === 1 ? 2 : 0,
    saidas: mes === 6 ? 1 : 0,
    ativosNoFim: mes < 1 ? 10 : mes < 6 ? 12 : 11,
    turnover: mes === 6 ? com(8.7) : com(0),
  }));
  return {
    ano: 2026,
    periodo: {
      ano: 2026,
      inicio: "2026-01-01",
      fim: "2026-12-31",
      meses: 12,
      ateHoje: false,
    },
    lidoEm: "2026-12-14T10:00:00.000Z",
    indicadores: {
      quadro: {
        ativosNoInicio: 10,
        ativosNoFim: 11,
        entradas: 2,
        saidas: 1,
        saldo: 1,
        porMes: meses,
        mediaDeAtivos: com(11.5),
        crescimento: com(10),
      },
      distribuicoes: {
        departamento: dist([["Operações", 8, 73]], ["Sem departamento", 3, 27]),
        tipoVinculo: dist([["CLT", 11, 100]]),
        unidade: dist([["Matriz", 11, 100]]),
        centroDeCusto: dist(
          [["Administrativo", 5, 45]],
          ["Sem centro de custo", 6, 55],
        ),
        area: dist([], ["Sem área", 11, 100]),
      },
      retrato: {
        sexo: dist([
          ["Mulheres", 6, 55],
          ["Homens", 5, 45],
        ]),
        idadeMedia: com(33.4),
        idadeMinima: 24,
        idadeMaxima: 36,
        comNascimento: 11,
        piramide: [
          { rotulo: "Até 24", feminino: 3, masculino: null },
          { rotulo: "25–34", feminino: 3, masculino: 4 },
          { rotulo: "35–44", feminino: 0, masculino: 0 },
        ],
        piramideOutros: 0,
        geracoes: dist([
          ["Millennials", 8, 73],
          ["Geração Z", 3, 27],
        ]),
        escolaridade: dist([], ["Sem escolaridade", 11, 100]),
        comEnsinoSuperior: sem("sem escolaridade no cadastro"),
      },
      tempoDeCasa: {
        mediaAnos: com(2),
        medianaAnos: com(2.3),
        faixas: [
          { rotulo: "Até 6m", pessoas: 3 },
          { rotulo: "6 a 12m", pessoas: 0 },
          { rotulo: "1 a 2 anos", pessoas: 0 },
          { rotulo: "2 a 5 anos", pessoas: 8 },
          { rotulo: "5 a 10 anos", pessoas: 0 },
          { rotulo: "+10 anos", pessoas: 0 },
        ],
        maisDeDoisAnos: com(72.7),
      },
      gestao: {
        gestores: 2,
        mediaPorGestor: sem("menos de 3 gestores"),
        maiorTime: com(6),
        semGestor: 3,
        mulheresNaGestao: sem("menos de 3 gestores"),
        mulheresPorNivel: [{ rotulo: "Pleno", pessoas: 5, mulheres: com(60) }],
        niveisAgrupados: 1,
      },
      cadastro: {
        pessoas: 11,
        campos: [
          { campo: "salario", rotulo: "Salário", preenchidos: 11, total: 11 },
          { campo: "gestor", rotulo: "Gestor", preenchidos: 8, total: 11 },
        ],
        percentual: com(86),
        vazios: 3,
      },
      movimentacao: {
        turnoverAnual: com(8.7),
        porDepartamento: {
          itens: [
            { rotulo: "Operações", pessoas: 8, saidas: 1, turnover: com(12.5) },
          ],
          agrupados: null,
          semDepartamento: {
            rotulo: "Sem departamento",
            pessoas: 3,
            saidas: 0,
            turnover: com(0),
          },
        },
        saidasPorTempoDeCasa: [
          { rotulo: "até 3 meses", pessoas: 0 },
          { rotulo: "3 a 6 meses", pessoas: 1 },
          { rotulo: "6 a 12 meses", pessoas: 0 },
          { rotulo: "1 a 2 anos", pessoas: 0 },
          { rotulo: "2 anos ou mais", pessoas: 0 },
        ],
        saidasAntesDe90Dias: com(0),
        // Como a API manda: trimestres de 1 a 4.
        retencao: [1, 2, 3, 4].map((trimestre) => ({
          trimestre,
          admitidos: trimestre === 1 ? 2 : 0,
          ficaram: trimestre === 1 ? 2 : 0,
          taxa: trimestre === 1 ? com(100) : sem("ninguém entrou"),
        })),
        retencao90: com(100),
        transferencias: 0,
        mudancasDeCargo: 1,
        promocoes: 1,
      },
      remuneracao: {
        comSalario: 11,
        semSalario: 0,
        mediana: com(1621),
        faixas: dist([
          ["Até 2 mil", 7, 64],
          ["De 2 a 4 mil", 4, 36],
        ]),
        beneficios: [
          { nome: "Vale-refeição", categoria: "alimentacao", pessoas: 9 },
          { nome: "Plano de saúde", categoria: "saude", pessoas: null },
        ],
        promocoes: 1,
        porNivel: [
          {
            rotulo: "Pleno",
            pessoas: 5,
            mediana: com(3000),
            mulheres: com(2800),
            homens: sem("menos de 3 homens no nível"),
          },
        ],
        niveisAgrupados: 1,
      },
      ferias: {
        elegiveis: 11,
        vencidas: 0,
        emFerias: 1,
        aVencer: 2,
        primeiroAno: 3,
        emDia: 5,
        outrosTipos: 0,
        saidasProgramadas: null,
      },
      ausencias: {
        diasPerdidos: 4,
        diasPossiveis: 2500,
        absenteismo: com(0.16),
        porTipo: [{ tipo: "licenca_medica", dias: 4 }],
        porMes: Array.from({ length: 12 }, (_, m) => (m === 10 ? 4 : 0)),
        absenteismoDoUltimoMes: com(0),
        absenteismoPorMes: Array.from({ length: 12 }, (_, m) =>
          m === 10 ? com(0.8) : com(0),
        ),
        mesDePico: 10,
      },
      pesquisas: {
        clima: pesquisa("clima", 7.4),
        enps: pesquisa("enps", 40),
        nr1: pesquisa("nr1", null),
        saudeFinanceira: pesquisa("saude_financeira", null),
        aFazer: 1,
      },
    },
    complementos: {
      recrutamento: {
        funil: {
          vagas: 2,
          inscritos: 20,
          triagem: 10,
          entrevista: 4,
          aprovados: 1,
        },
        vagasFechadas: 1,
        tempoAteContratar: com(18),
        porArea: [{ rotulo: "Fiscal", vagas: 1, dias: 18 }],
      },
      climaPorTema: {
        respostas: 8,
        favoravel: 72,
        temas: [
          { rotulo: "Credibilidade", favoravel: 80 },
          { rotulo: "Respeito", favoravel: 64 },
        ],
      },
      enpsPorDepartamento: {
        respostas: 6,
        itens: [{ rotulo: "Operações", respostas: 6, enps: 33 }],
        escondidos: 1,
      },
    },
    // T266 — sem folha fechada no ano; os testes do custo preenchem.
    custo: { meses: [], porDepartamento: null } as CustoDaFolhaApi,
  };
}

function servidorDosIndicadores(
  resposta: () => Promise<Response> = () =>
    Promise.resolve(
      new Response(JSON.stringify(indicadoresSinteticos()), { status: 200 }),
    ),
) {
  const pedido = vi.fn((url: unknown) =>
    String(url).includes("/v1/dashboard/indicadores")
      ? resposta()
      : new Promise<Response>(() => {}),
  );
  vi.stubGlobal("fetch", pedido);
  return pedido;
}

describe("T247 (AJ-22) — indicadores do ano nas abas", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("AJ-26: o visual novo não muda a ordem nem os textos do Resumo do time", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const resumo = bloco("Resumo do time");
    expect(resumo).toHaveClass("dashboard__resumo");
    const cartoes = [...resumo.querySelectorAll(".dashboard__indicador")];
    expect(cartoes.map((c) => c.querySelector("h3")!.textContent)).toEqual([
      "Colaboradores ativos",
      "Turnover no ano",
      "Absenteísmo",
      "Custo por pessoa",
    ]);
  });

  it("Visão geral: turnover e absenteísmo com número, sem 'aguarda' nem 'ponto'", async () => {
    const pedido = servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    expect(String(pedido.mock.calls[0]![0])).toBe(
      "/v1/dashboard/indicadores?ano=2026",
    );
    expect(indicador("Turnover no ano")).toHaveTextContent("8,7%");
    // Dezembro (0,0%) contra novembro (0,8%): a queda vai com o sinal.
    expect(indicador("Absenteísmo")).toHaveTextContent("0,0%");
    expect(indicador("Absenteísmo")).toHaveTextContent("−0,8 p.p.");
    expect(indicador("Absenteísmo")).toHaveTextContent("Dez vs Nov");
    expect(indicador("Custo por pessoa")).toHaveTextContent(
      "depois da primeira folha fechada",
    );
    const painel = screen.getByRole("tabpanel");
    expect(painel.textContent).not.toMatch(/aguarda a regra|apuração do ponto/);
  });

  it("Visão geral: o quadro mostra o crescimento e os ativos no fim de cada mês", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual vistas={{ quadro: "tabela" }} />);
    await lido();
    const serie = bloco(SERIE);
    expect(serie).toHaveTextContent("+10,0% eram 10 em Jan/2026");
    const julho = within(serie).getByRole("row", { name: /^Julho/ });
    expect(julho).toHaveTextContent(/^Julho11.*8,7%$/);
    expect(serie).not.toHaveTextContent("enquanto os indicadores do ano");
  });

  it("Visão geral: distribuição por dimensão, eNPS, quem é o time e tempo de casa", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const distribuicao = bloco("Distribuição do time");
    expect(distribuicao).toHaveTextContent("Operações8 pessoas73%");
    fireEvent.click(
      within(distribuicao).getByRole("button", { name: /Centro de custo/ }),
    );
    expect(
      within(distribuicao).getByRole("button", { name: /Centro de custo/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(distribuicao).toHaveTextContent("Administrativo5 pessoas45%");
    expect(bloco("eNPS")).toHaveTextContent("40 pontos de eNPS");
    expect(bloco("Quem é o time")).toHaveTextContent("55%6 pessoasMulheres");
    expect(bloco("Quem é o time")).toHaveTextContent(
      "Idade média · de 24 a 3633 anos",
    );
    expect(bloco("Tempo de casa")).toHaveTextContent(
      "2 anos em média · 2,3 anos na mediana",
    );
    expect(bloco("Custo de pessoas")).toHaveTextContent(
      "Aguardando a primeira folha fechada",
    );
    expect(bloco("Saúde financeira")).toHaveTextContent(
      "Nenhuma pesquisa de saúde financeira no ano.",
    );
    expect(
      within(bloco("Saúde financeira")).getByRole("link", {
        name: "Criar pesquisa de saúde financeira",
      }),
    ).toHaveAttribute("href", "#/pesquisas/nova/isfb");
  });

  it("Pessoas: resumo, blocos na ordem da referência e o tipo de vínculo no fim", async () => {
    servidorDosIndicadores();
    render(<Tela aba="pessoas" podeGerarRelatorioAnual />);
    await lido();
    expect(indicador("Idade média")).toHaveTextContent("33 anos");
    expect(indicador("Cadastros completos")).toHaveTextContent("86%");
    expect(indicador("Cadastros completos")).toHaveTextContent(
      "3 campos vazios",
    );
    expect(
      within(screen.getByRole("tabpanel"))
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent),
    ).toEqual([
      "Resumo de pessoas",
      "Quem é o time",
      "Idade e gênero",
      "Gerações",
      "Escolaridade",
      "Mulheres em cada nível",
      "Pessoas por gestor",
      "Onde trabalham",
      "Qualidade do cadastro",
      "Pessoas ativas por tipo de vínculo",
    ]);
    expect(screen.getByRole("tabpanel")).toHaveTextContent(
      "Seu time tem idade média de 33 anos e 55% são mulheres. 86% dos cadastros estão completos.",
    );
    expect(bloco("Gerações")).toHaveTextContent("Millennials8 pessoas · 73%");
    expect(bloco("Escolaridade")).toHaveTextContent(
      "Sem escolaridade no cadastro",
    );
    // Célula da pirâmide com 1 ou 2 pessoas: sem o número.
    expect(bloco("Idade e gênero")).toHaveTextContent("1 ou 2");
  });

  it("Pessoas: pontos por pessoa, mosaico de gerações, pirâmide e vazio com ação", async () => {
    servidorDosIndicadores();
    render(<Tela aba="pessoas" podeGerarRelatorioAnual />);
    await lido();
    const pontos = within(bloco("Quem é o time")).getByRole("img", {
      name: /^Cada ponto é uma pessoa ativa: Mulheres 6, /,
    });
    expect(pontos.querySelectorAll(".dashboard__ponto")).toHaveLength(11);
    const mosaico = bloco("Gerações").querySelector(".dashboard__mosaico");
    expect(mosaico).not.toBeNull();
    const millennials = within(mosaico as HTMLElement).getByText("Millennials")
      .parentElement as HTMLElement;
    expect(millennials.style.flexGrow).toBe("8");
    expect(
      bloco("Idade e gênero").querySelector(
        ".dashboard__piramide-barra--pouco",
      ),
    ).not.toBeNull();
    // Célula com 0: sem barra (nem o traço mínimo).
    const celulasZero = [
      ...bloco("Idade e gênero").querySelectorAll(".dashboard__piramide-lado"),
    ].filter((c) => c.textContent === "0");
    expect(celulasZero.length).toBeGreaterThan(0);
    for (const c of celulasZero) {
      expect(c.querySelector(".dashboard__piramide-barra")).toBeNull();
    }
    expect(
      within(bloco("Escolaridade")).getByRole("button", {
        name: /Ver quem falta/,
      }),
    ).toHaveAttribute("aria-haspopup", "dialog");
  });

  it("Movimentação: resumo, blocos na ordem da referência, funil e tempo até contratar", async () => {
    servidorDosIndicadores();
    render(<Tela aba="movimentacao" podeGerarRelatorioAnual />);
    await lido();
    expect(
      within(screen.getByRole("tabpanel"))
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent),
    ).toEqual([
      "Resumo de movimentação",
      "Turnover mês a mês",
      "Turnover por departamento",
      "Quando as pessoas saem",
      "Funil de recrutamento",
      "Quem entrou e ficou",
      "Tempo até contratar por área",
      "Movimentações efetivadas por mês",
    ]);
    expect(screen.getByRole("tabpanel")).toHaveTextContent(
      "Em 2026 entraram 2 pessoas e saíram 1. O turnover ficou em 8,7%.",
    );
    expect(indicador("Turnover no ano")).toHaveTextContent("8,7%");
    expect(indicador("Tempo até contratar")).toHaveTextContent("18 dias");
    expect(bloco("Turnover por departamento")).toHaveTextContent(
      "Operações12,5%",
    );
    expect(bloco("Quando as pessoas saem")).toHaveTextContent("3 a 6 meses1");
    expect(bloco("Funil de recrutamento")).toHaveTextContent("Inscritos20");
    expect(bloco("Funil de recrutamento")).toHaveTextContent("Aprovados1");
    expect(bloco("Tempo até contratar por área")).toHaveTextContent(
      "Fiscal18 dias",
    );
    expect(bloco("Turnover mês a mês")).toHaveTextContent("Pior mêsJulho");
    expect(bloco("Quem entrou e ficou")).toHaveTextContent(
      "1º trimestre (jan a mar)22100,0%",
    );
  });

  it("Remuneração: salário mediano do cadastro, benefícios e custo “—” sem folha", async () => {
    servidorDosIndicadores();
    render(<Tela aba="remuneracao" podeGerarRelatorioAnual />);
    await lido();
    expect(indicador("Salário mediano")).toHaveTextContent("R$ 1.621");
    expect(indicador("Custo de pessoas")).toHaveTextContent(
      "—sem folha fechada no ano",
    );
    expect(
      within(screen.getByRole("tabpanel"))
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent),
    ).toEqual([
      "Resumo de remuneração",
      "Custo de pessoas mês a mês",
      "Para onde vai",
      "Faixas salariais por nível",
      "Mulheres e homens no mesmo nível",
      "Custo por departamento",
      "Benefícios",
      "Promoções",
      "Horas extras",
    ]);
    expect(bloco("Faixas salariais por nível")).toHaveTextContent(
      "PlenoR$ 3.000 · 5 pessoas",
    );
    expect(bloco("Mulheres e homens no mesmo nível")).toHaveTextContent(
      "Sem gênero e nível suficientes no cadastro",
    );
    const beneficios = bloco("Benefícios");
    expect(beneficios).toHaveTextContent("Vale-refeição9 / 11 pessoas");
    expect(beneficios).toHaveTextContent("Plano de saúde1 ou 2 pessoas");
  });

  it("Movimentação e Férias: colunas por faixa e barra da situação", async () => {
    servidorDosIndicadores();
    const { unmount } = render(
      <Tela aba="movimentacao" podeGerarRelatorioAnual />,
    );
    await lido();
    const colunas = bloco("Quando as pessoas saem").querySelectorAll(
      ".dashboard__coluna-v",
    );
    expect(colunas).toHaveLength(5);
    expect(colunas[1]).toHaveTextContent("3 a 6 meses1");
    unmount();
    render(<Tela aba="clima-e-saude" podeGerarRelatorioAnual />);
    await lido();
    // A legenda diz o que é cada cor da barra.
    // T247 (AJ-29): a legenda lista as cinco situações, com o número.
    expect(
      bloco("Férias").querySelectorAll(".dashboard__legenda-composicao li"),
    ).toHaveLength(5);
    expect(
      within(bloco("Férias")).getByRole("img", {
        name: "Situação das férias: Em dia 5, No 1º ano (sem direito) 3, A vencer 2, Em férias agora 1",
      }),
    ).toBeInTheDocument();
  });

  it("Clima e saúde: resumo, clima por tema, eNPS por departamento e as pesquisas", async () => {
    servidorDosIndicadores();
    render(<Tela aba="clima-e-saude" podeGerarRelatorioAnual />);
    await lido();
    expect(indicador("eNPS")).toHaveTextContent("40");
    expect(indicador("Adesão às pesquisas")).toHaveTextContent("75,0%");
    expect(indicador("Férias vencidas")).toHaveTextContent(
      "ninguém com férias vencidas",
    );
    expect(bloco(/^Férias$/)).toHaveTextContent("A vencer2");
    expect(
      within(screen.getByRole("tabpanel"))
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent),
    ).toEqual([
      "Resumo de clima e saúde",
      "Clima por tema",
      "eNPS por departamento",
      "Ausências",
      "Férias",
      "Saúde financeira",
      "Riscos psicossociais (NR-1)",
    ]);
    expect(bloco("Clima por tema")).toHaveTextContent("Credibilidade80");
    expect(bloco("eNPS por departamento")).toHaveTextContent("Operações33");
    expect(bloco("eNPS por departamento")).toHaveTextContent(
      "1 grupo com menos de 3 respostas não aparece.",
    );
  });

  it("falha na leitura: alerta e nova tentativa só dos indicadores", async () => {
    let falhar = true;
    servidorDosIndicadores(() =>
      falhar
        ? Promise.resolve(new Response("{}", { status: 500 }))
        : Promise.resolve(
            new Response(JSON.stringify(indicadoresSinteticos()), {
              status: 200,
            }),
          ),
    );
    render(<Tela aba="remuneracao" podeGerarRelatorioAnual />);
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent(
      "Não foi possível carregar os indicadores de 2026.",
    );
    falhar = false;
    fireEvent.click(
      screen.getByRole("button", { name: "Tentar de novo os indicadores" }),
    );
    await waitFor(() =>
      expect(indicador("Salário mediano")).toHaveTextContent("R$ 1.621"),
    );
  });
});

// ---------------------------------------------------------------------------
// T247 (AJ-27) — revisão dos textos das abas do Dashboard

type Sinteticos = ReturnType<typeof indicadoresSinteticos>;

function servidorAjustado(ajuste: (d: Sinteticos) => void) {
  const dados = indicadoresSinteticos();
  ajuste(dados);
  return servidorDosIndicadores(() =>
    Promise.resolve(new Response(JSON.stringify(dados), { status: 200 })),
  );
}

describe("T247 (AJ-27) — textos das abas do Dashboard sem gafes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("Quem entrou e ficou: os 4 trimestres do ano, com os meses, nunca um 5º", async () => {
    servidorDosIndicadores();
    render(<Tela aba="movimentacao" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Quem entrou e ficou");
    const linhas = within(b)
      .getAllByRole("row")
      .slice(1)
      .map((r) => within(r).getByRole("rowheader").textContent);
    expect(linhas).toEqual([
      "1º trimestre (jan a mar)",
      "2º trimestre (abr a jun)",
      "3º trimestre (jul a set)",
      "4º trimestre (out a dez)",
    ]);
    expect(b).not.toHaveTextContent("5º trimestre");
  });

  it("Como calculamos: siglas mantidas no nome lido pelo leitor de tela", async () => {
    servidorDosIndicadores();
    render(<Tela aba="clima-e-saude" podeGerarRelatorioAnual />);
    await lido();
    const painel = screen.getByRole("tabpanel");
    expect(painel).toHaveTextContent("Como calculamos: eNPS por departamento");
    expect(painel).toHaveTextContent(
      "Como calculamos: riscos psicossociais (NR-1)",
    );
    expect(painel.textContent).not.toMatch(/enps por|\(nr-1\)/);
  });

  it("Tempo de casa: os destaques no mesmo formato (inteiro)", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Tempo de casa");
    expect(b).toHaveTextContent("Saíram antes de 90 dias0%");
    expect(b).toHaveTextContent("Estão há mais de 2 anos73%");
    expect(b).toHaveTextContent("Com 5 anos ou mais0%");
  });

  it("Pessoas por gestor: a mesma média nas duas abas e a regra sem limite inventado", async () => {
    servidorAjustado((d) => {
      d.indicadores.gestao.mediaPorGestor = com(1) as never;
    });
    const { unmount } = render(<Tela aba="pessoas" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Pessoas por gestor");
    expect(b.querySelector(".dashboard__destaque")).toHaveTextContent(
      "1 pessoa por gestor, em média",
    );
    expect(b).not.toHaveTextContent("1,0");
    expect(b).not.toHaveTextContent("Média só com 3 gestores");
    expect(bloco("Quem é o time")).toHaveTextContent("Por gestor, em média1");
    unmount();
  });

  it("Idade e gênero: sem gênero informado, o vazio com ação", async () => {
    servidorAjustado((d) => {
      d.indicadores.retrato.piramideOutros = 2;
    });
    const { unmount } = render(<Tela aba="pessoas" podeGerarRelatorioAnual />);
    await lido();
    expect(bloco("Idade e gênero")).toHaveTextContent(
      "2 pessoas com outra opção ou sem gênero informado ficam fora da pirâmide.",
    );
    unmount();
    servidorAjustado((d) => {
      d.indicadores.retrato.piramideOutros = 11;
      d.indicadores.retrato.piramide = d.indicadores.retrato.piramide.map(
        (f) => ({ ...f, feminino: 0, masculino: 0 }),
      );
    });
    render(<Tela aba="pessoas" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Idade e gênero");
    expect(b).toHaveTextContent("Sem gênero informado no cadastro");
    expect(b.querySelector(".dashboard__piramide")).toBeNull();
    expect(
      within(b).getByRole("link", { name: "Completar cadastro" }),
    ).toHaveAttribute("href", "#/pessoas/colaboradores");
  });

  it("Férias: quem entra na regra (CLT ou estágio) e o português do 'nenhum período'", async () => {
    servidorAjustado((d) => {
      d.indicadores.ferias.saidasProgramadas = [
        { mes: "2027-01", pessoas: 0 },
        { mes: "2027-02", pessoas: 0 },
      ] as never;
    });
    render(<Tela aba="clima-e-saude" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco(/^Férias$/);
    expect(b).toHaveTextContent(
      "Situação das 11 pessoas em CLT ou estágio e quem sai nos próximos meses",
    );
    expect(b).not.toHaveTextContent("com direito");
    expect(b).toHaveTextContent(
      "Nenhum período de férias aprovado para os próximos 6 meses.",
    );
    expect(b).not.toHaveTextContent("Nenhuma férias");
  });

  it("Ausências: dias perdidos mês a mês e o mês de pico", async () => {
    servidorDosIndicadores();
    render(<Tela aba="clima-e-saude" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Ausências");
    expect(b).toHaveTextContent("Dias perdidos mês a mês");
    const colunas = b.querySelectorAll(".dashboard__coluna-v");
    expect(colunas).toHaveLength(12);
    expect(colunas[10]).toHaveTextContent("Nov4");
    expect(b).toHaveTextContent("Novembro foi o mês com mais dias perdidos.");
  });

  it("Quando as pessoas saem: os destaques de antes de 90 dias, até 6 meses e depois de 2 anos", async () => {
    servidorDosIndicadores();
    render(<Tela aba="movimentacao" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Quando as pessoas saem");
    expect(b).toHaveTextContent("Antes de 90 dias0%");
    expect(b).toHaveTextContent("Até 6 meses100%");
    expect(b).toHaveTextContent("Depois de 2 anos0%");
  });

  it("Turnover por departamento: o maior e o menor", async () => {
    servidorDosIndicadores();
    render(<Tela aba="movimentacao" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Turnover por departamento");
    expect(b).toHaveTextContent("MaiorOperações · 12,5%");
    expect(b).toHaveTextContent("MenorSem departamento · 0,0%");
  });

  it("Mulheres e homens: a regra dos grupos, a lei da transparência e a ação no vazio", async () => {
    servidorDosIndicadores();
    render(<Tela aba="remuneracao" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Mulheres e homens no mesmo nível");
    expect(b).toHaveTextContent(
      "Só níveis com 3 mulheres e 3 homens ou mais. Empresas com 100 ou mais empregados entregam o Relatório de Transparência Salarial (Lei 14.611/2023).",
    );
    expect(
      within(b).getByRole("link", { name: "Completar cadastro" }),
    ).toHaveAttribute("href", "#/pessoas/colaboradores");
  });
});

// ---------------------------------------------------------------------------
// T247 (AJ-28) — Distribuição do time e Tempo de casa redesenhados

describe("T247 (AJ-28) — Distribuição do time e Tempo de casa", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("Distribuição: barra única em partes e a lista com pessoas e percentual", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Distribuição do time");
    const partes = b.querySelectorAll(".dashboard__barra-partes-peca");
    expect(partes).toHaveLength(2);
    expect(partes[0]).toHaveStyle({ flexGrow: "8" });
    expect(partes[1]).toHaveStyle({ flexGrow: "3" });
    const linhas = [...b.querySelectorAll(".dashboard__lista-partes li")];
    expect(linhas.map((l) => l.textContent)).toEqual([
      "Operações8 pessoas73%",
      "Sem departamentoCompletar →3 pessoas27%",
    ]);
    expect(
      within(linhas[1] as HTMLElement).getByRole("link", { name: /Completar/ }),
    ).toHaveAttribute("href", "#/pessoas/colaboradores");
  });

  it("Distribuição: as dimensões como abas sublinhadas, com o total de grupos", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Distribuição do time");
    const departamento = within(b).getByRole("button", {
      name: /Departamento/,
    });
    expect(departamento).toHaveAttribute("aria-pressed", "true");
    expect(departamento).toHaveTextContent("Departamento1");
  });

  it("Tempo de casa: colunas com o número em cima, a maior em destaque e a chave do 1º ano", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Tempo de casa");
    const colunas = b.querySelectorAll(".dashboard__tempo-coluna");
    expect(colunas).toHaveLength(6);
    expect(colunas[3]).toHaveClass("dashboard__tempo-coluna--maior");
    expect(colunas[3]).toHaveTextContent("82 a 5 anos");
    expect(b.querySelector(".dashboard__tempo-chave")).toHaveTextContent(
      "27% no 1º ano",
    );
    const grafico = within(b).getByRole("img", {
      name: /^Tempo de casa das pessoas ativas: Até 6 meses 3 pessoas, /,
    });
    expect(grafico).toBeInTheDocument();
  });

  it("Tempo de casa: três destaques com mini barra e a base do cálculo", async () => {
    servidorAjustado((d) => {
      d.indicadores.quadro.ativosNoFim = 12;
    });
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Tempo de casa");
    const destaques = [...b.querySelectorAll(".dashboard__numero")];
    expect(destaques.map((d) => d.querySelector("dt")!.textContent)).toEqual([
      "Saíram antes de 90 dias",
      "Estão há mais de 2 anos",
      "Com 5 anos ou mais",
    ]);
    expect(destaques[1]!.querySelector(".dashboard__numero-barra")).toHaveStyle(
      { width: "73%" },
    );
    expect(b).toHaveTextContent("Calculado com 11 de 12 pessoas");
    expect(
      within(b).getByRole("link", { name: /Ver quem falta/ }),
    ).toHaveAttribute("href", "#/pessoas/colaboradores");
  });

  it("Tempo de casa: com todo mundo na conta, sem 'Ver quem falta'", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Tempo de casa");
    expect(b).toHaveTextContent("Calculado com 11 de 11 pessoas");
    expect(b.querySelector(".dashboard__destaque strong")).toHaveTextContent(
      /^2,3$/,
    );
    expect(
      within(b).queryByRole("link", { name: /Ver quem falta/ }),
    ).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// T247 (AJ-29) — gráficos das abas Pessoas, Movimentação, Remuneração e Clima

describe("T247 (AJ-29) — gráficos das outras abas no estilo novo", () => {
  afterEach(() => vi.unstubAllGlobals());

  const larguras = (b: HTMLElement, seletor: string) =>
    [...b.querySelectorAll<HTMLElement>(seletor)].map((e) => e.style.width);

  it("Turnover mês a mês: área com a linha, a média tracejada e os meses acima dela", async () => {
    servidorDosIndicadores();
    render(<Tela aba="movimentacao" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Turnover mês a mês");
    const grafico = b.querySelector(".dashboard__turnover-grafico")!;
    expect(grafico).not.toBeNull();
    expect(
      grafico.querySelector("svg.dashboard__turnover-linha"),
    ).toHaveAttribute("aria-hidden", "true");
    expect(grafico.querySelector(".dashboard__turnover-media")).not.toBeNull();
    const pontos = grafico.querySelectorAll(".dashboard__turnover-ponto");
    expect(pontos).toHaveLength(12);
    expect(
      [...pontos].map((p) =>
        p.classList.contains("dashboard__turnover-ponto--acima"),
      ),
    ).toEqual(Array.from({ length: 12 }, (_, m) => m === 6));
    expect(
      grafico.querySelector(".dashboard__turnover-pico"),
    ).toHaveTextContent("8,7%");
    // Cada mês continua escrito (para o leitor e na impressão).
    const meses = within(b).getByRole("list", { name: "Turnover de cada mês" });
    expect(within(meses).getAllByRole("listitem")[6]).toHaveTextContent(
      "8,7%Jul",
    );
    expect(b).toHaveTextContent("Mês acima da média");
    expect(b).toHaveTextContent("Pior mêsJulho");
  });

  it("Turnover por departamento: a média da empresa como linha tracejada em cada barra", async () => {
    servidorDosIndicadores();
    render(<Tela aba="movimentacao" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Turnover por departamento");
    const linhas = b.querySelectorAll<HTMLElement>(
      ".dashboard__barra-h-referencia",
    );
    expect(linhas).toHaveLength(2);
    expect(linhas[0]!.style.left).toBe("69.6%");
    expect(b).toHaveTextContent(
      "A linha tracejada é a média da empresa: 8,7%.",
    );
  });

  it("Quando as pessoas saem: o destaque dos 6 primeiros meses, a coluna maior e as mini barras", async () => {
    servidorDosIndicadores();
    render(<Tela aba="movimentacao" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Quando as pessoas saem");
    expect(b.querySelector(".dashboard__destaque")).toHaveTextContent(
      "1 saída nos 6 primeiros meses",
    );
    const colunas = [...b.querySelectorAll(".dashboard__coluna-v")];
    expect(
      colunas.map((c) => c.classList.contains("dashboard__coluna-v--maior")),
    ).toEqual([false, true, false, false, false]);
    expect(larguras(b, ".dashboard__numero-barra--saida")).toEqual([
      "0%",
      "100%",
    ]);
  });

  it("Quem entrou e ficou: a retenção com mini barra na tabela e nos destaques", async () => {
    servidorDosIndicadores();
    render(<Tela aba="movimentacao" podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Quem entrou e ficou");
    expect(larguras(b, ".dashboard__celula-barra-valor")).toEqual([
      "100%",
      "0%",
      "0%",
      "0%",
    ]);
    expect(larguras(b, ".dashboard__numero-barra")).toEqual(["100%", "0%"]);
  });

  it("Pessoas: destaques com mini barra, base do cálculo e atalhos para completar", async () => {
    servidorAjustado((d) => {
      d.indicadores.retrato.comNascimento = 9;
    });
    render(<Tela aba="pessoas" podeGerarRelatorioAnual />);
    await lido();
    const quem = bloco("Quem é o time");
    expect(quem.querySelector(".dashboard__numeros--com-barra")).not.toBeNull();
    expect(quem.querySelector(".dashboard__base-calculo")).toHaveTextContent(
      "Idade e gerações calculadas com 9 de 11 pessoasVer quem falta",
    );
    const geracoes = bloco("Gerações");
    expect(
      geracoes.querySelector(".dashboard__base-calculo"),
    ).toHaveTextContent("Calculado com 9 de 11 pessoasVer quem falta");
    // T264 — abre a lista de quem falta, não a listagem inteira.
    expect(
      within(geracoes).getByRole("button", { name: /Ver quem falta/ }),
    ).toHaveAttribute("aria-haspopup", "dialog");
    expect(
      bloco("Idade e gênero").querySelector(".dashboard__base-calculo"),
    ).toHaveTextContent("Calculado com 9 de 11 pessoasVer quem falta");

    const gestor = bloco("Pessoas por gestor");
    expect(gestor.querySelector(".dashboard__destaque")).toHaveTextContent(
      "— pessoas por gestor, em média",
    );
    expect(gestor).toHaveTextContent("Maior time6");
    expect(larguras(gestor, ".dashboard__numero-barra")).toEqual([
      "18%",
      "55%",
      "27%",
    ]);

    const onde = bloco("Onde trabalham");
    expect(onde.querySelector(".dashboard__destaque")).toHaveTextContent(
      "11 de 11 pessoas com unidade",
    );
    expect(
      [...onde.querySelectorAll(".dashboard__lista-parte")].map(
        (l) => l.textContent,
      ),
    ).toEqual(["Matriz11 pessoas100%"]);

    const cadastro = bloco("Qualidade do cadastro");
    const campos = cadastro.querySelectorAll(".dashboard__barra-h--pilha");
    expect(campos).toHaveLength(1);
    expect(campos[0]).toHaveTextContent("Gestor8 / 113 vazios");
    expect(
      within(cadastro).getByRole("link", { name: /Completar cadastro/ }),
    ).toHaveAttribute("href", "#/pessoas/colaboradores");
  });

  it("Remuneração: benefícios em linhas empilhadas e promoções em destaque", async () => {
    servidorDosIndicadores();
    render(<Tela aba="remuneracao" podeGerarRelatorioAnual />);
    await lido();
    const beneficios = bloco("Benefícios");
    expect(
      beneficios.querySelectorAll(".dashboard__barra-h--pilha"),
    ).toHaveLength(2);
    expect(beneficios).toHaveTextContent("Vale-refeição9 / 11 pessoas");
    const promocoes = bloco("Promoções");
    expect(promocoes.querySelector(".dashboard__destaque")).toHaveTextContent(
      "1 promoção no período",
    );
    expect(larguras(promocoes, ".dashboard__numero-barra")).toEqual([
      "100%",
      "0%",
    ]);
  });

  it("Clima e saúde: ausências por tipo em partes, mês de pico em destaque, férias com a legenda numerada", async () => {
    servidorDosIndicadores();
    render(<Tela aba="clima-e-saude" podeGerarRelatorioAnual />);
    await lido();
    const ausencias = bloco("Ausências");
    expect(
      [
        ...ausencias.querySelectorAll(
          ".dashboard__ausencias-tipos .dashboard__lista-parte",
        ),
      ].map((l) => l.textContent),
    ).toEqual(["Licença médica4 dias100%"]);
    const colunas = [...ausencias.querySelectorAll(".dashboard__coluna-v")];
    expect(colunas[10]).toHaveClass("dashboard__coluna-v--maior");
    expect(
      colunas.filter((c) => c.classList.contains("dashboard__coluna-v--maior")),
    ).toHaveLength(1);

    const ferias = bloco(/^Férias$/);
    expect(
      [...ferias.querySelectorAll(".dashboard__legenda-composicao li")].map(
        (l) => l.textContent,
      ),
    ).toEqual([
      "Vencidas0",
      "A vencer2",
      "Em férias agora1",
      "Em dia5",
      "No 1º ano (sem direito)3",
    ]);
    expect(ferias.querySelector(".dashboard__numeros")).toBeNull();

    // eNPS de −100 a 100: o zero marcado no meio de cada barra.
    const enps = bloco("eNPS por departamento");
    expect(
      enps.querySelector<HTMLElement>(".dashboard__barra-h-referencia")!.style
        .left,
    ).toBe("50%");
  });
});

// ---------------------------------------------------------------------------
// T264 — Quem é o time, Tempo de casa, Custo de pessoas e o topo do resumo

const edicaoDaFicha = (id: string) =>
  `#/pessoas/colaboradores/${id}/editar/dados-basicos`;

describe("T264 — cards do time e o topo do resumo", () => {
  afterEach(() => vi.unstubAllGlobals());

  const FALTAM = [
    {
      colaboradorId: "11111111-1111-4111-8111-111111111111",
      nome: "Pessoa Sintética Um",
      cargo: "Analista",
      departamento: "Operações",
      faltam: ["nascimento", "sexo"],
    },
    {
      colaboradorId: "22222222-2222-4222-8222-222222222222",
      nome: "Pessoa Sintética Dois",
      cargo: null,
      departamento: null,
      faltam: ["sexo"],
    },
  ];

  /** Indicadores com o ajuste, e a rota de quem falta. */
  function servidorComQuemFalta(
    ajuste: (d: Sinteticos) => void = () => {},
    quemFalta: () => Promise<Response> = () =>
      Promise.resolve(
        new Response(JSON.stringify({ ano: 2026, pessoas: FALTAM }), {
          status: 200,
        }),
      ),
  ) {
    const dados = indicadoresSinteticos();
    dados.indicadores.retrato.sexo = dist(
      [
        ["Mulheres", 5, 45],
        ["Homens", 4, 36],
      ],
      ["Não informado", 2, 18],
    );
    dados.indicadores.retrato.comNascimento = 10;
    ajuste(dados);
    const pedido = vi.fn((url: unknown) => {
      const u = String(url);
      if (u.includes("/v1/dashboard/quem-falta")) return quemFalta();
      if (u.includes("/v1/dashboard/indicadores"))
        return Promise.resolve(
          new Response(JSON.stringify(dados), { status: 200 }),
        );
      return new Promise<Response>(() => {});
    });
    vi.stubGlobal("fetch", pedido);
    return pedido;
  }

  it("Quem é o time: um ponto por pessoa, com forma por grupo, e a legenda com %", async () => {
    servidorComQuemFalta();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Quem é o time");
    expect(b).toHaveTextContent("Cada ponto é uma pessoa ativa");
    const pontos = b.querySelector(".dashboard__pontos")!;
    expect(pontos.querySelectorAll(".dashboard__ponto")).toHaveLength(11);
    expect(pontos.querySelectorAll(".dashboard__ponto--sem")).toHaveLength(2);
    // A forma muda com o grupo: a cor nunca é a única diferença.
    const formas = [...b.querySelectorAll(".dashboard__retrato-parte")].map(
      (li) => li.querySelector(".dashboard__ponto")!.className,
    );
    expect(new Set(formas).size).toBe(3);
    expect(
      [...b.querySelectorAll(".dashboard__retrato-parte")].map(
        (li) => li.textContent,
      ),
    ).toEqual([
      "45%5 pessoasMulheres",
      "36%4 pessoasHomens",
      "18%2 pessoasNão informado",
    ]);
  });

  it("Quem é o time: faixa de idade, motivo do “—” e a geração de fato mais presente", async () => {
    servidorComQuemFalta((d) => {
      // A API manda em ordem de geração; a maior não é a primeira.
      d.indicadores.retrato.geracoes = dist(
        [
          ["Geração X", 3, 27],
          ["Millennials", 7, 64],
        ],
        ["Sem data de nascimento", 1, 9],
      );
    });
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const itens = [
      ...bloco("Quem é o time").querySelectorAll(".dashboard__numero"),
    ];
    expect(itens.map((i) => i.querySelector("dt")!.textContent)).toEqual([
      "Idade média · de 24 a 36",
      "Mulheres na gestão · menos de 3 gestores",
      "Millennials (1981–1996)",
    ]);
    // 7 de 10 pessoas com data de nascimento.
    expect(itens.map((i) => i.querySelector("dd")!.textContent)).toEqual([
      "33 anos",
      "—",
      "70%",
    ]);
    expect(itens[2]!.querySelector(".dashboard__numero-barra")).toHaveStyle({
      width: "70%",
    });
  });

  it("Quem é o time: sem geração com 3 pessoas, o “—” diz por quê", async () => {
    servidorComQuemFalta((d) => {
      d.indicadores.retrato.geracoes = dist([]);
    });
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    expect(bloco("Quem é o time")).toHaveTextContent(
      "Geração mais presente · menos de 3 em cada uma—",
    );
  });

  it("rodapé igual em todos os cards: a base do cálculo e o link que muda com os dados", async () => {
    servidorComQuemFalta((d) => {
      d.indicadores.retrato.comNascimento = 11;
      d.indicadores.retrato.sexo = dist([
        ["Mulheres", 6, 55],
        ["Homens", 5, 45],
      ]);
      d.indicadores.retrato.piramideOutros = 0;
      d.indicadores.retrato.escolaridade = dist(
        [["Superior completo", 8, 73]],
        ["Sem escolaridade", 3, 27],
      );
    });
    render(<Tela aba="pessoas" podeGerarRelatorioAnual />);
    await lido();
    const rodape = (t: string) =>
      bloco(t).querySelector(".dashboard__base-calculo");
    // Cadastro completo: o mesmo link em todos.
    expect(rodape("Quem é o time")).toHaveTextContent(
      /^Idade e gerações calculadas com 11 de 11 pessoasVer colaboradores →$/,
    );
    for (const t of ["Gerações", "Idade e gênero"]) {
      expect(rodape(t)).toHaveTextContent(
        /^Calculado com 11 de 11 pessoasVer colaboradores →$/,
      );
    }
    // Com dado em branco: quem falta.
    expect(rodape("Escolaridade")).toHaveTextContent(
      /^Calculado com 8 de 11 pessoasVer quem falta →$/,
    );
  });

  it("número grande só no número: a unidade fica pequena, e o '—' não tem barra", async () => {
    servidorComQuemFalta((d) => {
      d.indicadores.gestao.mulheresNaGestao = sem("menos de 3 gestores");
      d.indicadores.retrato.geracoes = dist([]);
      d.indicadores.retrato.comNascimento = 2;
    });
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const numeros = [
      ...bloco("Quem é o time").querySelectorAll(".dashboard__numero"),
    ];
    expect(numeros[0]!.querySelector("dd")).toHaveTextContent("33 anos");
    expect(
      numeros[0]!.querySelector("dd .dashboard__unidade"),
    ).toHaveTextContent(/^anos$/);
    expect(
      numeros[0]!.querySelector(".dashboard__numero-trilho"),
    ).not.toBeNull();
    for (const n of numeros.slice(1)) {
      expect(n.querySelector("dd")).toHaveTextContent("—");
      expect(n.querySelector(".dashboard__numero-trilho")).toBeNull();
    }
    expect(numeros[1]).toHaveTextContent(
      "Mulheres na gestão · menos de 3 gestores—",
    );
    // O motivo diz o que falta de verdade: datas, não o tamanho do grupo.
    expect(numeros[2]).toHaveTextContent(
      "Geração mais presente · menos de 3 com data de nascimento—",
    );
    const destaque = bloco("Tempo de casa").querySelector(
      ".dashboard__destaque-valor",
    )!;
    expect(destaque).toHaveTextContent("2 anos");
    expect(destaque.querySelector(".dashboard__unidade")).toHaveTextContent(
      /^anos$/,
    );
  });

  it("Ver quem falta: painel lateral com quem é, o que falta e o atalho para a ficha", async () => {
    const pedido = servidorComQuemFalta();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Quem é o time");
    expect(b.querySelector(".dashboard__base-calculo")).toHaveTextContent(
      "Idade e gerações calculadas com 10 de 11 pessoasVer quem falta",
    );
    const abrir = within(b).getByRole("button", { name: /Ver quem falta/ });
    abrir.focus();
    fireEvent.click(abrir);
    const janela = await screen.findByRole("dialog", {
      name: "Pessoas sem data de nascimento ou gênero",
    });
    expect(janela).toHaveAttribute("data-lado", "direita");
    const linhas = await within(janela).findAllByRole("listitem");
    expect(
      pedido.mock.calls.some(
        ([u]) => String(u) === "/v1/dashboard/quem-falta?ano=2026",
      ),
    ).toBe(true);
    expect(linhas).toHaveLength(2);
    expect(janela).toHaveTextContent(
      "2 pessoas · Complete o cadastro para elas entrarem nas contas",
    );
    // Iniciais, nome, cargo e departamento à esquerda; o que falta à direita.
    expect(linhas[0]).toHaveTextContent(
      /^PUPessoa Sintética UmAnalista · Operações—Sem data de nascimento e gênero/,
    );
    expect(linhas[1]).toHaveTextContent(
      /^PDPessoa Sintética DoisSem cargo ou departamento—Sem gênero/,
    );
    // A linha inteira leva à edição do cadastro.
    expect(
      within(linhas[0]!).getByRole("link", {
        name: /Pessoa Sintética Um.*Completar o cadastro/,
      }),
    ).toHaveAttribute("href", edicaoDaFicha(FALTAM[0]!.colaboradorId));
    expect(janela).toHaveTextContent("2 no total");
    expect(
      within(janela).getByRole("link", { name: "Abrir em Colaboradores" }),
    ).toHaveAttribute("href", "#/pessoas/colaboradores");
    fireEvent.click(within(janela).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(abrir).toHaveFocus();
  });

  it("gênero em branco para todos: o atalho aparece mesmo com todas as idades", async () => {
    servidorComQuemFalta((d) => {
      d.indicadores.retrato.comNascimento = 11;
      d.indicadores.retrato.sexo = dist([], ["Não informado", 11, 100]);
    });
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const b = bloco("Quem é o time");
    expect(b).not.toHaveTextContent("gênero com");
    // O título diz só o que falta de verdade.
    fireEvent.click(within(b).getByRole("button", { name: /Ver quem falta/ }));
    expect(
      await screen.findByRole("dialog", { name: "Pessoas sem gênero" }),
    ).toBeVisible();
  });

  it("Gerações: a lista só com quem está sem data de nascimento", async () => {
    servidorComQuemFalta();
    render(<Tela aba="pessoas" podeGerarRelatorioAnual />);
    await lido();
    fireEvent.click(
      within(bloco("Gerações")).getByRole("button", { name: /Ver quem falta/ }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Pessoas sem data de nascimento",
    });
    expect(await within(janela).findAllByRole("listitem")).toHaveLength(1);
    expect(janela).toHaveTextContent(
      "1 pessoa · Complete o cadastro para ela entrar nas contas",
    );
    expect(janela).not.toHaveTextContent("Pessoa Sintética Dois");
  });

  it("quem falta com erro: avisa e tenta de novo", async () => {
    let falhar = true;
    servidorComQuemFalta(undefined, () =>
      Promise.resolve(
        falhar
          ? new Response("{}", { status: 500 })
          : new Response(JSON.stringify({ ano: 2026, pessoas: FALTAM }), {
              status: 200,
            }),
      ),
    );
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    fireEvent.click(
      within(bloco("Quem é o time")).getByRole("button", {
        name: /Ver quem falta/,
      }),
    );
    const janela = await screen.findByRole("dialog");
    expect(await within(janela).findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar a lista.",
    );
    falhar = false;
    fireEvent.click(
      within(janela).getByRole("button", { name: "Tentar de novo" }),
    );
    expect(await within(janela).findAllByRole("listitem")).toHaveLength(2);
  });

  it("ninguém falta: no mesmo canto, o atalho para os colaboradores", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    for (const nome of ["Quem é o time", "Tempo de casa"]) {
      const rodape = bloco(nome).querySelector<HTMLElement>(
        ".dashboard__base-calculo",
      )!;
      expect(rodape).toHaveTextContent("com 11 de 11 pessoas");
      expect(
        within(rodape).getByRole("link", { name: /Ver colaboradores/ }),
      ).toHaveAttribute("href", "#/pessoas/colaboradores");
      expect(rodape).not.toHaveTextContent("Ver quem falta");
    }
  });

  it("menu de ações nos dois cards: tabela e CSV com os mesmos números", async () => {
    servidorComQuemFalta();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const linhas = (t: HTMLElement) =>
      within(t)
        .getAllByRole("row")
        .map((r) =>
          [...r.querySelectorAll("th, td")].map((c) => c.textContent),
        );
    escolher("Quem é o time", "Ver como tabela");
    expect(linhas(within(bloco("Quem é o time")).getByRole("table"))).toEqual([
      ["Gênero", "Pessoas", "Percentual"],
      ["Mulheres", "5", "45%"],
      ["Homens", "4", "36%"],
      ["Não informado", "2", "18%"],
      ["Total", "11", "100%"],
    ]);
    escolher("Tempo de casa", "Ver como tabela");
    expect(
      linhas(within(bloco("Tempo de casa")).getByRole("table"))[1],
    ).toEqual(["Até 6 meses", "3", "27%"]);
    const { texto } = await capturarDownload(() =>
      escolher("Quem é o time", "Baixar CSV"),
    );
    expect(linhasDoCsv(texto).slice(0, 2)).toEqual([
      ["Gênero", "Pessoas", "Percentual"],
      ["Mulheres", "5", "45%"],
    ]);
  });

  it.each([
    ["visao-geral", "Custo de pessoas"],
    ["remuneracao", "Custo de pessoas mês a mês"],
  ] as const)(
    "%s › %s: o botão abre a Folha de Pagamento",
    async (aba, nome) => {
      servidorDosIndicadores();
      render(<Tela aba={aba} podeGerarRelatorioAnual />);
      await lido();
      expect(
        within(bloco(nome)).getByRole("link", {
          name: "Abrir folha de pagamento",
        }),
      ).toHaveAttribute("href", "#/folha");
    },
  );

  it("Pessoas hoje e tipo de vínculo ficam no topo do Resumo do time", async () => {
    servidorDosIndicadores();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    const topo = bloco("Resumo do time").querySelector<HTMLElement>(
      ".dashboard__resumo-cabeca",
    )!;
    expect(
      within(topo)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(["Pessoas hoje", "Pessoas ativas por tipo de vínculo"]);
    expect(topo.querySelectorAll(".dashboard__resumo-quadro")).toHaveLength(2);
    // Uma vez só na tela.
    expect(screen.getAllByText("Pessoas hoje")).toHaveLength(1);
  });

  it("o topo do resumo usa as mesmas colunas e o mesmo espaço dos indicadores", () => {
    const css = readFileSync(
      "src/screens/dashboard/DashboardScreen.css",
      "utf8",
    ).replace(/\r\n/g, "\n");
    const t264 = css.slice(css.indexOf("T264 — topo do resumo"));
    expect(t264).toMatch(
      /@media \(min-width: 80rem\) \{\s*\.dashboard__resumo-cabeca--com-quadros \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/,
    );
    expect(t264).toMatch(
      /\.dashboard__resumo-cabeca--com-quadros \+ \.dashboard__indicadores \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/,
    );
  });
});

// ---------------------------------------------------------------------------
// T266 — os cards de custo pela folha fechada

describe("T266 — custo de pessoas pela folha fechada", () => {
  afterEach(() => vi.unstubAllGlobals());

  const comFolha = () =>
    servidorAjustado((d) => {
      d.custo = {
        meses: [
          {
            mes: 10,
            pessoas: 11,
            total: com(44000),
            porPessoa: com(4000),
            partes: [
              {
                id: "salarios",
                rotulo: "Salários",
                valor: 33000,
                percentual: 75,
              },
              {
                id: "beneficios",
                rotulo: "Benefícios",
                valor: 11000,
                percentual: 25,
              },
            ],
            horasExtras: com(450),
            semFgts: true,
            semBeneficiosDaEmpresa: false,
          },
        ],
        porDepartamento: {
          itens: [
            {
              rotulo: "Operações",
              pessoas: 8,
              valor: 32000,
              porPessoa: 4000,
              percentual: 73,
            },
          ],
          agrupados: null,
        },
      };
    });

  it("Visão geral: o indicador e o card deixam de aguardar a folha", async () => {
    comFolha();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    expect(indicador("Custo por pessoa")).toHaveTextContent(
      "R$ 4.000folha de novembro",
    );
    expect(bloco("Custo de pessoas")).toHaveTextContent(
      "Custo do mês · novembroR$ 44.000",
    );
    expect(screen.getByRole("tabpanel").textContent).not.toMatch(
      /primeira folha/,
    );
  });

  it("Remuneração: indicadores, frase e os quatro blocos", async () => {
    comFolha();
    render(<Tela aba="remuneracao" podeGerarRelatorioAnual />);
    await lido();
    expect(indicador("Custo de pessoas")).toHaveTextContent("R$ 44.000");
    expect(indicador("Custo por pessoa")).toHaveTextContent("R$ 4.000");
    expect(indicador("Horas extras")).toHaveTextContent("R$ 450");
    expect(screen.getByRole("tabpanel")).toHaveTextContent(
      "Em novembro, o custo de pessoas foi de R$ 44.000: R$ 4.000 por pessoa. O salário mediano vem do cadastro: R$ 1.621.",
    );
    expect(
      within(bloco("Custo de pessoas mês a mês")).getByRole("group"),
    ).toBeVisible();
    expect(bloco("Para onde vai")).toHaveTextContent("BenefíciosR$ 11.00025%");
    expect(bloco("Custo por departamento")).toHaveTextContent(
      "OperaçõesR$ 32.000 · 73%",
    );
    expect(bloco("Horas extras")).toHaveTextContent("folhas fechadas de 2026");
    expect(screen.getByRole("tabpanel").textContent).not.toMatch(
      /primeira folha|primeiro fechamento/,
    );
  });

  it("CSV: o custo por pessoa do último mês fechado", async () => {
    comFolha();
    render(<Tela podeGerarRelatorioAnual />);
    await lido();
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    const menu = screen.getByRole("menu", { name: "Exportar" });
    const { texto } = await capturarDownload(() =>
      fireEvent.click(within(menu).getAllByRole("menuitem")[0]!),
    );
    expect(linhasDoCsv(texto)).toContainEqual([
      "Custo por pessoa (R$)",
      "4000",
      "folha de novembro",
    ]);
  });
});
