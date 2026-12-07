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
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { lerCorpoLimitado } from "../users/perfil/foto-perfil.processamento";
import {
  disposicaoDoDownload,
  nomeOriginalDoCabecalho,
} from "../pessoas/documentos-colaborador/documento-colaborador.arquivo";
import type { ContextoDoRh } from "./auditoria-recrutamento";
import { CandidaturasService } from "./candidaturas.service";
import {
  CURRICULO_LIMITE_BYTES,
  CurriculosService,
} from "./curriculos.service";
import { TalentosService } from "./talentos.service";
import { VagasService } from "./vagas.service";

/** Cabeçalhos do envio de arquivo (o corpo é o arquivo, octet-stream). */
export const CABECALHO_TIPO_DO_ARQUIVO = "x-evolli-arquivo-tipo";
export const CABECALHO_EXTENSAO_DO_ARQUIVO = "x-evolli-arquivo-extensao";
export const CABECALHO_NOME_DO_ARQUIVO = "x-evolli-arquivo-nome";

const ctx = (actor: AccessUser, req: Request): ContextoDoRh => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/** Lê o currículo enviado como octet-stream (até 10 MB). */
export async function lerCurriculo(
  r: Request,
  tipo: string | undefined,
  extensao: string | undefined,
  nome: string | undefined,
) {
  const conteudo = String(r.headers["content-type"] ?? "").split(";")[0] ?? "";
  if (conteudo.trim().toLowerCase() !== "application/octet-stream") {
    r.resume();
    throw new UnsupportedMediaTypeException();
  }
  const bytes = await lerCorpoLimitado(r, CURRICULO_LIMITE_BYTES);
  return {
    bytes,
    tipoDeclarado: tipo ?? "",
    extensao: extensao ?? "",
    nomeOriginal: nomeOriginalDoCabecalho(nome),
  };
}

const EXTENSAO: Record<string, string> = {
  pdf: "pdf",
  jpg: "jpg",
  png: "png",
  doc: "doc",
  docx: "docx",
  webp: "webp",
  heic: "heic",
};

/**
 * T229 — Recrutamento, lado do RH (R-02..R-16, R-24, R-25), na empresa
 * ativa. `recrutamento` (rh e master técnico); o arquivo do currículo pede
 * `curriculo_candidato`. Escritas com CSRF; respostas `no-store`. O
 * parâmetro de rota nunca se chama `id`.
 */
@ApiTags("recrutamento")
@Controller("recrutamento")
@UseGuards(SessionGuard, AuthorizationGuard)
export class RecrutamentoController {
  constructor(
    private readonly vagas: VagasService,
    private readonly candidaturas: CandidaturasService,
    private readonly talentos: TalentosService,
    private readonly curriculos: CurriculosService,
  ) {}

  // -------------------------------------------------------------- vagas

  @Get("vagas")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Vagas da empresa ativa, com resumo e contagens" })
  listarVagas(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.vagas.listar(ctx(a, r));
  }

  @Get("beneficios-disponiveis")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  beneficios(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.vagas.beneficiosDisponiveis(ctx(a, r));
  }

  /** R-117 — a cidade da empresa: o ponto de partida da Nova vaga. */
  @Get("local-da-empresa")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  localDaEmpresa(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.vagas.localDaEmpresa(ctx(a, r));
  }

  @Get("emails/previa")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  previaDoEmail(
    @Query("tipo") tipo: string,
    @Query("vagaId", ParseUUIDPipe) vagaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.previaDoEmail(tipo, vagaId, ctx(a, r));
  }

  @Post("carreiras/garantir")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  garantirCarreiras(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.vagas.garantirCarreiras(ctx(a, r));
  }

  @Get("vagas/:vagaId")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  detalheDaVaga(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.detalhe(vagaId, ctx(a, r));
  }

  @Post("vagas")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  @ApiOperation({ summary: "Cria a vaga (rascunho ou já publicada)" })
  criarVaga(
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.criar(corpo, ctx(a, r));
  }

