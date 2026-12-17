import type { Prisma } from "@prisma/client";
import { calcularClima } from "../pesquisas/modelos/clima/calculo";
import { perguntasDoEnps } from "../pesquisas/modelos/enps/calculo";
import type { Secao, ValorRespondido } from "../pesquisas/pesquisas.types";
import {
  calcularRecrutamento,
  enpsPorGrupo,
  type EnpsPorGrupo,
  type RecrutamentoDoDashboard,
} from "./complementos-do-dashboard";
import type { PeriodoDoRelatorio } from "./indicadores-do-ano";

type Db = Prisma.TransactionClient;

/** T247 (AJ-22) — o que o Dashboard lê além dos indicadores do ano. */
export interface ComplementosDoDashboard {
  readonly recrutamento: RecrutamentoDoDashboard;
  /** A pesquisa de clima mais recente do período com o mínimo de respostas. */
  readonly climaPorTema: {
    readonly respostas: number;
    readonly favoravel: number | null;
    readonly temas: readonly {
      readonly rotulo: string;
      readonly favoravel: number | null;
    }[];
  } | null;
  /** A pesquisa de eNPS mais recente do período, por departamento. */
  readonly enpsPorDepartamento: (EnpsPorGrupo & { respostas: number }) | null;
}

const diaIso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function janelaDoPeriodo(periodo: PeriodoDoRelatorio) {
  const desde = new Date(`${periodo.inicio}T03:00:00Z`);
  const ate = new Date(
    new Date(`${periodo.fim}T03:00:00Z`).getTime() + 86_400_000,
  );
  return { gte: desde, lt: ate };
}

export async function complementosDoDashboard(
  db: Db,
  empresaId: string,
  periodo: PeriodoDoRelatorio,
  hoje: string,
): Promise<ComplementosDoDashboard> {
  const vagas = await db.vaga.findMany({
    where: { empresaId, publicadaEm: { not: null } },
    select: {
      area: true,
      publicadaEm: true,
      primeiraContratacaoEm: true,
      candidaturas: { select: { etapa: true, etapaAntesDaReprovacao: true } },
    },
  });
  const recrutamento = calcularRecrutamento(
    vagas.map((v) => ({
      area: v.area,
      publicadaEm: diaIso(v.publicadaEm),
      primeiraContratacaoEm: diaIso(v.primeiraContratacaoEm),
      candidaturas: v.candidaturas,
    })),
    hoje,
  );

  const pesquisaMaisRecente = (modelos: ("clima" | "enps")[]) =>
    db.pesquisa.findMany({
      where: {
        empresaId,
        excluidaEm: null,
        status: { in: ["ativa", "pausada", "finalizada"] },
        modelo: { in: modelos },
        publicadaEm: janelaDoPeriodo(periodo),
      },
      orderBy: [{ publicadaEm: "desc" }, { id: "asc" }],
      select: {
        secoes: true,
        minimoPorGrupo: true,
        respostas: {
          select: {
            valores: true,
            departamentoId: true,
          },
        },
      },
    });

  const climas = await pesquisaMaisRecente(["clima"]);
  const clima = climas.find(
    (p) => p.respostas.length >= Math.max(3, p.minimoPorGrupo),
  );
  let climaPorTema: ComplementosDoDashboard["climaPorTema"] = null;
  if (clima) {
    const r = calcularClima(
      clima.secoes as unknown as Secao[],
      clima.respostas.map((x) => ({
        valores: new Map(
          (x.valores as unknown as ValorRespondido[]).map((v) => [
            v.perguntaId,
            v.valor,
          ]),
        ),
      })),
    );
    climaPorTema = {
      respostas: clima.respostas.length,
      favoravel: r.favoravel,
      temas: r.dimensoes.map((d) => ({
        rotulo: d.rotulo,
        favoravel: d.favoravel,
      })),
    };
  }

  const enpss = await pesquisaMaisRecente(["enps"]);
  const enps = enpss.find(
    (p) => p.respostas.length >= Math.max(3, p.minimoPorGrupo),
  );
  let enpsPorDepartamento: ComplementosDoDashboard["enpsPorDepartamento"] =
    null;
  if (enps) {
    const { principal } = perguntasDoEnps(enps.secoes as unknown as Secao[]);
    const ids = [
      ...new Set(
        enps.respostas
          .map((x) => x.departamentoId)
          .filter((x): x is string => x !== null),
      ),
    ];
    const nomes = new Map(
      (
        await db.departamento.findMany({
          where: { empresaId, id: { in: ids } },
          select: { id: true, nome: true },
        })
      ).map((d) => [d.id, d.nome]),
    );
    const notas = principal
      ? enps.respostas.flatMap((x) => {
          const v = (x.valores as unknown as ValorRespondido[]).find(
            (y) => y.perguntaId === principal.id,
          )?.valor;
          return typeof v === "number" &&
            Number.isInteger(v) &&
            v >= 0 &&
            v <= 10
            ? [
                {
                  grupo: x.departamentoId
                    ? (nomes.get(x.departamentoId) ?? null)
                    : null,
                  nota: v,
                },
              ]
            : [];
        })
      : [];
    enpsPorDepartamento = {
      respostas: notas.length,
      ...enpsPorGrupo(notas, enps.minimoPorGrupo),
    };
  }

  return { recrutamento, climaPorTema, enpsPorDepartamento };
}
