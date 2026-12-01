import {
  acoesDoAtor,
  agendaDasConversas,
  detalharPdi,
  pontosNaOrdem,
  resumirPdi,
  resumoPorCategoria,
  type PdiCarregado,
  type PermissoesNoPdi,
} from "./projecao-pdi";

const d = (dia: string) => new Date(`${dia}T00:00:00.000Z`);
const HOJE = "2026-12-20";

function pdiBase(extra: Partial<PdiCarregado> = {}): PdiCarregado {
  return {
    id: "pdi-1",
    estado: "em_andamento",
    arquivadoEm: null,
    titulo: "Crescer como analista",
    foco: "crescer_no_cargo",
    inicio: d("2026-12-01"),
    fim: d("2027-02-28"),
    cadencia: "mensal",
    modeloOrigemId: null,
    modeloOrigemNome: null,
    concluidoEm: null,
    canceladoEm: null,
    canceladoPorDesligamento: false,
    pausaMotivo: null,
    criadoEm: new Date("2026-11-30T12:00:00Z"),
    colaborador: { id: "c1", nome: "Pessoa Sintética" },
    gestorResponsavel: { id: "g1", nome: "Gestora Sintética" },
    cargoAlvo: null,
    descricao: null,
    primeiraConversa: d("2026-12-01"),
    lembreteGestor: true,
    lembreteColaborador: true,
    lembreteRh: false,
    ativadoEm: new Date("2026-12-01T12:00:00Z"),
    pausadoEm: null,
    pausaRetomadaPrevista: null,
    concluidoPorId: null,
    aprendizados: null,
    canceladoPorId: null,
    cancelamentoMotivo: null,
    arquivadoPorId: null,
    pdiAnteriorId: null,
    criadoPorId: "u-rh",
    categorias: [
      { id: "cat-res", chave: "resultados", nome: "Resultados", ordem: 5 },
      {
        id: "cat-tec",
        chave: "habilidades_tecnicas",
        nome: "Habilidades técnicas",
        ordem: 0,
      },
      { id: "cat-lid", chave: "lideranca", nome: "Liderança", ordem: 6 },
    ],
    pontos: [
      // Resultados: vencido (prazo 10/12) e com 50%.
      {
        id: "p-res",
        categoriaId: "cat-res",
        titulo: "Meta",
        descricao: null,
        prazo: d("2026-12-10"),
        prazoRelativoMes: null,
        ordem: 0,
        resultado: null,
      },
      // Técnicas: 100% (não vence mesmo com prazo passado).
      {
        id: "p-tec1",
        categoriaId: "cat-tec",
        titulo: "Ferramenta",
        descricao: null,
        prazo: d("2026-12-05"),
        prazoRelativoMes: null,
        ordem: 0,
        resultado: null,
      },
      {
        id: "p-tec2",
        categoriaId: "cat-tec",
        titulo: "Processo",
        descricao: null,
        prazo: d("2027-01-15"),
        prazoRelativoMes: 2,
        ordem: 1,
        resultado: null,
      },
    ],
    entregaveis: [
      ent("e1", "p-res", 50, "concluido"),
      ent("e2", "p-res", 50, "pendente"),
      ent("e3", "p-tec1", 100, "concluido"),
      ent("e4", "p-tec2", 34, "para_conferir"),
      ent("e5", "p-tec2", 33, "pendente"),
      ent("e6", "p-tec2", 33, "pendente"),
    ],
    anexos: [
      {
        id: "a1",
        pontoId: "p-tec1",
        tipo: "link",
        nome: "Curso",
        url: "https://exemplo.test/curso",
        formato: null,
        tamanhoBytes: null,
        criadoEm: new Date("2026-12-02T10:00:00Z"),
        enviadoPorId: "u-rh",
      },
    ],
    conversas: [
      conversa("cv2", "2027-01-04"),
      {
        ...conversa("cv1", "2026-12-01"),
        realizadaEm: d("2026-12-02"),
        notaPrivada: "segredo",
      },
      conversa("cv3", "2027-02-01"),
    ],
    proximos: [],
    ...extra,
  };
}

