import { Prisma, StatusOrganizacional } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { OrganizacaoAuditoriaService } from "../organizacao-auditoria.service";
import { OrganizacaoAuditContext } from "../organizacao.types";

/** Equipe ativa que sai junto com o departamento ou a unidade. */
export interface EquipeQueSaiJunto {
  readonly id: string;
  readonly empresaId: string;
}

/**
 * T233 (D2) — a tela da Estrutura organizacional não tem mais Equipes, então
 * departamento e unidade não podem mais ser travados por uma equipe ativa que
 * ninguém consegue inativar. Decisão da proprietária (07/12/2026): as equipes
 * ativas ligadas são inativadas junto.
 *
 * Colaborador lotado continua bloqueando (RI-O1): quem chama confere as
 * alocações das equipes antes de inativar.
 */
export async function lerEquipesAtivas(
  prisma: PrismaService,
  filtro: Prisma.EquipeWhereInput,
): Promise<readonly EquipeQueSaiJunto[]> {
  return prisma.equipe.findMany({
    where: { ...filtro, status: StatusOrganizacional.ativo },
    select: { id: true, empresaId: true },
  });
}

/**
 * Inativa as equipes dentro da transação do pai, com **um evento por equipe**
 * (R-INA-2: a trilha explica cada entidade afetada pela cascata).
 */
export async function inativarEquipesJunto(
  tx: Prisma.TransactionClient,
  auditoria: OrganizacaoAuditoriaService,
  ctx: OrganizacaoAuditContext,
  equipes: readonly EquipeQueSaiJunto[],
): Promise<void> {
  if (equipes.length === 0) return;
  await tx.equipe.updateMany({
    where: {
      id: { in: equipes.map((e) => e.id) },
      status: StatusOrganizacional.ativo,
    },
    data: { status: StatusOrganizacional.inativo },
  });
  for (const equipe of equipes) {
    await auditoria.registrarMutacao(
      tx,
      ctx,
      "organizacao_equipe_inativada",
      "equipe",
      equipe.id,
      equipe.empresaId,
    );
  }
}
