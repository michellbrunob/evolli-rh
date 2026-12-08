import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { FilaDeEmail } from "../email/fila-de-email.service";
import {
  hojeEmSaoPaulo,
  somarDias,
  somarMeses,
} from "../pessoas/ausencias/calculo-ausencias";
import { PAPEIS_QUE_DECIDEM } from "../portal/portal-avisos.service";
import { pessoasAtivas, prazosDaJanela } from "./calendario-fontes";
import {
  emailDoResumo,
  horaDoResumo,
  itensDoResumo,
  ORIGEM_DO_RESUMO,
} from "./resumo-de-prazos";

/** Intervalo do agendador (padrão 1 h; `0` desliga; teste: desligado). */
export function intervaloDoResumo(
  ambiente: Readonly<Record<string, string | undefined>>,
): number {
  const bruto = ambiente.RESUMO_PRAZOS_INTERVALO_MS;
  if (bruto !== undefined && /^\d+$/.test(bruto)) return Number(bruto);
  return ambiente.NODE_ENV === "test" ? 0 : 60 * 60 * 1000;
}

/** D18 — até quantos dias à frente o resumo olha. */
const HORIZONTE_DIAS = 60;

/**
 * T235 — R-18..R-23: o resumo diário de prazos (D18..D21). Para cada
 * empresa ativa, os prazos do Calendário (T234) que caem nas antecedências
 * vão num e-mail só às contas `rh` e `dp` ativas que não desligaram o
 * resumo em Meu perfil. Pedido único por empresa, dia e destinatário: o
 * agendador roda de hora em hora sem repetir. Falha numa empresa não para
 * as outras.
 */
@Injectable()
export class ResumoDePrazosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("ResumoDePrazos");
  private timer: ReturnType<typeof setInterval> | null = null;
  private rodando = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly fila: FilaDeEmail,
  ) {}

  onModuleInit(): void {
    const ms = intervaloDoResumo(process.env);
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
      this.logger.error(`Falha no resumo de prazos: ${(e as Error).name}`);
    } finally {
      this.rodando = false;
    }
  }

  /** Põe na fila o resumo do dia de cada empresa; devolve quantos entraram. */
  async processar(agora: Date = new Date()): Promise<number> {
    if (!horaDoResumo(agora)) return 0;
    const hoje = hojeEmSaoPaulo(agora);
    const empresas = await this.prisma.empresa.findMany({
      where: { status: "ativo" },
      select: { id: true, nome: true },
    });
    let total = 0;
    for (const e of empresas) {
      try {
        total += await this.processarEmpresa(e.id, e.nome, hoje);
      } catch (erro) {
        this.logger.warn(
          `Resumo de prazos da empresa ${e.id} falhou: ${(erro as Error).name}.`,
        );
      }
    }
    return total;
  }

  private async processarEmpresa(
    empresaId: string,
    nome: string,
    hoje: string,
  ): Promise<number> {
    const pessoas = await pessoasAtivas(this.prisma, empresaId);
    if (pessoas.length === 0) return 0;
    const prazos = await prazosDaJanela(
      this.prisma,
      empresaId,
      pessoas,
      { de: somarMeses(hoje, -24), ate: somarDias(hoje, HORIZONTE_DIAS) },
      hoje,
      { vencidasDeQualquerData: true },
    );
    const itens = itensDoResumo(prazos, hoje);
    if (itens.length === 0) return 0;
    const contas = await this.prisma.accessUser.findMany({
      where: {
        role: { in: [...PAPEIS_QUE_DECIDEM] },
        status: "active",
        receberResumoDiario: true,
        OR: [
          { companyId: empresaId },
          { empresasAutorizadas: { some: { empresaId, revogadoEm: null } } },
        ],
      },
      select: { email: true },
      orderBy: { email: "asc" },
      take: 50,
    });
    const destinos = [
      ...new Set(contas.map((c) => c.email.trim().toLowerCase())),
    ];
    const { assunto, conteudo } = emailDoResumo({ empresa: nome, itens });
    let n = 0;
    for (const destinatario of destinos) {
      const r = await this.fila.enfileirar({
        categoria: "aviso",
        destinatario,
        assunto,
        conteudo,
        empresaId,
        origem: ORIGEM_DO_RESUMO,
        origemId: `${empresaId}:${hoje}`,
        unico: true,
      });
      if (r) n += 1;
    }
    return n;
  }
}
