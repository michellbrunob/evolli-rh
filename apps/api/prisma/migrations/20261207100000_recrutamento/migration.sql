-- T229 — Recrutamento (fatia 1). Aditiva: tipos, tabelas e valores novos da
-- trilha. Nenhum dado existente é alterado.
--
--   pagina_carreiras            — código curto e endereço público da empresa.
--   vaga                        — a vaga (rascunho, publicada, encerrada); o
--                                 perfil ideal e as competências só o RH vê.
--   talento                     — uma linha por pessoa por empresa (banco de
--                                 talentos); exclusão a pedido em excluido_em.
--   candidatura                 — a pessoa numa vaga, na etapa do funil.
--   candidatura_evento          — histórico na vaga (só códigos).
--   talento_anotacao            — anotações internas do RH.
--   curriculo_candidato         — versões do currículo (só ids na chave).
--   motivo_reprovacao_proprio   — motivos criados pelo RH (arquiváveis).
--   recrutamento_envio_pendente — envio público em dois passos e o limite
--                                 por rede e por e-mail (só resumos).
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql).

-- CreateEnum
CREATE TYPE "SituacaoVaga" AS ENUM ('rascunho', 'publicada', 'encerrada');

-- CreateEnum
CREATE TYPE "ModeloTrabalhoVaga" AS ENUM ('presencial', 'hibrido', 'remoto', 'outro');

-- CreateEnum
CREATE TYPE "RegimeVaga" AS ENUM ('clt', 'pj', 'estagio', 'temporario', 'freelancer', 'outro');

-- CreateEnum
CREATE TYPE "EtapaCandidatura" AS ENUM ('inscritos', 'triagem', 'entrevista', 'aprovados', 'reprovados');

-- CreateEnum
CREATE TYPE "OrigemTalento" AS ENUM ('candidatura', 'cadastro_aberto', 'importado', 'cadastrado_rh');

-- CreateEnum
CREATE TYPE "OrigemCandidatura" AS ENUM ('formulario', 'banco_de_talentos');

-- CreateEnum
CREATE TYPE "ExperienciaCandidato" AS ENUM ('sem_experiencia', 'ate_2_anos', 'de_3_a_5_anos', 'mais_de_5_anos');

-- CreateEnum
CREATE TYPE "SituacaoCurriculo" AS ENUM ('em_verificacao', 'aprovado', 'reprovado');

-- CreateEnum
CREATE TYPE "TipoEventoCandidatura" AS ENUM ('inscricao', 'mudanca_etapa', 'reprovacao', 'reprovacao_desfeita', 'contratacao', 'dados_corrigidos', 'curriculo_trocado');

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.vaga.criada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.vaga.editada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.vaga.publicada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.vaga.encerrada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.vaga.reaberta';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.vaga.duplicada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.vaga.excluida';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.candidatura.recebida';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.candidatura.adicionada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.candidatura.movida';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.candidatura.reprovada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.candidatura.reprovacao_desfeita';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.candidatura.contratada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.candidatura.dados_corrigidos';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.anotacao.criada';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.anotacao.removida';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.curriculo.baixado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.curriculo.trocado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.curriculo.verificado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.motivo.criado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.motivo.arquivado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.talento.cadastrado';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.talento.adicionado_a_vaga';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.talento.excluido';
ALTER TYPE "AuditAction" ADD VALUE 'recrutamento.talento.purgado';

