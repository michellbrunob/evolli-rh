import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import { Request, Response } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { CalendarioLeituraService } from "./calendario-leitura.service";
import { CalendarioEscritaService } from "./calendario-escrita.service";
import {
  EmpresaDoCalendarioQueryDto,
  PendenciasDoCalendarioQueryDto,
  PeriodoDoCalendarioQueryDto,
} from "./calendario.dto";

type Corpo = Record<string, unknown>;

/** O corpo como objeto (sem corpo, ou não objeto, vira `{}`). */
function objeto(corpo: unknown): Corpo {
  return corpo !== null && typeof corpo === "object" && !Array.isArray(corpo)
    ? (corpo as Corpo)
    : {};
}

/**
 * T234 — Calendário do RH (Pessoas › Calendário). RH e DP leem e escrevem;
 * o master técnico só lê (D1). A empresa vem da sessão (T189); `empresaId`
 * na consulta é opcional e, se vier, tem de ser a ativa. Parâmetros nunca se
 * chamam `id` (o `AuthorizationGuard` o trataria como conta de acesso).
 * Tudo `no-store`.
 */
@ApiTags("calendario")
@Controller("calendario")
@UseGuards(SessionGuard)
export class CalendarioController {
  constructor(
    private readonly leitura: CalendarioLeituraService,
    private readonly escrita: CalendarioEscritaService,
  ) {}

  private ctx(actor: AccessUser, req: Request) {
    return { actor, metadata: extractRequestMetadata(req) };
  }

  @Get("periodo")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("calendario", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Agenda, ausências, prazos, aniversários, feriados, DP e datas do período (até 62 dias)",
  })
  async periodo(
    @Query() query: PeriodoDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.leitura.periodo(query, this.ctx(actor, req));
  }

  @Get("pessoas")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("calendario", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Equipe de RH/DP e colaboradores ativos, para os participantes",
  })
  async pessoas(
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.leitura.pessoas(query.empresaId, this.ctx(actor, req));
  }

  @Post("eventos")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Cria reunião, evento ou tarefa (Só eu ou Equipe)" })
  async criar(
    @Body() corpo: unknown,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.criar(
      objeto(corpo),
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Patch("eventos/:eventoId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Edita a série toda (só o autor), inclusive concluir",
  })
  async alterar(
    @Param("eventoId") eventoId: string,
    @Body() corpo: unknown,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.alterar(
      eventoId,
      objeto(corpo),
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Delete("eventos/:eventoId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Exclui (arquiva) o evento; só o autor" })
  async arquivar(
    @Param("eventoId") eventoId: string,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.arquivar(
      eventoId,
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Put("eventos/:eventoId/ocorrencias/:dataOcorrencia")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Só esta data da série: cancelar, concluir ou alterar campos",
  })
  async salvarOcorrencia(
    @Param("eventoId") eventoId: string,
    @Param("dataOcorrencia") dataOcorrencia: string,
    @Body() corpo: unknown,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.salvarOcorrencia(
      eventoId,
      dataOcorrencia,
      objeto(corpo),
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Post("eventos/:eventoId/dividir")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Este e os seguintes: termina a série na véspera e cria outra",
  })
  async dividir(
    @Param("eventoId") eventoId: string,
    @Body() corpo: unknown,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.dividir(
      eventoId,
      objeto(corpo),
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Post("mural")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Toda a empresa: publica o evento no Mural" })
  async publicarNoMural(
    @Body() corpo: unknown,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.publicarNoMural(
      objeto(corpo),
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Patch("mural/:publicacaoId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Edita o evento publicado no Mural" })
  async editarNoMural(
    @Param("publicacaoId") publicacaoId: string,
    @Body() corpo: unknown,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.editarNoMural(
      publicacaoId,
      objeto(corpo),
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Delete("mural/:publicacaoId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Exclui o evento publicado no Mural" })
  async excluirDoMural(
    @Param("publicacaoId") publicacaoId: string,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.excluirDoMural(
      publicacaoId,
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Get("pendencias")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("calendario", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary:
      "Prazos de 30 dias atrás até 7, 30 ou 90 dias, e as tarefas próprias",
  })
  async pendencias(
    @Query() query: PendenciasDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.leitura.pendencias(
      { dias: query.dias ?? 30, empresaId: query.empresaId },
      this.ctx(actor, req),
    );
  }

  @Post("pendencias/marcar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Resolve, adia ou reabre prazos (a empresa toda)" })
  async marcar(
    @Body() corpo: unknown,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.marcarPendencias(
      objeto(corpo),
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Put("limite")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Limite de fora por departamento (10 a 50%)" })
  async limite(
    @Body() corpo: unknown,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.definirLimite(
      objeto(corpo),
      query.empresaId,
      this.ctx(actor, req),
    );
  }

  @Get("preferencias")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("calendario", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Preferências da tela (ou null)" })
  async preferencias(
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    // Sem preferências, o corpo é o JSON `null` (o Nest mandaria corpo vazio).
    res.json(
      await this.leitura.preferencias(query.empresaId, this.ctx(actor, req)),
    );
  }

  /** As preferências são da própria conta: basta ler o calendário. */
  @Put("preferencias")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("calendario", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Grava as preferências da tela" })
  async salvarPreferencias(
    @Body() corpo: unknown,
    @Query() query: EmpresaDoCalendarioQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.escrita.salvarPreferencias(
      objeto(corpo),
      query.empresaId,
      this.ctx(actor, req),
    );
  }
}
