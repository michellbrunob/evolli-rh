-- T221 — E-mail do sistema (aditiva).
--
-- `email_envio`: a fila persistente e o registro de cada e-mail (R-01). O
-- conteúdo some ao fim do envio; fica só o registro, com o código do erro.
-- `configuracao_email`: a configuração SMTP feita pela tela (uma linha só),
-- com a senha cifrada (AES-256-GCM); nunca a senha em claro.
-- `pesquisa_envio.clicado_em`: o primeiro clique no link do convite (D5).
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql).

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.lembrete_enviado';
ALTER TYPE "AuditAction" ADD VALUE 'sistema.email.configuracao_alterada';
ALTER TYPE "AuditAction" ADD VALUE 'sistema.email.teste_enviado';
ALTER TYPE "AuditAction" ADD VALUE 'master.leitura_sensivel';
ALTER TYPE "AuditAction" ADD VALUE 'master.conta_provisionada';

-- AlterTable
ALTER TABLE "pesquisa_envio" ADD COLUMN "clicado_em" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "email_envio" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT,
    "categoria" VARCHAR(20) NOT NULL,
    "prioridade" INTEGER NOT NULL,
    "destinatario" VARCHAR(320) NOT NULL,
    "assunto" VARCHAR(200) NOT NULL,
    "html" TEXT,
    "texto" TEXT,
    "situacao" VARCHAR(20) NOT NULL DEFAULT 'pendente',
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "proxima_tentativa_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_em" TIMESTAMP(3),
    "enviado_em" TIMESTAMP(3),
    "ultimo_erro" VARCHAR(60),
    "origem" VARCHAR(40),
    "origem_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_envio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuracao_email" (
    "id" TEXT NOT NULL,
    "host" VARCHAR(255),
    "porta" INTEGER,
    "seguranca" VARCHAR(10),
    "usuario" VARCHAR(255),
    "senha_cifrada" TEXT,
    "senha_definida_em" TIMESTAMP(3),
    "remetente_nome" VARCHAR(120),
    "remetente_endereco" VARCHAR(320),
    "url_do_sistema" VARCHAR(255),
    "destinos_permitidos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "limite_24h" INTEGER,
    "atualizado_por_id" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracao_email_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "email_envio_situacao_prioridade_proxima_tentativa_em_idx" ON "email_envio"("situacao", "prioridade", "proxima_tentativa_em");

-- CreateIndex
CREATE INDEX "email_envio_situacao_enviado_em_idx" ON "email_envio"("situacao", "enviado_em");

-- CreateIndex
CREATE INDEX "email_envio_origem_origem_id_idx" ON "email_envio"("origem", "origem_id");
