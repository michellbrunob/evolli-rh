import { IsString, MaxLength, MinLength } from "class-validator";

/** T242 (R-225) — a própria pessoa troca a senha no painel. */
export class AlterarSenhaPropriaDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  senhaAtual!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  novaSenha!: string;
}
