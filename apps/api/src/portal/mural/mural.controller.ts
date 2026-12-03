import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UnsupportedMediaTypeException,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import type { Request, Response } from "express";
import { SessionGuard } from "../../auth/session/session.guard";
import { CsrfGuard } from "../../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../../auth/authorization/authorization.guard";
import { RequirePermission } from "../../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../../auth/request-metadata.util";
import { lerCorpoLimitado } from "../../users/perfil/foto-perfil.processamento";
import { AlvoPortal, PortalGuard, type AlvoDoPortal } from "../portal.guard";
import {
  ComentarioDto,
  EditarPublicacaoDto,
  EncerrarEnqueteDto,
  FixarDto,
  LinkDaImagemDto,
  ListarMuralQueryDto,
  PresencaDto,
  PublicarDto,
  VisualizacoesDto,
  VotoDto,
} from "./mural.dto";
import {
  MuralService,
  type ArquivoEnviado,
  type ArquivoParaEntregar,
  type LeitorDoMural,
} from "./mural.service";
import { LIMITE_DO_ANEXO } from "./regras-mural";

/** Cabeçalhos do envio de arquivo (o corpo é o arquivo, octet-stream). */
export const CABECALHO_TIPO_DO_ARQUIVO = "x-evolli-arquivo-tipo";
export const CABECALHO_EXTENSAO_DO_ARQUIVO = "x-evolli-arquivo-extensao";
export const CABECALHO_NOME_DO_ARQUIVO = "x-evolli-arquivo-nome";

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

async function lerArquivo(
  r: Request,
  limite: number,
  tipo: string | undefined,
  extensao: string | undefined,
  nome: string | undefined,
): Promise<ArquivoEnviado> {
  const conteudo = String(r.headers["content-type"] ?? "").split(";")[0] ?? "";
  if (conteudo.trim().toLowerCase() !== "application/octet-stream") {
    r.resume();
    throw new UnsupportedMediaTypeException();
  }
  const bytes = await lerCorpoLimitado(r, limite);
  return {
    bytes,
    tipoDeclarado: tipo ?? "",
    extensao: extensao ?? "",
    nome,
  };
}

/**
 * Entrega o arquivo para ver no próprio navegador (imagem, vídeo e PDF),
 * isolado (`sandbox`, `nosniff`), com faixa (`Range`) para o vídeo.
 */
function entregar(res: Response, arquivo: ArquivoParaEntregar) {
  const { total, faixa } = arquivo;
  res.set({
    "Content-Type": arquivo.tipo,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Accept-Ranges": "bytes",
    ...(arquivo.nome
      ? {
          "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(arquivo.nome)}`,
        }
      : {}),
  });
  if (faixa === "invalido") {
    res.set("Content-Range", `bytes */${total}`);
    res.status(416).end();
    return;
  }
  // O serviço já leu só o pedaço pedido (ou o arquivo inteiro, sem faixa).
  res.set("Content-Length", String(arquivo.bytes.length));
  if (faixa) {
    res.set("Content-Range", `bytes ${faixa.inicio}-${faixa.fim}/${total}`);
    res.status(206).end(arquivo.bytes);
    return;
  }
  res.status(200).end(arquivo.bytes);
}

/**
 * T225 — o Mural do Portal, lado do RH (D1): publicar, gerir e moderar, na
 * empresa ativa. `portal_mural` (rh, dp e master técnico). Escritas com
 * CSRF; respostas `no-store`. O parâmetro de rota nunca se chama `id`.
 */
@ApiTags("portal")
@Controller("portal/mural")
@UseGuards(SessionGuard, AuthorizationGuard)
export class MuralRhController {
  constructor(private readonly mural: MuralService) {}

  private leitor(a: AccessUser, r: Request): LeitorDoMural {
    return this.mural.leitorDoRh(ctx(a, r));
  }

  @Get("publicacoes")
  @RequirePermission("portal_mural", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Publicações do mural da empresa ativa" })
  listar(
    @Query() q: ListarMuralQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.listar(this.leitor(a, r), q.tipo, q.pagina ?? 1);
  }

  @Get("alcance")
  @RequirePermission("portal_mural", "read")
  @Header("Cache-Control", "no-store")
  alcance(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.mural.alcance(this.leitor(a, r).empresaId);
  }

  @Get("eventos")
  @RequirePermission("portal_mural", "read")
  @Header("Cache-Control", "no-store")
  eventos(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.mural.proximosEventos(this.leitor(a, r));
  }

  @Post("publicacoes")
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "create")
  @ApiOperation({ summary: "Publica no mural em nome da empresa" })
  publicar(
    @Body() dto: PublicarDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.publicar(dto, ctx(a, r));
  }

