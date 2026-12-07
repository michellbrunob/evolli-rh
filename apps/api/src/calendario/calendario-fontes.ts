import type { Prisma, TipoAusencia, TipoVinculo } from "@prisma/client";
import {
  dataDoDia,
  diaDe,
  direitoDoTipo,
  periodosAquisitivos,
  regraDeFeriasDoTipo,
  STATUS_QUE_OCUPAM,
  type AusenciaDoSaldo,
  type Dia,
  type ReinicioDoSaldo,
} from "../pessoas/ausencias/calculo-ausencias";
import { semDesativacaoVigente } from "../pessoas/colaborador/desativacao";
import { escolherVinculoPrincipal } from "../pessoas/colaborador/vinculo-principal";
import {
  chaveDoPrazo,
  prazosDoVinculo,
  situacaoDoPrazo,
  type Janela,
  type PrazoCalculado,
  type SituacaoDoPrazo,
  type TipoDePrazo,
} from "./regras-prazos";

type Db = Prisma.TransactionClient;

export const SEM_DEPARTAMENTO = "Sem departamento";

/** Quem tem vínculo ATIVO na empresa (e não está desativado), com a lotação. */
export interface PessoaAtiva {
  readonly colaboradorId: string;
  readonly vinculoId: string;
  readonly nome: string;
  readonly tipo: TipoVinculo;
  readonly admissao: Dia;
  readonly desligamento: Dia | null;
  readonly cargo: string | null;
  readonly departamento: string | null;
}

/**
 * T234 — as pessoas ativas da empresa: o vínculo principal ativo, sem
 * desativação vigente, com cargo e departamento da lotação vigente.
 */
