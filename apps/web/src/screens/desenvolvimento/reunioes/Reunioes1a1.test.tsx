/**
 * T222 — Reuniões 1:1 na tela: lista (estado vazio, indicadores, situação,
 * filtros, exportação), registro em 2 etapas (data futura bloqueada,
 * entregável sem título ignorado, e-mail desabilitado sem SMTP), página da
 * 1:1 (nota só para quem pode, exclusão com as contagens) e o histórico.
 * Servidor simulado; dados sintéticos.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  HistoricoDe1a1,
  PessoasParaRegistrar,
  PreparoDa1a1,
} from "../../../api/reunioes1a1Client";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../../test/registroDeExportacao";
import { baixarArquivo } from "../../dashboard/exportacao";
import { ProvedorDeAvisos } from "../../pesquisas/avisos";
import { AssistenteDa1a1 } from "./AssistenteDa1a1";
import {
  EscolhaDaPessoa1a1,
  ordenarPorTempoSem1a1,
} from "./EscolhaDaPessoa1a1";
import { LembreteAosGestores } from "./LembreteAosGestores";
import { HistoricoDa1a1 } from "./HistoricoDa1a1";
import { ListaDe1a1 } from "./ListaDe1a1";
import { PaginaDa1a1 } from "./PaginaDa1a1";
import type { ServicoDas1a1 } from "./servicoDas1a1";
import {
  LINHA_EM_DIA,
  LINHA_SEM,
  listaDeTeste,
  reuniaoDeTeste,
} from "./dadosDeTesteDas1a1";

vi.mock("../../dashboard/exportacao", async (original) => {
  const actual = await original<typeof import("../../dashboard/exportacao")>();
  return { ...actual, baixarArquivo: vi.fn() };
});

afterEach(() => {
  vi.restoreAllMocks();
});

const PREPARO: PreparoDa1a1 = {
  colaborador: { id: "p1", nome: "Ana Sintética" },
  gestorDoCadastro: { id: "g1", nome: "Gestora Exemplo" },
  gestorSugerido: { id: "g1", nome: "Gestora Exemplo" },
  entregaveisAbertos: [
    {
      id: "a1",
      titulo: "Ler o guia",
      responsavel: "colaborador",
      prazo: null,
      origem: { reuniaoId: "r0", data: "2026-11-01" },
    },
  ],
  temPdi: true,
  podeNotaPrivada: true,
  podeTrocarGestor: true,
  emailDisponivel: false,
};

const PESSOAS: PessoasParaRegistrar = {
  itens: [LINHA_EM_DIA, LINHA_SEM],
  temTime: true,
  papel: "rh",
};

function servicoFalso(extra: Partial<ServicoDas1a1> = {}): ServicoDas1a1 {
  const r = reuniaoDeTeste();
  return {
    listar: vi.fn().mockResolvedValue(listaDeTeste()),
    exportar: vi.fn().mockResolvedValue({ linhas: [LINHA_EM_DIA] }),
    pessoas: vi.fn().mockResolvedValue(PESSOAS),
    preparo: vi.fn().mockResolvedValue(PREPARO),
    registrar: vi.fn().mockResolvedValue({ id: "novo", aviso: null }),
    obter: vi.fn().mockResolvedValue(r),
    alterar: vi.fn().mockResolvedValue(r),
    salvarNota: vi
      .fn()
      .mockResolvedValue({ notaAtualizadaEm: "2026-12-01T12:00:00.000Z" }),
    excluir: vi.fn().mockResolvedValue(undefined),
    concluirEntregavel: vi.fn().mockResolvedValue(r),
    reabrirEntregavel: vi.fn().mockResolvedValue(r),
    alterarEntregavel: vi.fn().mockResolvedValue(r),
    excluirEntregavel: vi.fn().mockResolvedValue(r),
    comentarEntregavel: vi.fn().mockResolvedValue({ ...r, aviso: null }),
    historico: vi.fn(),
    gestores: vi.fn(),
    previa: vi.fn(),
    teste: vi.fn(),
    lembrar: vi.fn(),
    pdf: vi.fn().mockResolvedValue({
      blob: new Blob(["%PDF-1.4"]),
      nome: "1a1.pdf",
    }),
    ...extra,
  };
}

describe("lista das 1:1 (R-02..R-07)", () => {
  it("estado vazio explica, chama para registrar e lembrar e conta a empresa", async () => {
    const servico = servicoFalso({
      listar: vi.fn().mockResolvedValue(
        listaDeTeste({
          totais: { ativos: 7, gestoresComTime: 1, reunioes: 0 },
        }),
      ),
    });
    const onNavegar = vi.fn();
    render(<ListaDe1a1 servico={servico} onNavegar={onNavegar} />);
    expect(
      await screen.findByRole("heading", {
        name: "Nenhuma 1:1 registrada ainda",
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "7 colaboradores ativos e 1 gestor com time. O colaborador vê a 1:1 registrada no Portal.",
      ),
    ).toBeTruthy();
    // Revisão T222 (item 13): os chips do vazio, com plural.
    for (const chip of [
      "Nota privada",
      "Entregáveis com prazo",
      "1 gestor com time",
    ])
      expect(screen.getByText(chip).getAttribute("role")).toBe("listitem");
    fireEvent.click(screen.getByRole("button", { name: "Lembrar gestores" }));
    expect(onNavegar).toHaveBeenCalledWith({ tela: "lembrete1a1" });
  });

  it("indicadores, situação por pessoa e aba das 1:1 selecionada", async () => {
    render(<ListaDe1a1 servico={servicoFalso()} onNavegar={vi.fn()} />);
    const tabela = await screen.findByRole("table", { name: "Reuniões 1:1" });
    const linhas = within(tabela).getAllByRole("row");
    expect(linhas).toHaveLength(3);
    expect(within(linhas[1]!).getByText("Sem 1:1")).toBeTruthy();
    expect(within(linhas[2]!).getByText("Em dia")).toBeTruthy();
    expect(within(linhas[2]!).getByText("há 6 dias")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText("1 conversa registrada")).toBeTruthy();
    expect(
      screen
        .getByRole("tab", { name: "Reuniões 1:1" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("Mostrando 1–2 de 2 pessoas")).toBeTruthy();
  });

  it("filtro por situação com contagem refaz a consulta", async () => {
    const servico = servicoFalso();
    render(<ListaDe1a1 servico={servico} onNavegar={vi.fn()} />);
    await screen.findByRole("table", { name: "Reuniões 1:1" });
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("checkbox", { name: /Sem 1:1/ }));
    await waitFor(() =>
      expect(vi.mocked(servico.listar)).toHaveBeenLastCalledWith(
        expect.objectContaining({ situacao: ["sem"], pagina: 1 }),
      ),
    );
    expect(within(dialogo).getByText("Sem gestor")).toBeTruthy();
  });

  it("exportar Excel respeita os filtros e baixa a planilha", async () => {
    const servico = servicoFalso();
    render(<ListaDe1a1 servico={servico} onNavegar={vi.fn()} />);
    await screen.findByRole("table", { name: "Reuniões 1:1" });
    // Revisão T222 (menus, item 7): o Excel fica no menu Exportar.
    fireEvent.pointerDown(screen.getByRole("button", { name: /^Exportar/ }), {
      button: 0,
      ctrlKey: false,
    });
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent("o colaborador vê a 1:1 no Portal");
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Excel da lista" }),
    );
    await waitFor(() => expect(vi.mocked(baixarArquivo)).toHaveBeenCalled());
    esperarRegistroAntesDe(baixarArquivo, "lista_de_1a1");
    expect(vi.mocked(servico.exportar)).toHaveBeenCalledWith(
      expect.objectContaining({ ordenar: "tempo" }),
    );
  });

  it("exportar Excel sem registro na trilha: a planilha não sai e o aviso de erro aparece (R-227)", async () => {
    vi.mocked(baixarArquivo).mockClear();
    falharORegistroDaExportacao();
    render(
      <ProvedorDeAvisos>
        <ListaDe1a1 servico={servicoFalso()} onNavegar={vi.fn()} />
      </ProvedorDeAvisos>,
    );
    await screen.findByRole("table", { name: "Reuniões 1:1" });
    fireEvent.pointerDown(screen.getByRole("button", { name: /^Exportar/ }), {
      button: 0,
      ctrlKey: false,
    });
    const menu = await screen.findByRole("menu");
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Excel da lista" }),
    );
    expect(
      await screen.findByText(
        "Não foi possível gerar a planilha. Tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(baixarArquivo).not.toHaveBeenCalled();
  });

  it("revisão T222 (menus, item 7): ⋯ da linha com Ver, Registrar e Abrir cadastro", async () => {
    const onNavegar = vi.fn();
    render(<ListaDe1a1 servico={servicoFalso()} onNavegar={onNavegar} />);
    await screen.findByRole("table", { name: "Reuniões 1:1" });
    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Ações de Ana Sintética" }),
      {
        button: 0,
        ctrlKey: false,
      },
    );
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Ver 1:1 da pessoa", "Registrar 1:1", "Abrir cadastro"]);
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Registrar 1:1" }),
    );
    expect(onNavegar).toHaveBeenLastCalledWith({
      tela: "novaReuniao",
      colaboradorId: "p1",
    });
  });

  it("revisão T222 (menus, item 3): Nova 1:1 com seta, descrição e rodapé", async () => {
    render(<ListaDe1a1 servico={servicoFalso()} onNavegar={vi.fn()} />);
    await screen.findByRole("table", { name: "Reuniões 1:1" });
    fireEvent.pointerDown(screen.getByRole("button", { name: /Nova 1:1/ }), {
      button: 0,
      ctrlKey: false,
    });
    const menu = await screen.findByRole("menu");
    expect(
      within(menu).getByRole("menuitem", { name: "Registrar 1:1" }),
    ).toHaveAccessibleDescription(
      "Uma conversa que já aconteceu, com entregáveis",
    );
    expect(menu.querySelectorAll(".pdi-menu-item__seta")).toHaveLength(2);
    expect(menu).toHaveTextContent(
      "O colaborador vê a 1:1 registrada no Portal.",
    );
  });
});

describe("escolha de quem (R-08, revisão item 10)", () => {
  it("abas Meu time/Todos, contadores, filtros, colunas e Registrar por linha", async () => {
    const onRegistrar = vi.fn();
    render(
      <EscolhaDaPessoa1a1
        servico={servicoFalso()}
        tituloId="t"
        onRegistrar={onRegistrar}
        onVoltar={vi.fn()}
      />,
    );
    const time = await screen.findByRole("tab", { name: /Meu time/ });
    expect(time.getAttribute("aria-selected")).toBe("true");
    const tabela = screen.getByRole("table", {
      name: "Pessoas para registrar 1:1",
    });
    for (const c of ["Gestor", "Última 1:1", "Entregáveis", "PDI", "Situação"])
      expect(
        within(tabela).getByRole("columnheader", { name: c }),
      ).toBeTruthy();
    // No meu time, só a pessoa do time.
    expect(within(tabela).getAllByRole("row")).toHaveLength(2);
    fireEvent.click(screen.getByRole("tab", { name: /Todos da empresa/ }));
    const linhas = within(tabela).getAllByRole("row");
    // Ordem: mais tempo sem 1:1 (quem nunca teve primeiro).
    expect(linhas[1]).toHaveTextContent("Bruno Fictício");
    expect(linhas[2]).toHaveTextContent("Em andamento");
    const indicadores = screen.getByRole("region", {
      name: "Situação das pessoas",
    });
    expect(indicadores).toHaveTextContent("Em dia1pessoa");
    expect(indicadores).toHaveTextContent("Sem 1:11pessoa");
    expect(screen.getByRole("combobox", { name: "Gestor" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Departamento" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Situação" })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Registrar 1:1 com Ana Sintética" }),
    );
    expect(onRegistrar).toHaveBeenCalledWith("p1");
  });

  it("revisão T222 (menus, item 8): ordenar por nome A–Z", async () => {
    render(
      <EscolhaDaPessoa1a1
        servico={servicoFalso()}
        tituloId="t"
        onRegistrar={vi.fn()}
        onVoltar={vi.fn()}
      />,
    );
    fireEvent.click(
      await screen.findByRole("tab", { name: /Todos da empresa/ }),
    );
    const ordem = screen.getByRole("combobox", { name: "Ordenar" });
    expect(ordem).toHaveTextContent("Mais tempo sem 1:1");
    fireEvent.click(ordem);
    fireEvent.click(await screen.findByRole("option", { name: /Nome A–Z/ }));
    const linhas = within(
      screen.getByRole("table", { name: "Pessoas para registrar 1:1" }),
    ).getAllByRole("row");
    expect(linhas[1]).toHaveTextContent("Ana Sintética");
  });

  it("ordena por mais tempo sem 1:1", () => {
    expect(
      ordenarPorTempoSem1a1([LINHA_EM_DIA, LINHA_SEM]).map(
        (l) => l.colaborador.id,
      ),
    ).toEqual(["p2", "p1"]);
  });
});

describe("registrar 1:1 (R-09..R-18)", () => {
  function montarAssistente(
    servico: ServicoDas1a1,
    extra: { onAbrir?: () => void; onTrocarPessoa?: () => void } = {},
  ) {
    render(
      <AssistenteDa1a1
        servico={servico}
        tituloId="t"
        colaboradorId="p1"
        hoje="2026-12-01"
        onVoltar={vi.fn()}
        onAbrir={extra.onAbrir ?? vi.fn()}
        onTrocarPessoa={extra.onTrocarPessoa ?? vi.fn()}
      />,
    );
  }
  async function avancar() {
    const proximo = await screen.findByRole("button", {
      name: "Próximo: Registro",
    });
    await waitFor(() =>
      expect((proximo as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(proximo);
  }

  it("data futura bloqueia o avanço (R-11)", async () => {
    const servico = servicoFalso();
    montarAssistente(servico);
    await waitFor(() => expect(servico.preparo).toHaveBeenCalledWith("p1"));
    const data = await screen.findByLabelText("Data");
    fireEvent.change(data, { target: { value: "2026-12-02" } });
    await avancar();
    expect(
      await screen.findByText(/A data não pode ser no futuro/),
    ).toBeTruthy();
    expect(servico.registrar).not.toHaveBeenCalled();
  });

  it("item 11: o campo Gestor vem do cadastro, com o aviso e o lembrete de 1:1", async () => {
    const lembrar = vi.fn().mockResolvedValue({
      id: "l1",
      situacao: "enviado",
      enfileirados: 1,
      semEmail: 0,
      bloqueados: 0,
    });
    const servico = servicoFalso({
      lembrar,
      preparo: vi.fn().mockResolvedValue({
        ...PREPARO,
        podeLembrar: true,
        emailDisponivel: true,
      }),
    });
    const onTrocarPessoa = vi.fn();
    montarAssistente(servico, { onTrocarPessoa });
    expect(
      await screen.findByText("A 1:1 é com Gestora Exemplo."),
    ).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Gestor" })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Enviar lembrete de 1:1" }),
    );
    await waitFor(() =>
      expect(lembrar).toHaveBeenCalledWith({
        gestorIds: ["g1"],
        colaboradorIds: ["p1"],
        quando: "agora",
        prazoSemanas: 1,
        reenviar: false,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
    expect(onTrocarPessoa).toHaveBeenCalled();
  });

  it("item 11: sem gestor no cadastro, fica com o RH e o aviso", async () => {
    const servico = servicoFalso({
      preparo: vi.fn().mockResolvedValue({
        ...PREPARO,
        gestorDoCadastro: null,
        gestorSugerido: null,
      }),
    });
    montarAssistente(servico);
    expect(
      await screen.findByText(
        /não tem gestor no cadastro: a 1:1 fica com o RH/,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Enviar lembrete de 1:1" }),
    ).toBeNull();
  });

  it("item 12: resumo com Alterar, nota recolhida e entregáveis começando em 0", async () => {
    const servico = servicoFalso();
    montarAssistente(servico);
    await waitFor(() => expect(servico.preparo).toHaveBeenCalled());
    await avancar();
    const resumo = await screen.findByRole("group", { name: "Resumo" });
    expect(resumo).toHaveTextContent("Ana Sintética e Gestora Exemplo");
    expect(resumo).toHaveTextContent("01/12/2026 · Analista");
    expect(screen.getByText("Nenhum entregável ainda.")).toBeTruthy();
    expect(screen.queryByLabelText("Entregável 1")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Nota privada" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar nota privada" }),
    );
    expect(screen.getByRole("textbox", { name: "Nota privada" })).toBeTruthy();
    fireEvent.click(within(resumo).getByRole("button", { name: "Alterar" }));
    expect(await screen.findByLabelText("Data")).toBeTruthy();
  });

  it("salva ignorando entregável sem título, com anterior feito e sem e-mail (R-16, R-17, D2)", async () => {
    const servico = servicoFalso();
    const onAbrir = vi.fn();
    montarAssistente(servico, { onAbrir });
    await waitFor(() => expect(servico.preparo).toHaveBeenCalled());
    await avancar();
    fireEvent.click(
      await screen.findByRole("checkbox", { name: /Ler o guia/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar entregável" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Adicionar entregável" }),
    );
    fireEvent.change(screen.getByLabelText("Entregável 2"), {
      target: { value: " Revisar o relatório " },
    });
    const email = screen.getByRole("checkbox", {
      name: "Avisar o colaborador por e-mail",
    }) as HTMLInputElement;
    expect(email.disabled).toBe(true);
    expect(
      screen.getByText(/O e-mail do sistema ainda não está configurado/),
    ).toBeTruthy();
    expect(screen.getByText(/tem um PDI em andamento/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Salvar 1:1" }));
    await waitFor(() => expect(servico.registrar).toHaveBeenCalled());
    expect(vi.mocked(servico.registrar).mock.calls[0]![0]).toMatchObject({
      colaboradorId: "p1",
      gestorId: "g1",
      data: "2026-12-01",
      entregaveis: [
        {
          titulo: "Revisar o relatório",
          responsavel: "colaborador",
          prazo: null,
          levarProxima: true,
        },
      ],
      concluirEntregaveis: ["a1"],
      avisarColaborador: false,
      notaPrivada: null,
    });
    await waitFor(() => expect(onAbrir).toHaveBeenCalledWith("novo"));
  });
});

describe("lembrar gestores (R-28..R-31, revisão item 14)", () => {
  it("indicadores, filtros, colunas, aviso sem e-mail e a legenda", async () => {
    const servico = servicoFalso({
      gestores: vi.fn().mockResolvedValue({
        itens: [
          {
            id: "g1",
            nome: "Gestora Exemplo",
            time: 4,
            emDia: 3,
            cobertura: 75,
            situacao: "atencao",
            temEmail: false,
            departamento: { id: "d1", nome: "Operações" },
            ultima: "2026-11-20",
            ultimoLembrete: null,
          },
        ],
        indicadores: {
          gestores: 1,
          cobertura: 75,
          lembretesNoMes: 2,
          atencao: 1,
        },
        emailDisponivel: false,
      }),
    });
    render(
      <LembreteAosGestores
        servico={servico}
        tituloId="t"
        onVoltar={vi.fn()}
        onConcluir={vi.fn()}
      />,
    );
    const ind = await screen.findByRole("region", {
      name: "Indicadores dos gestores",
    });
    expect(ind).toHaveTextContent("Com 1:1 em 30 dias75%");
    expect(ind).toHaveTextContent("Lembretes no mês2");
    expect(ind).not.toHaveTextContent("Sem e-mail");
    const tabela = screen.getByRole("table", { name: "Gestores" });
    for (const c of [
      "Time",
      "Com 1:1 em 30 dias",
      "Última 1:1",
      "Último lembrete",
      "Situação",
    ])
      expect(
        within(tabela).getByRole("columnheader", { name: c }),
      ).toBeTruthy();
    expect(tabela).toHaveTextContent("4 pessoas");
    expect(tabela).toHaveTextContent("3 (75%)");
    expect(tabela).toHaveTextContent("Sem e-mail: não recebe o lembrete");
    expect(screen.getByRole("combobox", { name: "Departamento" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Situação" })).toBeTruthy();
    expect(screen.getByText(/Em dia \(80% ou mais/)).toBeTruthy();
  });
});

describe("página da 1:1 (R-19..R-25)", () => {
  function montar(servico: ServicoDas1a1) {
    render(
      <PaginaDa1a1
        servico={servico}
        tituloId="t"
        reuniaoId="r1"
        hoje="2026-12-01"
        onAbrir={vi.fn()}
        onHistorico={vi.fn()}
        onExcluida={vi.fn()}
      />,
    );
  }

  it("sem permissão, a aba Nota privada não existe (R-14)", async () => {
    montar(servicoFalso());
    expect(await screen.findByText("Comentários")).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Nota privada" })).toBeNull();
    expect(screen.getByText("terça-feira, às 09:30")).toBeTruthy();
  });

  it("com permissão, a nota aparece e o entregável vencido é destacado", async () => {
    montar(
      servicoFalso({
        obter: vi.fn().mockResolvedValue(
          reuniaoDeTeste({
            podeVerNota: true,
            notaPrivada: "<p>Nota sintética</p>",
          }),
        ),
      }),
    );
    expect(await screen.findByText(/vencido/)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Nota privada" }));
    expect(screen.getByText("Nota sintética")).toBeTruthy();
  });

  it("PDF da 1:1 (sem a nota privada) sai do servidor", async () => {
    const servico = servicoFalso();
    montar(servico);
    await screen.findByText("Comentários");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Mais ações" }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(
      await screen.findByRole("menuitem", {
        name: "Baixar PDF (sem a nota privada)",
      }),
    );
    await waitFor(() => expect(servico.pdf).toHaveBeenCalledWith("r1"));
    await waitFor(() =>
      expect(vi.mocked(baixarArquivo)).toHaveBeenCalledWith(
        expect.any(Blob),
        "1a1.pdf",
        "application/pdf",
      ),
    );
  });

  it("excluir mostra data, participantes e contagens (R-25)", async () => {
    const servico = servicoFalso();
    montar(servico);
    await screen.findByText("Comentários");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Mais ações" }), {
      button: 0,
      ctrlKey: false,
    });
    const excluir = await screen.findByRole("menuitem", {
      name: "Excluir 1:1",
    });
    // Revisão T222 (menus, item 7): separador antes de excluir.
    expect(excluir.previousElementSibling?.getAttribute("role")).toBe(
      "separator",
    );
    fireEvent.click(excluir);
    expect(
      await screen.findByText(
        /A 1:1 de 01\/12\/2026 entre Ana Sintética e Gestora Exemplo sai do histórico, com 1 entregável, 0 comentários e a nota privada/,
      ),
    ).toBeTruthy();
    const botoes = screen.getAllByRole("button", { name: "Excluir 1:1" });
    fireEvent.click(botoes[botoes.length - 1]!);
    await waitFor(() => expect(servico.excluir).toHaveBeenCalledWith("r1"));
  });
});

describe("histórico da pessoa (R-26/R-27)", () => {
  it("vazio chama para registrar", async () => {
    const h: HistoricoDe1a1 = {
      colaborador: { id: "p2", nome: "Bruno Fictício", cargo: null },
      gestor: null,
      ativo: true,
      situacao: "sem",
      ultima: null,
      diasDesde: null,
      total: 0,
      primeira: null,
      entregaveisAbertos: 0,
      pdi: null,
      reunioes: [],
      podeRegistrar: true,
    };
    const onRegistrar = vi.fn();
    render(
      <HistoricoDa1a1
        servico={servicoFalso({ historico: vi.fn().mockResolvedValue(h) })}
        tituloId="t"
        colaboradorId="p2"
        onAbrir={vi.fn()}
        onRegistrar={onRegistrar}
        onAbrirFicha={vi.fn()}
      />,
    );
    expect(
      await screen.findByText("Nenhuma 1:1 com Bruno Fictício ainda"),
    ).toBeTruthy();
    expect(screen.getByText("Sem gestor no cadastro")).toBeTruthy();
    expect(screen.getByText("Sem PDI em andamento")).toBeTruthy();
    // Revisão T222 (menus, item 7): ⋯ com Registrar 1:1 e Abrir cadastro.
    fireEvent.pointerDown(screen.getByRole("button", { name: "Mais ações" }), {
      button: 0,
      ctrlKey: false,
    });
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Registrar 1:1", "Abrir cadastro"]);
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Registrar 1:1" }),
    );
    expect(onRegistrar).toHaveBeenCalledWith("p2");
  });
});
