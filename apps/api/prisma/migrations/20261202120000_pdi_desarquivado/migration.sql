-- T222 (revisão dos menus) — desarquivar o PDI: a ação de trilha nova.
-- Aditiva: só um valor de enum. PRIVILÉGIOS: nenhum GRANT novo.

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.desarquivado';
