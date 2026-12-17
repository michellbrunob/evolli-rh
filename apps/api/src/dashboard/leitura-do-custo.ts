import type { Prisma } from "@prisma/client";
import { contaNosTotais, foraDe } from "../folha/colunas-folha";
import {
  centavosDoDecimal,
  competenciaDe,
  fimDaCompetencia,
} from "../folha/regras-folha";
import { dataDoDia } from "../pessoas/ausencias/calculo-ausencias";
import {
  calcularCustoDaFolha,
  type CustoDaFolha,
  type FolhaDoCusto,
  type LancamentoDoCusto,
} from "./custo-da-folha";
import type { PeriodoDoRelatorio } from "./indicadores-do-ano";

/**
 * T266 — as folhas FECHADAS do ano na EMPRESA ATIVA, para o custo do
 * Dashboard: só quem está na folha e o que conta nos totais dela (o retrato
 * das colunas do fechamento). Aberta, em conferência, reaberta ou excluída
 * não entra. Nenhum nome ou id de pessoa sai daqui.
 */
export async function custoDaFolhaNoAno(
  db: Prisma.TransactionClient,
  empresaId: string,
  periodo: PeriodoDoRelatorio,
): Promise<CustoDaFolha> {
  const folhas = await db.folhaPagamento.findMany({
    where: {
      empresaId,
      situacao: "fechada",
      excluidaEm: null,
      competencia: {
        gte: dataDoDia(periodo.inicio),
        lte: dataDoDia(periodo.fim),
      },
    },
    select: {
      competencia: true,
      colunasFora: true,
      pessoas: {
        where: { removidaEm: null },
        select: {
          beneficiosEmpresa: true,
          vinculo: {
            select: {
              tipo: true,
              alocacoes: {
                orderBy: { vigenteDe: "desc" },
                select: {
                  vigenteDe: true,
                  departamento: { select: { id: true, nome: true } },
                },
              },
            },
          },
          lancamentos: {
            where: { removidoEm: null },
            select: {
              valor: true,
              rubrica: {
                select: {
                  id: true,
                  codigo: true,
                  grupo: true,
                  formato: true,
                  ativa: true,
                  excluidaEm: true,
                },
              },
            },
          },
        },
      },
    },
  });
  return calcularCustoDaFolha(
    folhas.map((f): FolhaDoCusto => {
      const fora = foraDe(f.colunasFora);
      const fim = fimDaCompetencia(competenciaDe(f.competencia));
      return {
        mes: f.competencia.getUTCMonth(),
        pessoas: f.pessoas.map((p) => {
          // A lotação do fim do mês da folha (ou a mais antiga que houver).
          const { alocacoes, tipo } = p.vinculo;
          const lotacao =
            alocacoes.find((a) => a.vigenteDe <= fim) ?? alocacoes.at(-1);
          return {
            tipoVinculo: tipo,
            departamento: lotacao?.departamento ?? null,
            beneficiosEmpresa: centavosDoDecimal(p.beneficiosEmpresa),
            lancamentos: p.lancamentos
              .filter((l) => contaNosTotais(l.rubrica, fora))
              .map((l): LancamentoDoCusto => ({
                codigo: l.rubrica.codigo,
                grupo: l.rubrica.grupo,
                centavos: centavosDoDecimal(l.valor) ?? 0,
              })),
          };
        }),
      };
    }),
  );
}
