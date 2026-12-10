-- T245 — Convites pendentes em Contas de acesso. Aditiva: só um valor novo
-- da trilha. Nenhum dado existente é apagado ou alterado.
--
--   conta.convite.reenviado — o convite de uma conta pendente foi reenviado (R-03).

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'conta.convite.reenviado';
