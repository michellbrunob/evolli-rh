import { Type } from "class-transformer";
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";

/**
 * T234 — consultas do Calendário do RH. Os corpos das escritas não têm
 * classe: a conferência é a das regras puras (`regras-evento`), que devolve
 * a mensagem própria de cada campo recusado.
 */
export class EmpresaDoCalendarioQueryDto {
  /** Opcional, como nos outros módulos: tem de ser a empresa ativa. */
  @IsOptional()
  @IsUUID()
  empresaId?: string;
}

export class PeriodoDoCalendarioQueryDto extends EmpresaDoCalendarioQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(10)
  de?: string;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  ate?: string;
}

export class PendenciasDoCalendarioQueryDto extends EmpresaDoCalendarioQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsIn([7, 30, 90])
  dias?: 7 | 30 | 90;
}
