import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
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
import type { Request, Response } from "express";
import { disposicaoDoAnexo } from "../anexo-pdi.arquivo";
import { SessionGuard } from "../../auth/session/session.guard";
import { CsrfGuard } from "../../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../../auth/authorization/authorization.guard";
import { RequirePermission } from "../../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../../auth/request-metadata.util";
import {
  AlterarEntregavelDto,
  AlterarReuniaoDto,
  ComentarEntregavelDto,
  CriarLembreteDto,
  FiltrosDe1a1Dto,
  ListarReunioesQueryDto,
  NotaPrivadaDto,
  PreparoQueryDto,
  PreviaDoLembreteQueryDto,
  RegistrarReuniaoDto,
} from "./reunioes.dto";
import { ReunioesService } from "./reunioes.service";
import { ReunioesLembreteService } from "./reunioes-lembrete.service";

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/**
 * T222 — Reuniões 1:1. Leitura com `reuniao_1a1/read` (RH, DP, master e o
 * gestor, só no time — o service limita); registro com `create`; edição,
 * entregáveis e exclusão com `alter`; a nota privada com
 * `nota_privada_1a1/alter` (o service exige o gestor da 1:1, o RH ou o
 * master); o lembrete aos gestores com `lembrete_1a1`. Escritas com CSRF;
 * respostas `no-store`. Os demais papéis recebem 403.
 */
@ApiTags("desenvolvimento")
@Controller("reunioes-1a1")
@UseGuards(SessionGuard)
export class ReunioesController {
  constructor(
    private readonly service: ReunioesService,
    private readonly lembretes: ReunioesLembreteService,
  ) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Pessoas com a situação de 1:1 e os indicadores" })
  listar(
    @Query() q: ListarReunioesQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.listar(q, ctx(a, r));
  }

  // Rotas fixas antes de ":reuniaoId".
  @Get("exportacao")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Linhas da lista com busca e filtros (Excel)" })
  exportar(
    @Query() q: FiltrosDe1a1Dto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.exportar(q, ctx(a, r));
  }

  @Get("pessoas")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Seletor de quem registrar (time ou todos)" })
  pessoas(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.service.pessoas(ctx(a, r));
  }

  @Get("preparo")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Gestor sugerido e entregáveis abertos anteriores" })
  preparo(
    @Query() q: PreparoQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.preparo(q.colaboradorId, ctx(a, r));
  }

  @Get("lembretes")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("lembrete_1a1", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Lembretes aos gestores (recentes)" })
  listarLembretes(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.lembretes.listar(ctx(a, r));
  }

  @Get("lembretes/gestores")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("lembrete_1a1", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Gestores com time e a situação de cada um" })
  gestores(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.lembretes.gestores(ctx(a, r));
  }

  @Get("lembretes/previa")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("lembrete_1a1", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Prévia do e-mail do lembrete (exemplo)" })
  previa(
    @Query() q: PreviaDoLembreteQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.lembretes.previa(q.prazoSemanas ?? 2, ctx(a, r));
  }

  @Post("lembretes/teste")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("lembrete_1a1", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Envia a prévia para o e-mail da própria conta" })
  teste(
    @Query() q: PreviaDoLembreteQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.lembretes.teste(q.prazoSemanas ?? 2, ctx(a, r));
  }

  @Post("lembretes")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("lembrete_1a1", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Lembra os gestores (agora ou agendado)" })
  criarLembrete(
    @Body() dto: CriarLembreteDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.lembretes.criar(dto, ctx(a, r));
  }

  @Delete("lembretes/:lembreteId")
  @HttpCode(204)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("lembrete_1a1", "create")
  @ApiOperation({ summary: "Cancela o lembrete agendado ou o reenvio" })
  async cancelarLembrete(
    @Param("lembreteId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    await this.lembretes.cancelar(id, ctx(a, r));
  }

  @Post()
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Registra a 1:1 (conversa que já aconteceu)" })
  registrar(
    @Body() dto: RegistrarReuniaoDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.registrar(dto, ctx(a, r));
  }

  @Get(":reuniaoId")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Página da 1:1 (a nota só para quem pode)" })
  detalhe(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.detalhe(id, ctx(a, r));
  }

  @Get(":reuniaoId/pdf")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "read")
  @ApiOperation({ summary: "PDF da 1:1 (sem a nota privada)" })
  async pdf(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    const p = await this.service.pdf(id, ctx(a, r));
    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": String(p.bytes.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": disposicaoDoAnexo(p.nome),
    });
    res.status(200).end(Buffer.from(p.bytes));
  }

  @Patch(":reuniaoId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Altera data, horário ou comentários" })
  alterar(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @Body() dto: AlterarReuniaoDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.alterar(id, dto, ctx(a, r));
  }

  @Put(":reuniaoId/nota")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("nota_privada_1a1", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Salva a nota privada (gestor da 1:1 e RH)" })
  salvarNota(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @Body() dto: NotaPrivadaDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.salvarNota(id, dto.notaPrivada, ctx(a, r));
  }

  @Delete(":reuniaoId")
  @HttpCode(204)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "alter")
  @ApiOperation({ summary: "Exclui a 1:1 com entregáveis e nota" })
  async excluir(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    await this.service.excluir(id, ctx(a, r));
  }

  @Post(":reuniaoId/entregaveis/:entregavelId/concluir")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Conclui o entregável" })
  concluir(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) e: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.concluirEntregavel(id, e, ctx(a, r));
  }

  @Post(":reuniaoId/entregaveis/:entregavelId/reabrir")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Reabre o entregável" })
  reabrir(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) e: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.reabrirEntregavel(id, e, ctx(a, r));
  }

  @Patch(":reuniaoId/entregaveis/:entregavelId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Edita o entregável (título obrigatório)" })
  alterarEntregavel(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) e: string,
    @Body() dto: AlterarEntregavelDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.alterarEntregavel(id, e, dto, ctx(a, r));
  }

  @Delete(":reuniaoId/entregaveis/:entregavelId")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Exclui o entregável" })
  excluirEntregavel(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) e: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.excluirEntregavel(id, e, ctx(a, r));
  }

  @Post(":reuniaoId/entregaveis/:entregavelId/comentarios")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Comenta o entregável (avisa o colaborador)" })
  comentar(
    @Param("reuniaoId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) e: string,
    @Body() dto: ComentarEntregavelDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.comentarEntregavel(id, e, dto, ctx(a, r));
  }
}

/** T222 — D3/R-26: o histórico de 1:1 da pessoa (e o cartão da ficha). */
@ApiTags("desenvolvimento")
@Controller("colaboradores/:colaboradorId/reunioes-1a1")
@UseGuards(SessionGuard)
export class ReunioesDoColaboradorController {
  constructor(private readonly service: ReunioesService) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("reuniao_1a1", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Histórico de 1:1 da pessoa" })
  historico(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.historico(colaboradorId, ctx(a, r));
  }
}
