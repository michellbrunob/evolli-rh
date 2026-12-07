/**
 * T231 — R-18: os indicadores da vaga, calculados de uma vez a partir das
 * candidaturas e do histórico (D-26, D-27). Puro: sem banco e sem HTTP; o
 * serviço lê os dados e os testes provam cada conta. Sem IA (nenhuma nota).
 *
 * O período filtra quem se INSCREVEU nele; o que é "agora" (onde estão,
 * parados na etapa) é sempre a situação de hoje dessas pessoas.
 *
 * T232 — paridade com a referência: o aviso de poucos dados olha a vaga toda
 * (não o período), a taxa de aprovação é sobre os candidatos, o gargalo e a
 * etapa mais lenta pedem 2 passagens ou mais, "Triar agora" leva a quem
 * espera há mais tempo em Inscritos e a série diária cobre o período inteiro.
 */

const DIA_MS = 86_400_000;
/** Brasília (sem horário de verão desde 2019). */
const FUSO_MS = -3 * 3_600_000;

export type PeriodoDosIndicadores = "tudo" | "30" | "7";
export type EtapaDoFunil =
  "inscritos" | "triagem" | "entrevista" | "aprovados" | "reprovados";
type EtapaDeAvanco = Exclude<EtapaDoFunil, "reprovados">;
type EtapaEmAndamento = "inscritos" | "triagem" | "entrevista";

const ORDEM: Readonly<Record<EtapaDeAvanco, number>> = {
  inscritos: 0,
  triagem: 1,
  entrevista: 2,
  aprovados: 3,
};
const AVANCO: readonly EtapaDeAvanco[] = [
  "inscritos",
  "triagem",
  "entrevista",
  "aprovados",
];
const EM_ANDAMENTO: readonly EtapaEmAndamento[] = [
  "inscritos",
  "triagem",
  "entrevista",
];
/** T232 — o gargalo é etapa de decisão: Inscritos fica de fora. */
const ETAPAS_DE_DECISAO: readonly EtapaEmAndamento[] = [
  "triagem",
  "entrevista",
];
/** T232 — passagens mínimas para a média de uma etapa valer na comparação. */
const MIN_PASSAGENS = 2;
const EXPERIENCIAS = [
  "sem_experiencia",
  "ate_2_anos",
  "de_3_a_5_anos",
  "mais_de_5_anos",
] as const;

export interface EventoParaIndicador {
  readonly tipo: string;
  readonly etapaDe: EtapaDoFunil | null;
  readonly etapaPara: EtapaDoFunil | null;
  readonly criadoEm: Date;
}

export interface CandidaturaParaIndicador {
  readonly id: string;
  readonly nome: string;
  readonly sobrenome: string | null;
  readonly criadoEm: Date;
  readonly etapa: EtapaDoFunil;
  readonly etapaDesde: Date;
  readonly experiencia: string | null;
  readonly reprovadaEm: Date | null;
  readonly etapaAntesDaReprovacao: EtapaDoFunil | null;
  readonly motivoNome: string | null;
  readonly comentarioReprovacao: string | null;
  readonly colaboradorId: string | null;
  /** O histórico, em qualquer ordem. */
  readonly eventos: readonly EventoParaIndicador[];
}

export interface VagaFechadaParaIndicador {
  readonly area: string | null;
  readonly publicadaEm: Date | null;
  readonly primeiraContratacaoEm: Date | null;
}

export interface EntradaDosIndicadores {
  readonly vaga: {
    readonly situacao: "rascunho" | "publicada" | "encerrada";
    readonly area: string | null;
    readonly publicadaEm: Date | null;
    readonly encerradaEm: Date | null;
    readonly metaDias: number | null;
  };
  readonly candidaturas: readonly CandidaturaParaIndicador[];
  /** Candidaturas reprovadas cujo e-mail de retorno entrou na fila. */
  readonly avisadosDaReprovacao: ReadonlySet<string>;
  /** As outras vagas da empresa (o filtro dos 12 meses é feito aqui). */
  readonly outrasVagas: readonly VagaFechadaParaIndicador[];
  readonly periodo: PeriodoDosIndicadores;
  readonly agora: Date;
}

