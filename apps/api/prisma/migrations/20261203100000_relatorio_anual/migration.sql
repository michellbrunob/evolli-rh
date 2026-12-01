-- T223 — Relatório do ano em PDF (Dashboard). Aditiva: só o valor novo da
-- trilha de auditoria para a exportação (só ids: a empresa).
--
-- PRIVILÉGIOS: nenhum GRANT novo.

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'dashboard.relatorio_anual.exportado';
