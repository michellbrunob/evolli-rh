import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import {
  destinatariosDosColaboradores,
  primeiroNome,
} from "../email/destinatarios";
import { FilaDeEmail } from "../email/fila-de-email.service";
import {
  assuntoDaDecisao,
  assuntoDoAvisoAoRh,
  montarAvisoAoRh,
  montarAvisoDaDecisao,
  type AssuntoDoAvisoAPessoa,
  type AssuntoDoAvisoAoRh,
} from "./avisos-do-portal";

type Leitor = Pick<Prisma.TransactionClient, "accessUser">;

/** Papéis que decidem os pedidos do Portal (os mesmos do RBAC). */
export const PAPEIS_QUE_DECIDEM = ["rh", "dp"] as const;

/**
 * T224 — quem recebe o aviso de pedido novo: as contas `rh` e `dp` ativas
 * com acesso à empresa (a empresa da própria conta ou uma concessão
 * vigente). O endereço só sai daqui para a fila, nunca para log.
 */
export async function emailsDoRhDaEmpresa(
  db: Leitor,
  empresaId: string,
): Promise<string[]> {
  const contas = await db.accessUser.findMany({
    where: {
      role: { in: [...PAPEIS_QUE_DECIDEM] },
      status: "active",
      OR: [
        { companyId: empresaId },
        {
          empresasAutorizadas: {
            some: { empresaId, revogadoEm: null },
          },
        },
      ],
    },
    select: { email: true },
    orderBy: { email: "asc" },
    take: 50,
  });
  return [...new Set(contas.map((c) => c.email.trim().toLowerCase()))];
}

/**
 * T224 — os avisos por e-mail do Portal (categoria "aviso", pela fila da
 * T221: cota de 24 h, lista permitida fora da produção e novas tentativas).
 * Nunca derrubam a operação: qualquer falha vira só um log com ids.
 */
@Injectable()
export class PortalAvisosService {
  private readonly logger = new Logger("PortalAvisos");

  constructor(
    private readonly prisma: PrismaService,
    private readonly fila: FilaDeEmail,
  ) {}

  private async nomeDaEmpresa(empresaId: string): Promise<string> {
    const e = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { nome: true },
    });
    return e?.nome ?? "sua empresa";
  }

  /** Pedido novo pelo Portal: avisa o RH/DP da empresa. */
  async avisarRh(
    empresaId: string,
    assunto: AssuntoDoAvisoAoRh,
    origemId: string,
  ): Promise<number> {
    try {
      const [destinos, empresa] = await Promise.all([
        emailsDoRhDaEmpresa(this.prisma, empresaId),
        this.nomeDaEmpresa(empresaId),
      ]);
      const conteudo = montarAvisoAoRh(empresa, assunto);
      let n = 0;
      for (const destinatario of destinos) {
        const r = await this.fila.enfileirar({
          categoria: "aviso",
          destinatario,
          assunto: assuntoDoAvisoAoRh(assunto),
          conteudo,
          empresaId,
          origem: "portal_aviso_rh",
          origemId,
        });
        if (r) n += 1;
      }
      return n;
    } catch (erro) {
      this.logger.warn(
        `Aviso ao RH do pedido ${origemId} não entrou na fila: ${(erro as Error).name}.`,
      );
      return 0;
    }
  }

  /** Decisão do RH: avisa a pessoa (e-mail do cadastro de contatos). */
  async avisarPessoa(
    empresaId: string,
    colaboradorId: string,
    assunto: AssuntoDoAvisoAPessoa,
    aprovado: boolean,
    origemId: string,
  ): Promise<boolean> {
    try {
      const [mapa, empresa] = await Promise.all([
        destinatariosDosColaboradores(this.prisma, empresaId, [colaboradorId]),
        this.nomeDaEmpresa(empresaId),
      ]);
      const d = mapa.get(colaboradorId);
      if (!d) return false;
      const r = await this.fila.enfileirar({
        categoria: "aviso",
        destinatario: d.email,
        assunto: assuntoDaDecisao(aprovado),
        conteudo: montarAvisoDaDecisao(
          empresa,
          primeiroNome(d.nome),
          assunto,
          aprovado,
        ),
        empresaId,
        origem: "portal_aviso_decisao",
        origemId,
      });
      return r !== null;
    } catch (erro) {
      this.logger.warn(
        `Aviso da decisão ${origemId} não entrou na fila: ${(erro as Error).name}.`,
      );
      return false;
    }
  }

  /** Pendentes do RH na empresa: alterações de dados + pedidos abertos. */
  async pendentes(empresaId: string): Promise<{ pendentes: number }> {
    const [alteracoes, pedidos] = await Promise.all([
      this.prisma.portalAlteracaoDados.count({
        where: { empresaId, situacao: "pendente" },
      }),
      this.prisma.portalPedido.count({
        where: {
          empresaId,
          situacao: { in: ["pendente", "aguardando_gestor"] },
        },
      }),
    ]);
    return { pendentes: alteracoes + pedidos };
  }
}
