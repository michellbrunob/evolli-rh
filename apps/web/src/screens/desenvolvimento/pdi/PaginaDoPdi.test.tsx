/**
 * T218 — página do PDI: cabeçalho e indicadores, ações pela lista `acoes`,
 * entregáveis (concluir, reabrir, comentar, pedir ajuste), editar e excluir
 * ponto, conversas (registrar livre e por ponto, nota privada, agendar,
 * alterar data), anexos (arquivo e link), linha do tempo com filtros e as
 * transições (pausar, retomar, concluir com o próximo PDI, cancelar,
 * arquivar, duplicar, editar dados).
 */
import {
  cleanup,
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ErroDoPdi, type PdiDetalhe } from "../../../api/pdiClient";
import {
  COLABORADOR_ID,
  conversa,
  detalhe,
  HOJE,
  PDI_ID,
} from "./dadosDeTesteDoPdi";
import { PaginaDoPdi } from "./PaginaDoPdi";
import type { ServicoDoPdi } from "./servicoDoPdi";

function servico(
  d: PdiDetalhe = detalhe(),
  extra: Partial<ServicoDoPdi> = {},
): ServicoDoPdi {
  const r = async () => d;
  return {
    obterPdi: vi.fn(r),
    criarPdi: vi.fn(r),
    alterarPdi: vi.fn(r),
    gravarPlano: vi.fn(r),
    ativarPdi: vi.fn(r),
    excluirPdi: vi.fn(async () => undefined),
    agendaPrevia: vi.fn(async () => ({ datas: [], total: 0 })),
    pdisDoColaborador: vi.fn(),
    listarModelosDePdi: vi.fn(async () => []),
    pausarPdi: vi.fn(async () =>
      detalhe({ estado: "pausado", acoes: ["retomar", "comentar", "anexar"] }),
    ),
    retomarPdi: vi.fn(r),
    concluirPdi: vi.fn(async () =>
      detalhe({
        estado: "concluido",
        acoes: ["arquivar"],
      }),
    ),
    cancelarPdi: vi.fn(async () =>
      detalhe({ estado: "cancelado", acoes: ["arquivar"] }),
    ),
    arquivarPdi: vi.fn(async () =>
      detalhe({ estado: "cancelado", arquivado: true, acoes: [] }),
    ),
    duplicarPdi: vi.fn(async () =>
      detalhe({ id: "dup-1", estado: "rascunho" }),
    ),
    mudarEntregavel: vi.fn(r),
    pedirAjuste: vi.fn(r),
    comentariosDoEntregavel: vi.fn(async () => [
      {
        id: "c1",
        texto: "Bom começo",
        pedidoAjuste: false,
        autor: "RH Exemplo",
        criadoEm: "2026-11-20T15:00:00.000Z",
      },
    ]),
    comentarEntregavel: vi.fn(async () => [
      {
        id: "c1",
        texto: "Bom começo",
        pedidoAjuste: false,
        autor: "RH Exemplo",
        criadoEm: "2026-11-20T15:00:00.000Z",
      },
      {
        id: "c2",
        texto: "Siga assim",
        pedidoAjuste: false,
        autor: "RH Exemplo",
        criadoEm: "2026-11-29T15:00:00.000Z",
      },
    ]),
    registrarConversa: vi.fn(r),
    agendarConversa: vi.fn(r),
    alterarConversa: vi.fn(r),
    removerConversa: vi.fn(r),
    anexosDoPdi: vi.fn(async () => []),
    anexarArquivo: vi.fn(r),
    anexarLink: vi.fn(r),
    removerAnexo: vi.fn(r),
    eventosDoPdi: vi.fn(async () => [
      {
        id: "ev1",
        tipo: "entregavel_estado",
        grupo: "entregaveis" as const,
        de: "pendente",
        para: "concluido",
        alvoId: "ent-1",
        alvoTitulo: "Concluir o treinamento",
        texto: null,
        autor: "RH Exemplo",
        criadoEm: "2026-11-20T15:00:00.000Z",
        dia: "2026-11-20",
      },
      {
        id: "ev2",
        tipo: "comentario",
        grupo: "comentarios" as const,
        de: null,
        para: null,
        alvoId: "ent-1",
        alvoTitulo: "Concluir o treinamento",
        texto: "Bom começo",
        autor: "RH Exemplo",
        criadoEm: "2026-11-20T14:00:00.000Z",
        dia: "2026-11-20",
      },
      {
        id: "ev3",
        tipo: "estado_alterado",
        grupo: "pdi" as const,
        de: "rascunho",
        para: "em_andamento",
        alvoId: null,
        alvoTitulo: null,
        texto: null,
        autor: "RH Exemplo",
        criadoEm: "2026-11-10T12:00:00.000Z",
        dia: "2026-11-10",
      },
    ]),
    buscarPessoasAtivas: vi.fn(async () => [
      {
        id: "aaaaaaaa-0000-4000-8000-000000000001",
        nome: "Pessoa Exemplo Silva",
      },
      { id: "outra", nome: "Outra Pessoa" },
      { id: "g-2", nome: "Novo Gestor" },
    ]),
    buscarCargosAtivos: vi.fn(async () => []),
    gestorDireto: vi.fn(async () => null),
    ...extra,
  } as ServicoDoPdi;
}

function montar(
  s = servico(),
  props: Partial<Parameters<typeof PaginaDoPdi>[0]> = {},
) {
  const cb = {
    onVoltar: vi.fn(),
    onAbrirPdi: vi.fn(),
    onAbrirRascunho: vi.fn(),
    onAbrirFicha: vi.fn(),
    onCriarProximo: vi.fn(),
  };
  render(
    <PaginaDoPdi
      tituloId="t"
      pdiId={PDI_ID}
      hoje={HOJE}
      servico={s}
      {...cb}
      {...props}
    />,
  );
  return { s, cb };
}

