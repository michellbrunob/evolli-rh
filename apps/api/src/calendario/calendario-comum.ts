import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { AccessRole, AccessUser, Prisma } from "@prisma/client";
import { evaluatePermission } from "../auth/authorization/rbac.evaluator";
import { diaDe, type Dia } from "../pessoas/ausencias/calculo-ausencias";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import {
  SEM_REPETICAO,
  type CamposDaOcorrencia,
  type Excecao,
  type Recorrencia,
  type TipoDeRepeticao,
} from "./regras-repeticao";

export type ContextoDoCalendario = PessoasAuditContext;

type Leitor = Pick<Prisma.TransactionClient, "empresa">;

/**
 * T234 (D1) — a empresa da LEITURA: a ativa da sessão (o `empresaId` pedido,
 * se vier, tem de ser ela; outra empresa é 404, como se não existisse). O
 * master técnico sem empresa ativa lê a empresa pedida (auditado pelo
 * guard); sem pedido, não há o que mostrar (403).
 */
export async function empresaParaLer(
  db: Leitor,
  actor: AccessUser,
  empresaId: string | undefined,
): Promise<string> {
  if (actor.companyId !== null) {
    if (empresaId !== undefined && empresaId !== actor.companyId) {
      throw new NotFoundException();
    }
    return actor.companyId;
  }
  if (actor.role === "master_tecnico" && empresaId !== undefined) {
    const existe = await db.empresa.findUnique({
      where: { id: empresaId },
      select: { id: true },
    });
    if (!existe) throw new NotFoundException();
    return empresaId;
  }
  throw new ForbiddenException();
}

/**
 * A empresa da ESCRITA: só a ativa da sessão, e só para quem escreve no
 * calendário (RH e DP; o master técnico só lê, D1). Defesa em profundidade
 * além do guard.
 */
export function empresaParaEscrever(
  actor: AccessUser,
  empresaId: string | undefined,
): string {
  if (actor.companyId === null) throw new ForbiddenException();
  if (empresaId !== undefined && empresaId !== actor.companyId) {
    throw new NotFoundException();
  }
  if (!podeEditarCalendario(actor, actor.companyId)) {
    throw new ForbiddenException();
  }
  return actor.companyId;
}

export function podeEditarCalendario(actor: AccessUser, empresaId: string) {
  return evaluatePermission(
    { userId: actor.id, role: actor.role, companyId: actor.companyId },
    { resource: "calendario", action: "create", targetCompanyId: empresaId },
  );
}

/** O papel da conta da equipe, para o seletor de pessoas. */
export function detalheDoPapel(role: AccessRole): string {
  switch (role) {
    case "rh":
      return "RH";
    case "dp":
      return "DP";
    case "master_tecnico":
      return "Administração do sistema";
    default:
      return "Equipe";
  }
}

/** Nome de exibição da conta; sem ele, o da pessoa ligada; senão, o e-mail. */
export function nomeDaConta(conta: {
  email: string;
  nomeExibicao: string | null;
  pessoa?: string | null;
}): string {
  return conta.nomeExibicao?.trim() || conta.pessoa?.trim() || conta.email;
}

/** Dia e hora (`HH:MM`) de um instante no fuso de São Paulo. */
export function emSaoPaulo(instante: Date): { dia: Dia; hora: string } {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instante);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  return {
    dia: `${v("year")}-${v("month")}-${v("day")}`,
    hora: `${v("hour")}:${v("minute")}`,
  };
}

/** O instante do começo do dia em São Paulo (UTC−3, sem horário de verão). */
export function inicioDoDiaEmSaoPaulo(dia: Dia): Date {
  return new Date(`${dia}T00:00:00.000-03:00`);
}

/** O que o serviço lê de um evento para projetar e editar. */
export const SELECAO_DO_EVENTO = {
  id: true,
  empresaId: true,
  autorId: true,
  tipo: true,
  titulo: true,
  data: true,
  horaInicio: true,
  horaFim: true,
  local: true,
  anotacao: true,
  visibilidade: true,
  prioridade: true,
  concluida: true,
  repeticao: true,
  intervalo: true,
  diasDaSemana: true,
  repeteAte: true,
  repeteVezes: true,
  serieOrigemId: true,
  arquivadoEm: true,
  autor: { select: { id: true, email: true, nomeExibicao: true } },
  excecoes: {
    select: {
      dataOcorrencia: true,
      cancelada: true,
      concluida: true,
      campos: true,
    },
  },
  participantes: {
    select: {
      usuarioId: true,
      colaboradorId: true,
      usuario: { select: { id: true, email: true, nomeExibicao: true } },
      colaborador: { select: { id: true, nome: true } },
    },
  },
} satisfies Prisma.CalendarioEventoSelect;

export type EventoLido = Prisma.CalendarioEventoGetPayload<{
  select: typeof SELECAO_DO_EVENTO;
}>;

export function recorrenciaDoEvento(e: {
  repeticao: string;
  intervalo: number;
  diasDaSemana: number[];
  repeteAte: Date | null;
  repeteVezes: number | null;
}): Recorrencia {
  if (e.repeticao === "nenhuma") return SEM_REPETICAO;
  return {
    tipo: e.repeticao as TipoDeRepeticao,
    intervalo: e.intervalo,
    dias: e.repeticao === "semanal" ? [...e.diasDaSemana] : null,
    ate: e.repeteAte ? diaDe(e.repeteAte) : null,
    vezes: e.repeteVezes,
  };
}

/** As colunas de repetição de uma `Recorrencia`. */
export function colunasDaRecorrencia(r: Recorrencia) {
  return {
    repeticao: r.tipo,
    intervalo: r.intervalo,
    diasDaSemana: r.dias ? [...r.dias] : [],
    repeteAte: r.ate ? new Date(`${r.ate}T00:00:00.000Z`) : null,
    repeteVezes: r.vezes,
  };
}

const CAMPOS_DA_EXCECAO = [
  "titulo",
  "data",
  "inicio",
  "fim",
  "local",
  "anotacao",
] as const;

/** O JSON gravado na exceção, só com as chaves conhecidas. */
export function camposDoJson(
  valor: Prisma.JsonValue | null,
): CamposDaOcorrencia | null {
  if (valor === null || typeof valor !== "object" || Array.isArray(valor)) {
    return null;
  }
  const c: Record<string, unknown> = {};
  for (const chave of CAMPOS_DA_EXCECAO) {
    if (chave in valor) {
      const v = (valor as Record<string, unknown>)[chave];
      if (v === null || typeof v === "string") c[chave] = v;
    }
  }
  return Object.keys(c).length > 0 ? (c as CamposDaOcorrencia) : null;
}

export function excecoesDoEvento(e: EventoLido): Excecao[] {
  return e.excecoes.map((x) => ({
    dataOcorrencia: diaDe(x.dataOcorrencia),
    cancelada: x.cancelada,
    concluida: x.concluida,
    campos: camposDoJson(x.campos),
  }));
}
