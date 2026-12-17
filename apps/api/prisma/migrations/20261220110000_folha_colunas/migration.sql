-- T258 — entrega 2 da paridade: as rubricas viram as colunas da folha da
-- empresa (grupo, formato, incidências, ordem, origem), com exclusão que
-- preserva os valores e o retrato das colunas no fechamento.

ALTER TYPE "AuditAction" ADD VALUE 'folha.colunas.salvas';

CREATE TYPE "GrupoColunaFolha" AS ENUM ('ganhos', 'adicionais', 'descontos', 'empresa');
CREATE TYPE "FormatoColunaFolha" AS ENUM ('moeda', 'quantidade');
CREATE TYPE "OrigemColunaFolha" AS ENUM ('cadastro', 'lei', 'beneficios', 'padrao', 'rh');

ALTER TABLE "folha_rubrica"
  ADD COLUMN "grupo" "GrupoColunaFolha",
  ADD COLUMN "formato" "FormatoColunaFolha" NOT NULL DEFAULT 'moeda',
  ADD COLUMN "incide_inss" BOOLEAN,
  ADD COLUMN "incide_irrf" BOOLEAN,
  ADD COLUMN "incide_fgts" BOOLEAN,
  ADD COLUMN "ordem" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "origem" "OrigemColunaFolha" NOT NULL DEFAULT 'rh',
  ADD COLUMN "editavel" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "excluida_em" TIMESTAMP(3),
  ADD COLUMN "excluida_por_id" TEXT;

-- Grupo pela natureza; as do sistema pela origem conhecida.
UPDATE "folha_rubrica" SET "grupo" = CASE "natureza"
  WHEN 'provento' THEN 'ganhos'::"GrupoColunaFolha"
  WHEN 'desconto' THEN 'descontos'::"GrupoColunaFolha"
  ELSE 'empresa'::"GrupoColunaFolha" END;
UPDATE "folha_rubrica" SET "origem" = 'cadastro', "ordem" = 1,
  "incide_inss" = true, "incide_irrf" = true, "incide_fgts" = true
  WHERE "sistema" AND "codigo" = 'SALARIO_BASE';
UPDATE "folha_rubrica" SET "origem" = 'beneficios', "grupo" = 'adicionais', "ordem" = 9
  WHERE "sistema" AND "codigo" = 'BENEFICIO_ADICIONAL';
UPDATE "folha_rubrica" SET "origem" = 'beneficios', "ordem" = 9
  WHERE "sistema" AND "codigo" = 'BENEFICIO_DESCONTO';
UPDATE "folha_rubrica" SET "origem" = 'lei', "ordem" = 1 WHERE "sistema" AND "codigo" = 'INSS';
UPDATE "folha_rubrica" SET "origem" = 'lei', "ordem" = 2 WHERE "sistema" AND "codigo" = 'IRRF';
UPDATE "folha_rubrica" SET "origem" = 'lei', "ordem" = 1 WHERE "sistema" AND "codigo" = 'FGTS';
UPDATE "folha_rubrica" r SET "ordem" = 20 + x.n FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "empresa_id", "grupo" ORDER BY "nome") AS n
  FROM "folha_rubrica" WHERE NOT "sistema") x WHERE r."id" = x."id";
ALTER TABLE "folha_rubrica" ALTER COLUMN "grupo" SET NOT NULL;

-- A natureza acompanha o grupo.
ALTER TABLE "folha_rubrica"
  ADD CONSTRAINT "folha_rubrica_grupo_natureza_check" CHECK (
    ("grupo" IN ('ganhos', 'adicionais') AND "natureza" = 'provento') OR
    ("grupo" = 'descontos' AND "natureza" = 'desconto') OR
    ("grupo" = 'empresa' AND "natureza" = 'informativa')),
  ADD CONSTRAINT "folha_rubrica_exclusao_check" CHECK ("excluida_em" IS NULL OR "origem" = 'rh');

-- Versão das colunas da empresa (salvar é uma operação só, com conflito).
ALTER TABLE "folha_configuracao" ADD COLUMN "colunas_versao" INTEGER NOT NULL DEFAULT 0;

-- Retrato das colunas fora dos totais no fechamento (nulo = colunas de hoje).
ALTER TABLE "folha_pagamento" ADD COLUMN "colunas_fora" JSONB;
