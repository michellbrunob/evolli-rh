/**
 * T258 — as regras da lista do ano (paridade P-01 a P-07): qual é a folha
 * atual, o andamento do mês, os textos de prazo, os números do ano e as
 * barras dos cartões. Sem React e sem data do relógio: o dia vem de fora.
 */
import type { MesDoAno } from "../../api/folhaClient";
import {
  formatarCompetenciaAbreviada,
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { formatarDecimal } from "../../format/moeda";

export type Filtro = "todas" | "fechadas" | "em_aberto" | "nao_criadas";

export const FILTROS: readonly { valor: Filtro; rotulo: string }[] = [
  { valor: "todas", rotulo: "Todas" },
  { valor: "fechadas", rotulo: "Fechadas" },
  { valor: "em_aberto", rotulo: "Em aberto" },
  { valor: "nao_criadas", rotulo: "Não criadas" },
];

const emAberto = (m: MesDoAno) =>
  m.situacao === "aberta" || m.situacao === "em_conferencia";

export function noFiltro(m: MesDoAno, f: Filtro): boolean {
  if (f === "fechadas") return m.situacao === "fechada";
  if (f === "em_aberto") return emAberto(m);
  if (f === "nao_criadas") return m.folhaId === null;
  return true;
}

export function proximaCompetencia(c: string): string {
  const [a = 0, m = 1] = c.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

/** `2026-12` → "Dezembro de 2026". */
export function nomeDoMes(c: string): string {
  const t = formatarCompetenciaPorExtenso(c);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** `2026-12` → "dez". */
export const mesCurto = (c: string) =>
  formatarCompetenciaAbreviada(c).slice(0, 3);

/** "novembro" (ou "janeiro de 2027", quando o ano muda). */
export function mesNoTexto(c: string, ano?: string | number): string {
  const extenso = formatarCompetenciaPorExtenso(c);
  return String(ano ?? c.slice(0, 4)) === c.slice(0, 4)
    ? extenso.split(" ")[0]!
    : extenso;
}

export function competenciaAnterior(c: string): string {
  const [a = 0, m = 1] = c.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

/** Meses em sequência viram "janeiro a março"; soltos, "jan, mar". */
export function mesesNoTexto(cs: readonly string[]): string {
  const seguidos =
    cs.length > 2 &&
    cs.every((c, i) => i === 0 || c === proximaCompetencia(cs[i - 1]!));
  if (seguidos) return `${mesNoTexto(cs[0]!)} a ${mesNoTexto(cs.at(-1)!)}`;
  if (cs.length === 1) return mesNoTexto(cs[0]!);
  return cs.map(mesCurto).join(", ");
}

const MS_DO_DIA = 86_400_000;
const instante = (dia: string) => Date.parse(`${dia}T00:00:00Z`);

/** Dias de `hoje` até `dia` (negativo: já passou). */
export const diasAte = (dia: string, hoje: string) =>
  Math.round((instante(dia) - instante(hoje)) / MS_DO_DIA);

/** 0 a 1: do dia 1º da competência até o pagamento (fechada: 1). */
export function andamento(m: MesDoAno, hoje: string): number {
  if (m.situacao === "fechada") return 1;
  const inicio = instante(`${m.competencia}-01`);
  const fim = m.dataPagamento
    ? instante(m.dataPagamento)
    : instante(`${proximaCompetencia(m.competencia)}-01`) - MS_DO_DIA;
  const fracao = (instante(hoje) - inicio) / Math.max(MS_DO_DIA, fim - inicio);
  return Math.min(1, Math.max(0, fracao));
}

export function textoDoFechamento(m: MesDoAno, hoje: string): string | null {
  if (!m.dataFechamento) return null;
  const dias = diasAte(m.dataFechamento, hoje);
  if (m.situacao === "fechada") return "folha fechada";
  if (dias === 0) return "fecha hoje";
  return `${dias < 0 ? "o prazo para fechar era" : "fecha em"} ${formatarDiaCivil(m.dataFechamento)}`;
}

export function textoDoPagamento(m: MesDoAno, hoje: string): string {
  if (!m.dataPagamento) return "Sem data de pagamento";
  const dias = diasAte(m.dataPagamento, hoje);
  if (dias === 0) return "Pagamento hoje";
  if (dias === 1) return "Pagamento amanhã";
  if (dias > 1) return `Pagamento em ${dias} dias`;
  return `${m.situacao === "fechada" ? "Pagamento em" : "Pagamento era em"} ${formatarDiaCivil(m.dataPagamento)}`;
}

/** Variação em % (uma casa), só com os dois valores acima de zero. */
export function variacao(atual: number, base: number): number | null {
  if (base <= 0 || atual <= 0) return null;
  return Math.round(((atual - base) / base) * 1000) / 10;
}

export const porcento = (v: number) =>
  `${formatarDecimal(Math.abs(v)).replace(/,0$/, "")}%`;

export interface NumerosDoAno {
  readonly criadas: readonly MesDoAno[];
  readonly fechadas: readonly MesDoAno[];
  readonly fechado: number;
  readonly media: number | null;
}

export function numerosDoAno(meses: readonly MesDoAno[]): NumerosDoAno {
  const criadas = meses.filter((m) => m.folhaId !== null);
  const fechadas = criadas.filter((m) => m.situacao === "fechada");
  const fechado = fechadas.reduce((s, m) => s + (m.totais?.liquido ?? 0), 0);
  return {
    criadas,
    fechadas,
    fechado,
    media: fechadas.length > 0 ? Math.round(fechado / fechadas.length) : null,
  };
}

export interface BarraDoMes {
  readonly competencia: string;
  readonly liquido: number;
  readonly fechada: boolean;
  /** 0 a 100: a altura da barra (mínimo visível quando há folha). */
  readonly altura: number;
}

/** As últimas nove folhas do ano, para o minigráfico. */
export function barrasDoAno(criadas: readonly MesDoAno[]): BarraDoMes[] {
  const ultimas = criadas.slice(-9);
  const liquido = (m: MesDoAno) => Math.max(0, m.totais?.liquido ?? 0);
  const maior = Math.max(1, ...ultimas.map(liquido));
  return ultimas.map((m) => ({
    competencia: m.competencia,
    liquido: m.totais?.liquido ?? 0,
    fechada: m.situacao === "fechada",
    altura: Math.max(8, Math.round((liquido(m) / maior) * 100)),
  }));
}

/** O atual contra a média, em % da largura da barra. */
export function comparacaoComAMedia(
  atual: number,
  media: number | null,
): { readonly atual: number; readonly media: number } | null {
  if (media === null || media <= 0 || atual <= 0) return null;
  const escala = Math.max(atual, media) * 1.12;
  return {
    atual: Math.round((atual / escala) * 100),
    media: Math.round((media / escala) * 100),
  };
}
