-- T241 — Módulo Roadmap. Aditiva: duas tabelas novas, um tipo novo e
-- valores novos da trilha. Nenhum dado existente é apagado ou alterado.
--
--   roadmap_item     — item do quadro (número sequencial), nascido de uma
--                      sugestão; situação, destaque e o texto original.
--   roadmap_curtida  — uma curtida por conta e item.
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql, inclusive para a sequência).

-- CreateEnum
CREATE TYPE "SituacaoItemRoadmap" AS ENUM ('pendente', 'ideias', 'planejado', 'em_desenvolvimento', 'entregue', 'recusado');

-- AlterEnum

ALTER TYPE "AuditAction" ADD VALUE 'roadmap.sugestao.enviada';
ALTER TYPE "AuditAction" ADD VALUE 'roadmap.item.alterado';
ALTER TYPE "AuditAction" ADD VALUE 'roadmap.item.recusado';
ALTER TYPE "AuditAction" ADD VALUE 'roadmap.item.excluido';

-- CreateTable
CREATE TABLE "roadmap_item" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "titulo" VARCHAR(100) NOT NULL,
    "descricao" VARCHAR(500),
    "texto_original" VARCHAR(500) NOT NULL,
    "situacao" "SituacaoItemRoadmap" NOT NULL DEFAULT 'pendente',
    "destaque" BOOLEAN NOT NULL DEFAULT false,
    "sugerido_por_id" TEXT,
    "empresa_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roadmap_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roadmap_curtida" (
    "item_id" TEXT NOT NULL,
    "conta_id" TEXT NOT NULL,
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roadmap_curtida_pkey" PRIMARY KEY ("item_id","conta_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roadmap_item_numero_key" ON "roadmap_item"("numero");

-- CreateIndex
CREATE INDEX "roadmap_item_situacao_criado_em_idx" ON "roadmap_item"("situacao", "criado_em");

-- CreateIndex
CREATE INDEX "roadmap_curtida_conta_id_idx" ON "roadmap_curtida"("conta_id");

-- AddForeignKey
ALTER TABLE "roadmap_item" ADD CONSTRAINT "roadmap_item_sugerido_por_id_fkey" FOREIGN KEY ("sugerido_por_id") REFERENCES "access_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roadmap_curtida" ADD CONSTRAINT "roadmap_curtida_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "roadmap_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roadmap_curtida" ADD CONSTRAINT "roadmap_curtida_conta_id_fkey" FOREIGN KEY ("conta_id") REFERENCES "access_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

