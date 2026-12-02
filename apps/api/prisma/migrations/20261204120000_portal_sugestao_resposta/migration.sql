-- T224 — a pessoa responde pelo Portal à sugestão de outras datas (T215).
-- Aditiva: só valores novos na trilha de auditoria.
ALTER TYPE "AuditAction" ADD VALUE 'portal.ausencia.sugestao_aceita';
ALTER TYPE "AuditAction" ADD VALUE 'portal.ausencia.sugestao_recusada';
