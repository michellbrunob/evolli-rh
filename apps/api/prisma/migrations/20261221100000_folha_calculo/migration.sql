-- T258 (paridade, entrega 4) — INSS e IRRF calculados pelo Evolli para
-- conferência: o lançamento fica marcado como "calculo" (o digitado à mão ou
-- informado pela contabilidade nunca é trocado pelo cálculo sem um pedido).
ALTER TYPE "OrigemLancamentoFolha" ADD VALUE 'calculo';
