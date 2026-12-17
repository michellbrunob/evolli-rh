import {
  MINIMO_DO_GRUPO,
  calcularIndicadoresDoAno,
  distribuir,
  percentuaisQueFecham,
  periodoDoRelatorio,
  type EntradaDoAno,
  type PesquisaDoAno,
  type VinculoDoAno,
} from "./indicadores-do-ano";

/**
 * T223 — a fonte única do relatório do ano (função pura). Todos os dados são
 * sintéticos.
 */

let seq = 0;
function vinculo(extra: Partial<VinculoDoAno> = {}): VinculoDoAno {
  seq += 1;
  return {
    id: `v${seq}`,
    colaboradorId: `c${seq}`,
    tipo: "clt",
    admissao: "2020-03-02",
    desligamento: null,
    departamento: { id: "d1", nome: "Operações" },
    unidade: { id: "u1", nome: "Matriz" },
    centroDeCusto: null,
    area: null,
    cargo: { id: "k1", nome: "Analista" },
    nivel: "Pleno",
    gestorColaboradorId: null,
    salario: 3000,
    nascimento: "1990-05-10",
    sexo: "feminino",
    escolaridade: "Superior completo",
    ...extra,
  };
}

function entrada(
  ano: number,
  hoje: string,
  extra: Partial<Omit<EntradaDoAno, "periodo" | "hoje">> = {},
): EntradaDoAno {
  return {
    periodo: periodoDoRelatorio(ano, hoje)!,
    hoje,
    vinculos: [],
    movimentos: [],
    ausencias: [],
    reinicios: [],
    beneficios: [],
    pesquisas: [],
    ...extra,
  };
}

const dez = (n: number, extra: Partial<VinculoDoAno> = {}) =>
  Array.from({ length: n }, () => vinculo(extra));

describe("T223 — período do relatório", () => {
  it("ano corrente: de 1º de janeiro até hoje, meses até o de hoje", () => {
    expect(periodoDoRelatorio(2026, "2026-05-20")).toEqual({
      ano: 2026,
      inicio: "2026-01-01",
      fim: "2026-05-20",
      meses: 5,
      ateHoje: true,
    });
  });

  it("ano encerrado: o ano inteiro, até 31 de dezembro", () => {
    expect(periodoDoRelatorio(2025, "2026-05-20")).toEqual({
      ano: 2025,
      inicio: "2025-01-01",
      fim: "2025-12-31",
      meses: 12,
      ateHoje: false,
    });
  });

  it("ano futuro: sem período (nada a relatar)", () => {
    expect(periodoDoRelatorio(2027, "2026-05-20")).toBeNull();
  });
});

