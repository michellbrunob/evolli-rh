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
  Res,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { CarreirasService } from "./carreiras.service";
import { PesquisasDoCandidatoService } from "./pesquisas-do-candidato.service";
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
  constructor(
    private readonly publico: PublicoService,
    private readonly carreirasDoRh: CarreirasService,
    private readonly pesquisas: PesquisasDoCandidatoService,
  ) {}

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

  // ------------------------------------------------- T231 (fatia 2)

  @Get("carreiras/:codigo/imagem/:tipo")
  @ApiOperation({ summary: "Logo ou capa da página de carreiras" })
  async imagem(
    @Param("codigo") codigo: string,
    @Param("tipo") tipo: string,
    @Res() res: Response,
  ): Promise<void> {
    if (tipo !== "logo" && tipo !== "capa") throw new NotFoundException();
    const img = await this.carreirasDoRh.imagemPublica(
      exigir(codigo, CODIGO_DA_PAGINA),
      tipo,
    );
    res.set({
      "Content-Type": img.tipo,
      // O endereço muda a cada troca (`?v=`): pode ficar em cache.
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Length": String(img.bytes.length),
    });
    res.status(200).end(img.bytes);
  }

  @Get("enderecos/:endereco")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "O código da página pelo endereço (atalho)" })
  endereco(@Param("endereco") endereco: string) {
    return this.carreirasDoRh.porEndereco(endereco);
  }

  @Get("pesquisas/:token")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Pesquisa enviada ao candidato: abertura" })
  abrirPesquisa(@Param("token") token: string) {
    return this.pesquisas.abrir(token);
  }

  @Post("pesquisas/:token/identificar")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Pesquisa do candidato: confirma o CPF" })
  identificarNaPesquisa(
    @Param("token") token: string,
    @Body() corpo: Record<string, unknown>,
  ) {
    return this.pesquisas.identificar(token, corpo);
  }

  @Post("pesquisas/:token/respostas")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Pesquisa do candidato: as respostas" })
  responderPesquisa(
    @Param("token") token: string,
    @Body() corpo: Record<string, unknown>,
  ) {
    return this.pesquisas.responder(token, corpo);
  }

  @Get("cep/:cep")
  @Header("Cache-Control", "no-store")
  cep(@Param("cep") cep: string, @Req() r: Request) {
    return this.publico.consultarCep(cep, extractRequestMetadata(r));
  }
}
