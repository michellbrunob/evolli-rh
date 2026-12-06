import {
  BadRequestException,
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
  UnsupportedMediaTypeException,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessUser } from "@prisma/client";
import type { Request } from "express";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { SessionGuard } from "../auth/session/session.guard";
import { lerCorpoLimitado } from "../users/perfil/foto-perfil.processamento";
import type { ContextoDoRh } from "./auditoria-recrutamento";
import { CarreirasService } from "./carreiras.service";
import { limiteDaImagem, type TipoDeImagem } from "./imagens-da-pagina";
import { ImportacaoService } from "./importacao.service";
import { IndicadoresService } from "./indicadores.service";
import { PesquisasDoCandidatoService } from "./pesquisas-do-candidato.service";
import {
  CABECALHO_EXTENSAO_DO_ARQUIVO,
  CABECALHO_NOME_DO_ARQUIVO,
  CABECALHO_TIPO_DO_ARQUIVO,
  lerCurriculo,
} from "./recrutamento.controller";

/** Os dados da pessoa no envio do currículo importado (JSON, URL-encoded). */
export const CABECALHO_DADOS_DA_IMPORTACAO = "x-evolli-importacao-dados";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ctx = (actor: AccessUser, req: Request): ContextoDoRh => ({
  actor,
  metadata: extractRequestMetadata(req),
});

function tipoDeImagem(valor: string | undefined): TipoDeImagem {
  if (valor === "logo" || valor === "capa") return valor;
  throw new BadRequestException();
}

function dadosDoCabecalho(valor: string | undefined): unknown {
  if (!valor || valor.length > 8000) return {};
  try {
    return JSON.parse(decodeURIComponent(valor)) as unknown;
  } catch {
    return {};
  }
}

/**
 * T231 — Recrutamento, fatia 2, lado do RH: indicadores e planilha da vaga
 * (R-18), página de carreiras (R-21), importação, cadastro e planilha do
 * banco (R-26, R-24) e pesquisa ao candidato (R-17). Mesma permissão da
 * fatia 1 (`recrutamento`: RH e master técnico); escritas com CSRF;
 * respostas `no-store`.
 */
@ApiTags("recrutamento")
@Controller("recrutamento")
@UseGuards(SessionGuard, AuthorizationGuard)
export class FerramentasDoRecrutamentoController {
  constructor(
    private readonly indicadores: IndicadoresService,
    private readonly carreiras: CarreirasService,
    private readonly importacao: ImportacaoService,
    private readonly pesquisas: PesquisasDoCandidatoService,
  ) {}

  // ------------------------------------------------------- indicadores

  @Get("vagas/:vagaId/indicadores")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Indicadores da vaga no período" })
  indicadoresDaVaga(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @Query("periodo") periodo: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.indicadores.indicadores(vagaId, periodo, ctx(a, r));
  }

  @Get("vagas/:vagaId/exportacao")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Dados da planilha de candidatos (sem CPF)" })
  exportarCandidatos(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.indicadores.exportarCandidatos(vagaId, ctx(a, r));
  }

  // ------------------------------------------------ página de carreiras

  @Get("carreiras")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  paginaDeCarreiras(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.carreiras.pagina(ctx(a, r));
  }

  @Get("carreiras/endereco")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  enderecoDisponivel(
    @Query("slug") slug: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.carreiras.enderecoDisponivel(slug, ctx(a, r));
  }

  @Post("carreiras/criar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  criarPagina(
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.carreiras.criar(corpo, ctx(a, r));
  }

  @Post("carreiras/salvar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  salvarPagina(
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.carreiras.salvar(corpo, ctx(a, r));
  }

  @Post("carreiras/imagem")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  @ApiOperation({ summary: "Logo ou capa (octet-stream; regravada)" })
  async trocarImagem(
    @Query("tipo") tipo: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const qual = tipoDeImagem(tipo);
    const conteudo = String(r.headers["content-type"] ?? "").split(";")[0];
    if (conteudo?.trim().toLowerCase() !== "application/octet-stream") {
      r.resume();
      throw new UnsupportedMediaTypeException();
    }
    const bytes = await lerCorpoLimitado(r, limiteDaImagem(qual));
    return this.carreiras.trocarImagem(qual, bytes, ctx(a, r));
  }

  @Post("carreiras/imagem/remover")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  removerImagem(
    @Query("tipo") tipo: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.carreiras.removerImagem(tipoDeImagem(tipo), ctx(a, r));
  }

  // ----------------------------------------------- banco de talentos

  @Post("banco/importacao/conferir")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  @ApiOperation({ summary: "Confere um lote de importação (sem gravar)" })
  conferirImportacao(
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.importacao.conferir(corpo, ctx(a, r));
  }

  @Post("banco/importacao")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  @ApiOperation({
    summary: "Importa um currículo (octet-stream) para o banco ou uma vaga",
  })
  async importar(
    @Query("vagaId") vagaId: string | undefined,
    @Headers(CABECALHO_DADOS_DA_IMPORTACAO) dados: string | undefined,
    @Headers(CABECALHO_TIPO_DO_ARQUIVO) tipo: string | undefined,
    @Headers(CABECALHO_EXTENSAO_DO_ARQUIVO) extensao: string | undefined,
    @Headers(CABECALHO_NOME_DO_ARQUIVO) nome: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const arquivo = await lerCurriculo(r, tipo, extensao, nome);
    return this.importacao.importar(
      dadosDoCabecalho(dados),
      arquivo,
      vagaId && UUID.test(vagaId) ? vagaId : null,
      ctx(a, r),
    );
  }

  @Post("banco/pessoas")
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "create")
  @ApiOperation({ summary: "Cadastro de uma pessoa pelo RH" })
  cadastrarPessoa(
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.importacao.cadastrar(corpo, ctx(a, r));
  }

  @Get("banco/exportacao")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Dados da planilha do banco (sem CPF)" })
  exportarBanco(
    @Query() q: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    // T232 — R-24: a planilha segue a busca, o atalho e os filtros da tela.
    const texto = (v: unknown) => (typeof v === "string" ? v : undefined);
    return this.importacao.exportarBanco(
      {
        busca: texto(q.busca),
        segmento: texto(q.segmento),
        situacao: texto(q.situacao),
        origem: texto(q.origem),
        experiencia: texto(q.experiencia),
        local: texto(q.local),
        uf: texto(q.uf),
        cidade: texto(q.cidade),
      },
      ctx(a, r),
    );
  }

  // -------------------------------------------- pesquisa ao candidato

  @Get("pesquisas-disponiveis")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  pesquisasDisponiveis(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.pesquisas.disponiveis(ctx(a, r));
  }

  @Post("vagas/:vagaId/pesquisas")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @RequirePermission("recrutamento", "alter")
  @ApiOperation({ summary: "Envia uma pesquisa às candidaturas escolhidas" })
  enviarPesquisa(
    @Param("vagaId", ParseUUIDPipe) vagaId: string,
    @Body() corpo: Record<string, unknown>,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.pesquisas.enviar(vagaId, corpo, ctx(a, r));
  }

  @Get("candidaturas/:candidaturaId/pesquisas")
  @RequirePermission("recrutamento", "read")
  @Header("Cache-Control", "no-store")
  pesquisasDaCandidatura(
    @Param("candidaturaId", ParseUUIDPipe) candidaturaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.pesquisas.daCandidatura(candidaturaId, ctx(a, r));
  }
}
