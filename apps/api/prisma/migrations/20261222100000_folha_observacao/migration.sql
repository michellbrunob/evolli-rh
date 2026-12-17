-- T258 (paridade, entrega 5) — observação do RH para a contabilidade, por
-- pessoa e por folha (P-41). Só RH, DP e contabilidade veem; vai no PDF da
-- prévia. Texto livre, até 1.000 caracteres (a API recusa acima disso).
ALTER TABLE "folha_pessoa" ADD COLUMN "observacao" TEXT;

-- Trilha da observação (sem o texto).
ALTER TYPE "AuditAction" ADD VALUE 'folha.pessoa.observacao_alterada';
