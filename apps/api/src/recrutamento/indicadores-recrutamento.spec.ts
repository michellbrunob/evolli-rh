import {
  calcularIndicadores,
  diaDeNegocio,
  inicioDoPeriodo,
  periodoValido,
  type CandidaturaParaIndicador,
  type EntradaDosIndicadores,
} from "./indicadores-recrutamento";

const DIA = 86_400_000;
const AGORA = new Date("2026-12-05T15:00:00.000Z");
const antes = (dias: number, horas = 0) =>
  new Date(AGORA.getTime() - dias * DIA - horas * 3_600_000);

let seq = 0;
function cand(
  p: Partial<CandidaturaParaIndicador> = {},
): CandidaturaParaIndicador {
  seq += 1;
  return {
    id: `c${seq}`,
    nome: `Pessoa ${seq}`,
    sobrenome: null,
    criadoEm: antes(10),
    etapa: "inscritos",
    etapaDesde: antes(10),
    experiencia: null,
    reprovadaEm: null,
    etapaAntesDaReprovacao: null,
    motivoNome: null,
    comentarioReprovacao: null,
    colaboradorId: null,
    eventos: [],
    ...p,
  };
}

function entrada(
  candidaturas: CandidaturaParaIndicador[],
  extra: Partial<EntradaDosIndicadores> = {},
): EntradaDosIndicadores {
  return {
    vaga: {
      situacao: "publicada",
      area: "rh",
      publicadaEm: antes(20),
      encerradaEm: null,
      metaDias: null,
    },
    candidaturas,
    avisadosDaReprovacao: new Set(),
    outrasVagas: [],
    periodo: "tudo",
    agora: AGORA,
    ...extra,
  };
}

describe("período e dia de negócio (D-26)", () => {
  it("aceita só tudo, 30 e 7; o resto vira tudo", () => {
    expect(periodoValido("30")).toBe("30");
    expect(periodoValido("7")).toBe("7");
    expect(periodoValido("15")).toBe("tudo");
    expect(periodoValido(undefined)).toBe("tudo");
  });

  it("início do período: 30 e 7 dias antes de agora; tudo, sem limite", () => {
    expect(inicioDoPeriodo("tudo", AGORA)).toBeNull();
    expect(inicioDoPeriodo("30", AGORA)?.getTime()).toBe(
      AGORA.getTime() - 30 * DIA,
    );
    expect(inicioDoPeriodo("7", AGORA)?.getTime()).toBe(
      AGORA.getTime() - 7 * DIA,
    );
  });

  it("o dia é o de Brasília (UTC-3), não o UTC", () => {
    expect(diaDeNegocio(new Date("2026-12-05T02:00:00.000Z"))).toBe(
      "2026-12-04",
    );
    expect(diaDeNegocio(new Date("2026-12-05T03:00:00.000Z"))).toBe(
      "2026-12-05",
    );
  });
});

