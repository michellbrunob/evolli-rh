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
  Query,
  Req,
  Res,
  UnsupportedMediaTypeException,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import { Allow } from "class-validator";
import type { Request, Response } from "express";
import { lerCorpoLimitado } from "../../users/perfil/foto-perfil.processamento";
import {
  DOCUMENTO_LIMITE_BYTES,
  disposicaoDoDownload,
  nomeOriginalDoCabecalho,
} from "./documento-colaborador.arquivo";
import { SessionGuard } from "../../auth/session/session.guard";
import { CsrfGuard } from "../../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../../auth/authorization/authorization.guard";
import { RequirePermission } from "../../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../../auth/request-metadata.util";
import { TipoDocumentoPersonalizadoService } from "./tipo-documento-personalizado.service";

/**
 * T217 — corpo do tipo próprio. A forma e os limites são conferidos pelas
 * regras do tipo (campo e motivo no 422), não pelo pipe.
 */
export class TipoDocumentoPersonalizadoBody {
  @Allow() nome?: unknown;
  @Allow() orientacao?: unknown;
  @Allow() grupo?: unknown;
  @Allow() vinculos?: unknown;
  @Allow() obrigatorio?: unknown;
  /** T217 (R1-06) — arquivo ou texto, formatos e frente e verso. */
  @Allow() resposta?: unknown;
  @Allow() formatos?: unknown;
  @Allow() frenteVerso?: unknown;
}

export class ListaDeTiposQuery {
  @Allow() incluirArquivados?: string;
}

export class EsperadosQuery {
  @Allow() tipoVinculo?: string;
}

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/**
 * T217 — catálogo de tipos de documento próprios da empresa ativa e a lista
 * esperada por vínculo (para a etapa 4 do Novo colaborador, antes de o
 * colaborador existir). Escritas com CSRF; respostas `no-store`.
 */
@ApiTags("pessoas")
@Controller("documentos-colaborador")
@UseGuards(SessionGuard)
export class TipoDocumentoPersonalizadoController {
  constructor(private readonly service: TipoDocumentoPersonalizadoService) {}

  @Get("esperados")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("documento_colaborador", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Documentos esperados para um tipo de vínculo" })
  esperados(
    @Query() q: EsperadosQuery,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.esperadosDoVinculo(q.tipoVinculo, ctx(actor, req));
  }

  @Get("tipos")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("tipo_documento_personalizado", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Tipos de documento próprios da empresa" })
  listar(
    @Query() q: ListaDeTiposQuery,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.listar(q.incluirArquivados === "true", ctx(actor, req));
  }

  @Post("tipos")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("tipo_documento_personalizado", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Cria um tipo de documento próprio" })
  criar(
    @Body() body: TipoDocumentoPersonalizadoBody,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.criar({ ...body }, ctx(actor, req));
  }

  // O parâmetro não se chama `id`: o AuthorizationGuard trata `:id` como o id
  // de uma CONTA de acesso.
  @Patch("tipos/:tipoId")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("tipo_documento_personalizado", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Edita um tipo de documento próprio" })
  alterar(
    @Param("tipoId", ParseUUIDPipe) id: string,
    @Body() body: TipoDocumentoPersonalizadoBody,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    // Só os campos enviados mudam.
    const entrada = Object.fromEntries(
      Object.entries({ ...body }).filter(([, v]) => v !== undefined),
    );
    return this.service.alterar(id, entrada, ctx(actor, req));
  }

  @Post("tipos/:tipoId/arquivar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("tipo_documento_personalizado", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Arquiva um tipo (sai das listas)" })
  arquivar(
    @Param("tipoId", ParseUUIDPipe) id: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.arquivar(id, ctx(actor, req));
  }

  @Post("tipos/:tipoId/modelo")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("tipo_documento_personalizado", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Envia o arquivo-modelo do tipo (PDF, DOC ou DOCX; T217)",
  })
  async enviarModelo(
    @Param("tipoId", ParseUUIDPipe) id: string,
    @Headers("x-evolli-documento-tipo") tipoDeclarado: string | undefined,
    @Headers("x-evolli-documento-extensao") extensao: string | undefined,
    @Headers("x-evolli-documento-arquivo") arquivoOriginal: string | undefined,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    const tipo = String(req.headers["content-type"] ?? "").split(";")[0] ?? "";
    if (tipo.trim().toLowerCase() !== "application/octet-stream") {
      req.resume();
      throw new UnsupportedMediaTypeException();
    }
    const bytes = await lerCorpoLimitado(req, DOCUMENTO_LIMITE_BYTES);
    return this.service.enviarModelo(
      id,
      { bytes, tipoDeclarado: tipoDeclarado ?? "", extensao: extensao ?? "" },
      nomeOriginalDoCabecalho(arquivoOriginal),
      ctx(actor, req),
    );
  }

  @Delete("tipos/:tipoId/modelo")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("tipo_documento_personalizado", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Tira o arquivo-modelo do tipo (T217)" })
  removerModelo(
    @Param("tipoId", ParseUUIDPipe) id: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.removerModelo(id, ctx(actor, req));
  }

  @Get("tipos/:tipoId/modelo")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("tipo_documento_personalizado", "read")
  @ApiOperation({ summary: "Baixa o arquivo-modelo do tipo (T217)" })
  async baixarModelo(
    @Param("tipoId", ParseUUIDPipe) id: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const modelo = await this.service.baixarModelo(id, ctx(actor, req));
    res.set({
      "Content-Type": modelo.tipo,
      "Content-Length": String(modelo.bytes.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // R2-08 — baixa com o nome original (o neutro fica de reserva).
      "Content-Disposition": disposicaoDoDownload(
        modelo.nome,
        modelo.nomeOriginal,
      ),
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    res.status(200).end(modelo.bytes);
  }

  @Post("tipos/:tipoId/reativar")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("tipo_documento_personalizado", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Reativa um tipo arquivado" })
  reativar(
    @Param("tipoId", ParseUUIDPipe) id: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.service.reativar(id, ctx(actor, req));
  }
}