  @Post("anexos")
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "create")
  @ApiOperation({ summary: "Envia o anexo (foto, vídeo ou PDF)" })
  async enviarAnexo(
    @Headers(CABECALHO_TIPO_DO_ARQUIVO) tipo: string | undefined,
    @Headers(CABECALHO_EXTENSAO_DO_ARQUIVO) extensao: string | undefined,
    @Headers(CABECALHO_NOME_DO_ARQUIVO) nome: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const arquivo = await lerArquivo(
      r,
      LIMITE_DO_ANEXO.video,
      tipo,
      extensao,
      nome,
    );
    return this.mural.enviarAnexo(arquivo, ctx(a, r));
  }

  @Post("anexos/:anexoId/descartar")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "create")
  async descartarAnexo(
    @Param("anexoId", ParseUUIDPipe) anexoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.mural.descartarAnexo(anexoId, ctx(a, r));
  }

  @Get("anexos/:anexoId/arquivo")
  @RequirePermission("portal_mural", "read")
  async arquivo(
    @Param("anexoId", ParseUUIDPipe) anexoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    entregar(
      res,
      await this.mural.arquivoDoAnexo(
        this.leitor(a, r),
        anexoId,
        r.headers.range,
      ),
    );
  }

  @Post("publicacoes/:publicacaoId/editar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "alter")
  editar(
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @Body() dto: EditarPublicacaoDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.editar(publicacaoId, dto, ctx(a, r));
  }

  @Post("publicacoes/:publicacaoId/fixar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "alter")
  fixar(
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @Body() dto: FixarDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.fixar(publicacaoId, dto.fixada, ctx(a, r));
  }

  @Post("publicacoes/:publicacaoId/enquete")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "alter")
  encerrar(
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @Body() dto: EncerrarEnqueteDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.encerrarEnquete(publicacaoId, dto.encerrada, ctx(a, r));
  }

  @Post("publicacoes/:publicacaoId/excluir")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "alter")
  async excluir(
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.mural.excluir(publicacaoId, ctx(a, r));
  }

  @Get("publicacoes/:publicacaoId/interacoes")
  @RequirePermission("portal_mural", "read")
  @Header("Cache-Control", "no-store")
  interacoes(
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.interacoes(publicacaoId, ctx(a, r));
  }

  @Post("publicacoes/:publicacaoId/curtida")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "read")
  curtir(
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.curtir(this.leitor(a, r), publicacaoId);
  }

  @Get("publicacoes/:publicacaoId/comentarios")
  @RequirePermission("portal_mural", "read")
  @Header("Cache-Control", "no-store")
  comentarios(
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.comentarios(this.leitor(a, r), publicacaoId);
  }

  @Post("publicacoes/:publicacaoId/comentarios")
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "read")
  comentar(
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @Body() dto: ComentarioDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.comentar(this.leitor(a, r), publicacaoId, dto.texto);
  }

  @Post("comentarios/:comentarioId/editar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "read")
  editarComentario(
    @Param("comentarioId", ParseUUIDPipe) comentarioId: string,
    @Body() dto: ComentarioDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.editarComentario(
      this.leitor(a, r),
      comentarioId,
      dto.texto,
    );
  }

  @Post("comentarios/:comentarioId/excluir")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "alter")
  async excluirComentario(
    @Param("comentarioId", ParseUUIDPipe) comentarioId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.mural.excluirComentario(
      this.leitor(a, r),
      comentarioId,
      ctx(a, r),
    );
  }

  // ---- imagem fixada (R-17)

  @Get("imagem-fixada")
  @RequirePermission("portal_mural", "read")
  @Header("Cache-Control", "no-store")
  imagem(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.mural.imagemFixada(this.leitor(a, r).empresaId);
  }

  @Get("imagem-fixada/arquivo")
  @RequirePermission("portal_mural", "read")
  async arquivoDaImagem(
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    entregar(
      res,
      await this.mural.arquivoDaImagemFixada(
        this.leitor(a, r).empresaId,
        r.headers.range,
      ),
    );
  }

  @Post("imagem-fixada")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "alter")
  async enviarImagem(
    @Headers(CABECALHO_TIPO_DO_ARQUIVO) tipo: string | undefined,
    @Headers(CABECALHO_EXTENSAO_DO_ARQUIVO) extensao: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const arquivo = await lerArquivo(
      r,
      LIMITE_DO_ANEXO.imagem,
      tipo,
      extensao,
      undefined,
    );
    return this.mural.enviarImagemFixada(arquivo, ctx(a, r));
  }

  @Post("imagem-fixada/link")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "alter")
  link(
    @Body() dto: LinkDaImagemDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.linkDaImagemFixada(dto.link ?? null, ctx(a, r));
  }

  @Post("imagem-fixada/remover")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  @RequirePermission("portal_mural", "alter")
  async removerImagem(
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.mural.removerImagemFixada(ctx(a, r));
  }
}

