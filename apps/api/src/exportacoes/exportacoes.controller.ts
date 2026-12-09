import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AccessUser } from "@prisma/client";
import type { Request } from "express";
import { AuditService } from "../audit/audit.service";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { SessionGuard } from "../auth/session/session.guard";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { RegistrarExportacaoDto } from "./registrar-exportacao.dto";

/**
 * T242 (R-227) — toda exportação gerada no navegador passa por aqui antes de
 * o arquivo sair: sem o evento gravado na trilha, a tela não exporta. Os
 * dados já vieram por rotas autorizadas; aqui só fica o registro de quem
 * exportou o quê, na empresa ativa. Qualquer papel com sessão.
 */
@ApiTags("exportacoes")
@Controller("exportacoes")
@UseGuards(SessionGuard, CsrfGuard)
export class ExportacoesController {
  constructor(private readonly auditService: AuditService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Registra na trilha uma exportação da tela" })
  async registrar(
    @Body() dto: RegistrarExportacaoDto,
    @CurrentUser() user: AccessUser,
    @Req() req: Request,
  ): Promise<void> {
    const metadata = extractRequestMetadata(req);
    await this.auditService.recordOrThrow({
      actorType: "user",
      actorUserId: user.id,
      actorRole: user.role,
      companyId: user.companyId,
      action: "exportacao_registrada",
      resource: `exportacao_${dto.tipo}`,
      resourceId: dto.recursoId ?? null,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
      result: "success",
      requestId: metadata.requestId,
    });
  }
}