async function abrirMenu(nome: RegExp | string) {
  const gatilho = await screen.findByRole("button", { name: nome });
  fireEvent.pointerDown(gatilho, {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });
  return screen.findByRole("menu");
}

describe("PaginaDoPdi — cabeçalho e plano", () => {
  it("P3-07: enquanto carrega, o esqueleto da faixa, indicadores e cartões", async () => {
    let soltar: (d: PdiDetalhe) => void = () => undefined;
    const s = servico(detalhe(), {
      obterPdi: vi.fn(() => new Promise<PdiDetalhe>((r) => (soltar = r))),
    });
    montar(s);
    const esqueleto = screen.getByText("Carregando o PDI…")
      .parentElement as HTMLElement;
    expect(esqueleto).toHaveAttribute("aria-busy", "true");
    expect(esqueleto.querySelector(".pdi-esqueleto__faixa")).not.toBeNull();
    expect(
      esqueleto.querySelectorAll(".pdi-esqueleto__indicadores > *"),
    ).toHaveLength(4);
    await act(async () => soltar(detalhe()));
    expect(screen.queryByText("Carregando o PDI…")).toBeNull();
  });

  it("mostra título, estado, mês, pessoa, gestor e os indicadores", async () => {
    montar();
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Integração na função",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Em andamento")).toBeInTheDocument();
    expect(screen.getByText("Mês 1 de 3")).toBeInTheDocument();
    expect(screen.getByText(/gestor: Gestora Exemplo/)).toBeInTheDocument();
    // P3-14: título e linha da pessoa podem ficar com reticências; o texto
    // inteiro fica no `title`.
    expect(
      screen.getByRole("heading", { level: 1, name: "Integração na função" }),
    ).toHaveAttribute("title", "Integração na função");
    expect(
      screen.getByText(/gestor: Gestora Exemplo/).closest("p"),
    ).toHaveAttribute(
      "title",
      expect.stringMatching(
        / · Analista de Exemplo · gestor: Gestora Exemplo$/,
      ),
    );
    // P2-12: o cargo atual da pessoa no cabeçalho.
    expect(screen.getByText(/· Analista de Exemplo/)).toBeInTheDocument();
    // Rodada final T222 (item 3): como na referência, o ponto tem os três
    // ícones soltos (anexar, editar e excluir), sem ⋯.
    expect(
      screen.getByRole("button", {
        name: "Anexar ao ponto Ferramentas do dia a dia",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Editar o plano (Ferramentas do dia a dia)",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Excluir o ponto Ferramentas do dia a dia",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Ações do ponto/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: /^Ações do entregável/ }),
    ).toBeNull();
    expect(screen.getByText("1 de 4 concluídas")).toBeInTheDocument();
    expect(
      screen.getByText("20/12 · Ferramentas do dia a dia"),
    ).toBeInTheDocument();
    expect(screen.getByText("10/12 com Pessoa")).toBeInTheDocument();
    expect(
      screen.getAllByRole("img", { name: "Progresso do PDI: 25%" }).length,
    ).toBeGreaterThan(0);
  });

  it("plano: pontos com prazo vencido, filtros e progresso", async () => {
    montar();
    const ponto2 = await screen.findByRole("article", {
      name: "Ponto 2: Rotina da área",
    });
    expect(within(ponto2).getByText(/venceu há 9 dias/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Para conferir/ }),
    ).toHaveTextContent("1");
    fireEvent.click(screen.getByRole("button", { name: /Para conferir/ }));
    expect(screen.queryByRole("article", { name: /Ponto 1/ })).toBeNull();
    expect(
      within(screen.getByRole("article", { name: /Ponto 2/ })).getByText(
        "Assumir a rotina",
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("article", { name: /Ponto 2/ })).queryByText(
        "Acompanhar a rotina",
      ),
    ).toBeNull();
  });

  it("plano: a seta da categoria recolhe e abre os pontos de fato", async () => {
    montar();
    const ponto2 = await screen.findByRole("article", {
      name: "Ponto 2: Rotina da área",
    });
    const corpo = ponto2.closest(".pdi-cat-pagina__corpo") as HTMLElement;
    expect(corpo).not.toBeNull();
    const seta = document.querySelector(
      `[aria-controls="${corpo.id}"]`,
    ) as HTMLElement;
    fireEvent.click(seta);
    expect(seta).toHaveAttribute("aria-expanded", "false");
    expect(corpo).toHaveAttribute("hidden");
    fireEvent.click(seta);
    expect(corpo).not.toHaveAttribute("hidden");
    // O corpo não pode herdar `display` que anule o `hidden` no navegador.
    const css = readFileSync(resolve(__dirname, "Pdi.css"), "utf-8").replace(
      /\r\n/g,
      "\n",
    );
    expect(css).toMatch(
      /\.pdi-cat-pagina__corpo\[hidden\]\s*\{\s*display:\s*none;?\s*\}/,
    );
  });

  it("concluir e reabrir pela caixa do entregável", async () => {
    const { s } = montar();
    const caixa = await screen.findByRole("checkbox", {
      name: "Concluir Usar sem ajuda",
    });
    await act(async () => fireEvent.click(caixa));
    expect(s.mudarEntregavel).toHaveBeenCalledWith(PDI_ID, "ent-2", "concluir");
    await act(async () =>
      fireEvent.click(
        screen.getByRole("checkbox", {
          name: "Reabrir Concluir o treinamento",
        }),
      ),
    );
    expect(s.mudarEntregavel).toHaveBeenLastCalledWith(
      PDI_ID,
      "ent-1",
      "reabrir",
    );
    expect(await screen.findByText("Entregável reaberto")).toBeInTheDocument();
  });

  it("comentários: abre, lista e envia com Enter", async () => {
    const { s } = montar();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Abrir os detalhes de Concluir o treinamento",
      }),
    );
    expect(await screen.findByText("Bom começo")).toBeInTheDocument();
    const campo = screen.getByRole("textbox", {
      name: "Comentário sobre Concluir o treinamento",
    });
    expect(campo).toHaveAttribute("placeholder", "Escrever para Pessoa");
    fireEvent.change(campo, { target: { value: "Siga assim" } });
    await act(async () => fireEvent.keyDown(campo, { key: "Enter" }));
    expect(s.comentarEntregavel).toHaveBeenCalledWith(
      PDI_ID,
      "ent-1",
      "Siga assim",
    );
    expect(await screen.findByText("Siga assim")).toBeInTheDocument();
    expect(campo).toHaveValue("");
    // P1-07: o foco fica na caixa para o próximo comentário.
    expect(campo).toHaveFocus();
    expect(campo).not.toBeDisabled();
  });

  it("comentário: botão de anexo leva ao anexo do ponto do entregável", async () => {
    montar();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Abrir os detalhes de Concluir o treinamento",
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Anexar ao ponto de Concluir o treinamento",
      }),
    );
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      /Ferramentas do dia a dia/,
    );
  });

  it("entregável pendente depois de ajuste diz quando foi pedido (P1-14)", async () => {
    const base = detalhe();
    const comAjuste = {
      ...base,
      categorias: base.categorias.map((c) => ({
        ...c,
        pontos: c.pontos.map((pt) => ({
          ...pt,
          entregaveis: pt.entregaveis.map((e) =>
            e.estado === "pendente"
              ? { ...e, ajustePedidoEm: "2026-11-27T15:00:00.000Z" }
              : e,
          ),
        })),
      })),
    };
    montar(servico(comAjuste));
    expect(
      (await screen.findAllByText("Ajuste pedido em 27/11")).length,
    ).toBeGreaterThan(0);
  });

  it("pedir ajuste exige o texto e volta o entregável a pendente", async () => {
    const { s } = montar();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Abrir os detalhes de Assumir a rotina",
      }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Pedir ajuste" }),
    );
    fireEvent.click(
      screen.getAllByRole("button", { name: "Pedir ajuste" }).at(-1)!,
    );
    expect(
      screen.getByText("Diga o que precisa ser ajustado."),
    ).toBeInTheDocument();
    expect(s.pedirAjuste).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("O que precisa ser ajustado"), {
      target: { value: "Refazer o passo 2" },
    });
    await act(async () =>
      fireEvent.click(
        screen.getAllByRole("button", { name: "Pedir ajuste" }).at(-1)!,
      ),
    );
    expect(s.pedirAjuste).toHaveBeenCalledWith(
      PDI_ID,
      "ent-4",
      "Refazer o passo 2",
    );
    expect(await screen.findByText("Ajuste pedido")).toBeInTheDocument();
  });

  it("excluir ponto pede confirmação e regrava o plano sem ele", async () => {
    const { s } = montar();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Excluir o ponto Rotina da área",
      }),
    );
    const janela = await screen.findByRole("alertdialog", {
      name: "Excluir este ponto?",
    });
    await act(async () =>
      fireEvent.click(
        within(janela).getByRole("button", { name: "Excluir ponto" }),
      ),
    );
    const plano = vi.mocked(s.gravarPlano).mock.calls[0]![1];
    const ids = plano.categorias.flatMap((c) =>
      (c.pontos ?? []).map((p) => p.id),
    );
    expect(ids).toEqual(["ponto-1"]);
  });

  it("editar plano abre o editor e salva", async () => {
    const { s } = montar();
    fireEvent.click(
      await screen.findByRole("button", { name: /Editar plano/ }),
    );
    expect(
      screen.getByRole("region", { name: "Editar plano" }),
    ).toBeInTheDocument();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Salvar plano" })),
    );
    expect(s.gravarPlano).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Plano salvo")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Editar plano" })).toBeNull();
  });
});

