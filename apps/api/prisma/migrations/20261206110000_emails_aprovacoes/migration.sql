-- T226 — E-mails do sistema, etapa 2 (aprovações): valores novos da trilha
-- para a conta bancária salva pelo Portal (grava na hora) e para a escolha
-- do comunicado de férias (enviar / não enviar). Aditiva; nada é removido.
--
-- PRIVILÉGIOS: nenhum GRANT novo.

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'portal.conta_bancaria.gravada';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.ferias.comunicado_enviado';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.ferias.comunicado_nao_enviado';
