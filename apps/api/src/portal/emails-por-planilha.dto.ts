import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

/** Uma linha da planilha de e-mails (T224, D-20). */
export class LinhaDeEmailDto {
  @IsInt()
  @Min(1)
  linha!: number;

  @IsUUID()
  colaboradorId!: string;

  /** Vazio ou ausente: a linha não muda nada (não apaga o e-mail). */
  @IsOptional()
  @IsString()
  @MaxLength(320)
  email?: string | null;
}

export class EmailsPorPlanilhaDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => LinhaDeEmailDto)
  linhas!: LinhaDeEmailDto[];
}
