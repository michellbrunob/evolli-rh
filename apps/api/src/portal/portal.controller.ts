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
  ForbiddenException,
  UnsupportedMediaTypeException,
  UseGuards,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessSession, AccessUser } from "@prisma/client";
import type { Request, Response } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import {
  CurrentSession,
  CurrentUser,
} from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { setSessionCookie } from "../auth/session/session-cookie.util";
import { lerCorpoLimitado } from "../users/perfil/foto-perfil.processamento";
import { RecusaDeNegocioException } from "../common/erros/recusa-por-campo";
import {
  CABECALHO_IDEMPOTENCIA,
  chaveDeIdempotencia,
} from "../pessoas/colaborador/colaborador.controller";
import {
  CABECALHO_ARQUIVO_DO_DOCUMENTO,
  CABECALHO_CATEGORIA_DO_DOCUMENTO,
  CABECALHO_EXTENSAO_DO_DOCUMENTO,
  CABECALHO_NOME_DO_DOCUMENTO,
  CABECALHO_TIPO_DO_DOCUMENTO,
} from "../pessoas/documentos-colaborador/documento-colaborador.controller";
import {
  DOCUMENTO_LIMITE_BYTES,
  nomeOriginalDoCabecalho,
} from "../pessoas/documentos-colaborador/documento-colaborador.arquivo";
import { DocumentoColaboradorService } from "../pessoas/documentos-colaborador/documento-colaborador.service";
import { AusenciasService } from "../pessoas/ausencias/ausencias.service";
import { BeneficiosService } from "../pessoas/beneficios/beneficios.service";
import { DependentesService } from "../pessoas/beneficios/dependentes.service";
import { HistoricoSalarialService } from "../pessoas/salarios/historico-salarial.service";
import {
  AlterarSenhaDto,
  CompetenciaQueryDto,
  ConcluirAtivacaoDto,
  ConfirmarCpfDto,
  EnviarConvitesDto,
  ListarAlteracoesQueryDto,
  MesQueryDto,
  PedidoDeAusenciaDto,
  PedirAlteracaoDto,
  PedidoDoPortalDto,
  PeriodoQueryDto,
  PreviaDoConviteQueryDto,
  PrimeiroAcessoDto,
  RecusarAlteracaoDto,
  TokenDoConviteDto,
} from "./portal.dto";
import { PortalConvitesService } from "./portal-convites.service";
import { PortalAlteracoesService } from "./portal-alteracoes.service";
import { PortalEuService } from "./portal-eu.service";
import { PortalPedidosService } from "./portal-pedidos.service";
import { PortalAvisosService } from "./portal-avisos.service";
import { CepService } from "../cep/cep.service";
import { AlvoPortal, PortalGuard, type AlvoDoPortal } from "./portal.guard";

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/**
 * T224 — Portal do colaborador, lado do RH: convites (D2) e a aprovação das
 * alterações de dados pedidas pelo Portal (D5). `rh` e `dp` com empresa
 * ativa; o `master_tecnico` pelo acesso total. Escritas com CSRF; respostas
 * `no-store`. O parâmetro de rota nunca se chama `id` (o guard o leria como
 * conta).
 */
@ApiTags("portal")
@Controller("portal")
@UseGuards(SessionGuard)
export class PortalRhController {
  constructor(
    private readonly convites: PortalConvitesService,
    private readonly alteracoes: PortalAlteracoesService,
    private readonly pedidos: PortalPedidosService,
    private readonly avisos: PortalAvisosService,
  ) {}

