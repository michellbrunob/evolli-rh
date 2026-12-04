import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { PublicoService } from "./publico.service";
import {
  CABECALHO_EXTENSAO_DO_ARQUIVO,
  CABECALHO_NOME_DO_ARQUIVO,
  CABECALHO_TIPO_DO_ARQUIVO,
  lerCurriculo,
} from "./recrutamento.controller";

/** O passe do envio do currículo (passo 2). */
export const CABECALHO_PASSE_DO_ENVIO = "x-evolli-envio";

const CODIGO_DA_PAGINA = /^\d{3,8}$/;
const CODIGO_DA_VAGA = /^[a-z0-9]{6}$/;

function exigir(valor: string, forma: RegExp): string {
  if (!forma.test(valor)) throw new NotFoundException();
  return valor;
}

/**
 * T229 — Recrutamento público, sem login (R-19, R-20, R-22, R-23). Nada
 * daqui lê sessão; tudo é conferido no servidor. Respostas `no-store`.
 */
@ApiTags("recrutamento-publico")
@Controller("publico/recrutamento")
export class RecrutamentoPublicoController {
  constructor(private readonly publico: PublicoService) {}

  @Get("carreiras/:codigo")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Página de carreiras da empresa (vagas abertas)" })
  carreiras(@Param("codigo") codigo: string) {
    return this.publico.carreiras(exigir(codigo, CODIGO_DA_PAGINA));
  }

  @Get("vagas/:codigoVaga")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Página pública da vaga" })
  vaga(@Param("codigoVaga") codigoVaga: string) {
    return this.publico.vaga(exigir(codigoVaga, CODIGO_DA_VAGA));
  }

  @Post("vagas/:codigoVaga/candidaturas")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Candidatura, passo 1: os dados (devolve o passe)" })
  candidatar(
    @Param("codigoVaga") codigoVaga: string,
    @Body() corpo: Record<string, unknown>,
    @Req() r: Request,
  ) {
    return this.publico.iniciarCandidatura(
      exigir(codigoVaga, CODIGO_DA_VAGA),
      corpo,
      extractRequestMetadata(r),
    );
  }

  @Post("carreiras/:codigo/banco-de-talentos")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Cadastro no banco de talentos, passo 1" })
  cadastrar(
    @Param("codigo") codigo: string,
    @Body() corpo: Record<string, unknown>,
    @Req() r: Request,
  ) {
    return this.publico.iniciarCadastro(
      exigir(codigo, CODIGO_DA_PAGINA),
      corpo,
      extractRequestMetadata(r),
    );
  }

  @Post("envios/:envioId/curriculo")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Passo 2: o currículo (conclui o envio)" })
  async curriculo(
    @Param("envioId", ParseUUIDPipe) envioId: string,
    @Headers(CABECALHO_PASSE_DO_ENVIO) passe: string | undefined,
    @Headers(CABECALHO_TIPO_DO_ARQUIVO) tipo: string | undefined,
    @Headers(CABECALHO_EXTENSAO_DO_ARQUIVO) extensao: string | undefined,
    @Headers(CABECALHO_NOME_DO_ARQUIVO) nome: string | undefined,
    @Req() r: Request,
  ) {
    const arquivo = await lerCurriculo(r, tipo, extensao, nome);
    return this.publico.concluir(
      envioId,
      passe,
      arquivo,
      extractRequestMetadata(r),
    );
  }

  @Get("cep/:cep")
  @Header("Cache-Control", "no-store")
  cep(@Param("cep") cep: string, @Req() r: Request) {
    return this.publico.consultarCep(cep, extractRequestMetadata(r));
  }
}
