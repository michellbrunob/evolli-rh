import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";

/**
 * T242 (R-223) — reativar conta desativada. Sem senha, a pessoa recebe o
 * convite por e-mail para criar a própria (o mesmo da "Nova conta").
 */
export class ReativarContaDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  password?: string;
}