  /** T224 — o contador do item "Portal" do menu: pendentes da empresa. */
  @Get("pendentes")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("portal_alteracao_dados", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Pendentes do Portal na empresa ativa" })
  contarPendentes(@CurrentUser() a: AccessUser) {
    if (a.companyId === null) throw new ForbiddenException();
    return this.avisos.pendentes(a.companyId);
  }

  // ---- T224 (paridade): pedidos do Portal (dependente, conta, formação,
  // troca na escala) e os registros gravados, para a ficha.

  @Get("pedidos")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("portal_alteracao_dados", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Pedidos do Portal que o RH decide" })
  listarPedidos(
    @Query() q: ListarAlteracoesQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.pedidos.listar(q.situacao, ctx(a, r));
  }

  @Post("pedidos/:pedidoId/aprovar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("portal_alteracao_dados", "alter")
  @ApiOperation({ summary: "Aprova o pedido e grava o registro" })
  aprovarPedido(
    @Param("pedidoId", ParseUUIDPipe) pedidoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.pedidos.decidir(pedidoId, "aprovar", null, ctx(a, r));
  }

  @Post("pedidos/:pedidoId/recusar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("portal_alteracao_dados", "alter")
  @ApiOperation({ summary: "Recusa o pedido, com o motivo" })
  recusarPedido(
    @Param("pedidoId", ParseUUIDPipe) pedidoId: string,
    @Body() dto: RecusarAlteracaoDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const motivo = dto.motivo.trim().replace(/\s+/g, " ").slice(0, 500);
    return this.pedidos.decidir(pedidoId, "recusar", motivo || null, ctx(a, r));
  }

  @Get("registros/:colaboradorId")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("portal_alteracao_dados", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Contas bancárias e formações da pessoa (ficha)" })
  registros(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.pedidos.registrosDoColaborador(colaboradorId, ctx(a, r));
  }

  @Get("convites")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("portal_convite", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Quem está e quem não está no Portal" })
  resumo(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.convites.resumo(ctx(a, r));
  }

  @Get("convites/previa")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("portal_convite", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Prévia do e-mail do convite" })
  previa(
    @Query() q: PreviaDoConviteQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.convites.previa(q.colaboradorId, ctx(a, r));
  }

  @Get("aniversariantes")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("portal_convite", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Próximos aniversariantes ativos da empresa (sem o ano)",
  })
  aniversariantes(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.convites.aniversariantes(ctx(a, r));
  }

  @Get("convites/:colaboradorId")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("portal_convite", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "A situação da pessoa no Portal (ficha)" })
  daPessoa(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.convites.daPessoa(colaboradorId, ctx(a, r));
  }

  @Post("convites")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("portal_convite", "create")
  @ApiOperation({ summary: "Envia o convite (uma pessoa ou em lote)" })
  enviar(
    @Body() dto: EnviarConvitesDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.convites.enviar(dto.colaboradorIds, ctx(a, r));
  }

  @Post("convites/:colaboradorId/revogar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("portal_convite", "alter")
  @ApiOperation({ summary: "Revoga o convite aberto da pessoa" })
  revogar(
    @Param("colaboradorId", ParseUUIDPipe) colaboradorId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.convites.revogar(colaboradorId, ctx(a, r));
  }

  @Get("alteracoes")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("portal_alteracao_dados", "read")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Alterações de dados pedidas pelo Portal" })
  listarAlteracoes(
    @Query() q: ListarAlteracoesQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.alteracoes.listar(q.situacao, ctx(a, r));
  }

  @Post("alteracoes/:alteracaoId/aprovar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("portal_alteracao_dados", "alter")
  @ApiOperation({ summary: "Aprova e grava a alteração no cadastro" })
  aprovar(
    @Param("alteracaoId", ParseUUIDPipe) alteracaoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.alteracoes.aprovar(alteracaoId, ctx(a, r));
  }

  @Post("alteracoes/:alteracaoId/recusar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("portal_alteracao_dados", "alter")
  @ApiOperation({ summary: "Recusa a alteração, com o motivo" })
  recusar(
    @Param("alteracaoId", ParseUUIDPipe) alteracaoId: string,
    @Body() dto: RecusarAlteracaoDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.alteracoes.recusar(alteracaoId, dto.motivo, ctx(a, r));
  }
}

/**
 * T224 — rotas públicas do Portal (sem sessão): abrir o convite, conferir o
 * CPF, criar o acesso (D3) e o "Primeiro acesso". O token vai no CORPO,
 * nunca na URL do servidor. Limite por IP; resposta neutra no primeiro
 * acesso.
 */
@ApiTags("portal")
@Controller("portal")
export class PortalPublicoController {
  constructor(
    private readonly convites: PortalConvitesService,
    private readonly config: ConfigService,
  ) {}

  @Post("ativacao/abrir")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Abre o convite (primeiro nome e empresa)" })
  abrir(@Body() dto: TokenDoConviteDto, @Req() r: Request) {
    return this.convites.abrir(dto.token, extractRequestMetadata(r));
  }

  @Post("ativacao/confirmar")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Etapa 1: confirma a identidade pelo CPF" })
  confirmar(@Body() dto: ConfirmarCpfDto, @Req() r: Request) {
    return this.convites.confirmar(
      dto.token,
      dto.cpf,
      extractRequestMetadata(r),
    );
  }

  @Post("ativacao/concluir")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Etapa 2: cria o acesso e entra" })
  async concluir(
    @Body() dto: ConcluirAtivacaoDto,
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const sessao = await this.convites.concluir(
      {
        token: dto.token,
        cpf: dto.cpf,
        senha: dto.senha,
        ...(dto.emailAvisos !== undefined
          ? { emailAvisos: dto.emailAvisos }
          : {}),
        ...(dto.telefone !== undefined ? { telefone: dto.telefone } : {}),
      },
      extractRequestMetadata(r),
    );
    setSessionCookie(res, sessao.token, this.config);
    return { csrfToken: sessao.csrfToken };
  }

  @Post("ativacao/nao-sou")
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: "Não é a pessoa: cancela o link e avisa o RH" })
  async naoSou(@Body() dto: TokenDoConviteDto, @Req() r: Request) {
    await this.convites.contestar(dto.token, extractRequestMetadata(r));
    return { status: "ok" };
  }

  @Post("primeiro-acesso")
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: "Primeiro acesso: reenvia o link (neutro)" })
  async primeiroAcesso(@Body() dto: PrimeiroAcessoDto, @Req() r: Request) {
    await this.convites.primeiroAcesso(dto.email, extractRequestMetadata(r));
    return { status: "ok" };
  }
}

/**
 * T224 — o autoatendimento (D4, D5). `PortalGuard` em toda rota: a pessoa e
 * a empresa saem da sessão; nada de id de pessoa no caminho. Escritas com
 * CSRF; respostas `no-store`.
 */
@ApiTags("portal")
@Controller("portal/eu")
@UseGuards(SessionGuard, PortalGuard)
export class PortalEuController {
  constructor(
    private readonly eu: PortalEuService,
    private readonly alteracoes: PortalAlteracoesService,
    private readonly ausencias: AusenciasService,
    private readonly beneficios: BeneficiosService,
    private readonly dependentes: DependentesService,
    private readonly salarios: HistoricoSalarialService,
    private readonly documentos: DocumentoColaboradorService,
    private readonly pedidos: PortalPedidosService,
    private readonly cep: CepService,
    private readonly avisos: PortalAvisosService,
  ) {}

  /** T224 — CEP para o "Editar meus dados" (só leitura, com limite). */
  @Get("cep/:cep")
  @Header("Cache-Control", "no-store")
  consultarCep(
    @Param("cep") cep: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.cep.consultar(cep, a.id, r.requestId);
  }

  @Get("pedidos")
  @Header("Cache-Control", "no-store")
  meusPedidos(@AlvoPortal() alvo: AlvoDoPortal) {
    return this.pedidos.daPessoa(alvo);
  }

  @Post("pedidos")
  @UseGuards(CsrfGuard)
  pedirAoRh(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Body() dto: PedidoDoPortalDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.pedidos.criar(
      alvo,
      dto.tipo,
      dto.conteudo,
      dto.documentoId,
      ctx(a, r),
    );
  }

  @Post("pedidos/:pedidoId/cancelar")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  async cancelarMeuPedido(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("pedidoId", ParseUUIDPipe) pedidoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.pedidos.cancelar(alvo, pedidoId, ctx(a, r));
  }

  @Get()
  @Header("Cache-Control", "no-store")
  perfil(@AlvoPortal() alvo: AlvoDoPortal) {
    return this.eu.perfil(alvo);
  }

  @Get("inicio")
  @Header("Cache-Control", "no-store")
  inicio(@AlvoPortal() alvo: AlvoDoPortal) {
    return this.eu.inicio(alvo);
  }

  @Get("calendario")
  @Header("Cache-Control", "no-store")
  calendario(@AlvoPortal() alvo: AlvoDoPortal, @Query() q: MesQueryDto) {
    return this.eu.calendario(alvo, q.mes);
  }

  @Get("escala")
  @Header("Cache-Control", "no-store")
  escala(@AlvoPortal() alvo: AlvoDoPortal, @Query() q: PeriodoQueryDto) {
    return this.eu.escala(alvo, q.inicio, q.fim);
  }

  @Get("ponto")
  @Header("Cache-Control", "no-store")
  ponto(@AlvoPortal() alvo: AlvoDoPortal, @Query() q: MesQueryDto) {
    return this.eu.ponto(alvo, q.mes);
  }

  // ---- meus dados

  @Get("dados")
  @Header("Cache-Control", "no-store")
  async dados(
    @AlvoPortal() alvo: AlvoDoPortal,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const [dados, alteracoes, salarios, dependentes, registros] =
      await Promise.all([
        this.eu.dados(alvo),
        this.alteracoes.daPessoa(alvo),
        this.salarios.consultarPeloPortal(alvo, {
          actor: a,
          metadata: extractRequestMetadata(r),
        }),
        this.dependentes.listarPeloPortal(alvo),
        this.pedidos.registros(alvo),
      ]);
    return {
      ...dados,
      ...alteracoes,
      salarios: salarios?.alteracoes ?? [],
      dependentes: dependentes.dependentes,
      contasBancarias: registros.contas,
      formacoes: registros.formacoes,
    };
  }

  @Post("dados/alteracoes")
  @UseGuards(CsrfGuard)
  pedirAlteracao(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Body() dto: PedirAlteracaoDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.alteracoes.pedir(alvo, dto.mudancas, ctx(a, r));
  }

  @Post("dados/alteracoes/:alteracaoId/cancelar")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  async cancelarAlteracao(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("alteracaoId", ParseUUIDPipe) alteracaoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.alteracoes.cancelar(alvo, alteracaoId, ctx(a, r));
  }

  // ---- documentos e holerite

  @Get("documentos")
  @Header("Cache-Control", "no-store")
  listarDocumentos(@AlvoPortal() alvo: AlvoDoPortal) {
    return this.documentos.listarPeloPortal(alvo);
  }

  @Get("documentos/:documentoId/arquivo")
  async baixarDocumento(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("documentoId", ParseUUIDPipe) documentoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res() res: Response,
  ) {
    const arquivo = await this.documentos.baixarPeloPortal(
      alvo,
      documentoId,
      ctx(a, r),
    );
    res.set({
      "Content-Type": arquivo.tipo,
      "Content-Length": String(arquivo.bytes.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `attachment; filename="${arquivo.nome}"`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
    });
    res.status(200).end(arquivo.bytes);
  }

  @Post("documentos")
  @UseGuards(CsrfGuard)
  async enviarDocumento(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Headers(CABECALHO_CATEGORIA_DO_DOCUMENTO) categoria: string | undefined,
    @Headers(CABECALHO_NOME_DO_DOCUMENTO) nome: string | undefined,
    @Headers(CABECALHO_TIPO_DO_DOCUMENTO) tipoDeclarado: string | undefined,
    @Headers(CABECALHO_EXTENSAO_DO_DOCUMENTO) extensao: string | undefined,
    @Headers(CABECALHO_ARQUIVO_DO_DOCUMENTO)
    arquivoOriginal: string | undefined,
    @Headers(CABECALHO_IDEMPOTENCIA) chave: string | undefined,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const chaveValida = chaveDeIdempotencia(chave);
    const tipo = String(r.headers["content-type"] ?? "").split(";")[0] ?? "";
    if (tipo.trim().toLowerCase() !== "application/octet-stream") {
      r.resume();
      throw new UnsupportedMediaTypeException();
    }
    const bytes = await lerCorpoLimitado(r, DOCUMENTO_LIMITE_BYTES);
    let nomeDecodificado: string | undefined;
    if (nome !== undefined) {
      try {
        nomeDecodificado = decodeURIComponent(nome);
      } catch {
        throw new RecusaDeNegocioException("documento_nome_invalido");
      }
    }
    const resultado = await this.documentos.enviarPeloPortal(
      alvo,
      {
        categoria,
        nome: nomeDecodificado,
        arquivo: {
          bytes,
          tipoDeclarado: tipoDeclarado ?? "",
          extensao: extensao ?? "",
        },
        nomeOriginal: nomeOriginalDoCabecalho(arquivoOriginal),
      },
      chaveValida,
      ctx(a, r),
    );
    res.status(resultado.reenvio ? 200 : 201);
    return resultado.documento;
  }

  /**
   * Holerite (D5): ainda não há fonte de holerites no Evolli (a folha não é
   * gerada aqui). A lista vem vazia, e a tela diz que eles aparecem quando
   * o RH passar a enviá-los.
   */
  @Get("holerites")
  @Header("Cache-Control", "no-store")
  async holerites(@AlvoPortal() alvo: AlvoDoPortal) {
    // O RH anexa o holerite de cada mês (Documentos, tipo "Holerite"); o
    // arquivo sai pela rota dos documentos da própria pessoa.
    return {
      itens: await this.documentos.holeritesPeloPortal(alvo),
      fonteDisponivel: true,
    };
  }

  /** T258 — a pessoa confirma que recebeu o holerite publicado. */
  @Post("holerites/:documentoId/confirmar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  confirmarHolerite(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("documentoId", ParseUUIDPipe) documentoId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.documentos.confirmarHoleritePeloPortal(
      alvo,
      documentoId,
      ctx(a, r),
    );
  }

  // ---- benefícios

  @Get("beneficios")
  @Header("Cache-Control", "no-store")
  listarBeneficios(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Query() q: CompetenciaQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.beneficios.doPortal(alvo, q.competencia, ctx(a, r));
  }

  @Get("beneficios/:beneficioId")
  @Header("Cache-Control", "no-store")
  beneficio(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("beneficioId", ParseUUIDPipe) beneficioId: string,
    @Query() q: CompetenciaQueryDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.beneficios.detalheDoPortal(
      alvo,
      beneficioId,
      q.competencia,
      ctx(a, r),
    );
  }

  // ---- férias e ausências

  @Get("ferias")
  @Header("Cache-Control", "no-store")
  ferias(
    @AlvoPortal() alvo: AlvoDoPortal,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ausencias.feriasPeloPortal(alvo, ctx(a, r));
  }

  @Get("ferias/simulacao")
  @Header("Cache-Control", "no-store")
  simular(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Query() q: PedidoDeAusenciaDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ausencias.simularPeloPortal(alvo, q, ctx(a, r));
  }

  @Post("ferias")
  @UseGuards(CsrfGuard)
  async pedir(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Body() dto: PedidoDeAusenciaDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const pedido = await this.ausencias.pedirPeloPortal(alvo, dto, ctx(a, r));
    // T224 — aviso ao RH depois do pedido gravado (falha não derruba).
    await this.avisos.avisarRh(alvo.empresaId, "ferias", pedido.id);
    // T226 — D7: o pedido que aguarda o gestor avisa o gestor direto.
    if (pedido.status === "aguardando_gestor" && pedido.fim) {
      const gestorId = await this.ausencias.gestorDoPedido(
        pedido.id,
        alvo.empresaId,
      );
      if (gestorId) {
        await this.avisos.avisarGestor(
          alvo.empresaId,
          alvo.colaboradorId,
          gestorId,
          {
            inicio: pedido.inicio,
            fim: pedido.fim,
            ferias: pedido.tipo === "ferias",
          },
          pedido.id,
        );
      }
    }
    return pedido;
  }

  @Post("ferias/:ausenciaId/cancelar")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  async cancelarPedido(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("ausenciaId", ParseUUIDPipe) ausenciaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ): Promise<void> {
    await this.ausencias.cancelarPeloPortal(alvo, ausenciaId, ctx(a, r));
  }

  /** T224 — aceitar as datas sugeridas pelo gestor ou pelo RH. */
  @Post("ferias/:ausenciaId/sugestao/aceitar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  aceitarSugestao(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("ausenciaId", ParseUUIDPipe) ausenciaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ausencias.responderSugestaoPeloPortal(
      alvo,
      ausenciaId,
      "aceitar",
      ctx(a, r),
    );
  }

  /** T224 — recusar a sugestão: o pedido é cancelado. */
  @Post("ferias/:ausenciaId/sugestao/recusar")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard)
  recusarSugestao(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("ausenciaId", ParseUUIDPipe) ausenciaId: string,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.ausencias.responderSugestaoPeloPortal(
      alvo,
      ausenciaId,
      "recusar",
      ctx(a, r),
    );
  }

  // ---- pesquisas, desenvolvimento e solicitações

  @Get("pesquisas")
  @Header("Cache-Control", "no-store")
  pesquisas(@AlvoPortal() alvo: AlvoDoPortal) {
    return this.eu.pesquisas(alvo);
  }

  @Post("pesquisas/:pesquisaId/abrir")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @UseGuards(CsrfGuard)
  abrirPesquisa(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Param("pesquisaId", ParseUUIDPipe) pesquisaId: string,
  ) {
    return this.eu.abrirPesquisa(alvo, pesquisaId);
  }

  @Get("desenvolvimento")
  @Header("Cache-Control", "no-store")
  desenvolvimento(@AlvoPortal() alvo: AlvoDoPortal) {
    return this.eu.desenvolvimento(alvo);
  }

  @Get("solicitacoes")
  @Header("Cache-Control", "no-store")
  async solicitacoes(
    @AlvoPortal() alvo: AlvoDoPortal,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    const [ferias, alteracoes, central] = await Promise.all([
      this.ausencias.feriasPeloPortal(alvo, ctx(a, r)),
      this.alteracoes.todasDaPessoa(alvo),
      this.eu.solicitacoesDaCentral(alvo),
    ]);
    return { ausencias: ferias.historico, alteracoes, central };
  }

  @Post("senha")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard)
  async alterarSenha(
    @AlvoPortal() alvo: AlvoDoPortal,
    @Body() dto: AlterarSenhaDto,
    @CurrentUser() a: AccessUser,
    @CurrentSession() sessao: AccessSession,
    @Req() r: Request,
  ): Promise<void> {
    await this.eu.alterarSenha(
      alvo,
      sessao.id,
      dto.senhaAtual,
      dto.novaSenha,
      ctx(a, r),
    );
  }
}
