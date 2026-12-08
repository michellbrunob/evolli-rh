-- T238 — Módulo Suporte. Aditiva: quatro tabelas novas, um tipo novo e
-- valores novos da trilha. Nenhum dado existente é apagado ou alterado.
--
--   suporte_chamado       — chamado aberto por uma conta do painel (número
--                           sequencial), situação, leituras e avaliação.
--   suporte_mensagem      — conversa do chamado (a primeira é o relato).
--   suporte_anexo         — prints e arquivos das mensagens.
--   configuracao_suporte  — WhatsApp e link dos tutoriais (linha "sistema").
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql, inclusive para a sequência).

-- CreateEnum
CREATE TYPE "SituacaoChamadoSuporte" AS ENUM ('recebido', 'com_a_equipe', 'em_correcao', 'aguardando_usuario', 'resolvido', 'encerrado');

-- AlterEnum

ALTER TYPE "AuditAction" ADD VALUE 'suporte.chamado.aberto';
ALTER TYPE "AuditAction" ADD VALUE 'suporte.mensagem.enviada';
ALTER TYPE "AuditAction" ADD VALUE 'suporte.situacao.alterada';
ALTER TYPE "AuditAction" ADD VALUE 'suporte.chamado.encerrado_automaticamente';
ALTER TYPE "AuditAction" ADD VALUE 'suporte.chamado.avaliado';
ALTER TYPE "AuditAction" ADD VALUE 'suporte.anexo.baixado';
ALTER TYPE "AuditAction" ADD VALUE 'suporte.configuracao.alterada';

-- CreateTable
CREATE TABLE "suporte_chamado" (
    "id" TEXT NOT NULL,
    "numero" SERIAL NOT NULL,
    "solicitante_id" TEXT NOT NULL,
    "empresa_id" TEXT,
    "tipo" VARCHAR(20) NOT NULL,
    "area" VARCHAR(40) NOT NULL,
    "relato" VARCHAR(2000) NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "telefone" VARCHAR(20),
    "situacao" "SituacaoChamadoSuporte" NOT NULL DEFAULT 'recebido',
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultima_mensagem_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultima_mensagem_autor" VARCHAR(10) NOT NULL DEFAULT 'usuario',
    "aguardando_desde" TIMESTAMP(3),
    "resolvido_em" TIMESTAMP(3),
    "encerrado_em" TIMESTAMP(3),
    "avaliacao_pedida_em" TIMESTAMP(3),
    "avaliacao_token_hash" VARCHAR(64),
    "avaliacao_nota" INTEGER,
    "avaliacao_comentario" VARCHAR(1000),
    "avaliado_em" TIMESTAMP(3),
    "lido_pelo_solicitante_em" TIMESTAMP(3),
    "lido_pela_equipe_em" TIMESTAMP(3),

    CONSTRAINT "suporte_chamado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suporte_mensagem" (
    "id" TEXT NOT NULL,
    "chamado_id" TEXT NOT NULL,
    "autor" VARCHAR(10) NOT NULL,
    "autor_id" TEXT NOT NULL,
    "texto" VARCHAR(5000) NOT NULL,
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suporte_mensagem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suporte_anexo" (
    "id" TEXT NOT NULL,
    "chamado_id" TEXT,
    "mensagem_id" TEXT,
    "nome" VARCHAR(120) NOT NULL,
    "formato" VARCHAR(10) NOT NULL,
    "chave" VARCHAR(300) NOT NULL,
    "tamanho_bytes" INTEGER NOT NULL,
    "hash_sha256" VARCHAR(64) NOT NULL,
    "enviado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removido_em" TIMESTAMP(3),

    CONSTRAINT "suporte_anexo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuracao_suporte" (
    "id" TEXT NOT NULL,
    "whatsapp" VARCHAR(20),
    "tutoriais_url" VARCHAR(300),
    "atualizado_por_id" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracao_suporte_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suporte_chamado_numero_key" ON "suporte_chamado"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "suporte_chamado_avaliacao_token_hash_key" ON "suporte_chamado"("avaliacao_token_hash");

-- CreateIndex
CREATE INDEX "suporte_chamado_solicitante_id_idx" ON "suporte_chamado"("solicitante_id");

-- CreateIndex
CREATE INDEX "suporte_chamado_situacao_idx" ON "suporte_chamado"("situacao");

-- CreateIndex
CREATE INDEX "suporte_chamado_empresa_id_idx" ON "suporte_chamado"("empresa_id");

-- CreateIndex
CREATE INDEX "suporte_mensagem_chamado_id_criada_em_idx" ON "suporte_mensagem"("chamado_id", "criada_em");

-- CreateIndex
CREATE INDEX "suporte_anexo_chamado_id_idx" ON "suporte_anexo"("chamado_id");

-- CreateIndex
CREATE INDEX "suporte_anexo_mensagem_id_idx" ON "suporte_anexo"("mensagem_id");

-- CreateIndex
CREATE INDEX "suporte_anexo_enviado_por_id_idx" ON "suporte_anexo"("enviado_por_id");

-- AddForeignKey
ALTER TABLE "suporte_chamado" ADD CONSTRAINT "suporte_chamado_solicitante_id_fkey" FOREIGN KEY ("solicitante_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suporte_mensagem" ADD CONSTRAINT "suporte_mensagem_chamado_id_fkey" FOREIGN KEY ("chamado_id") REFERENCES "suporte_chamado"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suporte_anexo" ADD CONSTRAINT "suporte_anexo_chamado_id_fkey" FOREIGN KEY ("chamado_id") REFERENCES "suporte_chamado"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suporte_anexo" ADD CONSTRAINT "suporte_anexo_mensagem_id_fkey" FOREIGN KEY ("mensagem_id") REFERENCES "suporte_mensagem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

