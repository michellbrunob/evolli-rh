import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AccessUser } from "@prisma/client";
import type { Request } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { SomenteMasterTecnicoGuard } from "../sistema/somente-master-tecnico.guard";
import { RoadmapService } from "./roadmap.service";

type Corpo = Record<string, unknown>;

function objeto(corpo: unknown): Corpo {
  return corpo !== null && typeof corpo === "object" && !Array.isArray(corpo)
    ? (corpo as Corpo)
    : {};
}

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/**
 * T241 — Roadmap (docs/decisions/t241-roadmap.md). Toda conta do painel vê
 * o quadro, curte e sugere; a curadoria (revisar, recusar, excluir) é só do
 * master técnico. O item é identificado pelo número (`:numero`); parâmetros
 * nunca se chamam `id`. Escritas com CSRF; tudo `no-store`.
 */
@ApiTags("roadmap")
@Controller("roadmap")
@UseGuards(SessionGuard)
export class RoadmapController {
  constructor(private readonly roadmap: RoadmapService) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("roadmap", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "O quadro (ou, para o master, a curadoria)" })
  listar(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.roadmap.listar(ctx(a, r));
  }

  @Post("sugestoes")
  @HttpCode(201)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("roadmap", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Envia uma sugestão (R-215)" })
  sugerir(
    @Body() corpo: unknown,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.roadmap.sugerir(objeto(corpo), ctx(a, r));
  }

  @Post("itens/:numero/curtida")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("roadmap", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Curte ou descurte um item do quadro (R-214)" })
  curtir(
    @Param("numero", ParseIntPipe) numero: number,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.roadmap.curtir(numero, ctx(a, r));
  }

  @Put("itens/:numero")
  @HttpCode(200)
  @UseGuards(CsrfGuard, SomenteMasterTecnicoGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Master revisa o item (R-218)" })
  revisar(
    @Param("numero", ParseIntPipe) numero: number,
    @Body() corpo: unknown,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.roadmap.revisar(numero, objeto(corpo), ctx(a, r));
  }

  @Post("itens/:numero/recusa")
  @HttpCode(200)
  @UseGuards(CsrfGuard, SomenteMasterTecnicoGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Master recusa o item (R-217)" })
  recusar(
    @Param("numero", ParseIntPipe) numero: number,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.roadmap.recusar(numero, ctx(a, r));
  }

  @Delete("itens/:numero")
  @HttpCode(204)
  @UseGuards(CsrfGuard, SomenteMasterTecnicoGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Master exclui o item e as curtidas (R-218)" })
  async excluir(
    @Param("numero", ParseIntPipe) numero: number,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.roadmap.excluir(numero, ctx(a, r));
  }
}
