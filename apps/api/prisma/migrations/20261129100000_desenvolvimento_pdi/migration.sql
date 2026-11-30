-- T218 — Desenvolvimento: PDI (Plano de Desenvolvimento Individual) da ficha
-- do colaborador e do módulo Desenvolvimento.
--
-- PDI → categorias (7 padrão + próprias) → pontos a desenvolver →
-- entregáveis (peso de 1 a 100; os do ponto somam 100, conferido pela
-- aplicação). Mais: comentários dos entregáveis, anexos dos pontos (arquivo
-- no armazenamento privado dos documentos, ou link), conversas (previstas
-- pela cadência e registradas), linha do tempo, lembretes gravados (D9, sem
-- envio) e os modelos de PDI da empresa (os do sistema ficam no código).
--
-- Isolamento por empresa: todo filho do PDI carrega `empresa_id` e aponta
-- para (pdi_id, empresa_id); ponto, entregável, comentário, anexo e
-- lembrete apontam para o pai pelo par (id, pdi_id) — nada cruza de PDI.
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql). Esta migration REVOGA:
--   - UPDATE e DELETE de pdi_evento e pdi_comentario: imutáveis (a remoção
--     de um rascunho apaga em cascata pela FK, como dona da tabela).
-- O PDI mantém DELETE só para excluir rascunho (D5), conferido na aplicação.

-- CreateEnum
CREATE TYPE "EstadoPdi" AS ENUM ('rascunho', 'em_andamento', 'pausado', 'concluido', 'cancelado');

-- CreateEnum
CREATE TYPE "FocoPdi" AS ENUM ('crescer_no_cargo', 'preparar_outro_cargo', 'novo_no_cargo', 'sucessao');

-- CreateEnum
CREATE TYPE "CadenciaPdi" AS ENUM ('quinzenal', 'mensal', 'bimestral');

-- CreateEnum
CREATE TYPE "ResultadoPontoPdi" AS ENUM ('atingido', 'parcial', 'nao_atingido');

-- CreateEnum
CREATE TYPE "EstadoEntregavelPdi" AS ENUM ('pendente', 'para_conferir', 'concluido', 'nao_entregue');

-- CreateEnum
CREATE TYPE "AndamentoConversaPdi" AS ENUM ('sem_andamento', 'no_ritmo', 'atencao', 'em_risco', 'travado');

-- CreateEnum
CREATE TYPE "ModoConversaPdi" AS ENUM ('livre', 'por_ponto');

-- CreateEnum
CREATE TYPE "TipoAnexoPdi" AS ENUM ('arquivo', 'link');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.criado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.alterado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.ativado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.pausado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.retomado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.concluido';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.cancelado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.arquivado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.excluido';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.pdi.duplicado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.entregavel.alterado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.comentario.registrado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.conversa.registrada';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.conversa.alterada';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.anexo.enviado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.anexo.removido';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.anexo.baixado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.modelo.criado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.modelo.alterado';
ALTER TYPE "AuditAction" ADD VALUE 'desenvolvimento.modelo.excluido';

