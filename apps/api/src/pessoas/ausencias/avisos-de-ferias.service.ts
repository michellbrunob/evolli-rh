import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import { FilaDeEmail } from "../../email/fila-de-email.service";
import { emailsDoRhDaEmpresa } from "../../portal/portal-avisos.service";
import {
  emailDosPrazosDeFerias,
  horaDeEnviar,
  itensDaPessoa,
  ORIGEM_DOS_PRAZOS_DE_FERIAS,
  type ItemDosPrazos,
} from "./avisos-de-ferias";
import {
  dataDoDia,
  diaDe,
  direitoDoTipo,
  hojeEmSaoPaulo,
  periodosAquisitivos,
  STATUS_QUE_OCUPAM,
  type ReinicioDoSaldo,
} from "./calculo-ausencias";

/** Intervalo do agendador (padrão 1 h; `0` desliga; teste: desligado). */
export function intervaloDosAvisosDeFerias(
  ambiente: Readonly<Record<string, string | undefined>>,
): number {
  const bruto = ambiente.FERIAS_AVISOS_INTERVALO_MS;
  if (bruto !== undefined && /^\d+$/.test(bruto)) return Number(bruto);
  return ambiente.NODE_ENV === "test" ? 0 : 60 * 60 * 1000;
}

/**
 * T235 — R-12..R-17: o e-mail diário de prazos de férias ao RH e ao DP de
 * cada empresa (D12..D17). Só vínculos CLT ativos. O pedido "único" da fila
 * (origem + empresa e dia + destinatário) faz o e-mail sair uma vez por dia,
 * mesmo com o agendador rodando de hora em hora. Falha numa empresa não
 * para as outras.
 */
@Injectable()
export class AvisosDeFeriasService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("AvisosDeFerias");
  private timer: ReturnType<typeof setInterval> | null = null;
  private rodando = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly fila: FilaDeEmail,
  ) {}

  onModuleInit(): void {
    const ms = intervaloDosAvisosDeFerias(process.env);
    if (ms === 0) return;
    this.timer = setInterval(() => void this.processarSemFalhar(), ms);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async processarSemFalhar(): Promise<void> {
    if (this.rodando) return;
    this.rodando = true;
    try {
      await this.processar();
    } catch (e) {
      this.logger.error(`Falha nos prazos de férias: ${(e as Error).name}`);
    } finally {
      this.rodando = false;
    }
  }

  /** Põe na fila o e-mail do dia de cada empresa; devolve quantos entraram. */
  async processar(agora: Date = new Date()): Promise<number> {
    if (!horaDeEnviar(agora)) return 0;
    const hoje = hojeEmSaoPaulo(agora);
    const vinculos = await this.prisma.vinculoFuncional.findMany({
      where: {
        tipo: "clt",
        situacao: "ativo",
        OR: [
          { dataDesligamento: null },
          { dataDesligamento: { gt: dataDoDia(hoje) } },
        ],
      },
      select: {
        id: true,
        empresaId: true,
        colaboradorId: true,
        tipo: true,
        dataAdmissao: true,
        colaborador: { select: { nome: true } },
      },
    });
    const porEmpresa = new Map<string, typeof vinculos>();
    for (const v of vinculos) {
      porEmpresa.set(v.empresaId, [...(porEmpresa.get(v.empresaId) ?? []), v]);
    }
    let total = 0;
    for (const [empresaId, lista] of porEmpresa) {
      try {
        total += await this.processarEmpresa(empresaId, lista, hoje);
      } catch (e) {
        this.logger.warn(
          `Prazos de férias da empresa ${empresaId} falharam: ${(e as Error).name}.`,
        );
      }
    }
    return total;
  }

  private async processarEmpresa(
    empresaId: string,
    vinculos: readonly {
      id: string;
      colaboradorId: string;
      tipo: Parameters<typeof direitoDoTipo>[0];
      dataAdmissao: Date;
      colaborador: { nome: string };
    }[],
    hoje: string,
  ): Promise<number> {
    const colaboradorIds = [...new Set(vinculos.map((v) => v.colaboradorId))];
    const [ausencias, reinicios] = await Promise.all([
      this.prisma.ausencia.findMany({
        where: {
          empresaId,
          colaboradorId: { in: colaboradorIds },
          status: { in: [...STATUS_QUE_OCUPAM] },
          excluidaEm: null,
        },
        select: {
          colaboradorId: true,
          tipo: true,
          status: true,
          inicio: true,
          fim: true,
          diasVendidos: true,
          periodoAquisitivoInicio: true,
        },
      }),
      this.prisma.reinicioPeriodoAquisitivo.findMany({
        where: {
          empresaId,
          vinculoId: { in: vinculos.map((v) => v.id) },
          removidoEm: null,
        },
        select: {
          vinculoId: true,
          inicio: true,
          motivo: true,
          diasPeriodoAnterior: true,
        },
        orderBy: { inicio: "asc" },
      }),
    ]);
    const itens: ItemDosPrazos[] = [];
    for (const v of vinculos) {
      const daPessoa = ausencias
        .filter((a) => a.colaboradorId === v.colaboradorId)
        .map((a) => ({
          tipo: a.tipo,
          status: a.status,
          inicio: diaDe(a.inicio),
          fim: a.fim ? diaDe(a.fim) : null,
          diasVendidos: a.diasVendidos,
          periodoAquisitivoInicio: a.periodoAquisitivoInicio
            ? diaDe(a.periodoAquisitivoInicio)
            : null,
        }));
      const doVinculo: ReinicioDoSaldo[] = reinicios
        .filter((r) => r.vinculoId === v.id)
        .map((r) => ({
          inicio: diaDe(r.inicio),
          motivo: r.motivo,
          dias: r.diasPeriodoAnterior,
        }));
      itens.push(
        ...itensDaPessoa({
          nome: v.colaborador.nome,
          periodos: periodosAquisitivos({
            admissao: diaDe(v.dataAdmissao),
            ate: hoje,
            hoje,
            direito: direitoDoTipo(v.tipo),
            ausencias: daPessoa,
            reinicios: doVinculo,
          }),
          ferias: daPessoa.filter((a) => a.tipo === "ferias"),
          hoje,
        }),
      );
    }
    if (itens.length === 0) return 0;
    const [destinos, empresa] = await Promise.all([
      emailsDoRhDaEmpresa(this.prisma, empresaId),
      this.prisma.empresa.findUnique({
        where: { id: empresaId },
        select: { nome: true },
      }),
    ]);
    const { assunto, conteudo } = emailDosPrazosDeFerias({
      empresa: empresa?.nome ?? "sua empresa",
      itens,
    });
    let n = 0;
    for (const destinatario of destinos) {
      const r = await this.fila.enfileirar({
        categoria: "aviso",
        destinatario,
        assunto,
        conteudo,
        empresaId,
        origem: ORIGEM_DOS_PRAZOS_DE_FERIAS,
        origemId: `${empresaId}:${hoje}`,
        unico: true,
      });
      if (r) n += 1;
    }
    return n;
  }
}
