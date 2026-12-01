import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { RecusaDeNegocioException } from "../common/erros/recusa-por-campo";
import { PrismaService } from "../database/prisma.service";
import { destinatariosDosColaboradores } from "../email/destinatarios";
import { FilaDeEmail } from "../email/fila-de-email.service";
import { montarEmail } from "../email/modelo-email";
import type { PessoasAuditContext } from "../pessoas/pessoas.types";
import {
  conteudoDoAviso,
  NotificadorPorEmail,
} from "./modelos/notificador-de-pesquisas";
import { ativosDaEmpresa } from "./pessoas-da-pesquisa";
import { statusEfetivo } from "./regras-pesquisa";

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Modelos com envio próprio, automático (onboarding e avaliação). */
const COM_AUTOMACAO = new Set(["onboarding", "avaliacao90", "avaliacao180"]);

export interface ResultadoDoEnvio {
  enfileirados: number;
  semEmail: number;
  bloqueados: number;
}

/**
 * T221 — o e-mail nas pesquisas fora da automação:
 * - R-09: convite e lembrete das pesquisas comuns, pelo RH e DP;
 * - R-07: "Enviar teste para mim" do onboarding;
 * - D5: o clique no link do convite (página pública, sem sessão).
 */
@Injectable()
export class EmailDasPesquisasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fila: FilaDeEmail,
    private readonly notificador: NotificadorPorEmail,
  ) {}

  private empresa(ctx: PessoasAuditContext): string {
    const papel = ctx.actor.role;
    if (
      (papel !== "rh" && papel !== "dp" && papel !== "master_tecnico") ||
      ctx.actor.companyId === null
    ) {
      throw new ForbiddenException();
    }
    return ctx.actor.companyId;
  }

  async enviarConvites(
    pesquisaId: string,
    tipo: "convite" | "lembrete",
    ctx: PessoasAuditContext,
  ): Promise<ResultadoDoEnvio> {
    const empresaId = this.empresa(ctx);
    const p = await this.prisma.pesquisa.findFirst({
      where: { id: pesquisaId, empresaId, excluidaEm: null },
      select: {
        id: true,
        nome: true,
        token: true,
        modelo: true,
        status: true,
        encerraEm: true,
        publicadaEm: true,
        identificacao: true,
        empresa: { select: { nome: true } },
      },
    });
    if (!p) throw new NotFoundException();
    if (
      COM_AUTOMACAO.has(p.modelo) ||
      !p.publicadaEm ||
      statusEfetivo(p.status, p.encerraEm, new Date()) !== "ativa"
    ) {
      throw new ConflictException();
    }
    // A anônima não tem participantes: vai para quem está ativo na empresa.
    // Nas demais, o convite vai a todos os participantes e o lembrete só a
    // quem ainda não respondeu.
    let ids: string[];
    if (p.identificacao === "anonima") {
      ids = await ativosDaEmpresa(this.prisma, empresaId);
    } else {
      const linhas = await this.prisma.pesquisaParticipante.findMany({
        where: {
          pesquisaId,
          ...(tipo === "lembrete" ? { respondeuEm: null } : {}),
        },
        select: { colaboradorId: true },
      });
      ids = linhas.map((x) => x.colaboradorId);
    }
    const destinos = await destinatariosDosColaboradores(
      this.prisma,
      empresaId,
      ids,
    );
    const prazo = p.encerraEm
      ? `Ela fica aberta até ${p.encerraEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`
      : null;
    const r: ResultadoDoEnvio = {
      enfileirados: 0,
      semEmail: ids.length - destinos.size,
      bloqueados: 0,
    };
    for (const pessoa of destinos.values()) {
      const { assunto, conteudo } = conteudoDoAviso({
        tipo,
        empresa: p.empresa.nome,
        pesquisa: p.nome,
        pessoa: pessoa.nome,
        prazo,
        caminho: `#/p/${p.token}`,
      });
      const e = await this.fila.enfileirar({
        categoria: tipo,
        destinatario: pessoa.email,
        empresaId,
        assunto,
        conteudo: montarEmail(conteudo),
      });
      if (!e) r.semEmail += 1;
      else if (e.situacao === "bloqueado_teste") r.bloqueados += 1;
      else r.enfileirados += 1;
    }
    return r;
  }

  async testeDoOnboarding(
    texto: {
      assunto?: unknown;
      titulo?: unknown;
      mensagem?: unknown;
      nome?: unknown;
      modelo?: unknown;
      corPrincipal?: unknown;
      corFundo?: unknown;
    },
    ctx: PessoasAuditContext,
  ): Promise<{ situacao: string }> {
    const empresaId = this.empresa(ctx);
    const s = (v: unknown, max: number) =>
      typeof v === "string" ? v.slice(0, max) : null;
    const r = await this.notificador.testeDoOnboarding(
      {
        assunto: s(texto.assunto, 80),
        titulo: s(texto.titulo, 60),
        mensagem: s(texto.mensagem, 600),
        nome: s(texto.nome, 120),
        modelo: s(texto.modelo, 20),
        corPrincipal: s(texto.corPrincipal, 7),
        corFundo: s(texto.corFundo, 7),
      },
      {
        email: ctx.actor.email,
        nome: ctx.actor.nomeExibicao ?? ctx.actor.email.split("@")[0]!,
        empresaId,
      },
    );
    if (!r) throw new RecusaDeNegocioException("sem_email_no_cadastro");
    return { situacao: r.situacao };
  }

  /** D5 — o primeiro clique no link do convite (silencioso: sempre 204). */
  async clique(token: string, convite: unknown): Promise<void> {
    if (
      !TOKEN.test(token) ||
      typeof convite !== "string" ||
      !UUID.test(convite)
    ) {
      return;
    }
    await this.prisma.pesquisaEnvio.updateMany({
      where: { id: convite, clicadoEm: null, pesquisa: { token } },
      data: { clicadoEm: new Date() },
    });
  }
}