export interface FaixasDeParado {
  ate2: number;
  de3a5: number;
  de6a10: number;
  mais10: number;
}

export interface Indicadores {
  readonly periodo: PeriodoDosIndicadores;
  /** T232 — menos de 3 candidatos na vaga (em qualquer período). */
  readonly poucos: boolean;
  readonly total: number;
  readonly ultimos7: number;
  readonly serie14: readonly { dia: string; total: number }[];
  /** T232 — as candidaturas dia a dia, do início do período até hoje. */
  readonly porDia: readonly { dia: string; total: number }[];
  readonly emAndamento: number;
  readonly semTriagem: number;
  /** T232 — quem está em Inscritos há mais tempo ("Triar agora"). */
  readonly paraTriar: { total: number; id: string; dias: number } | null;
  readonly aprovados: number;
  /** T232 — percentual inteiro dos candidatos aprovados (nulo sem candidato). */
  readonly taxaAprovacao: number | null;
  /** Dias (uma casa), ou nulo sem decisão. */
  readonly tempoAteDecidir: number | null;
  readonly gargalo: { etapa: EtapaEmAndamento; dias: number } | null;
  readonly melhorDia: { dia: string; total: number } | null;
  readonly diasSemCandidatura: number;
  readonly funil: readonly {
    etapa: EtapaDeAvanco;
    chegaram: number;
    /** % dos que chegaram que seguiram para a próxima (nulo na última). */
    seguiram: number | null;
    diasMedios: number | null;
    /** T232 — a etapa mais lenta (com 2 passagens ou mais, comparada a outra). */
    maisLenta: boolean;
  }[];
  readonly ondeEstao: Readonly<Record<EtapaDoFunil, number>>;
  readonly tempoAberta: {
    dias: number | null;
    mediaEmpresa: number | null;
    mediaArea: number | null;
    maisRapida: number | null;
  };
  readonly meta: { metaDias: number; restantes: number } | null;
  readonly experiencia: Readonly<Record<string, number>>;
  readonly parados: Readonly<Record<EtapaEmAndamento, FaixasDeParado>>;
  readonly esperando: readonly {
    id: string;
    nome: string;
    etapa: EtapaEmAndamento;
    dias: number;
  }[];
  readonly reprovacoes: {
    total: number;
    porMotivo: readonly { nome: string; total: number }[];
    porEtapa: Readonly<Record<EtapaDeAvanco, number>>;
    retornoPorEmail: number | null;
    lista: readonly {
      id: string;
      nome: string;
      motivo: string | null;
      comentario: string | null;
      etapa: EtapaDoFunil | null;
      data: Date;
    }[];
  };
}

export function periodoValido(bruto: unknown): PeriodoDosIndicadores {
  return bruto === "30" || bruto === "7" ? bruto : "tudo";
}

export function inicioDoPeriodo(
  periodo: PeriodoDosIndicadores,
  agora: Date,
): Date | null {
  if (periodo === "tudo") return null;
  return new Date(agora.getTime() - Number(periodo) * DIA_MS);
}

/** O dia civil em Brasília (`AAAA-MM-DD`). */
export function diaDeNegocio(d: Date): string {
  return new Date(d.getTime() + FUSO_MS).toISOString().slice(0, 10);
}

const diasEntre = (de: Date, ate: Date) =>
  Math.max(0, (ate.getTime() - de.getTime()) / DIA_MS);
const umaCasa = (n: number) => Math.round(n * 10) / 10;
const media = (l: readonly number[]) =>
  l.length === 0 ? null : l.reduce((a, b) => a + b, 0) / l.length;
const pct = (parte: number, todo: number) =>
  todo === 0 ? null : Math.round((parte / todo) * 100);
const nomeDe = (c: CandidaturaParaIndicador) =>
  [c.nome, c.sobrenome ?? ""].join(" ").trim();

/** A etapa de avanço mais adiante que a pessoa alcançou. */
function alcance(c: CandidaturaParaIndicador): number {
  let max = 0;
  const considerar = (e: EtapaDoFunil | null) => {
    if (e && e !== "reprovados") max = Math.max(max, ORDEM[e]);
  };
  considerar(c.etapa);
  considerar(c.etapaAntesDaReprovacao);
  for (const ev of c.eventos) {
    considerar(ev.etapaDe);
    considerar(ev.etapaPara);
  }
  return max;
}

