import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UnsupportedMediaTypeException,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import { Request, Response } from "express";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { SessionGuard } from "../auth/session/session.guard";
import { enviarPdf } from "../common/pdf/enviar-pdf";
import { lerCorpoLimitado } from "../users/perfil/foto-perfil.processamento";
import { HoleritesService } from "./holerites.service";
import { HOLERITE_LIMITE_BYTES } from "./regras-holerites";

type Corpo = Record<string, unknown>;

const objeto = (corpo: unknown): Corpo =>
  corpo !== null && typeof corpo === "object" && !Array.isArray(corpo)
    ? (corpo as Corpo)
    : {};

const UUID = new ParseUUIDPipe({ version: "4" });
/** Dono, páginas e leitura do PDF, em JSON com `encodeURIComponent`. */
const CABECALHO_DO_HOLERITE = "x-evolli-holerite";

function doCabecalho(bruto: string | undefined): unknown {
  if (!bruto) return null;
  try {
    return JSON.parse(decodeURIComponent(bruto)) as unknown;
  } catch {
    return null;
  }
}

/**
 * T258 (entrega 7) — holerites da folha do mês. RH, DP e o master técnico
 * operam e abrem os PDFs; o financeiro só vê a situação. Tudo `no-store`.
 */
@ApiTags("folha")
@Controller("folha/:folhaId/holerites")
@UseGuards(SessionGuard)
export class HoleritesController {
  constructor(private readonly holerites: HoleritesService) {}

  private ctx(actor: AccessUser, req: Request) {
    return { actor, metadata: extractRequestMetadata(req) };
  }

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Holerites da competência, por pessoa" })
  lista(
    @Param("folhaId", UUID) folhaId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.holerites.lista(folhaId, this.ctx(actor, req));
  }

  @Get("cadastro")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Nome, CPF e matrícula para reconhecer cada página do PDF",
  })
  cadastro(
    @Param("folhaId", UUID) folhaId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.holerites.cadastro(folhaId, this.ctx(actor, req));
  }

  @Post("envios")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Começa um envio (tipo, origem e arquivos)" })
  iniciar(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.holerites.iniciarEnvio(
      folhaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post("envios/:envioId/itens/:holeriteId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({
    summary: "Um holerite separado (corpo octet-stream, até 10 MB)",
  })
  async receber(
    @Param("folhaId", UUID) folhaId: string,
    @Param("envioId", UUID) envioId: string,
    @Param("holeriteId", UUID) holeriteId: string,
    @Headers(CABECALHO_DO_HOLERITE) dados: string | undefined,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    const tipo = String(req.headers["content-type"] ?? "").split(";")[0] ?? "";
    if (tipo.trim().toLowerCase() !== "application/octet-stream") {
      req.resume();
      throw new UnsupportedMediaTypeException();
    }
    const bytes = await lerCorpoLimitado(req, HOLERITE_LIMITE_BYTES);
    return this.holerites.receber(
      folhaId,
      envioId,
      holeriteId,
      bytes,
      doCabecalho(dados),
      this.ctx(actor, req),
    );
  }

  @Post("situacao")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Confere, desmarca ou remove da conferência" })
  situacao(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.holerites.mudarSituacao(
      folhaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post("publicar")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Põe no Portal os holerites conferidos" })
  publicar(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.holerites.publicar(
      folhaId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  @Post("retirar")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Retira do Portal, com o motivo" })
  retirar(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.holerites.retirar(folhaId, objeto(corpo), this.ctx(actor, req));
  }

  @Post("lembrar")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Lembra por e-mail quem ainda não abriu" })
  lembrar(
    @Param("folhaId", UUID) folhaId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.holerites.lembrar(folhaId, objeto(corpo), this.ctx(actor, req));
  }

  @Post(":holeriteId/ligar")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @Header("Cache-Control", "no-store")
  @HttpCode(200)
  @ApiOperation({ summary: "Liga o holerite (ou a página) a uma pessoa" })
  ligar(
    @Param("folhaId", UUID) folhaId: string,
    @Param("holeriteId", UUID) holeriteId: string,
    @Body() corpo: unknown,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.holerites.ligar(
      folhaId,
      holeriteId,
      objeto(corpo),
      this.ctx(actor, req),
    );
  }

  /** O PDF traz tudo do salário: só quem opera a folha abre. */
  @Get(":holeriteId/arquivo")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("folha_pagamento", "alter")
  @ApiOperation({ summary: "O PDF do holerite (privado)" })
  async arquivo(
    @Param("folhaId", UUID) folhaId: string,
    @Param("holeriteId", UUID) holeriteId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const p = await this.holerites.arquivo(
      folhaId,
      holeriteId,
      this.ctx(actor, req),
    );
    enviarPdf(res, p.nome, p.bytes, {
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
  }
}
