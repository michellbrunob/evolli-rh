import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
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
import { OrganogramaService } from "./organograma.service";
import {
  DefinirGestorDto,
  DefinirPosicaoDto,
  DefinirSeloGestorDto,
  LocalizarGestorPorCpfDto,
} from "./organograma.dto";

/**
 * T230 — o organograma da empresa ativa (aba Organograma de Colaboradores).
 * A empresa vem sempre da sessão. Parâmetro nunca se chama `id` (o
 * `AuthorizationGuard` o trataria como conta de acesso). `no-store`.
 */
@ApiTags("pessoas")
@Controller("organograma")
@UseGuards(SessionGuard)
export class OrganogramaController {
  constructor(private readonly service: OrganogramaService) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("organograma", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Pessoas com vinculo ativo na empresa ativa, com o gestor direto, a posicao e o selo",
  })
  async consultar(@CurrentUser() actor: AccessUser, @Req() req: Request) {
    return this.service.consultar({
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  /**
   * T230 — a importação localiza o gestor pelo CPF. `POST` para o CPF ir no
   * corpo, fora da URL e dos logs de acesso. Só devolve o id.
   */
  @Post("gestor-por-cpf")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("organograma", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Id de quem pode ser gestor na empresa ativa com o CPF informado (ou null)",
  })
  async gestorPorCpf(
    @Body() dto: LocalizarGestorPorCpfDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.gestorPorCpf(dto.cpf, {
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  @Put(":colaboradorId/gestor")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("organograma", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Grava o gestor direto (contrato do vinculo principal); recusa a propria pessoa, gestor inativo e ciclo",
  })
  async definirGestor(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @Body() dto: DefinirGestorDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.definirGestor(colaboradorId, dto.gestorId, {
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  @Put(":colaboradorId/posicao")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("organograma", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Grava a posicao manual do cartao" })
  async definirPosicao(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @Body() dto: DefinirPosicaoDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.definirPosicao(
      colaboradorId,
      { x: dto.x, y: dto.y },
      { actor, metadata: extractRequestMetadata(req) },
    );
  }

  @Put(":colaboradorId/selo-gestor")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("organograma", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Esconde ou mostra o selo de gestor do cartao" })
  async definirSeloGestor(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @Body() dto: DefinirSeloGestorDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.definirSeloGestor(colaboradorId, dto.ocultar, {
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  @Post("reorganizar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("organograma", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Apaga as posicoes manuais da empresa (layout automatico)",
  })
  async reorganizar(@CurrentUser() actor: AccessUser, @Req() req: Request) {
    return this.service.reorganizar({
      actor,
      metadata: extractRequestMetadata(req),
    });
  }
}
