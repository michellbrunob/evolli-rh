import { Transform } from "class-transformer";
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
  Validate,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from "class-validator";
import {
  NOME_EXIBICAO_MAXIMO,
  NOME_EXIBICAO_MINIMO,
  nomeExibicaoValido,
  normalizarNomeExibicao,
} from "../../users/perfil/nome-exibicao.util";
import { ACCESS_ROLES } from "../access-roles.const";

@ValidatorConstraint({ name: "nomeDaConta", async: false })
class NomeDaContaConstraint implements ValidatorConstraintInterface {
  validate(valor: unknown): boolean {
    return nomeExibicaoValido(valor);
  }

  defaultMessage(): string {
    return `nome deve ter de ${NOME_EXIBICAO_MINIMO} a ${NOME_EXIBICAO_MAXIMO} caracteres, com ao menos uma letra`;
  }
}

export class CreateUserDto {
  @IsEmail()
  email!: string;

  /**
   * T226 — D6: sem senha, a conta nasce sem senha utilizável e a pessoa
   * recebe o convite por e-mail para criar a própria (7 dias, uso único).
   */
  @IsOptional()
  @IsString()
  @MinLength(1)
  password?: string;

  /**
   * T244 — D2: o nome da pessoa (opcional). Vira o nome de exibição da conta
   * e a saudação das boas-vindas; mesma regra de Meu perfil (T208).
   */
  @IsOptional()
  @Transform(({ value }) => normalizarNomeExibicao(value))
  @Validate(NomeDaContaConstraint)
  nome?: string | null;

  @IsIn(ACCESS_ROLES)
  role!: (typeof ACCESS_ROLES)[number];

  @IsOptional()
  @IsString()
  companyId?: string;

  @IsOptional()
  @IsString()
  unitId?: string;

  @IsOptional()
  @IsString()
  teamId?: string;
}