describe("T223 — quadro, turnover e coerência", () => {
  it("ativos no fim de cada mês = mês anterior + entradas - saídas", () => {
    const vs = [
      ...dez(4),
      vinculo({ admissao: "2025-02-10" }),
      vinculo({ admissao: "2025-02-11", desligamento: "2025-07-31" }),
      vinculo({ desligamento: "2025-04-01" }),
      vinculo({ admissao: "2025-09-01", desligamento: "2025-09-20" }),
    ];
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: vs }),
    );
    let anterior = r.quadro.ativosNoInicio;
    for (const m of r.quadro.porMes) {
      expect(m.ativosNoFim).toBe(anterior + m.entradas - m.saidas);
      anterior = m.ativosNoFim;
    }
    expect(r.quadro.ativosNoInicio).toBe(5);
    expect(r.quadro.entradas).toBe(3);
    expect(r.quadro.saidas).toBe(3);
    expect(r.quadro.ativosNoFim).toBe(5);
    expect(r.quadro.saldo).toBe(0);
    // O mesmo total em todas as páginas (R-12).
    expect(r.distribuicoes.departamento.total).toBe(r.quadro.ativosNoFim);
    expect(r.retrato.sexo.total).toBe(r.quadro.ativosNoFim);
    expect(r.cadastro.pessoas).toBe(r.quadro.ativosNoFim);
    const soma = (d: typeof r.distribuicoes.departamento) =>
      d.itens.reduce((s, i) => s + i.pessoas, 0) +
      (d.agrupados?.pessoas ?? 0) +
      (d.semDado?.pessoas ?? 0);
    expect(soma(r.distribuicoes.departamento)).toBe(r.quadro.ativosNoFim);
    expect(soma(r.distribuicoes.tipoVinculo)).toBe(r.quadro.ativosNoFim);
    expect(
      r.movimentacao.saidasPorTempoDeCasa.reduce((s, f) => s + f.pessoas, 0),
    ).toBe(r.quadro.saidas);
  });

  it("turnover anual e mensal: saídas ÷ média de pessoas ativas", () => {
    const vs = [...dez(9), vinculo({ desligamento: "2025-06-15" })];
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: vs }),
    );
    // Média: 5 meses com 10, junho (10 + 9) / 2, 6 meses com 9.
    expect(r.quadro.mediaDeAtivos.valor).toBeCloseTo(113.5 / 12, 2);
    expect(r.movimentacao.turnoverAnual.valor).toBeCloseTo(10.57, 2);
    expect(r.quadro.porMes[5]!.turnover.valor).toBeCloseTo(10.53, 2);
    expect(r.quadro.porMes[0]!.turnover.valor).toBe(0);
    expect(r.quadro.crescimento.valor).toBeCloseTo(-10, 2);
  });

  it("turnover sem ninguém ativo: '—' com o motivo, nunca zero", () => {
    const r = calcularIndicadoresDoAno(entrada(2025, "2026-05-20"));
    expect(r.movimentacao.turnoverAnual).toEqual({
      valor: null,
      motivo: "sem pessoas ativas no período",
    });
    expect(r.quadro.crescimento.valor).toBeNull();
    expect(r.quadro.porMes[0]!.turnover.valor).toBeNull();
  });

  it("ano corrente: só os meses até hoje e nada depois de hoje", () => {
    const vs = [...dez(3), vinculo({ admissao: "2026-06-01" })];
    const r = calcularIndicadoresDoAno(
      entrada(2026, "2026-05-20", { vinculos: vs }),
    );
    expect(r.quadro.porMes).toHaveLength(5);
    expect(r.quadro.entradas).toBe(0);
    expect(r.quadro.ativosNoFim).toBe(3);
  });
});

describe("T223 — retenção por trimestre", () => {
  it("quem entrou no trimestre e continua; trimestre sem entrada é '—'", () => {
    const vs = [
      ...dez(3),
      vinculo({ admissao: "2025-01-15" }),
      vinculo({ admissao: "2025-02-15", desligamento: "2025-08-01" }),
      vinculo({ admissao: "2025-10-01" }),
    ];
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: vs }),
    );
    const [t1, t2, t3, t4] = r.movimentacao.retencao;
    expect(t1).toMatchObject({ admitidos: 2, ficaram: 1 });
    expect(t1!.taxa.valor).toBe(50);
    expect(t2!.taxa).toEqual({
      valor: null,
      motivo: "ninguém entrou no trimestre",
    });
    expect(t3!.taxa.valor).toBeNull();
    expect(t4).toMatchObject({ admitidos: 1, ficaram: 1 });
    expect(t4!.taxa.valor).toBe(100);
  });

  it("ano corrente: trimestre que ainda não começou é '—'", () => {
    const r = calcularIndicadoresDoAno(
      entrada(2026, "2026-05-20", {
        vinculos: [...dez(3), vinculo({ admissao: "2026-02-01" })],
      }),
    );
    const [t1, t2, t3, t4] = r.movimentacao.retencao;
    expect(t1!.taxa.valor).toBe(100);
    expect(t2!.taxa.motivo).toBe("ninguém entrou no trimestre");
    expect(t3!.taxa).toEqual({
      valor: null,
      motivo: "trimestre ainda não começou",
    });
    expect(t4!.taxa.motivo).toBe("trimestre ainda não começou");
  });

  it("retenção de 90 dias: só quem já completou 90 dias de casa conta", () => {
    const r = calcularIndicadoresDoAno(
      entrada(2026, "2026-05-20", {
        vinculos: [
          vinculo({ admissao: "2026-01-05" }),
          vinculo({ admissao: "2026-01-10", desligamento: "2026-02-10" }),
          vinculo({ admissao: "2026-05-01" }),
        ],
      }),
    );
    expect(r.movimentacao.retencao90.valor).toBe(50);
  });
});

