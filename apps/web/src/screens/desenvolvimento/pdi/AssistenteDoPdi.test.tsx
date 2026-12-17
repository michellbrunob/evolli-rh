/**
 * T218 — assistente "Novo PDI": validação da etapa 1, rascunho gravado ao
 * sair dela (do zero e de modelo, com o gestor do cadastro), etapas que
 * gravam ao avançar, agenda prévia, ativação com sucesso e com recusa,
 * exclusão do rascunho e rascunho que já foi ativado.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, vi } from "vitest";
import { assentar, it } from "../../../test/itAssentado";
import { ErroDoPdi, type PdiDetalhe } from "../../../api/pdiClient";
import { voltarAoTopo } from "../../pesquisas/voltarAoTopo";
import { AssistenteDoPdi, primeiraEscolhidaAMao } from "./AssistenteDoPdi";

vi.mock("../../pesquisas/voltarAoTopo", () => ({ voltarAoTopo: vi.fn() }));
import {
  COLABORADOR_ID,
  HOJE,
  PDI_ID,
  detalhe,
  pdisDaFicha,
} from "./dadosDeTesteDoPdi";
import type { ServicoDoPdi } from "./servicoDoPdi";

/** 10/11/2026 → 09/02/2027, mensal (a 1ª sugerida é 09/12). */
const PERIODO = {
  inicio: "2026-11-10",
  fim: "2027-02-09",
  cadencia: "mensal",
} as const;

const rascunho = (extra: Partial<PdiDetalhe> = {}): PdiDetalhe =>
  detalhe({
    estado: "rascunho",
    titulo: "Evolução como Analista",
    foco: "crescer_no_cargo",
    cargoAlvo: null,
    inicio: HOJE,
    fim: "2027-02-28",
    primeiraConversa: "2026-12-29",
    conversas: [],
    acoes: ["ativar", "excluir", "editar_dados", "editar_plano", "anexar"],
    ...extra,
  });

function servico(extra: Partial<ServicoDoPdi> = {}): ServicoDoPdi {
  return {
    obterPdi: vi.fn(async () => rascunho()),
    criarPdi: vi.fn(async () => rascunho({ categorias: [] })),
    alterarPdi: vi.fn(async () => rascunho()),
    gravarPlano: vi.fn(async () => rascunho()),
    ativarPdi: vi.fn(async () => detalhe()),
    excluirPdi: vi.fn(async () => undefined),
    agendaPrevia: vi.fn(async ({ cadencia }) => ({
      datas:
        cadencia === "mensal"
          ? ["2026-12-29", "2027-01-29", "2027-02-26"]
          : ["2026-12-29"],
      total: cadencia === "quinzenal" ? 6 : cadencia === "mensal" ? 3 : 1,
    })),
    pdisDoColaborador: vi.fn(async () => pdisDaFicha()),
    listarModelosDePdi: vi.fn(async () => [
      {
        id: "modelo-1",
        origem: "sistema" as const,
        nome: "Integração em novo cargo",
        descricao: null,
        foco: "novo_no_cargo" as const,
        publico: null,
        duracaoMeses: 3,
        cadencia: "mensal" as const,
        pontos: 4,
        entregaveis: 10,
        categorias: 3,
        usos: 0,
        editavel: false,
      },
    ]),
    criarModeloDePdi: vi.fn(async (c: { nome: string }) => ({
      id: "modelo-novo",
      nome: c.nome,
    })),
    pausarPdi: vi.fn(),
    retomarPdi: vi.fn(),
    concluirPdi: vi.fn(),
    cancelarPdi: vi.fn(),
    arquivarPdi: vi.fn(),
    duplicarPdi: vi.fn(),
    mudarEntregavel: vi.fn(),
    pedirAjuste: vi.fn(),
    comentariosDoEntregavel: vi.fn(),
    comentarEntregavel: vi.fn(),
    registrarConversa: vi.fn(),
    agendarConversa: vi.fn(),
    alterarConversa: vi.fn(),
    removerConversa: vi.fn(),
    anexosDoPdi: vi.fn(),
    anexarArquivo: vi.fn(),
    anexarLink: vi.fn(),
    removerAnexo: vi.fn(),
    eventosDoPdi: vi.fn(),
    buscarPessoasAtivas: vi.fn(async () => [
      { id: COLABORADOR_ID, nome: "Pessoa Exemplo Silva" },
      { id: "g-1", nome: "Gestora Exemplo" },
    ]),
    buscarCargosAtivos: vi.fn(async () => [
      { id: "cargo-1", nome: "Analista fictício" },
    ]),
    gestorDireto: vi.fn(async () => ({ id: "g-1", nome: "Gestora Exemplo" })),
    ...extra,
  } as ServicoDoPdi;
}

function montar(
  props: Partial<Parameters<typeof AssistenteDoPdi>[0]> = {},
  s = servico(),
) {
  const cb = {
    onRascunhoCriado: vi.fn(),
    onAbrirPdi: vi.fn(),
    onVoltar: vi.fn(),
    onCriarOutro: vi.fn(),
    onVerLista: vi.fn(),
  };
  render(
    <AssistenteDoPdi
      tituloId="t"
      hoje={HOJE}
      servico={s}
      colaboradorId={COLABORADOR_ID}
      {...cb}
      {...props}
    />,
  );
  return { s, cb };
}

