-- T230 — Organograma de colaboradores. Aditiva: uma tabela nova.
--
--   organograma_colaborador — por pessoa e empresa, a posição manual do cartão
--                             (nula = layout automático) e o selo de gestor
--                             oculto. A hierarquia continua sendo o gestor
--                             direto do contrato (contrato_vinculo).
--
-- PRIVILÉGIOS: nenhum GRANT novo (ALTER DEFAULT PRIVILEGES de
-- infra/postgres/02_schema_and_grants.sql). "Reorganizar automaticamente"
-- zera as posições com UPDATE; nada é apagado.

-- CreateTable
CREATE TABLE "organograma_colaborador" (
    "colaborador_id" TEXT NOT NULL,
    "empresa_id" TEXT NOT NULL,
    "posicao_x" DOUBLE PRECISION,
    "posicao_y" DOUBLE PRECISION,
    "ocultar_selo_gestor" BOOLEAN NOT NULL DEFAULT false,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organograma_colaborador_pkey" PRIMARY KEY ("empresa_id","colaborador_id")
);

-- CreateIndex
CREATE INDEX "organograma_colaborador_colaborador_id_idx" ON "organograma_colaborador"("colaborador_id");

-- AddForeignKey
ALTER TABLE "organograma_colaborador" ADD CONSTRAINT "organograma_colaborador_colaborador_id_fkey" FOREIGN KEY ("colaborador_id") REFERENCES "colaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organograma_colaborador" ADD CONSTRAINT "organograma_colaborador_empresa_id_fkey" FOREIGN KEY ("empresa_id") REFERENCES "empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