/**
 * T225 — o mural no Portal do colaborador (D4): ler, curtir, comentar,
 * votar e responder presença. A pessoa e a empresa vêm do `PortalGuard`.
 */
@ApiTags("portal")
@Controller("portal/eu/mural")
@UseGuards(SessionGuard, PortalGuard)
export class MuralEuController {
  constructor(private readonly mural: MuralService) {}

  private leitor(alvo: AlvoDoPortal): LeitorDoMural {
    return {
      usuarioId: alvo.userId,
      empresaId: alvo.empresaId,
      moderador: false,
      votante: true,
    };
  }

  @Get("publicacoes")
  @Header("Cache-Control", "no-store")
  listar(@AlvoPortal() alvo: AlvoDoPortal, @Query() q: ListarMuralQueryDto) {
    return this.mural.listar(this.leitor(alvo), q.tipo, q.pagina ?? 1);
  }

  @Get("eventos")
  @Header("Cache-Control", "no-store")
  eventos(@AlvoPortal() alvo: AlvoDoPortal) {
    return this.mural.proximosEventos(this.leitor(alvo));
  }

  @Get("novidades")
  @Header("Cache-Control", "no-store")
  novidades(@AlvoPortal() alvo: AlvoDoPortal) {
    return this.mural.novidades(this.leitor(alvo));
  }

  @Post("visita")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  async visita(@AlvoPortal() alvo: AlvoDoPortal): Promise<void> {
    await this.mural.marcarVisita(this.leitor(alvo));
  }

  @Post("visualizacoes")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  async visualizacoes(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Body() dto: VisualizacoesDto,
  ): Promise<void> {
    await this.mural.visualizar(this.leitor(alvo), dto.ids);
  }

  @Get("anexos/:anexoId/arquivo")
  async arquivo(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("anexoId", ParseUUIDPipe) anexoId: string,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    entregar(
      res,
      await this.mural.arquivoDoAnexo(
        this.leitor(alvo),
        anexoId,
        r.headers.range,
      ),
    );
  }

  @Post("publicacoes/:publicacaoId/curtida")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  curtir(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
  ) {
    return this.mural.curtir(this.leitor(alvo), publicacaoId);
  }

  @Post("publicacoes/:publicacaoId/voto")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  votar(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @Body() dto: VotoDto,
  ) {
    return this.mural.votar(this.leitor(alvo), publicacaoId, dto.opcaoIds);
  }

  /** M-16 — "Li e estou ciente" (uma vez; não se desfaz). */
  @Post("publicacoes/:publicacaoId/leitura")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  confirmarLeitura(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.mural.confirmarLeitura(
      this.leitor(alvo),
      publicacaoId,
      ctx(a, r),
    );
  }

  @Post("publicacoes/:publicacaoId/presenca")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  presenca(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @Body() dto: PresencaDto,
  ) {
    return this.mural.responderPresenca(
      this.leitor(alvo),
      publicacaoId,
      dto.resposta ?? null,
    );
  }

  @Get("publicacoes/:publicacaoId/comentarios")
  @Header("Cache-Control", "no-store")
  comentarios(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
  ) {
    return this.mural.comentarios(this.leitor(alvo), publicacaoId);
  }

  @Post("publicacoes/:publicacaoId/comentarios")
  @UseGuards(CsrfGuard)
  comentar(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("publicacaoId", ParseUUIDPipe) publicacaoId: string,
    @Body() dto: ComentarioDto,
  ) {
    return this.mural.comentar(this.leitor(alvo), publicacaoId, dto.texto);
  }

  @Post("comentarios/:comentarioId/editar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  editarComentario(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("comentarioId", ParseUUIDPipe) comentarioId: string,
    @Body() dto: ComentarioDto,
  ) {
    return this.mural.editarComentario(
      this.leitor(alvo),
      comentarioId,
      dto.texto,
    );
  }

  @Post("comentarios/:comentarioId/excluir")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  async excluirComentario(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("comentarioId", ParseUUIDPipe) comentarioId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.mural.excluirComentario(
      this.leitor(alvo),
      comentarioId,
      ctx(a, r),
    );
  }

  @Get("imagem-fixada")
  @Header("Cache-Control", "no-store")
  imagem(@AlvoPortal() alvo: AlvoDoPortal) {
    return this.mural.imagemFixada(alvo.empresaId);
  }

  @Get("imagem-fixada/arquivo")
  async arquivoDaImagem(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    entregar(
      res,
      await this.mural.arquivoDaImagemFixada(alvo.empresaId, r.headers.range),
    );
  }
}
