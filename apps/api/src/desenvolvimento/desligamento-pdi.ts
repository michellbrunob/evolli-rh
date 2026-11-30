import { Prisma } from "@prisma/client";
import type { PessoasAuditoriaService } from "../pessoas/pessoas-auditoria.service";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import { textoDoCancelamento } from "./lista-pdi";

type Db = Prisma.TransactionClient;

/**
 * Motivo gravado no PDI cancelado pelo desligamento (D4): o mesmo rótulo de
 * "A pessoa saiu da empresa" da lista de motivos (P3-06), um texto só nos
 * filtros e no histórico.
 */
export const MOTIVO_DO_DESLIGAMENTO = textoDoCancelamento(
  "saiu_da_empresa",
  null,
);

/**
 * Cancela o PDI: estado, quem e quando, o motivo, a marca de desligamento,
 * a agenda parada (as previstas saem; as realizadas ficam) e o evento da
 * linha do tempo. A auditoria fica com quem chama.
 */
export async function cancelarPdi(
  tx: Db,
  pdi: { id: string; empresaId: string; estado: string },
  motivo: string | null,
  porDesligamento: boolean,
  autorId: string,
): Promise<void> {
  await tx.pdi.update({
    where: { id: pdi.id },
    data: {
      estado: "cancelado",
      canceladoEm: new Date(),
      canceladoPorId: autorId,
      cancelamentoMotivo: motivo,
      canceladoPorDesligamento: porDesligamento,
      pausadoEm: null,
      pausaMotivo: null,
      pausaRetomadaPrevista: null,
    },
  });
  await tx.pdiConversa.deleteMany({
    where: { pdiId: pdi.id, realizadaEm: null },
  });
  await tx.pdiEvento.create({
    data: {
      pdiId: pdi.id,
      empresaId: pdi.empresaId,
      tipo: "estado_alterado",
      grupo: "pdi",
      de: pdi.estado,
      para: "cancelado",
      texto: motivo,
      autorId,
    },
  });
}

/**
 * T218 (D4) — no desligamento efetivado, o PDI vigente (em andamento ou
 * pausado) da pessoa NA EMPRESA vira cancelado e fica só leitura (a pessoa
 * sem vínculo ativo não recebe PDI novo). Roda na mesma transação do
 * desligamento, com a trilha de cada PDI.
 */
export async function cancelarPdisDoDesligamento(
  tx: Db,
  ctx: PessoasAuditContext,
  auditoria: PessoasAuditoriaService,
  colaboradorId: string,
  empresaId: string,
): Promise<string[]> {
  const ativoAinda = await tx.vinculoFuncional.findFirst({
    where: { colaboradorId, empresaId, situacao: "ativo" },
    select: { id: true },
  });
  if (ativoAinda) return [];
  const vigentes = await tx.pdi.findMany({
    where: {
      colaboradorId,
      empresaId,
      estado: { in: ["em_andamento", "pausado"] },
    },
    select: { id: true, empresaId: true, estado: true },
  });
  for (const pdi of vigentes) {
    await cancelarPdi(tx, pdi, MOTIVO_DO_DESLIGAMENTO, true, ctx.actor.id);
    await auditoria.registrarMutacao(
      tx,
      ctx,
      "desenvolvimento_pdi_cancelado",
      "pdi",
      pdi.id,
      empresaId,
    );
  }
  return vigentes.map((p) => p.id);
}