-- CreateTable
CREATE TABLE "pdi" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "colaborador_id" TEXT NOT NULL,
    "gestor_responsavel_id" TEXT,
    "titulo" VARCHAR(120),
    "descricao" TEXT,
    "foco" "FocoPdi",
    "cargo_alvo_id" TEXT,
    "inicio" DATE,
    "fim" DATE,
    "cadencia" "CadenciaPdi",
    "primeira_conversa" DATE,
    "lembrete_gestor" BOOLEAN NOT NULL DEFAULT true,
    "lembrete_colaborador" BOOLEAN NOT NULL DEFAULT true,
    "lembrete_rh" BOOLEAN NOT NULL DEFAULT false,
    "estado" "EstadoPdi" NOT NULL DEFAULT 'rascunho',
    "ativado_em" TIMESTAMP(3),
    "ativado_por_id" TEXT,
    "pausado_em" TIMESTAMP(3),
    "pausa_motivo" VARCHAR(500),
    "pausa_retomada_prevista" DATE,
    "concluido_em" TIMESTAMP(3),
    "concluido_por_id" TEXT,
    "aprendizados" TEXT,
    "cancelado_em" TIMESTAMP(3),
    "cancelado_por_id" TEXT,
    "cancelamento_motivo" VARCHAR(500),
    "cancelado_por_desligamento" BOOLEAN NOT NULL DEFAULT false,
    "arquivado_em" TIMESTAMP(3),
    "arquivado_por_id" TEXT,
    "modelo_origem_id" TEXT,
    "modelo_origem_nome" VARCHAR(120),
    "pdi_anterior_id" TEXT,
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pdi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdi_categoria" (
    "id" TEXT NOT NULL,
    "pdi_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "chave" VARCHAR(40),
    "nome" VARCHAR(40) NOT NULL,
    "ordem" INTEGER NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pdi_categoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdi_ponto" (
    "id" TEXT NOT NULL,
    "pdi_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "categoria_id" TEXT NOT NULL,
    "titulo" VARCHAR(80) NOT NULL,
    "descricao" TEXT,
    "prazo" DATE,
    "prazo_relativo_mes" INTEGER,
    "ordem" INTEGER NOT NULL,
    "resultado" "ResultadoPontoPdi",
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pdi_ponto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdi_entregavel" (
    "id" TEXT NOT NULL,
    "pdi_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "ponto_id" TEXT NOT NULL,
    "titulo" VARCHAR(120) NOT NULL,
    "peso" INTEGER NOT NULL,
    "peso_manual" BOOLEAN NOT NULL DEFAULT false,
    "estado" "EstadoEntregavelPdi" NOT NULL DEFAULT 'pendente',
    "ordem" INTEGER NOT NULL,
    "entregue_em" TIMESTAMP(3),
    "concluido_em" TIMESTAMP(3),
    "concluido_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pdi_entregavel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdi_comentario" (
    "id" TEXT NOT NULL,
    "pdi_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "entregavel_id" TEXT NOT NULL,
    "autor_id" TEXT NOT NULL,
    "texto" VARCHAR(2000) NOT NULL,
    "pedido_ajuste" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pdi_comentario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdi_anexo" (
    "id" TEXT NOT NULL,
    "pdi_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "ponto_id" TEXT NOT NULL,
    "tipo" "TipoAnexoPdi" NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "url" VARCHAR(2000),
    "chave" VARCHAR(300),
    "formato" VARCHAR(10),
    "tamanho_bytes" INTEGER,
    "hash_sha256" VARCHAR(64),
    "enviado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removido_em" TIMESTAMP(3),
    "removido_por_id" TEXT,

    CONSTRAINT "pdi_anexo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdi_conversa" (
    "id" TEXT NOT NULL,
    "pdi_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "origem" VARCHAR(20) NOT NULL,
    "data_prevista" DATE,
    "realizada_em" DATE,
    "andamento" "AndamentoConversaPdi",
    "modo" "ModoConversaPdi",
    "texto" TEXT,
    "itens" JSONB,
    "nota_privada" TEXT,
    "registrada_por_id" TEXT,
    "registrada_em" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pdi_conversa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdi_evento" (
    "id" TEXT NOT NULL,
    "pdi_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "grupo" VARCHAR(20) NOT NULL,
    "de" VARCHAR(40),
    "para" VARCHAR(40),
    "alvo_id" TEXT,
    "alvo_titulo" VARCHAR(200),
    "texto" VARCHAR(2000),
    "autor_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pdi_evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdi_lembrete" (
    "id" TEXT NOT NULL,
    "pdi_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "conversa_id" TEXT NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "data" DATE NOT NULL,
    "destinatarios" TEXT[],
    "situacao" VARCHAR(20) NOT NULL DEFAULT 'aguardando_email',
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pdi_lembrete_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pdi_modelo" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "descricao" VARCHAR(2000),
    "titulo_sugerido" VARCHAR(120),
    "foco" "FocoPdi",
    "publico" VARCHAR(200),
    "duracao_meses" INTEGER NOT NULL,
    "cadencia" "CadenciaPdi" NOT NULL,
    "plano" JSONB NOT NULL,
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    "excluido_em" TIMESTAMP(3),
    "excluido_por_id" TEXT,

    CONSTRAINT "pdi_modelo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pdi_empresa_id_estado_idx" ON "pdi"("empresa_id", "estado");

-- CreateIndex
CREATE INDEX "pdi_colaborador_id_idx" ON "pdi"("colaborador_id");

-- CreateIndex
CREATE INDEX "pdi_gestor_responsavel_id_idx" ON "pdi"("gestor_responsavel_id");

-- CreateIndex
CREATE UNIQUE INDEX "pdi_id_empresa_id_key" ON "pdi"("id", "empresa_id");

-- CreateIndex
CREATE INDEX "pdi_categoria_pdi_id_idx" ON "pdi_categoria"("pdi_id");

-- CreateIndex
CREATE UNIQUE INDEX "pdi_categoria_id_pdi_id_key" ON "pdi_categoria"("id", "pdi_id");

-- CreateIndex
CREATE INDEX "pdi_ponto_pdi_id_idx" ON "pdi_ponto"("pdi_id");

-- CreateIndex
CREATE INDEX "pdi_ponto_categoria_id_idx" ON "pdi_ponto"("categoria_id");

-- CreateIndex
CREATE UNIQUE INDEX "pdi_ponto_id_pdi_id_key" ON "pdi_ponto"("id", "pdi_id");

-- CreateIndex
CREATE INDEX "pdi_entregavel_pdi_id_idx" ON "pdi_entregavel"("pdi_id");

-- CreateIndex
CREATE INDEX "pdi_entregavel_ponto_id_idx" ON "pdi_entregavel"("ponto_id");

-- CreateIndex
CREATE UNIQUE INDEX "pdi_entregavel_id_pdi_id_key" ON "pdi_entregavel"("id", "pdi_id");

-- CreateIndex
CREATE INDEX "pdi_comentario_entregavel_id_idx" ON "pdi_comentario"("entregavel_id");

-- CreateIndex
CREATE INDEX "pdi_comentario_pdi_id_idx" ON "pdi_comentario"("pdi_id");

-- CreateIndex
CREATE INDEX "pdi_anexo_pdi_id_idx" ON "pdi_anexo"("pdi_id");

-- CreateIndex
CREATE INDEX "pdi_anexo_ponto_id_idx" ON "pdi_anexo"("ponto_id");

-- CreateIndex
CREATE INDEX "pdi_conversa_pdi_id_idx" ON "pdi_conversa"("pdi_id");

-- CreateIndex
CREATE UNIQUE INDEX "pdi_conversa_id_pdi_id_key" ON "pdi_conversa"("id", "pdi_id");

-- CreateIndex
CREATE INDEX "pdi_evento_pdi_id_criado_em_idx" ON "pdi_evento"("pdi_id", "criado_em");

-- CreateIndex
CREATE INDEX "pdi_lembrete_pdi_id_idx" ON "pdi_lembrete"("pdi_id");

-- CreateIndex
CREATE INDEX "pdi_lembrete_situacao_data_idx" ON "pdi_lembrete"("situacao", "data");

-- CreateIndex
CREATE INDEX "pdi_modelo_empresa_id_idx" ON "pdi_modelo"("empresa_id");

-- AddForeignKey
ALTER TABLE "pdi" ADD CONSTRAINT "pdi_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi" ADD CONSTRAINT "pdi_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi" ADD CONSTRAINT "pdi_gestor_responsavel_id_fkey" FOREIGN KEY ("gestor_responsavel_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi" ADD CONSTRAINT "pdi_cargo_alvo_id_empresa_id_fkey" FOREIGN KEY ("cargo_alvo_id", "empresa_id") REFERENCES "cargo"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi" ADD CONSTRAINT "pdi_pdi_anterior_id_fkey" FOREIGN KEY ("pdi_anterior_id") REFERENCES "pdi"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_categoria" ADD CONSTRAINT "pdi_categoria_pdi_id_empresa_id_fkey" FOREIGN KEY ("pdi_id", "empresa_id") REFERENCES "pdi"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_ponto" ADD CONSTRAINT "pdi_ponto_pdi_id_empresa_id_fkey" FOREIGN KEY ("pdi_id", "empresa_id") REFERENCES "pdi"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_ponto" ADD CONSTRAINT "pdi_ponto_categoria_id_pdi_id_fkey" FOREIGN KEY ("categoria_id", "pdi_id") REFERENCES "pdi_categoria"("id", "pdi_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_entregavel" ADD CONSTRAINT "pdi_entregavel_pdi_id_empresa_id_fkey" FOREIGN KEY ("pdi_id", "empresa_id") REFERENCES "pdi"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_entregavel" ADD CONSTRAINT "pdi_entregavel_ponto_id_pdi_id_fkey" FOREIGN KEY ("ponto_id", "pdi_id") REFERENCES "pdi_ponto"("id", "pdi_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_comentario" ADD CONSTRAINT "pdi_comentario_pdi_id_empresa_id_fkey" FOREIGN KEY ("pdi_id", "empresa_id") REFERENCES "pdi"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_comentario" ADD CONSTRAINT "pdi_comentario_entregavel_id_pdi_id_fkey" FOREIGN KEY ("entregavel_id", "pdi_id") REFERENCES "pdi_entregavel"("id", "pdi_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_anexo" ADD CONSTRAINT "pdi_anexo_pdi_id_empresa_id_fkey" FOREIGN KEY ("pdi_id", "empresa_id") REFERENCES "pdi"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_anexo" ADD CONSTRAINT "pdi_anexo_ponto_id_pdi_id_fkey" FOREIGN KEY ("ponto_id", "pdi_id") REFERENCES "pdi_ponto"("id", "pdi_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_conversa" ADD CONSTRAINT "pdi_conversa_pdi_id_empresa_id_fkey" FOREIGN KEY ("pdi_id", "empresa_id") REFERENCES "pdi"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_evento" ADD CONSTRAINT "pdi_evento_pdi_id_empresa_id_fkey" FOREIGN KEY ("pdi_id", "empresa_id") REFERENCES "pdi"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_lembrete" ADD CONSTRAINT "pdi_lembrete_pdi_id_empresa_id_fkey" FOREIGN KEY ("pdi_id", "empresa_id") REFERENCES "pdi"("id", "empresa_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_lembrete" ADD CONSTRAINT "pdi_lembrete_conversa_id_pdi_id_fkey" FOREIGN KEY ("conversa_id", "pdi_id") REFERENCES "pdi_conversa"("id", "pdi_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pdi_modelo" ADD CONSTRAINT "pdi_modelo_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Um só PDI vigente (em andamento ou pausado) por pessoa e empresa: duas
-- ativações simultâneas esbarram aqui, e a aplicação traduz para 409.
CREATE UNIQUE INDEX "pdi_vigente_unico"
    ON "pdi" ("colaborador_id", "empresa_id")
    WHERE "estado" IN ('em_andamento', 'pausado');

-- Faixas e listas fechadas.
ALTER TABLE "pdi_entregavel"
    ADD CONSTRAINT "pdi_entregavel_peso_faixa" CHECK ("peso" BETWEEN 1 AND 100);
ALTER TABLE "pdi_ponto"
    ADD CONSTRAINT "pdi_ponto_prazo_relativo_faixa"
    CHECK ("prazo_relativo_mes" IS NULL OR "prazo_relativo_mes" BETWEEN 1 AND 24);
ALTER TABLE "pdi_conversa"
    ADD CONSTRAINT "pdi_conversa_origem_valida"
    CHECK ("origem" IN ('cadencia', 'agendada', 'avulsa'));
ALTER TABLE "pdi_conversa"
    ADD CONSTRAINT "pdi_conversa_tem_data"
    CHECK ("data_prevista" IS NOT NULL OR "realizada_em" IS NOT NULL);
ALTER TABLE "pdi_anexo"
    ADD CONSTRAINT "pdi_anexo_tipo_coerente"
    CHECK (("tipo" = 'link' AND "url" IS NOT NULL AND "chave" IS NULL)
        OR ("tipo" = 'arquivo' AND "chave" IS NOT NULL AND "url" IS NULL));
ALTER TABLE "pdi_lembrete"
    ADD CONSTRAINT "pdi_lembrete_tipo_valido"
    CHECK ("tipo" IN ('antes_da_conversa', 'sem_registro'));
ALTER TABLE "pdi_evento"
    ADD CONSTRAINT "pdi_evento_grupo_valido"
    CHECK ("grupo" IN ('pdi', 'entregaveis', 'arquivos', 'conversas', 'comentarios'));
ALTER TABLE "pdi_modelo"
    ADD CONSTRAINT "pdi_modelo_duracao_faixa" CHECK ("duracao_meses" BETWEEN 1 AND 24);

REVOKE UPDATE, DELETE ON TABLE "pdi_evento" FROM evolli_app;
REVOKE UPDATE, DELETE ON TABLE "pdi_comentario" FROM evolli_app;
