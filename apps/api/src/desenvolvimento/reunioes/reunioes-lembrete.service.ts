import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import {
  CamposRecusadosException,
  type ErroDeCampo,
} from "../../common/erros/recusa-por-campo";
import { PessoasAuditoriaService } from "../../pessoas/pessoas-auditoria.service";
import type { PessoasAuditContext } from "../../pessoas/pessoas.types";
import { ConfiguracaoEmailService } from "../../email/configuracao-email.service";
import { FilaDeEmail } from "../../email/fila-de-email.service";
import {
  destinatariosDosColaboradores,
  primeiroNome,
} from "../../email/destinatarios";
import { montarEmail, type EmailMontado } from "../../email/modelo-email";
import {
  hojeEmSaoPaulo,
  somarDias,
  type Dia,
} from "../../pessoas/ausencias/calculo-ausencias";
import {
  coberturaEmDias,
  situacaoDaPessoa,
  situacaoDoGestor,
  type SituacaoDe1a1,
} from "./regras-reunioes";
import {
  dataPorExtenso,
  ReunioesService,
  type AcessoAs1a1,
  type LinhaDaPessoa,
} from "./reunioes.service";
import type { CriarLembreteDto } from "./reunioes.dto";
import { lotacoesVigentes } from "../../pesquisas/pessoas-da-pesquisa";

const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;

export interface GestorComTime {
  id: string;
  nome: string;
  time: number;
  emDia: number;
  cobertura: number;
  situacao: SituacaoDe1a1;
  temEmail: boolean;
  /** Revisão T222 (item 14): o departamento do gestor (filtro). */
  departamento: { id: string; nome: string } | null;
  /** A 1:1 mais recente do time. */
  ultima: Dia | null;
  /** O último lembrete que este gestor recebeu (instante ISO). */
  ultimoLembrete: string | null;
}

/** R-28/R-29 — os gestores (do cadastro) e a situação de cada time. */
export function gestoresDasLinhas(
  linhas: readonly LinhaDaPessoa[],
  hoje: Dia,
): Omit<
  GestorComTime,
  "temEmail" | "departamento" | "ultima" | "ultimoLembrete"
