-- T258 — Folha de Pagamento (Remuneração › Folha de Pagamento).
--
-- Uma folha por empresa e competência (dia 1 do mês); pessoas, lançamentos,
-- histórico e eventos com FK composta por empresa. Valores sempre >= 0 (a
-- natureza da rubrica dá o sinal). Nenhum percentual é aplicado pelo Evolli
-- nesta entrega (docs/decisions/t258-folha-de-pagamento.md). A trilha de
-- auditoria leva só ids e etiquetas; valores ficam no histórico da folha.

ALTER TYPE "AuditAction" ADD VALUE 'folha.configuracao.alterada';
ALTER TYPE "AuditAction" ADD VALUE 'folha.rubrica.registrada';
ALTER TYPE "AuditAction" ADD VALUE 'folha.rubrica.alterada';
ALTER TYPE "AuditAction" ADD VALUE 'folha.aberta';
ALTER TYPE "AuditAction" ADD VALUE 'folha.consultada';
ALTER TYPE "AuditAction" ADD VALUE 'folha.sincronizada';
ALTER TYPE "AuditAction" ADD VALUE 'folha.pessoas.incluidas';
ALTER TYPE "AuditAction" ADD VALUE 'folha.pessoa.removida';
ALTER TYPE "AuditAction" ADD VALUE 'folha.lancamento.registrado';
ALTER TYPE "AuditAction" ADD VALUE 'folha.lancamento.alterado';
ALTER TYPE "AuditAction" ADD VALUE 'folha.lancamento.removido';
ALTER TYPE "AuditAction" ADD VALUE 'folha.enviada.conferencia';
ALTER TYPE "AuditAction" ADD VALUE 'folha.devolvida.ajustes';
ALTER TYPE "AuditAction" ADD VALUE 'folha.fechada';
ALTER TYPE "AuditAction" ADD VALUE 'folha.reaberta';

-- CreateEnum
CREATE TYPE "ResponsavelFolha" AS ENUM ('equipe_interna', 'escritorio_externo', 'software');

-- CreateEnum
CREATE TYPE "SituacaoFolha" AS ENUM ('aberta', 'em_conferencia', 'fechada');

-- CreateEnum
CREATE TYPE "NaturezaRubricaFolha" AS ENUM ('provento', 'desconto', 'informativa');

-- CreateEnum
CREATE TYPE "OrigemLancamentoFolha" AS ENUM ('cadastro', 'beneficio', 'manual', 'contabilidade');

-- CreateEnum
CREATE TYPE "AcaoLancamentoFolha" AS ENUM ('criado', 'alterado', 'removido');

-- CreateEnum
CREATE TYPE "TipoEventoFolha" AS ENUM ('aberta', 'sincronizada', 'pessoas_incluidas', 'pessoa_removida', 'enviada_para_conferencia', 'devolvida_para_ajustes', 'fechada', 'reaberta');

-- CreateTable
CREATE TABLE "folha_configuracao" (
    "empresa_id" TEXT NOT NULL,
    "dia_fechamento" INTEGER,
    "dia_pagamento" INTEGER,
    "responsavel" "ResponsavelFolha",
    "responsavel_nome" TEXT,
    "observacao" TEXT,
    "atualizado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "folha_configuracao_pkey" PRIMARY KEY ("empresa_id")
);