describe("calcularIndicadores — cartões do topo (R-18)", () => {
  it("menos de 3 candidatos na vaga (qualquer período): poucos", () => {
    const r = calcularIndicadores(entrada([cand(), cand()]));
    expect(r.poucos).toBe(true);
    expect(r.total).toBe(2);
    expect(calcularIndicadores(entrada([cand(), cand(), cand()])).poucos).toBe(
      false,
    );
    // T232 — o aviso olha a vaga toda: com 3 na vaga e 1 nos últimos 7
    // dias, não é "poucos" (o período só filtra os gráficos).
    const lista = [
      cand({ criadoEm: antes(40) }),
      cand({ criadoEm: antes(20) }),
      cand({ criadoEm: antes(3) }),
    ];
    const r7 = calcularIndicadores(entrada(lista, { periodo: "7" }));
    expect(r7.total).toBe(1);
    expect(r7.poucos).toBe(false);
  });

  it("o período filtra pela data de inscrição", () => {
    const lista = [
      cand({ criadoEm: antes(40) }),
      cand({ criadoEm: antes(20) }),
      cand({ criadoEm: antes(3) }),
    ];
    expect(calcularIndicadores(entrada(lista)).total).toBe(3);
    expect(calcularIndicadores(entrada(lista, { periodo: "30" })).total).toBe(
      2,
    );
    expect(calcularIndicadores(entrada(lista, { periodo: "7" })).total).toBe(1);
  });

  it("últimos 7 dias e a série de 14 dias", () => {
    const lista = [
      cand({ criadoEm: antes(0, 1) }),
      cand({ criadoEm: antes(0, 2) }),
      cand({ criadoEm: antes(6) }),
      cand({ criadoEm: antes(8) }),
      cand({ criadoEm: antes(30) }),
    ];
    const r = calcularIndicadores(entrada(lista));
    expect(r.ultimos7).toBe(3);
    expect(r.serie14).toHaveLength(14);
    expect(r.serie14[13]).toEqual({ dia: "2026-12-05", total: 2 });
    expect(r.serie14[0]!.dia).toBe("2026-11-22");
    expect(r.serie14.reduce((s, d) => s + d.total, 0)).toBe(4);
  });

  it("em andamento e sem triagem", () => {
    const r = calcularIndicadores(
      entrada([
        cand({ etapa: "inscritos" }),
        cand({ etapa: "inscritos" }),
        cand({ etapa: "triagem" }),
        cand({ etapa: "entrevista" }),
        cand({ etapa: "aprovados" }),
        cand({ etapa: "reprovados", reprovadaEm: antes(1) }),
      ]),
    );
    expect(r.emAndamento).toBe(4);
    expect(r.semTriagem).toBe(2);
  });

  it("taxa de aprovação = aprovados ÷ candidatos (sem candidatos: nula)", () => {
    expect(calcularIndicadores(entrada([])).taxaAprovacao).toBeNull();
    expect(calcularIndicadores(entrada([cand(), cand()])).taxaAprovacao).toBe(
      0,
    );
    const r = calcularIndicadores(
      entrada([
        cand({ etapa: "aprovados" }),
        cand({ etapa: "reprovados", reprovadaEm: antes(1) }),
        cand({ etapa: "reprovados", reprovadaEm: antes(1) }),
        cand({ etapa: "reprovados", reprovadaEm: antes(1) }),
        cand({ etapa: "triagem" }),
      ]),
    );
    expect(r.taxaAprovacao).toBe(20);
    expect(r.aprovados).toBe(1);
  });

  it("para triar: quantos em Inscritos e o que espera há mais tempo na etapa", () => {
    expect(
      calcularIndicadores(entrada([cand({ etapa: "triagem" })])).paraTriar,
    ).toBeNull();
    const velho = cand({ etapa: "inscritos", etapaDesde: antes(6) });
    const r = calcularIndicadores(
      entrada([
        cand({ etapa: "inscritos", etapaDesde: antes(2) }),
        velho,
        cand({ etapa: "triagem", etapaDesde: antes(20) }),
      ]),
    );
    expect(r.paraTriar).toEqual({ total: 2, id: velho.id, dias: 6 });
  });

  it("tempo até decidir: média em dias entre a inscrição e a decisão", () => {
    const r = calcularIndicadores(
      entrada([
        cand({
          criadoEm: antes(10),
          etapa: "reprovados",
          reprovadaEm: antes(6),
        }),
        cand({
          criadoEm: antes(10),
          etapa: "aprovados",
          eventos: [
            {
              tipo: "mudanca_etapa",
              etapaDe: "entrevista",
              etapaPara: "aprovados",
              criadoEm: antes(2),
            },
          ],
        }),
        cand({ criadoEm: antes(10) }),
      ]),
    );
    expect(r.tempoAteDecidir).toBe(6);
  });
});