describe("T223 — sigilo: grupos com menos de 3 pessoas", () => {
  it("o grupo pequeno não aparece pelo nome; fica junto com outro", () => {
    const vs = [
      ...dez(5, { departamento: { id: "d1", nome: "Operações" } }),
      ...dez(2, { departamento: { id: "d2", nome: "Jurídico" } }),
      ...dez(4, { departamento: { id: "d3", nome: "Comercial" } }),
    ];
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: vs }),
    );
    const d = r.distribuicoes.departamento;
    const nomes = d.itens.map((i) => i.rotulo);
    expect(nomes).not.toContain("Jurídico");
    // Proteção do grupo menor: o menor visível (Comercial) também sai.
    expect(nomes).toEqual(["Operações"]);
    expect(d.agrupados).toMatchObject({ grupos: 2, pessoas: 6 });
  });

  it("distribuição: nenhum item visível tem menos que o mínimo", () => {
    const d = distribuir(
      [
        { id: "a", nome: "A" },
        { id: "a", nome: "A" },
        { id: "a", nome: "A" },
        { id: "b", nome: "B" },
        null,
      ],
      "Sem dado",
    );
    expect(d.itens.every((i) => i.pessoas >= MINIMO_DO_GRUPO)).toBe(true);
    expect(d.itens.map((i) => i.rotulo)).toEqual(["A"]);
    expect(d.agrupados).toMatchObject({ grupos: 1, pessoas: 1 });
    expect(d.semDado).toMatchObject({ rotulo: "Sem dado", pessoas: 1 });
    const pct =
      d.itens.reduce((s, i) => s + i.percentual, 0) +
      (d.agrupados?.percentual ?? 0) +
      (d.semDado?.percentual ?? 0);
    expect(pct).toBe(100);
  });

  it("pirâmide: célula com 1 ou 2 pessoas fica escondida (null)", () => {
    const vs = [
      ...dez(3, { nascimento: "1990-01-01", sexo: "feminino" }),
      vinculo({ nascimento: "1990-06-01", sexo: "masculino" }),
    ];
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: vs }),
    );
    const faixa = r.retrato.piramide.find((f) => f.feminino !== 0)!;
    expect(faixa.feminino).toBe(3);
    expect(faixa.masculino).toBeNull();
  });

  it("turnover por departamento: grupo pequeno junto, sem o nome", () => {
    const vs = [
      ...dez(4, { departamento: { id: "d1", nome: "Operações" } }),
      vinculo({
        departamento: { id: "d2", nome: "Jurídico" },
        desligamento: "2025-03-01",
      }),
      vinculo({ departamento: { id: "d4", nome: "TI" } }),
    ];
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: vs }),
    );
    const rotulos = r.movimentacao.porDepartamento.itens.map((i) => i.rotulo);
    expect(rotulos).toEqual(["Operações"]);
    expect(r.movimentacao.porDepartamento.agrupados?.saidas).toBe(1);
    // 2 pessoas juntas: ainda menos que o mínimo, a taxa não sai.
    expect(r.movimentacao.porDepartamento.agrupados?.turnover.valor).toBeNull();
  });
});

