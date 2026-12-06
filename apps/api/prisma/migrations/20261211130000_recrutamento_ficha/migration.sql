-- T232 — Recrutamento (ficha do candidato). Aditiva: duas tabelas novas, uma
-- coluna e valores novos da trilha. Nenhum dado existente é apagado ou
-- alterado.
--
--   candidatura_roteiro_pergunta — perguntas do roteiro de entrevista criadas
--                                  pelo RH (sem IA), com a anotação da resposta.
--   candidatura_documento        — documentos extras anexados pelo RH na
--                                  candidatura (mesmo tratamento do currículo).
--   talento_anotacao.editado_em  — a anotação corrigida por quem escreveu.
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql).

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.roteiro.alterado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.documento.enviado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.documento.baixado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.anotacao.editada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.reprovacao.avisada';

-- AlterTable
ALTER TABLE "talento_anotacao" ADD COLUMN "editado_em" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "candidatura_roteiro_pergunta" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "candidatura_id" TEXT NOT NULL,
    "bloco" VARCHAR(20) NOT NULL,
    "pergunta" VARCHAR(500) NOT NULL,
    "verifica" VARCHAR(80),
    "bom_sinal" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "alerta" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "anotacao" VARCHAR(4000),
    "criado_por_id" TEXT NOT NULL,
    "criado_por_nome" VARCHAR(120),
    "arquivada_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidatura_roteiro_pergunta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidatura_documento" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "talento_id" TEXT NOT NULL,
    "candidatura_id" TEXT,
    "tipo" VARCHAR(40) NOT NULL,
    "rotulo" VARCHAR(80) NOT NULL,
    "chave" VARCHAR(200) NOT NULL,
    "formato" "FormatoDocumentoColaborador" NOT NULL,
    "tamanho_bytes" INTEGER NOT NULL,
    "hash_sha256" VARCHAR(64) NOT NULL,
    "nome_original" VARCHAR(255),
    "situacao" "SituacaoCurriculo" NOT NULL,
    "verificado_em" TIMESTAMP(3),
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidatura_documento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "candidatura_roteiro_pergunta_candidatura_id_criado_em_idx" ON "candidatura_roteiro_pergunta"("candidatura_id", "criado_em");

-- CreateIndex
CREATE INDEX "candidatura_documento_talento_id_criado_em_idx" ON "candidatura_documento"("talento_id", "criado_em");

-- CreateIndex
CREATE INDEX "candidatura_documento_candidatura_id_idx" ON "candidatura_documento"("candidatura_id");

-- AddForeignKey
ALTER TABLE "candidatura_roteiro_pergunta" ADD CONSTRAINT "candidatura_roteiro_pergunta_candidatura_id_fkey" FOREIGN KEY ("candidatura_id") REFERENCES "candidatura"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidatura_documento" ADD CONSTRAINT "candidatura_documento_talento_id_fkey" FOREIGN KEY ("talento_id") REFERENCES "talento"("id") ON DELETE CASCADE ON UPDATE CASCADE;
