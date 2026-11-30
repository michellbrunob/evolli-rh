import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import { Request } from "express";
import { SessionGuard } from "../../auth/session/session.guard";
import { CsrfGuard } from "../../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../../auth/authorization/authorization.guard";
import { RequirePermission } from "../../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../../auth/request-metadata.util";
import { ComentarioColaboradorService } from "./comentario-colaborador.service";
import {
  ConteudoDoComentarioDto,
  ListarComentariosQueryDto,
} from "./comentario-colaborador.dto";

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/**
 * T219 — Comentários da ficha do colaborador: só RH e DP, na empresa ativa
 * (D4). Escritas com CSRF; respostas `no-store`. Parâmetro nunca se chama
 * `id` (o `AuthorizationGuard` o trataria como conta de acesso). Contrato
 * no apêndice de `docs/decisions/t219-comentarios-ficha.md`.
 */
@ApiTags("pessoas")
@Controller("colaboradores/:colaboradorId/comentarios")
@UseGuards(SessionGuard)
export class ComentarioColaboradorController {
  constructor(private readonly service: ComentarioColaboradorService) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("comentario_colaborador", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Comentários da ficha, do mais recente ao mais antigo (30 por página)",
  })
  listar(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @Query() query: ListarComentariosQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.listar(colaboradorId, query.pagina ?? 1, ctx(a, r));
  }

  @Post()
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("comentario_colaborador", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Publica um comentário na ficha (HTML limpo no servidor)",
  })
  criar(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @Body() dto: ConteudoDoComentarioDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.criar(colaboradorId, dto.conteudo, ctx(a, r));
  }

  @Patch(":comentarioId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("comentario_colaborador", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Edita o comentário (só o autor)" })
  editar(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @Param("comentarioId", ParseUUIDPipe) comentarioId: string,
    @Body() dto: ConteudoDoComentarioDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.editar(
      colaboradorId,
      comentarioId,
      dto.conteudo,
      ctx(a, r),
    );
  }

  @Delete(":comentarioId")
  @HttpCode(204)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("comentario_colaborador", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Exclui o comentário (lógico): o autor ou o RH",
  })
  async excluir(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @Param("comentarioId", ParseUUIDPipe) comentarioId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.service.excluir(colaboradorId, comentarioId, ctx(a, r));
  }
}