describe("funil e gargalo", () => {
  it("quantos chegaram a cada etapa (o histórico e a etapa antes da reprovação contam)", () => {
    const r = calcularIndicadores(
      entrada([
        cand({ etapa: "inscritos" }),
        cand({ etapa: "triagem" }),
        cand({
          etapa: "reprovados",
          reprovadaEm: antes(1),
          etapaAntesDaReprovacao: "entrevista",
        }),
        cand({ etapa: "aprovados" }),
      ]),
    );
    const chegaram = Object.fromEntries(
      r.funil.map((f) => [f.etapa, f.chegaram]),
    );
    expect(chegaram).toEqual({
      inscritos: 4,
      triagem: 3,
      entrevista: 2,
      aprovados: 1,
    });
    expect(r.funil[0]!.seguiram).toBe(75);
    expect(r.funil[2]!.seguiram).toBe(50);
    expect(r.funil[3]!.seguiram).toBeNull();
    expect(r.ondeEstao).toMatchObject({
      inscritos: 1,
      triagem: 1,
      reprovados: 1,
      aprovados: 1,
    });
  });

  it("tempo médio na etapa e gargalo pela maior média", () => {
    const r = calcularIndicadores(
      entrada([
        cand({
          criadoEm: antes(10),
          etapa: "entrevista",
          etapaDesde: antes(2),
          eventos: [
            {
              tipo: "mudanca_etapa",
              etapaDe: "inscritos",
              etapaPara: "triagem",
              criadoEm: antes(9),
            },
            {
              tipo: "mudanca_etapa",
              etapaDe: "triagem",
              etapaPara: "entrevista",
              criadoEm: antes(2),
            },
          ],
        }),
        cand({ criadoEm: antes(3), etapa: "inscritos", etapaDesde: antes(3) }),
        cand({ criadoEm: antes(1), etapa: "inscritos", etapaDesde: antes(1) }),
      ]),
    );
    const media = Object.fromEntries(
      r.funil.map((f) => [f.etapa, f.diasMedios]),
    );
    expect(media.inscritos).toBeCloseTo((1 + 3 + 1) / 3, 5);
    expect(media.triagem).toBe(7);
    expect(media.entrevista).toBe(2);
    // Só uma passagem por Triagem: pouco para apontar gargalo.
    expect(r.gargalo).toBeNull();
    // Inscritos tem 3 passagens, mas é a única etapa com 2 ou mais: sem
    // "etapa mais lenta" para comparar.
    expect(r.funil.some((f) => f.maisLenta)).toBe(false);
  });

  it("gargalo: Triagem ou Entrevista com 2 passagens ou mais; Inscritos não conta", () => {
    const passou = (dias: number) =>
      cand({
        criadoEm: antes(30),
        etapa: "entrevista",
        etapaDesde: antes(30 - 1 - dias),
        eventos: [
          {
            tipo: "mudanca_etapa",
            etapaDe: "inscritos",
            etapaPara: "triagem",
            criadoEm: antes(29),
          },
          {
            tipo: "mudanca_etapa",
            etapaDe: "triagem",
            etapaPara: "entrevista",
            criadoEm: antes(29 - dias),
          },
        ],
      });
    // Triagem: 4 e 6 dias (média 5); Entrevista: as duas ainda nela.
    const r = calcularIndicadores(entrada([passou(4), passou(6)]));
    expect(r.gargalo?.etapa).toBe("entrevista");
    const triagem = r.funil.find((f) => f.etapa === "triagem")!;
    expect(triagem.diasMedios).toBe(5);
    // Inscritos (1 dia cada) nunca é o gargalo, mesmo se fosse a mais lenta.
    const lentoNaInscricao = calcularIndicadores(
      entrada([
        cand({ criadoEm: antes(60), etapaDesde: antes(60) }),
        cand({ criadoEm: antes(60), etapaDesde: antes(60) }),
        passou(4),
        passou(6),
      ]),
    );
    expect(lentoNaInscricao.gargalo?.etapa).not.toBe("inscritos");
    // A etapa mais lenta do funil pode ser Inscritos.
    expect(lentoNaInscricao.funil.find((f) => f.maisLenta)?.etapa).toBe(
      "inscritos",
    );
  });

  it("sem candidato, sem gargalo", () => {
    expect(calcularIndicadores(entrada([])).gargalo).toBeNull();
  });
});

describe("atração, tempo de vaga aberta e meta", () => {
  it("melhor dia e dias sem candidatura desde a abertura", () => {
    const r = calcularIndicadores(
      entrada(
        [
          cand({ criadoEm: antes(1) }),
          cand({ criadoEm: antes(1, 1) }),
          cand({ criadoEm: antes(3) }),
        ],
        {
          vaga: {
            situacao: "publicada",
            area: "rh",
            publicadaEm: antes(4),
            encerradaEm: null,
            metaDias: null,
          },
        },
      ),
    );
    expect(r.melhorDia).toEqual({ dia: "2026-12-04", total: 2 });
    // 5 dias (de 01/12 a 05/12), 2 com candidatura.
    expect(r.diasSemCandidatura).toBe(3);
    // T232 — a série do período inteiro, dia a dia, para o gráfico.
    expect(r.porDia).toEqual([
      { dia: "2026-12-01", total: 0 },
      { dia: "2026-12-02", total: 1 },
      { dia: "2026-12-03", total: 0 },
      { dia: "2026-12-04", total: 2 },
      { dia: "2026-12-05", total: 0 },
    ]);
  });

  it("tempo de vaga aberta comparado às vagas fechadas com contratação nos últimos 12 meses", () => {
    const r = calcularIndicadores(
      entrada([], {
        outrasVagas: [
          {
            area: "rh",
            publicadaEm: antes(100),
            primeiraContratacaoEm: antes(90),
          },
          {
            area: "ti",
            publicadaEm: antes(60),
            primeiraContratacaoEm: antes(30),
          },
          {
            area: "rh",
            publicadaEm: antes(500),
            primeiraContratacaoEm: antes(400),
          },
        ],
      }),
    );
    expect(r.tempoAberta.dias).toBe(20);
    expect(r.tempoAberta.mediaEmpresa).toBe(20);
    expect(r.tempoAberta.mediaArea).toBe(10);
    expect(r.tempoAberta.maisRapida).toBe(10);
  });

  it("meta: dias restantes (negativo = atraso); encerrada não conta", () => {
    const base = entrada([]);
    const r = calcularIndicadores({
      ...base,
      vaga: { ...base.vaga, metaDias: 30 },
    });
    expect(r.meta).toEqual({ metaDias: 30, restantes: 10 });
    const atrasada = calcularIndicadores({
      ...base,
      vaga: { ...base.vaga, metaDias: 15 },
    });
    expect(atrasada.meta?.restantes).toBe(-5);
    const encerrada = calcularIndicadores({
      ...base,
      vaga: {
        ...base.vaga,
        metaDias: 15,
        situacao: "encerrada",
        encerradaEm: antes(5),
      },
    });
    expect(encerrada.meta).toBeNull();
    expect(encerrada.tempoAberta.dias).toBe(15);
  });
});

