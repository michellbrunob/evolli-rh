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
import { baixarArquivo } from "../../dashboard/exportacao";
import { AssistenteDa1a1 } from "./AssistenteDa1a1";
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
      screen.getByText("7 colaboradores ativos e 1 gestor com time."),
    ).toBeTruthy();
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
    fireEvent.click(screen.getByRole("button", { name: "Exportar Excel" }));
    await waitFor(() => expect(vi.mocked(baixarArquivo)).toHaveBeenCalled());
    expect(vi.mocked(servico.exportar)).toHaveBeenCalledWith(
      expect.objectContaining({ ordenar: "tempo" }),
    );
  });
});

describe("registrar 1:1 (R-08..R-18)", () => {
  async function irParaEtapa2(servico: ServicoDas1a1) {
    render(
      <AssistenteDa1a1
        servico={servico}
        tituloId="t"
        colaboradorId="p1"
        hoje="2026-12-01"
        onVoltar={vi.fn()}
        onAbrir={vi.fn()}
      />,
    );
    await waitFor(() => expect(servico.preparo).toHaveBeenCalledWith("p1"));
    return screen;
  }

  it("data futura bloqueia o avanço (R-11)", async () => {
    const servico = servicoFalso();
    await irParaEtapa2(servico);
    const data = await screen.findByLabelText("Data");
    fireEvent.change(data, { target: { value: "2026-12-02" } });
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Próximo: Registro",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole("button", { name: "Próximo: Registro" }));
    expect(
      await screen.findByText(/A data não pode ser no futuro/),
    ).toBeTruthy();
    expect(servico.registrar).not.toHaveBeenCalled();
  });

  it("seletor: meu time ou todos, com contadores e coluna de PDI (R-08)", async () => {
    const servico = servicoFalso();
    render(
      <AssistenteDa1a1
        servico={servico}
        tituloId="t"
        hoje="2026-12-01"
        onVoltar={vi.fn()}
        onAbrir={vi.fn()}
      />,
    );
    const time = await screen.findByRole("button", { name: /Meu time/ });
    expect(time.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Analista · PDI em andamento")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Todos da empresa/ }));
    expect(screen.getByText("2 pessoas")).toBeTruthy();
  });

  it("salva ignorando entregável sem título, com anterior feito e sem e-mail (R-16, R-17, D2)", async () => {
    const servico = servicoFalso();
    const onAbrir = vi.fn();
    render(
      <AssistenteDa1a1
        servico={servico}
        tituloId="t"
        colaboradorId="p1"
        hoje="2026-12-01"
        onVoltar={vi.fn()}
        onAbrir={onAbrir}
      />,
    );
    await waitFor(() => expect(servico.preparo).toHaveBeenCalled());
    const proximo = await screen.findByRole("button", {
      name: "Próximo: Registro",
    });
    await waitFor(() =>
      expect((proximo as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(proximo);
    fireEvent.click(
      await screen.findByRole("checkbox", { name: /Ler o guia/ }),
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

  it("excluir mostra data, participantes e contagens (R-25)", async () => {
    const servico = servicoFalso();
    montar(servico);
    await screen.findByText("Comentários");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Mais ações" }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Excluir 1:1" }),
    );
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
    fireEvent.click(
      screen.getAllByRole("button", { name: "Registrar 1:1" })[0]!,
    );
    expect(onRegistrar).toHaveBeenCalledWith("p2");
  });
});
