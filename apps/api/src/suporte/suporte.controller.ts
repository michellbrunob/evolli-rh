import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  Res,
  UnsupportedMediaTypeException,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AccessUser } from "@prisma/client";
import type { Request, Response } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { lerCorpoLimitado } from "../users/perfil/foto-perfil.processamento";
import {
  ANEXO_PDI_LIMITE_BYTES,
  disposicaoDoAnexo,
} from "../desenvolvimento/anexo-pdi.arquivo";
import {
  CABECALHO_EXTENSAO_DO_ANEXO,
  CABECALHO_NOME_DO_ANEXO,
  CABECALHO_TIPO_DO_ANEXO,
} from "../desenvolvimento/pdi.controller";
import { SomenteMasterTecnicoGuard } from "../sistema/somente-master-tecnico.guard";
import { SuporteService } from "./suporte.service";

type Corpo = Record<string, unknown>;

function objeto(corpo: unknown): Corpo {
  return corpo !== null && typeof corpo === "object" && !Array.isArray(corpo)
    ? (corpo as Corpo)
    : {};
}

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/**
 * T238 — Suporte (docs/decisions/t238-suporte.md). Toda conta do painel lê,
 * abre e responde os PRÓPRIOS chamados; o master técnico vê e atende todos.
 * O chamado é identificado pelo número (`:numero`); parâmetros nunca se
 * chamam `id`. Escritas com CSRF; tudo `no-store`.
 */
@ApiTags("suporte")
@Controller("suporte")
@UseGuards(SessionGuard)
export class SuporteController {
  constructor(private readonly suporte: SuporteService) {}

  @Get("contato")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("suporte", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "WhatsApp e tutoriais do Suporte (R-174)" })
  contato() {
    return this.suporte.contato();
  }

  @Get("chamados")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("suporte", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Meus chamados (ou, para o master, a caixa de atendimento)",
  })
  listar(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.suporte.listar(ctx(a, r));
  }

  @Post("chamados")
  @HttpCode(201)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("suporte", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Abre um chamado (R-180)" })
  abrir(
    @Body() corpo: unknown,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.suporte.abrir(objeto(corpo), ctx(a, r));
  }

  @Get("chamados/:numero")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("suporte", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "O chamado e a conversa (marca como lido)" })
  detalhe(
    @Param("numero", ParseIntPipe) numero: number,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.suporte.detalhe(numero, ctx(a, r));
  }

  @Post("chamados/:numero/mensagens")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("suporte", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Responde no chamado (R-185, R-191)" })
  responder(
    @Param("numero", ParseIntPipe) numero: number,
    @Body() corpo: unknown,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.suporte.responder(numero, objeto(corpo), ctx(a, r));
  }

  @Put("chamados/:numero/situacao")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("suporte", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Master troca a situação (R-191)" })
  situacao(
    @Param("numero", ParseIntPipe) numero: number,
    @Body() corpo: unknown,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.suporte.alterarSituacao(numero, objeto(corpo), ctx(a, r));
  }

  @Put("chamados/:numero/avaliacao")
  @HttpCode(200)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("suporte", "alter")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Avalia o atendimento pelo painel (R-188)" })
  avaliar(
    @Param("numero", ParseIntPipe) numero: number,
    @Body() corpo: unknown,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.suporte.avaliar(numero, objeto(corpo), ctx(a, r));
  }

  @Post("anexos")
  @HttpCode(201)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("suporte", "create")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Envia um print ou arquivo (octet-stream, até 10 MB) (R-182)",
  })
  async enviarAnexo(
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
    return this.suporte.enviarAnexo(
      {
        bytes,
        tipoDeclarado: tipoDeclarado ?? "",
        extensao: extensao ?? "",
        nome,
      },
      ctx(a, r),
    );
  }

  @Delete("anexos/:anexoId")
  @HttpCode(204)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("suporte", "create")
  @ApiOperation({ summary: "Remove um anexo ainda não enviado" })
  async descartarAnexo(
    @Param("anexoId", ParseUUIDPipe) anexoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    await this.suporte.descartarAnexo(anexoId, ctx(a, r));
  }

  @Get("anexos/:anexoId/arquivo")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("suporte", "read")
  @ApiOperation({ summary: "Baixa o anexo (dono do chamado e master)" })
  async baixarAnexo(
    @Param("anexoId", ParseUUIDPipe) anexoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    const arquivo = await this.suporte.baixarAnexo(anexoId, ctx(a, r));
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
}

/** R-194 — o master define o WhatsApp e o link dos tutoriais. */
@ApiTags("suporte")
@Controller("sistema/suporte")
@UseGuards(SessionGuard, SomenteMasterTecnicoGuard)
export class ConfiguracaoDoSuporteController {
  constructor(private readonly suporte: SuporteService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Contato do Suporte (só master)" })
  estado() {
    return this.suporte.contato();
  }

  @Put()
  @HttpCode(200)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Grava o contato do Suporte (só master)" })
  salvar(
    @Body() corpo: unknown,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.suporte.salvarContato(objeto(corpo), ctx(a, r));
  }
}

/** R-189 — a avaliação pelo link do e-mail (página pública, sem sessão). */
@ApiTags("suporte")
@Controller("publico/suporte/avaliacao/:token")
export class AvaliacaoPublicaDoSuporteController {
  constructor(private readonly suporte: SuporteService) {}

  @Post()
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Lê ou registra a nota pelo token do e-mail" })
  avaliar(@Param("token") token: string, @Body() corpo: unknown) {
    return this.suporte.avaliarPeloLink(token, objeto(corpo));
  }
}
