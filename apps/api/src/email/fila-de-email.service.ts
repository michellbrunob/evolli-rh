import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { ConfiguracaoEmailService } from "./configuracao-email.service";
import { comEnderecoDoSistema, type EmailMontado } from "./modelo-email";
import {
  cabeNaJanela,
  codigoDoErro,
  depoisDaFalha,
  destinoPermitido,
  ENVIANDO_PRESO_MS,
  enderecoValido,
  fimDaJanelaDeAgrupamento,
  inicioDaJanela,
  JANELA_DE_AGRUPAMENTO_MS,
  normalizarEndereco,
  prioridadeDe,
  vagasNaJanela,
  type CategoriaDeEmail,
  type SituacaoDoEmail,
} from "./regras-email";
import {
  TRANSPORTE_DE_EMAIL,
  type TransporteDeEmail,
} from "./transporte-email";

/**
 * T221 — R-01/R-02/R-03: a fila persistente dos e-mails do sistema.
 *
 * - `enfileirar` só grava (nunca espera o SMTP): a requisição não bloqueia.
 * - `processar` envia o que cabe na janela contínua de 24 h, na ordem de
 *   prioridade (D4), com novas tentativas de espera crescente. Sem
 *   configuração, não envia nada: tudo fica pendente.
 * - Fora da produção, quem não está na lista permitida fica como
 *   "bloqueado pelo modo de teste" (D3) — na entrada e de novo no envio.
 * - Ao fim (enviado, falhou, bloqueado ou expirado), o conteúdo é apagado e
 *   o módulo de origem é avisado (ex.: o convite da pesquisa).
 *
 * Os logs levam só ids e códigos — nunca endereço, assunto ou conteúdo.
 */

export interface PedidoDeEmail {
  categoria: CategoriaDeEmail;
  destinatario: string;
  assunto: string;
  conteudo: EmailMontado;
  empresaId?: string | null;
  /** Quem quer saber do desfecho (ex.: "pesquisa_envio") e o id lá. */
  origem?: string;
  origemId?: string;
  /** Depois disto, o e-mail não sai mais (ex.: link de senha vencido). */
  expiraEm?: Date;
  /**
   * T226 — R-12: com `origem` e `origemId`, não entra de novo se já houver
   * um e-mail da mesma origem para o mesmo destinatário (devolve o que já
   * existe). Sem origem, é ignorado.
   */
  unico?: boolean;
  /** T226 — R-12: não sai antes deste instante (ex.: aviso agrupado). */
  enviarApos?: Date;
}

/** T226 — o conteúdo do aviso agrupado, montado com o início da janela. */
export type MontagemAgrupada = (
  inicioDaJanela: Date,
) => Promise<{ assunto: string; conteudo: EmailMontado }>;

export interface DesfechoDoEmail {
  emailId: string;
  origemId: string;
  categoria: string;
  situacao: SituacaoDoEmail;
}

export type OuvinteDaOrigem = (d: DesfechoDoEmail) => Promise<void>;

export interface ResultadoDoProcesso {
  motivo: "ok" | "sem_configuracao" | "limite";
  enviados: number;
  falhas: number;
  bloqueados: number;
  expirados: number;
}