function ent(
  id: string,
  pontoId: string,
  peso: number,
  estado: "pendente" | "para_conferir" | "concluido" | "nao_entregue",
) {
  return {
    id,
    pontoId,
    titulo: id,
    peso,
    pesoManual: false,
    estado,
    ordem: Number(id.slice(1)),
    entregueEm: null,
    concluidoEm:
      estado === "concluido" ? new Date("2026-12-03T10:00:00Z") : null,
    concluidoPorId: estado === "concluido" ? "u-rh" : null,
    _count: { comentarios: id === "e2" ? 2 : 0 },
    // e2 e e4 já tiveram ajuste pedido; e4 está para conferir de novo.
    comentarios:
      id === "e2" || id === "e4"
        ? [{ criadoEm: new Date("2026-12-04T13:00:00Z") }]
        : [],
  };
}

function conversa(id: string, prevista: string) {
  return {
    id,
    origem: "cadencia",
    dataPrevista: d(prevista),
    realizadaEm: null,
    andamento: null,
    modo: null,
    texto: null,
    itens: null,
    notaPrivada: null,
    registradaPorId: null,
    registradaEm: null,
    criadoEm: new Date("2026-12-01T12:00:00Z"),
  };
}

const TUDO: PermissoesNoPdi = {
  editar: true,
  conduzir: true,
  verNotaPrivada: true,
  baixarAnexos: true,
};
const nomes = new Map([["u-rh", "RH Sintético"]]);

