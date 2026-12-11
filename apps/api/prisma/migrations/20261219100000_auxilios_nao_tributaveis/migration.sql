-- T247 (AJ-13) — auxílios não tributáveis no contrato do vínculo: mobilidade,
-- educação, alimentação e home office. Valores mensais por pessoa, que vêm
-- no holerite e somam ao salário líquido (sem INSS nem IRRF). Aditiva: só
-- colunas novas, opcionais; nenhum dado existente é apagado ou alterado.

-- AlterTable
ALTER TABLE "contrato_vinculo"
  ADD COLUMN "auxilio_mobilidade" DECIMAL(12,2),
  ADD COLUMN "auxilio_educacao" DECIMAL(12,2),
  ADD COLUMN "auxilio_alimentacao" DECIMAL(12,2),
  ADD COLUMN "auxilio_home_office" DECIMAL(12,2);

ALTER TABLE "contrato_vinculo"
  ADD CONSTRAINT "contrato_vinculo_auxilios_nao_negativos_check" CHECK (
    ("auxilio_mobilidade" IS NULL OR "auxilio_mobilidade" >= 0)
    AND ("auxilio_educacao" IS NULL OR "auxilio_educacao" >= 0)
    AND ("auxilio_alimentacao" IS NULL OR "auxilio_alimentacao" >= 0)
    AND ("auxilio_home_office" IS NULL OR "auxilio_home_office" >= 0)
  );
