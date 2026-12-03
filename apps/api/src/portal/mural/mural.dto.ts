import { Type } from "class-transformer";
import {
  Allow,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";

/**
 * T225 — o corpo das rotas do mural. Os campos de conteúdo só passam pela
 * lista (`@Allow`): os limites e as mensagens moram nas regras puras
 * (`regras-mural.ts`), que respondem 422 com código.
 */
export class PublicarDto {
  @IsIn(["comunicado", "evento", "enquete"])
  tipo!: "comunicado" | "evento" | "enquete";

  @Allow() titulo?: unknown;
  @Allow() texto?: unknown;
  @IsOptional() @IsUUID() anexoId?: string;
  /** M-09 — "Avisar o time por e-mail". */
  @IsOptional() @IsBoolean() avisar?: boolean;
  /** M-08 — "Pedir confirmação de leitura" (comunicado) e o prazo. */
  @IsOptional() @IsBoolean() pedirLeitura?: boolean;
  @Allow() prazoLeitura?: unknown;
  @Allow() nome?: unknown;
  @Allow() data?: unknown;
  @Allow() inicio?: unknown;
  @Allow() termino?: unknown;
  @Allow() formato?: unknown;
  @Allow() local?: unknown;
  @Allow() pergunta?: unknown;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  opcoes?: unknown[];

  @IsOptional() @IsBoolean() multipla?: boolean;
  @IsOptional() @IsBoolean() anonima?: boolean;
  @Allow() encerraEm?: unknown;
}

export class EditarPublicacaoDto {
  @Allow() titulo?: unknown;
  @Allow() texto?: unknown;
}

export class FixarDto {
  @IsBoolean()
  fixada!: boolean;
}

export class EncerrarEnqueteDto {
  @IsBoolean()
  encerrada!: boolean;
}

export class ComentarioDto {
  @IsString()
  @MaxLength(4000)
  texto!: string;
}

export class VotoDto {
  @IsArray()
  @ArrayMaxSize(7)
  @IsUUID("all", { each: true })
  opcaoIds!: string[];
}

export class PresencaDto {
  @IsOptional()
  @IsIn(["vou", "talvez", "nao_vou", null])
  resposta!: "vou" | "talvez" | "nao_vou" | null;
}

export class VisualizacoesDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID("all", { each: true })
  ids!: string[];
}

export class LinkDaImagemDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  link?: string | null;
}

export class ListarMuralQueryDto {
  @IsOptional()
  @IsIn(["comunicado", "evento", "enquete"])
  tipo?: "comunicado" | "evento" | "enquete";

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  pagina?: number;
}
