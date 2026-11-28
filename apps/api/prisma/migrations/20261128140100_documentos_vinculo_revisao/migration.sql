-- ---------------------------------------------------------------------------
-- T217 — documentos por vínculo, tipos próprios da empresa e revisão.
-- Migration ADITIVA, parte 2 de 2 (2026-11-28).
--
-- - Catálogo de tipos próprios da empresa (`tipo_documento_personalizado`):
--   nome, orientação, grupo, vínculos e obrigatoriedade; nunca se apaga,
--   arquiva.
-- - Documento `personalizado` aponta para um tipo da MESMA empresa (FK
--   composta), e só ele aponta.
-- - Revisão humana por versão: origem (RH ou portal), situação, quem e
--   quando revisou e o motivo (obrigatório ao reprovar ou pedir correção).
--   As versões já gravadas vieram do RH: ficam `rh` e `aprovado`.
-- ---------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "GrupoDocumentoColaborador" AS ENUM ('lei', 'empresa', 'se_tiver');

-- CreateEnum
CREATE TYPE "SituacaoRevisaoDocumento" AS ENUM ('aguardando_revisao', 'aprovado', 'reprovado', 'correcao_pedida');

-- CreateEnum
CREATE TYPE "OrigemEnvioDocumento" AS ENUM ('rh', 'portal');

-- AlterTable
ALTER TABLE "documento_colaborador" ADD COLUMN     "tipo_personalizado_id" TEXT;

-- AlterTable
ALTER TABLE "versao_documento_colaborador" ADD COLUMN     "motivo_revisao" VARCHAR(500),
ADD COLUMN     "origem" "OrigemEnvioDocumento" NOT NULL DEFAULT 'rh',
ADD COLUMN     "revisado_em" TIMESTAMP(3),
ADD COLUMN     "revisado_por_id" TEXT,
ADD COLUMN     "revisao" "SituacaoRevisaoDocumento" NOT NULL DEFAULT 'aprovado';

-- CreateTable
CREATE TABLE "tipo_documento_personalizado" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "orientacao" VARCHAR(200),
    "grupo" "GrupoDocumentoColaborador" NOT NULL,
    "vinculos" "TipoVinculo"[],
    "obrigatorio" BOOLEAN NOT NULL DEFAULT false,
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    "arquivado_em" TIMESTAMP(3),
    "arquivado_por_id" TEXT,

    CONSTRAINT "tipo_documento_personalizado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tipo_documento_personalizado_empresa_id_idx" ON "tipo_documento_personalizado"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "tipo_documento_personalizado_id_empresa_id_key" ON "tipo_documento_personalizado"("id", "empresa_id");

-- AddForeignKey
ALTER TABLE "tipo_documento_personalizado" ADD CONSTRAINT "tipo_documento_personalizado_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tipo_documento_personalizado" ADD CONSTRAINT "tipo_documento_personalizado_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tipo_documento_personalizado" ADD CONSTRAINT "tipo_documento_personalizado_arquivado_por_id_fkey" FOREIGN KEY ("arquivado_por_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documento_colaborador" ADD CONSTRAINT "documento_colaborador_tipo_personalizado_id_empresa_id_fkey" FOREIGN KEY ("tipo_personalizado_id", "empresa_id") REFERENCES "tipo_documento_personalizado"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "versao_documento_colaborador" ADD CONSTRAINT "versao_documento_colaborador_revisado_por_id_fkey" FOREIGN KEY ("revisado_por_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Regras de forma (o Prisma não as declara; ficam só no banco).
ALTER TABLE "tipo_documento_personalizado"
  ADD CONSTRAINT "tipo_documento_personalizado_nome_check"
    CHECK (length(btrim("nome")) > 0),
  ADD CONSTRAINT "tipo_documento_personalizado_vinculos_check"
    CHECK (cardinality("vinculos") > 0),
  ADD CONSTRAINT "tipo_documento_personalizado_arquivamento_check"
    CHECK (("arquivado_em" IS NULL) = ("arquivado_por_id" IS NULL));

ALTER TABLE "documento_colaborador"
  ADD CONSTRAINT "documento_colaborador_tipo_personalizado_check"
    CHECK (("categoria"::text = 'personalizado') = ("tipo_personalizado_id" IS NOT NULL));

ALTER TABLE "versao_documento_colaborador"
  ADD CONSTRAINT "versao_documento_colaborador_motivo_revisao_check"
    CHECK (
      ("revisao"::text IN ('reprovado', 'correcao_pedida'))
        = ("motivo_revisao" IS NOT NULL AND length(btrim("motivo_revisao")) > 0)
    ),
  ADD CONSTRAINT "versao_documento_colaborador_revisor_check"
    CHECK ("revisao"::text <> 'aguardando_revisao' OR ("revisado_por_id" IS NULL AND "revisado_em" IS NULL));
