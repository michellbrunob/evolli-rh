/**
 * T222 — Reuniões 1:1: as regras puras (sem banco). A situação da pessoa
 * (R-05) e do gestor (R-29), a data e o horário (R-11), os entregáveis
 * (R-15/R-16), quem lê a nota privada (R-14) e o escopo do gestor (R-32).
 */
import {
  diasCorridos,
  somarDias,
  type Dia,
} from "../../pessoas/ausencias/calculo-ausencias";

export type SituacaoDe1a1 = "em_dia" | "atencao" | "sem";
export const SITUACOES_1A1: readonly SituacaoDe1a1[] = [
  "em_dia",
  "atencao",
  "sem",
];

export type ResponsavelDoEntregavel = "colaborador" | "gestor";
export const RESPONSAVEIS: readonly ResponsavelDoEntregavel[] = [
  "colaborador",
  "gestor",
];

/** R-05: em dia até 30 dias; atenção de 31 a 44; sem 1:1 com 45 ou mais. */
export const ancoraDaSituacao = { emDiaAte: 30, atencaoAte: 44 } as const;

/** R-29: o gestor está em dia com 80% ou mais do time em dia. */
export const PERCENTUAL_DO_GESTOR_EM_DIA = 80;

/** Dias corridos entre a data da 1:1 e hoje (0 = hoje). */
export function diasDesde(data: Dia, hoje: Dia): number {
  return diasCorridos(data, hoje) - 1;
}

export function situacaoDaPessoa(ultima: Dia | null, hoje: Dia): SituacaoDe1a1 {
  if (ultima === null) return "sem";
  const dias = diasDesde(ultima, hoje);
  if (dias <= ancoraDaSituacao.emDiaAte) return "em_dia";
  if (dias <= ancoraDaSituacao.atencaoAte) return "atencao";
  return "sem";
}

const emDia = (u: Dia | null, hoje: Dia) =>
  u !== null && situacaoDaPessoa(u, hoje) === "em_dia";

/** % das pessoas com 1:1 em até 30 dias (arredondado). */
export function coberturaEmDias(
  ultimas: readonly (Dia | null)[],
  hoje: Dia,
): number {
  if (ultimas.length === 0) return 0;
  const n = ultimas.filter((u) => emDia(u, hoje)).length;
  return Math.round((n / ultimas.length) * 100);
}

/** R-29 — a situação do gestor pelas últimas 1:1 de cada pessoa do time. */
export function situacaoDoGestor(
  ultimas: readonly (Dia | null)[],
  hoje: Dia,
): SituacaoDe1a1 {
  if (ultimas.every((u) => u === null)) return "sem";
  const n = ultimas.filter((u) => emDia(u, hoje)).length;
  return n * 100 >= PERCENTUAL_DO_GESTOR_EM_DIA * ultimas.length
    ? "em_dia"
    : "atencao";
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** R-11 — data obrigatória, válida e nunca no futuro. */
export function conferirDataDaReuniao(
  data: string | null | undefined,
  hoje: Dia,
): "obrigatorio" | "invalido" | "futura" | null {
  if (data === undefined || data === null || data === "") return "obrigatorio";
  if (!DIA.test(data)) return "invalido";
  // O dia precisa existir (2026-02-30 não existe).
  if (somarDias(data, 0) !== data) return "invalido";
  return data > hoje ? "futura" : null;
}

/** Horário opcional, `HH:MM` de 00:00 a 23:59. */
export function conferirHorario(
  h: string | null | undefined,
): "invalido" | null {
  if (h === undefined || h === null || h === "") return null;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(h) ? null : "invalido";
}

export interface EntregavelInformado {
  titulo?: string | null;
  responsavel: ResponsavelDoEntregavel;
  prazo?: string | null;
  levarProxima?: boolean;
}

export interface EntregavelAGravar {
  titulo: string;
  responsavel: ResponsavelDoEntregavel;
  prazo: string | null;
  levarProxima: boolean;
}

/** R-16 — sem título é ignorado; o prazo passado é aceito. */
export function entregaveisValidos(
  lista: readonly EntregavelInformado[],
): EntregavelAGravar[] {
  return lista
    .map((e) => ({ ...e, titulo: (e.titulo ?? "").trim() }))
    .filter((e) => e.titulo !== "")
    .map((e) => ({
      titulo: e.titulo,
      responsavel: e.responsavel,
      prazo: e.prazo ? e.prazo : null,
      levarProxima: e.levarProxima ?? true,
    }));
}

/**
 * R-14 — a nota privada: RH e master leem e editam; o gestor, só a da 1:1
 * que ele conduziu. DP e os demais, nunca.
 */
export function podeVerNotaPrivada(
  papel: string,
  gestorColaboradorIdDoAtor: string | null,
  reuniao: { gestorId: string | null },
): boolean {
  if (papel === "rh" || papel === "master_tecnico") return true;
  if (papel !== "gestor") return false;
  return (
    gestorColaboradorIdDoAtor !== null &&
    reuniao.gestorId !== null &&
    reuniao.gestorId === gestorColaboradorIdDoAtor
  );
}

export interface AlcanceDoGestor {
  gestorColaboradorId: string | null;
  colaboradorIds: ReadonlySet<string>;
}

/** R-32 — o gestor alcança as pessoas do time e as 1:1 que conduziu. */
export function alcancaReuniao(
  alcance: AlcanceDoGestor | null,
  r: { colaboradorId: string; gestorId: string | null },
): boolean {
  if (!alcance) return true;
  if (alcance.colaboradorIds.has(r.colaboradorId)) return true;
  return (
    alcance.gestorColaboradorId !== null &&
    r.gestorId === alcance.gestorColaboradorId &&
    r.colaboradorId !== alcance.gestorColaboradorId
  );
}

/**
 * T226 — D8: o resumo do aviso agrupado ao gestor (janela de 30 min):
 * comentários em entregáveis e entregáveis concluídos por outra conta.
 */
export function resumoParaOGestor(
  comentarios: number,
  concluidos: number,
): string {
  const partes = [
    comentarios > 0
      ? comentarios === 1
        ? "1 comentário novo em entregável"
        : `${comentarios} comentários novos em entregáveis`
      : null,
    concluidos > 0
      ? concluidos === 1
        ? "1 entregável concluído"
        : `${concluidos} entregáveis concluídos`
      : null,
  ].filter((x): x is string => x !== null);
  if (partes.length === 0)
    return "Há novidades nas conversas 1:1 da sua equipe.";
  return `Nos últimos 30 minutos: ${partes.join(" e ")} nas conversas 1:1 da sua equipe.`;
}

export const ASSUNTO_DO_RESUMO_AO_GESTOR =
  "Novidades nas conversas 1:1 da sua equipe";
