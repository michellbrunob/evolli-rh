-- T222 (revisão) — lembrete de 1:1 de uma pessoa só: as pessoas do time que o
-- lembrete cita (vazio = o time todo). Aditiva.
--
-- PRIVILÉGIOS: nenhum GRANT novo.

-- AlterTable
ALTER TABLE "lembrete_1a1" ADD COLUMN "colaborador_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];