/** O momento da decisão (aprovação ou reprovação), se houve. */
function momentoDaDecisao(c: CandidaturaParaIndicador): Date | null {
  if (c.etapa === "reprovados") return c.reprovadaEm ?? c.etapaDesde;
  if (c.etapa !== "aprovados") return null;
  const paraAprovados = c.eventos
    .filter((e) => e.etapaPara === "aprovados")
    .sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime())[0];
  return paraAprovados?.criadoEm ?? c.etapaDesde;
}

/**
 * As passagens pelas etapas: começa em Inscritos na inscrição; cada mudança
 * de etapa fecha a anterior; a atual vai até agora.
 */
function permanencias(
  c: CandidaturaParaIndicador,
  agora: Date,
): { etapa: EtapaDoFunil; dias: number }[] {
  const mudancas = c.eventos
    .filter((e) => e.etapaPara !== null && e.tipo !== "inscricao")
    .sort((a, b) => a.criadoEm.getTime() - b.criadoEm.getTime());
  const saida: { etapa: EtapaDoFunil; dias: number }[] = [];
  let etapa: EtapaDoFunil = "inscritos";
  let desde = c.criadoEm;
  for (const m of mudancas) {
    saida.push({ etapa, dias: diasEntre(desde, m.criadoEm) });
    etapa = m.etapaPara!;
    desde = m.criadoEm;
  }
  saida.push({ etapa: c.etapa, dias: diasEntre(desde, agora) });
  return saida;
}

function faixas(): FaixasDeParado {
  return { ate2: 0, de3a5: 0, de6a10: 0, mais10: 0 };
}