export async function pessoasAtivas(
  db: Db,
  empresaId: string,
): Promise<PessoaAtiva[]> {
  const vinculos = await db.vinculoFuncional.findMany({
    where: { empresaId, colaborador: semDesativacaoVigente(empresaId) },
    select: {
      id: true,
      colaboradorId: true,
      situacao: true,
      tipo: true,
      dataAdmissao: true,
      dataDesligamento: true,
      matricula: true,
      colaborador: { select: { nome: true } },
      alocacoes: {
        where: { vigenteAte: null },
        take: 1,
        select: {
          cargo: { select: { nome: true } },
          departamento: { select: { nome: true } },
        },
      },
    },
  });
  const porPessoa = new Map<string, typeof vinculos>();
  for (const v of vinculos) {
    const lista = porPessoa.get(v.colaboradorId) ?? [];
    lista.push(v);
    porPessoa.set(v.colaboradorId, lista);
  }
  return [...porPessoa.values()]
    .map((lista) => escolherVinculoPrincipal(lista)!)
    .filter((v) => v.situacao === "ativo")
    .map((v) => ({
      colaboradorId: v.colaboradorId,
      vinculoId: v.id,
      nome: v.colaborador.nome,
      tipo: v.tipo,
      admissao: diaDe(v.dataAdmissao),
      desligamento: v.dataDesligamento ? diaDe(v.dataDesligamento) : null,
      cargo: v.alocacoes[0]?.cargo?.nome ?? null,
      departamento: v.alocacoes[0]?.departamento?.nome ?? null,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** D7 — os tipos de ausência em quatro cores. */
export type GrupoDeAusencia = "ferias" | "licenca" | "afastamento" | "folga";

export function grupoDaAusencia(tipo: TipoAusencia): GrupoDeAusencia | null {
  switch (tipo) {
    case "ferias":
      return "ferias";
    case "licenca_medica":
    case "licenca_maternidade":
    case "licenca_paternidade":
    case "falta_justificada":
    case "falta_sem_justificativa":
      return "licenca";
    case "afastamento":
      return "afastamento";
    case "day_off":
    case "folga_compensatoria":
      return "folga";
    default:
      // home_office não é ausência no calendário (D7).
      return null;
  }
}

/** D7 — as ausências que aparecem: aprovadas e com cancelamento pedido. */
export const STATUS_NO_CALENDARIO = [
  "aprovada",
  "cancelamento_pedido",
] as const;

export interface PrazoDoCalendario {
  readonly chave: string;
  readonly tipo: TipoDePrazo;
  readonly colaboradorId: string | null;
  readonly nome: string | null;
  readonly cargo: string | null;
  readonly departamento: string | null;
  readonly data: Dia;
  readonly titulo: string;
  readonly descricao: string;
  readonly situacao: SituacaoDoPrazo;
  readonly adiadoPara: Dia | null;
}

/**
 * D9/D12 — os prazos das pessoas ativas na janela, com o estado (resolvido
 * ou adiado) da empresa. As férias usam o cálculo de períodos que já existe,
 * com as ausências e os reinícios do vínculo.
 */
export async function prazosDaJanela(
  db: Db,
  empresaId: string,
  pessoas: readonly PessoaAtiva[],
  janela: Janela,
  hoje: Dia,
  opcoes: { vencidasDeQualquerData?: boolean } = {},
): Promise<PrazoDoCalendario[]> {
  const vinculoIds = pessoas.map((p) => p.vinculoId);
  const [ferias, reinicios, salarios, estados] = await Promise.all([
    db.ausencia.findMany({
      where: {
        empresaId,
        vinculoId: { in: vinculoIds },
        tipo: "ferias",
        excluidaEm: null,
        status: { in: [...STATUS_QUE_OCUPAM] },
      },
      select: {
        vinculoId: true,
        tipo: true,
        status: true,
        inicio: true,
        fim: true,
        diasVendidos: true,
        periodoAquisitivoInicio: true,
      },
    }),
    db.reinicioPeriodoAquisitivo.findMany({
      where: { empresaId, vinculoId: { in: vinculoIds }, removidoEm: null },
      select: {
        vinculoId: true,
        inicio: true,
        motivo: true,
        diasPeriodoAnterior: true,
      },
    }),
    db.alteracaoSalarial.groupBy({
      by: ["vinculoId"],
      where: {
        empresaId,
        vinculoId: { in: vinculoIds },
        origem: "alteracao",
        removidaEm: null,
      },
      _max: { vigenciaInicio: true },
    }),
    db.calendarioPendenciaEstado.findMany({
      where: { empresaId },
      select: { chave: true, resolvidaEm: true, adiadoPara: true },
    }),
  ]);
  const feriasDe = new Map<string, typeof ferias>();
  for (const a of ferias) {
    const lista = feriasDe.get(a.vinculoId) ?? [];
    lista.push(a);
    feriasDe.set(a.vinculoId, lista);
  }
  const reiniciosDe = new Map<string, ReinicioDoSaldo[]>();
  for (const r of reinicios) {
    const lista = reiniciosDe.get(r.vinculoId) ?? [];
    lista.push({
      inicio: diaDe(r.inicio),
      motivo: r.motivo,
      dias: r.diasPeriodoAnterior,
    });
    reiniciosDe.set(r.vinculoId, lista);
  }
  const salarioDe = new Map(
    salarios.map((s) => [
      s.vinculoId,
      s._max.vigenciaInicio ? diaDe(s._max.vigenciaInicio) : null,
    ]),
  );
  const estadoDe = new Map(estados.map((e) => [e.chave, e]));

  const calculados: { prazo: PrazoCalculado; pessoa: PessoaAtiva | null }[] =
    [];
  for (const p of pessoas) {
    const lista = feriasDe.get(p.vinculoId) ?? [];
    const saldo: AusenciaDoSaldo[] = lista.map((a) => ({
      tipo: a.tipo,
      status: a.status,
      inicio: diaDe(a.inicio),
      fim: a.fim ? diaDe(a.fim) : null,
      diasVendidos: a.diasVendidos,
      periodoAquisitivoInicio: a.periodoAquisitivoInicio
        ? diaDe(a.periodoAquisitivoInicio)
        : null,
    }));
    const ate = janela.ate > hoje ? janela.ate : hoje;
    const periodos =
      regraDeFeriasDoTipo(p.tipo) === "calculada"
        ? periodosAquisitivos({
            admissao: p.admissao,
            ate: p.desligamento && p.desligamento < ate ? p.desligamento : ate,
            hoje,
            direito: direitoDoTipo(p.tipo),
            ausencias: saldo,
            reinicios: reiniciosDe.get(p.vinculoId) ?? [],
          })
        : [];
    const feriasAprovadas = lista
      .filter((a) => a.status === "aprovada")
      .map((a) => diaDe(a.inicio));
    for (const prazo of prazosDoVinculo(
      {
        colaboradorId: p.colaboradorId,
        tipo: p.tipo,
        admissao: p.admissao,
        ultimaMudancaSalario: salarioDe.get(p.vinculoId) ?? null,
        periodos,
        feriasAprovadas,
      },
      janela,
      hoje,
      opcoes,
    )) {
      calculados.push({ prazo, pessoa: p });
    }
  }
  // T234 (D9) — o 13º fica só nas Obrigações do DP, sem repetir aqui.

  return calculados
    .map(({ prazo, pessoa }) => {
      const chave = chaveDoPrazo(prazo);
      const estado = estadoDe.get(chave);
      const adiadoPara = estado?.adiadoPara ? diaDe(estado.adiadoPara) : null;
      return {
        chave,
        tipo: prazo.tipo,
        colaboradorId: prazo.colaboradorId,
        nome: pessoa?.nome ?? null,
        cargo: pessoa?.cargo ?? null,
        departamento: pessoa ? (pessoa.departamento ?? SEM_DEPARTAMENTO) : null,
        data: prazo.data,
        titulo: prazo.titulo,
        descricao: prazo.descricao,
        situacao: situacaoDoPrazo(
          prazo.data,
          estado
            ? { resolvida: estado.resolvidaEm !== null, adiadoPara }
            : null,
          hoje,
        ),
        adiadoPara,
      };
    })
    .sort((a, b) =>
      a.data !== b.data
        ? a.data < b.data
          ? -1
          : 1
        : (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR"),
    );
}

/** Um dia civil como `@db.Date` para filtros do Prisma. */
export function dia(d: Dia): Date {
  return dataDoDia(d);
}

/**
 * T234 — os eventos que podem ter data na janela: sem repetição, a data
 * dentro dela; a série que começa até o fim e não terminou antes do início
 * (data final nula ou depois); e a que tem uma data movida para dentro.
 */
export function filtroDaJanela(janela: {
  de: Dia;
  ate: Dia;
}): Prisma.CalendarioEventoWhereInput {
  return {
    OR: [
      {
        repeticao: "nenhuma",
        data: { gte: dia(janela.de), lte: dia(janela.ate) },
      },
      {
        repeticao: { not: "nenhuma" },
        data: { lte: dia(janela.ate) },
        OR: [{ repeteAte: null }, { repeteAte: { gte: dia(janela.de) } }],
      },
      {
        excecoes: {
          some: { dataNova: { gte: dia(janela.de), lte: dia(janela.ate) } },
        },
      },
    ],
  };
}
