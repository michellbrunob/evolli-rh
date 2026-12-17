-- T258 (entrega 7) — holerites da folha (P-47 a P-52): envio do PDF da
-- contabilidade, um holerite por pessoa, conferência e publicação no Portal.
-- Aditiva. O que a pessoa lê continua em documento_colaborador.

-- CreateEnum
CREATE TYPE "TipoHolerite" AS ENUM ('mensal', 'adiantamento', 'decimo_primeira', 'decimo_segunda', 'ferias', 'plr');

-- CreateEnum
CREATE TYPE "OrigemHolerite" AS ENUM ('contabilidade', 'individual');

-- CreateEnum
CREATE TYPE "SituacaoHolerite" AS ENUM ('em_conferencia', 'conferido', 'no_portal', 'substituido', 'retirado', 'descartado');

-- CreateEnum
CREATE TYPE "AcaoNoHolerite" AS ENUM ('abriu', 'confirmou');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'folha.holerite.enviado';
ALTER TYPE "AuditAction" ADD VALUE 'folha.holerite.consultado';
ALTER TYPE "AuditAction" ADD VALUE 'folha.holerite.conferido';
ALTER TYPE "AuditAction" ADD VALUE 'folha.holerite.desconferido';
ALTER TYPE "AuditAction" ADD VALUE 'folha.holerite.ligado';
ALTER TYPE "AuditAction" ADD VALUE 'folha.holerite.descartado';
ALTER TYPE "AuditAction" ADD VALUE 'folha.holerite.publicado';
ALTER TYPE "AuditAction" ADD VALUE 'folha.holerite.retirado';
ALTER TYPE "AuditAction" ADD VALUE 'folha.holerite.lembrado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.holerite.confirmado';

-- AlterTable
ALTER TABLE "documento_colaborador" ADD COLUMN     "tipo_holerite" "TipoHolerite";

-- CreateTable
CREATE TABLE "holerite_envio" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "competencia" DATE NOT NULL,
    "origem" "OrigemHolerite" NOT NULL,
    "tipo" "TipoHolerite" NOT NULL,
    "arquivos" JSONB NOT NULL,
    "paginas_total" INTEGER NOT NULL,
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "holerite_envio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holerite" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "competencia" DATE NOT NULL,
    "envio_id" TEXT NOT NULL,
    "colaborador_id" TEXT,
    "tipo" "TipoHolerite" NOT NULL,
    "origem" "OrigemHolerite" NOT NULL,
    "situacao" "SituacaoHolerite" NOT NULL DEFAULT 'em_conferencia',
    "versao" INTEGER,
    "chave" TEXT NOT NULL,
    "guardado" BOOLEAN NOT NULL DEFAULT false,
    "tamanho_bytes" INTEGER NOT NULL,
    "hash_sha256" TEXT NOT NULL,
    "arquivo_origem" VARCHAR(255) NOT NULL,
    "paginas" INTEGER[],
    "leitura" JSONB NOT NULL,
    "conferido_em" TIMESTAMP(3),
    "conferido_por_id" TEXT,
    "conferido_com_diferenca" BOOLEAN NOT NULL DEFAULT false,
    "publicado_em" TIMESTAMP(3),
    "publicado_por_id" TEXT,
    "pedir_confirmacao" BOOLEAN NOT NULL DEFAULT false,
    "documento_id" TEXT,
    "versao_documento_id" TEXT,
    "encerrado_em" TIMESTAMP(3),
    "encerrado_por_id" TEXT,
    "motivo" VARCHAR(300),
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "holerite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "holerite_acao" (
    "id" TEXT NOT NULL,
    "holerite_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "acao" "AcaoNoHolerite" NOT NULL,
    "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "holerite_acao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "holerite_envio_empresa_id_competencia_idx" ON "holerite_envio"("empresa_id", "competencia");

-- CreateIndex
CREATE UNIQUE INDEX "holerite_envio_id_empresa_id_key" ON "holerite_envio"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "holerite_chave_key" ON "holerite"("chave");

-- CreateIndex
CREATE UNIQUE INDEX "holerite_versao_documento_id_key" ON "holerite"("versao_documento_id");

