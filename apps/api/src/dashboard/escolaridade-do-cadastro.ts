import type { Dia } from "../pessoas/ausencias/calculo-ausencias";

export interface FormacaoDoCadastro {
  readonly tipo: string;
  readonly inicio: Dia | null;
  /** Sem conclusão = cursando. */
  readonly conclusao: Dia | null;
}

/** Do menor para o maior grau. */
const GRAUS = [
  "Médio incompleto",
  "Médio completo",
  "Técnico",
  "Superior incompleto",
  "Superior completo",
  "Pós-graduação",
  "Mestrado",
  "Doutorado",
] as const;
type Grau = (typeof GRAUS)[number];

/**
 * O grau que cada tipo de formação comprova: concluída e em andamento.
 * Regra da proprietária (17/12/2026): graduação concluída é superior
 * completo; em andamento, superior incompleto. Quem cursa uma pós já tem o
 * superior. Curso livre, certificação e "outro" não são grau de instrução.
 */
const GRAU_DO_TIPO: Readonly<
  Record<string, { readonly concluida: Grau; readonly cursando: Grau | null }>
> = {
  ensino_medio: { concluida: "Médio completo", cursando: "Médio incompleto" },
  tecnico: { concluida: "Técnico", cursando: null },
  tecnologo: {
    concluida: "Superior completo",
    cursando: "Superior incompleto",
  },
  graduacao: {
    concluida: "Superior completo",
    cursando: "Superior incompleto",
  },
  pos: { concluida: "Pós-graduação", cursando: "Superior completo" },
  mba: { concluida: "Pós-graduação", cursando: "Superior completo" },
  mestrado: { concluida: "Mestrado", cursando: "Superior completo" },
  doutorado: { concluida: "Doutorado", cursando: "Superior completo" },
};

/**
 * T264 — a escolaridade no fim do período: o maior grau das formações da
 * ficha (aprovadas pelo RH); sem nenhuma, o texto do cadastro antigo.
 */
export function escolaridadeDoCadastro(
  formacoes: readonly FormacaoDoCadastro[],
  textoAntigo: string | null | undefined,
  fim: Dia,
): string | null {
  let maior = -1;
  for (const f of formacoes) {
    if (f.inicio !== null && f.inicio > fim) continue;
    const regra = GRAU_DO_TIPO[f.tipo];
    if (!regra) continue;
    const grau =
      f.conclusao !== null && f.conclusao <= fim
        ? regra.concluida
        : regra.cursando;
    if (grau) maior = Math.max(maior, GRAUS.indexOf(grau));
  }
  return maior >= 0 ? GRAUS[maior]! : textoAntigo?.trim() || null;
}