@Injectable()
export class FilaDeEmail implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("FilaDeEmail");
  private readonly ouvintes = new Map<string, OuvinteDaOrigem>();
  private emCurso: Promise<ResultadoDoProcesso> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configuracao: ConfiguracaoEmailService,
    @Inject(TRANSPORTE_DE_EMAIL)
    private readonly transporte: TransporteDeEmail,
  ) {}

  /** O agendador: a cada `EMAIL_AGENDADOR_INTERVALO_MS` (padrão 1 min). */
  onModuleInit(): void {
    const bruto = process.env.EMAIL_AGENDADOR_INTERVALO_MS;
    const ms =
      bruto !== undefined && /^\d+$/.test(bruto)
        ? Number(bruto)
        : process.env.NODE_ENV === "test"
          ? 0
          : 60_000;
    if (ms === 0) return;
    this.timer = setInterval(() => void this.processarSemFalhar(), ms);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  registrarOuvinte(origem: string, ouvinte: OuvinteDaOrigem): void {
    this.ouvintes.set(origem, ouvinte);
  }

  /**
   * Grava o pedido e devolve o id e a situação inicial ("pendente" ou
   * "bloqueado_teste"); `null` se o endereço não é válido.
   */
  async enfileirar(
    p: PedidoDeEmail,
    /** T226 — dentro da transação do aviso agrupado (trava por origem). */
    db: Pick<Prisma.TransactionClient, "emailEnvio"> = this.prisma,
  ): Promise<{ id: string; situacao: SituacaoDoEmail } | null> {
    const destinatario = normalizarEndereco(p.destinatario);
    if (!enderecoValido(destinatario)) return null;
    if (p.unico && p.origem && p.origemId) {
      const ja = await db.emailEnvio.findFirst({
        where: { origem: p.origem, origemId: p.origemId, destinatario },
        select: { id: true, situacao: true },
        orderBy: { criadoEm: "asc" },
      });
      if (ja) return { id: ja.id, situacao: ja.situacao as SituacaoDoEmail };
    }
    const cfg = await this.configuracao.efetiva();
    // Sem configuração, nada se decide ainda: fica pendente (D2); a lista
    // permitida é conferida de novo no envio.
    const permitido =
      !cfg.configurado ||
      destinoPermitido(destinatario, cfg.destinosPermitidos, !cfg.modoTeste);
    const situacao: SituacaoDoEmail = permitido
      ? "pendente"
      : "bloqueado_teste";
    const linha = await db.emailEnvio.create({
      data: {
        empresaId: p.empresaId ?? null,
        categoria: p.categoria,
        prioridade: prioridadeDe(p.categoria),
        destinatario,
        assunto: p.assunto.slice(0, 200),
        html: permitido ? p.conteudo.html : null,
        texto: permitido ? p.conteudo.texto : null,
        situacao,
        expiraEm: p.expiraEm ?? null,
        // T251 — a hora vem do relógio da API, o mesmo do `processar`; com
        // o `now()` do banco, um relógio do banco poucos ms adiantado deixava
        // o e-mail recém-pedido "ainda não na hora" da rodada seguinte.
        proximaTentativaEm: p.enviarApos ?? new Date(),
        origem: p.origem ?? null,
        origemId: p.origemId ?? null,
      },
      select: { id: true },
    });
    this.logger.log(
      `E-mail ${linha.id} (${p.categoria}) na fila: ${situacao}.`,
    );
    if (!permitido) {
      await this.avisarOrigem(linha.id, p, "bloqueado_teste");
    } else if (!p.enviarApos && this.processaAoEnfileirar()) {
      setImmediate(() => void this.processarSemFalhar());
    }
    return { id: linha.id, situacao };
  }

  /**
   * T226 — R-12/D8: o aviso agrupado. Se já há um e-mail da mesma origem
   * para o destinatário esperando o fim da janela, o conteúdo é refeito
   * (com o início da janela dele) e nada novo entra; senão, abre uma janela
   * nova, que sai em `janelaMs`.
   */
  async enfileirarAgrupado(
    p: Omit<PedidoDeEmail, "assunto" | "conteudo" | "unico" | "enviarApos"> & {
      origem: string;
      origemId: string;
    },
    montar: MontagemAgrupada,
    agora: Date = new Date(),
    janelaMs: number = JANELA_DE_AGRUPAMENTO_MS,
  ): Promise<{
    id: string;
    situacao: SituacaoDoEmail;
    agrupado: boolean;
  } | null> {
    const destinatario = normalizarEndereco(p.destinatario);
    if (!enderecoValido(destinatario)) return null;
    // T226 (revisão) — dois eventos ao mesmo tempo não abrem duas janelas:
    // uma trava por origem + id + destinatário serializa o "achar ou criar".
    const chave = `email-agrupado:${p.origem}:${p.origemId}:${destinatario}`;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${chave}))) AS trava`;
      const aberta = await tx.emailEnvio.findFirst({
        where: {
          origem: p.origem,
          origemId: p.origemId,
          destinatario,
          situacao: "pendente",
          tentativas: 0,
          proximaTentativaEm: { gt: agora },
        },
        select: { id: true, criadoEm: true, proximaTentativaEm: true },
        orderBy: { criadoEm: "desc" },
      });
      if (aberta && cabeNaJanela(aberta.proximaTentativaEm, agora)) {
        // O início da janela é o do primeiro evento (fim − janela).
        const inicioDaAberta = aberta.proximaTentativaEm.getTime() - janelaMs;
        // T251 — eventos simultâneos podem pegar a trava fora de ordem: se
        // este aconteceu antes do evento que abriu a janela, ele é o
        // primeiro, e a janela passa a contar dele (senão ficaria de fora).
        const recua = agora.getTime() < inicioDaAberta;
        const inicio = recua ? agora : new Date(inicioDaAberta);
        const m = await montar(inicio);
        const x = await tx.emailEnvio.updateMany({
          where: { id: aberta.id, situacao: "pendente", tentativas: 0 },
          data: {
            assunto: m.assunto.slice(0, 200),
            html: m.conteudo.html,
            texto: m.conteudo.texto,
            ...(recua
              ? {
                  proximaTentativaEm: fimDaJanelaDeAgrupamento(
                    inicio,
                    janelaMs,
                  ),
                }
              : {}),
          },
        });
        if (x.count > 0) {
          this.logger.log(`E-mail ${aberta.id} (agrupado) atualizado.`);
          return { id: aberta.id, situacao: "pendente", agrupado: true };
        }
      }
      const m = await montar(agora);
      const r = await this.enfileirar(
        {
          ...p,
          destinatario,
          assunto: m.assunto,
          conteudo: m.conteudo,
          enviarApos: fimDaJanelaDeAgrupamento(agora, janelaMs),
        },
        tx,
      );
      return r ? { ...r, agrupado: false } : null;
    });
  }

  private processaAoEnfileirar(): boolean {
    const v = process.env.EMAIL_PROCESSAR_AO_ENFILEIRAR;
    if (v === "true") return true;
    if (v === "false") return false;
    return process.env.NODE_ENV !== "test";
  }

  private async processarSemFalhar(): Promise<void> {
    try {
      await this.processar();
    } catch (e) {
      this.logger.error(`Falha no processo da fila: ${(e as Error).name}`);
    }
  }

  /**
   * Uma rodada da fila. Rodadas pedidas ao mesmo tempo nesta instância saem
   * uma depois da outra; entre instâncias, cada envio é reservado com uma
   * troca condicional (`pendente` → `enviando`).
   */
  async processar(agora?: Date): Promise<ResultadoDoProcesso> {
    const anterior = this.emCurso;
    const rodada = (async () => {
      if (anterior) await anterior.catch(() => undefined);
      return this.rodada(agora ?? new Date());
    })();
    this.emCurso = rodada;
    try {
      return await rodada;
    } finally {
      if (this.emCurso === rodada) this.emCurso = null;
    }
  }

  private async rodada(agora: Date): Promise<ResultadoDoProcesso> {
    const r: ResultadoDoProcesso = {
      motivo: "ok",
      enviados: 0,
      falhas: 0,
      bloqueados: 0,
      expirados: 0,
    };
    const cfg = await this.configuracao.efetiva();
    if (!cfg.configurado || !cfg.smtp || !cfg.urlDoSistema) {
      return { ...r, motivo: "sem_configuracao" };
    }
    // Envios presos em "enviando" (queda no meio) voltam para a fila.
    await this.prisma.emailEnvio.updateMany({
      where: {
        situacao: "enviando",
        atualizadoEm: { lt: new Date(agora.getTime() - ENVIANDO_PRESO_MS) },
      },
      data: { situacao: "pendente" },
    });
    // Vencidos (ex.: link de senha) não saem mais.
    const vencidos = await this.prisma.emailEnvio.findMany({
      where: { situacao: "pendente", expiraEm: { lte: agora } },
      select: { id: true, categoria: true, origem: true, origemId: true },
    });
    for (const v of vencidos) {
      if (await this.finalizar(v.id, "pendente", "expirado", agora)) {
        r.expirados += 1;
        await this.avisarOrigem(v.id, v, "expirado");
      }
    }
    const usados = await this.usadosNaJanela(agora);
    let vagas = vagasNaJanela(usados, cfg.limite24h);
    if (vagas === 0) return { ...r, motivo: "limite" };
    while (vagas > 0) {
      const lote = await this.prisma.emailEnvio.findMany({
        where: { situacao: "pendente", proximaTentativaEm: { lte: agora } },
        orderBy: [{ prioridade: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
        take: Math.min(vagas, 50),
      });
      if (lote.length === 0) break;
      for (const e of lote) {
        if (vagas === 0) break;
        const reservado = await this.prisma.emailEnvio.updateMany({
          where: { id: e.id, situacao: "pendente" },
          data: { situacao: "enviando" },
        });
        if (reservado.count === 0) continue;
        if (
          !destinoPermitido(
            e.destinatario,
            cfg.destinosPermitidos,
            !cfg.modoTeste,
          )
        ) {
          await this.finalizar(e.id, "enviando", "bloqueado_teste", agora);
          r.bloqueados += 1;
          await this.avisarOrigem(e.id, e, "bloqueado_teste");
          continue;
        }
        vagas -= 1;
        const tentativas = e.tentativas + 1;
        try {
          await this.transporte.enviar(cfg.smtp, {
            para: e.destinatario,
            assunto: e.assunto,
            html: comEnderecoDoSistema(e.html ?? "", cfg.urlDoSistema, "html"),
            texto: comEnderecoDoSistema(
              e.texto ?? "",
              cfg.urlDoSistema,
              "texto",
            ),
          });
          await this.prisma.emailEnvio.update({
            where: { id: e.id },
            data: {
              situacao: "enviado",
              enviadoEm: new Date(),
              tentativas,
              ultimoErro: null,
              html: null,
              texto: null,
            },
          });
          r.enviados += 1;
          this.logger.log(`E-mail ${e.id} enviado.`);
          await this.avisarOrigem(e.id, e, "enviado");
        } catch (erro) {
          const codigo = codigoDoErro(erro);
          const depois = depoisDaFalha(tentativas, agora);
          await this.prisma.emailEnvio.update({
            where: { id: e.id },
            data:
              depois.situacao === "falhou"
                ? {
                    situacao: "falhou",
                    tentativas,
                    ultimoErro: codigo,
                    html: null,
                    texto: null,
                  }
                : {
                    situacao: "pendente",
                    tentativas,
                    ultimoErro: codigo,
                    proximaTentativaEm: depois.proximaTentativaEm,
                  },
          });
          r.falhas += 1;
          this.logger.warn(
            `E-mail ${e.id}: tentativa ${tentativas} falhou (${codigo}).`,
          );
          if (depois.situacao === "falhou") {
            await this.avisarOrigem(e.id, e, "falhou");
          }
        }
      }
    }
    if (vagas === 0) {
      const restam = await this.prisma.emailEnvio.count({
        where: { situacao: "pendente", proximaTentativaEm: { lte: agora } },
      });
      if (restam > 0) r.motivo = "limite";
    }
    return r;
  }

  private async finalizar(
    id: string,
    de: SituacaoDoEmail,
    para: SituacaoDoEmail,
    agora: Date,
  ): Promise<boolean> {
    const x = await this.prisma.emailEnvio.updateMany({
      where: { id, situacao: de },
      data: { situacao: para, html: null, texto: null, atualizadoEm: agora },
    });
    return x.count > 0;
  }

  private async avisarOrigem(
    emailId: string,
    e: { categoria: string; origem?: string | null; origemId?: string | null },
    situacao: SituacaoDoEmail,
  ): Promise<void> {
    if (!e.origem || !e.origemId) return;
    const ouvinte = this.ouvintes.get(e.origem);
    if (!ouvinte) return;
    try {
      await ouvinte({
        emailId,
        origemId: e.origemId,
        categoria: e.categoria,
        situacao,
      });
    } catch (erro) {
      this.logger.error(
        `Falha ao avisar a origem do e-mail ${emailId}: ${(erro as Error).name}`,
      );
    }
  }

  /** R-02 — quantos saíram na janela contínua de 24 h até `agora`. */
  async usadosNaJanela(agora: Date = new Date()): Promise<number> {
    return this.prisma.emailEnvio.count({
      where: {
        situacao: "enviado",
        enviadoEm: { gt: inicioDaJanela(agora), lte: agora },
      },
    });
  }

  /** Os números da fila para a tela (sem endereço nem conteúdo). */
  async numeros(agora: Date = new Date()) {
    const [usados, pendentes, falhas, bloqueados] = await Promise.all([
      this.usadosNaJanela(agora),
      this.prisma.emailEnvio.count({
        where: { situacao: { in: ["pendente", "enviando"] } },
      }),
      this.prisma.emailEnvio.count({
        where: {
          situacao: "falhou",
          atualizadoEm: { gt: inicioDaJanela(agora) },
        },
      }),
      this.prisma.emailEnvio.count({
        where: {
          situacao: "bloqueado_teste",
          atualizadoEm: { gt: inicioDaJanela(agora) },
        },
      }),
    ]);
    return {
      usados24h: usados,
      pendentes,
      falhas24h: falhas,
      bloqueados24h: bloqueados,
    };
  }
}
