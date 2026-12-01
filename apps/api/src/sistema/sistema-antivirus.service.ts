import {
  Inject,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import {
  CamposRecusadosException,
  RecusaDeNegocioException,
  type CampoDaConfiguracaoDeEmail,
  type ErroDeCampo,
} from "../common/erros/recusa-por-campo";
import { PrismaService } from "../database/prisma.service";
import {
  definirAntivirusDaTela,
  pingClamav,
  type ConfiguracaoDoAntivirusDaTela,
  type ConfiguracaoDoClamav,
} from "../pessoas/documentos-colaborador/verificador-de-arquivos";
import { antivirus } from "./diagnostico";
import type { ContextoAdministrativo } from "./sistema-email.service";

export const ID_DO_ANTIVIRUS = "sistema";
const TEMPO_LIMITE_PADRAO_MS = 30_000;
const RELEITURA_MS = 60_000;

/** T221 — "Testar conexão" (nos testes, um falso; nunca um clamd real). */
export const TESTADOR_DO_ANTIVIRUS = Symbol("TESTADOR_DO_ANTIVIRUS");
export type TestadorDoAntivirus = (
  cfg: ConfiguracaoDoClamav,
) => Promise<{ ok: boolean; codigo: string }>;
export const testadorDoAntivirusPadrao: TestadorDoAntivirus = pingClamav;

export interface EntradaDoAntivirus {
  habilitado?: unknown;
  host?: unknown;
  porta?: unknown;
  tempoLimiteMs?: unknown;
  /** Desligar pede confirmação explícita. */
  confirmarDesabilitar?: unknown;
}

/**
 * T221 — Administração do Sistema › Antivírus (ClamAV). A configuração da
 * tela vale sobre a do ambiente e entra em uso sem reiniciar (esta instância
 * ao salvar; as demais ao subir e a cada minuto). Desligado: os arquivos
 * entram sem verificação e ficam "em verificação" (não verificados), o estado
 * que o módulo de documentos já tem. Ligar, desligar e testar vão para a
 * trilha, só com ids.
 */
@Injectable()
export class SistemaAntivirusService implements OnModuleInit, OnModuleDestroy {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditService,
    @Inject(TESTADOR_DO_ANTIVIRUS)
    private readonly testador: TestadorDoAntivirus,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.aplicar().catch(() => undefined);
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(
      () => void this.aplicar().catch(() => undefined),
      RELEITURA_MS,
    );
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private linha() {
    return this.prisma.configuracaoAntivirus.findUnique({
      where: { id: ID_DO_ANTIVIRUS },
    });
  }

  private daLinha(
    l: Awaited<ReturnType<SistemaAntivirusService["linha"]>>,
  ): ConfiguracaoDoAntivirusDaTela | null {
    if (!l) return null;
    return {
      habilitado: l.habilitado,
      host: l.host ?? "",
      porta: l.porta ?? 3310,
      tempoLimiteMs: l.tempoLimiteMs ?? TEMPO_LIMITE_PADRAO_MS,
    };
  }

  async aplicar(): Promise<void> {
    definirAntivirusDaTela(this.daLinha(await this.linha()));
  }

  async estado() {
    const l = await this.linha();
    const doAmbiente = antivirus(process.env);
    return {
      ...doAmbiente,
      origem: l ? ("tela" as const) : ("ambiente" as const),
      // O estado em uso: a tela (ligado/desligado) ou o do ambiente.
      estado: l
        ? l.habilitado
          ? ("configurado" as const)
          : ("desabilitado" as const)
        : doAmbiente.estado,
      desabilitado: l ? !l.habilitado : false,
      tela: l
        ? {
            habilitado: l.habilitado,
            host: l.host,
            porta: l.porta,
            tempoLimiteMs: l.tempoLimiteMs,
            atualizadoEm: l.atualizadoEm.toISOString(),
          }
        : null,
    };
  }

  async salvar(e: EntradaDoAntivirus, ctx: ContextoAdministrativo) {
    const erros: ErroDeCampo[] = [];
    const ruim = (campo: CampoDaConfiguracaoDeEmail) =>
      erros.push({ campo, motivo: "invalido" });
    if (typeof e.habilitado !== "boolean") ruim("habilitado");
    const habilitado = e.habilitado === true;
    const host =
      typeof e.host === "string" && e.host.trim() !== "" ? e.host.trim() : null;
    if (
      e.host !== undefined &&
      e.host !== null &&
      (typeof e.host !== "string" ||
        (host !== null &&
          (host.length > 255 || !/^[A-Za-z0-9.-]+$/.test(host))))
    ) {
      ruim("host");
    }
    const porta =
      e.porta === undefined || e.porta === null || e.porta === ""
        ? null
        : Number(e.porta);
    if (
      porta !== null &&
      (!Number.isInteger(porta) || porta < 1 || porta > 65535)
    ) {
      ruim("porta");
    }
    const tempo =
      e.tempoLimiteMs === undefined ||
      e.tempoLimiteMs === null ||
      e.tempoLimiteMs === ""
        ? null
        : Number(e.tempoLimiteMs);
    if (
      tempo !== null &&
      (!Number.isInteger(tempo) || tempo < 1000 || tempo > 300_000)
    ) {
      ruim("tempoLimiteMs");
    }
    if (habilitado && !host)
      erros.push({ campo: "host", motivo: "obrigatorio" });
    if (habilitado && porta === null) {
      erros.push({ campo: "porta", motivo: "obrigatorio" });
    }
    if (erros.length > 0) throw new CamposRecusadosException(erros);
    if (!habilitado && e.confirmarDesabilitar !== true) {
      throw new RecusaDeNegocioException("confirmacao_necessaria");
    }
    const dados = {
      habilitado,
      host,
      porta,
      tempoLimiteMs: tempo,
      atualizadoPorId: ctx.actor.id,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.configuracaoAntivirus.upsert({
        where: { id: ID_DO_ANTIVIRUS },
        create: { id: ID_DO_ANTIVIRUS, ...dados },
        update: dados,
      });
      await this.auditoria.record(
        {
          actorType: "user",
          actorUserId: ctx.actor.id,
          actorRole: ctx.actor.role,
          companyId: null,
          action: "sistema_antivirus_configuracao_alterada",
          resource: "configuracao_antivirus",
          resourceId: ID_DO_ANTIVIRUS,
          ip: ctx.metadata.ip,
          userAgent: ctx.metadata.userAgent,
          result: "success",
          requestId: ctx.metadata.requestId,
        },
        tx,
      );
    });
    await this.aplicar();
    return this.estado();
  }

  /** Volta ao ambiente: apaga a configuração da tela (auditado). */
  async restaurar(ctx: ContextoAdministrativo) {
    await this.prisma.$transaction(async (tx) => {
      await tx.configuracaoAntivirus.deleteMany({
        where: { id: ID_DO_ANTIVIRUS },
      });
      await this.auditoria.record(
        {
          actorType: "user",
          actorUserId: ctx.actor.id,
          actorRole: ctx.actor.role,
          companyId: null,
          action: "sistema_antivirus_configuracao_alterada",
          resource: "configuracao_antivirus",
          resourceId: ID_DO_ANTIVIRUS,
          ip: ctx.metadata.ip,
          userAgent: ctx.metadata.userAgent,
          result: "success",
          requestId: ctx.metadata.requestId,
        },
        tx,
      );
    });
    await this.aplicar();
    return this.estado();
  }

  /** PING ao clamd, só quando pedido, com a configuração em vigor. */
  async testar(ctx: ContextoAdministrativo) {
    const l = this.daLinha(await this.linha());
    const host = l ? l.host : process.env.CLAMAV_HOST?.trim();
    const porta = l ? l.porta : Number(process.env.CLAMAV_PORT?.trim());
    const r =
      host && Number.isInteger(porta) && porta > 0
        ? await this.testador({
            host,
            porta,
            tempoLimiteMs: Math.min(
              l?.tempoLimiteMs ?? TEMPO_LIMITE_PADRAO_MS,
              15_000,
            ),
          })
        : { ok: false, codigo: "NAO_CONFIGURADO" };
    await this.auditoria.record({
      actorType: "user",
      actorUserId: ctx.actor.id,
      actorRole: ctx.actor.role,
      companyId: null,
      action: "sistema_antivirus_conexao_testada",
      resource: "configuracao_antivirus",
      resourceId: ID_DO_ANTIVIRUS,
      ip: ctx.metadata.ip,
      userAgent: ctx.metadata.userAgent,
      result: r.ok ? "success" : "failure",
      requestId: ctx.metadata.requestId,
    });
    return { ok: r.ok, codigo: r.codigo };
  }
}
