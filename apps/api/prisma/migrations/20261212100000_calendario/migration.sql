-- T234 — Calendário do RH. Aditiva: seis tabelas novas e valores novos da
-- trilha. Nenhum dado existente é apagado ou alterado.
--
--   calendario_evento           — reuniões, eventos e tarefas da equipe
--                                 (privado ou equipe), com a repetição.
--   calendario_excecao          — uma data da série: cancelada, concluída ou
--                                 com campos alterados só nela.
--   calendario_participante     — conta da equipe ou colaborador do evento.
--   calendario_pendencia_estado — prazo resolvido ou adiado (por empresa).
--   calendario_config_empresa   — limite de fora por departamento (%).
--   calendario_preferencia      — visão, camadas e semana, por conta e empresa.
--
-- "Toda a empresa" continua sendo publicação do Mural (mural_publicacao).
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql).

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'calendario.evento.criado';
ALTER TYPE "AuditAction" ADD VALUE 'calendario.evento.alterado';
ALTER TYPE "AuditAction" ADD VALUE 'calendario.evento.arquivado';
ALTER TYPE "AuditAction" ADD VALUE 'calendario.ocorrencia.alterada';
ALTER TYPE "AuditAction" ADD VALUE 'calendario.serie.dividida';
ALTER TYPE "AuditAction" ADD VALUE 'calendario.pendencia.marcada';
ALTER TYPE "AuditAction" ADD VALUE 'calendario.limite.alterado';

