/**
 * T218 (P2-07) — o cargo da lotação vigente de cada pessoa na empresa: a
 * linha da lista de PDIs, o filtro por cargo e os cabeçalhos do PDI mostram
 * o cargo atual da pessoa (não o cargo-alvo do plano).
 */
import type { Prisma } from "@prisma/client";

type Db = Prisma.TransactionClient;

export type CargoVigente = { id: string; nome: string } | null;

export async function cargosVigentes(
  db: Db,
  empresaId: string,
  colaboradorIds: readonly string[],
): Promise<Map<string, CargoVigente>> {
  const mapa = new Map<string, CargoVigente>();
  if (colaboradorIds.length === 0) return mapa;
  const vinculos = await db.vinculoFuncional.findMany({
    where: { empresaId, colaboradorId: { in: [...colaboradorIds] } },
    orderBy: { dataAdmissao: "desc" },
    select: {
      colaboradorId: true,
      situacao: true,
      alocacoes: {
        where: { vigenteAte: null },
        take: 1,
        select: { cargo: { select: { id: true, nome: true } } },
      },
    },
  });
  // O vínculo ativo primeiro; depois o mais recente (sort estável).
  const ordenados = [...vinculos].sort(
    (a, b) => Number(b.situacao === "ativo") - Number(a.situacao === "ativo"),
  );
  for (const v of ordenados) {
    if (mapa.has(v.colaboradorId)) continue;
    mapa.set(v.colaboradorId, v.alocacoes[0]?.cargo ?? null);
  }
  return mapa;
}