describe("T223 — '—' no lugar de zero", () => {
  it("idade, salário, tempo de casa: menos de 3 dados viram '—'", () => {
    const vs = [
      vinculo({ nascimento: null, salario: null }),
      vinculo({ nascimento: "1990-01-01", salario: 2000 }),
    ];
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: vs }),
    );
    expect(r.retrato.idadeMedia.valor).toBeNull();
    expect(r.retrato.idadeMedia.motivo).toContain("menos de 3");
    expect(r.remuneracao.mediana.valor).toBeNull();
    expect(r.tempoDeCasa.mediaAnos.valor).toBeNull();
  });

  it("eNPS: pesquisa com menos de 3 respostas não tem número", () => {
    const enps: PesquisaDoAno = {
      familia: "enps",
      status: "finalizada",
      respostas: 2,
      participantes: 5,
      minimo: 3,
      enps: null,
      mediaGeral: null,
    };
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: dez(5), pesquisas: [enps] }),
    );
    expect(r.pesquisas.enps.estado).toBe("sem_respostas_suficientes");
    expect(r.pesquisas.enps.resultado.valor).toBeNull();
    expect(r.pesquisas.clima.estado).toBe("nao_aplicada");
    expect(r.pesquisas.aFazer).toBe(2);
  });

  it("absenteísmo sem dia possível é '—'; com falta, conta o dia útil", () => {
    const vazio = calcularIndicadoresDoAno(entrada(2025, "2026-05-20"));
    expect(vazio.ausencias.absenteismo.valor).toBeNull();
    const v = vinculo();
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", {
        vinculos: [v],
        ausencias: [
          {
            vinculoId: v.id,
            tipo: "falta_sem_justificativa",
            status: "aprovada",
            // Sexta e sábado: só a sexta é dia útil.
            inicio: "2025-03-14",
            fim: "2025-03-15",
            diasVendidos: 0,
            periodoAquisitivoInicio: null,
          },
        ],
      }),
    );
    expect(r.ausencias.diasPerdidos).toBe(1);
    expect(r.ausencias.porMes[2]).toBe(1);
    expect(r.ausencias.absenteismo.valor).toBeGreaterThan(0);
    expect(r.ausencias.mapa.get("2025-03-14")).toBe(1);
  });
});

describe("T223 — férias, cadastro e selos", () => {
  it("as situações de férias somam as pessoas com direito", () => {
    const vs = [
      vinculo({ admissao: "2022-01-10" }),
      vinculo({ admissao: "2025-03-01" }),
      vinculo({ admissao: "2024-02-01" }),
      vinculo({ tipo: "pj" }),
    ];
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: vs }),
    );
    const f = r.ferias;
    expect(f.elegiveis).toBe(3);
    expect(f.outrosTipos).toBe(1);
    expect(f.vencidas + f.emFerias + f.aVencer + f.primeiroAno + f.emDia).toBe(
      f.elegiveis,
    );
    expect(f.vencidas).toBeGreaterThanOrEqual(1);
    expect(f.primeiroAno).toBe(1);
    expect(f.saidasProgramadas).toBeNull();
  });

  it("para completar: campos vazios com a contagem", () => {
    const vs = [
      ...dez(3),
      vinculo({ escolaridade: null, gestorColaboradorId: null }),
    ];
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: vs }),
    );
    const esc = r.cadastro.campos.find((c) => c.campo === "escolaridade")!;
    expect(esc).toMatchObject({ preenchidos: 3, total: 4 });
    expect(r.completar.find((c) => c.campo === "escolaridade")?.faltam).toBe(1);
    expect(r.completar.find((c) => c.campo === "gestor")?.faltam).toBe(4);
  });

  it("selos: remuneração aguarda fonte sem salário; pesquisas a fazer", () => {
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", { vinculos: dez(4, { salario: null }) }),
    );
    expect(r.selos.remuneracao).toEqual({ tipo: "aguardando" });
    expect(r.selos.climaESaude).toEqual({ tipo: "pesquisas", aFazer: 3 });
    expect(r.selos.movimentacao.tipo).toBe("parcial");
  });
});

