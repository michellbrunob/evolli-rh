-- ---------------------------------------------------------------------------
-- T239 — foto de perfil da conta no R2 (ADR 0022, substitui a ADR 0018).
--
-- - `chave`: o objeto no R2 privado, fixo por conta. O banco deixa de guardar
--   a imagem: depois de levada ao R2, `conteudo` fica nulo.
-- - `conteudo` vira opcional e só existe nas fotos antigas, até a migração
--   (na primeira leitura ou na varredura ao subir a API) levá-las ao R2.
--   A CHECK de tamanho e de JPEG continua valendo enquanto houver bytes.
-- - Toda linha tem a chave ou os bytes.
-- ---------------------------------------------------------------------------

ALTER TABLE "access_user_foto" ALTER COLUMN "conteudo" DROP NOT NULL;

ALTER TABLE "access_user_foto" ADD COLUMN "chave" TEXT;

ALTER TABLE "access_user_foto"
  ADD CONSTRAINT "access_user_foto_chave_ou_conteudo_check"
  CHECK ("chave" IS NOT NULL OR "conteudo" IS NOT NULL);