-- CreateIndex
CREATE INDEX "holerite_empresa_id_competencia_idx" ON "holerite"("empresa_id", "competencia");

-- CreateIndex
CREATE INDEX "holerite_colaborador_id_idx" ON "holerite"("colaborador_id");

-- CreateIndex
CREATE UNIQUE INDEX "holerite_id_empresa_id_key" ON "holerite"("id", "empresa_id");

-- CreateIndex
CREATE INDEX "holerite_acao_holerite_id_idx" ON "holerite_acao"("holerite_id");

-- AddForeignKey
ALTER TABLE "holerite_envio" ADD CONSTRAINT "holerite_envio_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holerite" ADD CONSTRAINT "holerite_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holerite" ADD CONSTRAINT "holerite_envio_id_empresa_id_fkey" FOREIGN KEY ("envio_id", "empresa_id") REFERENCES "holerite_envio"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holerite" ADD CONSTRAINT "holerite_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holerite" ADD CONSTRAINT "holerite_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "documento_colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holerite" ADD CONSTRAINT "holerite_versao_documento_id_fkey" FOREIGN KEY ("versao_documento_id") REFERENCES "versao_documento_colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "holerite_acao" ADD CONSTRAINT "holerite_acao_holerite_id_empresa_id_fkey" FOREIGN KEY ("holerite_id", "empresa_id") REFERENCES "holerite"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Os holerites já enviados pela ficha são os mensais.
UPDATE "documento_colaborador" SET "tipo_holerite" = 'mensal' WHERE "categoria"::text = 'holerite';

ALTER TABLE "documento_colaborador"
  ADD CONSTRAINT "documento_colaborador_tipo_holerite_check"
  CHECK (("categoria"::text = 'holerite') = ("tipo_holerite" IS NOT NULL));

-- Um holerite ativo por pessoa, empresa, competência E TIPO: o recibo de
-- férias ou do 13º fica ao lado do mensal (antes, T224: um por competência).
DROP INDEX "documento_colaborador_holerite_competencia_unico";
CREATE UNIQUE INDEX "documento_colaborador_holerite_competencia_unico"
  ON "documento_colaborador" ("colaborador_id", "empresa_id", "competencia", "tipo_holerite")
  WHERE "categoria" = 'holerite' AND "removido_em" IS NULL;

-- Um em conferência (ou conferido) por pessoa, tipo e competência…
CREATE UNIQUE INDEX "holerite_em_conferencia_key"
  ON "holerite"("empresa_id", "competencia", "tipo", "colaborador_id")
  WHERE "colaborador_id" IS NOT NULL AND "situacao" IN ('em_conferencia', 'conferido');

-- … e um no Portal.
CREATE UNIQUE INDEX "holerite_no_portal_key"
  ON "holerite"("empresa_id", "competencia", "tipo", "colaborador_id")
  WHERE "situacao" = 'no_portal';

ALTER TABLE "holerite"
  ADD CONSTRAINT "holerite_forma_check"
  CHECK (
    "tamanho_bytes" BETWEEN 1 AND 10485760
    AND "hash_sha256" ~ '^[0-9a-f]{64}$'
    AND "chave" ~ '^v1/empresas/[0-9a-f-]{36}/holerites/[0-9a-f-]{36}/[0-9a-f-]{36}$'
    AND cardinality("paginas") BETWEEN 1 AND 500
    AND ("colaborador_id" IS NULL) = ("versao" IS NULL)
    AND EXTRACT(DAY FROM "competencia") = 1
  ),
  -- Sem dono ou sem conferência, nada chega ao Portal.
  ADD CONSTRAINT "holerite_publicacao_check"
  CHECK (
    "situacao" NOT IN ('conferido', 'no_portal')
    OR ("colaborador_id" IS NOT NULL AND "conferido_em" IS NOT NULL AND "guardado")
  ),
  ADD CONSTRAINT "holerite_no_portal_check"
  CHECK (
    "situacao" <> 'no_portal'
    OR ("publicado_em" IS NOT NULL AND "documento_id" IS NOT NULL AND "versao_documento_id" IS NOT NULL)
  );
