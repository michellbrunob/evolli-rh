-- T231 — Recrutamento (fatia 2). Aditiva: colunas, valores de tipo, uma
-- tabela nova e valores novos da trilha. Nenhum dado existente é apagado ou
-- alterado; CPF e telefone de talento e candidatura deixam de ser
-- obrigatórios (D-38: quem entra pelo RH pode não ter), sem mudar os dados.
--
--   pagina_carreiras     — o editor da página (textos, imagens, cor, redes,
--                          ordem, convite e endereços antigos).
--   vaga                 — oculta_na_carreira (fora da lista da página).
--   candidatura_pesquisa — pesquisa enviada ao candidato e a resposta dele.
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql).

-- AlterEnum
ALTER TYPE "OrigemCandidatura" ADD VALUE 'importacao';

-- AlterEnum
ALTER TYPE "TipoEventoCandidatura" ADD VALUE 'pesquisa_enviada';
ALTER TYPE "TipoEventoCandidatura" ADD VALUE 'pesquisa_respondida';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.carreiras.atualizada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.carreiras.imagem_trocada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.talento.importado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.talento.criado_pelo_rh';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.candidatos.exportados';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.talentos.exportados';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.pesquisa.enviada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.pesquisa.respondida';

-- AlterTable
ALTER TABLE "pagina_carreiras"
    ADD COLUMN "nome_na_pagina" VARCHAR(120),
    ADD COLUMN "frase" VARCHAR(160),
    ADD COLUMN "apresentacao" VARCHAR(5000),
    ADD COLUMN "informacoes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "logo_chave" VARCHAR(200),
    ADD COLUMN "capa_chave" VARCHAR(200),
    ADD COLUMN "cor_marca" VARCHAR(7),
    ADD COLUMN "site" VARCHAR(300),
    ADD COLUMN "linkedin" VARCHAR(300),
    ADD COLUMN "instagram" VARCHAR(300),
    ADD COLUMN "youtube" VARCHAR(300),
    ADD COLUMN "contato" VARCHAR(120),
    ADD COLUMN "ordem_vagas" VARCHAR(10) NOT NULL DEFAULT 'recentes',
    ADD COLUMN "texto_convite" VARCHAR(300),
    ADD COLUMN "slugs_antigos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "vaga" ADD COLUMN "oculta_na_carreira" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "talento" ALTER COLUMN "cpf" DROP NOT NULL,
    ALTER COLUMN "telefone" DROP NOT NULL;

-- AlterTable
ALTER TABLE "candidatura" ALTER COLUMN "telefone" DROP NOT NULL,
    ALTER COLUMN "cpf" DROP NOT NULL;

-- CreateTable
CREATE TABLE "candidatura_pesquisa" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "candidatura_id" TEXT NOT NULL,
    "pesquisa_id" TEXT NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "passe_hash" VARCHAR(64),
    "passe_expira_em" TIMESTAMP(3),
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "tentativa_em" TIMESTAMP(3),
    "valores" JSONB,
    "enviada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviada_por_id" TEXT NOT NULL,
    "enviada_por_nome" VARCHAR(120),
    "respondida_em" TIMESTAMP(3),

    CONSTRAINT "candidatura_pesquisa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "candidatura_pesquisa_token_hash_key" ON "candidatura_pesquisa"("token_hash");

-- CreateIndex
CREATE INDEX "candidatura_pesquisa_empresa_id_idx" ON "candidatura_pesquisa"("empresa_id");

-- CreateIndex
CREATE INDEX "candidatura_pesquisa_pesquisa_id_idx" ON "candidatura_pesquisa"("pesquisa_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidatura_pesquisa_candidatura_id_pesquisa_id_key" ON "candidatura_pesquisa"("candidatura_id", "pesquisa_id");

-- AddForeignKey
ALTER TABLE "candidatura_pesquisa" ADD CONSTRAINT "candidatura_pesquisa_candidatura_id_fkey" FOREIGN KEY ("candidatura_id") REFERENCES "candidatura"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidatura_pesquisa" ADD CONSTRAINT "candidatura_pesquisa_pesquisa_id_fkey" FOREIGN KEY ("pesquisa_id") REFERENCES "pesquisa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