describe("T223 — percentuais que fecham 100", () => {
  it("maior resto: a soma é sempre 100", () => {
    expect(percentuaisQueFecham([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentuaisQueFecham([2, 2, 3])).toEqual([29, 28, 43]);
    expect(percentuaisQueFecham([0, 0])).toEqual([0, 0]);
  });
});

describe("T247 (AJ-22) — o que o Dashboard passa a mostrar", () => {
  it("distribuição por centro de custo e por área, com o mesmo sigilo", () => {
    const cc = { id: "cc1", nome: "Administrativo" };
    const area = { id: "a1", nome: "Fiscal" };
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", {
        vinculos: [
          ...dez(3, { centroDeCusto: cc, area }),
          ...dez(1, { centroDeCusto: null, area: null }),
        ],
      }),
    );
    expect(r.distribuicoes.centroDeCusto.itens).toEqual([
      expect.objectContaining({
        id: "cc1",
        rotulo: "Administrativo",
        pessoas: 3,
      }),
    ]);
    expect(r.distribuicoes.centroDeCusto.semDado?.rotulo).toBe(
      "Sem centro de custo",
    );
    expect(r.distribuicoes.area.itens).toEqual([
      expect.objectContaining({ id: "a1", rotulo: "Fiscal", pessoas: 3 }),
    ]);
    expect(r.distribuicoes.area.semDado?.rotulo).toBe("Sem área");
  });

  it("absenteísmo de cada mês (para a variação contra o mês anterior)", () => {
    const v = vinculo();
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", {
        vinculos: [v],
        ausencias: [
          {
            vinculoId: v.id,
            tipo: "falta_sem_justificativa",
            status: "aprovada",
            inicio: "2025-03-14",
            fim: "2025-03-14",
            diasVendidos: 0,
            periodoAquisitivoInicio: null,
          },
        ],
      }),
    );
    expect(r.ausencias.absenteismoPorMes).toHaveLength(12);
    // Março de 2025 tem 21 dias úteis: 1 falta ÷ 21 dias possíveis.
    expect(r.ausencias.absenteismoPorMes[2]!.valor).toBeCloseTo(
      (1 / 21) * 100,
      1,
    );
    expect(r.ausencias.absenteismoPorMes[1]!.valor).toBe(0);
  });
});

describe("T247 (AJ-22) — salário por nível e por gênero", () => {
  it("mediana por nível só com 3 ou mais salários; mulheres e homens só com 3 de cada", () => {
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", {
        vinculos: [
          ...dez(3, { nivel: "Pleno", salario: 4000, sexo: "feminino" }),
          ...dez(3, { nivel: "Pleno", salario: 5000, sexo: "masculino" }),
          ...dez(2, { nivel: "Sênior", salario: 9000, sexo: "feminino" }),
        ],
      }),
    );
    expect(r.remuneracao.porNivel).toEqual([
      {
        rotulo: "Pleno",
        pessoas: 6,
        mediana: { valor: 4500, motivo: null },
        mulheres: { valor: 4000, motivo: null },
        homens: { valor: 5000, motivo: null },
      },
    ]);
    expect(r.remuneracao.niveisAgrupados).toBe(1);
  });

  it("gênero com menos de 3 no nível fica '—' com o motivo", () => {
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", {
        vinculos: [
          ...dez(3, { nivel: "Júnior", salario: 3000, sexo: "feminino" }),
          ...dez(1, { nivel: "Júnior", salario: 3200, sexo: "masculino" }),
        ],
      }),
    );
    expect(r.remuneracao.porNivel[0]!.homens).toEqual({
      valor: null,
      motivo: "menos de 3 homens no nível",
    });
  });
});

