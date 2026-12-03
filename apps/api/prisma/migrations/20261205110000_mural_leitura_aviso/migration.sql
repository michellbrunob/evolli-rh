-- T225 — Mural: confirmação de leitura e chave "Avisar o time por e-mail".
-- Aditiva: colunas novas em mural_publicacao, a tabela mural_leitura (uma
-- confirmação por conta e publicação, chave primária composta) e dois
-- valores novos da trilha. A coluna "importante" fica sem uso (a marca saiu
-- em 03/12/2026); nada é removido.
--
-- PRIVILÉGIOS: nenhum GRANT novo; a confirmação não se desfaz (a aplicação
-- só insere em mural_leitura; a exclusão da publicação apaga em cascata).

-- AlterEnum

ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.aviso_enviado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.mural.leitura_confirmada';

-- AlterTable
ALTER TABLE "mural_publicacao" ADD COLUMN     "avisar_por_email" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "aviso_email_em" TIMESTAMP(3),
ADD COLUMN     "aviso_email_quantos" INTEGER,
ADD COLUMN     "leitura_prazo" DATE,
ADD COLUMN     "pedir_leitura" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "mural_leitura" (
    "publicacao_id" TEXT NOT NULL,
    "usuario_id" TEXT NOT NULL,
    "confirmada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mural_leitura_pkey" PRIMARY KEY ("publicacao_id","usuario_id")
);

-- AddForeignKey
ALTER TABLE "mural_leitura" ADD CONSTRAINT "mural_leitura_publicacao_id_fkey" FOREIGN KEY ("publicacao_id") REFERENCES "mural_publicacao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