const proxima = () =>
  fireEvent.click(screen.getByRole("button", { name: /Próxima etapa/ }));

describe("AssistenteDoPdi (T218)", () => {
  it("P3-07: enquanto abre, o esqueleto da trilha e do cartão da etapa", async () => {
    let soltar: (m: []) => void = () => undefined;
    const s = servico({
      listarModelosDePdi: vi.fn(() => new Promise<[]>((r) => (soltar = r))),
    });
    montar({}, s);
    const esqueleto = screen.getByText("Carregando o assistente…")
      .parentElement as HTMLElement;
    expect(
      esqueleto.querySelectorAll(".pdi-esqueleto__trilha li"),
    ).toHaveLength(4);
    expect(esqueleto.querySelector(".pdi-esqueleto__cartao")).not.toBeNull();
    // Pessoas e cargos não são listados na abertura (vêm pela busca).
    expect(s.buscarPessoasAtivas).not.toHaveBeenCalled();
    await act(async () => soltar([]));
    expect(
      await screen.findByRole("heading", { name: /Colaborador e título/ }),
    ).toBeInTheDocument();
  });

  it("etapa 1 pede foco e título antes de gravar", async () => {
    const { s } = montar();
    await screen.findByRole("heading", { name: /Colaborador e título/ });
    await screen.findByText("Pessoa não tem outro PDI em andamento.");
    // P2-12: o foco já vem marcado em "Crescer no cargo atual".
    expect(
      screen.getByRole("radio", { name: "Crescer no cargo atual" }),
    ).toBeChecked();
    proxima();
    // P1-04: o resumo fica no rodapé fixo e o foco vai ao 1º campo com erro.
    const resumo = await screen.findByText("1 campo precisa de atenção");
    expect(resumo.closest(".cadastro-etapas__rodape")).not.toBeNull();
    expect(screen.getByText("Dê um título ao PDI.")).toBeInTheDocument();
    expect(screen.queryByText("Escolha o foco do PDI.")).toBeNull();
    await waitFor(() =>
      expect(screen.getByLabelText("Título do PDI")).toHaveFocus(),
    );
    expect(s.criarPdi).not.toHaveBeenCalled();
    expect(
      screen
        .getByText("1 campo precisa de atenção")
        .closest(".cadastro-etapas__rodape"),
    ).not.toBeNull();
  });

  it("sugestões de título com o nome do cargo atual da pessoa (P2-12)", async () => {
    const s = servico({
      pdisDoColaborador: vi.fn(async () =>
        pdisDaFicha({
          colaborador: {
            ...pdisDaFicha().colaborador,
            cargo: { id: "car-1", nome: "Analista Fiscal" },
          },
        }),
      ),
    });
    montar({}, s);
    expect(
      await screen.findByRole("button", {
        name: "Evolução como Analista Fiscal",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Analista Fiscal: próximo nível" }),
    ).toBeInTheDocument();
  });

  it("duplicar abre o assistente com a cópia: aviso, pessoa a escolher e a cópia nasce ao avançar (P2-12)", async () => {
    const origem = detalhe({ titulo: "Integração na função" });
    const s = servico({
      obterPdi: vi.fn(async () => origem),
      duplicarPdi: vi.fn(async () => ({ id: "pdi-copia" })),
      alterarPdi: vi.fn(async () =>
        rascunho({ id: "pdi-copia", titulo: "Integração na função" }),
      ),
    });
    const { cb } = montar({ colaboradorId: undefined, copiaDeId: PDI_ID }, s);
    expect(
      await screen.findByText(/Cópia de “Integração na função”/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Antes da etapa 1")).toBeNull();
    expect(screen.getByLabelText("Título do PDI")).toHaveValue(
      "Integração na função",
    );
    // P3-11: na cópia não aparece "Começando do zero".
    expect(screen.queryByText(/Começando do zero/)).toBeNull();
    // Sem pessoa, não avança.
    proxima();
    expect(s.duplicarPdi).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^Colaborador/ }));
    fireEvent.click(
      await screen.findByRole("option", { name: "Gestora Exemplo" }),
    );
    // A pessoa do PDI de origem não aparece na lista.
    expect(screen.queryByRole("option", { name: /Pessoa Exemplo/ })).toBeNull();
    proxima();
    await waitFor(() =>
      expect(s.duplicarPdi).toHaveBeenCalledWith(PDI_ID, "g-1"),
    );
    await waitFor(() =>
      expect(s.alterarPdi).toHaveBeenCalledWith(
        "pdi-copia",
        expect.objectContaining({ titulo: "Integração na função" }),
      ),
    );
    expect(cb.onRascunhoCriado).toHaveBeenCalledWith("pdi-copia");
    expect(s.criarPdi).not.toHaveBeenCalled();
  });

  it("P3-02: a pessoa é buscada no servidor, com cargo · departamento", async () => {
    const s = servico({
      buscarPessoasAtivas: vi.fn(async (busca: string) =>
        busca === "Zé"
          ? [
              {
                id: "p-120",
                nome: "Zé Centésimo Vinte",
                descricao: "Analista · Financeiro",
              },
            ]
          : [{ id: COLABORADOR_ID, nome: "Pessoa Exemplo Silva" }],
      ),
    });
    montar({ colaboradorId: undefined, comecar: "zero" }, s);
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    fireEvent.click(
      await screen.findByRole("button", { name: /^Colaborador/ }),
    );
    const busca = await screen.findByRole("combobox", {
      name: "Buscar pelo nome",
    });
    expect(busca).toHaveFocus();
    fireEvent.change(busca, { target: { value: "Zé" } });
    const opcao = await screen.findByRole("option", {
      name: /Zé Centésimo Vinte/,
    });
    expect(opcao).toHaveTextContent("Analista · Financeiro");
    expect(s.buscarPessoasAtivas).toHaveBeenCalledWith("Zé");
    fireEvent.keyDown(busca, { key: "Enter" });
    expect(
      screen.getByRole("button", { name: /^Colaborador/ }),
    ).toHaveTextContent("Zé Centésimo Vinte");
    await assentar();
  });

  it("P3-01: sem gestor no cadastro, aviso com as duas saídas e PDI sem conversas", async () => {
    const s = servico({
      gestorDireto: vi.fn(async () => null),
      obterPdi: vi.fn(async () => rascunho({ gestorResponsavel: null })),
      alterarPdi: vi.fn(async () => rascunho({ gestorResponsavel: null })),
      gravarPlano: vi.fn(async () => rascunho({ gestorResponsavel: null })),
      ativarPdi: vi.fn(async () =>
        detalhe({ gestorResponsavel: null, conversas: [] }),
      ),
    });
    montar({}, s);
    expect(
      await screen.findByText("Ninguém vai conduzir as conversas deste PDI"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/não tem gestor no cadastro\. Sem gestor responsável/),
    ).toBeInTheDocument();
    // "Escolher um gestor" abre a busca do campo do gestor.
    fireEvent.click(
      screen.getByRole("button", {
        name: "Escolher um gestor só para este PDI",
      }),
    );
    expect(
      await screen.findByRole("option", { name: "Sem gestor responsável" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(
      screen.getByRole("combobox", { name: "Buscar pelo nome" }),
      {
        key: "Escape",
      },
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Seguir sem conversas" }),
    );
    expect(
      screen.queryByText("Ninguém vai conduzir as conversas deste PDI"),
    ).toBeNull();
    expect(
      screen.getByText("Sem gestor: o PDI não terá conversas."),
    ).toBeInTheDocument();
  });

  it("P3-01: rascunho sem gestor — etapa 3 sem agenda, revisão e sucesso sem conversas", async () => {
    const semGestor = () => rascunho({ gestorResponsavel: null });
    const s = servico({
      obterPdi: vi.fn(async () => semGestor()),
      alterarPdi: vi.fn(async () => semGestor()),
      gravarPlano: vi.fn(async () => semGestor()),
      ativarPdi: vi.fn(async () =>
        detalhe({ gestorResponsavel: null, conversas: [] }),
      ),
    });
    montar({ rascunhoId: PDI_ID }, s);
    await screen.findByDisplayValue("Evolução como Analista");
    proxima();
    await screen.findByRole("heading", { name: /Etapa 2 de 4: Competências$/ });
    proxima();
    await screen.findByRole("heading", {
      name: /Etapa 3 de 4: Período e conversas$/,
    });
    expect(
      screen.getByText(/Sem gestor responsável, o PDI não tem conversas\./),
    ).toBeInTheDocument();
    expect(screen.queryByText("Agenda prévia")).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Gestor" })).toBeDisabled();
    proxima();
    await screen.findByRole("heading", { name: /Etapa 4 de 4: Revisão$/ });
    const acompanhamento = screen.getByRole("region", {
      name: "Acompanhamento",
    });
    expect(acompanhamento).toHaveTextContent("Sem conversas");
    expect(acompanhamento).not.toHaveTextContent(/Gravados para: gestor/);
    expect(acompanhamento).toHaveTextContent("sem agenda de conversas");
    fireEvent.click(screen.getByRole("button", { name: "Ativar PDI" }));
    await screen.findByRole("heading", { name: "PDI ativado" });
    expect(screen.queryByText("1ª conversa")).toBeNull();
    expect(screen.queryByText(/O gestor registra/)).toBeNull();
    expect(screen.getByText("Sem conversas")).toBeInTheDocument();
  });

  it("rodapé: % e Salvar rascunho à esquerda; Cancelar, Voltar e Próxima à direita (P2-12)", async () => {
    const s = servico({ obterPdi: vi.fn(async () => rascunho()) });
    const { cb } = montar({ rascunhoId: PDI_ID }, s);
    await screen.findByDisplayValue("Evolução como Analista");
    const rodape = () =>
      document.querySelector(".cadastro-etapas__rodape") as HTMLElement;
    vi.mocked(voltarAoTopo).mockClear();
    proxima();
    await screen.findByRole("heading", { name: /Etapa 2 de 4: Competências$/ });
    // Trocar de etapa leva ao topo.
    expect(voltarAoTopo).toHaveBeenCalledTimes(1);
    const nomes = within(rodape())
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(nomes).toEqual([
      "Salvar rascunho",
      "Cancelar",
      "Voltar",
      "Próxima etapa",
    ]);
    expect(rodape()).toHaveTextContent("50% concluído");
    fireEvent.click(within(rodape()).getByRole("button", { name: "Cancelar" }));
    expect(cb.onVoltar).toHaveBeenCalled();
  });

  it("do zero: grava o rascunho com o gestor do cadastro ao sair da etapa 1", async () => {
    const { s, cb } = montar();
    await screen.findByText("Pessoa não tem outro PDI em andamento.");
    fireEvent.click(
      screen.getByRole("radio", { name: "Crescer no cargo atual" }),
    );
    const sugestao = screen.getByRole("button", {
      name: "Crescimento no cargo atual",
    });
    expect(sugestao).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(sugestao);
    // P1-15: a sugestão escolhida fica marcada.
    expect(sugestao).toHaveAttribute("aria-pressed", "true");
    proxima();
    await waitFor(() => expect(s.criarPdi).toHaveBeenCalledTimes(1));
    expect(s.criarPdi).toHaveBeenCalledWith(
      expect.objectContaining({
        colaboradorId: COLABORADOR_ID,
        titulo: "Crescimento no cargo atual",
        foco: "crescer_no_cargo",
        gestorResponsavelId: "g-1",
        inicio: HOJE,
        // Duração padrão de 6 meses, até o mesmo dia (P1-02, P1-15).
        fim: "2027-05-29",
        cadencia: "mensal",
        primeiraConversa: "2026-12-29",
      }),
    );
    expect(cb.onRascunhoCriado).toHaveBeenCalledWith(PDI_ID);
    expect(
      await screen.findByRole("heading", {
        name: /Etapa 2 de 4: Competências$/,
      }),
    ).toBeInTheDocument();
  });

  it("a URL do rascunho recém-criado não recarrega o assistente", async () => {
    const s = servico();
    const props = {
      tituloId: "t",
      hoje: HOJE,
      servico: s,
      colaboradorId: COLABORADOR_ID,
      onRascunhoCriado: vi.fn(),
      onAbrirPdi: vi.fn(),
      onVoltar: vi.fn(),
      onCriarOutro: vi.fn(),
      onVerLista: vi.fn(),
    };
    const { rerender } = render(<AssistenteDoPdi {...props} />);
    await screen.findByText("Pessoa não tem outro PDI em andamento.");
    fireEvent.click(
      screen.getByRole("radio", { name: "Crescer no cargo atual" }),
    );
    fireEvent.change(screen.getByLabelText("Título do PDI"), {
      target: { value: "Plano" },
    });
    proxima();
    await screen.findByRole("heading", { name: /Etapa 2 de 4: Competências$/ });
    rerender(<AssistenteDoPdi {...props} rascunhoId={PDI_ID} />);
    expect(s.obterPdi).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: /Etapa 2 de 4: Competências$/ }),
    ).toBeInTheDocument();
  });

  it("foco com cargo-alvo pede o cargo", async () => {
    montar();
    await screen.findByText("Pessoa não tem outro PDI em andamento.");
    fireEvent.click(screen.getByRole("radio", { name: "Sucessão" }));
    fireEvent.change(screen.getByLabelText("Título do PDI"), {
      target: { value: "Plano" },
    });
    proxima();
    expect(await screen.findByText("Informe o cargo.")).toBeInTheDocument();
    expect(screen.getByText("1 campo precisa de atenção")).toBeInTheDocument();
  });

  it("de modelo: mostra o aviso e cria com o modelo (duração e cadência vêm dele)", async () => {
    const { s } = montar({ modeloId: "modelo-1" });
    expect(
      await screen.findByText("Começando pelo modelo Integração em novo cargo"),
    ).toBeInTheDocument();
    // P1-03: plural próprio, sem concatenar "s".
    expect(
      screen.getByText(/3 meses com conversas mensais na etapa 3/),
    ).toBeInTheDocument();
    // P1-10: o foco do modelo já vem marcado, com as sugestões de título.
    // T260 — a marca entra num efeito logo depois do texto: espera por ela.
    await waitFor(() =>
      expect(
        screen.getByRole("radio", { name: "Novo no cargo" }),
      ).toBeChecked(),
    );
    expect(
      screen.getByRole("button", { name: "Integração na nova função" }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("radio", { name: "Crescer no cargo atual" }),
    );
    fireEvent.change(screen.getByLabelText("Título do PDI"), {
      target: { value: "Plano" },
    });
    proxima();
    await waitFor(() => expect(s.criarPdi).toHaveBeenCalled());
    const corpo = vi.mocked(s.criarPdi).mock.calls[0]![0];
    expect(corpo.modeloId).toBe("modelo-1");
    expect(corpo.inicio).toBe(HOJE);
    expect(corpo).not.toHaveProperty("fim");
    expect(corpo).not.toHaveProperty("cadencia");
  });

  it("pessoa com PDI vigente: avisa já na escolha", async () => {
    const s = servico({
      pdisDoColaborador: vi.fn(async () =>
        pdisDaFicha({
          atual: {
            ...detalhe(),
            conversas: { total: 3, realizadas: 0 },
            pausaMotivo: null,
          },
        }),
      ),
    });
    montar({}, s);
    expect(
      await screen.findByText(
        /já tem um PDI em andamento \(Integração na função\)/,
      ),
    ).toBeInTheDocument();
  });

  it("rascunho: reabre na etapa 1, grava os dados e exige um ponto na etapa 2", async () => {
    const s = servico({
      obterPdi: vi.fn(async () => rascunho({ categorias: [] })),
    });
    montar({ rascunhoId: PDI_ID, colaboradorId: undefined }, s);
    expect(
      await screen.findByDisplayValue("Evolução como Analista"),
    ).toBeInTheDocument();
    proxima();
    await waitFor(() =>
      expect(s.alterarPdi).toHaveBeenCalledWith(
        PDI_ID,
        expect.objectContaining({
          titulo: "Evolução como Analista",
          colaboradorId: COLABORADOR_ID,
        }),
      ),
    );
    await screen.findByRole("heading", { name: /Etapa 2 de 4: Competências$/ });
    // P3-15: a 1ª categoria já vem aberta; sem ponto, "Próxima etapa" fica
    // desabilitada com a dica no rodapé.
    const categorias = document.querySelectorAll<HTMLButtonElement>(
      ".pdi-cat button[aria-expanded]",
    );
    expect(categorias[0]).toHaveAttribute("aria-expanded", "true");
    expect(categorias[1]).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByRole("button", { name: /Próxima etapa/ }),
    ).toBeDisabled();
    expect(
      screen.getByText("Inclua pelo menos 1 ponto para seguir"),
    ).toBeInTheDocument();
    proxima();
    expect(s.gravarPlano).not.toHaveBeenCalled();
  });

  it("etapa 2 grava o plano e a 3 mostra a agenda prévia pela cadência", async () => {
    const s = servico({ obterPdi: vi.fn(async () => rascunho()) });
    montar({ rascunhoId: PDI_ID }, s);
    await screen.findByDisplayValue("Evolução como Analista");
    proxima();
    await screen.findByRole("heading", { name: /Etapa 2 de 4: Competências$/ });
    proxima();
    await waitFor(() => expect(s.gravarPlano).toHaveBeenCalledTimes(1));
    const corpo = vi.mocked(s.gravarPlano).mock.calls[0]![1];
    expect(corpo.categorias).toHaveLength(7);
    expect(corpo.categorias[0]!.pontos![0]!.id).toBe("ponto-1");
    await screen.findByRole("heading", {
      name: /Etapa 3 de 4: Período e conversas$/,
    });
    const mensal = await screen.findByRole("radio", { name: /Mensal/ });
    await waitFor(() =>
      expect(mensal.closest("label")).toHaveTextContent("3 conversas"),
    );
    expect(
      screen.getByRole("radio", { name: /Quinzenal/ }).closest("label"),
    ).toHaveTextContent("6 conversas");
    const agenda = screen.getByLabelText("Agenda prévia das conversas");
    expect(within(agenda).getAllByRole("listitem")).toHaveLength(3);
    expect(
      screen.getByRole("switch", { name: "Lembrete por e-mail" }),
    ).toBeDisabled();
  });

  it("etapa 3: personalizado libera o fim e confere o período", async () => {
    const s = servico({ obterPdi: vi.fn(async () => rascunho()) });
    montar({ rascunhoId: PDI_ID }, s);
    await screen.findByDisplayValue("Evolução como Analista");
    proxima();
    await screen.findByRole("heading", { name: /Etapa 2 de 4: Competências$/ });
    proxima();
    await screen.findByRole("heading", {
      name: /Etapa 3 de 4: Período e conversas$/,
    });
    const fim = screen.getByLabelText("Fim previsto");
    expect(fim).toHaveAttribute("readonly");
    fireEvent.click(screen.getByRole("radio", { name: "Personalizado" }));
    expect(fim).not.toHaveAttribute("readonly");
    fireEvent.change(fim, { target: { value: "2026-11-01" } });
    proxima();
    expect(
      await screen.findByText("O fim precisa ser depois do início."),
    ).toBeInTheDocument();
    expect(s.alterarPdi).toHaveBeenCalledTimes(1); // só o da etapa 1
    fireEvent.click(screen.getByRole("radio", { name: "6 meses" }));
    expect((fim as HTMLInputElement).value).toBe("2027-05-29");
    proxima();
    await waitFor(() =>
      expect(s.alterarPdi).toHaveBeenLastCalledWith(
        PDI_ID,
        expect.objectContaining({
          inicio: HOJE,
          fim: "2027-05-29",
          cadencia: "mensal",
        }),
      ),
    );
    expect(
      await screen.findByRole("heading", { name: /Etapa 4 de 4: Revisão$/ }),
    ).toBeInTheDocument();
  });

  async function ateRevisao(s: ServicoDoPdi) {
    montar({ rascunhoId: PDI_ID }, s);
    await screen.findByDisplayValue("Evolução como Analista");
    for (const etapa of [
      /Etapa 2 de 4: Competências$/,
      /Etapa 3 de 4: Período e conversas$/,
      /Etapa 4 de 4: Revisão$/,
    ]) {
      proxima();
      await screen.findByRole("heading", { name: etapa });
    }
  }

  it("revisão e ativação levam à tela de sucesso", async () => {
    const s = servico({ obterPdi: vi.fn(async () => rascunho()) });
    await ateRevisao(s);
    expect(
      screen.getByRole("region", { name: "Competências a desenvolver" }),
    ).toHaveTextContent("Ferramentas do dia a dia");
    fireEvent.click(screen.getByRole("button", { name: "Ativar PDI" }));
    expect(
      await screen.findByRole("heading", { name: "PDI ativado" }),
    ).toBeInTheDocument();
    expect(s.ativarPdi).toHaveBeenCalledWith(PDI_ID);
    expect(
      screen.getByRole("region", { name: "Próximas datas" }),
    ).toHaveTextContent("1ª conversa");
    expect(screen.getByText(/Os avisos por e-mail/)).toBeInTheDocument();
  });

  it("ativação recusada mostra o motivo por campo e etapa", async () => {
    const s = servico({
      obterPdi: vi.fn(async () => rascunho()),
      ativarPdi: vi.fn(async () => {
        throw new ErroDoPdi(422, {
          erros: [
            {
              campo: "plano.categorias[0].pontos[0].prazo",
              motivo: "obrigatorio",
            },
          ],
        });
      }),
    });
    await ateRevisao(s);
    fireEvent.click(screen.getByRole("button", { name: "Ativar PDI" }));
    expect(
      await screen.findByText("Prazo dos pontos: falta preencher (etapa 2)"),
    ).toBeInTheDocument();
  });

  it("ativação com outro PDI vigente diz o que fazer", async () => {
    const s = servico({
      obterPdi: vi.fn(async () => rascunho()),
      ativarPdi: vi.fn(async () => {
        throw new ErroDoPdi(409, {
          codigo: "pdi_ja_em_andamento",
          pdiId: "outro",
        });
      }),
    });
    await ateRevisao(s);
    fireEvent.click(screen.getByRole("button", { name: "Ativar PDI" }));
    expect(
      await screen.findByText(
        /Pessoa já tem um PDI em andamento\. Conclua ou cancele/,
      ),
    ).toBeInTheDocument();
  });

  it("revisão T222 (item 7): o assistente não exclui o rascunho (só o ⋯ da lista)", async () => {
    const s = servico({ obterPdi: vi.fn(async () => rascunho()) });
    montar({ rascunhoId: PDI_ID }, s);
    await screen.findByRole("heading", { name: /Colaborador e título/ });
    expect(
      screen.queryByRole("button", { name: "Excluir rascunho" }),
    ).toBeNull();
    // Item 8: o foco sugere o título e as competências.
    expect(
      screen.getByText("O foco ajuda a sugerir o título e as competências."),
    ).toBeInTheDocument();
  });

  it("revisão T222 (item 6): o gestor começa em 'Escolha o gestor'", async () => {
    montar({ colaboradorId: undefined });
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: /Colaborador e título/ });
    expect(screen.getByText("Escolha o gestor")).toBeInTheDocument();
  });

  it("salvar rascunho sem pessoa pede o colaborador", async () => {
    const { s } = montar({ colaboradorId: undefined });
    fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
    await screen.findByRole("heading", { name: /Colaborador e título/ });
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    expect(
      await screen.findByText("Escolha o colaborador para salvar o rascunho."),
    ).toBeInTheDocument();
    expect(s.criarPdi).not.toHaveBeenCalled();
  });

  it("rascunho que já foi ativado manda para a página do PDI", async () => {
    const s = servico({ obterPdi: vi.fn(async () => detalhe()) });
    const { cb } = montar({ rascunhoId: PDI_ID }, s);
    expect(
      await screen.findByRole("heading", { name: "Este PDI já foi ativado" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Abrir o PDI" }));
    expect(cb.onAbrirPdi).toHaveBeenCalledWith(PDI_ID);
  });

  it('Novo PDI avulso começa por "Como começar", dentro do layout com a trilha (P2-03)', async () => {
    const onEscolherModelo = vi.fn();
    montar({ colaboradorId: undefined, onEscolherModelo });
    expect(
      await screen.findByRole("heading", { level: 1, name: "Novo PDI" }),
    ).toHaveFocus();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Como você quer começar?",
      }),
    ).toBeInTheDocument();
    // A trilha das 4 etapas aparece, com o selo "Antes da etapa 1".
    expect(
      screen.getByRole("navigation", { name: "Etapas do cadastro" }),
    ).toHaveTextContent(
      /Colaborador e título.*Competências.*Período e conversas.*Revisão/,
    );
    expect(screen.getByText("Antes da etapa 1")).toBeInTheDocument();
    // Dois cartões de escolha, cada um com 3 marcadores; "Do zero" marcado.
    const zero = screen.getByRole("radio", { name: /Do zero/ });
    const modelo = screen.getByRole("radio", { name: /Usar um modelo/ });
    expect(zero).toBeChecked();
    expect(modelo).not.toBeChecked();
    for (const r of [zero, modelo])
      expect(r.closest("label")!.querySelectorAll("li")).toHaveLength(3);
    expect(screen.getByText(/fica em rascunho até/)).toBeInTheDocument();
    fireEvent.click(modelo);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(onEscolherModelo).toHaveBeenCalled();
    fireEvent.click(zero);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(
      await screen.findByRole("heading", { name: /Colaborador e título/ }),
    ).toBeInTheDocument();
  });

  it('vindo da ficha com "Do zero", a pré-etapa abre com a opção marcada (P2-03)', async () => {
    const { cb } = montar({ comecar: "zero" });
    expect(await screen.findByRole("radio", { name: /Do zero/ })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(cb.onVoltar).toHaveBeenCalled();
  });

  it("com a pessoa e sem 'comecar', vai direto à etapa 1", async () => {
    montar();
    expect(
      await screen.findByRole("heading", { name: /Colaborador e título/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Antes da etapa 1")).toBeNull();
  });

  it("etapa 3: mudar o início ajusta o fim e a 1ª conversa na hora (P1-13)", async () => {
    const s = servico({ obterPdi: vi.fn(async () => rascunho()) });
    montar({ rascunhoId: PDI_ID }, s);
    await screen.findByDisplayValue("Evolução como Analista");
    proxima();
    await screen.findByRole("heading", { name: /Etapa 2 de 4: Competências$/ });
    proxima();
    await screen.findByRole("heading", {
      name: /Etapa 3 de 4: Período e conversas$/,
    });
    fireEvent.click(screen.getByRole("radio", { name: "3 meses" }));
    fireEvent.change(screen.getByLabelText("Início"), {
      target: { value: "2026-11-30" },
    });
    expect(screen.getByLabelText("Fim previsto")).toHaveValue("2027-02-28");
    // A 1ª conversa (gravada no rascunho) se desloca junto com o início.
    expect(screen.getByLabelText("1ª conversa")).toHaveValue("2026-12-30");
    // A agenda prévia já é pedida com o novo início; a da cadência marcada
    // leva a 1ª conversa escolhida, as outras contam a agenda sugerida.
    await waitFor(() => {
      const pedidos = vi
        .mocked(s.agendaPrevia)
        .mock.calls.map((c) => c[0])
        .filter((q) => q.inicio === "2026-11-30");
      expect(pedidos.find((q) => q.cadencia === "mensal")).toMatchObject({
        primeiraConversa: "2026-12-30",
      });
      expect(
        pedidos.find((q) => q.cadencia === "quinzenal")?.primeiraConversa,
      ).toBeUndefined();
    });
    proxima();
    await waitFor(() =>
      expect(s.alterarPdi).toHaveBeenLastCalledWith(
        PDI_ID,
        expect.objectContaining({
          inicio: "2026-11-30",
          fim: "2027-02-28",
          primeiraConversa: "2026-12-30",
        }),
      ),
    );
  });

  it("etapa 3: trocar a cadência recalcula a 1ª conversa sugerida; a escolhida à mão fica (P2-02)", async () => {
    // 10/11/2026 → 09/02/2027, mensal: a sugerida é 09/12 (ancorada no fim).
    const s = servico({
      obterPdi: vi.fn(async () =>
        rascunho({ ...PERIODO, primeiraConversa: "2026-12-09" }),
      ),
    });
    montar({ rascunhoId: PDI_ID }, s);
    await screen.findByDisplayValue("Evolução como Analista");
    proxima();
    await screen.findByRole("heading", { name: /Etapa 2 de 4: Competências$/ });
    proxima();
    await screen.findByRole("heading", {
      name: /Etapa 3 de 4: Período e conversas$/,
    });
    const primeira = screen.getByLabelText("1ª conversa");
    expect(primeira).toHaveValue("2026-12-09");
    fireEvent.click(screen.getByRole("radio", { name: /Quinzenal/ }));
    expect(primeira).toHaveValue("2026-11-26");
    fireEvent.click(screen.getByRole("radio", { name: /Bimestral/ }));
    expect(primeira).toHaveValue("2027-02-09");
    fireEvent.change(primeira, { target: { value: "2027-01-04" } });
    fireEvent.click(screen.getByRole("radio", { name: /Mensal/ }));
    expect(primeira).toHaveValue("2027-01-04");
  });

  it("primeiraEscolhidaAMao: só quando difere da sugerida", () => {
    expect(
      primeiraEscolhidaAMao(
        rascunho({ ...PERIODO, primeiraConversa: "2026-12-09" }),
      ),
    ).toBe(false);
    expect(
      primeiraEscolhidaAMao(
        rascunho({ ...PERIODO, primeiraConversa: "2026-12-10" }),
      ),
    ).toBe(true);
    expect(
      primeiraEscolhidaAMao(rascunho({ ...PERIODO, primeiraConversa: null })),
    ).toBe(false);
  });

  it("revisão: salvar como modelo da empresa (P1-12)", async () => {
    const s = servico({ obterPdi: vi.fn(async () => rascunho()) });
    await ateRevisao(s);
    fireEvent.click(screen.getByRole("button", { name: "Salvar como modelo" }));
    const janela = await screen.findByRole("dialog", {
      name: "Salvar como modelo",
    });
    const nome = within(janela).getByLabelText("Nome do modelo");
    expect(nome).toHaveValue("Evolução como Analista");
    // P1-12/P2-12: foco, público (opcional) e o quadro-resumo do plano.
    expect(
      within(janela).getByRole("combobox", { name: "Foco" }),
    ).toHaveTextContent("Crescer no cargo atual");
    fireEvent.change(within(janela).getByLabelText(/Público/), {
      target: { value: "Analistas em geral" },
    });
    expect(
      within(janela).getByRole("region", { name: "Resumo do modelo" }),
    ).toHaveTextContent(/pontos?.*entregáve.*3 meses.*Mensal/);
    fireEvent.change(nome, { target: { value: " " } });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Salvar modelo" }),
    );
    expect(
      within(janela).getByText("Dê um nome ao modelo."),
    ).toBeInTheDocument();
    expect(s.criarModeloDePdi).not.toHaveBeenCalled();
    fireEvent.change(nome, { target: { value: "Base de analistas" } });
    await act(async () =>
      fireEvent.click(
        within(janela).getByRole("button", { name: "Salvar modelo" }),
      ),
    );
    const corpo = vi.mocked(s.criarModeloDePdi).mock.calls[0]![0];
    expect(corpo).toMatchObject({
      nome: "Base de analistas",
      publico: "Analistas em geral",
      tituloSugerido: "Evolução como Analista",
      foco: "crescer_no_cargo",
      cadencia: "mensal",
      duracaoMeses: 3,
    });
    const pontosDoModelo = corpo.plano.categorias.flatMap((c) => c.pontos);
    expect(pontosDoModelo.length).toBeGreaterThan(0);
    expect(
      pontosDoModelo.every(
        (pt) =>
          pt.prazoRelativoMes !== null &&
          pt.prazoRelativoMes >= 1 &&
          pt.prazoRelativoMes <= 3,
      ),
    ).toBe(true);
    expect(await screen.findByText("Modelo salvo")).toBeInTheDocument();
  });

  it("sucesso: próximas datas em ordem cronológica (P1-13)", async () => {
    const s = servico({
      obterPdi: vi.fn(async () => rascunho()),
      ativarPdi: vi.fn(async () =>
        detalhe({
          proximaEntrega: {
            pontoId: "ponto-1",
            numero: 1,
            titulo: "Ferramentas do dia a dia",
            prazo: "2026-12-01",
          },
        }),
      ),
    });
    await ateRevisao(s);
    fireEvent.click(screen.getByRole("button", { name: "Ativar PDI" }));
    const datas = await screen.findByRole("region", { name: "Próximas datas" });
    const itens = within(datas).getAllByRole("listitem");
    expect(itens[0]).toHaveTextContent("Primeiro prazo");
    expect(itens[1]).toHaveTextContent("1ª conversa");
    expect(itens[itens.length - 1]).toHaveTextContent("Encerramento");
  });

  it("próximo PDI: vem do anterior e só grava ao avançar (P1-11)", async () => {
    const base = detalhe();
    const anterior = detalhe({
      id: "anterior-1",
      estado: "concluido",
      categorias: base.categorias.map((c) => ({
        ...c,
        pontos: c.pontos.map((pt, i) => ({
          ...pt,
          resultado: i === 0 ? ("parcial" as const) : ("atingido" as const),
        })),
      })),
    });
    const s = servico({ obterPdi: vi.fn(async () => anterior) });
    const { cb } = montar(
      { colaboradorId: COLABORADOR_ID, anteriorId: "anterior-1" },
      s,
    );
    expect(
      await screen.findByText("Próximo PDI depois de “Integração na função”"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Título do PDI")).toHaveValue(
      "Integração na função · 2ª etapa",
    );
    expect(s.criarPdi).not.toHaveBeenCalled();
    expect(cb.onRascunhoCriado).not.toHaveBeenCalled();
    proxima();
    await waitFor(() => expect(s.criarPdi).toHaveBeenCalledTimes(1));
    expect(s.criarPdi).toHaveBeenCalledWith(
      expect.objectContaining({
        colaboradorId: COLABORADOR_ID,
        pdiAnteriorId: "anterior-1",
        titulo: "Integração na função · 2ª etapa",
      }),
    );
  });
});
