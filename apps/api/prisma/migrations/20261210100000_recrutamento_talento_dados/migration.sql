-- T231 — Recrutamento (R-107): o RH corrige os dados da pessoa no perfil do
-- banco de talentos. Aditiva: só um valor novo da trilha (só ids). Nenhum
-- dado existente é apagado ou alterado.
--
-- PRIVILÉGIOS: nenhum GRANT novo.

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.talento.dados_corrigidos';
