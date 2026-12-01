import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Allow } from "class-validator";
import type { AccessUser } from "@prisma/client";
import type { Request } from "express";
import { SessionGuard } from "../auth/session/session.guard";
import { CsrfGuard } from "../auth/csrf/csrf.guard";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";
import { ConfiguracaoEmailService } from "../email/configuracao-email.service";
import { PrismaService } from "../database/prisma.service";
import { SistemaEmailService } from "./sistema-email.service";
import { SistemaArmazenamentoService } from "./sistema-armazenamento.service";
import { SistemaAntivirusService } from "./sistema-antivirus.service";
import { SomenteMasterTecnicoGuard } from "./somente-master-tecnico.guard";

/** Corpo do salvar: a validação campo a campo fica no serviço (422). */
class ConfiguracaoEmailDto {
  @Allow()
  host?: unknown;
  @Allow()
  porta?: unknown;
  @Allow()
  seguranca?: unknown;
  @Allow()
  usuario?: unknown;
  @Allow()
  senha?: unknown;
  @Allow()
  removerSenha?: unknown;
  @Allow()
  remetenteNome?: unknown;
  @Allow()
  remetenteEndereco?: unknown;
  @Allow()
  urlDoSistema?: unknown;
  @Allow()
  destinosPermitidos?: unknown;
  @Allow()
  limite24h?: unknown;
}

class ConfiguracaoArmazenamentoDto {
  @Allow()
  endpoint?: unknown;
  @Allow()
  regiao?: unknown;
  @Allow()
  bucket?: unknown;
  @Allow()
  chaveDeAcesso?: unknown;
  @Allow()
  segredo?: unknown;
  @Allow()
  removerSegredo?: unknown;
}

class ConfiguracaoAntivirusDto {
  @Allow()
  habilitado?: unknown;
  @Allow()
  host?: unknown;
  @Allow()
  porta?: unknown;
  @Allow()
  tempoLimiteMs?: unknown;
  @Allow()
  confirmarDesabilitar?: unknown;
}

class TesteDeEmailDto {
  @Allow()
  destinatario?: unknown;
}

const ctx = (actor: AccessUser, req: Request) => ({
  actor,
  metadata: extractRequestMetadata(req),
});

/** Integrações planejadas: nenhuma tem conexão real ainda. */
const INTEGRACOES = [
  {
    id: "secullum",
    nome: "Secullum",
    descricao: "Ponto eletrônico",
    estado: "em_desenvolvimento" as const,
  },
];

/**
 * T221 — Administração do Sistema. TODAS as rotas: sessão + só o
 * `master_tecnico` (`SomenteMasterTecnicoGuard`); escritas com CSRF;
 * respostas `no-store`. Nenhuma resposta traz senha, chave ou valor de
 * variável de ambiente — só nomes e estados.
 */
@ApiTags("sistema")
@Controller("sistema")
@UseGuards(SessionGuard, SomenteMasterTecnicoGuard)
export class SistemaController {
  constructor(
    private readonly email: SistemaEmailService,
    private readonly armazenamentoAdm: SistemaArmazenamentoService,
    private readonly antivirusAdm: SistemaAntivirusService,
    private readonly configuracao: ConfiguracaoEmailService,
    private readonly prisma: PrismaService,
  ) {}

  @Get("integracoes")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Integrações (todas em desenvolvimento)" })
  integracoes() {
    return { integracoes: INTEGRACOES };
  }

  @Get("email")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Estado e configuração do e-mail (sem a senha)" })
  estadoDoEmail() {
    return this.email.estado();
  }

  @Put("email")
  @HttpCode(200)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Salva a configuração do e-mail" })
  salvarEmail(
    @Body() dto: ConfiguracaoEmailDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.email.salvar(dto, ctx(a, r));
  }

  @Post("email/teste")
  @HttpCode(202)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Enfileira o e-mail de teste" })
  testarEmail(
    @Body() dto: TesteDeEmailDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.email.testar(dto?.destinatario, ctx(a, r));
  }

  @Get("email/teste/:envioId")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Andamento do e-mail de teste" })
  andamentoDoTeste(@Param("envioId", ParseUUIDPipe) id: string) {
    return this.email.envio(id);
  }

  @Get("contas-internas")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Contas master técnico (só leitura)" })
  async contasInternas() {
    const contas = await this.prisma.accessUser.findMany({
      where: { role: "master_tecnico" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        email: true,
        nomeExibicao: true,
        status: true,
        sessions: {
          orderBy: { lastSeenAt: "desc" },
          take: 1,
          select: { lastSeenAt: true },
        },
      },
    });
    return {
      contas: contas.map((c) => ({
        id: c.id,
        nome: c.nomeExibicao,
        email: c.email,
        ativa: c.status === "active",
        ultimoAcesso: c.sessions[0]?.lastSeenAt.toISOString() ?? null,
      })),
    };
  }

  @Get("armazenamento")
  @Header("Cache-Control", "no-store")
  @ApiOperation({
    summary: "Estado e configuração do R2 (sem a chave secreta)",
  })
  armazenamento() {
    return this.armazenamentoAdm.estado();
  }

  @Put("armazenamento")
  @HttpCode(200)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Salva a configuração do R2 (vale sem reiniciar)" })
  salvarArmazenamento(
    @Body() dto: ConfiguracaoArmazenamentoDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.armazenamentoAdm.salvar(dto, ctx(a, r));
  }

  @Post("armazenamento/teste")
  @HttpCode(200)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Testa a conexão (HeadBucket, inofensivo)" })
  testarArmazenamento(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.armazenamentoAdm.testar(ctx(a, r));
  }

  @Get("antivirus")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Estado e configuração do antivírus" })
  antivirusEstado() {
    return this.antivirusAdm.estado();
  }

  @Put("antivirus")
  @HttpCode(200)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Salva o antivírus (desligar pede confirmação)" })
  salvarAntivirus(
    @Body() dto: ConfiguracaoAntivirusDto,
    @CurrentUser() a: AccessUser,
    @Req() r: Request,
  ) {
    return this.antivirusAdm.salvar(dto, ctx(a, r));
  }

  @Post("antivirus/restaurar")
  @HttpCode(200)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Volta a valer a configuração do ambiente" })
  restaurarAntivirus(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.antivirusAdm.restaurar(ctx(a, r));
  }

  @Post("antivirus/teste")
  @HttpCode(200)
  @UseGuards(CsrfGuard)
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "PING ao clamd" })
  testarAntivirus(@CurrentUser() a: AccessUser, @Req() r: Request) {
    return this.antivirusAdm.testar(ctx(a, r));
  }

  @Get("operacao")
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Versão e diagnóstico básico dos serviços" })
  async operacao() {
    let banco: "ok" | "falha" = "ok";
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise((_, rejeitar) =>
          setTimeout(() => rejeitar(new Error("tempo")), 2000).unref(),
        ),
      ]);
    } catch {
      banco = "falha";
    }
    const email = await this.configuracao.efetiva();
    return {
      versao: process.env.APP_VERSION?.trim() || "0.0.0",
      ambiente: process.env.NODE_ENV ?? "development",
      iniciadaEm: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      servicos: {
        api: "ok" as const,
        banco,
        email: email.configurado ? "configurado" : "nao_configurado",
        armazenamento: (await this.armazenamentoAdm.estado()).estado,
        antivirus: (await this.antivirusAdm.estado()).estado,
      },
    };
  }
}
