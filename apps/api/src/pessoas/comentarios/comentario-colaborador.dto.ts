import { Type } from "class-transformer";
import { Allow, IsInt, IsOptional, Max, Min } from "class-validator";

/**
 * T219 — corpo de criar e editar comentário. O conteúdo é conferido e limpo
 * no service (lista branca), que devolve o erro por campo (`conteudo`).
 */
export class ConteudoDoComentarioDto {
  @Allow()
  conteudo!: unknown;
}

/** T219 — página da lista (30 por página, mais recentes primeiro). */
export class ListarComentariosQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  pagina?: number;
}
