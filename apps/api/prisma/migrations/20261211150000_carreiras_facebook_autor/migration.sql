-- T232 — página de carreiras: a rede Facebook e o nome de quem salvou por
-- último ("Editada em … por …"). Só colunas novas, opcionais (aditiva).
ALTER TABLE "pagina_carreiras" ADD COLUMN "facebook" VARCHAR(300);
ALTER TABLE "pagina_carreiras" ADD COLUMN "atualizado_por_nome" VARCHAR(120);
