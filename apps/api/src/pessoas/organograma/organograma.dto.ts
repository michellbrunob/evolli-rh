import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsNumber,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  Validate,
  ValidateIf,
} from "class-validator";
import { CpfValido } from "../dados-pessoais/dados-pessoais.dto";
import {
  CPF_GRAVADO,
  normalizarCpf,
} from "../dados-pessoais/normalizacao-dados-pessoais.util";

/** Limite da coordenada do cartão (pixels do quadro, em valor absoluto). */
export const COORDENADA_MAXIMA = 1_000_000;

/**
 * T230 — corpo de `PUT /v1/organograma/:colaboradorId/gestor`. `null` deixa
 * a pessoa sem gestor (topo da hierarquia). Obrigatório: ausente é 400.
 */
export class DefinirGestorDto {
  // Ausente: o `IsUUID` recusa (400); `null` pula a checagem.
  @ValidateIf((o: DefinirGestorDto) => o.gestorId !== null)
  @IsUUID()
  gestorId!: string | null;
}

/** T230 — corpo de `PUT /v1/organograma/:colaboradorId/posicao`. */
export class DefinirPosicaoDto {
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-COORDENADA_MAXIMA)
  @Max(COORDENADA_MAXIMA)
  x!: number;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-COORDENADA_MAXIMA)
  @Max(COORDENADA_MAXIMA)
  y!: number;
}

/** T230 — corpo de `PUT /v1/organograma/:colaboradorId/selo-gestor`. */
export class DefinirSeloGestorDto {
  @IsBoolean()
  ocultar!: boolean;
}

/**
 * T230 — corpo de `POST /v1/organograma/gestor-por-cpf` (a coluna "Gestor
 * direto" da importação). O CPF vai no corpo, nunca na URL.
 */
export class LocalizarGestorPorCpfDto {
  @Transform(({ value }) => normalizarCpf(value))
  @IsString()
  @Matches(CPF_GRAVADO)
  @Validate(CpfValido)
  cpf!: string;
}
