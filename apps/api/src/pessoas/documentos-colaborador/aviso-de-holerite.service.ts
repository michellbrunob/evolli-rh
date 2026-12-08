import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service";
import { primeiroNome } from "../../email/destinatarios";
import { FilaDeEmail } from "../../email/fila-de-email.service";
import { ligacaoVigente } from "../../portal/portal.guard";
import { hojeEmSaoPaulo } from "../ausencias/calculo-ausencias";
import {
  deveAvisarHolerite,
  emailDoHolerite,
  ORIGEM_DO_AVISO_DE_HOLERITE,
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
      const contas = await this.prisma.accessUserColaborador.findMany({
        where: {
          empresaId: doc.empresaId,
          colaboradorId: doc.colaboradorId,
          ...ligacaoVigente(hojeEmSaoPaulo()),
          user: {
            role: "colaborador",
            status: "active",
            companyId: doc.empresaId,
          },
        },
        select: { user: { select: { email: true } } },
      });
      const destinos = [
        ...new Set(contas.map((c) => c.user.email.trim().toLowerCase())),
      ];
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
}
