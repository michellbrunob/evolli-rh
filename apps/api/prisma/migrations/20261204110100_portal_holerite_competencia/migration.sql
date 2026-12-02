-- T224 (paridade) — um holerite ativo por pessoa, empresa e competência.
-- Separada da anterior: o valor 'holerite' do enum precisa estar confirmado
-- antes de aparecer num índice. Aditiva.

-- Um holerite ativo por pessoa, empresa e competência.
CREATE UNIQUE INDEX "documento_colaborador_holerite_competencia_unico"
    ON "documento_colaborador" ("colaborador_id", "empresa_id", "competencia")
    WHERE "categoria" = 'holerite' AND "removido_em" IS NULL;
