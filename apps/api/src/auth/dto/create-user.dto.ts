import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MinLength,
} from "class-validator";
import { ACCESS_ROLES } from "../access-roles.const";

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
