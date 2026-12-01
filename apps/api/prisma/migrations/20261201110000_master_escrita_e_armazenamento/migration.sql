-- T221 (2ª rodada) — aditiva.
--
-- `master.escrita`: toda escrita do master técnico (acesso total) vai para a
-- trilha, só com ids. `configuracao_armazenamento`: a configuração do R2 feita
-- em Administração do Sistema, com a chave secreta cifrada (AES-256-GCM).
-- `configuracao_antivirus`: o ClamAV pela tela (ligado/desligado, host,
-- porta e tempo limite).
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql).

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'master.escrita';
ALTER TYPE "AuditAction" ADD VALUE 'sistema.armazenamento.configuracao_alterada';
ALTER TYPE "AuditAction" ADD VALUE 'sistema.armazenamento.conexao_testada';
ALTER TYPE "AuditAction" ADD VALUE 'sistema.antivirus.configuracao_alterada';
ALTER TYPE "AuditAction" ADD VALUE 'sistema.antivirus.conexao_testada';

-- CreateTable
CREATE TABLE "configuracao_antivirus" (
    "id" TEXT NOT NULL,
    "habilitado" BOOLEAN NOT NULL,
    "host" VARCHAR(255),
    "porta" INTEGER,
    "tempo_limite_ms" INTEGER,
    "atualizado_por_id" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracao_antivirus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "configuracao_armazenamento" (
    "id" TEXT NOT NULL,
    "endpoint" VARCHAR(255),
    "regiao" VARCHAR(40),
    "bucket" VARCHAR(120),
    "chave_de_acesso" VARCHAR(255),
    "segredo_cifrado" TEXT,
    "segredo_definido_em" TIMESTAMP(3),
    "atualizado_por_id" TEXT,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracao_armazenamento_pkey" PRIMARY KEY ("id")
);
