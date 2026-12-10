import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  UnsupportedMediaTypeException,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Request, Response } from "express";
import { AccessSession, AccessUser } from "@prisma/client";
import { UsersService } from "./users.service";
import { CreateUserDto } from "../auth/dto/create-user.dto";
import { UpdateUserRoleDto } from "../auth/dto/update-user-role.dto";
import { ListarUsuariosQueryDto } from "./dto/listar-usuarios-query.dto";
import { AtualizarAparenciaDto } from "./dto/atualizar-aparencia.dto";
import { AtualizarAvisosPorEmailDto } from "./dto/atualizar-avisos-por-email.dto";
import { AtualizarPerfilProprioDto } from "./dto/atualizar-perfil-proprio.dto";
import { AlterarSenhaPropriaDto } from "./dto/alterar-senha-propria.dto";
import { ReativarContaDto } from "./dto/reativar-conta.dto";
import {
  FotoRecusada,
  lerCorpoLimitado,
  normalizarFotoDePerfil,
} from "./perfil/foto-perfil.processamento";
import { RecusaDeNegocioException } from "../common/erros/recusa-por-campo";

/**
 * T208 — cabeçalho com a versão do perfil que a tela leu, nas gravações da
 * foto (o corpo é o arquivo). `nenhuma` = perfil nunca salvo.
 */
const CABECALHO_VERSAO_DO_PERFIL = "x-evolli-perfil-versao";
const SEM_VERSAO = "nenhuma";
const ISO_ESTRITO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function versaoLida(valor: string | undefined): Date | null {
  if (valor === SEM_VERSAO) return null;
  if (typeof valor !== "string" || !ISO_ESTRITO.test(valor)) {
    throw new BadRequestException();
  }
  const data = new Date(valor);
  if (Number.isNaN(data.getTime()) || data.toISOString() !== valor) {
    throw new BadRequestException();
  }
  return data;
}
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import {
  CurrentSession,
  CurrentUser,
} from "../auth/session/current-user.decorator";
import { toSafeUser } from "../auth/safe-user.util";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { MfaService } from "../auth/mfa/mfa.service";
import { MfaConfigService } from "../auth/mfa/mfa-config.service";
import { MfaEnabledGuard } from "../auth/mfa/mfa-enabled.guard";
import { PrismaService } from "../database/prisma.service";

