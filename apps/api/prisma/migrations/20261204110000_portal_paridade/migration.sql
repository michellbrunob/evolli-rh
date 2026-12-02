-- T224 (paridade com a referência) — aditiva: valores novos de enum
-- (holerite e tipos do Portal, HEIC, folga compensatória, trilha), a
-- competência do holerite e três tabelas novas:
--
--   portal_pedido               — pedidos do Portal que o RH aprova
--                                 (dependente, conta, formação, foto e
--                                 troca na escala).
--   conta_bancaria_colaborador  — dados bancários por empresa.
--   formacao_colaborador        — formação acadêmica por empresa.
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES). Remover é
-- lógico: a aplicação não tem DELETE nas três tabelas.
-- AlterEnum


ALTER TYPE "AuditAction" ADD VALUE 'portal.pedido.criado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.pedido.aprovado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.pedido.recusado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.pedido.cancelado';
ALTER TYPE "AuditAction" ADD VALUE 'portal.ativacao.contestada';

-- AlterEnum
ALTER TYPE "TipoAusencia" ADD VALUE 'folga_compensatoria';

-- AlterEnum


ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'holerite';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'cnh';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'diploma_certificado';
ALTER TYPE "CategoriaDocumentoColaborador" ADD VALUE 'atestado_medico';

-- AlterEnum
ALTER TYPE "FormatoDocumentoColaborador" ADD VALUE 'heic';

-- AlterTable
ALTER TABLE "documento_colaborador" ADD COLUMN     "competencia" DATE,
ADD COLUMN     "nome_exibicao" VARCHAR(60);

-- CreateTable
CREATE TABLE "portal_pedido" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "colaborador_id" TEXT NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "situacao" VARCHAR(20) NOT NULL DEFAULT 'pendente',
    "conteudo" JSONB NOT NULL,
    "documento_id" TEXT,
    "gestor_id" TEXT,
    "registro_id" TEXT,
    "pedido_por_id" TEXT NOT NULL,
    "decidido_por_id" TEXT,
    "decidido_em" TIMESTAMP(3),
    "motivo_recusa" VARCHAR(500),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portal_pedido_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conta_bancaria_colaborador" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "colaborador_id" TEXT NOT NULL,
    "banco" VARCHAR(80) NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "agencia" VARCHAR(10) NOT NULL,
    "conta" VARCHAR(20) NOT NULL,
    "pix" VARCHAR(140),
    "principal" BOOLEAN NOT NULL DEFAULT false,
    "criado_por_id" TEXT NOT NULL,
    "removido_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conta_bancaria_colaborador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "formacao_colaborador" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "colaborador_id" TEXT NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "instituicao" VARCHAR(160) NOT NULL,
    "curso" VARCHAR(160) NOT NULL,
    "carga_horaria" INTEGER,
    "inicio" DATE,
    "conclusao" DATE,
    "documento_id" TEXT,
    "criado_por_id" TEXT NOT NULL,
    "removido_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "formacao_colaborador_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "portal_pedido_empresa_id_situacao_idx" ON "portal_pedido"("empresa_id", "situacao");

-- CreateIndex
CREATE INDEX "portal_pedido_colaborador_id_empresa_id_idx" ON "portal_pedido"("colaborador_id", "empresa_id");

-- CreateIndex
CREATE INDEX "portal_pedido_pedido_por_id_idx" ON "portal_pedido"("pedido_por_id");

-- CreateIndex
CREATE INDEX "portal_pedido_decidido_por_id_idx" ON "portal_pedido"("decidido_por_id");

-- CreateIndex
CREATE INDEX "conta_bancaria_colaborador_colaborador_id_empresa_id_idx" ON "conta_bancaria_colaborador"("colaborador_id", "empresa_id");

-- CreateIndex
CREATE INDEX "formacao_colaborador_colaborador_id_empresa_id_idx" ON "formacao_colaborador"("colaborador_id", "empresa_id");

-- AddForeignKey
ALTER TABLE "portal_pedido" ADD CONSTRAINT "portal_pedido_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_pedido" ADD CONSTRAINT "portal_pedido_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_pedido" ADD CONSTRAINT "portal_pedido_pedido_por_id_fkey" FOREIGN KEY ("pedido_por_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_pedido" ADD CONSTRAINT "portal_pedido_decidido_por_id_fkey" FOREIGN KEY ("decidido_por_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conta_bancaria_colaborador" ADD CONSTRAINT "conta_bancaria_colaborador_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conta_bancaria_colaborador" ADD CONSTRAINT "conta_bancaria_colaborador_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formacao_colaborador" ADD CONSTRAINT "formacao_colaborador_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "formacao_colaborador" ADD CONSTRAINT "formacao_colaborador_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- O índice do holerite (um por competência) fica na migration seguinte: o
-- valor novo do enum precisa estar confirmado antes de ser usado.

ALTER TABLE "portal_pedido"
    ADD CONSTRAINT "portal_pedido_tipo_valido"
    CHECK ("tipo" IN ('dependente', 'conta_bancaria', 'formacao', 'foto', 'troca_escala'));
ALTER TABLE "portal_pedido"
    ADD CONSTRAINT "portal_pedido_situacao_valida"
    CHECK ("situacao" IN ('aguardando_gestor', 'pendente', 'aprovada', 'recusada', 'cancelada'));
ALTER TABLE "conta_bancaria_colaborador"
    ADD CONSTRAINT "conta_bancaria_colaborador_tipo_valido"
    CHECK ("tipo" IN ('corrente', 'poupanca', 'salario', 'pagamento'));

REVOKE DELETE ON "portal_pedido" FROM evolli_app;
REVOKE DELETE ON "conta_bancaria_colaborador" FROM evolli_app;
REVOKE DELETE ON "formacao_colaborador" FROM evolli_app;