describe("PaginaDoPdi — permissões e estados", () => {
  it("sem conduzir nem editar: nada de ações", async () => {
    montar(
      servico(
        detalhe({
          permissoes: {
            editar: false,
            conduzir: false,
            verNotaPrivada: false,
            baixarAnexos: false,
          },
          acoes: [],
        }),
      ),
    );
    await screen.findByRole("heading", { level: 1 });
    expect(
      screen.queryByRole("button", { name: /Registrar conversa/ }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /Editar plano/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mais ações" })).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("desligado: faixa de só leitura e nenhuma ação de condução", async () => {
    montar(
      servico(
        detalhe({
          somenteLeitura: true,
          acoes: [],
          permissoes: {
            editar: true,
            conduzir: true,
            verNotaPrivada: true,
            baixarAnexos: true,
          },
        }),
      ),
    );
    expect(
      await screen.findByText(
        "A pessoa não tem vínculo ativo. O PDI fica só para leitura.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Registrar conversa/ }),
    ).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("concluído: faixa, indicadores de resultado e aprendizados", async () => {
    montar(
      servico(
        detalhe({
          estado: "concluido",
          acoes: ["arquivar"],
          proximaConversa: null,
          conclusao: {
            concluidoEm: "2026-11-29T15:00:00.000Z",
            concluidoPor: "RH Exemplo",
            aprendizados: "Ganhou autonomia.",
          },
          resultado: {
            atingidos: 1,
            parciais: 1,
            naoAtingidos: 0,
            totalPontos: 2,
            naoEntregues: 2,
          },
        }),
      ),
    );
    expect(
      await screen.findByText(/Concluído em 29\/11\/2026 por RH Exemplo/),
    ).toBeInTheDocument();
    expect(screen.getByText("1 de 2 pontos atingidos")).toBeInTheDocument();
    expect(screen.getByText("Ganhou autonomia.")).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Resultado" }),
    ).toBeInTheDocument();
  });

  it("concluído com próximo PDI: não entregue vai para o próximo, quem marcou e prazo neutro (P2-11)", async () => {
    const base = detalhe();
    const categorias = base.categorias.map((c, ci) => ({
      ...c,
      pontos: c.pontos.map((p, pi) =>
        ci === 0 && pi === 0
          ? {
              ...p,
              situacaoPrazo: { estado: "vencido" as const, dias: 3 },
              entregaveis: p.entregaveis.map((e, ei) =>
                ei === 0 ? { ...e, estado: "nao_entregue" as const } : e,
              ),
            }
          : p,
      ),
    }));
    montar(
      servico(
        detalhe({
          estado: "concluido",
          acoes: ["arquivar"],
          proximaConversa: null,
          proximoPdiId: "pdi-proximo",
          categorias,
          conclusao: {
            concluidoEm: "2026-11-29T15:00:00.000Z",
            concluidoPor: "RH Exemplo",
            aprendizados: null,
          },
        }),
      ),
    );
    expect(
      await screen.findByText("Não entregue · vai para o próximo PDI"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Marcado por RH Exemplo na conclusão, em 29/11")
        .length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/venceu há/)).toBeNull();
    expect(screen.queryByText(/vence em/)).toBeNull();
  });

  it("não encontrado: mensagem e voltar", async () => {
    const { cb } = montar(
      servico(detalhe(), {
        obterPdi: vi.fn(async () => Promise.reject(new ErroDoPdi(404, {}))),
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "PDI não encontrado" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));
    expect(cb.onVoltar).toHaveBeenCalled();
  });
});

describe("PaginaDoPdi — conversas", () => {
  it("registrar a prevista em texto livre, com nota privada", async () => {
    const { s } = montar();
    fireEvent.click(await screen.findByRole("tab", { name: /Conversas/ }));
    fireEvent.click(
      within(
        screen.getByRole("region", { name: "Próxima conversa" }),
      ).getByRole("button", { name: "Registrar conversa" }),
    );
    expect(
      screen.getByText("Registra a 1ª conversa, prevista para 10/12/2026."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Salvar registro" }));
    expect(screen.getByText("Conte o que foi conversado.")).toBeInTheDocument();
    fireEvent.change(
      screen.getByRole("textbox", { name: "O que foi conversado" }),
      { target: { value: "Combinamos os próximos passos" } },
    );
    fireEvent.change(
      screen.getByRole("textbox", { name: "Comentário privado" }),
      { target: { value: "Atenção à carga" } },
    );
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Salvar registro" })),
    );
    expect(s.registrarConversa).toHaveBeenCalledWith(PDI_ID, {
      conversaId: "conv-1",
      realizadaEm: HOJE,
      andamento: null,
      modo: "livre",
      texto: "Combinamos os próximos passos",
      notaPrivada: "Atenção à carga",
    });
  });

  it("por ponto exige um ponto e manda os itens", async () => {
    const { s } = montar();
    fireEvent.click(await screen.findByRole("tab", { name: /Conversas/ }));
    fireEvent.click(
      within(
        screen.getByRole("region", { name: "Próxima conversa" }),
      ).getByRole("button", { name: "Registrar conversa" }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Por ponto" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar registro" }));
    expect(
      screen.getByText("Escolha pelo menos um ponto."),
    ).toBeInTheDocument();
    expect(screen.getByText("0 de 2 escolhidos")).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Ferramentas do dia a dia/ }),
    );
    // P2-10: "1 de 2 escolhidos" (o plural segue o total).
    expect(screen.getByText("1 de 2 escolhidos")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("O que avançou"), {
      target: { value: "Terminou o curso" },
    });
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Salvar registro" })),
    );
    const corpo = vi.mocked(s.registrarConversa).mock.calls[0]![1];
    expect(corpo.modo).toBe("por_ponto");
    expect(corpo.itens).toEqual([
      {
        pontoId: "ponto-1",
        andamento: null,
        avancos: "Terminou o curso",
        bloqueios: null,
        proximosPassos: null,
      },
    ]);
  });

  it("data futura não registra; agendar usa a data escolhida", async () => {
    const { s } = montar();
    fireEvent.click(await screen.findByRole("tab", { name: /Conversas/ }));
    fireEvent.click(
      within(
        screen.getByRole("region", { name: "Próxima conversa" }),
      ).getByRole("button", { name: "Registrar conversa" }),
    );
    fireEvent.change(screen.getByLabelText("Data da conversa"), {
      target: { value: "2026-12-30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar registro" }));
    expect(screen.getByText(/não pode ser no futuro/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Agendar conversa" }));
    fireEvent.change(screen.getByLabelText("Data"), {
      target: { value: "2026-12-15" },
    });
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Agendar" })),
    );
    expect(s.agendarConversa).toHaveBeenCalledWith(PDI_ID, "2026-12-15");
    expect(s.registrarConversa).not.toHaveBeenCalled();
  });

  it("alterar a data da próxima conversa", async () => {
    const { s } = montar();
    fireEvent.click(await screen.findByRole("tab", { name: /Conversas/ }));
    fireEvent.click(screen.getByRole("button", { name: /Alterar data/ }));
    fireEvent.change(screen.getByLabelText("Nova data"), {
      target: { value: "2026-12-11" },
    });
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Salvar data" })),
    );
    expect(s.alterarConversa).toHaveBeenCalledWith(PDI_ID, "conv-1", {
      dataPrevista: "2026-12-11",
    });
  });

  it("histórico de conversas: nota privada só para quem vê; agenda com situações", async () => {
    const comRegistro = detalhe({
      conversas: [
        conversa({
          situacao: "realizada",
          realizadaEm: "2026-11-25",
          modo: "livre",
          texto: "Conversa boa",
          andamento: "no_ritmo",
          notaPrivada: "Só para RH",
          registradaPor: "RH Exemplo",
          registradaEm: "2026-11-25T15:00:00.000Z",
        }),
        conversa({
          id: "conv-2",
          numero: 2,
          situacao: "sem_registro",
          data: "2026-11-27",
        }),
      ],
    });
    montar(servico(comRegistro));
    fireEvent.click(await screen.findByRole("tab", { name: /Conversas/ }));
    const registro = screen.getByRole("article", {
      name: "Conversa de 25/11/2026",
    });
    expect(within(registro).getByText("Conversa boa")).toBeInTheDocument();
    expect(within(registro).getByText("Só para RH")).toBeInTheDocument();
    expect(within(registro).getByText("No ritmo")).toBeInTheDocument();
    const agenda = screen.getByRole("region", { name: "Agenda das conversas" });
    expect(within(agenda).getByText("Realizada")).toBeInTheDocument();
    expect(within(agenda).getByText("Sem registro")).toBeInTheDocument();
  });

  it("sem verNotaPrivada: o campo de nota não aparece nem vai no corpo", async () => {
    const { s } = montar(
      servico(
        detalhe({
          permissoes: {
            editar: false,
            conduzir: true,
            verNotaPrivada: false,
            baixarAnexos: true,
          },
        }),
      ),
    );
    fireEvent.click(await screen.findByRole("tab", { name: /Conversas/ }));
    fireEvent.click(
      within(
        screen.getByRole("region", { name: "Próxima conversa" }),
      ).getByRole("button", { name: "Registrar conversa" }),
    );
    expect(
      screen.queryByRole("textbox", { name: "Comentário privado" }),
    ).toBeNull();
    fireEvent.change(
      screen.getByRole("textbox", { name: "O que foi conversado" }),
      { target: { value: "Ok" } },
    );
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Salvar registro" })),
    );
    expect(vi.mocked(s.registrarConversa).mock.calls[0]![1]).not.toHaveProperty(
      "notaPrivada",
    );
  });
});

