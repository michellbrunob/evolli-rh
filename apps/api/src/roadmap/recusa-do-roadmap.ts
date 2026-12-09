import { HttpException, HttpStatus } from "@nestjs/common";
import { CamposDoRoadmapRecusados, RecusaDoRoadmap } from "./regras-roadmap";

/** T241 — os códigos fixos das recusas do Roadmap. */
export type CodigoDoRoadmap = "campos_recusados" | "curadoria_nao_sugere";

/**
 * T241 — recusa do Roadmap: 422 com um código fixo e, quando houver, os
 * campos recusados (nome e motivo, de listas fechadas das regras). Nunca o
 * valor enviado.
 */
export class RecusaDoRoadmapException extends HttpException {
  constructor(
    readonly codigo: CodigoDoRoadmap,
    readonly campos: Readonly<Record<string, string>> = {},
  ) {
    super(codigo, HttpStatus.UNPROCESSABLE_ENTITY);
    this.name = "RecusaDoRoadmapException";
  }
}

/** Roda a conferência pura e traduz as recusas dela para a resposta. */
export function conferir<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof CamposDoRoadmapRecusados) {
      throw new RecusaDoRoadmapException("campos_recusados", e.campos);
    }
    if (e instanceof RecusaDoRoadmap) {
      throw new RecusaDoRoadmapException(e.motivo as CodigoDoRoadmap);
    }
    throw e;
  }
}
