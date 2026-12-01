-- T224 — Portal do colaborador. Aditiva: duas tabelas novas e os valores
-- novos da trilha de auditoria.
--
--   portal_convite          — o convite por e-mail (D2): só o hash SHA-256 do
--                             token, uso único, validade de 7 dias.
--   portal_alteracao_dados  — "Editar meus dados" (D5): o pedido da pessoa,
--                             pendente até o RH aprovar ou recusar.
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql). Nada se apaga: a aplicação não
-- tem DELETE nas duas tabelas (revogar, cancelar e decidir mudam a linha).

ALTER TYPE "AuditAction" ADD VALUE 'portal.convite.enviado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.convite.revogado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.acesso.ativado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.ativacao.recusada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.primeiro_acesso.pedido';
ALTER TYPE "AuditAction" ADD VALUE 'portal.dados.alteracao_pedida';
ALTER TYPE "AuditAction" ADD VALUE 'portal.dados.alteracao_aprovada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.dados.alteracao_recusada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.dados.alteracao_cancelada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.ausencia.pedida';
ALTER TYPE "AuditAction" ADD VALUE 'portal.ausencia.cancelada';
ALTER TYPE "AuditAction" ADD VALUE 'portal.senha.alterada';

-- CreateTable
CREATE TABLE "portal_convite" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "colaborador_id" TEXT NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "usado_em" TIMESTAMP(3),
    "revogado_em" TIMESTAMP(3),
    "tentativas_cpf" INTEGER NOT NULL DEFAULT 0,
    "termos_aceitos_em" TIMESTAMP(3),
    "conta_id" TEXT,
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_convite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_alteracao_dados" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "colaborador_id" TEXT NOT NULL,
    "situacao" VARCHAR(20) NOT NULL DEFAULT 'pendente',
    "mudancas" JSONB NOT NULL,
    "pedido_por_id" TEXT NOT NULL,
    "decidido_por_id" TEXT,
    "decidido_em" TIMESTAMP(3),
    "motivo_recusa" VARCHAR(500),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portal_alteracao_dados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "portal_convite_token_hash_key" ON "portal_convite"("token_hash");

-- CreateIndex
CREATE INDEX "portal_convite_empresa_id_colaborador_id_idx" ON "portal_convite"("empresa_id", "colaborador_id");

-- CreateIndex
CREATE INDEX "portal_convite_criado_por_id_idx" ON "portal_convite"("criado_por_id");

-- CreateIndex
CREATE INDEX "portal_alteracao_dados_empresa_id_situacao_idx" ON "portal_alteracao_dados"("empresa_id", "situacao");

-- CreateIndex
CREATE INDEX "portal_alteracao_dados_colaborador_id_empresa_id_idx" ON "portal_alteracao_dados"("colaborador_id", "empresa_id");

-- CreateIndex
CREATE INDEX "portal_alteracao_dados_pedido_por_id_idx" ON "portal_alteracao_dados"("pedido_por_id");

-- CreateIndex
CREATE INDEX "portal_alteracao_dados_decidido_por_id_idx" ON "portal_alteracao_dados"("decidido_por_id");

-- AddForeignKey
ALTER TABLE "portal_convite" ADD CONSTRAINT "portal_convite_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_convite" ADD CONSTRAINT "portal_convite_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_convite" ADD CONSTRAINT "portal_convite_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_alteracao_dados" ADD CONSTRAINT "portal_alteracao_dados_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_alteracao_dados" ADD CONSTRAINT "portal_alteracao_dados_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_alteracao_dados" ADD CONSTRAINT "portal_alteracao_dados_pedido_por_id_fkey" FOREIGN KEY ("pedido_por_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_alteracao_dados" ADD CONSTRAINT "portal_alteracao_dados_decidido_por_id_fkey" FOREIGN KEY ("decidido_por_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- No máximo um convite ABERTO (nem usado nem revogado) por pessoa e empresa:
-- reenviar revoga o anterior na mesma transação.
CREATE UNIQUE INDEX "portal_convite_aberto_unico"
    ON "portal_convite" ("colaborador_id", "empresa_id")
    WHERE "usado_em" IS NULL AND "revogado_em" IS NULL;

-- No máximo uma alteração de dados PENDENTE por pessoa e empresa.
CREATE UNIQUE INDEX "portal_alteracao_dados_pendente_unica"
    ON "portal_alteracao_dados" ("colaborador_id", "empresa_id")
    WHERE "situacao" = 'pendente';

ALTER TABLE "portal_convite"
    ADD CONSTRAINT "portal_convite_uso_coerente"
    CHECK ("usado_em" IS NULL OR "conta_id" IS NOT NULL);

ALTER TABLE "portal_alteracao_dados"
    ADD CONSTRAINT "portal_alteracao_dados_situacao_valida"
    CHECK ("situacao" IN ('pendente', 'aprovada', 'recusada', 'cancelada'));

REVOKE DELETE ON "portal_convite" FROM evolli_app;
REVOKE DELETE ON "portal_alteracao_dados" FROM evolli_app;
