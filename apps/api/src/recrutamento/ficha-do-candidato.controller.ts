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
import { disposicaoDoDownload } from "../pessoas/documentos-colaborador/documento-colaborador.arquivo";
import type { ContextoDoRh } from "./auditoria-recrutamento";
import { FichaDoCandidatoService } from "./ficha-do-candidato.service";
import {
  CABECALHO_EXTENSAO_DO_ARQUIVO,
  CABECALHO_NOME_DO_ARQUIVO,
  CABECALHO_TIPO_DO_ARQUIVO,
  lerCurriculo,
} from "./recrutamento.controller";

const ctx = (actor: AccessUser, req: Request): ContextoDoRh => ({
  actor,
  metadata: extractRequestMetadata(req),
});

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
 * T232 — a ficha do candidato (R-15): roteiro de entrevista com perguntas
 * do RH, documentos extras da candidatura, correção de anotação e o e-mail
 * de retorno enviado depois da reprovação. `recrutamento` (rh e master
 * técnico); o arquivo do documento pede `curriculo_candidato`, como o
 * currículo. Escritas com CSRF; respostas `no-store`.
 */
@ApiTags("recrutamento")
@Controller("recrutamento")
@UseGuards(SessionGuard, AuthorizationGuard)
export class FichaDoCandidatoController {
  constructor(private readonly ficha: FichaDoCandidatoService) {}

  // ------------------------------------------------------------ roteiro

  @Get("candidaturas/:candidaturaId/roteiro")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "As perguntas do roteiro criadas pelo RH" })
  roteiro(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ficha.roteiro(candidaturaId, ctx(a, r));
  }

  @Post("candidaturas/:candidaturaId/roteiro")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  criarPergunta(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ficha.criarPergunta(candidaturaId, corpo, ctx(a, r));
  }

  @Post("roteiro/:perguntaId")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  editarPergunta(
    @Param("perguntaId", ParseUUIDPipe) perguntaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ficha.editarPergunta(perguntaId, corpo, ctx(a, r));
  }

  @Post("roteiro/:perguntaId/arquivar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  arquivarPergunta(
    @Param("perguntaId", ParseUUIDPipe) perguntaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ficha.arquivarPergunta(perguntaId, true, ctx(a, r));
  }

  @Post("roteiro/:perguntaId/restaurar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  restaurarPergunta(
    @Param("perguntaId", ParseUUIDPipe) perguntaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ficha.arquivarPergunta(perguntaId, false, ctx(a, r));
  }

  @Post("roteiro/:perguntaId/anotacao")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  anotarPergunta(
    @Param("perguntaId", ParseUUIDPipe) perguntaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ficha.anotarPergunta(perguntaId, corpo, ctx(a, r));
  }

  // --------------------------------------------------------- documentos

  @Get("candidaturas/:candidaturaId/documentos")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  documentos(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ficha.documentos(candidaturaId, ctx(a, r));
  }

  @Post("candidaturas/:candidaturaId/documentos")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  @ApiOperation({ summary: "O RH anexa um documento à candidatura" })
  async anexarDocumento(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @Query("tipo") tipoDoDocumento: string | undefined,
    @Query("rotulo") rotulo: string | undefined,
    @Headers(CABECALHO_TIPO_DO_ARQUIVO) tipo: string | undefined,
    @Headers(CABECALHO_EXTENSAO_DO_ARQUIVO) extensao: string | undefined,
    @Headers(CABECALHO_NOME_DO_ARQUIVO) nome: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const arquivo = await lerCurriculo(r, tipo, extensao, nome);
    return this.ficha.anexarDocumento(
      candidaturaId,
      tipoDoDocumento,
      rotulo,
      arquivo,
      ctx(a, r),
    );
  }

  @Get("documentos/:documentoId/arquivo")
  @RequirePermission("curriculo_candidato", "read")
  async baixarDocumento(
    @Param("documentoId", ParseUUIDPipe) documentoId: string,
    @Query("ver") ver: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ): Promise<void> {
    const arq = await this.ficha.baixarDocumento(documentoId, ctx(a, r));
    const neutro = `documento-${arq.criadoEm.toISOString().slice(0, 10)}.${EXTENSAO[arq.formato] ?? "bin"}`;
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

  // ---------------------------------------------------------- anotações

  @Post("anotacoes/:anotacaoId/editar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  editarAnotacao(
    @Param("anotacaoId", ParseUUIDPipe) anotacaoId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ficha.editarAnotacao(anotacaoId, corpo, ctx(a, r));
  }

  // ------------------------------------------------------ e-mail depois

  @Post("candidaturas/:candidaturaId/avisar-reprovacao")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  avisarReprovacao(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ficha.avisarReprovacao(candidaturaId, ctx(a, r));
  }
}
