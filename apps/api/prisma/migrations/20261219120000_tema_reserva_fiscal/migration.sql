-- T247 (AJ-25) — Configurações › Aparência: o tema Reserva Fiscal.
-- Migration aditiva: só amplia o CHECK do tema da conta com o quinto código.
-- Não muda dado; quem já tem tema continua com ele.

ALTER TABLE "access_user" DROP CONSTRAINT "access_user_tema_aparencia_check";

ALTER TABLE "access_user"
    ADD CONSTRAINT "access_user_tema_aparencia_check"
        CHECK ("tema_aparencia" IS NULL OR "tema_aparencia" IN
            ('azul_institucional', 'evolli_claro', 'verde_petroleo', 'alto_contraste', 'reserva_fiscal'));