>[] {
  const porGestor = new Map<
    string,
    { nome: string; ultimas: (Dia | null)[] }
  >();
  for (const l of linhas) {
    if (!l.gestor) continue;
    const g = porGestor.get(l.gestor.id) ?? {
      nome: l.gestor.nome,
      ultimas: [],
    };
    g.ultimas.push(l.ultima);
    porGestor.set(l.gestor.id, g);
  }
  return [...porGestor.entries()]
    .map(([id, g]) => ({
      id,
      nome: g.nome,
      time: g.ultimas.length,
      emDia: g.ultimas.filter((u) => situacaoDaPessoa(u, hoje) === "em_dia")
        .length,
      cobertura: coberturaEmDias(g.ultimas, hoje),
      situacao: situacaoDoGestor(g.ultimas, hoje),
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export interface ConteudoDoLembrete {
  empresa: string;
  gestor: string;
  time: number;
  semEmDia: readonly string[];
  prazo: Dia;
  /** Lembrete de pessoas específicas (não do time todo). */
  pessoas?: readonly string[];
}

/** R-31 — o e-mail do lembrete: cada gestor vê só o próprio time. */
export function emailDoLembrete(c: ConteudoDoLembrete): {
  assunto: string;
  conteudo: EmailMontado;
} {
  if (c.pessoas && c.pessoas.length > 0) {
    const quem = c.pessoas.join(", ");
    return {
      assunto: `Lembrete: conversa 1:1 com ${quem}`,
      conteudo: montarEmail({
        empresa: c.empresa,
        titulo: "Hora de uma conversa 1:1",
        paragrafos: [
          `Olá, ${primeiroNome(c.gestor)}.`,
          `Combine uma conversa 1:1 com ${quem} e registre no Evolli até ${dataPorExtenso(c.prazo)}.`,
        ],
        acao: { rotulo: "Registrar 1:1", caminho: "#/desenvolvimento/1a1" },
      }),
    };
  }
  const pessoas = c.time === 1 ? "1 pessoa" : `${c.time} pessoas`;
  const pendentes =
    c.semEmDia.length === 0
      ? "Todo o time teve conversa 1:1 nos últimos 30 dias. Continue assim."
      : `${c.semEmDia.length === 1 ? "Ainda está" : "Ainda estão"} sem conversa 1:1 nos últimos 30 dias: ${c.semEmDia.join(", ")}.`;
  return {
    assunto: "Lembrete: conversas 1:1 com o seu time",
    conteudo: montarEmail({
      empresa: c.empresa,
      titulo: "Hora das conversas 1:1",
      paragrafos: [
        `Olá, ${primeiroNome(c.gestor)}.`,
        `Seu time tem ${pessoas}. ${pendentes}`,
        `Registre as conversas no Evolli até ${dataPorExtenso(c.prazo)}.`,
      ],
      acao: { rotulo: "Registrar 1:1", caminho: "#/desenvolvimento/1a1" },
    }),
  };
}

export interface ResultadoDoLembrete1a1 {
  id: string;
  situacao: string;
  enfileirados: number;
  semEmail: number;
  bloqueados: number;
}

/**
 * T222 — R-28..R-31 e D5: o lembrete aos gestores. Só RH e DP (e o master).
 * Enviar agora ou agendar; prazo de 1 a 4 semanas; com reenvio, no fim do
 * prazo sai de novo para quem ainda não está em dia. O agendador roda a
 * cada `LEMBRETE_1A1_INTERVALO_MS` (padrão 15 min; 0 nos testes).
 */
@Injectable()
export class ReunioesLembreteService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("Lembrete1a1");
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly reunioes: ReunioesService,
    private readonly fila: FilaDeEmail,
    private readonly configuracaoEmail: ConfiguracaoEmailService,
    private readonly auditoria: PessoasAuditoriaService,
  ) {}

  onModuleInit(): void {
    const bruto = process.env.LEMBRETE_1A1_INTERVALO_MS;
    const ms =
      bruto !== undefined && /^\d+$/.test(bruto)
        ? Number(bruto)
        : process.env.NODE_ENV === "test"
          ? 0
          : 15 * 60_000;
    if (ms === 0) return;
    this.timer = setInterval(() => void this.processarSemFalhar(), ms);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async processarSemFalhar() {
    try {
      await this.processar();
    } catch (e) {
      this.logger.error(`Falha no agendador: ${(e as Error).name}`);
    }
  }

  private async acessoDoRh(ctx: PessoasAuditContext): Promise<AcessoAs1a1> {
    const a = await this.reunioes.acesso(ctx);
    if (!a.permissoes.lembrar) throw new ForbiddenException();
    return a;
  }

  private async configurado(): Promise<boolean> {
    try {
      return (await this.configuracaoEmail.efetiva()).configurado;
    } catch {
      return false;
    }
  }

  /** R-28 — os gestores com time, a situação e quem tem e-mail. */
  async gestores(ctx: PessoasAuditContext) {
    const acesso = await this.acessoDoRh(ctx);
    const hoje = hojeEmSaoPaulo();
    const linhas = await this.reunioes.linhas(acesso, true);
    const base = gestoresDasLinhas(linhas, hoje);
    const ids = base.map((g) => g.id);
    const inicioDoMes = new Date(`${hoje.slice(0, 8)}01T03:00:00.000Z`);
    const [emails, lotacoes, lembretes, noMes] = await Promise.all([
      destinatariosDosColaboradores(this.prisma, acesso.empresaId, ids),
      lotacoesVigentes(this.prisma, acesso.empresaId, ids),
      this.prisma.lembrete1a1.findMany({
        where: {
          empresaId: acesso.empresaId,
          gestorIds: { hasSome: ids.length > 0 ? ids : ["-"] },
          enviadoEm: { not: null },
        },
        select: { gestorIds: true, enviadoEm: true, reenviadoEm: true },
      }),
      this.prisma.lembrete1a1.count({
        where: {
          empresaId: acesso.empresaId,
          criadoEm: { gte: inicioDoMes },
          situacao: { not: "cancelado" },
        },
      }),
    ]);
    const ultimoLembrete = new Map<string, string>();
    for (const l of lembretes) {
      const quando = (l.reenviadoEm ?? l.enviadoEm)!.toISOString();
      for (const g of l.gestorIds) {
        const atual = ultimoLembrete.get(g);
        if (!atual || atual < quando) ultimoLembrete.set(g, quando);
      }
    }
    const itens: GestorComTime[] = base.map((g) => {
      const doTime = linhas
        .filter((l) => l.gestor?.id === g.id && l.ultima !== null)
        .map((l) => l.ultima!);
      return {
        ...g,
        temEmail: emails.has(g.id),
        departamento: lotacoes.get(g.id)?.departamento ?? null,
        ultima: doTime.length ? doTime.sort().at(-1)! : null,
        ultimoLembrete: ultimoLembrete.get(g.id) ?? null,
      };
    });
    const pessoas = itens.reduce((s, g) => s + g.time, 0);
    const emDia = itens.reduce((s, g) => s + g.emDia, 0);
    return {
      itens,
      indicadores: {
        gestores: itens.length,
        // Revisão T222 (item 14): "com 1:1 em 30 dias" sobre todos os times.
        cobertura: pessoas > 0 ? Math.round((emDia / pessoas) * 100) : 0,
        lembretesNoMes: noMes,
        atencao: itens.filter((g) => g.situacao !== "em_dia").length,
      },
      emailDisponivel: await this.configurado(),
    };
  }

  /** R-31 — a prévia (sem dado real: um time de exemplo). */
  async previa(prazoSemanas: number, ctx: PessoasAuditContext) {
    const acesso = await this.acessoDoRh(ctx);
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: acesso.empresaId },
      select: { nome: true },
    });
    const e = emailDoLembrete({
      empresa: empresa?.nome ?? "Evolli",
      gestor: "Gestor de exemplo",
      time: 5,
      semEmDia: ["Pessoa A", "Pessoa B"],
      prazo: somarDias(hojeEmSaoPaulo(), prazoSemanas * 7),
    });
    return {
      assunto: e.assunto,
      // A prévia não tem destino: o marcador do endereço vira "#".
      html: e.conteudo.html.split("{{EVOLLI_URL}}/").join(""),
      texto: e.conteudo.texto.split("{{EVOLLI_URL}}/").join(""),
    };
  }

  /** R-31 — "enviar teste para mim": a prévia para o e-mail da conta. */
  async teste(prazoSemanas: number, ctx: PessoasAuditContext) {
    const acesso = await this.acessoDoRh(ctx);
    if (!(await this.configurado())) throw new ConflictException();
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: acesso.empresaId },
      select: { nome: true },
    });
    const e = emailDoLembrete({
      empresa: empresa?.nome ?? "Evolli",
      gestor: "Gestor de exemplo",
      time: 5,
      semEmDia: ["Pessoa A", "Pessoa B"],
      prazo: somarDias(hojeEmSaoPaulo(), prazoSemanas * 7),
    });
    const r = await this.fila.enfileirar({
      categoria: "aviso",
      destinatario: ctx.actor.email,
      empresaId: acesso.empresaId,
      assunto: `[Teste] ${e.assunto}`,
      conteudo: e.conteudo,
    });
    return { situacao: r?.situacao ?? "sem_email" };
  }

  async criar(dto: CriarLembreteDto, ctx: PessoasAuditContext) {
    const acesso = await this.acessoDoRh(ctx);
    const agora = new Date();
    const erros: ErroDeCampo[] = [];
    const ids = [...new Set(dto.gestorIds)];
    const linhas = await this.reunioes.linhas(acesso, true);
    const validos = new Set(
      gestoresDasLinhas(linhas, hojeEmSaoPaulo()).map((g) => g.id),
    );
    if (ids.length === 0)
      erros.push({ campo: "gestorIds", motivo: "obrigatorio" });
    else if (ids.some((id) => !validos.has(id)))
      erros.push({ campo: "gestorIds", motivo: "indisponivel" });
    const pessoas = [...new Set(dto.colaboradorIds ?? [])];
    if (pessoas.length > 0) {
      // Um gestor só, e as pessoas precisam ser do time dele.
      const doTime = new Set(
        linhas
          .filter((l) => ids.length === 1 && l.gestor?.id === ids[0])
          .map((l) => l.colaborador.id),
      );
      if (ids.length !== 1 || pessoas.some((p) => !doTime.has(p)))
        erros.push({ campo: "colaboradorId", motivo: "indisponivel" });
    }
    let enviarEm = agora;
    if (dto.quando === "agendar") {
      const quando = dto.enviarEm ? new Date(dto.enviarEm) : null;
      if (!quando || Number.isNaN(quando.getTime()))
        erros.push({ campo: "enviarEm", motivo: "obrigatorio" });
      else if (quando.getTime() <= agora.getTime())
        erros.push({ campo: "enviarEm", motivo: "invalido" });
      else enviarEm = quando;
    }
    if (erros.length > 0) throw new CamposRecusadosException(erros);
    if (!(await this.configurado())) throw new ConflictException();

    const criado = await this.prisma.$transaction(async (tx) => {
      const l = await tx.lembrete1a1.create({
        data: {
          empresaId: acesso.empresaId,
          gestorIds: ids,
          colaboradorIds: pessoas,
          prazoSemanas: dto.prazoSemanas,
          reenviar: dto.reenviar ?? true,
          enviarEm,
          criadoPorId: ctx.actor.id,
        },
        select: { id: true },
      });
      await this.auditoria.registrarMutacao(
        tx,
        ctx,
        "desenvolvimento_reuniao_lembrete_criado",
        "lembrete_1a1",
        l.id,
        acesso.empresaId,
      );
      return l;
    });
    if (dto.quando === "agora") {
      const r = await this.enviar(criado.id, false, agora);
      return { id: criado.id, situacao: "enviado", ...r };
    }
    return {
      id: criado.id,
      situacao: "agendado",
      enfileirados: 0,
      semEmail: 0,
      bloqueados: 0,
    };
  }

  /**
   * Envia o lembrete (ou o reenvio): cada gestor recebe só o próprio time.
   * No reenvio, quem já está em dia fica de fora.
   */
  private async enviar(id: string, reenvio: boolean, agora: Date) {
    const l = await this.prisma.lembrete1a1.findUniqueOrThrow({
      where: { id },
    });
    const acesso: AcessoAs1a1 = {
      empresaId: l.empresaId,
      papel: "rh",
      alcance: null,
      colaboradorDoAtor: null,
      permissoes: {
        registrar: false,
        alterar: false,
        notaPrivada: false,
        lembrar: true,
      },
    };
    const hoje = hojeEmSaoPaulo(agora);
    const linhas = await this.reunioes.linhas(acesso, true);
    const gestores = gestoresDasLinhas(linhas, hoje).filter(
      (g) =>
        l.gestorIds.includes(g.id) && (!reenvio || g.situacao !== "em_dia"),
    );
    const [emails, empresa] = await Promise.all([
      destinatariosDosColaboradores(
        this.prisma,
        l.empresaId,
        gestores.map((g) => g.id),
      ),
      this.prisma.empresa.findUnique({
        where: { id: l.empresaId },
        select: { nome: true },
      }),
    ]);
    const prazo = somarDias(hojeEmSaoPaulo(l.enviarEm), l.prazoSemanas * 7);
    const r = { enfileirados: 0, semEmail: 0, bloqueados: 0 };
    for (const g of gestores) {
      const destino = emails.get(g.id);
      if (!destino) {
        r.semEmail += 1;
        continue;
      }
      const semEmDia = linhas
        .filter((p) => p.gestor?.id === g.id && p.situacao !== "em_dia")
        .map((p) => p.colaborador.nome)
        .sort((a, b) => a.localeCompare(b, "pt-BR"));
      const daPessoa = linhas
        .filter((p) => l.colaboradorIds.includes(p.colaborador.id))
        .map((p) => p.colaborador.nome);
      const e = emailDoLembrete({
        empresa: empresa?.nome ?? "Evolli",
        gestor: destino.nome,
        time: g.time,
        semEmDia,
        prazo,
        ...(daPessoa.length > 0 ? { pessoas: daPessoa } : {}),
      });
      const f = await this.fila.enfileirar({
        categoria: "lembrete",
        destinatario: destino.email,
        empresaId: l.empresaId,
        assunto: e.assunto,
        conteudo: e.conteudo,
      });
      if (!f) r.semEmail += 1;
      else if (f.situacao === "bloqueado_teste") r.bloqueados += 1;
      else r.enfileirados += 1;
    }
    await this.prisma.lembrete1a1.update({
      where: { id },
      data: reenvio
        ? { situacao: "concluido", reenviadoEm: agora }
        : {
            situacao: l.reenviar ? "enviado" : "concluido",
            enviadoEm: agora,
          },
    });
    this.logger.log(
      `Lembrete ${id}: ${r.enfileirados} na fila, ${r.semEmail} sem e-mail.`,
    );
    return r;
  }

  /** D5 — o agendador: envios agendados vencidos e os reenvios do prazo. */
  async processar(agora: Date = new Date()) {
    let enviados = 0;
    let reenviados = 0;
    const agendados = await this.prisma.lembrete1a1.findMany({
      where: { situacao: "agendado", enviarEm: { lte: agora } },
      select: { id: true },
    });
    for (const a of agendados) {
      const ok = await this.prisma.lembrete1a1.updateMany({
        where: { id: a.id, situacao: "agendado" },
        data: { situacao: "enviando" },
      });
      if (ok.count === 0) continue;
      await this.enviar(a.id, false, agora);
      enviados += 1;
    }
    const pendentes = await this.prisma.lembrete1a1.findMany({
      where: { situacao: "enviado", reenviar: true, reenviadoEm: null },
      select: { id: true, enviadoEm: true, prazoSemanas: true },
    });
    for (const p of pendentes) {
      if (!p.enviadoEm) continue;
      if (p.enviadoEm.getTime() + p.prazoSemanas * SEMANA_MS > agora.getTime())
        continue;
      const ok = await this.prisma.lembrete1a1.updateMany({
        where: { id: p.id, situacao: "enviado" },
        data: { situacao: "reenviando" },
      });
      if (ok.count === 0) continue;
      await this.enviar(p.id, true, agora);
      reenviados += 1;
    }
    return { enviados, reenviados };
  }

  /** Os lembretes da empresa (agendados primeiro). */
  async listar(ctx: PessoasAuditContext) {
    const acesso = await this.acessoDoRh(ctx);
    const itens = await this.prisma.lembrete1a1.findMany({
      where: { empresaId: acesso.empresaId },
      orderBy: { criadoEm: "desc" },
      take: 20,
      select: {
        id: true,
        gestorIds: true,
        prazoSemanas: true,
        reenviar: true,
        enviarEm: true,
        situacao: true,
        enviadoEm: true,
        reenviadoEm: true,
      },
    });
    return {
      itens: itens.map((i) => ({
        id: i.id,
        gestores: i.gestorIds.length,
        prazoSemanas: i.prazoSemanas,
        reenviar: i.reenviar,
        enviarEm: i.enviarEm.toISOString(),
        situacao: i.situacao,
        enviadoEm: i.enviadoEm?.toISOString() ?? null,
        reenviadoEm: i.reenviadoEm?.toISOString() ?? null,
      })),
    };
  }

  /** Cancela um lembrete ainda agendado (ou o reenvio pendente). */
  async cancelar(id: string, ctx: PessoasAuditContext) {
    const acesso = await this.acessoDoRh(ctx);
    const r = await this.prisma.lembrete1a1.updateMany({
      where: {
        id,
        empresaId: acesso.empresaId,
        situacao: { in: ["agendado", "enviado"] },
      },
      data: { situacao: "cancelado" },
    });
    if (r.count === 0) throw new ConflictException();
  }
}
