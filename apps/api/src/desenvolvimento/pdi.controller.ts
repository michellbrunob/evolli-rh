import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UnsupportedMediaTypeException,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import type { Request, Response } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { lerCorpoLimitado } from "../users/perfil/foto-perfil.processamento";
import { ANEXO_PDI_LIMITE_BYTES, disposicaoDoAnexo } from "./anexo-pdi.arquivo";
import {
  AgendaPreviaQueryDto,
  AgendarConversaDto,
  AlterarConversaDto,
  AlterarPdiDto,
  CancelarDto,
  ConcluirDto,
  CriarPdiDto,
  DuplicarPdiDto,
  EventosQueryDto,
  LinkDto,
  ListarModelosQueryDto,
  ListarPdisQueryDto,
  ModeloPdiDto,
  PausarDto,
  PdfDosPdisQueryDto,
  PedirAjusteDto,
  PlanoDto,
  RegistrarConversaDto,
  TextoDto,
} from "./pdi.dto";
import { PdiService } from "./pdi.service";
import { PdiLembreteService } from "./pdi-lembrete.service";
import { PdiAnexosService } from "./pdi-anexos.service";
import { PdiModelosService } from "./pdi-modelos.service";

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/** T222 — envia o PDF gerado (download privado, sem cache). */
function enviarPdf(res: Response, nome: string, bytes: Uint8Array): void {
  res.set({
    "Content-Type": "application/pdf",
    "Content-Length": String(bytes.length),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": disposicaoDoAnexo(nome),
  });
  res.status(200).end(Buffer.from(bytes));
}

export const CABECALHO_TIPO_DO_ANEXO = "x-evolli-anexo-tipo";
export const CABECALHO_EXTENSAO_DO_ANEXO = "x-evolli-anexo-extensao";
/** O nome do arquivo, codificado para URL (`encodeURIComponent`). */
export const CABECALHO_NOME_DO_ANEXO = "x-evolli-anexo-nome";

/**
 * T218 — Desenvolvimento (PDI): módulo, página do PDI e condução. Leitura
 * com `pdi/read` (o gestor só no time); edição e transições com
 * `pdi/alter` (RH e DP); condução com `conducao_pdi/alter` (RH, DP e
 * gestor). Escritas com CSRF; respostas `no-store`. Contrato no apêndice
 * de `docs/decisions/t218-desenvolvimento-ficha.md`.
 */
@ApiTags("desenvolvimento")
@Controller("pdis")
@UseGuards(SessionGuard)
export class PdisController {
  constructor(
    private readonly service: PdiService,
    private readonly anexos: PdiAnexosService,
    private readonly lembretes: PdiLembreteService,
  ) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Lista do módulo, com filtros e indicadores" })
  listar(
    @Query() q: ListarPdisQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.listar(q, ctx(a, r));
  }

