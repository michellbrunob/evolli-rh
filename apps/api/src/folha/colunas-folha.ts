/**
 * T258 — regras puras das colunas da folha (paridade, entrega 2:
 * docs/decisions/t258-folha-paridade-referencia.md, P-25 a P-29).
 *
 * A sugestão de incidência é só ponto de partida para o RH; o cálculo de
 * INSS, IRRF e FGTS que usa essas marcações vem na entrega 4.
 */

export type GrupoDaColuna = "ganhos" | "adicionais" | "descontos" | "empresa";
export type FormatoDaColuna = "moeda" | "quantidade";
export type OrigemDaColuna =
  "cadastro" | "lei" | "beneficios" | "ausencias" | "padrao" | "rh";

export interface Incidencia {
  readonly inss: boolean;
  readonly irrf: boolean;
  readonly fgts: boolean;
}

export const GRUPOS: readonly GrupoDaColuna[] = [
  "ganhos",
  "adicionais",
  "descontos",
  "empresa",
];

export function naturezaDoGrupo(
  g: GrupoDaColuna,
): "provento" | "desconto" | "informativa" {
  return g === "descontos"
    ? "desconto"
    : g === "empresa"
      ? "informativa"
      : "provento";
}

const sem = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** "Auxílio-creche" → "AUXILIO_CRECHE"; `null` sem letras ou número suficientes. */
export function chaveDoNome(nome: string): string | null {
  const chave = sem(nome)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32)
    .replace(/_+$/, "");
  return chave.length >= 2 ? chave : null;
}

const NADA: Incidencia = { inss: false, irrf: false, fgts: false };
const TUDO: Incidencia = { inss: true, irrf: true, fgts: true };

/** Tabela de incidências pelo nome (a primeira regra que casar). */
export function sugestaoDeIncidencia(
  nome: string,
  grupo: GrupoDaColuna,
  formato: FormatoDaColuna,
): Incidencia {
  if (formato === "quantidade" || grupo === "descontos" || grupo === "empresa")
    return NADA;
  const n = sem(nome);
  if (/aviso.*indeniz/.test(n)) return { inss: false, irrf: false, fgts: true };
  if (/abono pecuni/.test(n)) return NADA;
  if (/dinheiro|especie|na conta/.test(n)) return TUDO;
  if (/premio|abono|ajuda de custo|complement.*(auxilio|beneficio)/.test(n))
    return { inss: false, irrf: true, fgts: false };
  if (
    /transporte|refeic|alim|cesta|benef|plano de saude|assistencia medica|odonto|seguro de vida|reembols|diaria|creche|\bbaba\b|salario[- ]?familia|indenizad|\b(vr|va|vt)\b/.test(
      n,
    )
  )
    return NADA;
  return TUDO;
}

/** A incidência que vale: a marcada; nula, a sugestão; FGTS nulo segue o INSS. */
export function incidenciaEfetiva(c: {
  nome: string;
  grupo: GrupoDaColuna;
  formato: FormatoDaColuna;
  incideInss: boolean | null;
  incideIrrf: boolean | null;
  incideFgts: boolean | null;
}): Incidencia {
  if (
    c.formato === "quantidade" ||
    c.grupo === "descontos" ||
    c.grupo === "empresa"
  )
    return NADA;
  const s = sugestaoDeIncidencia(c.nome, c.grupo, c.formato);
  const inss = c.incideInss ?? s.inss;
  return {
    inss,
    irrf: c.incideIrrf ?? s.irrf,
    // Sem marca, o FGTS acompanha o INSS, menos onde a tabela os separa
    // (aviso-prévio indenizado: FGTS sim, INSS não).
    fgts:
      c.incideFgts ??
      (c.incideInss !== null && s.fgts === s.inss ? inss : s.fgts),
  };
}

/** "INSS, IRRF e FGTS", "só IRRF", "nenhum dos três". */
export function textoDaIncidencia(i: Incidencia): string {
  const l = [i.inss && "INSS", i.irrf && "IRRF", i.fgts && "FGTS"].filter(
    Boolean,
  ) as string[];
  if (l.length === 0) return "nenhum dos três";
  if (l.length === 1) return `só ${l[0]}`;
  return `${l.slice(0, -1).join(", ")} e ${l.at(-1)}`;
}

/** Retrato do fechamento (ids das colunas fora dos totais) ou nulo. */
export function foraDe(v: unknown): string[] | null {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string")
    : null;
}

type ColunaDoLancamento = {
  id: string;
  ativa: boolean;
  excluidaEm: Date | null;
  formato: FormatoDaColuna;
};

/**
 * A coluna aparece na folha? Aberta: visível e não excluída. Fechada
 * (`fora` = retrato do fechamento): as colunas de então, para o total
 * fechado não mudar depois (P-29).
 */
export function colunaVisivel(
  r: ColunaDoLancamento,
  fora: readonly string[] | null,
): boolean {
  if (fora !== null) return !fora.includes(r.id);
  return r.ativa && r.excluidaEm === null;
}

/** Conta nos totais: visível e em dinheiro (quantidade não soma). */
export function contaNosTotais(
  r: ColunaDoLancamento,
  fora: readonly string[] | null,
): boolean {
  return r.formato !== "quantidade" && colunaVisivel(r, fora);
}
