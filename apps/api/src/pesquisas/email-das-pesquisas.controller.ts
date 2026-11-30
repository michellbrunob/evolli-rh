import {
  Body,
  Controller,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AccessUser } from "@prisma/client";
import { Allow, IsIn } from "class-validator";
import type { Request } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { EmailDasPesquisasService } from "./email-das-pesquisas.service";

class EnviarConvitesDto {
  @IsIn(["convite", "lembrete"])
  tipo!: "convite" | "lembrete";
}

class TesteDoOnboardingDto {
  @Allow() assunto?: unknown;
  @Allow() titulo?: unknown;
  @Allow() mensagem?: unknown;
  @Allow() nome?: unknown;
  @Allow() modelo?: unknown;
  @Allow() corPrincipal?: unknown;
  @Allow() corFundo?: unknown;
}

class CliqueDto {
  @Allow() convite?: unknown;
}

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/** T221 — e-mail nas pesquisas (R-07, R-09). Escritas com CSRF. */
@ApiTags("pesquisas")
@Controller("pesquisas")
@UseGuards(SessionGuard)
export class EmailDasPesquisasController {
  constructor(private readonly service: EmailDasPesquisasService) {}

  @Post("onboarding/teste-de-email")
  @HttpCode(202)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pesquisa", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Onboarding: enviar o convite de teste para mim" })
  teste(
    @Body() dto: TesteDoOnboardingDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.testeDoOnboarding(dto, ctx(a, r));
  }

  @Post(":pesquisaId/convites")
  @HttpCode(202)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pesquisa", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Pesquisa comum: convite ou lembrete por e-mail" })
  convites(
    @Param("pesquisaId", ParseUUIDPipe) id: string,
    @Body() dto: EnviarConvitesDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.enviarConvites(id, dto.tipo, ctx(a, r));
  }
}

/** T221 — D5: o clique no convite, pela página pública (sem sessão). */
@ApiTags("pesquisas")
@Controller("publico/pesquisas/:token")
export class CliqueDoConviteController {
  constructor(private readonly service: EmailDasPesquisasService) {}

  @Post("clique")
  @HttpCode(204)
  @ApiOperation({ summary: "Registra o primeiro clique no convite" })
  async clique(@Param("token") token: string, @Body() dto: CliqueDto) {
    await this.service.clique(token, dto?.convite);
  }
}
