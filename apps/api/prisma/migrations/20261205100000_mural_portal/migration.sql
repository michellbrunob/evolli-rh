-- T225 — Mural do Portal. Aditiva: tipos, tabelas e valores novos da trilha.
--
--   mural_publicacao     — comunicado, evento ou enquete, em nome da empresa.
--   mural_anexo          — o arquivo único (foto, vídeo ou PDF), já aprovado
--                          pelo antivírus; só ids na chave do objeto.
--   mural_opcao / mural_voto, mural_presenca, mural_curtida,
--   mural_visualizacao, mural_comentario — as interações.
--   mural_imagem_fixada  — uma imagem por empresa, com link opcional.
--   mural_visita         — a última visita da conta (contador de novidades).
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql). Curtidas, votos, respostas de
-- presença e visualizações são desfeitos com DELETE; a publicação e o
-- comentário são excluídos na linha (lógico).

-- CreateEnum
CREATE TYPE "TipoPublicacaoMural" AS ENUM ('comunicado', 'evento', 'enquete');

-- CreateEnum
CREATE TYPE "TipoAnexoMural" AS ENUM ('imagem', 'video', 'pdf');

-- CreateEnum
CREATE TYPE "FormatoEventoMural" AS ENUM ('local', 'online');

-- CreateEnum
CREATE TYPE "PresencaMural" AS ENUM ('vou', 'talvez', 'nao_vou');

-- AlterEnum

ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.publicada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.editada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.fixada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.desafixada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.enquete_encerrada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.enquete_reaberta';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.excluida';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.comentario_moderado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.imagem_alterada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.imagem_removida';

-- CreateTable
CREATE TABLE "mural_publicacao" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo" "TipoPublicacaoMural" NOT NULL,
    "titulo" VARCHAR(200),
    "texto" VARCHAR(5000),
    "importante" BOOLEAN NOT NULL DEFAULT false,
    "fixada_em" TIMESTAMP(3),
    "anexo_id" TEXT,
    "evento_inicio" TIMESTAMP(3),
    "evento_fim" TIMESTAMP(3),
    "evento_formato" "FormatoEventoMural",
    "evento_local" VARCHAR(120),
    "enquete_multipla" BOOLEAN NOT NULL DEFAULT false,
    "enquete_anonima" BOOLEAN NOT NULL DEFAULT true,
    "enquete_encerra_em" TIMESTAMP(3),
    "enquete_encerrada_em" TIMESTAMP(3),
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editado_em" TIMESTAMP(3),
    "excluida_em" TIMESTAMP(3),
    "excluida_por_id" TEXT,

    CONSTRAINT "mural_publicacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mural_anexo" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo" "TipoAnexoMural" NOT NULL,
    "formato" VARCHAR(10) NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "chave" VARCHAR(300) NOT NULL,
    "tamanho_bytes" INTEGER NOT NULL,
    "hash_sha256" VARCHAR(64) NOT NULL,
    "enviado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removido_em" TIMESTAMP(3),

    CONSTRAINT "mural_anexo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mural_opcao" (
    "id" TEXT NOT NULL,
    "publicacao_id" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "texto" VARCHAR(80) NOT NULL,

    CONSTRAINT "mural_opcao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mural_voto" (
    "id" TEXT NOT NULL,
    "publicacao_id" TEXT NOT NULL,
    "opcao_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mural_voto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mural_presenca" (
    "publicacao_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "resposta" "PresencaMural" NOT NULL,
    "respondido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mural_presenca_pkey" PRIMARY KEY ("publicacao_id","usuario_id")
);

-- CreateTable
CREATE TABLE "mural_curtida" (
    "publicacao_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mural_curtida_pkey" PRIMARY KEY ("publicacao_id","usuario_id")
);

-- CreateTable
CREATE TABLE "mural_visualizacao" (
    "publicacao_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mural_visualizacao_pkey" PRIMARY KEY ("publicacao_id","usuario_id")
);

-- CreateTable
CREATE TABLE "mural_comentario" (
    "id" TEXT NOT NULL,
    "publicacao_id" TEXT NOT NULL,
    "autor_id" TEXT NOT NULL,
    "texto" VARCHAR(1000) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editado_em" TIMESTAMP(3),
    "excluido_em" TIMESTAMP(3),
    "excluido_por_id" TEXT,

    CONSTRAINT "mural_comentario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mural_imagem_fixada" (
    "empresa_id" TEXT NOT NULL,
    "chave" VARCHAR(300) NOT NULL,
    "formato" VARCHAR(10) NOT NULL,
    "tamanho_bytes" INTEGER NOT NULL,
    "link" VARCHAR(500),
    "atualizado_por_id" TEXT NOT NULL,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mural_imagem_fixada_pkey" PRIMARY KEY ("empresa_id")
);

-- CreateTable
CREATE TABLE "mural_visita" (
    "usuario_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "visto_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mural_visita_pkey" PRIMARY KEY ("usuario_id","empresa_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mural_publicacao_anexo_id_key" ON "mural_publicacao"("anexo_id");

-- CreateIndex
CREATE INDEX "mural_publicacao_empresa_id_excluida_em_criado_em_idx" ON "mural_publicacao"("empresa_id", "excluida_em", "criado_em");

-- CreateIndex
CREATE INDEX "mural_publicacao_empresa_id_tipo_evento_inicio_idx" ON "mural_publicacao"("empresa_id", "tipo", "evento_inicio");

-- CreateIndex
CREATE INDEX "mural_anexo_empresa_id_idx" ON "mural_anexo"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "mural_opcao_publicacao_id_ordem_key" ON "mural_opcao"("publicacao_id", "ordem");

-- CreateIndex
CREATE INDEX "mural_voto_publicacao_id_usuario_id_idx" ON "mural_voto"("publicacao_id", "usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "mural_voto_opcao_id_usuario_id_key" ON "mural_voto"("opcao_id", "usuario_id");

-- CreateIndex
CREATE INDEX "mural_comentario_publicacao_id_criado_em_idx" ON "mural_comentario"("publicacao_id", "criado_em");

-- AddForeignKey
ALTER TABLE "mural_publicacao" ADD CONSTRAINT "mural_publicacao_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_publicacao" ADD CONSTRAINT "mural_publicacao_anexo_id_fkey" FOREIGN KEY ("anexo_id") REFERENCES "mural_anexo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_anexo" ADD CONSTRAINT "mural_anexo_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_opcao" ADD CONSTRAINT "mural_opcao_publicacao_id_fkey" FOREIGN KEY ("publicacao_id") REFERENCES "mural_publicacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_voto" ADD CONSTRAINT "mural_voto_publicacao_id_fkey" FOREIGN KEY ("publicacao_id") REFERENCES "mural_publicacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_voto" ADD CONSTRAINT "mural_voto_opcao_id_fkey" FOREIGN KEY ("opcao_id") REFERENCES "mural_opcao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_presenca" ADD CONSTRAINT "mural_presenca_publicacao_id_fkey" FOREIGN KEY ("publicacao_id") REFERENCES "mural_publicacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_curtida" ADD CONSTRAINT "mural_curtida_publicacao_id_fkey" FOREIGN KEY ("publicacao_id") REFERENCES "mural_publicacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_visualizacao" ADD CONSTRAINT "mural_visualizacao_publicacao_id_fkey" FOREIGN KEY ("publicacao_id") REFERENCES "mural_publicacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_comentario" ADD CONSTRAINT "mural_comentario_publicacao_id_fkey" FOREIGN KEY ("publicacao_id") REFERENCES "mural_publicacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mural_imagem_fixada" ADD CONSTRAINT "mural_imagem_fixada_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