-- CreateTable
CREATE TABLE "calendario_evento" (
    "id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "autor_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "data" DATE NOT NULL,
    "hora_inicio" VARCHAR(5),
    "hora_fim" VARCHAR(5),
    "local" VARCHAR(300),
    "anotacao" VARCHAR(2000),
    "visibilidade" TEXT NOT NULL,
    "prioridade" TEXT,
    "concluida" BOOLEAN NOT NULL DEFAULT false,
    "repeticao" TEXT NOT NULL DEFAULT 'nenhuma',
    "intervalo" INTEGER NOT NULL DEFAULT 1,
    "dias_da_semana" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "repete_ate" DATE,
    "repete_vezes" INTEGER,
    "serie_origem_id" TEXT,
    "arquivado_em" TIMESTAMP(3),
    "arquivado_por_id" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calendario_evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendario_excecao" (
    "id" TEXT NOT NULL,
    "evento_id" TEXT NOT NULL,
    "data_ocorrencia" DATE NOT NULL,
    "cancelada" BOOLEAN NOT NULL DEFAULT false,
    "concluida" BOOLEAN,
    "campos" JSONB,
    "data_nova" DATE,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calendario_excecao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendario_participante" (
    "id" TEXT NOT NULL,
    "evento_id" TEXT NOT NULL,
    "usuario_id" TEXT,
    "colaborador_id" TEXT,

    CONSTRAINT "calendario_participante_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendario_pendencia_estado" (
    "empresa_id" TEXT NOT NULL,
    "chave" VARCHAR(120) NOT NULL,
    "resolvida_em" TIMESTAMP(3),
    "resolvida_por_id" TEXT,
    "adiado_para" DATE,
    "atualizado_por_id" TEXT NOT NULL,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calendario_pendencia_estado_pkey" PRIMARY KEY ("empresa_id","chave")
);

-- CreateTable
CREATE TABLE "calendario_config_empresa" (
    "empresa_id" TEXT NOT NULL,
    "limite_fora_pct" INTEGER NOT NULL DEFAULT 30,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calendario_config_empresa_pkey" PRIMARY KEY ("empresa_id")
);

-- CreateTable
CREATE TABLE "calendario_preferencia" (
    "user_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "preferencias" JSONB NOT NULL,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calendario_preferencia_pkey" PRIMARY KEY ("user_id","empresa_id")
);

-- CreateIndex
CREATE INDEX "calendario_evento_empresa_id_data_idx" ON "calendario_evento"("empresa_id", "data");

-- CreateIndex
CREATE INDEX "calendario_evento_autor_id_idx" ON "calendario_evento"("autor_id");

-- CreateIndex
CREATE INDEX "calendario_excecao_data_nova_idx" ON "calendario_excecao"("data_nova");

-- CreateIndex
CREATE UNIQUE INDEX "calendario_excecao_evento_id_data_ocorrencia_key" ON "calendario_excecao"("evento_id", "data_ocorrencia");

-- CreateIndex
CREATE INDEX "calendario_participante_usuario_id_idx" ON "calendario_participante"("usuario_id");

-- CreateIndex
CREATE INDEX "calendario_participante_colaborador_id_idx" ON "calendario_participante"("colaborador_id");

-- CreateIndex
CREATE UNIQUE INDEX "calendario_participante_evento_id_usuario_id_key" ON "calendario_participante"("evento_id", "usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "calendario_participante_evento_id_colaborador_id_key" ON "calendario_participante"("evento_id", "colaborador_id");

-- CreateIndex
CREATE INDEX "calendario_preferencia_empresa_id_idx" ON "calendario_preferencia"("empresa_id");

-- AddForeignKey
ALTER TABLE "calendario_evento" ADD CONSTRAINT "calendario_evento_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendario_evento" ADD CONSTRAINT "calendario_evento_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendario_excecao" ADD CONSTRAINT "calendario_excecao_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "calendario_evento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendario_participante" ADD CONSTRAINT "calendario_participante_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "calendario_evento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendario_participante" ADD CONSTRAINT "calendario_participante_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendario_participante" ADD CONSTRAINT "calendario_participante_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendario_pendencia_estado" ADD CONSTRAINT "calendario_pendencia_estado_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendario_config_empresa" ADD CONSTRAINT "calendario_config_empresa_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendario_preferencia" ADD CONSTRAINT "calendario_preferencia_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "access_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendario_preferencia" ADD CONSTRAINT "calendario_preferencia_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Valores fechados (o serviço confere antes; o banco garante).
ALTER TABLE "calendario_evento" ADD CONSTRAINT "calendario_evento_tipo_check" CHECK ("tipo" IN ('reuniao', 'evento', 'tarefa'));
ALTER TABLE "calendario_evento" ADD CONSTRAINT "calendario_evento_visibilidade_check" CHECK ("visibilidade" IN ('privado', 'equipe'));
ALTER TABLE "calendario_evento" ADD CONSTRAINT "calendario_evento_prioridade_check" CHECK ("prioridade" IS NULL OR "prioridade" IN ('baixa', 'media', 'alta'));
ALTER TABLE "calendario_evento" ADD CONSTRAINT "calendario_evento_repeticao_check" CHECK ("repeticao" IN ('nenhuma', 'diaria', 'semanal', 'mensal', 'anual'));
ALTER TABLE "calendario_evento" ADD CONSTRAINT "calendario_evento_intervalo_check" CHECK ("intervalo" BETWEEN 1 AND 12);
ALTER TABLE "calendario_evento" ADD CONSTRAINT "calendario_evento_repete_vezes_check" CHECK ("repete_vezes" IS NULL OR "repete_vezes" BETWEEN 1 AND 500);
ALTER TABLE "calendario_evento" ADD CONSTRAINT "calendario_evento_um_fim_check" CHECK ("repete_ate" IS NULL OR "repete_vezes" IS NULL);
ALTER TABLE "calendario_participante" ADD CONSTRAINT "calendario_participante_um_dos_dois_check" CHECK (("usuario_id" IS NULL) <> ("colaborador_id" IS NULL));
ALTER TABLE "calendario_config_empresa" ADD CONSTRAINT "calendario_config_empresa_limite_check" CHECK ("limite_fora_pct" IN (10, 20, 30, 40, 50));
