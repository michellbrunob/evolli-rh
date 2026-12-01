-- T222 — Reuniões 1:1 (Desenvolvimento): o registro das conversas entre
-- gestor e colaborador, os entregáveis combinados (com comentários) e os
-- lembretes aos gestores. Aditiva: só tabelas e valores de enum novos.
--
-- Isolamento por empresa: entregável aponta para (reuniao_id, empresa_id) e
-- o comentário para (entregavel_id, reuniao_id) — nada cruza de 1:1.
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql). Esta migration REVOGA UPDATE e
-- DELETE de reuniao_1a1_comentario: imutável (excluir o entregável ou a 1:1
-- apaga em cascata pela FK, como dona da tabela).

ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.reuniao.registrada';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.reuniao.alterada';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.reuniao.nota_alterada';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.reuniao.excluida';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.reuniao.entregavel_alterado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.reuniao.lembrete_criado';

-- CreateTable
CREATE TABLE "reuniao_1a1" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "colaborador_id" TEXT NOT NULL,
    "gestor_id" TEXT,
    "data" DATE NOT NULL,
    "horario" VARCHAR(5),
    "comentarios" TEXT,
    "nota_privada" TEXT,
    "nota_atualizada_em" TIMESTAMP(3),
    "registrada_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reuniao_1a1_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reuniao_1a1_entregavel" (
    "id" TEXT NOT NULL,
    "reuniao_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "responsavel" VARCHAR(20) NOT NULL,
    "prazo" DATE,
    "levar_proxima" BOOLEAN NOT NULL DEFAULT true,
    "ordem" INTEGER NOT NULL,
    "concluido_em" TIMESTAMP(3),
    "concluido_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reuniao_1a1_entregavel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reuniao_1a1_comentario" (
    "id" TEXT NOT NULL,
    "reuniao_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "entregavel_id" TEXT NOT NULL,
    "autor_id" TEXT NOT NULL,
    "texto" VARCHAR(2000) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reuniao_1a1_comentario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lembrete_1a1" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "gestor_ids" TEXT[],
    "colaborador_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "prazo_semanas" INTEGER NOT NULL,
    "reenviar" BOOLEAN NOT NULL DEFAULT true,
    "enviar_em" TIMESTAMP(3) NOT NULL,
    "situacao" VARCHAR(20) NOT NULL DEFAULT 'agendado',
    "enviado_em" TIMESTAMP(3),
    "reenviado_em" TIMESTAMP(3),
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lembrete_1a1_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reuniao_1a1_empresa_id_colaborador_id_data_idx" ON "reuniao_1a1"("empresa_id", "colaborador_id", "data");

-- CreateIndex
CREATE INDEX "reuniao_1a1_gestor_id_idx" ON "reuniao_1a1"("gestor_id");

-- CreateIndex
CREATE UNIQUE INDEX "reuniao_1a1_id_empresa_id_key" ON "reuniao_1a1"("id", "empresa_id");

-- CreateIndex
CREATE INDEX "reuniao_1a1_entregavel_reuniao_id_idx" ON "reuniao_1a1_entregavel"("reuniao_id");

-- CreateIndex
CREATE INDEX "reuniao_1a1_entregavel_empresa_id_idx" ON "reuniao_1a1_entregavel"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "reuniao_1a1_entregavel_id_reuniao_id_key" ON "reuniao_1a1_entregavel"("id", "reuniao_id");

-- CreateIndex
CREATE INDEX "reuniao_1a1_comentario_entregavel_id_idx" ON "reuniao_1a1_comentario"("entregavel_id");

-- CreateIndex
CREATE INDEX "lembrete_1a1_situacao_enviar_em_idx" ON "lembrete_1a1"("situacao", "enviar_em");

-- CreateIndex
CREATE INDEX "lembrete_1a1_empresa_id_idx" ON "lembrete_1a1"("empresa_id");

-- AddForeignKey
ALTER TABLE "reuniao_1a1" ADD CONSTRAINT "reuniao_1a1_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reuniao_1a1" ADD CONSTRAINT "reuniao_1a1_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reuniao_1a1" ADD CONSTRAINT "reuniao_1a1_gestor_id_fkey" FOREIGN KEY ("gestor_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reuniao_1a1_entregavel" ADD CONSTRAINT "reuniao_1a1_entregavel_reuniao_id_empresa_id_fkey" FOREIGN KEY ("reuniao_id", "empresa_id") REFERENCES "reuniao_1a1"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reuniao_1a1_comentario" ADD CONSTRAINT "reuniao_1a1_comentario_entregavel_id_reuniao_id_fkey" FOREIGN KEY ("entregavel_id", "reuniao_id") REFERENCES "reuniao_1a1_entregavel"("id", "reuniao_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lembrete_1a1" ADD CONSTRAINT "lembrete_1a1_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Comentário de entregável: imutável para a aplicação.
REVOKE UPDATE, DELETE ON "reuniao_1a1_comentario" FROM evolli_app;
