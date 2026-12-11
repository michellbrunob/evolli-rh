-- T253 — Segurança › Sessões no sistema: leitura da lista de sessões válidas
-- de todas as contas pelo master técnico (no máximo um evento a cada 5 min
-- por conta). Só o fato; nunca token, IP ou navegador de quem aparece.
ALTER TYPE "AuditAction" ADD VALUE 'acesso.sessoes.consultadas';
