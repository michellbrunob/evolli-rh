-- ---------------------------------------------------------------------------
-- T247 (AJ-14) — "Certidão de quitação eleitoral" na lista de documentos do
-- colaborador (pedida pela empresa, obrigatória no CLT). Migration ADITIVA:
-- só o valor novo do enum.
-- ---------------------------------------------------------------------------

-- AlterEnum
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'quitacao_eleitoral';