-- CreateTable
CREATE TABLE "pagina_carreiras" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "codigo" VARCHAR(8) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "banco_aberto" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pagina_carreiras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vaga" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "codigo" VARCHAR(6),
    "slug" VARCHAR(120),
    "situacao" "SituacaoVaga" NOT NULL DEFAULT 'rascunho',
    "titulo" VARCHAR(200) NOT NULL,
    "area" VARCHAR(40),
    "nivel" VARCHAR(40),
    "modelo_trabalho" "ModeloTrabalhoVaga" NOT NULL DEFAULT 'presencial',
    "modelo_trabalho_outro" VARCHAR(80),
    "cidade" VARCHAR(100),
    "uf" VARCHAR(2),
    "regime" "RegimeVaga" NOT NULL DEFAULT 'clt',
    "regime_outro" VARCHAR(80),
    "descricao" VARCHAR(5000),
    "responsabilidades" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "requisitos_obrigatorios" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "requisitos_desejaveis" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "formacao_minima" VARCHAR(200),
    "salario_minimo" DECIMAL(12,2),
    "salario_maximo" DECIMAL(12,2),
    "mostrar_salario" BOOLEAN NOT NULL DEFAULT true,
    "beneficios" JSONB NOT NULL DEFAULT '[]',
    "perfil_desejado" VARCHAR(3000),
    "competencias" JSONB NOT NULL DEFAULT '[]',
    "etapa_alcancada" INTEGER NOT NULL DEFAULT 1,
    "meta_dias" INTEGER,
    "publicada_em" TIMESTAMP(3),
    "encerrada_em" TIMESTAMP(3),
    "primeira_contratacao_em" TIMESTAMP(3),
    "criado_por_id" TEXT NOT NULL,
    "atualizado_por_id" TEXT NOT NULL,
    "atualizado_por_nome" VARCHAR(120),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vaga_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "talento" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "sobrenome" VARCHAR(100),
    "email" VARCHAR(160) NOT NULL,
    "cpf" VARCHAR(11) NOT NULL,
    "telefone" VARCHAR(20) NOT NULL,
    "cep" VARCHAR(8),
    "cidade" VARCHAR(100),
    "uf" VARCHAR(2),
    "bairro" VARCHAR(100),
    "cargo_desejado" VARCHAR(140),
    "experiencia" "ExperienciaCandidato",
    "sobre" VARCHAR(1200),
    "origem" "OrigemTalento" NOT NULL,
    "consentimento_em" TIMESTAMP(3) NOT NULL,
    "colaborador_id" TEXT,
    "excluido_em" TIMESTAMP(3),
    "excluido_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "talento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidatura" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "vaga_id" TEXT NOT NULL,
    "talento_id" TEXT NOT NULL,
    "etapa" "EtapaCandidatura" NOT NULL DEFAULT 'inscritos',
    "etapa_desde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "origem" "OrigemCandidatura" NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "sobrenome" VARCHAR(100),
    "email" VARCHAR(160) NOT NULL,
    "telefone" VARCHAR(20) NOT NULL,
    "cpf" VARCHAR(11) NOT NULL,
    "cep" VARCHAR(8),
    "cidade" VARCHAR(100),
    "uf" VARCHAR(2),
    "bairro" VARCHAR(100),
    "experiencia" "ExperienciaCandidato",
    "mensagem" VARCHAR(1000),
    "motivo_reprovacao" VARCHAR(60),
    "motivo_proprio_id" TEXT,
    "comentario_reprovacao" VARCHAR(2000),
    "reprovada_em" TIMESTAMP(3),
    "reprovada_por_id" TEXT,
    "etapa_antes_da_reprovacao" "EtapaCandidatura",
    "colaborador_id" TEXT,
    "contratada_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "candidatura_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidatura_evento" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "candidatura_id" TEXT NOT NULL,
    "tipo" "TipoEventoCandidatura" NOT NULL,
    "etapa_de" "EtapaCandidatura",
    "etapa_para" "EtapaCandidatura",
    "autor_id" TEXT,
    "autor_nome" VARCHAR(120),
    "dados" JSONB,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidatura_evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "talento_anotacao" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "talento_id" TEXT NOT NULL,
    "vaga_id" TEXT,
    "texto" VARCHAR(2000) NOT NULL,
    "autor_id" TEXT NOT NULL,
    "autor_nome" VARCHAR(120),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "talento_anotacao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "curriculo_candidato" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "talento_id" TEXT NOT NULL,
    "candidatura_id" TEXT,
    "chave" VARCHAR(200) NOT NULL,
    "formato" "FormatoDocumentoColaborador" NOT NULL,
    "tamanho_bytes" INTEGER NOT NULL,
    "hash_sha256" VARCHAR(64) NOT NULL,
    "nome_original" VARCHAR(255),
    "situacao" "SituacaoCurriculo" NOT NULL,
    "verificado_em" TIMESTAMP(3),
    "enviado_por" VARCHAR(10) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "curriculo_candidato_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motivo_reprovacao_proprio" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" VARCHAR(80) NOT NULL,
    "arquivado_em" TIMESTAMP(3),
    "usado_em" TIMESTAMP(3),
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "motivo_reprovacao_proprio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recrutamento_envio_pendente" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "vaga_id" TEXT,
    "dados" JSONB,
    "token_hash" VARCHAR(64) NOT NULL,
    "ip_hash" VARCHAR(64) NOT NULL,
    "email_hash" VARCHAR(64) NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "concluido_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recrutamento_envio_pendente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pagina_carreiras_empresa_id_key" ON "pagina_carreiras"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "pagina_carreiras_codigo_key" ON "pagina_carreiras"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "vaga_codigo_key" ON "vaga"("codigo");

-- CreateIndex
CREATE INDEX "vaga_empresa_id_situacao_idx" ON "vaga"("empresa_id", "situacao");

