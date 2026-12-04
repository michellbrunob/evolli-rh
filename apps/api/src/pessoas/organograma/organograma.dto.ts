import {
  IsBoolean,
  IsNumber,
  IsUUID,
  Max,
  Min,
  ValidateIf,
} from "class-validator";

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
