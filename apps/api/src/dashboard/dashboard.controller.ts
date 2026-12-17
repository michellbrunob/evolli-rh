import {
  Controller,
  Get,
  Header,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import type { Request, Response } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { enviarPdf } from "../common/pdf/enviar-pdf";
import { AnoDoRelatorioDto } from "./dashboard.dto";
import { RelatorioAnualService } from "./relatorio-anual.service";

/** Cabeçalho com o número de páginas do PDF (a janela "Relatório pronto"). */
export const CABECALHO_DE_PAGINAS = "x-evolli-paginas";

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/**
 * T223 — Dashboard: o relatório do ano em PDF. Só leitura (`GET`), com
 * `relatorio_anual/read` (RH, DP e o master técnico), na empresa ativa.
 * Respostas sem cache. Contrato em `docs/decisions/t223-relatorio-anual-pdf.md`.
 */
@ApiTags("dashboard")
@Controller("dashboard")
@UseGuards(SessionGuard)
export class DashboardController {
  constructor(private readonly relatorio: RelatorioAnualService) {}

  @Get("indicadores")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("relatorio_anual", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Indicadores do ano para as abas do Dashboard (T247, AJ-22)",
  })
  indicadores(
    @Query() q: AnoDoRelatorioDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.relatorio.indicadores(q.ano, ctx(a, r));
  }

  @Get("quem-falta")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("relatorio_anual", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Pessoas ativas sem data de nascimento ou gênero no cadastro (T264)",
  })
  quemFalta(
    @Query() q: AnoDoRelatorioDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.relatorio.quemFalta(q.ano, ctx(a, r));
  }

  @Get("relatorio-anual/previa")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("relatorio_anual", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Prévia do relatório do ano: selos, páginas e o nome do arquivo",
  })
  previa(
    @Query() q: AnoDoRelatorioDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.relatorio.previa(q.ano, ctx(a, r));
  }

  @Get("relatorio-anual.pdf")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("relatorio_anual", "read")
  @ApiOperation({ summary: "O relatório do ano em PDF (A4 deitado)" })
  async pdf(
    @Query() q: AnoDoRelatorioDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    const p = await this.relatorio.pdf(q.ano, ctx(a, r));
    enviarPdf(res, p.nome, p.bytes, {
      [CABECALHO_DE_PAGINAS]: String(p.paginas),
    });
  }
}
