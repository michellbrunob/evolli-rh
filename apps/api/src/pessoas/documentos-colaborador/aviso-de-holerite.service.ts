import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import { primeiroNome } from "../../email/destinatarios";
import { FilaDeEmail } from "../../email/fila-de-email.service";
import { ligacaoVigente } from "../../portal/portal.guard";
import { hojeEmSaoPaulo } from "../ausencias/calculo-ausencias";
import {
  deveAvisarHolerite,
  emailDoHolerite,
  emailDoHoleritePublicado,
  INTERVALO_DO_LEMBRETE_MS,
  ORIGEM_DO_AVISO_DE_HOLERITE,
  ORIGEM_DO_HOLERITE_PUBLICADO,
  ORIGEM_DO_LEMBRETE_DE_HOLERITE,
} from "./aviso-de-holerite";

/**
 * T235 — R-08..R-11: põe na fila o aviso de holerite disponível. Vai ao
 * e-mail da conta do Portal (vigente e ativa) do colaborador: sem conta, o
 * link não abre nada e nada sai. Pedido único por holerite e destinatário.
 * Roda depois da gravação; qualquer falha vira só um log com ids.
 */
@Injectable()
export class AvisoDeHoleriteService {
  private readonly logger = new Logger("AvisoDeHolerite");

  constructor(
    private readonly prisma: PrismaService,
    private readonly fila: FilaDeEmail,
  ) {}

  async avisar(documentoId: string): Promise<number> {
    try {
      const doc = await this.prisma.documentoColaborador.findUnique({
        where: { id: documentoId },
        select: {
          empresaId: true,
          colaboradorId: true,
          categoria: true,
          competencia: true,
          removidoEm: true,
          empresa: { select: { nome: true } },
          colaborador: { select: { nome: true } },
          versoes: {
            orderBy: { numero: "asc" },
            take: 1,
            select: { numero: true, estado: true },
          },
        },
      });
      const v = doc?.versoes[0];
      if (
        !doc ||
        !v ||
        doc.removidoEm ||
        !doc.competencia ||
        !deveAvisarHolerite({ categoria: doc.categoria, ...v })
      ) {
        return 0;
      }
      const destinos = await this.destinos(doc.empresaId, doc.colaboradorId);
      const { assunto, conteudo } = emailDoHolerite({
        primeiroNome: primeiroNome(doc.colaborador.nome),
        empresa: doc.empresa.nome,
        competencia: doc.competencia,
      });
      let n = 0;
      for (const destinatario of destinos) {
        const r = await this.fila.enfileirar({
          categoria: "aviso",
          destinatario,
          assunto,
          conteudo,
          empresaId: doc.empresaId,
          origem: ORIGEM_DO_AVISO_DE_HOLERITE,
          origemId: documentoId,
          unico: true,
        });
        if (r) n += 1;
      }
      return n;
    } catch {
      this.logger.warn(`Aviso do holerite ${documentoId} não entrou na fila.`);
      return 0;
    }
  }

  /** Os e-mails das contas do Portal vigentes e ativas da pessoa. */
  private async destinos(
    empresaId: string,
    colaboradorId: string,
  ): Promise<string[]> {
    const contas = await this.prisma.accessUserColaborador.findMany({
      where: {
        empresaId,
        colaboradorId,
        ...ligacaoVigente(hojeEmSaoPaulo()),
        user: { role: "colaborador", status: "active", companyId: empresaId },
      },
      select: { user: { select: { email: true } } },
    });
    return [...new Set(contas.map((c) => c.user.email.trim().toLowerCase()))];
  }

  /** T258 — a Folha publicou: avisa quem tem acesso, uma vez por holerite. */
  avisarPublicacao(
    holeriteId: string,
    p: { readonly trocado: boolean; readonly motivo: string | null },
  ): Promise<number> {
    return this.daFolha(holeriteId, p.trocado ? "trocado" : "novo", p.motivo);
  }

  /** T258 — lembra quem não abriu; no máximo um lembrete por dia. */
  lembrar(holeriteId: string): Promise<number> {
    return this.daFolha(holeriteId, "lembrete", null);
  }

  private async daFolha(
    holeriteId: string,
    momento: "novo" | "trocado" | "lembrete",
    motivo: string | null,
  ): Promise<number> {
    try {
      const h = await this.prisma.holerite.findFirst({
        where: {
          id: holeriteId,
          situacao: "no_portal",
          colaboradorId: { not: null },
        },
        select: {
          empresaId: true,
          colaboradorId: true,
          competencia: true,
          tipo: true,
          pedirConfirmacao: true,
          empresa: { select: { nome: true } },
          colaborador: { select: { nome: true } },
        },
      });
      if (!h?.colaboradorId || !h.colaborador) return 0;
      const lembrete = momento === "lembrete";
      const origem = lembrete
        ? ORIGEM_DO_LEMBRETE_DE_HOLERITE
        : ORIGEM_DO_HOLERITE_PUBLICADO;
      const { assunto, conteudo } = emailDoHoleritePublicado({
        primeiroNome: primeiroNome(h.colaborador.nome),
        empresa: h.empresa.nome,
        competencia: h.competencia,
        tipo: h.tipo,
        momento,
        motivo,
        pedeConfirmacao: h.pedirConfirmacao,
      });
      let n = 0;
      for (const destinatario of await this.destinos(
        h.empresaId,
        h.colaboradorId,
      )) {
        if (
          lembrete &&
          (await this.prisma.emailEnvio.count({
            where: {
              origem,
              origemId: holeriteId,
              destinatario,
              criadoEm: { gt: new Date(Date.now() - INTERVALO_DO_LEMBRETE_MS) },
            },
          })) > 0
        )
          continue;
        const r = await this.fila.enfileirar({
          categoria: "aviso",
          destinatario,
          assunto,
          conteudo,
          empresaId: h.empresaId,
          origem,
          origemId: holeriteId,
          unico: !lembrete,
        });
        if (r && r.situacao !== "bloqueado_teste") n += 1;
      }
      return n;
    } catch {
      this.logger.warn(`Aviso do holerite ${holeriteId} não entrou na fila.`);
      return 0;
    }
  }
}
