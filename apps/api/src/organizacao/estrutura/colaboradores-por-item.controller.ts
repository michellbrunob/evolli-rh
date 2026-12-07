import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import { IsOptional, IsUUID } from "class-validator";
import { SessionGuard } from "../../auth/session/session.guard";
import { AuthorizationGuard } from "../../auth/authorization/authorization.guard";
import { RequirePermission } from "../../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../../auth/session/current-user.decorator";
import { ColaboradoresPorItemService } from "./colaboradores-por-item.service";

export class ColaboradoresPorItemQueryDto {
  @IsOptional()
  @IsUUID()
  empresaId?: string;
}

/**
 * T233 (D4) — contagem de colaboradores por item da estrutura organizacional.
 * Só leitura e só números; exige leitura de colaboradores.
 */
@ApiTags("organizacao")
@Controller("estrutura-organizacional")
@UseGuards(SessionGuard)
export class ColaboradoresPorItemController {
  constructor(private readonly service: ColaboradoresPorItemService) {}

  @Get("colaboradores")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("colaborador", "read")
  @ApiOperation({
    summary:
      "Conta os colaboradores ativos lotados em cada cargo, departamento, área, centro de custo e unidade",
  })
  async contar(
    @Query() query: ColaboradoresPorItemQueryDto,
    @CurrentUser() actor: AccessUser,
  ) {
    return this.service.contar(actor, query.empresaId);
  }
}
