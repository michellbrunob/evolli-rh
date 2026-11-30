-- T219 — Comentários da ficha do colaborador (RH e DP).
--
-- `colaborador_comentario`: o comentário, na empresa, com HTML já limpo no
-- servidor. Só o autor edita; excluir é lógico (`removido_em`).
-- `colaborador_comentario_versao`: o conteúdo anterior de cada edição.
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql). Esta migration REVOGA:
--   - DELETE de colaborador_comentario: a exclusão é lógica;
--   - UPDATE e DELETE de colaborador_comentario_versao: imutável.

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.comentario.criado';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.comentario.alterado';
ALTER TYPE "AuditAction" ADD VALUE 'pessoas.comentario.removido';

-- CreateTable
CREATE TABLE "colaborador_comentario" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "colaborador_id" TEXT NOT NULL,
    "autor_id" TEXT NOT NULL,
    "conteudo" VARCHAR(20000) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editado_em" TIMESTAMP(3),
    "removido_em" TIMESTAMP(3),
    "removido_por_id" TEXT,

    CONSTRAINT "colaborador_comentario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "colaborador_comentario_versao" (
    "id" TEXT NOT NULL,
    "comentario_id" TEXT NOT NULL,
    "conteudo" VARCHAR(20000) NOT NULL,
    "substituido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "substituido_por_id" TEXT NOT NULL,

    CONSTRAINT "colaborador_comentario_versao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "colaborador_comentario_colaborador_id_empresa_id_criado_em_idx" ON "colaborador_comentario"("colaborador_id", "empresa_id", "criado_em" DESC);

-- CreateIndex
CREATE INDEX "colaborador_comentario_versao_comentario_id_idx" ON "colaborador_comentario_versao"("comentario_id");

-- AddForeignKey
ALTER TABLE "colaborador_comentario" ADD CONSTRAINT "colaborador_comentario_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "colaborador_comentario" ADD CONSTRAINT "colaborador_comentario_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "colaborador_comentario_versao" ADD CONSTRAINT "colaborador_comentario_versao_comentario_id_fkey" FOREIGN KEY ("comentario_id") REFERENCES "colaborador_comentario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Privilégios: exclusão lógica e versões imutáveis.
REVOKE DELETE ON TABLE "colaborador_comentario" FROM evolli_app;
REVOKE UPDATE, DELETE ON TABLE "colaborador_comentario_versao" FROM evolli_app;
