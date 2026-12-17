-- T258 — entrega 1 da paridade: exclusão lógica da folha não fechada e mês do
-- pagamento explícito na configuração.

ALTER TYPE "AuditAction" ADD VALUE 'folha.excluida';

-- Mês do pagamento: true = mês seguinte ao da competência; false = mesmo mês.
-- Nulo nas configurações antigas (o pagamento seguia a comparação com o
-- dia do fechamento).
ALTER TABLE "folha_configuracao" ADD COLUMN "pagamento_mes_seguinte" BOOLEAN;

-- Exclusão lógica: a folha excluída some da lista e a competência volta a
-- "não criada"; os registros ficam para a trilha (o app não apaga linhas).
ALTER TABLE "folha_pagamento" ADD COLUMN "excluida_em" TIMESTAMP(3);
ALTER TABLE "folha_pagamento" ADD COLUMN "excluida_por_id" TEXT;

-- Uma folha viva por competência; as excluídas não contam.
DROP INDEX "folha_pagamento_empresa_id_competencia_key";
CREATE UNIQUE INDEX "folha_pagamento_viva_key" ON "folha_pagamento"("empresa_id", "competencia") WHERE "excluida_em" IS NULL;
CREATE INDEX "folha_pagamento_empresa_id_competencia_idx" ON "folha_pagamento"("empresa_id", "competencia");

-- Só a folha não fechada pode ser excluída.
ALTER TABLE "folha_pagamento"
  ADD CONSTRAINT "folha_pagamento_exclusao_check" CHECK ("excluida_em" IS NULL OR "situacao" <> 'fechada');