-- CreateIndex
CREATE UNIQUE INDEX "vaga_empresa_id_slug_key" ON "vaga"("empresa_id", "slug");

-- CreateIndex
CREATE INDEX "talento_empresa_id_cpf_idx" ON "talento"("empresa_id", "cpf");

-- CreateIndex
CREATE INDEX "talento_empresa_id_email_idx" ON "talento"("empresa_id", "email");

-- CreateIndex
CREATE INDEX "candidatura_empresa_id_vaga_id_etapa_idx" ON "candidatura"("empresa_id", "vaga_id", "etapa");

-- CreateIndex
CREATE INDEX "candidatura_talento_id_idx" ON "candidatura"("talento_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidatura_vaga_id_talento_id_key" ON "candidatura"("vaga_id", "talento_id");

-- CreateIndex
CREATE INDEX "candidatura_evento_candidatura_id_criado_em_idx" ON "candidatura_evento"("candidatura_id", "criado_em");

-- CreateIndex
CREATE INDEX "talento_anotacao_talento_id_criado_em_idx" ON "talento_anotacao"("talento_id", "criado_em");

-- CreateIndex
CREATE INDEX "curriculo_candidato_talento_id_criado_em_idx" ON "curriculo_candidato"("talento_id", "criado_em");

-- CreateIndex
CREATE INDEX "motivo_reprovacao_proprio_empresa_id_idx" ON "motivo_reprovacao_proprio"("empresa_id");

-- CreateIndex
CREATE INDEX "recrutamento_envio_pendente_ip_hash_criado_em_idx" ON "recrutamento_envio_pendente"("ip_hash", "criado_em");

-- CreateIndex
CREATE INDEX "recrutamento_envio_pendente_email_hash_criado_em_idx" ON "recrutamento_envio_pendente"("email_hash", "criado_em");

-- CreateIndex
CREATE INDEX "recrutamento_envio_pendente_expira_em_idx" ON "recrutamento_envio_pendente"("expira_em");

-- AddForeignKey
ALTER TABLE "pagina_carreiras" ADD CONSTRAINT "pagina_carreiras_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vaga" ADD CONSTRAINT "vaga_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talento" ADD CONSTRAINT "talento_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidatura" ADD CONSTRAINT "candidatura_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidatura" ADD CONSTRAINT "candidatura_vaga_id_fkey" FOREIGN KEY ("vaga_id") REFERENCES "vaga"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidatura" ADD CONSTRAINT "candidatura_talento_id_fkey" FOREIGN KEY ("talento_id") REFERENCES "talento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidatura" ADD CONSTRAINT "candidatura_motivo_proprio_id_fkey" FOREIGN KEY ("motivo_proprio_id") REFERENCES "motivo_reprovacao_proprio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidatura_evento" ADD CONSTRAINT "candidatura_evento_candidatura_id_fkey" FOREIGN KEY ("candidatura_id") REFERENCES "candidatura"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talento_anotacao" ADD CONSTRAINT "talento_anotacao_talento_id_fkey" FOREIGN KEY ("talento_id") REFERENCES "talento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "curriculo_candidato" ADD CONSTRAINT "curriculo_candidato_talento_id_fkey" FOREIGN KEY ("talento_id") REFERENCES "talento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motivo_reprovacao_proprio" ADD CONSTRAINT "motivo_reprovacao_proprio_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Uma pessoa ativa por CPF na empresa (a excluída a pedido não
-- conta). Índices parciais: o Prisma não os declara no schema.
CREATE UNIQUE INDEX "talento_empresa_cpf_ativo_key" ON "talento"("empresa_id", "cpf") WHERE "excluido_em" IS NULL;

-- Um motivo próprio ativo por nome na empresa, sem diferença de maiúsculas.
CREATE UNIQUE INDEX "motivo_reprovacao_proprio_nome_ativo_key" ON "motivo_reprovacao_proprio"("empresa_id", lower("nome")) WHERE "arquivado_em" IS NULL;

-- Formas fixas (o servidor já confere; o banco garante).
ALTER TABLE "talento" ADD CONSTRAINT "talento_cpf_forma_check" CHECK ("cpf" ~ '^[0-9]{11}$');
ALTER TABLE "candidatura" ADD CONSTRAINT "candidatura_cpf_forma_check" CHECK ("cpf" ~ '^[0-9]{11}$');
ALTER TABLE "vaga" ADD CONSTRAINT "vaga_meta_dias_check" CHECK ("meta_dias" IS NULL OR "meta_dias" BETWEEN 1 AND 365);
ALTER TABLE "vaga" ADD CONSTRAINT "vaga_etapa_alcancada_check" CHECK ("etapa_alcancada" BETWEEN 1 AND 5);
