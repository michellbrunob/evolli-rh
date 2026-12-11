import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { IsInt, IsOptional, Max, Min } from "class-validator";
import type { AccessSession, AccessUser } from "@prisma/client";
import type { Request } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import {
  CurrentSession,
  CurrentUser,
} from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import {
  PaginaDeSessoes,
  SESSOES_POR_PAGINA_MAXIMO,
  SESSOES_POR_PAGINA_PADRAO,
  SessoesSistemaService,
} from "./sessoes-sistema.service";

export class ListarSessoesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SESSOES_POR_PAGINA_MAXIMO)
  pageSize: number = SESSOES_POR_PAGINA_PADRAO;
}

/**
 * T253 — Segurança › Sessões no sistema: quem tem sessão válida agora, em
 * todas as empresas, e o encerramento da sessão de outra pessoa. Só o
 * `master_tecnico` (recurso `sessoes_sistema` do avaliador RBAC). O parâmetro
 * se chama `sessaoId` (não `id`) para o `AuthorizationGuard` não o tratar
 * como conta-alvo.
 */
@ApiTags("sistema")
@Controller("sistema/sessoes")
@UseGuards(SessionGuard)
export class SessoesSistemaController {
  constructor(private readonly sessoes: SessoesSistemaService) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("sessoes_sistema", "read")
  @ApiOperation({
    summary:
      "Sessões válidas de todas as contas, da atividade mais recente para a mais antiga.",
  })
  listar(
    @Query() query: ListarSessoesQueryDto,
    @CurrentUser() ator: AccessUser,
    @CurrentSession() sessao: AccessSession,
    @Req() req: Request,
  ): Promise<PaginaDeSessoes> {
    return this.sessoes.listar(
      ator,
      sessao.id,
      { page: query.page, pageSize: query.pageSize },
      extractRequestMetadata(req),
    );
  }

  @Delete(":sessaoId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("sessoes_sistema", "manage")
  @ApiOperation({
    summary:
      "Encerra a sessão de outra pessoa; ela é desconectada na próxima ação.",
  })
  async encerrar(
    @Param("sessaoId", new ParseUUIDPipe()) sessaoId: string,
    @CurrentUser() ator: AccessUser,
    @CurrentSession() sessao: AccessSession,
    @Req() req: Request,
  ): Promise<void> {
    await this.sessoes.encerrar(
      sessaoId,
      ator,
      sessao.id,
      extractRequestMetadata(req),
    );
  }
}