  // Rotas fixas antes de ":pdiId".
  @Get("exportacao")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Excel da lista: PDIs, pontos e entregáveis com os filtros",
  })
  exportar(
    @Query() q: ListarPdisQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.exportar(q, ctx(a, r));
  }

  @Get("agenda-previa")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Datas das conversas pela cadência (prévia)" })
  agendaPrevia(
    @Query() q: AgendaPreviaQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.agendaPrevia(q, ctx(a, r));
  }

  @Post()
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Cria o PDI como rascunho (do zero ou de modelo)" })
  criar(
    @Body() dto: CriarPdiDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.criar(dto as never, ctx(a, r));
  }

  /** T222 — PDF dos PDIs selecionados (ids separados por vírgula). */
  @Get("pdf")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @ApiOperation({ summary: "PDF dos PDIs selecionados (sem a nota privada)" })
  async pdfDosSelecionados(
    @Query() q: PdfDosPdisQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    const p = await this.service.pdf(q.ids, ctx(a, r));
    enviarPdf(res, p.nome, p.bytes);
  }

  @Get(":pdiId/pdf")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @ApiOperation({ summary: "PDF do PDI (sem a nota privada)" })
  async pdf(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    const p = await this.service.pdf([id], ctx(a, r));
    enviarPdf(res, p.nome, p.bytes);
  }

  @Get(":pdiId")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "A página do PDI: plano, conversas e indicadores" })
  obter(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.detalhe(id, ctx(a, r));
  }

  @Patch(":pdiId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Altera os dados (título, período, gestor, cadência...)",
  })
  alterar(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Body() dto: AlterarPdiDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.alterar(
      id,
      dto as unknown as Record<string, unknown>,
      ctx(a, r),
    );
  }

  @Put(":pdiId/plano")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Grava o plano (categorias, pontos e entregáveis)" })
  plano(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Body() dto: PlanoDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.gravarPlano(id, dto, ctx(a, r));
  }

  @Post(":pdiId/ativar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Rascunho → em andamento" })
  ativar(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.ativar(id, ctx(a, r));
  }

  @Post(":pdiId/pausar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Em andamento → pausado (motivo obrigatório)" })
  pausar(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Body() dto: PausarDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.pausar(id, dto, ctx(a, r));
  }

  @Post(":pdiId/retomar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Pausado → em andamento" })
  retomar(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.retomar(id, ctx(a, r));
  }

  @Post(":pdiId/concluir")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Conclui: resultado por ponto e aprendizados",
  })
  concluir(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Body() dto: ConcluirDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.concluir(id, dto, ctx(a, r));
  }

  @Post(":pdiId/cancelar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Rascunho, em andamento ou pausado → cancelado" })
  cancelar(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Body() dto: CancelarDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.cancelar(id, dto, ctx(a, r));
  }

  @Post(":pdiId/arquivar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Arquiva o concluído ou cancelado" })
  arquivar(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.arquivar(id, ctx(a, r));
  }

  @Post(":pdiId/desarquivar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Desarquiva: volta ao estado anterior" })
  desarquivar(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.desarquivar(id, ctx(a, r));
  }

  @Post(":pdiId/lembrete")
  @HttpCode(202)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "T221 — lembrete por e-mail (em andamento)" })
  lembrete(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.lembretes.enviar(id, ctx(a, r));
  }

  @Delete(":pdiId")
  @HttpCode(204)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "alter")
  @ApiOperation({ summary: "Exclui o rascunho (D5)" })
  async excluir(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    await this.service.excluir(id, ctx(a, r));
  }

  @Post(":pdiId/duplicar")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("pdi", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Duplica para outra pessoa (rascunho, sem prazos)" })
  duplicar(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Body() dto: DuplicarPdiDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.duplicar(id, dto.colaboradorId, ctx(a, r));
  }

  // --- Entregáveis e comentários (condução) ------------------------------

  @Post(":pdiId/entregaveis/:entregavelId/concluir")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Marca o entregável como concluído" })
  concluirEntregavel(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) eid: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.acaoNoEntregavel(
      id,
      eid,
      "concluir",
      undefined,
      ctx(a, r),
    );
  }

  @Post(":pdiId/entregaveis/:entregavelId/reabrir")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Reabre o entregável concluído" })
  reabrirEntregavel(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) eid: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.acaoNoEntregavel(
      id,
      eid,
      "reabrir",
      undefined,
      ctx(a, r),
    );
  }

  @Post(":pdiId/entregaveis/:entregavelId/pedir-ajuste")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Pede ajuste (texto obrigatório): volta a pendente",
  })
  pedirAjuste(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) eid: string,
    @Body() dto: PedirAjusteDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.acaoNoEntregavel(
      id,
      eid,
      "pedir_ajuste",
      dto.texto,
      ctx(a, r),
    );
  }

  @Get(":pdiId/entregaveis/:entregavelId/comentarios")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Comentários do entregável" })
  comentarios(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) eid: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.comentarios(id, eid, ctx(a, r));
  }

  @Post(":pdiId/entregaveis/:entregavelId/comentarios")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Comenta o entregável" })
  comentar(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("entregavelId", ParseUUIDPipe) eid: string,
    @Body() dto: TextoDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.comentar(id, eid, dto.texto, ctx(a, r));
  }

  // --- Conversas (condução) ----------------------------------------------

  @Post(":pdiId/conversas")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Registra a conversa (prevista ou avulsa)" })
  registrarConversa(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Body() dto: RegistrarConversaDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.registrarConversa(id, dto, ctx(a, r));
  }

  @Post(":pdiId/conversas/agendar")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Agenda uma conversa fora da cadência" })
  agendarConversa(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Body() dto: AgendarConversaDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.agendarConversa(id, dto.data, ctx(a, r));
  }

  @Patch(":pdiId/conversas/:conversaId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Altera a data da prevista ou o registro da realizada",
  })
  alterarConversa(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("conversaId", ParseUUIDPipe) cid: string,
    @Body() dto: AlterarConversaDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.alterarConversa(id, cid, dto, ctx(a, r));
  }

  @Delete(":pdiId/conversas/:conversaId")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Remove uma conversa prevista" })
  removerConversa(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("conversaId", ParseUUIDPipe) cid: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.removerConversa(id, cid, ctx(a, r));
  }

  // --- Anexos --------------------------------------------------------------

  @Get(":pdiId/anexos")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Todos os anexos do PDI (aba Arquivos)" })
  listarAnexos(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.anexos.listar(id, ctx(a, r));
  }

  @Post(":pdiId/pontos/:pontoId/anexos")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Anexa um arquivo ao ponto (corpo octet-stream, até 10 MB)",
  })
  async enviarAnexo(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("pontoId", ParseUUIDPipe) pontoId: string,
    @Headers(CABECALHO_TIPO_DO_ANEXO) tipoDeclarado: string | undefined,
    @Headers(CABECALHO_EXTENSAO_DO_ANEXO) extensao: string | undefined,
    @Headers(CABECALHO_NOME_DO_ANEXO) nome: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const tipo = String(r.headers["content-type"] ?? "").split(";")[0] ?? "";
    if (tipo.trim().toLowerCase() !== "application/octet-stream") {
      r.resume();
      throw new UnsupportedMediaTypeException();
    }
    const bytes = await lerCorpoLimitado(r, ANEXO_PDI_LIMITE_BYTES);
    return this.anexos.enviarArquivo(
      id,
      pontoId,
      {
        bytes,
        tipoDeclarado: tipoDeclarado ?? "",
        extensao: extensao ?? "",
        nome,
      },
      ctx(a, r),
    );
  }

  @Post(":pdiId/pontos/:pontoId/links")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Anexa um link (curso, vídeo, artigo) ao ponto" })
  adicionarLink(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("pontoId", ParseUUIDPipe) pontoId: string,
    @Body() dto: LinkDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.anexos.adicionarLink(id, pontoId, dto, ctx(a, r));
  }

  @Get(":pdiId/anexos/:anexoId/arquivo")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("anexo_pdi", "read")
  @ApiOperation({ summary: "Baixa o arquivo anexado (privado)" })
  async baixarAnexo(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("anexoId", ParseUUIDPipe) anexoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    const arquivo = await this.anexos.baixar(id, anexoId, ctx(a, r));
    res.set({
      "Content-Type": arquivo.tipo,
      "Content-Length": String(arquivo.bytes.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": disposicaoDoAnexo(arquivo.nome),
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    res.status(200).end(arquivo.bytes);
  }

  @Delete(":pdiId/anexos/:anexoId")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("conducao_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Remove o anexo (arquivo ou link)" })
  removerAnexo(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Param("anexoId", ParseUUIDPipe) anexoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.anexos.remover(id, anexoId, ctx(a, r));
  }

  // --- Linha do tempo -----------------------------------------------------

  @Get(":pdiId/eventos")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Histórico (linha do tempo), com filtro por grupo" })
  eventos(
    @Param("pdiId", ParseUUIDPipe) id: string,
    @Query() q: EventosQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.eventos(id, q.grupo, ctx(a, r));
  }
}

/** T218 — a aba Desenvolvimento da ficha (atual, histórico e o estado vazio). */
@ApiTags("desenvolvimento")
@Controller("colaboradores/:colaboradorId/pdis")
@UseGuards(SessionGuard)
export class PdisDoColaboradorController {
  constructor(private readonly service: PdiService) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "PDI atual, histórico e se pode criar" })
  daFicha(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.daFicha(colaboradorId, ctx(a, r));
  }
}