describe("T264 — faixa de idade do time", () => {
  const com = (nascimentos: (string | null)[]) =>
    calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", {
        vinculos: nascimentos.map((nascimento) => vinculo({ nascimento })),
      }),
    ).retrato;

  it("a menor e a maior idade no fim do período, com 3 datas ou mais", () => {
    const r = com(["1990-05-10", "2001-12-31", "1989-01-01", null]);
    expect(r.idadeMinima).toBe(24);
    expect(r.idadeMaxima).toBe(36);
  });

  it("com menos de 3 datas de nascimento, sem faixa (como a média)", () => {
    const r = com(["1990-05-10", "2001-12-31", null]);
    expect(r.idadeMedia.valor).toBeNull();
    expect(r.idadeMinima).toBeNull();
    expect(r.idadeMaxima).toBeNull();
  });
});

describe("T264 — motivo de 'Mulheres na gestão' sem número", () => {
  const motivo = (gestores: number) =>
    calcularIndicadoresDoAno(
      entrada(2026, "2026-12-17", {
        vinculos: [
          ...Array.from({ length: gestores }, (_, i) =>
            vinculo({ colaboradorId: `g${String(i)}`, sexo: null }),
          ),
          ...Array.from({ length: gestores }, (_, i) =>
            vinculo({ gestorColaboradorId: `g${String(i)}` }),
          ),
        ],
      }),
    ).gestao.mulheresNaGestao.motivo;

  it("menos de 3 gestores, ou gestores suficientes sem o gênero na ficha", () => {
    expect(motivo(1)).toBe("menos de 3 gestores");
    expect(motivo(3)).toBe("menos de 3 gestores com gênero informado");
  });
});

describe("T267 — retrato aberto na tela, com sigilo no PDF", () => {
  const time = () =>
    entrada(2025, "2026-05-20", {
      vinculos: [
        vinculo({ sexo: "masculino", nascimento: "1990-01-01" }),
        vinculo({ sexo: "masculino", nascimento: "1991-01-01" }),
        vinculo({ sexo: "masculino", nascimento: "1992-01-01" }),
        vinculo({ sexo: "feminino", nascimento: "2000-01-01" }),
        vinculo({ sexo: null, nascimento: null }),
      ],
    });

  it("na tela, cada grupo aparece com o número, mesmo com 1 pessoa", () => {
    const r = calcularIndicadoresDoAno(time(), { retratoAberto: true }).retrato;
    expect(r.sexo.agrupados).toBeNull();
    expect(
      r.sexo.itens.map((i) => [i.rotulo, i.pessoas, i.percentual]),
    ).toEqual([
      ["Mulheres", 1, 20],
      ["Homens", 3, 60],
    ]);
    expect(r.sexo.semDado).toMatchObject({ pessoas: 1, percentual: 20 });
    expect(r.geracoes.agrupados).toBeNull();
    expect(r.geracoes.itens.map((i) => i.pessoas).sort()).toEqual([1, 3]);
    expect(r.piramide.reduce((s, f) => s + (f.feminino ?? 0), 0)).toBe(1);
    expect(r.piramide.every((f) => f.feminino !== null)).toBe(true);
  });

  it("sem pedir (o PDF), o grupo com 1 pessoa continua junto e sem nome", () => {
    const r = calcularIndicadoresDoAno(time()).retrato;
    expect(r.sexo.itens.map((i) => i.rotulo)).not.toContain("Mulheres");
    expect(r.sexo.agrupados).not.toBeNull();
    expect(r.piramide.some((f) => f.feminino === null)).toBe(true);
  });

  it("aberto só no retrato: médias e níveis seguem com o mínimo de 3", () => {
    const r = calcularIndicadoresDoAno(
      entrada(2025, "2026-05-20", {
        vinculos: [vinculo({ nascimento: "1990-01-01" }), vinculo({})],
      }),
      { retratoAberto: true },
    );
    expect(r.retrato.idadeMedia.valor).toBeNull();
    expect(r.gestao.mulheresNaGestao.valor).toBeNull();
    expect(r.distribuicoes.departamento.itens).toEqual([]);
  });
});
