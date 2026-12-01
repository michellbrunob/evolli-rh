import {
  Inject,
  Injectable,
  Logger,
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
import { CifraDeSegredos } from "../email/cifra-de-segredos";
import {
  definirConfiguracaoR2DaTela,
  montarConfiguracaoR2,
  origemDaConfiguracaoR2,
  testarConexaoR2,
  type ConfiguracaoR2,
} from "../pessoas/foto-colaborador/armazenamento-r2";
import { armazenamento } from "./diagnostico";
import type { ContextoAdministrativo } from "./sistema-email.service";

export const ID_DO_ARMAZENAMENTO = "sistema";

/** T221 — "Testar conexão" (nos testes, um falso; nunca o R2 de verdade). */
export const TESTADOR_DO_ARMAZENAMENTO = Symbol("TESTADOR_DO_ARMAZENAMENTO");
export type TestadorDoArmazenamento = (
  cfg: ConfiguracaoR2,
) => Promise<{ ok: boolean; codigo: string }>;
export const testadorPadrao: TestadorDoArmazenamento = testarConexaoR2;

export interface EntradaDoArmazenamento {
  endpoint?: unknown;
  regiao?: unknown;
  bucket?: unknown;
  chaveDeAcesso?: unknown;
  /** Vazia ou ausente = mantém a gravada. */
  segredo?: unknown;
  removerSegredo?: unknown;
}

const texto = (v: unknown, max: number): string | null | false => {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return false;
  const t = v.trim();
  if (t === "") return null;
  return t.length > max ? false : t;
};

/** Intervalo de releitura da configuração (outras instâncias). */
const RELEITURA_MS = 60_000;

/**
 * T221 — Administração do Sistema › Armazenamento (R2). A configuração da
 * tela vale sobre as variáveis de ambiente e entra em uso sem reiniciar:
 * esta instância a aplica ao salvar; as demais, ao subir e a cada minuto.
 * A chave secreta só se escreve (cifrada com `EVOLLI_CHAVE_SEGREDOS`).
 */
@Injectable()
export class SistemaArmazenamentoService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger("SistemaArmazenamento");
  private readonly cifra = new CifraDeSegredos(process.env);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditService,
    @Inject(TESTADOR_DO_ARMAZENAMENTO)
    private readonly testador: TestadorDoArmazenamento,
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
    return this.prisma.configuracaoArmazenamento.findUnique({
      where: { id: ID_DO_ARMAZENAMENTO },
    });
  }

  /** A configuração completa da tela, ou `null` (valem as variáveis). */
  private configuracaoDaLinha(
    l: Awaited<ReturnType<SistemaArmazenamentoService["linha"]>>,
  ): ConfiguracaoR2 | null {
    if (!l?.bucket) return null;
    const segredo = l.segredoCifrado
      ? this.cifra.decifrar(l.segredoCifrado)
      : null;
    return montarConfiguracaoR2({
      endpoint: l.endpoint,
      bucket: l.bucket,
      chaveDeAcesso: l.chaveDeAcesso,
      segredo,
      regiao: l.regiao,
    });
  }

  /** Aplica no armazenamento em uso o que está salvo (sem reiniciar). */
  async aplicar(): Promise<void> {
    definirConfiguracaoR2DaTela(this.configuracaoDaLinha(await this.linha()));
  }

  async estado() {
    const l = await this.linha();
    const daTela = this.configuracaoDaLinha(l);
    const doAmbiente = armazenamento(process.env);
    return {
      ...doAmbiente,
      estado:
        doAmbiente.modo === "memoria"
          ? doAmbiente.estado
          : daTela
            ? ("configurado" as const)
            : doAmbiente.estado,
      origem: daTela ? ("tela" as const) : ("ambiente" as const),
      emUso: origemDaConfiguracaoR2(),
      chaveDeSegredos: this.cifra.disponivel(),
      tela: l
        ? {
            endpoint: l.endpoint,
            regiao: l.regiao,
            bucket: l.bucket,
            chaveDeAcesso: l.chaveDeAcesso,
            segredoDefinido: l.segredoCifrado !== null,
            segredoDefinidoEm: l.segredoDefinidoEm?.toISOString() ?? null,
            // Salva mas incompleta (ou a chave não decifra): avisa.
            completa: daTela !== null,
            atualizadoEm: l.atualizadoEm.toISOString(),
          }
        : null,
    };
  }

  async salvar(e: EntradaDoArmazenamento, ctx: ContextoAdministrativo) {
    const erros: ErroDeCampo[] = [];
    const ruim = (campo: CampoDaConfiguracaoDeEmail) =>
      erros.push({ campo, motivo: "invalido" });
    const endpoint = texto(e.endpoint, 255);
    if (endpoint === false) ruim("endpoint");
    else if (endpoint) {
      try {
        const u = new URL(endpoint);
        if (u.protocol !== "https:" || u.username || u.password) {
          ruim("endpoint");
        }
      } catch {
        ruim("endpoint");
      }
    }
    const regiao = texto(e.regiao, 40);
    if (regiao === false || (regiao && !/^[a-z0-9-]+$/.test(regiao))) {
      ruim("regiao");
    }
    const bucket = texto(e.bucket, 120);
    if (
      bucket === false ||
      (bucket && !/^[a-z0-9][a-z0-9.-]{1,118}[a-z0-9]$/.test(bucket))
    ) {
      ruim("bucket");
    }
    const chave = texto(e.chaveDeAcesso, 255);
    if (chave === false || (chave && /\s/.test(chave))) ruim("chaveDeAcesso");
    if (
      e.segredo !== undefined &&
      e.segredo !== null &&
      (typeof e.segredo !== "string" || e.segredo.length > 512)
    ) {
      ruim("segredo");
    }
    const segredo =
      typeof e.segredo === "string" && e.segredo !== "" ? e.segredo : null;
    if (bucket && !endpoint) {
      erros.push({ campo: "endpoint", motivo: "obrigatorio" });
    }
    if (erros.length > 0) throw new CamposRecusadosException(erros);
    if (segredo !== null && !this.cifra.disponivel()) {
      throw new RecusaDeNegocioException("chave_de_segredos_ausente");
    }
    const dados = {
      endpoint: endpoint || null,
      regiao: regiao || null,
      bucket: bucket || null,
      chaveDeAcesso: chave || null,
      atualizadoPorId: ctx.actor.id,
      ...(segredo !== null
        ? {
            segredoCifrado: this.cifra.cifrar(segredo),
            segredoDefinidoEm: new Date(),
          }
        : e.removerSegredo === true
          ? { segredoCifrado: null, segredoDefinidoEm: null }
          : {}),
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.configuracaoArmazenamento.upsert({
        where: { id: ID_DO_ARMAZENAMENTO },
        create: { id: ID_DO_ARMAZENAMENTO, ...dados },
        update: dados,
      });
      await this.auditoria.record(
        {
          actorType: "user",
          actorUserId: ctx.actor.id,
          actorRole: ctx.actor.role,
          companyId: null,
          action: "sistema_armazenamento_configuracao_alterada",
          resource: "configuracao_armazenamento",
          resourceId: ID_DO_ARMAZENAMENTO,
          ip: ctx.metadata.ip,
          userAgent: ctx.metadata.userAgent,
          result: "success",
          requestId: ctx.metadata.requestId,
        },
        tx,
      );
    });
    // Em uso já: sem reiniciar.
    await this.aplicar();
    this.logger.log("Configuração do armazenamento atualizada pela tela.");
    return this.estado();
  }

  /**
   * "Testar conexão": só quando pedido; uma operação inofensiva
   * (HeadBucket) com a configuração em vigor (a da tela, ou a do ambiente).
   */
  async testar(ctx: ContextoAdministrativo) {
    const daTela = this.configuracaoDaLinha(await this.linha());
    const cfg =
      daTela ??
      montarConfiguracaoR2({
        endpoint:
          process.env.R2_ENDPOINT?.trim() ||
          (process.env.R2_ACCOUNT_ID?.trim()
            ? `https://${process.env.R2_ACCOUNT_ID.trim()}.r2.cloudflarestorage.com`
            : null),
        bucket: process.env.R2_BUCKET?.trim(),
        chaveDeAcesso: process.env.R2_ACCESS_KEY_ID?.trim(),
        segredo: process.env.R2_SECRET_ACCESS_KEY?.trim(),
      });
    const r = cfg
      ? await this.testador(cfg)
      : { ok: false, codigo: "NAO_CONFIGURADO" };
    await this.auditoria.record({
      actorType: "user",
      actorUserId: ctx.actor.id,
      actorRole: ctx.actor.role,
      companyId: null,
      action: "sistema_armazenamento_conexao_testada",
      resource: "configuracao_armazenamento",
      resourceId: ID_DO_ARMAZENAMENTO,
      ip: ctx.metadata.ip,
      userAgent: ctx.metadata.userAgent,
      result: r.ok ? "success" : "failure",
      requestId: ctx.metadata.requestId,
    });
    return { ok: r.ok, codigo: r.codigo };
  }
}
