import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import {
  destinatariosDosColaboradores,
  primeiroNome,
  type Destinatario,
} from "../email/destinatarios";
import { FilaDeEmail } from "../email/fila-de-email.service";
import type { EmailMontado } from "../email/modelo-email";
import { emailsDoRhDaEmpresa } from "../portal/portal-avisos.service";
import { diaDe, hojeEmSaoPaulo } from "../pessoas/ausencias/calculo-ausencias";
import {
  assuntoDaAtivacao,
  assuntoDaConferencia,
  assuntoDaRemarcacao,
  assuntoDoLembreteAutomatico,
  lembreteDevido,
  montarAvisoDeAtivacao,
  montarAvisoDeConferencia,
  montarAvisoDeRemarcacao,
  montarLembreteAutomatico,
  type ConferenciaDoEntregavel,
  type PapelNoPdi,
} from "./avisos-do-pdi";

interface PdiDoAviso {
  id: string;
  empresaId: string;
  titulo: string | null;
  colaboradorId: string;
  gestorResponsavelId: string | null;
}

/** Quem recebe e com que nome (o RH recebe sem nome). */
interface Alvo {
  email: string;
  primeiroNome: string | null;
  papel: PapelNoPdi;
}

/** Intervalo do agendador (padrão 15 min; `0` desliga; teste: desligado). */
export function intervaloDosLembretesDoPdi(
  ambiente: Readonly<Record<string, string | undefined>>,
): number {
  const bruto = ambiente.PDI_LEMBRETES_INTERVALO_MS;
  if (bruto !== undefined && /^\d+$/.test(bruto)) return Number(bruto);
  return ambiente.NODE_ENV === "test" ? 0 : 15 * 60 * 1000;
}

/**
 * T226 — D9: os e-mails do PDI pela fila da T221 — o lembrete automático
 * (2 dias antes de cada conversa prevista; ao RH, a conversa sem registro 7
 * dias depois), a ativação, a conferência de entregável e a remarcação.
 * O lembrete gravado (`pdi_lembrete`) é refeito quando a agenda muda; o
 * pedido "único" da fila (origem + conversa + tipo + data) impede o e-mail
 * repetido. Falha no aviso nunca derruba a ação do PDI.
 */
