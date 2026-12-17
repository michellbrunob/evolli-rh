-- T266 — a parte da empresa nos benefícios de cada pessoa, gravada quando a
-- folha fecha e apagada quando reabre. Só para o custo do Dashboard: não
-- muda o líquido nem os totais da folha. Aditiva; folha já fechada fica nula.
ALTER TABLE "folha_pessoa"
  ADD COLUMN "beneficios_empresa" DECIMAL(12,2),
  ADD CONSTRAINT "folha_pessoa_beneficios_empresa_check"
    CHECK ("beneficios_empresa" IS NULL OR "beneficios_empresa" >= 0);
