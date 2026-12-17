-- T258 — faltas e DSR na folha: a falta sem justificativa vira desconto
-- sozinha (salário ÷ 30 por dia, mais o descanso da semana). Quem registra
-- pode dizer que aquela falta não desconta, ou que não leva o descanso.
ALTER TYPE "OrigemLancamentoFolha" ADD VALUE 'ausencia';
ALTER TYPE "OrigemColunaFolha" ADD VALUE 'ausencias';

ALTER TABLE "ausencia"
  ADD COLUMN "descontar_na_folha" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "descontar_dsr" BOOLEAN NOT NULL DEFAULT true;
