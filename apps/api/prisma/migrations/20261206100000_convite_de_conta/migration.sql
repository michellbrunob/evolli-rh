-- T226 — E-mails do sistema, etapa 1 (acesso): o convite de conta do painel.
-- Aditiva: só um valor novo da trilha. O link do convite reaproveita
-- access_password_reset_token (7 dias, uso único); nada é removido.
--
-- PRIVILÉGIOS: nenhum GRANT novo.

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'conta.convite.enviado';