export function calcularIndicadores(e: EntradaDosIndicadores): Indicadores {
  const agora = e.agora;
  const inicio = inicioDoPeriodo(e.periodo, agora);
  const cands = e.candidaturas.filter(
    (c) => inicio === null || c.criadoEm.getTime() >= inicio.getTime(),
  );
  const total = cands.length;

  // ------------------------------------------------------------ atração
  const porDia = new Map<string, number>();
  for (const c of cands) {
    const d = diaDeNegocio(c.criadoEm);
    porDia.set(d, (porDia.get(d) ?? 0) + 1);
  }
  const hoje = diaDeNegocio(agora);
  const serie14 = Array.from({ length: 14 }, (_, i) => {
    const dia = diaDeNegocio(new Date(agora.getTime() - (13 - i) * DIA_MS));
    return { dia, total: porDia.get(dia) ?? 0 };
  });
  const ultimos7 = cands.filter(
    (c) => agora.getTime() - c.criadoEm.getTime() <= 7 * DIA_MS,
  ).length;
  let melhorDia: { dia: string; total: number } | null = null;
  for (const [dia, n] of porDia) {
    if (
      !melhorDia ||
      n > melhorDia.total ||
      (n === melhorDia.total && dia > melhorDia.dia)
    ) {
      melhorDia = { dia, total: n };
    }
  }
  const abertura =
    inicio && e.vaga.publicadaEm && inicio > e.vaga.publicadaEm
      ? inicio
      : (e.vaga.publicadaEm ?? inicio);
  const fimDaContagem = e.vaga.encerradaEm ?? agora;
  let diasSemCandidatura = 0;
  const serieDoPeriodo: { dia: string; total: number }[] = [];
  if (abertura) {
    const fim = diaDeNegocio(fimDaContagem);
    const ultimo = fim < hoje ? fim : hoje;
    let t = Date.parse(`${diaDeNegocio(abertura)}T12:00:00Z`);
    for (let dia = diaDeNegocio(new Date(t)); dia <= ultimo;) {
      if (!porDia.has(dia)) diasSemCandidatura += 1;
      serieDoPeriodo.push({ dia, total: porDia.get(dia) ?? 0 });
      t += DIA_MS;
      dia = new Date(t).toISOString().slice(0, 10);
    }
  }

  // ---------------------------------------------------- etapas de agora
  const ondeEstao = {
    inscritos: 0,
    triagem: 0,
    entrevista: 0,
    aprovados: 0,
    reprovados: 0,
  } as Record<EtapaDoFunil, number>;
  for (const c of cands) ondeEstao[c.etapa] += 1;
  const emAndamento =
    ondeEstao.inscritos + ondeEstao.triagem + ondeEstao.entrevista;

  // ------------------------------------------------------------ decisão
  const aprovados = ondeEstao.aprovados;
  const tempos: number[] = [];
  for (const c of cands) {
    const m = momentoDaDecisao(c);
    if (m) tempos.push(diasEntre(c.criadoEm, m));
  }
  const mediaDecisao = media(tempos);

  // --------------------------------------------------------------- funil
  const alcances = cands.map(alcance);
  const estadias = new Map<EtapaDoFunil, number[]>();
  for (const c of cands) {
    for (const p of permanencias(c, agora)) {
      estadias.set(p.etapa, [...(estadias.get(p.etapa) ?? []), p.dias]);
    }
  }
  const funil = AVANCO.map((etapa, i) => {
    const chegaram = alcances.filter((a) => a >= ORDEM[etapa]).length;
    const proxima = AVANCO[i + 1];
    const seguiram = proxima
      ? pct(alcances.filter((a) => a >= ORDEM[proxima]).length, chegaram)
      : null;
    const m = media(estadias.get(etapa) ?? []);
    return {
      etapa,
      chegaram,
      seguiram,
      diasMedios: m === null ? null : m,
      maisLenta: false,
    };
  });
  // T232 — com 1 passagem só, a média não diz nada: a comparação pede 2 ou
  // mais. A "etapa mais lenta" do funil só aparece se houver outra para
  // comparar; o gargalo é de decisão (Triagem ou Entrevista, nunca Inscritos).
  const passagens = (etapa: EtapaDoFunil) => (estadias.get(etapa) ?? []).length;
  const comparaveis = funil.filter(
    (f) =>
      f.etapa !== "aprovados" &&
      f.diasMedios !== null &&
      passagens(f.etapa) >= MIN_PASSAGENS,
  );
  if (comparaveis.length > 1) {
    const lenta = comparaveis.reduce((a, b) =>
      (b.diasMedios ?? 0) > (a.diasMedios ?? 0) ? b : a,
    );
    lenta.maisLenta = true;
  }
  let gargalo: { etapa: EtapaEmAndamento; dias: number } | null = null;
  for (const etapa of ETAPAS_DE_DECISAO) {
    const m = media(estadias.get(etapa) ?? []);
    if (
      m !== null &&
      passagens(etapa) >= MIN_PASSAGENS &&
      (!gargalo || m > gargalo.dias)
    ) {
      gargalo = { etapa, dias: m };
    }
  }
  if (gargalo) gargalo = { ...gargalo, dias: umaCasa(gargalo.dias) };

  // -------------------------------------------------- tempo de vaga aberta
  const diasAberta = e.vaga.publicadaEm
    ? Math.floor(diasEntre(e.vaga.publicadaEm, e.vaga.encerradaEm ?? agora))
    : null;
  const umAnoAtras = agora.getTime() - 365 * DIA_MS;
  const fechadas = e.outrasVagas.filter(
    (v) =>
      v.publicadaEm &&
      v.primeiraContratacaoEm &&
      v.primeiraContratacaoEm.getTime() >= umAnoAtras,
  );
  const duracao = (v: VagaFechadaParaIndicador) =>
    Math.floor(diasEntre(v.publicadaEm!, v.primeiraContratacaoEm!));
  const todas = fechadas.map(duracao);
  const daArea = fechadas.filter((v) => v.area === e.vaga.area).map(duracao);
  const mediaEmpresa = media(todas);
  const mediaArea = media(daArea);
  const meta =
    e.vaga.situacao === "publicada" &&
    e.vaga.metaDias !== null &&
    diasAberta !== null
      ? { metaDias: e.vaga.metaDias, restantes: e.vaga.metaDias - diasAberta }
      : null;

  // ---------------------------------------------------------------- perfil
  const experiencia: Record<string, number> = { nao_informada: 0 };
  for (const x of EXPERIENCIAS) experiencia[x] = 0;
  for (const c of cands) {
    const chave =
      c.experiencia &&
      (EXPERIENCIAS as readonly string[]).includes(c.experiencia)
        ? c.experiencia
        : "nao_informada";
    experiencia[chave] = (experiencia[chave] ?? 0) + 1;
  }

  // --------------------------------------------------------- tempo parado
  const parados = {
    inscritos: faixas(),
    triagem: faixas(),
    entrevista: faixas(),
  };
  const esperando: {
    id: string;
    nome: string;
    etapa: EtapaEmAndamento;
    dias: number;
  }[] = [];
  for (const c of cands) {
    if (!(EM_ANDAMENTO as readonly string[]).includes(c.etapa)) continue;
    const etapa = c.etapa as EtapaEmAndamento;
    const dias = Math.floor(diasEntre(c.etapaDesde, agora));
    const f = parados[etapa];
    if (dias <= 2) f.ate2 += 1;
    else if (dias <= 5) f.de3a5 += 1;
    else if (dias <= 10) f.de6a10 += 1;
    else f.mais10 += 1;
    esperando.push({ id: c.id, nome: nomeDe(c), etapa, dias });
  }
  esperando.sort((a, b) => b.dias - a.dias);
  // T232 — "Triar agora" abre quem está em Inscritos há mais tempo.
  const naInscricao = cands
    .filter((c) => c.etapa === "inscritos")
    .sort((a, b) => a.etapaDesde.getTime() - b.etapaDesde.getTime());
  const maisAntigo = naInscricao[0];
  const paraTriar = maisAntigo
    ? {
        total: naInscricao.length,
        id: maisAntigo.id,
        dias: Math.floor(diasEntre(maisAntigo.etapaDesde, agora)),
      }
    : null;

  // ---------------------------------------------------------- reprovações
  const reprovadas = cands.filter((c) => c.etapa === "reprovados");
  const motivos = new Map<string, number>();
  const porEtapa = { inscritos: 0, triagem: 0, entrevista: 0, aprovados: 0 };
  for (const c of reprovadas) {
    const nome = c.motivoNome ?? "Sem motivo";
    motivos.set(nome, (motivos.get(nome) ?? 0) + 1);
    const antes = c.etapaAntesDaReprovacao;
    if (antes && antes !== "reprovados") porEtapa[antes] += 1;
  }
  const lista = reprovadas
    .map((c) => ({
      id: c.id,
      nome: nomeDe(c),
      motivo: c.motivoNome,
      comentario: c.comentarioReprovacao,
      etapa: c.etapaAntesDaReprovacao,
      data: c.reprovadaEm ?? c.etapaDesde,
    }))
    .sort((a, b) => b.data.getTime() - a.data.getTime());

  return {
    periodo: e.periodo,
    poucos: e.candidaturas.length < 3,
    total,
    ultimos7,
    serie14,
    porDia: serieDoPeriodo,
    emAndamento,
    semTriagem: ondeEstao.inscritos,
    paraTriar,
    aprovados,
    taxaAprovacao: pct(aprovados, total),
    tempoAteDecidir: mediaDecisao === null ? null : umaCasa(mediaDecisao),
    gargalo,
    melhorDia,
    diasSemCandidatura,
    funil,
    ondeEstao,
    tempoAberta: {
      dias: diasAberta,
      mediaEmpresa: mediaEmpresa === null ? null : Math.round(mediaEmpresa),
      mediaArea: mediaArea === null ? null : Math.round(mediaArea),
      maisRapida: todas.length === 0 ? null : Math.min(...todas),
    },
    meta,
    experiencia,
    parados,
    esperando: esperando.slice(0, 5),
    reprovacoes: {
      total: reprovadas.length,
      porMotivo: [...motivos]
        .map(([nome, n]) => ({ nome, total: n }))
        .sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome)),
      porEtapa,
      retornoPorEmail: pct(
        reprovadas.filter((c) => e.avisadosDaReprovacao.has(c.id)).length,
        reprovadas.length,
      ),
      lista,
    },
  };
}
