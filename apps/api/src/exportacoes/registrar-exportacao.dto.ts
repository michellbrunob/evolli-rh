import { IsIn, IsOptional, IsUUID } from "class-validator";
import {
  TIPOS_DE_EXPORTACAO,
  type TipoDeExportacao,
} from "./tipos-de-exportacao";

/** T242 (R-227) — a exportação que a tela vai gerar agora. */
export class RegistrarExportacaoDto {
  @IsIn(TIPOS_DE_EXPORTACAO)
  tipo!: TipoDeExportacao;

  /** O registro exportado, quando é um só (pesquisa, benefício, pessoa…). */
  @IsOptional()
  @IsUUID()
  recursoId?: string;
}