describe("perfil, tempo parado e reprovações", () => {
  it("experiência dos candidatos, com 'não informada'", () => {
    const r = calcularIndicadores(
      entrada([
        cand({ experiencia: "ate_2_anos" }),
        cand({ experiencia: "ate_2_anos" }),
        cand({ experiencia: null }),
      ]),
    );
    expect(r.experiencia.ate_2_anos).toBe(2);
    expect(r.experiencia.nao_informada).toBe(1);
    expect(r.experiencia.mais_de_5_anos).toBe(0);
  });

  it("tempo parado: faixas por etapa em andamento e quem espera há mais tempo", () => {
    const r = calcularIndicadores(
      entrada([
        cand({ etapa: "inscritos", etapaDesde: antes(1) }),
        cand({ etapa: "inscritos", etapaDesde: antes(4) }),
        cand({ etapa: "triagem", etapaDesde: antes(8) }),
        cand({ etapa: "entrevista", etapaDesde: antes(12), nome: "Ana" }),
        cand({ etapa: "aprovados", etapaDesde: antes(30) }),
      ]),
    );
    expect(r.parados.inscritos).toEqual({
      ate2: 1,
      de3a5: 1,
      de6a10: 0,
      mais10: 0,
    });
    expect(r.parados.triagem.de6a10).toBe(1);
    expect(r.parados.entrevista.mais10).toBe(1);
    expect(r.esperando[0]).toMatchObject({
      nome: "Ana",
      etapa: "entrevista",
      dias: 12,
    });
    expect(r.esperando).toHaveLength(4);
  });

  it("tempo parado: 2, 5 e 10 dias ficam na faixa de baixo", () => {
    const r = calcularIndicadores(
      entrada([
        cand({ etapa: "triagem", etapaDesde: antes(2) }),
        cand({ etapa: "triagem", etapaDesde: antes(5) }),
        cand({ etapa: "triagem", etapaDesde: antes(10) }),
      ]),
    );
    expect(r.parados.triagem).toEqual({
      ate2: 1,
      de3a5: 1,
      de6a10: 1,
      mais10: 0,
    });
  });

  it("reprovações: motivos, etapa em que reprovam, retorno por e-mail e a lista", () => {
    const a = cand({
      etapa: "reprovados",
      reprovadaEm: antes(2),
      etapaAntesDaReprovacao: "triagem",
      motivoNome: "Falta de experiência mínima",
    });
    const b = cand({
      etapa: "reprovados",
      reprovadaEm: antes(1),
      etapaAntesDaReprovacao: "triagem",
      motivoNome: "Falta de experiência mínima",
      comentarioReprovacao: "Comentário",
    });
    const c = cand({
      etapa: "reprovados",
      reprovadaEm: antes(3),
      etapaAntesDaReprovacao: "entrevista",
      motivoNome: "Outro candidato selecionado",
    });
    const r = calcularIndicadores(
      entrada([a, b, c, cand()], {
        avisadosDaReprovacao: new Set([a.id]),
      }),
    );
    expect(r.reprovacoes.total).toBe(3);
    expect(r.reprovacoes.porMotivo[0]).toEqual({
      nome: "Falta de experiência mínima",
      total: 2,
    });
    expect(r.reprovacoes.porEtapa).toEqual({
      inscritos: 0,
      triagem: 2,
      entrevista: 1,
      aprovados: 0,
    });
    expect(r.reprovacoes.retornoPorEmail).toBe(33);
    expect(r.reprovacoes.lista.map((l) => l.id)).toEqual([b.id, a.id, c.id]);
    expect(r.reprovacoes.lista[0]!.comentario).toBe("Comentário");
  });
});