/** T218 — modelos de PDI (do sistema e da empresa). */
@ApiTags("desenvolvimento")
@Controller("pdi-modelos")
@UseGuards(SessionGuard)
export class PdiModelosController {
  constructor(private readonly service: PdiModelosService) {}

  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("modelo_pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Modelos do sistema e da empresa" })
  listar(
    @Query() q: ListarModelosQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.listar(q.origem, ctx(a, r));
  }

  @Get(":modeloId")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("modelo_pdi", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "O modelo: plano, prazos relativos e onde foi usado",
  })
  obter(
    @Param("modeloId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.obter(id, ctx(a, r));
  }

  @Post()
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("modelo_pdi", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Cria um modelo da empresa" })
  criar(
    @Body() dto: ModeloPdiDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.criar(
      dto as unknown as Record<string, unknown>,
      ctx(a, r),
    );
  }

  @Put(":modeloId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("modelo_pdi", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Altera um modelo da empresa (o do sistema é só leitura)",
  })
  alterar(
    @Param("modeloId", ParseUUIDPipe) id: string,
    @Body() dto: ModeloPdiDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.alterar(
      id,
      dto as unknown as Record<string, unknown>,
      ctx(a, r),
    );
  }

  @Delete(":modeloId")
  @HttpCode(204)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("modelo_pdi", "alter")
  @ApiOperation({ summary: "Exclui (lógico) um modelo da empresa" })
  async excluir(
    @Param("modeloId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    await this.service.excluir(id, ctx(a, r));
  }

  @Post(":modeloId/duplicar")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("modelo_pdi", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Duplica (do sistema ou da empresa) para a empresa",
  })
  duplicar(
    @Param("modeloId", ParseUUIDPipe) id: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.service.duplicar(id, ctx(a, r));
  }
}
