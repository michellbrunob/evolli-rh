/**
 * T247 (AJ-13) — auxílios não tributáveis da remuneração (decisão da
 * usuária, 2026-12-11): quatro valores mensais por pessoa, que vêm no
 * holerite com o próprio código e somam ao salário líquido, sem INSS nem
 * IRRF. Salário final = líquido (calculado a partir do bruto) + auxílios.
 */
import { lerValorEmReais } from "./salarioLiquido";

export const AUXILIOS_NAO_TRIBUTAVEIS = [
  {
    campo: "auxilioMobilidade",
    rotulo: "Auxílio mobilidade",
    codigoNoHolerite: "48",
  },
  {
    campo: "auxilioEducacao",
    rotulo: "Auxílio educação",
    codigoNoHolerite: "207",
  },
  {
    campo: "auxilioAlimentacao",
    rotulo: "Auxílio alimentação",
    codigoNoHolerite: "9382",
  },
  {
    campo: "auxilioHomeOffice",
    rotulo: "Auxílio home office",
    codigoNoHolerite: "208",
  },
] as const;

export type CampoAuxilio = (typeof AUXILIOS_NAO_TRIBUTAVEIS)[number]["campo"];

/** A ajuda de cada campo: onde o valor aparece no holerite. */
export function ajudaDoAuxilio(codigoNoHolerite: string): string {
  return `Código ${codigoNoHolerite} no holerite.`;
}

/** A soma dos auxílios digitados ("1.200,50"); vazio ou inválido vale zero. */
export function somaDosAuxilios(
  valores: Readonly<Record<CampoAuxilio, string>>,
): number {
  const centavos = AUXILIOS_NAO_TRIBUTAVEIS.reduce(
    (total, { campo }) =>
      total + Math.round((lerValorEmReais(valores[campo]) ?? 0) * 100),
    0,
  );
  return centavos / 100;
}

/**
 * O salário final: o líquido mais os auxílios. Sem líquido calculado (sem
 * bruto), não há salário final.
 */
export function salarioFinal(
  liquido: number | null,
  valores: Readonly<Record<CampoAuxilio, string>>,
): number | null {
  if (liquido === null) return null;
  return Math.round((liquido + somaDosAuxilios(valores)) * 100) / 100;
}

/**
 * A soma dos auxílios como a API os grava ("350.00"); sem nenhum gravado,
 * `null` (a tela não mostra a linha).
 */
export function somaDosAuxiliosGravados(
  gravados: Readonly<Record<CampoAuxilio, string | null>>,
): number | null {
  const valores = AUXILIOS_NAO_TRIBUTAVEIS.map(({ campo }) => gravados[campo]);
  if (valores.every((v) => v === null)) return null;
  const centavos = valores.reduce(
    (total, v) => total + (v === null ? 0 : Math.round(Number(v) * 100)),
    0,
  );
  return centavos / 100;
}