@Injectable()
export class PdiAvisosService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("PdiAvisos");
  private timer: ReturnType<typeof setInterval> | null = null;
  private rodando = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly fila: FilaDeEmail,
  ) {}

  onModuleInit(): void {
    const ms = intervaloDosLembretesDoPdi(process.env);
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
      await this.processarLembretes();
    } catch (e) {
      this.logger.error(`Falha nos lembretes do PDI: ${(e as Error).name}`);
    } finally {
      this.rodando = false;
    }
  }

  private async carregar(pdiId: string): Promise<PdiDoAviso | null> {
    return this.prisma.pdi.findUnique({
      where: { id: pdiId },
      select: {
        id: true,
        empresaId: true,
        titulo: true,
        colaboradorId: true,
        gestorResponsavelId: true,
      },
    });
  }

  /** Os alvos pelos papéis pedidos (sem e-mail fica de fora). */
  private async alvos(
    pdi: PdiDoAviso,
    papeis: readonly PapelNoPdi[],
  ): Promise<{ alvos: Alvo[]; pessoa: string; empresa: string }> {
    const [doColaborador, doGestor, empresa, pessoa, rh] = await Promise.all([
      destinatariosDosColaboradores(this.prisma, pdi.empresaId, [
        pdi.colaboradorId,
      ]),
      // Revisão: o gestor desligado não recebe.
      pdi.gestorResponsavelId
        ? destinatariosDosColaboradores(
            this.prisma,
            pdi.empresaId,
            [pdi.gestorResponsavelId],
            { comVinculoAtivo: true },
          )
        : Promise.resolve(new Map<string, Destinatario>()),
      this.prisma.empresa.findUnique({
        where: { id: pdi.empresaId },
        select: { nome: true },
      }),
      this.prisma.colaborador.findUnique({
        where: { id: pdi.colaboradorId },
        select: { nome: true },
      }),
      papeis.includes("rh")
        ? emailsDoRhDaEmpresa(this.prisma, pdi.empresaId)
        : Promise.resolve([] as string[]),
    ]);
    const alvos: Alvo[] = [];
    const de = (id: string | null, papel: PapelNoPdi) => {
      const d = !id
        ? undefined
        : papel === "gestor"
          ? doGestor.get(id)
          : doColaborador.get(id);
      if (d)
        alvos.push({
          email: d.email,
          primeiroNome: primeiroNome(d.nome),
          papel,
        });
    };
    if (papeis.includes("colaborador")) de(pdi.colaboradorId, "colaborador");
    if (papeis.includes("gestor")) de(pdi.gestorResponsavelId, "gestor");
    for (const email of rh) {
      alvos.push({ email, primeiroNome: null, papel: "rh" });
    }
    // Um e-mail por endereço (o gestor pode ser também do RH).
    const vistos = new Set<string>();
    return {
      alvos: alvos.filter((a) => {
        const k = a.email.trim().toLowerCase();
        if (vistos.has(k)) return false;
        vistos.add(k);
        return true;
      }),
      pessoa: pessoa?.nome ?? "a pessoa",
      empresa: empresa?.nome ?? "Evolli",
    };
  }

  private async enviar(
    pdi: PdiDoAviso,
    papeis: readonly PapelNoPdi[],
    origem: string,
    origemId: string,
    categoria: "aviso" | "lembrete",
    assunto: string,
    montar: (b: {
      empresa: string;
      primeiroNome: string | null;
      papel: PapelNoPdi;
      titulo: string;
      pessoa: string;
    }) => EmailMontado,
  ): Promise<number> {
    const { alvos, pessoa, empresa } = await this.alvos(pdi, papeis);
    const titulo = pdi.titulo?.trim() || "Plano de desenvolvimento";
    let n = 0;
    for (const a of alvos) {
      const r = await this.fila.enfileirar({
        categoria,
        destinatario: a.email,
        empresaId: pdi.empresaId,
        assunto,
        conteudo: montar({
          empresa,
          primeiroNome: a.primeiroNome,
          papel: a.papel,
          titulo,
          pessoa,
        }),
        origem,
        origemId,
        unico: true,
      });
      if (r) n += 1;
    }
    return n;
  }

  private async semFalhar(
    o: string,
    f: () => Promise<number>,
  ): Promise<number> {
    try {
      return await f();
    } catch (erro) {
      this.logger.warn(
        `Aviso do PDI (${o}) não entrou na fila: ${(erro as Error).name}.`,
      );
      return 0;
    }
  }

  /** D9 — o PDI começou: colaborador e gestor responsável. */
  async aoAtivar(pdiId: string): Promise<number> {
    return this.semFalhar("ativacao", async () => {
      const pdi = await this.carregar(pdiId);
      if (!pdi) return 0;
      const titulo = pdi.titulo?.trim() || "Plano de desenvolvimento";
      return this.enviar(
        pdi,
        ["colaborador", "gestor"],
        "pdi_ativado",
        pdi.id,
        "aviso",
        assuntoDaAtivacao(titulo),
        montarAvisoDeAtivacao,
      );
    });
  }

  /** D9 — entregável conferido (concluído ou ajuste pedido): colaborador. */
  async aoConferir(
    pdiId: string,
    entregavel: { id: string; titulo: string },
    conferencia: ConferenciaDoEntregavel,
    eventoId: string,
  ): Promise<number> {
    return this.semFalhar("conferencia", async () => {
      const pdi = await this.carregar(pdiId);
      if (!pdi) return 0;
      return this.enviar(
        pdi,
        ["colaborador"],
        "pdi_entregavel",
        eventoId,
        "aviso",
        assuntoDaConferencia(conferencia),
        (b) =>
          montarAvisoDeConferencia({
            ...b,
            entregavel: entregavel.titulo,
            conferencia,
          }),
      );
    });
  }

  /** D9 — conversa prevista remarcada: colaborador e gestor. */
  async aoRemarcar(
    pdiId: string,
    conversaId: string,
    de: string | null,
    para: string,
  ): Promise<number> {
    if (de === para) return 0;
    return this.semFalhar("remarcacao", async () => {
      const pdi = await this.carregar(pdiId);
      if (!pdi) return 0;
      const titulo = pdi.titulo?.trim() || "Plano de desenvolvimento";
      return this.enviar(
        pdi,
        ["colaborador", "gestor"],
        "pdi_remarcado",
        `${conversaId}:${para}`,
        "aviso",
        assuntoDaRemarcacao(titulo),
        (b) => montarAvisoDeRemarcacao({ ...b, de, para }),
      );
    });
  }

  /**
   * D9 — uma rodada dos lembretes gravados: o que venceu sai pela fila (uma
   * vez por conversa, tipo e data), o que perdeu o sentido é descartado.
   */
  async processarLembretes(
    agora: Date = new Date(),
  ): Promise<{ enviados: number; descartados: number }> {
    const hoje = hojeEmSaoPaulo(agora);
    const linhas = await this.prisma.pdiLembrete.findMany({
      where: {
        situacao: "aguardando_email",
        data: { lte: new Date(`${hoje}T00:00:00Z`) },
        pdi: { estado: "em_andamento", arquivadoEm: null },
      },
      select: {
        id: true,
        tipo: true,
        data: true,
        destinatarios: true,
        pdiId: true,
        conversa: {
          select: { id: true, dataPrevista: true, realizadaEm: true },
        },
      },
      take: 500,
    });
    const r = { enviados: 0, descartados: 0 };
    for (const l of linhas) {
      const dataPrevista = l.conversa.dataPrevista
        ? diaDe(l.conversa.dataPrevista)
        : null;
      const decisao = lembreteDevido(
        { tipo: l.tipo, data: diaDe(l.data) },
        { dataPrevista, realizada: l.conversa.realizadaEm !== null },
        hoje,
      );
      if (decisao === "aguardar") continue;
      if (decisao === "descartar") {
        await this.prisma.pdiLembrete.updateMany({
          where: { id: l.id, situacao: "aguardando_email" },
          data: { situacao: "descartado" },
        });
        r.descartados += 1;
        continue;
      }
      const reservado = await this.prisma.pdiLembrete.updateMany({
        where: { id: l.id, situacao: "aguardando_email" },
        data: { situacao: "enviado" },
      });
      if (reservado.count === 0) continue;
      const pdi = await this.carregar(l.pdiId);
      if (!pdi || dataPrevista === null) continue;
      const titulo = pdi.titulo?.trim() || "Plano de desenvolvimento";
      const papeis = l.destinatarios.filter(
        (d): d is PapelNoPdi =>
          d === "colaborador" || d === "gestor" || d === "rh",
      );
      const n = await this.semFalhar("lembrete", () =>
        this.enviar(
          pdi,
          papeis,
          "pdi_lembrete_auto",
          `${l.conversa.id}:${l.tipo}:${dataPrevista}`,
          "lembrete",
          assuntoDoLembreteAutomatico(l.tipo, titulo),
          (b) => montarLembreteAutomatico({ ...b, tipo: l.tipo, dataPrevista }),
        ),
      );
      if (n === 0) {
        // Revisão: nada entrou na fila (falha ou sem destinatário) — o
        // lembrete volta para a espera e é tentado de novo na próxima
        // rodada; o pedido "único" da fila impede o e-mail repetido.
        await this.prisma.pdiLembrete.updateMany({
          where: { id: l.id, situacao: "enviado" },
          data: { situacao: "aguardando_email" },
        });
        continue;
      }
      r.enviados += n;
    }
    return r;
  }
}
