-- T258 (entrega 5) — INSS e IRRF agora podem vir do cálculo de conferência:
-- o nome da coluna não diz mais "informado pela contabilidade". Só troca o
-- nome padrão; nome mudado pela empresa fica como está.
UPDATE "folha_rubrica" SET "nome" = "codigo"
WHERE "sistema" AND "codigo" IN ('INSS', 'IRRF')
  AND "nome" = "codigo" || ' (informado pela contabilidade)';
