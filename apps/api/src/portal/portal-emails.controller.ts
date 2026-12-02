import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import type { Request } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { EmailsPorPlanilhaDto } from "./emails-por-planilha.dto";
import { PortalEmailsService } from "./portal-emails.service";

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/**
 * T224 — D-20: "Atualizar e-mails" do Portal do RH. `rh` e `dp` com empresa
 * ativa (o `master_tecnico` pelo acesso total). A gravação passa também pela
 * permissão de contatos da ficha (o serviço de contatos confere de novo).
 */
@ApiTags("portal")
@Controller("portal/emails")
@UseGuards(SessionGuard)
export class PortalEmailsController {
  constructor(private readonly emails: PortalEmailsService) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("portal_convite", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Pessoas ativas com o e-mail atual (para o modelo da planilha)",
  })
  listar(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.emails.listar(ctx(a, r));
  }

  @Post("conferir")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("portal_convite", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Prévia da planilha de e-mails (não grava)" })
  conferir(
    @Body() dto: EmailsPorPlanilhaDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.emails.conferir(
      dto.linhas.map((l) => ({ ...l, email: l.email ?? null })),
      ctx(a, r),
    );
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("portal_convite", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Grava os e-mails válidos da planilha" })
  gravar(
    @Body() dto: EmailsPorPlanilhaDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.emails.gravar(
      dto.linhas.map((l) => ({ ...l, email: l.email ?? null })),
      ctx(a, r),
    );
  }
}