  @Post("vagas/:vagaId/editar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  editarVaga(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.editar(vagaId, corpo, ctx(a, r));
  }

  @Post("vagas/:vagaId/publicar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  publicar(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.publicar(vagaId, ctx(a, r));
  }

  @Get("vagas/:vagaId/encerramento")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  previaDoEncerramento(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.previaDoEncerramento(vagaId, ctx(a, r));
  }

  @Post("vagas/:vagaId/encerrar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  encerrar(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.encerrar(vagaId, corpo, ctx(a, r));
  }

  @Post("vagas/:vagaId/reabrir")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  reabrir(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.reabrir(vagaId, ctx(a, r));
  }

  @Post("vagas/:vagaId/duplicar")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  duplicar(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.duplicar(vagaId, corpo, ctx(a, r));
  }

  @Post("vagas/:vagaId/excluir")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  excluirVaga(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.excluir(vagaId, corpo, ctx(a, r));
  }

  @Post("vagas/:vagaId/meta")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  meta(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.vagas.meta(vagaId, corpo, ctx(a, r));
  }

  // ------------------------------------------------------- candidaturas

  @Get("vagas/:vagaId/candidaturas")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  funil(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.funil(vagaId, ctx(a, r));
  }

  @Post("vagas/:vagaId/candidaturas")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  adicionarDoBanco(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const ids = Array.isArray(corpo?.talentoIds)
      ? (corpo.talentoIds as string[])
      : [];
    return this.candidaturas.adicionarTalentos(vagaId, ids, ctx(a, r));
  }

  @Post("candidaturas/mover")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  mover(
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.mover(corpo, ctx(a, r));
  }

  @Post("candidaturas/reprovar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  reprovar(
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.reprovar(corpo, ctx(a, r));
  }

  @Get("candidaturas/:candidaturaId")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  ficha(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.ficha(candidaturaId, ctx(a, r));
  }

  @Post("candidaturas/:candidaturaId/desfazer-reprovacao")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  desfazer(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.desfazerReprovacao(candidaturaId, ctx(a, r));
  }

  @Post("candidaturas/:candidaturaId/aprovar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  aprovar(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.aprovar(candidaturaId, corpo, ctx(a, r));
  }

  @Post("candidaturas/:candidaturaId/contratacao")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  contratacao(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.registrarContratacao(
      candidaturaId,
      corpo,
      ctx(a, r),
    );
  }

  @Post("candidaturas/:candidaturaId/dados")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  corrigir(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.corrigirDados(candidaturaId, corpo, ctx(a, r));
  }

  @Post("candidaturas/:candidaturaId/anotacoes")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  anotar(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.anotar(candidaturaId, corpo, ctx(a, r));
  }

  @Post("anotacoes/:anotacaoId/excluir")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  excluirAnotacao(
    @Param("anotacaoId", ParseUUIDPipe) anotacaoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.excluirAnotacao(anotacaoId, ctx(a, r));
  }

  // ------------------------------------------------------------ motivos

  @Get("motivos")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  motivos(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.candidaturas.motivos(ctx(a, r));
  }

  @Post("motivos")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  criarMotivo(
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.criarMotivo(corpo, ctx(a, r));
  }

  @Post("motivos/:motivoId/arquivar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  arquivarMotivo(
    @Param("motivoId", ParseUUIDPipe) motivoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.candidaturas.arquivarMotivo(motivoId, ctx(a, r));
  }

  // ----------------------------------------------------------- talentos

  @Get("talentos")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  listarTalentos(
    @Query() q: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const texto = (v: unknown) => (typeof v === "string" ? v : undefined);
    return this.talentos.listar(
      {
        busca: texto(q.busca),
        segmento: texto(q.segmento),
        situacao: texto(q.situacao),
        origem: texto(q.origem),
        experiencia: texto(q.experiencia),
        local: texto(q.local),
        uf: texto(q.uf),
        cidade: texto(q.cidade),
        pagina: Number(texto(q.pagina) ?? "1") || 1,
      },
      ctx(a, r),
    );
  }

