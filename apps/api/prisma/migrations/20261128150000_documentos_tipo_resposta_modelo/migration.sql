-- ---------------------------------------------------------------------------
-- T217 (1ª revisão, R1-06) — tipo próprio da empresa com as opções de envio.
-- Migration ADITIVA (2026-11-28).
--
-- - Como a pessoa responde: arquivo (formatos aceitos por tipo, pedir frente
--   e verso) ou texto/número (um valor curto, sem arquivo).
-- - Arquivo-modelo do tipo para baixar (PDF, DOC ou DOCX), no mesmo
--   armazenamento privado e com o mesmo antivírus dos documentos; só o
--   arquivo aprovado é gravado.
-- - Frente e verso: dois documentos ligados ao mesmo tipo, um por lado.
-- - Resposta em texto: a versão guarda o valor, sem objeto no armazenamento
--   (chave, formato, tamanho e hash nulos).
-- Os tipos já criados ficam "arquivo", com PDF, JPG e PNG, sem frente e
-- verso e sem modelo.
-- ---------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "RespostaTipoDocumento" AS ENUM ('arquivo', 'texto');

-- CreateEnum
CREATE TYPE "LadoDocumento" AS ENUM ('frente', 'verso');

-- AlterTable
ALTER TABLE "tipo_documento_personalizado" ADD COLUMN     "formatos" "FormatoDocumentoColaborador"[] DEFAULT ARRAY['pdf', 'jpg', 'png']::"FormatoDocumentoColaborador"[],
ADD COLUMN     "frente_verso" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "modelo_chave" TEXT,
ADD COLUMN     "modelo_enviado_em" TIMESTAMP(3),
ADD COLUMN     "modelo_enviado_por_id" TEXT,
ADD COLUMN     "modelo_formato" "FormatoDocumentoColaborador",
ADD COLUMN     "modelo_hash_sha256" TEXT,
ADD COLUMN     "modelo_nome_original" VARCHAR(255),
ADD COLUMN     "modelo_tamanho_bytes" INTEGER,
ADD COLUMN     "resposta" "RespostaTipoDocumento" NOT NULL DEFAULT 'arquivo';

-- AlterTable
ALTER TABLE "documento_colaborador" ADD COLUMN     "lado" "LadoDocumento";

-- AlterTable
ALTER TABLE "versao_documento_colaborador" ADD COLUMN     "valor_texto" VARCHAR(200),
ALTER COLUMN "chave" DROP NOT NULL,
ALTER COLUMN "formato" DROP NOT NULL,
ALTER COLUMN "tamanho_bytes" DROP NOT NULL,
ALTER COLUMN "hash_sha256" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "tipo_documento_personalizado_modelo_chave_key" ON "tipo_documento_personalizado"("modelo_chave");

-- AddForeignKey
ALTER TABLE "tipo_documento_personalizado" ADD CONSTRAINT "tipo_documento_personalizado_modelo_enviado_por_id_fkey" FOREIGN KEY ("modelo_enviado_por_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Regras de forma (o Prisma não as declara; ficam só no banco).
ALTER TABLE "tipo_documento_personalizado"
  ADD CONSTRAINT "tipo_documento_personalizado_formatos_check"
    CHECK ("formatos" IS NOT NULL AND cardinality("formatos") > 0),
  -- Texto: sem frente e verso e sem modelo.
  ADD CONSTRAINT "tipo_documento_personalizado_resposta_check"
    CHECK ("resposta"::text = 'arquivo' OR ("frente_verso" = false AND "modelo_chave" IS NULL)),
  -- Modelo: tudo ou nada, só PDF, DOC ou DOCX, até 10 MB.
  ADD CONSTRAINT "tipo_documento_personalizado_modelo_check"
    CHECK (
      ("modelo_chave" IS NULL
        AND "modelo_formato" IS NULL
        AND "modelo_tamanho_bytes" IS NULL
        AND "modelo_hash_sha256" IS NULL
        AND "modelo_nome_original" IS NULL
        AND "modelo_enviado_em" IS NULL
        AND "modelo_enviado_por_id" IS NULL)
      OR ("modelo_chave" ~ '^v1/empresas/[0-9a-f-]{36}/tipos-documento/[0-9a-f-]{36}/modelo/[0-9a-f-]{36}$'
        AND "modelo_formato"::text IN ('pdf', 'doc', 'docx')
        AND "modelo_tamanho_bytes" BETWEEN 1 AND 10485760
        AND "modelo_hash_sha256" ~ '^[0-9a-f]{64}$'
        AND "modelo_enviado_em" IS NOT NULL
        AND "modelo_enviado_por_id" IS NOT NULL)
    );

-- Lado só no tipo próprio.
ALTER TABLE "documento_colaborador"
  ADD CONSTRAINT "documento_colaborador_lado_check"
    CHECK ("lado" IS NULL OR "categoria"::text = 'personalizado');

-- A versão é um arquivo (chave, formato, tamanho e hash) OU um valor em
-- texto (só no tipo próprio; conferido pela aplicação), nunca os dois.
ALTER TABLE "versao_documento_colaborador"
  DROP CONSTRAINT "versao_documento_colaborador_forma_check";
ALTER TABLE "versao_documento_colaborador"
  ADD CONSTRAINT "versao_documento_colaborador_forma_check"
  CHECK (
    "numero" >= 1
    AND (("estado" = 'em_verificacao') = ("verificado_em" IS NULL))
    AND (
      ("valor_texto" IS NULL
        AND "chave" IS NOT NULL
        AND "formato" IS NOT NULL
        AND "tamanho_bytes" BETWEEN 1 AND 10485760
        AND "hash_sha256" ~ '^[0-9a-f]{64}$'
        AND "chave" ~ '^v1/empresas/[0-9a-f-]{36}/colaboradores/[0-9a-f-]{36}/documentos/[0-9a-f-]{36}/[0-9a-f-]{36}$')
      OR ("valor_texto" IS NOT NULL
        AND char_length(btrim("valor_texto")) BETWEEN 1 AND 200
        AND "chave" IS NULL
        AND "formato" IS NULL
        AND "tamanho_bytes" IS NULL
        AND "hash_sha256" IS NULL
        AND "estado" = 'aprovado')
    )
  );