describe("PaginaDoPdi — anexos e histórico", () => {
  it("anexar link ao ponto", async () => {
    const { s } = montar();
    const ponto = await screen.findByRole("article", {
      name: "Ponto 1: Ferramentas do dia a dia",
    });
    fireEvent.click(within(ponto).getByRole("button", { name: /^Anexar$/ }));
    const janela = await screen.findByRole("dialog", {
      name: "Anexar ao ponto",
    });
    fireEvent.click(within(janela).getByRole("radio", { name: "Link" }));
    fireEvent.change(within(janela).getByLabelText("Endereço do link"), {
      target: { value: "ftp://x" },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Anexar link" }),
    );
    expect(within(janela).getByText(/comece com http/)).toBeInTheDocument();
    fireEvent.change(within(janela).getByLabelText("Endereço do link"), {
      target: { value: "https://cursos.exemplo.test/a" },
    });
    await act(async () =>
      fireEvent.click(
        within(janela).getByRole("button", { name: "Anexar link" }),
      ),
    );
    expect(s.anexarLink).toHaveBeenCalledWith(PDI_ID, "ponto-1", {
      url: "https://cursos.exemplo.test/a",
    });
  });

  it("anexar arquivo: confere o formato antes e envia os aceitos", async () => {
    const { s } = montar();
    const ponto = await screen.findByRole("article", {
      name: "Ponto 1: Ferramentas do dia a dia",
    });
    fireEvent.click(within(ponto).getByRole("button", { name: /^Anexar$/ }));
    const janela = await screen.findByRole("dialog", {
      name: "Anexar ao ponto",
    });
    const entrada = within(janela).getByLabelText("Arquivos para anexar");
    fireEvent.change(entrada, {
      target: { files: [new File(["x"], "script.exe")] },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Anexar arquivo" }),
    );
    expect(
      within(janela).getByText("script.exe: formato não aceito."),
    ).toBeInTheDocument();
    expect(s.anexarArquivo).not.toHaveBeenCalled();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Tirar script.exe" }),
    );
    const pdf = new File(["%PDF"], "certificado.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(entrada, { target: { files: [pdf] } });
    await act(async () =>
      fireEvent.click(
        within(janela).getByRole("button", { name: "Anexar arquivo" }),
      ),
    );
    expect(s.anexarArquivo).toHaveBeenCalledWith(PDI_ID, "ponto-1", pdf);
  });

  it("recusa do servidor vira o motivo em português", async () => {
    const s = servico(detalhe(), {
      anexarArquivo: vi.fn(async () =>
        Promise.reject(new ErroDoPdi(422, { codigo: "pdi_anexo_com_macro" })),
      ),
    });
    montar(s);
    const ponto = await screen.findByRole("article", {
      name: "Ponto 1: Ferramentas do dia a dia",
    });
    fireEvent.click(within(ponto).getByRole("button", { name: /^Anexar$/ }));
    const janela = await screen.findByRole("dialog", {
      name: "Anexar ao ponto",
    });
    fireEvent.change(within(janela).getByLabelText("Arquivos para anexar"), {
      target: { files: [new File(["x"], "planilha.xlsx")] },
    });
    await act(async () =>
      fireEvent.click(
        within(janela).getByRole("button", { name: "Anexar arquivo" }),
      ),
    );
    expect(
      await within(janela).findByText(
        "planilha.xlsx: documentos com macro não são aceitos.",
      ),
    ).toBeInTheDocument();
  });

  it("aba Arquivos lista os anexos e remove com confirmação", async () => {
    const anexo = {
      id: "an-1",
      pontoId: "ponto-1",
      tipo: "arquivo" as const,
      nome: "certificado.pdf",
      url: null,
      formato: "pdf",
      tamanhoBytes: 2048,
      criadoEm: "2026-11-21T12:00:00.000Z",
      enviadoPor: "RH Exemplo",
    };
    const { s } = montar(servico(detalhe({ anexos: [anexo] })));
    fireEvent.click(await screen.findByRole("tab", { name: /Arquivos/ }));
    const linha = screen.getByRole("row", { name: /certificado\.pdf/ });
    expect(
      within(linha).getByText("1 · Ferramentas do dia a dia"),
    ).toBeInTheDocument();
    expect(
      within(linha).getByRole("link", { name: /certificado\.pdf/ }),
    ).toHaveAttribute("href", `/v1/pdis/${PDI_ID}/anexos/an-1/arquivo`);
    fireEvent.click(
      within(linha).getByRole("button", { name: "Remover certificado.pdf" }),
    );
    await act(async () =>
      fireEvent.click(
        within(await screen.findByRole("alertdialog")).getByRole("button", {
          name: "Remover",
        }),
      ),
    );
    expect(s.removerAnexo).toHaveBeenCalledWith(PDI_ID, "an-1");
  });

  it("linha do tempo agrupa por dia, mostra transições e filtra", async () => {
    const { s } = montar();
    fireEvent.click(await screen.findByRole("tab", { name: /Histórico/ }));
    expect(
      await screen.findByRole("heading", { name: "20 de novembro de 2026" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "10 de novembro de 2026" }),
    ).toBeInTheDocument();
    expect(screen.getByText("“Bom começo”")).toBeInTheDocument();
    expect(screen.getByText("Rascunho").tagName).toBe("S");
    fireEvent.click(screen.getByRole("button", { name: "Conversas" }));
    await waitFor(() =>
      expect(s.eventosDoPdi).toHaveBeenLastCalledWith(PDI_ID, "conversas"),
    );
  });
});

describe("PaginaDoPdi — transições", () => {
  it("pausar exige o motivo", async () => {
    const { s } = montar();
    await abrirMenu("Mais ações");
    fireEvent.click(screen.getByRole("menuitem", { name: /Pausar PDI/ }));
    const janela = await screen.findByRole("dialog", { name: "Pausar PDI" });
    // P3-08: entregas continuam no pausado.
    expect(janela).toHaveTextContent(
      "os prazos e os lembretes param. Entregas, conversas, comentários e anexos continuam.",
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Pausar PDI" }));
    // Rodada final T222 (item 4): Afastamento, Licença ou Outro motivo.
    expect(
      within(janela).getByText("Escolha o motivo da pausa."),
    ).toBeInTheDocument();
    expect(
      within(janela).getByRole("radio", { name: "Afastamento" }),
    ).toHaveFocus();
    // Outro motivo exige a observação.
    fireEvent.click(
      within(janela).getByRole("radio", { name: "Outro motivo" }),
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Pausar PDI" }));
    const obs = within(janela).getByLabelText(/Observação/);
    expect(obs).toHaveFocus();
    expect(obs).toHaveAccessibleDescription("Descreva o outro motivo.");
    expect(s.pausarPdi).not.toHaveBeenCalled();
    fireEvent.click(within(janela).getByRole("radio", { name: "Licença" }));
    await act(async () =>
      fireEvent.click(
        within(janela).getByRole("button", { name: "Pausar PDI" }),
      ),
    );
    expect(s.pausarPdi).toHaveBeenCalledWith(PDI_ID, { motivo: "Licença" });
    expect(await screen.findByText(/Pausado/)).toBeInTheDocument();
  });

  it("concluir: resultado de todos os pontos e o próximo PDI", async () => {
    const { s, cb } = montar();
    await abrirMenu("Mais ações");
    fireEvent.click(screen.getByRole("menuitem", { name: /Concluir PDI/ }));
    const janela = await screen.findByRole("dialog", { name: "Concluir PDI" });
    // P2-12: o cartão-resumo no topo da janela.
    expect(
      within(janela).getByRole("region", { name: "Resumo do PDI" }),
    ).toHaveTextContent(/2 pontos.*1 de 4 entregáveis/);
    fireEvent.click(
      within(janela).getByRole("button", { name: "Concluir PDI" }),
    );
    expect(
      within(janela).getByText(
        "Marque o resultado de todos os pontos (falta 1).",
      ),
    ).toBeInTheDocument();
    const grupos = within(janela).getAllByRole("radiogroup");
    fireEvent.click(
      within(grupos[1]!).getByRole("radio", { name: /Não atingido/ }),
    );
    expect(
      within(janela).getByText(
        /Ferramentas do dia a dia, Rotina da área vão para o próximo PDI/,
      ),
    ).toBeInTheDocument();
    await act(async () =>
      fireEvent.click(
        within(janela).getByRole("button", { name: "Concluir PDI" }),
      ),
    );
    // P1-11: concluir não cria rascunho; o assistente do próximo abre.
    expect(s.concluirPdi).toHaveBeenCalledWith(PDI_ID, {
      resultados: [
        { pontoId: "ponto-1", resultado: "parcial" },
        { pontoId: "ponto-2", resultado: "nao_atingido" },
      ],
      aprendizados: null,
    });
    expect(cb.onCriarProximo).toHaveBeenCalledWith(PDI_ID, COLABORADOR_ID);
    expect(cb.onAbrirRascunho).not.toHaveBeenCalled();
  });

  it("cancelar e arquivar", async () => {
    const s = servico();
    montar(s);
    await abrirMenu("Mais ações");
    fireEvent.click(screen.getByRole("menuitem", { name: /Cancelar PDI/ }));
    // P2-09: o título cita o PDI; o motivo é obrigatório, de uma lista.
    const janela = await screen.findByRole("alertdialog", {
      name: "Cancelar o PDI “Integração na função”?",
    });
    expect(janela).toHaveTextContent(/em aberto ficam? como não entregues?/);
    const confirmar = within(janela).getByRole("button", {
      name: "Cancelar PDI",
    });
    expect(confirmar).toBeDisabled();
    expect(janela).toHaveTextContent(
      "O botão “Cancelar PDI” libera depois de escolher o motivo.",
    );
    fireEvent.click(within(janela).getByRole("combobox", { name: /Motivo/ }));
    fireEvent.click(
      screen.getByRole("option", { name: "Mudou de cargo ou de área" }),
    );
    expect(confirmar).toBeEnabled();
    fireEvent.change(within(janela).getByLabelText(/Detalhes/), {
      target: { value: "  Foi para vendas " },
    });
    await act(async () => fireEvent.click(confirmar));
    expect(s.cancelarPdi).toHaveBeenCalledWith(PDI_ID, {
      motivo: "mudou_de_cargo_ou_area",
      detalhes: "Foi para vendas",
    });
    await abrirMenu("Mais ações");
    fireEvent.click(screen.getByRole("menuitem", { name: /Arquivar/ }));
    const arquivar = await screen.findByRole("dialog", {
      name: "Arquivar este PDI?",
    });
    await act(async () =>
      fireEvent.click(
        within(arquivar).getByRole("button", { name: "Arquivar" }),
      ),
    );
    expect(s.arquivarPdi).toHaveBeenCalledWith(PDI_ID);
    expect(await screen.findByText(/Arquivado em/)).toBeInTheDocument();
  });

  it("duplicar abre o assistente com a cópia quando o módulo oferece (P2-12)", async () => {
    const onDuplicar = vi.fn();
    montar(servico(), { onDuplicar });
    await abrirMenu("Mais ações");
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Duplicar para outra pessoa/ }),
    );
    expect(onDuplicar).toHaveBeenCalledWith(PDI_ID);
    expect(
      screen.queryByRole("dialog", { name: "Duplicar para outra pessoa" }),
    ).toBeNull();
  });

  it("duplicar para outra pessoa abre o rascunho novo", async () => {
    const { s, cb } = montar();
    await abrirMenu("Mais ações");
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Duplicar para outra pessoa/ }),
    );
    const janela = await screen.findByRole("dialog", {
      name: "Duplicar para outra pessoa",
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Duplicar" }));
    expect(within(janela).getByText("Escolha a pessoa.")).toBeInTheDocument();
    expect(s.duplicarPdi).not.toHaveBeenCalled();
    void cb;
  });

  it("editar dados confere o título e grava pelo PATCH", async () => {
    const { s } = montar();
    await abrirMenu("Mais ações");
    fireEvent.click(screen.getByRole("menuitem", { name: /Editar PDI/ }));
    const janela = await screen.findByRole("dialog", { name: "Editar PDI" });
    fireEvent.change(within(janela).getByLabelText("Título"), {
      target: { value: " " },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    expect(
      within(janela).getByText("Dê um título ao PDI."),
    ).toBeInTheDocument();
    fireEvent.change(within(janela).getByLabelText("Título"), {
      target: { value: "Integração revista" },
    });
    await act(async () =>
      fireEvent.click(within(janela).getByRole("button", { name: "Salvar" })),
    );
    expect(s.alterarPdi).toHaveBeenCalledWith(
      PDI_ID,
      expect.objectContaining({
        titulo: "Integração revista",
        inicio: "2026-11-10",
        fim: "2027-02-09",
        cadencia: "mensal",
      }),
    );
  });

  it("pausado: Retomar sem confirmação, sem 'Mês X de Y' e entregáveis conduzíveis (P2-08)", async () => {
    const { s } = montar(
      servico(
        detalhe({
          estado: "pausado",
          mesAtual: 2,
          duracaoMeses: 3,
          pausa: {
            motivo: "Licença",
            retomadaPrevista: "2026-12-20",
            pausadoEm: "2026-11-25T12:00:00.000Z",
          },
          acoes: [
            "retomar",
            "concluir",
            "cancelar",
            "editar_dados",
            "editar_plano",
            "conduzir",
            "conversar",
            "comentar",
            "anexar",
          ],
        }),
      ),
    );
    expect(
      await screen.findByText(/Pausado em 25\/11\/2026: Licença/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Mês 2 de 3/)).toBeNull();
    // P1-08: indicador da retomada, aviso com "Retomar PDI" e conversa segue.
    expect(screen.getByText("Retomada prevista")).toBeInTheDocument();
    expect(screen.getAllByText("20/12/2026").length).toBeGreaterThan(0);
    const faixa = screen.getByRole("status");
    // P3-08: o texto diz que só prazos e lembretes param; o prazo do ponto
    // fica neutro (sem "vence em"/"venceu há").
    expect(faixa).toHaveTextContent(
      "Prazos e lembretes param; entregas, conversas, comentários e anexos continuam.",
    );
    expect(screen.queryByText(/vence em|venceu há/)).toBeNull();
    expect(document.querySelector(".pdi-prazo--vencido")).toBeNull();
    expect(
      screen.getByRole("button", { name: /Registrar conversa/ }),
    ).toBeInTheDocument();
    // Os entregáveis continuam com a caixa de concluir.
    expect(
      screen.getAllByRole("checkbox", { name: /^(Concluir|Reabrir) / }).length,
    ).toBeGreaterThan(0);
    await abrirMenu("Mais ações");
    expect(screen.queryByRole("menuitem", { name: /Pausar PDI/ })).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await act(async () =>
      fireEvent.click(
        within(faixa).getByRole("button", { name: "Retomar PDI" }),
      ),
    );
    expect(screen.queryByRole("dialog", { name: "Retomar o PDI?" })).toBeNull();
    expect(s.retomarPdi).toHaveBeenCalledWith(PDI_ID);
  });

  it("menus com uma linha de descrição; o nome do item é o título (P1-15)", async () => {
    montar();
    const menu = await abrirMenu("Mais ações");
    const pausar = within(menu).getByRole("menuitem", { name: "Pausar PDI" });
    expect(pausar).toHaveAccessibleDescription(
      "Prazos e lembretes param; dá para retomar.",
    );
    fireEvent.keyDown(menu, { key: "Escape" });
    const conversa = await abrirMenu(/Registrar conversa/);
    expect(
      within(conversa).getByRole("menuitem", { name: "Agendar conversa" }),
    ).toHaveAccessibleDescription("Marca uma data fora da cadência.");
  });

  it("revisão T222 (itens 1 e 2): Cancelar em vermelho com separador; arquivado desarquiva", async () => {
    montar();
    const menu = await abrirMenu("Mais ações");
    // Rodada final T222 (item 2): a ordem da referência.
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map(
          (i) =>
            document.getElementById(i.getAttribute("aria-labelledby")!)!
              .textContent,
        ),
    ).toEqual([
      "Editar PDI",
      "Duplicar para outra pessoa",
      "Baixar PDF",
      "Trocar gestor",
      "Pausar PDI",
      "Concluir PDI",
      "Cancelar PDI",
      "Arquivar",
    ]);
    const arquivar = within(menu).getByRole("menuitem", { name: "Arquivar" });
    expect(arquivar).toHaveAttribute("aria-disabled", "true");
    expect(arquivar).toHaveAccessibleDescription(
      "Só para PDI concluído ou cancelado.",
    );
    const cancelar = within(menu).getByRole("menuitem", {
      name: "Cancelar PDI",
    });
    expect(cancelar).toHaveClass("desenvolvimento__menu-perigo");
    expect(cancelar.previousElementSibling?.getAttribute("role")).toBe(
      "separator",
    );
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    cleanup();
    const arquivado = detalhe({
      estado: "concluido",
      arquivado: true,
      acoes: ["desarquivar"],
    });
    const desarquivarPdi = vi.fn(async () =>
      detalhe({ estado: "concluido", arquivado: false, acoes: ["arquivar"] }),
    );
    montar(servico(arquivado, { desarquivarPdi }));
    const m2 = await abrirMenu("Mais ações");
    await act(async () => {
      fireEvent.click(
        within(m2).getByRole("menuitem", { name: "Desarquivar" }),
      );
    });
    expect(desarquivarPdi).toHaveBeenCalledWith(PDI_ID);
  });

  it("janela inicial: Registrar acompanhamento abre o registro da conversa", async () => {
    montar(servico(), { janelaInicial: "acompanhamento" });
    expect(
      await screen.findByRole("tab", { name: /Conversas/, selected: true }),
    ).toBeInTheDocument();
  });

  it("excluir rascunho confirma que não dá para desfazer (sem backup na v1)", async () => {
    montar(
      servico(
        detalhe({ estado: "rascunho", acoes: ["excluir", "editar_dados"] }),
      ),
    );
    const menu = await abrirMenu("Mais ações");
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Excluir rascunho" }),
    );
    const janela = await screen.findByRole("alertdialog");
    expect(janela).toHaveTextContent("Não dá para desfazer.");
    expect(janela).not.toHaveTextContent(/backup/);
  });

  it("Mais ações: Baixar PDF habilitado, sem a nota privada (T222)", async () => {
    montar();
    const menu = await abrirMenu("Mais ações");
    const pdf = within(menu).getByRole("menuitem", { name: "Baixar PDF" });
    expect(pdf).not.toHaveAttribute("aria-disabled");
    expect(pdf).toHaveAccessibleDescription("Sem a nota privada.");
  });

  it("indicador do período por inteiro, sem corte (P1-16)", async () => {
    montar();
    const periodo = await screen.findByText("10/11/2026 a 09/02/2027");
    expect(periodo.closest(".pdi-indicador")).toBe(
      periodo.closest(".pdi-indicadores")!.lastElementChild,
    );
  });
});
