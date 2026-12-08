import { aniversarioNoAno } from "../calendario/regras-datas";

/**
 * T224 — os próximos aniversariantes da empresa, para o Portal do RH. Só o
 * dia e o mês ("MM-DD") saem daqui: o ano de nascimento nunca é exposto.
 */
export interface Aniversariante {
  readonly colaboradorId: string;
  readonly nome: string;
  /** "MM-DD". */
  readonly mesDia: string;
}

/**
 * A partir de hoje (inclusive), na ordem do calendário, virando o ano;
 * empate pelo nome. `hoje` é o dia civil "AAAA-MM-DD".
 */
export function proximosAniversariantes(
  pessoas: readonly Aniversariante[],
  hoje: string,
  limite: number,
): Aniversariante[] {
  const mesDiaDeHoje = hoje.slice(5);
  const chave = (p: Aniversariante) =>
    `${p.mesDia >= mesDiaDeHoje ? "0" : "1"}${p.mesDia}`;
  return [...pessoas]
    .sort(
      (a, b) =>
        chave(a).localeCompare(chave(b)) ||
        a.nome.localeCompare(b.nome, "pt-BR"),
    )
    .slice(0, limite)
    .map((p) => ({
      colaboradorId: p.colaboradorId,
      nome: p.nome,
      mesDia: p.mesDia,
    }));
}

/** T225 (C-01) — a janela e o limite do Início do Portal. */
export const JANELA_DE_ANIVERSARIOS_DIAS = 30;
export const LIMITE_DE_ANIVERSARIOS = 4;

/**
 * Os aniversários do Início do Portal: dos próximos 30 dias (contando
 * hoje), até 4, com o dia no ano em que caem e se é a própria pessoa.
 */
export function aniversariosDoInicio(
  pessoas: readonly Aniversariante[],
  hoje: string,
  colaboradorId: string,
): { nome: string; dia: string; voce: boolean }[] {
  const ano = Number(hoje.slice(0, 4));
  const base = Date.parse(`${hoje}T00:00:00Z`);
  return pessoas
    .map((p) => {
      // T234 — 29/02 vira 28/02 em ano não bissexto.
      const esteAno = aniversarioNoAno(p.mesDia, ano);
      const dia =
        esteAno >= hoje ? esteAno : aniversarioNoAno(p.mesDia, ano + 1);
      const dias = Math.round((Date.parse(`${dia}T00:00:00Z`) - base) / 864e5);
      return { p, dia, dias };
    })
    .filter(
      (x) => Number.isFinite(x.dias) && x.dias <= JANELA_DE_ANIVERSARIOS_DIAS,
    )
    .sort(
      (a, b) =>
        a.dia.localeCompare(b.dia) || a.p.nome.localeCompare(b.p.nome, "pt-BR"),
    )
    .slice(0, LIMITE_DE_ANIVERSARIOS)
    .map((x) => ({
      nome: x.p.nome,
      dia: x.dia,
      voce: x.p.colaboradorId === colaboradorId,
    }));
}
