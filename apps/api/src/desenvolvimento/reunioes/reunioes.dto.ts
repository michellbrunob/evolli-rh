import { Transform, Type } from "class-transformer";
import {
  Allow,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import {
  RESPONSAVEIS,
  SITUACOES_1A1,
  type ResponsavelDoEntregavel,
  type SituacaoDe1a1,
} from "./regras-reunioes";

/** T222 — o contrato HTTP das Reuniões 1:1. */

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const ID_OU_NENHUM =
  /^(nenhum|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const lista = ({ value }: { value: unknown }) =>
  typeof value === "string"
    ? value
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean)
    : value;
const nulo = ({ value }: { value: unknown }) => (value === "" ? null : value);

export const ORDENACOES_1A1 = ["tempo", "nome"] as const;
export type Ordenacao1a1 = (typeof ORDENACOES_1A1)[number];

export class FiltrosDe1a1Dto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  busca?: string;

  @IsOptional()
  @Transform(lista)
  @IsArray()
  @IsIn(SITUACOES_1A1, { each: true })
  situacao?: SituacaoDe1a1[];

  /** Ids do gestor do cadastro (ou "nenhum"), separados por vírgula. */
  @IsOptional()
  @Transform(lista)
  @IsArray()
  @Matches(ID_OU_NENHUM, { each: true })
  gestorId?: string[];

  @IsOptional()
  @Transform(lista)
  @IsArray()
  @Matches(ID_OU_NENHUM, { each: true })
  departamentoId?: string[];

  @IsOptional()
  @IsIn(ORDENACOES_1A1)
  ordenar?: Ordenacao1a1;
}

export class ListarReunioesQueryDto extends FiltrosDe1a1Dto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  tamanhoPagina?: number;
}

export class PreparoQueryDto {
  @IsUUID()
  colaboradorId!: string;
}

export class EntregavelNovoDto {
  /** Sem título, o entregável é ignorado (R-16). */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  titulo?: string | null;

  @IsIn(RESPONSAVEIS)
  responsavel!: ResponsavelDoEntregavel;

  @IsOptional()
  @Transform(nulo)
  @Matches(DIA)
  prazo?: string | null;

  @IsOptional()
  @IsBoolean()
  levarProxima?: boolean;
}

export class RegistrarReuniaoDto {
  @IsUUID()
  colaboradorId!: string;

  /** Quem conduziu; `null` = o RH (sem gestor). */
  @IsOptional()
  @Transform(nulo)
  @IsUUID()
  gestorId?: string | null;

  /** Conferida no service (obrigatória, válida, nunca futura). */
  @IsOptional()
  @Allow()
  data?: unknown;

  @IsOptional()
  @Transform(nulo)
  @IsString()
  horario?: string | null;

  @IsOptional()
  @Allow()
  comentarios?: unknown;

  @IsOptional()
  @Allow()
  notaPrivada?: unknown;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => EntregavelNovoDto)
  entregaveis?: EntregavelNovoDto[];

  /** Entregáveis abertos de 1:1 anteriores marcados como feitos (R-17). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID("all", { each: true })
  concluirEntregaveis?: string[];

  /** D2 — avisar o colaborador por e-mail (marcado por padrão na tela). */
  @IsOptional()
  @IsBoolean()
  avisarColaborador?: boolean;
}

export class AlterarReuniaoDto {
  @IsOptional()
  @Allow()
  data?: unknown;

  @IsOptional()
  @Transform(nulo)
  @IsString()
  horario?: string | null;

  @IsOptional()
  @Allow()
  comentarios?: unknown;
}

export class NotaPrivadaDto {
  @Allow()
  notaPrivada!: unknown;
}

export class AlterarEntregavelDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  titulo?: string;

  @IsOptional()
  @IsIn(RESPONSAVEIS)
  responsavel?: ResponsavelDoEntregavel;

  @IsOptional()
  @Transform(nulo)
  @Matches(DIA)
  prazo?: string | null;

  @IsOptional()
  @IsBoolean()
  levarProxima?: boolean;
}

export class ComentarEntregavelDto {
  @IsString()
  @MaxLength(4000)
  texto!: string;

  @IsOptional()
  @IsBoolean()
  avisar?: boolean;
}

export class CriarLembreteDto {
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID("all", { each: true })
  gestorIds!: string[];

  @IsIn(["agora", "agendar"])
  quando!: "agora" | "agendar";

  /** Instante do envio agendado (ISO 8601, no futuro). */
  @IsOptional()
  @IsISO8601({ strict: true })
  enviarEm?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  prazoSemanas!: number;

  /** Revisão T222 (item 11): só estas pessoas do time (um gestor só). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID("all", { each: true })
  colaboradorIds?: string[];

  @IsOptional()
  @IsBoolean()
  reenviar?: boolean;
}

export class PreviaDoLembreteQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  prazoSemanas?: number;
}
