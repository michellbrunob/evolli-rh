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
