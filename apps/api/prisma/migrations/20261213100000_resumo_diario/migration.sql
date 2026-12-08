-- T235 — Resumo diário de prazos por e-mail. Aditiva: a preferência da
-- própria conta (Configurações › Meu perfil), ligada por padrão. Nenhum dado
-- existente é apagado ou alterado.
ALTER TABLE "access_user"
  ADD COLUMN "receber_resumo_diario" BOOLEAN NOT NULL DEFAULT true;
