import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { TIPOS_DO_PORTAL, type TipoDoPortal } from "./regras-portal";

const DIA_CIVIL = /^\d{4}-\d{2}-\d{2}$/;
const COMPETENCIA = /^\d{4}-(0[1-9]|1[0-2])$/;

// ---------------------------------------------------------------- RH

export class EnviarConvitesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  colaboradorIds!: string[];
}

export class PreviaDoConviteQueryDto {
  @IsOptional()
  @IsUUID()
  colaboradorId?: string;
}

export class ListarAlteracoesQueryDto {
  @IsOptional()
  @IsIn(["pendente", "decididas"])
  situacao?: "pendente" | "decididas";
}

export class RecusarAlteracaoDto {
  @IsString()
  @MaxLength(500)
  motivo!: string;
}

// ---------------------------------------------------------------- público

export class TokenDoConviteDto {
  @IsString()
  @MaxLength(200)
  token!: string;
}

export class ConfirmarCpfDto extends TokenDoConviteDto {
  @IsString()
  @MaxLength(20)
  cpf!: string;
}

export class ConcluirAtivacaoDto extends ConfirmarCpfDto {
  @IsOptional()
  @IsString()
  @MaxLength(254)
  emailAvisos?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  telefone?: string;

  @IsString()
  @MaxLength(256)
  senha!: string;

  @IsBoolean()
  @Equals(true)
  aceiteTermos!: true;
}

export class PrimeiroAcessoDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

// ---------------------------------------------------------------- Portal

export class AlterarSenhaDto {
  @IsString()
  @MaxLength(256)
  senhaAtual!: string;

  @IsString()
  @MaxLength(256)
  novaSenha!: string;
}

export class PedirAlteracaoDto {
  @IsObject()
  mudancas!: Record<string, unknown>;
}

export class PedidoDeAusenciaDto {
  @IsIn(TIPOS_DO_PORTAL)
  tipo!: TipoDoPortal;

  @Matches(DIA_CIVIL)
  @IsDateString({ strict: true })
  inicio!: string;

  @Matches(DIA_CIVIL)
  @IsDateString({ strict: true })
  fim!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10)
  diasVendidos?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observacao?: string;
}

export class CompetenciaQueryDto {
  @IsOptional()
  @Matches(COMPETENCIA)
  competencia?: string;
}

export class PeriodoQueryDto {
  @Matches(DIA_CIVIL)
  @IsDateString({ strict: true })
  inicio!: string;

  @Matches(DIA_CIVIL)
  @IsDateString({ strict: true })
  fim!: string;
}

export class MesQueryDto {
  @Matches(COMPETENCIA)
  mes!: string;
}

/** T224 (paridade) — dependente, conta bancária, formação ou troca. */
export class PedidoDoPortalDto {
  @IsIn(["dependente", "conta_bancaria", "formacao", "troca_escala"])
  tipo!: string;

  @IsObject()
  conteudo!: Record<string, unknown>;

  @IsOptional()
  @IsUUID()
  documentoId?: string;
}
