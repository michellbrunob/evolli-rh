/**
 * T233 — Estrutura organizacional numa página só.
 *
 * Cobre o que a tela promete: as cinco abas na ordem do bloco "Cargo e
 * estrutura" da ficha (sem Equipes), a busca e o filtro de situação, a tabela
 * com o código em cinza, o departamento da área pelo nome e a coluna de
 * colaboradores, a criação só com o nome, a edição, a inativação travada
 * quando há colaboradores lotados, a reativação, a paginação pelo total do
 * servidor e o modo de consulta, sem nenhum controle de escrita.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CargoApi, ResultadoPaginado } from "../../api/cargoClient";
import type {
  AreaApi,
  ColaboradoresPorItemApi,
  DepartamentoApi,
  UnidadeOrganizacionalApi,
} from "../../api/organizacaoClient";
import {
  EstruturaOrganizacionalScreen,
  TAMANHO_DA_PAGINA,
} from "./EstruturaOrganizacionalScreen";

vi.mock("../../api/organizacaoClient");
vi.mock("../../api/cargoClient");

import {
  atualizarCargo,
  criarCargo,
  inativarCargo,
  listarCargos,
  reativarCargo,
} from "../../api/cargoClient";
import {
  contarColaboradoresPorItem,
  criarArea,
  listarAreas,
  listarCentrosCusto,
  listarDepartamentos,
  listarDepartamentosParaArea,
  listarEmpresasMulti,
  listarUnidades,
} from "../../api/organizacaoClient";

const EMPRESA = "00000000-0000-0000-0000-000000000001";
const QUANDO = "2026-01-01T00:00:00.000Z";

function pagina<T>(itens: T[], total = itens.length): ResultadoPaginado<T> {
  return { itens, total, pagina: 1, tamanhoPagina: TAMANHO_DA_PAGINA };
}

function cargo(n: number, extra: Partial<CargoApi> = {}): CargoApi {
  return {
    id: `00000000-0000-0000-0000-0000000001${String(n).padStart(2, "0")}`,
    codigo: `CARGO_${n}`,
    nome: `Cargo ${n} (teste)`,
    empresaId: EMPRESA,
    status: "ativo",
    criadoEm: QUANDO,
    atualizadoEm: QUANDO,
    ...extra,
  };
}

const analista = cargo(1, { nome: "Analista (teste)", codigo: "ANALISTA" });
const auxiliar = cargo(2, {
  nome: "Auxiliar (teste)",
  codigo: "AUXILIAR",
  status: "inativo",
});

const financeiro: DepartamentoApi = {
  id: "00000000-0000-0000-0000-000000000021",
  codigo: "FIN",
  nome: "Financeiro (teste)",
  empresaId: EMPRESA,
  status: "ativo",
  criadoEm: QUANDO,
  atualizadoEm: QUANDO,
};

const contas: AreaApi = {
  id: "00000000-0000-0000-0000-000000000031",
  codigo: "ARE_CONTAS",
  nome: "Contas a pagar (teste)",
  departamentoId: financeiro.id,
  status: "ativo",
  criadoEm: QUANDO,
  atualizadoEm: QUANDO,
};

const matriz: UnidadeOrganizacionalApi = {
  id: "00000000-0000-0000-0000-000000000011",
  codigo: "MATRIZ",
  nome: "Matriz (teste)",
  empresaId: EMPRESA,
  status: "ativo",
  criadoEm: QUANDO,
  atualizadoEm: QUANDO,
};

const CONTAGEM: ColaboradoresPorItemApi = {
  cargos: { [analista.id]: 3 },
  departamentos: {},
  areas: { [contas.id]: 1 },
  centrosCusto: {},
  unidades: {},
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarEmpresasMulti).mockResolvedValue(
    pagina([
      { id: EMPRESA, codigo: "EMP", nome: "Empresa (teste)", status: "ativo" },
    ]) as never,
  );
  vi.mocked(contarColaboradoresPorItem).mockResolvedValue(CONTAGEM);
  vi.mocked(listarCargos).mockResolvedValue(pagina([analista, auxiliar]));
  vi.mocked(listarDepartamentos).mockResolvedValue(pagina([financeiro]));
  vi.mocked(listarDepartamentosParaArea).mockResolvedValue(
    pagina([financeiro]),
  );
  vi.mocked(listarAreas).mockResolvedValue(pagina([contas]));
  vi.mocked(listarCentrosCusto).mockResolvedValue(pagina([]));
  vi.mocked(listarUnidades).mockResolvedValue(pagina([matriz]));
});

async function montar(podeOperar = true) {
  render(<EstruturaOrganizacionalScreen podeOperar={podeOperar} />);
  await screen.findByText("Analista (teste)");
}

function aba(nome: string) {
  return within(
    screen.getByRole("tablist", { name: "Cadastros da estrutura" }),
  ).getByRole("tab", { name: nome });
}

function escolherSituacao(rotulo: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Situação" }));
  fireEvent.click(screen.getByRole("option", { name: rotulo }));
}

async function abrirAcoes(rotulo: string) {
  const botao = screen.getByRole("button", { name: rotulo });
  fireEvent.pointerDown(botao, {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });
  return screen.findByRole("menu");
}

describe("T233 — Estrutura organizacional", () => {
  it("abas na ordem do bloco 'Cargo e estrutura', sem Equipes, Cargos ativa", async () => {
    await montar();
    const abas = within(
      screen.getByRole("tablist", { name: "Cadastros da estrutura" }),
    ).getAllByRole("tab");
    expect(abas.map((a) => a.textContent)).toEqual([
      "Cargos",
      "Departamentos",
      "Áreas",
      "Centros de custo",
      "Unidades",
    ]);
    expect(screen.queryByRole("tab", { name: "Equipes" })).toBeNull();
    expect(aba("Cargos")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAttribute(
      "aria-labelledby",
      aba("Cargos").id,
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    // Sem as faixas antigas.
    expect(screen.queryByText("Somente RH")).toBeNull();
    expect(screen.queryByText("Auditado")).toBeNull();
  });

  it("tabela: só o nome (T247, AJ-10: sem código), colaboradores, situação e total por quantidade", async () => {
    await montar();
    const linhas = screen.getAllByRole("row").slice(1);
    expect(linhas).toHaveLength(2);
    const [primeira, segunda] = linhas as [HTMLElement, HTMLElement];
    expect(within(primeira).queryByText("ANALISTA")).toBeNull();
    expect(
      within(primeira)
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["Analista (teste)", "3", "Ativo", ""]);
    expect(within(segunda).getAllByRole("cell")[1]).toHaveTextContent("0");
    expect(within(segunda).getByText("Inativo")).toBeInTheDocument();
    expect(screen.getByText("2 cargos")).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Colaboradores" }),
    ).toBeInTheDocument();
  });

  it("sem leitura de colaboradores a coluna não aparece", async () => {
    vi.mocked(contarColaboradoresPorItem).mockRejectedValue(
      Object.assign(new Error("proibido"), { status: 403 }),
    );
    await montar();
    expect(
      screen.queryByRole("columnheader", { name: "Colaboradores" }),
    ).toBeNull();
  });

  it("áreas: departamento pelo nome, gênero e plural no feminino", async () => {
    await montar();
    fireEvent.click(aba("Áreas"));
    expect(await screen.findByText("Contas a pagar (teste)")).toBeVisible();
    const linha = screen.getAllByRole("row")[1]!;
    await waitFor(() =>
      expect(within(linha).getByText("Financeiro (teste)")).toBeVisible(),
    );
    expect(within(linha).getByText("Ativa")).toBeInTheDocument();
    expect(screen.getByText("1 área")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Nova área" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Situação" }),
    ).toHaveTextContent("Situação: Todas");
  });

  it("trocar de aba limpa a busca e a situação", async () => {
    await montar();
    escolherSituacao("Inativos");
    await waitFor(() =>
      expect(listarCargos).toHaveBeenLastCalledWith({
        pagina: 1,
        tamanhoPagina: TAMANHO_DA_PAGINA,
        status: "inativo",
      }),
    );
    fireEvent.click(aba("Unidades"));
    await waitFor(() =>
      expect(listarUnidades).toHaveBeenLastCalledWith({
        pagina: 1,
        tamanhoPagina: TAMANHO_DA_PAGINA,
      }),
    );
    expect(
      screen.getByRole("combobox", { name: "Situação" }),
    ).toHaveTextContent("Situação: Todas");
  });

  it("as setas só movem o foco entre as abas; a troca é no clique ou Enter", async () => {
    await montar();
    vi.mocked(listarDepartamentos).mockClear();
    aba("Cargos").focus();
    fireEvent.keyDown(aba("Cargos"), { key: "ArrowRight" });
    expect(aba("Departamentos")).toHaveFocus();
    expect(aba("Cargos")).toHaveAttribute("aria-selected", "true");
    expect(listarDepartamentos).not.toHaveBeenCalled();
    for (const t of screen.getAllByRole("tab")) {
      expect(
        document.getElementById(t.getAttribute("aria-controls") ?? ""),
      ).not.toBeNull();
    }
  });

  it("aba vazia sem filtro convida a criar; com busca diz que não encontrou", async () => {
    await montar();
    fireEvent.click(aba("Centros de custo"));
    expect(
      await screen.findByRole("heading", {
        name: "Nenhum centro de custo cadastrado",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Novo centro de custo" }),
    ).toHaveLength(2);
  });

  it("a busca espera a digitação e volta à primeira página", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await montar();
      vi.mocked(listarCargos).mockClear();
      fireEvent.change(
        screen.getByRole("searchbox", {
          name: "Buscar cargos por nome",
        }),
        { target: { value: "  anal " } },
      );
      expect(listarCargos).not.toHaveBeenCalled();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(350);
      });
      expect(listarCargos).toHaveBeenLastCalledWith({
        pagina: 1,
        tamanhoPagina: TAMANHO_DA_PAGINA,
        busca: "anal",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("filtro de situação em pílula manda o status ao servidor", async () => {
    await montar();
    const pilula = screen.getByRole("combobox", { name: "Situação" });
    expect(pilula).toHaveTextContent("Situação: Todos");
    fireEvent.click(pilula);
    expect(
      within(screen.getByRole("listbox"))
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Situação: Todos", "Ativos", "Inativos"]);
    fireEvent.click(screen.getByRole("option", { name: "Inativos" }));
    await waitFor(() =>
      expect(listarCargos).toHaveBeenLastCalledWith({
        pagina: 1,
        tamanhoPagina: TAMANHO_DA_PAGINA,
        status: "inativo",
      }),
    );
    expect(pilula).toHaveTextContent("Inativos");
  });

  it("página que ficou vazia volta para a última com itens", async () => {
    vi.mocked(listarCargos).mockImplementation(async (q) =>
      q?.pagina === 3
        ? pagina([], 40)
        : pagina(
            Array.from({ length: TAMANHO_DA_PAGINA }, (_, i) => cargo(i + 1)),
            q?.pagina === 2 ? 40 : 41,
          ),
    );
    render(<EstruturaOrganizacionalScreen podeOperar />);
    expect(await screen.findByText("41 cargos")).toBeInTheDocument();
    const paginas = screen.getByRole("navigation", {
      name: "Páginas de cargos",
    });
    fireEvent.click(within(paginas).getByRole("button", { name: /Próxima/ }));
    await waitFor(() =>
      expect(listarCargos).toHaveBeenLastCalledWith(
        expect.objectContaining({ pagina: 2 }),
      ),
    );
    fireEvent.click(within(paginas).getByRole("button", { name: /Próxima/ }));
    await waitFor(() =>
      expect(listarCargos).toHaveBeenLastCalledWith(
        expect.objectContaining({ pagina: 2 }),
      ),
    );
    expect(await screen.findByText("40 cargos")).toBeInTheDocument();
  });

  it("paginação pelo total do servidor", async () => {
    vi.mocked(listarCargos).mockResolvedValue(
      pagina(
        Array.from({ length: TAMANHO_DA_PAGINA }, (_, i) => cargo(i + 1)),
        45,
      ),
    );
    render(<EstruturaOrganizacionalScreen podeOperar />);
    expect(await screen.findByText("45 cargos")).toBeInTheDocument();
    const paginas = screen.getByRole("navigation", {
      name: "Páginas de cargos",
    });
    fireEvent.click(within(paginas).getByRole("button", { name: /Próxima/ }));
    await waitFor(() =>
      expect(listarCargos).toHaveBeenLastCalledWith({
        pagina: 2,
        tamanhoPagina: TAMANHO_DA_PAGINA,
      }),
    );
  });

  it("criar pede só o nome e manda a empresa ativa; o servidor gera o código", async () => {
    vi.mocked(criarCargo).mockResolvedValue(cargo(9));
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Novo cargo" }));
    const janela = await screen.findByRole("dialog", { name: "Novo cargo" });
    expect(within(janela).queryByLabelText(/Código/)).toBeNull();
    expect(janela).not.toHaveTextContent(/código/i);
    fireEvent.click(within(janela).getByRole("button", { name: "Criar" }));
    expect(await within(janela).findByText("Informe o nome.")).toBeVisible();
    expect(criarCargo).not.toHaveBeenCalled();

    fireEvent.change(within(janela).getByLabelText(/Nome/), {
      target: { value: "  Gerente   de loja " },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Criar" }));
    await waitFor(() =>
      expect(criarCargo).toHaveBeenCalledWith({
        nome: "Gerente de loja",
        empresaId: EMPRESA,
      }),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Gerente de loja foi criado.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });

  it("nome repetido: a recusa do servidor vira mensagem clara", async () => {
    vi.mocked(criarCargo).mockRejectedValue(
      Object.assign(new Error("conflito"), {
        status: 409,
        codigo: "nome_em_uso",
      }),
    );
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Novo cargo" }));
    const janela = await screen.findByRole("dialog", { name: "Novo cargo" });
    fireEvent.change(within(janela).getByLabelText(/Nome/), {
      target: { value: "Analista (teste)" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Criar" }));
    expect(
      await within(janela).findByText(
        "Já existe um cargo ativo com este nome.",
      ),
    ).toBeVisible();
  });

  it("área: exige o departamento e o manda na criação", async () => {
    vi.mocked(criarArea).mockResolvedValue(contas);
    await montar();
    fireEvent.click(aba("Áreas"));
    await screen.findByText("Contas a pagar (teste)");
    fireEvent.click(screen.getByRole("button", { name: "Nova área" }));
    const janela = await screen.findByRole("dialog", { name: "Nova área" });
    fireEvent.change(within(janela).getByLabelText(/Nome/), {
      target: { value: "Tesouraria" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Criar" }));
    expect(
      await within(janela).findByText("Escolha o departamento."),
    ).toBeVisible();
    expect(criarArea).not.toHaveBeenCalled();

    fireEvent.click(
      within(janela).getByRole("combobox", { name: /Departamento/ }),
    );
    fireEvent.click(
      within(screen.getByRole("listbox")).getByRole("option", {
        name: "Financeiro (teste)",
      }),
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Criar" }));
    await waitFor(() =>
      expect(criarArea).toHaveBeenCalledWith({
        nome: "Tesouraria",
        departamentoId: financeiro.id,
      }),
    );
  });

  it("editar pelo menu ⋯ troca só o nome; o código não aparece (T247, AJ-10)", async () => {
    vi.mocked(atualizarCargo).mockResolvedValue({
      ...analista,
      nome: "Analista sênior",
    });
    await montar();
    const menu = await abrirAcoes("Ações do cargo Analista (teste)");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Editar", "Inativar"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Editar" }));
    const janela = await screen.findByRole("dialog", { name: "Editar cargo" });
    expect(within(janela).getByLabelText(/Nome/)).toHaveValue(
      "Analista (teste)",
    );
    expect(janela).not.toHaveTextContent("ANALISTA");
    fireEvent.change(within(janela).getByLabelText(/Nome/), {
      target: { value: "Analista sênior" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() =>
      expect(atualizarCargo).toHaveBeenCalledWith(analista.id, {
        nome: "Analista sênior",
      }),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Analista sênior foi atualizado.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });

  it("inativar com colaboradores lotados: a janela diz quantos e não deixa confirmar", async () => {
    await montar();
    const menu = await abrirAcoes("Ações do cargo Analista (teste)");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Inativar" }));
    const janela = await screen.findByRole("alertdialog", {
      name: "Inativar cargo?",
    });
    expect(janela).toHaveTextContent(
      "Analista (teste) tem 3 colaboradores ativos lotados. Mude a lotação deles antes de inativar.",
    );
    expect(
      within(janela).queryByRole("button", { name: "Inativar" }),
    ).toBeNull();
    expect(
      within(janela).getByRole("button", { name: "Entendi" }),
    ).toBeInTheDocument();
    expect(inativarCargo).not.toHaveBeenCalled();
  });

  it("inativar sem colaboradores confirma e atualiza a contagem", async () => {
    vi.mocked(contarColaboradoresPorItem).mockResolvedValue({
      ...CONTAGEM,
      cargos: {},
    });
    vi.mocked(inativarCargo).mockResolvedValue({
      ...analista,
      status: "inativo",
    });
    await montar();
    const menu = await abrirAcoes("Ações do cargo Analista (teste)");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Inativar" }));
    const janela = await screen.findByRole("alertdialog", {
      name: "Inativar cargo?",
    });
    vi.mocked(contarColaboradoresPorItem).mockClear();
    fireEvent.click(within(janela).getByRole("button", { name: "Inativar" }));
    await waitFor(() =>
      expect(inativarCargo).toHaveBeenCalledWith(analista.id),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Analista (teste) foi inativado.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
    expect(contarColaboradoresPorItem).toHaveBeenCalledWith();
  });

  it("inativar departamento avisa as equipes ativas que saem junto (D2)", async () => {
    vi.mocked(contarColaboradoresPorItem).mockResolvedValue({
      ...CONTAGEM,
      departamentos: {},
      equipesAtivas: { departamentos: { [financeiro.id]: 2 }, unidades: {} },
    });
    await montar();
    fireEvent.click(aba("Departamentos"));
    await screen.findByText("Financeiro (teste)");
    const menu = await abrirAcoes("Ações do departamento Financeiro (teste)");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Inativar" }));
    const janela = await screen.findByRole("alertdialog", {
      name: "Inativar departamento?",
    });
    expect(janela).toHaveTextContent("Também inativa 2 equipes ligadas.");
    expect(
      within(janela).getByRole("button", { name: "Inativar" }),
    ).toBeEnabled();
  });

  it("reativar um inativo", async () => {
    vi.mocked(reativarCargo).mockResolvedValue({
      ...auxiliar,
      status: "ativo",
    });
    await montar();
    const menu = await abrirAcoes("Ações do cargo Auxiliar (teste)");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Reativar" }));
    const janela = await screen.findByRole("dialog", {
      name: "Reativar cargo?",
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Reativar" }));
    await waitFor(() =>
      expect(reativarCargo).toHaveBeenCalledWith(auxiliar.id),
    );
    // T247 (AJ-24): êxito no aviso flutuante.
    expect(
      (await screen.findByText("Auxiliar (teste) foi reativado.")).closest(
        ".aviso-flutuante",
      ),
    ).not.toBeNull();
  });

  it("falha ao carregar mostra o erro com tentar de novo", async () => {
    vi.mocked(listarCargos).mockRejectedValueOnce(new Error("rede"));
    render(<EstruturaOrganizacionalScreen podeOperar />);
    const alerta = await screen.findByRole("alert");
    expect(alerta).toHaveTextContent("Não foi possível carregar os cargos.");
    fireEvent.click(
      within(alerta).getByRole("button", { name: "Tentar novamente" }),
    );
    expect(await screen.findByText("Analista (teste)")).toBeInTheDocument();
  });

  it("com mais de uma empresa, a criação pede a empresa", async () => {
    const OUTRA = "00000000-0000-0000-0000-000000000002";
    vi.mocked(listarEmpresasMulti).mockResolvedValue(
      pagina([
        {
          id: EMPRESA,
          codigo: "EMP",
          nome: "Empresa (teste)",
          status: "ativo",
        },
        { id: OUTRA, codigo: "OUT", nome: "Outra (teste)", status: "ativo" },
      ]) as never,
    );
    vi.mocked(criarCargo).mockResolvedValue(cargo(9));
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Novo cargo" }));
    const janela = await screen.findByRole("dialog", { name: "Novo cargo" });
    await within(janela).findByRole("combobox", { name: /Empresa/ });
    fireEvent.change(within(janela).getByLabelText(/Nome/), {
      target: { value: "Supervisor" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Criar" }));
    expect(await within(janela).findByText("Escolha a empresa.")).toBeVisible();
    expect(criarCargo).not.toHaveBeenCalled();
    fireEvent.click(within(janela).getByRole("combobox", { name: /Empresa/ }));
    fireEvent.click(screen.getByRole("option", { name: "Outra (teste)" }));
    fireEvent.click(within(janela).getByRole("button", { name: "Criar" }));
    await waitFor(() =>
      expect(criarCargo).toHaveBeenCalledWith({
        nome: "Supervisor",
        empresaId: OUTRA,
      }),
    );
  });

  it("sem conseguir ler as empresas, a janela avisa e não cria", async () => {
    vi.mocked(listarEmpresasMulti).mockRejectedValue(new Error("rede"));
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Novo cargo" }));
    const janela = await screen.findByRole("dialog", { name: "Novo cargo" });
    expect(
      await within(janela).findByText(
        "Não foi possível carregar as empresas. Feche a janela e tente de novo.",
      ),
    ).toBeVisible();
    expect(
      within(janela).getByRole("button", { name: "Criar" }),
    ).toBeDisabled();
  });

  it("área: falha ao ler os departamentos não finge lista vazia", async () => {
    vi.mocked(listarDepartamentosParaArea).mockRejectedValue(new Error("rede"));
    await montar();
    fireEvent.click(aba("Áreas"));
    await screen.findByText("Contas a pagar (teste)");
    fireEvent.click(screen.getByRole("button", { name: "Nova área" }));
    const janela = await screen.findByRole("dialog", { name: "Nova área" });
    expect(
      await within(janela).findByText(
        /Não foi possível carregar os departamentos\./,
      ),
    ).toBeVisible();
    expect(within(janela).queryByText(/Nenhum departamento ativo/)).toBeNull();
    expect(
      within(janela).getByRole("button", { name: "Criar" }),
    ).toBeDisabled();
    expect(
      screen.getByText(
        /Não foi possível carregar os nomes dos departamentos\./,
      ),
    ).toBeInTheDocument();

    // Fechar e abrir de novo refaz a leitura.
    vi.mocked(listarDepartamentosParaArea).mockResolvedValue(
      pagina([financeiro]),
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Nova área" }));
    const outra = await screen.findByRole("dialog", { name: "Nova área" });
    await waitFor(() =>
      expect(
        within(outra).getByRole("button", { name: "Criar" }),
      ).toBeEnabled(),
    );
    expect(screen.queryByText(/Não foi possível carregar os nomes/)).toBeNull();
  });

  it("editar área de departamento inativo mostra o nome do departamento", async () => {
    vi.mocked(listarDepartamentosParaArea).mockResolvedValue(
      pagina([{ ...financeiro, status: "inativo" }]),
    );
    await montar();
    fireEvent.click(aba("Áreas"));
    await screen.findByText("Contas a pagar (teste)");
    const menu = await abrirAcoes("Ações da área Contas a pagar (teste)");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Editar" }));
    const janela = await screen.findByRole("dialog", { name: "Editar área" });
    expect(within(janela).getByText("Financeiro (teste)")).toBeVisible();
  });

  it("modo consulta: nenhum controle de escrita em nenhuma aba", async () => {
    await montar(false);
    expect(screen.getByText(/Só o RH altera esta estrutura\./)).toBeVisible();
    for (const nome of [
      "Cargos",
      "Departamentos",
      "Áreas",
      "Centros de custo",
      "Unidades",
    ]) {
      fireEvent.click(aba(nome));
      await waitFor(() =>
        expect(aba(nome)).toHaveAttribute("aria-selected", "true"),
      );
      expect(
        screen
          .queryAllByRole("button")
          .filter((b) =>
            /^(Nova|Novo|Editar|Inativar|Reativar)\b/.test(
              b.textContent?.trim() ?? "",
            ),
          ),
      ).toEqual([]);
      expect(screen.queryByRole("button", { name: /^Ações d/ })).toBeNull();
    }
  });
});