describe("T218 — projeção do PDI", () => {
  it("progresso = média simples dos pontos; contagem de entregáveis", () => {
    const r = resumirPdi(pdiBase(), HOJE);
    // Pontos: 50, 100, 0 → 50.
    expect(r.progresso).toBe(50);
    expect(r.entregaveis).toEqual({
      total: 6,
      concluidos: 2,
      paraConferir: 1,
      pendentes: 3,
      naoEntregues: 0,
    });
    expect(r.pontos).toBe(3);
    expect(r.categoriasComPontos).toBe(2);
    expect(r.duracaoMeses).toBe(3);
    expect(r.mesAtual).toBe(1);
  });

  it("P3-11: a cópia traz o PDI de origem; sem o evento, nada", () => {
    expect(resumirPdi(pdiBase(), HOJE).copiaDe).toBeNull();
    expect(
      resumirPdi(
        pdiBase({ eventos: [{ alvoId: "pdi-0", alvoTitulo: "Original" }] }),
        HOJE,
      ).copiaDe,
    ).toEqual({ id: "pdi-0", titulo: "Original" });
  });

  it("alertas: ponto vencido só em andamento; prazo do PDI e sem acompanhamento", () => {
    const r = resumirPdi(pdiBase(), HOJE);
    expect(r.alertas).toEqual({
      pontoVencido: true,
      pontosVencidos: 1,
      semAcompanhamento: false,
      prazoVencido: false,
      semPontos: false,
    });
    const pausado = resumirPdi(pdiBase({ estado: "pausado" }), HOJE);
    expect(pausado.alertas.pontoVencido).toBe(false);
    expect(pausado.alertas.pontosVencidos).toBe(0);
    // 12 dias depois da 2ª prevista (04/01) sem registro, e PDI vencido.
    const depois = resumirPdi(pdiBase(), "2027-03-02");
    expect(depois.alertas.semAcompanhamento).toBe(true);
    expect(depois.alertas.prazoVencido).toBe(true);
    // 7 dias exatos ainda não contam.
    expect(resumirPdi(pdiBase(), "2027-01-11").alertas.semAcompanhamento).toBe(
      false,
    );
    expect(resumirPdi(pdiBase(), "2027-01-12").alertas.semAcompanhamento).toBe(
      true,
    );
  });

  it("sem pontos: alerta só em andamento, nunca no rascunho (T222)", () => {
    expect(resumirPdi(pdiBase({ pontos: [] }), HOJE).alertas.semPontos).toBe(
      true,
    );
    expect(
      resumirPdi(pdiBase({ estado: "rascunho", pontos: [] }), HOJE).alertas
        .semPontos,
    ).toBe(false);
  });

  it("agenda numerada pela data; próxima conversa e atraso", () => {
    const agenda = agendaDasConversas(pdiBase().conversas, "2027-01-10");
    expect(agenda.map((c) => [c.id, c.numero, c.situacao])).toEqual([
      ["cv1", 1, "realizada"],
      ["cv2", 2, "sem_registro"],
      ["cv3", 3, "prevista"],
    ]);
    const r = resumirPdi(pdiBase(), "2027-01-10");
    expect(r.proximaConversa).toEqual({
      id: "cv2",
      data: "2027-01-04",
      numero: 2,
      total: 3,
      atrasada: true,
      diasDeAtraso: 6,
    });
    expect(r.conversas).toEqual({ total: 3, realizadas: 1 });
    expect(
      resumirPdi(pdiBase({ estado: "concluido" }), HOJE).proximaConversa,
    ).toBeNull();
  });

  it("pontos numerados na ordem do plano e resumo por categoria", () => {
    const pdi = pdiBase();
    expect(
      pontosNaOrdem(pdi.categorias, pdi.pontos).map((p) => [p.id, p.numero]),
    ).toEqual([
      ["p-tec1", 1],
      ["p-tec2", 2],
      ["p-res", 3],
    ]);
    expect(resumoPorCategoria(pdi, HOJE)).toEqual([
      {
        id: "cat-tec",
        chave: "habilidades_tecnicas",
        nome: "Habilidades técnicas",
        pontos: 2,
        entregaveisConcluidos: 1,
        entregaveisTotal: 4,
        progresso: 50,
        prazo: { data: "2027-01-15", vencido: false },
      },
      {
        id: "cat-res",
        chave: "resultados",
        nome: "Resultados",
        pontos: 1,
        entregaveisConcluidos: 1,
        entregaveisTotal: 2,
        progresso: 50,
        prazo: { data: "2026-12-10", vencido: true },
      },
    ]);
  });

  it("ajuste pedido: a data aparece só no entregável pendente (P1-14)", () => {
    const det = detalharPdi(pdiBase(), {
      hoje: HOJE,
      permissoes: TUDO,
      somenteLeitura: false,
      nomes,
    });
    const todos = det.categorias.flatMap((c) =>
      c.pontos.flatMap((p) => p.entregaveis),
    );
    const por = (id: string) => todos.find((e) => e.id === id)!;
    expect(por("e2").ajustePedidoEm).toBe("2026-12-04T13:00:00.000Z");
    expect(por("e4").ajustePedidoEm).toBeNull();
    expect(por("e1").ajustePedidoEm).toBeNull();
    expect(por("e5").ajustePedidoEm).toBeNull();
  });

  it("detalhe: nota privada só com permissão; próxima entrega; anexos", () => {
    const comNota = detalharPdi(pdiBase(), {
      hoje: HOJE,
      permissoes: TUDO,
      somenteLeitura: false,
      nomes,
    });
    expect(comNota.conversas[0]).toMatchObject({
      id: "cv1",
      notaPrivada: "segredo",
      numero: 1,
    });
    const semNota = detalharPdi(pdiBase(), {
      hoje: HOJE,
      permissoes: { ...TUDO, verNotaPrivada: false },
      somenteLeitura: false,
      nomes,
    });
    expect(semNota.conversas[0]).not.toHaveProperty("notaPrivada");
    expect(JSON.stringify(semNota)).not.toContain("segredo");
    expect(comNota.proximaEntrega).toEqual({
      pontoId: "p-res",
      numero: 3,
      titulo: "Meta",
      prazo: "2026-12-10",
    });
    const tec = comNota.categorias.find(
      (c) => c.chave === "habilidades_tecnicas",
    )!;
    expect(tec.pontos[0]!.anexos[0]).toMatchObject({
      nome: "Curso",
      enviadoPor: "RH Sintético",
    });
    expect(tec.pontos[0]!.situacaoPrazo).toEqual({
      estado: "concluido",
      dias: null,
    });
    const res = comNota.categorias.find((c) => c.chave === "resultados")!;
    expect(res.pontos[0]!.situacaoPrazo).toEqual({
      estado: "vencido",
      dias: 10,
    });
    expect(res.pontos[0]!.entregaveis[1]).toMatchObject({
      id: "e2",
      comentarios: 2,
    });
    expect(comNota.lembretes).toMatchObject({
      ativo: false,
      envioDisponivel: false,
    });
  });

  it("resultado final ao concluir e término", () => {
    const pdi = pdiBase({
      estado: "concluido",
      concluidoEm: new Date("2027-03-01T12:00:00Z"),
      concluidoPorId: "u-rh",
    });
    pdi.pontos = pdi.pontos.map((p, i) => ({
      ...p,
      resultado: (["atingido", "parcial", "nao_atingido"] as const)[i]!,
    }));
    pdi.entregaveis = pdi.entregaveis.map((e) =>
      e.estado === "concluido" ? e : { ...e, estado: "nao_entregue" as const },
    );
    const r = resumirPdi(pdi, HOJE);
    expect(r.resultado).toEqual({
      atingidos: 1,
      parciais: 1,
      naoAtingidos: 1,
      totalPontos: 3,
      naoEntregues: 4,
    });
    expect(r.terminoEm).toBe("2027-03-01T12:00:00.000Z");
    const det = detalharPdi(pdi, {
      hoje: HOJE,
      permissoes: TUDO,
      somenteLeitura: false,
      nomes,
    });
    expect(det.conclusao).toMatchObject({ concluidoPor: "RH Sintético" });
    expect(det.acoes).toEqual(["arquivar"]);
    expect(resumirPdi(pdiBase(), HOJE).resultado).toBeNull();
  });

  it("ações do ator: estado, permissão e só leitura (desligado)", () => {
    expect(acoesDoAtor("em_andamento", false, TUDO, false)).toEqual([
      "pausar",
      "concluir",
      "cancelar",
      "editar_dados",
      "editar_plano",
      "conduzir",
      "conversar",
      "comentar",
      "anexar",
    ]);
    expect(
      acoesDoAtor("em_andamento", false, { ...TUDO, editar: false }, false),
    ).toEqual(["conduzir", "conversar", "comentar", "anexar"]);
    expect(
      acoesDoAtor("pausado", false, { ...TUDO, editar: false }, false),
    ).toEqual(["conduzir", "conversar", "comentar", "anexar"]);
    expect(acoesDoAtor("em_andamento", false, TUDO, true)).toEqual([]);
    expect(acoesDoAtor("rascunho", false, TUDO, true)).toEqual(["excluir"]);
    expect(acoesDoAtor("cancelado", false, TUDO, true)).toEqual(["arquivar"]);
    expect(
      acoesDoAtor(
        "em_andamento",
        false,
        {
          editar: false,
          conduzir: false,
          verNotaPrivada: false,
          baixarAnexos: false,
        },
        false,
      ),
    ).toEqual([]);
  });

  describe("provas adicionais", () => {
    it("prazo de hoje não vence (resumo do PDI)", () => {
      const pdi = pdiBase();
      // p-res vence em 10/12: nesse dia ainda não é vencido.
      expect(resumirPdi(pdi, "2026-12-10").alertas.pontosVencidos).toBe(0);
      expect(resumirPdi(pdi, "2026-12-11").alertas.pontosVencidos).toBe(1);
    });

    it("prazo de hoje não vence (resumo por categoria)", () => {
      const res = resumoPorCategoria(pdiBase(), "2026-12-10").find(
        (c) => c.chave === "resultados",
      )!;
      expect(res.prazo).toEqual({ data: "2026-12-10", vencido: false });
    });

    it("pausado: conduz entregáveis, conversa, comenta e anexa (P2-08)", () => {
      expect(acoesDoAtor("pausado", false, TUDO, false)).toEqual([
        "retomar",
        "concluir",
        "cancelar",
        "editar_dados",
        "editar_plano",
        "conduzir",
        "conversar",
        "comentar",
        "anexar",
      ]);
    });
  });
});