@ApiTags("users")
@Controller("users")
@UseGuards(SessionGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly mfaService: MfaService,
    private readonly mfaConfig: MfaConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * O ator da sessão, como o SPA o enxerga.
   *
   * T163 — três coisas aqui mudaram de significado ou nasceram:
   *
   * - `companyId` é a empresa **ATIVA** desta sessão, não mais a coluna fixa
   *   da conta: o ator já chega com o contexto resolvido pelo `SessionGuard`;
   * - `empresaAtiva` traz **nome, código e CNPJ** (T209) dessa empresa. Existe para matar a
   *   ressalva R-2 da T162: o Hub lia `GET /v1/empresas` a cada montagem só
   *   para descobrir o nome, e aquela rota chama `registrarConsultaAmpla` —
   *   um registro de auditoria por visita ao Hub. Aqui a leitura é direta, por
   *   id, sem auditoria de consulta ampla, e acontece numa rota que o SPA já
   *   chamava de qualquer forma;
   * - `podeTrocarEmpresa` diz se o Hub deve desenhar seletor.
   *
   * A **lista** de empresas continua fora daqui, em
   * `GET /v1/auth/contexto/empresas`, que recusa papel sem poder de seleção.
   * Assim quem não seleciona nunca recebe nomes de outras empresas — nem por
   * engano, nem por campo esquecido nesta projeção.
   */
  @Get("me")
  async getMe(@CurrentUser() user: AccessUser) {
    return this.projetarAtor(user);
  }

  /**
   * T208 — Configurações › Meu perfil: a própria pessoa salva o próprio
   * perfil. Hoje, só o nome de exibição (ver `AtualizarPerfilProprioDto`).
   *
   * `own_account`/`manage` é a única permissão: vale para todo papel, sempre
   * sobre a conta da sessão — a rota não tem `:id`, então não há alvo de
   * outra conta a escolher. Responde com o ator inteiro, na mesma projeção de
   * `GET /users/me`, para a tela seguir com o que o servidor gravou.
   */
  @Patch("me")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("own_account", "manage")
  async atualizarMe(
    @Body() dto: AtualizarPerfilProprioDto,
    @CurrentUser() user: AccessUser,
    @Req() req: Request,
  ) {
    const perfil = await this.usersService.atualizarPerfilProprio(
      {
        nomeExibicao: dto.nomeExibicao,
        perfilAtualizadoEmLido:
          dto.perfilAtualizadoEmLido === null
            ? null
            : new Date(dto.perfilAtualizadoEmLido),
      },
      { actor: user, metadata: extractRequestMetadata(req) },
    );
    return this.projetarAtor({ ...user, ...perfil });
  }

  /**
   * T210 — Configurações › Aparência: a própria pessoa grava o próprio tema.
   * Mesma permissão de Meu perfil (`own_account`/`manage`, todo papel, sempre
   * a conta da sessão — sem `:id`). Sem auditoria: é só preferência visual,
   * não muda dado nem permissão. Responde com o ator inteiro.
   */
  @Patch("me/aparencia")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("own_account", "manage")
  async atualizarAparencia(
    @Body() dto: AtualizarAparenciaDto,
    @CurrentUser() user: AccessUser,
  ) {
    const temaAparencia = await this.usersService.gravarTemaProprio(
      user.id,
      dto.tema,
    );
    return this.projetarAtor({ ...user, temaAparencia });
  }

  /**
   * T235 — Configurações › Meu perfil: receber (ou não) o resumo diário de
   * prazos por e-mail. Mesma permissão do tema, sempre a conta da sessão.
   * Sem auditoria: é só preferência de aviso. Responde com o ator inteiro.
   */
  @Patch("me/avisos-por-email")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("own_account", "manage")
  async atualizarAvisosPorEmail(
    @Body() dto: AtualizarAvisosPorEmailDto,
    @CurrentUser() user: AccessUser,
  ) {
    const receberResumoDiario = await this.usersService.gravarResumoDiario(
      user.id,
      dto.resumoDiario,
    );
    return this.projetarAtor({ ...user, receberResumoDiario });
  }

  /**
   * T208 — a própria foto (ADR 0018), só para a titular: sem `:id`, não há
   * como pedir a de outra conta. Imagem privada: sem cache persistente, sem
   * farejar tipo, sem executar nada (CSP `sandbox`) e exibida no lugar.
   */
  /**
   * T242 (R-225) — a própria pessoa troca a senha (Configurações › Meu
   * perfil). Confere a senha atual, com limite de tentativas; as outras
   * sessões da conta são encerradas e esta continua.
   */
  @Post("me/password")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("own_account", "manage")
  async alterarMinhaSenha(
    @Body() dto: AlterarSenhaPropriaDto,
    @CurrentUser() actor: AccessUser,
    @CurrentSession() sessao: AccessSession,
    @Req() req: Request,
  ): Promise<void> {
    await this.usersService.alterarSenhaPropria(
      actor,
      sessao.id,
      dto.senhaAtual,
      dto.novaSenha,
      extractRequestMetadata(req),
    );
  }

  @Get("me/foto")
  @UseGuards(AuthorizationGuard)
  @RequirePermission("own_account", "read")
  async lerMinhaFoto(
    @CurrentUser() user: AccessUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const foto = await this.usersService.lerFotoPropria(user.id);
    if (foto === null) throw new NotFoundException();
    res.set({
      "Content-Type": "image/jpeg",
      "Cache-Control": "no-store",
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    });
    return new StreamableFile(foto);
  }

  /**
   * T208 — a própria pessoa envia ou substitui a própria foto (ADR 0018).
   * O corpo é o arquivo (`application/octet-stream`, até 5 MB); a versão do
   * perfil vai no cabeçalho `x-evolli-perfil-versao`. O servidor reconhece o
   * formato pelo conteúdo, limita pixels, decodifica e REGRAVA a imagem como
   * JPEG 256 × 256 sem metadados; só essa imagem nova é guardada.
   */
  @Put("me/foto")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("own_account", "manage")
  async enviarMinhaFoto(
    @CurrentUser() user: AccessUser,
    @Headers(CABECALHO_VERSAO_DO_PERFIL) versao: string | undefined,
    @Req() req: Request,
  ) {
    const tipo = String(req.headers["content-type"] ?? "").split(";")[0] ?? "";
    if (tipo.trim().toLowerCase() !== "application/octet-stream") {
      req.resume();
      throw new UnsupportedMediaTypeException();
    }
    const lida = versaoLida(versao);
    const enviado = await lerCorpoLimitado(req);
    let foto: Buffer;
    try {
      foto = await normalizarFotoDePerfil(enviado);
    } catch (erro) {
      if (erro instanceof FotoRecusada) {
        throw new RecusaDeNegocioException(erro.motivo);
      }
      throw erro;
    }
    const { perfilAtualizadoEm } = await this.usersService.gravarFotoPropria(
      foto,
      lida,
      { actor: user, metadata: extractRequestMetadata(req) },
    );
    return this.projetarAtor({ ...user, perfilAtualizadoEm });
  }

  /** T208 — a própria pessoa remove a própria foto: os bytes são apagados. */
  @Delete("me/foto")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("own_account", "manage")
  async removerMinhaFoto(
    @CurrentUser() user: AccessUser,
    @Headers(CABECALHO_VERSAO_DO_PERFIL) versao: string | undefined,
    @Req() req: Request,
  ) {
    const { perfilAtualizadoEm } = await this.usersService.removerFotoPropria(
      versaoLida(versao),
      { actor: user, metadata: extractRequestMetadata(req) },
    );
    return this.projetarAtor({ ...user, perfilAtualizadoEm });
  }

  /**
   * A projeção do ator que o SPA recebe: `toSafeUser`, o perfil (T208) e o
   * contexto da sessão. O nome de exibição e a data da última alteração do
   * perfil saem SÓ aqui — `toSafeUser`, usado na listagem de Contas de
   * acesso, não os carrega.
   */
  private async projetarAtor(user: AccessUser) {
    const comContexto = user as AccessUser & { podeTrocarEmpresa?: boolean };

    const empresaAtiva =
      user.companyId === null
        ? null
        : await this.prisma.empresa.findUnique({
            where: { id: user.companyId },
            select: { id: true, codigo: true, nome: true, cnpj: true },
          });

    return {
      ...toSafeUser(user),
      nomeExibicao: user.nomeExibicao ?? null,
      perfilAtualizadoEm: user.perfilAtualizadoEm ?? null,
      // T210 — o tema da própria conta (`null` = Azul Institucional).
      temaAparencia: user.temaAparencia ?? null,
      // T235 — o resumo diário de prazos por e-mail (só rh e dp recebem).
      receberResumoDiario: user.receberResumoDiario !== false,
      // T208 — versão da foto (instante da gravação) ou `null` sem foto. Só
      // a versão: os bytes saem por `GET /users/me/foto`, para a titular.
      fotoVersao:
        (await this.usersService.versaoDaFotoPropria(user.id))?.toISOString() ??
        null,
      mfaAvailable: this.mfaConfig.isEnabled(),
      podeTrocarEmpresa: comContexto.podeTrocarEmpresa === true,
      empresaAtiva,
    };
  }

  /**
   * Listagem paginada de contas de acesso (T120). Leitura — sem CSRF.
   * `master_tecnico`: escopo global (aceita filtro `companyId`). `rh`/`dp`:
   * só a própria empresa (qualquer `companyId` de query é ignorado). Demais
   * papéis: negado pelo `AuthorizationGuard` antes de chegar aqui.
   */
  @Get()
  @UseGuards(AuthorizationGuard)
  @RequirePermission("other_account", "read")
  @ApiOperation({
    summary:
      "Lista contas de acesso — escopo global (master_tecnico) ou da própria empresa (rh/dp)",
  })
  async listar(
    @Query() query: ListarUsuariosQueryDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.usersService.listar(query, {
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  @Post()
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("user_role", "create")
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.usersService.createUser(dto, {
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  @Patch(":id/role")
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("user_role", "alter")
  async updateRole(
    @Param("id") targetUserId: string,
    @Body() dto: UpdateUserRoleDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.usersService.updateRole(targetUserId, dto.role, {
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  @Post(":id/disable")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("other_account", "manage")
  async disable(
    @Param("id") targetUserId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ): Promise<void> {
    await this.usersService.disable(targetUserId, {
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  /**
   * T242 (R-223) — reativa uma conta desativada. Capacidade `user_role`/
   * `create` com o papel atual da conta: quem pode criar a conta com esse
   * papel pode reativá-la; nunca a própria, nunca um papel interno.
   */
  @Post(":id/reactivate")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("user_role", "create")
  async reativar(
    @Param("id") targetUserId: string,
    @Body() dto: ReativarContaDto,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.usersService.reativar(targetUserId, dto.password, {
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  /**
   * T245 (R-03, R-05) — reenvia o convite de uma conta pendente. Mesma
   * capacidade da reativação (`user_role`/`create` com o papel atual da
   * conta); nunca a própria. Conta que já entrou ou desativada: 422.
   */
  @Post(":id/invite/resend")
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfGuard, AuthorizationGuard)
  @RequirePermission("user_role", "create")
  async reenviarConvite(
    @Param("id") targetUserId: string,
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ) {
    return this.usersService.reenviarConvite(targetUserId, {
      actor,
      metadata: extractRequestMetadata(req),
    });
  }

  /**
   * Redefinição administrativa de MFA (T125). Capacidade `mfa`/`reset`: só
   * `master_tecnico` (global) e `rh` (própria empresa) — `dp` e demais recebem
   * negação (403 dentro do escopo; 404 anti-enumeração para alvo de outra
   * empresa, aplicado pelo `AuthorizationGuard`). Remove o fator, invalida
   * challenges, apaga códigos de recuperação e revoga as sessões do alvo,
   * obrigando nova configuração. Nunca lê nem expõe segredo/códigos.
   */
  @Post(":id/mfa/reset")
  @HttpCode(HttpStatus.NO_CONTENT)
  // T131 — `MfaEnabledGuard` primeiro: com o MFA desativado por configuração, o
  // reset administrativo responde 404 (indisponível de forma coerente), antes
  // de CSRF/autorização.
  @UseGuards(MfaEnabledGuard, CsrfGuard, AuthorizationGuard)
  @RequirePermission("mfa", "reset")
  async resetMfa(
    @CurrentUser() actor: AccessUser,
    @Req() req: Request,
  ): Promise<void> {
    // O alvo já foi resolvido e validado (existência + escopo) pelo
    // AuthorizationGuard a partir do `:id` de rota — nunca de um id do corpo.
    const targetUser = req.authorizationTargetUser;
    if (!targetUser) {
      return;
    }
    await this.mfaService.resetForUser(targetUser, actor, {
      ...extractRequestMetadata(req),
    });
  }
}
