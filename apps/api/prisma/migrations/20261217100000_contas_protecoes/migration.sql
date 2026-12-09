-- T242 — Permissões de acesso: proteções de conta e credencial. Aditiva:
-- só valores novos da trilha. Nenhum dado existente é apagado ou alterado.
--
--   conta.reativada       — conta desativada voltou a valer (R-223);
--   conta.senha.alterada  — a própria pessoa trocou a senha no painel (R-225).

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'conta.reativada';
ALTER TYPE "AuditAction" ADD VALUE 'conta.senha.alterada';