  @Get("talentos/:talentoId")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  perfil(
    @Param("talentoId", ParseUUIDPipe) talentoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.talentos.perfil(talentoId, ctx(a, r));
  }

  @Post("talentos/:talentoId/excluir")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  excluirTalento(
    @Param("talentoId", ParseUUIDPipe) talentoId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.talentos.excluir(talentoId, corpo, ctx(a, r));
  }

  /** R-106: "Excluir do banco" para as pessoas selecionadas. */
  @Post("talentos/exclusao")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  excluirTalentos(
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.talentos.excluirVarios(corpo, ctx(a, r));
  }

  /** R-107: o RH corrige os dados da pessoa no perfil. */
  @Post("talentos/:talentoId/dados")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  corrigirTalento(
    @Param("talentoId", ParseUUIDPipe) talentoId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.talentos.corrigirDados(talentoId, corpo, ctx(a, r));
  }

  /** R-107: anotação no perfil, sem vaga. */
  @Post("talentos/:talentoId/anotacoes")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  anotarTalento(
    @Param("talentoId", ParseUUIDPipe) talentoId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.talentos.anotar(talentoId, corpo, ctx(a, r));
  }

  @Post("talentos/:talentoId/vagas")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  adicionarAVaga(
    @Param("talentoId", ParseUUIDPipe) talentoId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const vagaId = typeof corpo?.vagaId === "string" ? corpo.vagaId : "";
    return this.candidaturas.adicionarTalentos(vagaId, [talentoId], ctx(a, r));
  }

  @Post("talentos/:talentoId/curriculos")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  @ApiOperation({
    summary: "O RH envia outro currículo (o anterior fica como versão)",
  })
  async trocarCurriculo(
    @Param("talentoId", ParseUUIDPipe) talentoId: string,
    @Query("candidaturaId") candidaturaId: string | undefined,
    @Headers(CABECALHO_TIPO_DO_ARQUIVO) tipo: string | undefined,
    @Headers(CABECALHO_EXTENSAO_DO_ARQUIVO) extensao: string | undefined,
    @Headers(CABECALHO_NOME_DO_ARQUIVO) nome: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const uuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const arquivo = await lerCurriculo(r, tipo, extensao, nome);
    return this.talentos.trocarCurriculo(
      talentoId,
      arquivo,
      candidaturaId && uuid.test(candidaturaId) ? candidaturaId : null,
      ctx(a, r),
    );
  }

  // ---------------------------------------------------------- currículos

  @Get("curriculos/:curriculoId/arquivo")
  @RequirePermission("curriculo_candidato", "read")
  @ApiOperation({
    summary: "Baixa (ou mostra) o currículo aprovado pelo antivírus",
  })
  async baixar(
    @Param("curriculoId", ParseUUIDPipe) curriculoId: string,
    @Query("ver") ver: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ): Promise<void> {
    const arq = await this.curriculos.baixar(curriculoId, ctx(a, r));
    const neutro = `curriculo-${arq.criadoEm.toISOString().slice(0, 10)}.${EXTENSAO[arq.formato] ?? "bin"}`;
    const mostrar = ver === "1" && arq.visivel;
    res.set({
      "Content-Type": arq.tipo,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Length": String(arq.bytes.length),
      "Content-Disposition": mostrar
        ? disposicaoDoDownload(neutro, arq.nome).replace(
            /^attachment/,
            "inline",
          )
        : disposicaoDoDownload(neutro, arq.nome),
    });
    res.status(200).end(arq.bytes);
  }

  @Post("curriculos/:curriculoId/verificacao")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  verificarDeNovo(
    @Param("curriculoId", ParseUUIDPipe) curriculoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.curriculos.verificarDeNovo(curriculoId, ctx(a, r));
  }
}