-- CreateTable
CREATE TABLE "folha_rubrica" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "natureza" "NaturezaRubricaFolha" NOT NULL,
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "somente_informada" BOOLEAN NOT NULL DEFAULT false,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "criada_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "folha_rubrica_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folha_pagamento" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "competencia" DATE NOT NULL,
    "situacao" "SituacaoFolha" NOT NULL DEFAULT 'aberta',
    "versao" INTEGER NOT NULL DEFAULT 1,
    "data_fechamento" DATE,
    "data_pagamento" DATE,
    "responsavel" "ResponsavelFolha",
    "responsavel_nome" TEXT,
    "aberta_por_id" TEXT NOT NULL,
    "aberta_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviada_conferencia_por_id" TEXT,
    "enviada_conferencia_em" TIMESTAMP(3),
    "fechada_por_id" TEXT,
    "fechada_em" TIMESTAMP(3),
    "reaberturas" INTEGER NOT NULL DEFAULT 0,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "folha_pagamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folha_pessoa" (
    "id" TEXT NOT NULL,
    "folha_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "vinculo_id" TEXT NOT NULL,
    "incluida_por_id" TEXT NOT NULL,
    "incluida_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removida_em" TIMESTAMP(3),
    "removida_por_id" TEXT,
    "motivo_remocao" TEXT,

    CONSTRAINT "folha_pessoa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folha_lancamento" (
    "id" TEXT NOT NULL,
    "folha_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "folha_pessoa_id" TEXT NOT NULL,
    "rubrica_id" TEXT NOT NULL,
    "descricao" TEXT,
    "quantidade" DECIMAL(10,2),
    "valor" DECIMAL(12,2) NOT NULL,
    "origem" "OrigemLancamentoFolha" NOT NULL,
    "origem_id" TEXT,
    "memoria" TEXT NOT NULL,
    "editado_manualmente" BOOLEAN NOT NULL DEFAULT false,
    "removido_em" TIMESTAMP(3),
    "criado_por_id" TEXT NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "folha_lancamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folha_lancamento_historico" (
    "id" TEXT NOT NULL,
    "lancamento_id" TEXT NOT NULL,
    "folha_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "acao" "AcaoLancamentoFolha" NOT NULL,
    "origem" "OrigemLancamentoFolha" NOT NULL,
    "valor_anterior" DECIMAL(12,2),
    "valor_novo" DECIMAL(12,2),
    "justificativa" TEXT,
    "por_id" TEXT NOT NULL,
    "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "folha_lancamento_historico_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folha_evento" (
    "id" TEXT NOT NULL,
    "folha_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "tipo" "TipoEventoFolha" NOT NULL,
    "justificativa" TEXT,
    "quantidade" INTEGER,
    "por_id" TEXT NOT NULL,
    "em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "folha_evento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "folha_rubrica_empresa_id_codigo_key" ON "folha_rubrica"("empresa_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "folha_rubrica_id_empresa_id_key" ON "folha_rubrica"("id", "empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "folha_pagamento_empresa_id_competencia_key" ON "folha_pagamento"("empresa_id", "competencia");

-- CreateIndex
CREATE UNIQUE INDEX "folha_pagamento_id_empresa_id_key" ON "folha_pagamento"("id", "empresa_id");

-- CreateIndex
CREATE INDEX "folha_pessoa_empresa_id_idx" ON "folha_pessoa"("empresa_id");

-- CreateIndex
CREATE UNIQUE INDEX "folha_pessoa_folha_id_vinculo_id_key" ON "folha_pessoa"("folha_id", "vinculo_id");

-- CreateIndex
CREATE UNIQUE INDEX "folha_pessoa_id_empresa_id_key" ON "folha_pessoa"("id", "empresa_id");

-- CreateIndex
CREATE INDEX "folha_lancamento_folha_id_idx" ON "folha_lancamento"("folha_id");

-- CreateIndex
CREATE INDEX "folha_lancamento_folha_pessoa_id_idx" ON "folha_lancamento"("folha_pessoa_id");

-- CreateIndex
CREATE UNIQUE INDEX "folha_lancamento_id_empresa_id_key" ON "folha_lancamento"("id", "empresa_id");

-- CreateIndex
CREATE INDEX "folha_lancamento_historico_lancamento_id_idx" ON "folha_lancamento_historico"("lancamento_id");

-- CreateIndex
CREATE INDEX "folha_lancamento_historico_folha_id_idx" ON "folha_lancamento_historico"("folha_id");

-- CreateIndex
CREATE INDEX "folha_evento_folha_id_em_idx" ON "folha_evento"("folha_id", "em");

-- AddForeignKey
ALTER TABLE "folha_configuracao" ADD CONSTRAINT "folha_configuracao_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folha_rubrica" ADD CONSTRAINT "folha_rubrica_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folha_pagamento" ADD CONSTRAINT "folha_pagamento_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folha_pessoa" ADD CONSTRAINT "folha_pessoa_folha_id_empresa_id_fkey" FOREIGN KEY ("folha_id", "empresa_id") REFERENCES "folha_pagamento"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folha_pessoa" ADD CONSTRAINT "folha_pessoa_vinculo_id_empresa_id_fkey" FOREIGN KEY ("vinculo_id", "empresa_id") REFERENCES "vinculo_funcional"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folha_lancamento" ADD CONSTRAINT "folha_lancamento_folha_id_empresa_id_fkey" FOREIGN KEY ("folha_id", "empresa_id") REFERENCES "folha_pagamento"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folha_lancamento" ADD CONSTRAINT "folha_lancamento_folha_pessoa_id_empresa_id_fkey" FOREIGN KEY ("folha_pessoa_id", "empresa_id") REFERENCES "folha_pessoa"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folha_lancamento" ADD CONSTRAINT "folha_lancamento_rubrica_id_empresa_id_fkey" FOREIGN KEY ("rubrica_id", "empresa_id") REFERENCES "folha_rubrica"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folha_lancamento_historico" ADD CONSTRAINT "folha_lancamento_historico_lancamento_id_empresa_id_fkey" FOREIGN KEY ("lancamento_id", "empresa_id") REFERENCES "folha_lancamento"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folha_evento" ADD CONSTRAINT "folha_evento_folha_id_empresa_id_fkey" FOREIGN KEY ("folha_id", "empresa_id") REFERENCES "folha_pagamento"("id", "empresa_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Regras de integridade (F1, F3, F7).
ALTER TABLE "folha_configuracao"
  ADD CONSTRAINT "folha_configuracao_dia_fechamento_check" CHECK ("dia_fechamento" IS NULL OR "dia_fechamento" BETWEEN 1 AND 31),
  ADD CONSTRAINT "folha_configuracao_dia_pagamento_check" CHECK ("dia_pagamento" IS NULL OR "dia_pagamento" BETWEEN 1 AND 31);
ALTER TABLE "folha_rubrica"
  ADD CONSTRAINT "folha_rubrica_codigo_check" CHECK ("codigo" ~ '^[A-Z0-9_]{2,32}$');
ALTER TABLE "folha_pagamento"
  ADD CONSTRAINT "folha_pagamento_competencia_check" CHECK (EXTRACT(DAY FROM "competencia") = 1),
  ADD CONSTRAINT "folha_pagamento_versao_check" CHECK ("versao" >= 1),
  ADD CONSTRAINT "folha_pagamento_fechada_check" CHECK ("situacao" <> 'fechada' OR ("fechada_em" IS NOT NULL AND "fechada_por_id" IS NOT NULL));
ALTER TABLE "folha_lancamento"
  ADD CONSTRAINT "folha_lancamento_valor_check" CHECK ("valor" >= 0),
  ADD CONSTRAINT "folha_lancamento_quantidade_check" CHECK ("quantidade" IS NULL OR "quantidade" >= 0);

-- Histórico e eventos não se apagam; folhas, pessoas e lançamentos também não
-- (remoção só lógica).
REVOKE DELETE ON TABLE "folha_lancamento_historico" FROM evolli_app;
REVOKE UPDATE ON TABLE "folha_lancamento_historico" FROM evolli_app;
REVOKE DELETE ON TABLE "folha_evento" FROM evolli_app;
REVOKE UPDATE ON TABLE "folha_evento" FROM evolli_app;
REVOKE DELETE ON TABLE "folha_pagamento" FROM evolli_app;
REVOKE DELETE ON TABLE "folha_pessoa" FROM evolli_app;
REVOKE DELETE ON TABLE "folha_lancamento" FROM evolli_app;
