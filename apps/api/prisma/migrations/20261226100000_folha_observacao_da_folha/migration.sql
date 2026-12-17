-- T258 — a observação passa a ser de cada folha (antes, uma só por empresa,
-- que não aparecia em lugar nenhum da folha).
ALTER TABLE "folha_pagamento" ADD COLUMN "observacao" TEXT;

-- O que já foi escrito na primeira folha vai para ela: a viva mais antiga.
UPDATE "folha_pagamento" f
SET "observacao" = c."observacao"
FROM "folha_configuracao" c
WHERE c."empresa_id" = f."empresa_id"
  AND c."observacao" IS NOT NULL
  AND f."id" = (
    SELECT x."id" FROM "folha_pagamento" x
    WHERE x."empresa_id" = c."empresa_id" AND x."excluida_em" IS NULL
    ORDER BY x."competencia" LIMIT 1
  );
