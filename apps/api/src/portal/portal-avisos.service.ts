import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import {
  destinatariosDosColaboradores,
  primeiroNome,
} from "../email/destinatarios";
import { FilaDeEmail } from "../email/fila-de-email.service";
import {
  assuntoAoGestor,
  ASSUNTO_CONTA_AO_RH,
  ASSUNTO_CONTA_A_PESSOA,
  assuntoDoComunicadoDeFerias,
  montarAvisoAoGestor,
  montarAvisoDeContaAoRh,
  montarAvisoDeContaAPessoa,
  montarComunicadoDeFerias,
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

  /**
   * T226 — D2: a conta bancária salva pelo Portal — aviso à pessoa e ao
   * RH/DP. Único por pedido e destinatário. Devolve quantos entraram.
   */
  async avisarContaBancaria(
    empresaId: string,
    colaboradorId: string,
    origemId: string,
  ): Promise<number> {
    try {
      const [mapa, rh, empresa] = await Promise.all([
        destinatariosDosColaboradores(this.prisma, empresaId, [colaboradorId]),
        emailsDoRhDaEmpresa(this.prisma, empresaId),
        this.nomeDaEmpresa(empresaId),
      ]);
      const pessoa = mapa.get(colaboradorId);
      const base = {
        categoria: "aviso" as const,
        empresaId,
        origem: "portal_conta_bancaria",
        origemId,
        unico: true,
      };
      let n = 0;
      if (pessoa) {
        const r = await this.fila.enfileirar({
          ...base,
          destinatario: pessoa.email,
          assunto: ASSUNTO_CONTA_A_PESSOA,
          conteudo: montarAvisoDeContaAPessoa(
            empresa,
            primeiroNome(pessoa.nome),
          ),
        });
        if (r) n += 1;
      }
      const nome =
        pessoa?.nome ??
        (
          await this.prisma.colaborador.findUnique({
            where: { id: colaboradorId },
            select: { nome: true },
          })
        )?.nome ??
        "Uma pessoa";
      const conteudo = montarAvisoDeContaAoRh(empresa, nome);
      for (const destinatario of rh) {
        const r = await this.fila.enfileirar({
          ...base,
          destinatario,
          assunto: ASSUNTO_CONTA_AO_RH,
          conteudo,
        });
        if (r) n += 1;
      }
      return n;
    } catch (erro) {
      this.logger.warn(
        `Aviso da conta ${origemId} não entrou na fila: ${(erro as Error).name}.`,
      );
      return 0;
    }
  }

  /** T226 — D3: o comunicado das férias registradas pelo RH/DP. */
  async comunicarFerias(
    empresaId: string,
    colaboradorId: string,
    f: { inicio: string; fim: string; dias: number | null; aprovada: boolean },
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
        assunto: assuntoDoComunicadoDeFerias(),
        conteudo: montarComunicadoDeFerias(empresa, primeiroNome(d.nome), f),
        empresaId,
        origem: "ferias_comunicado",
        origemId,
        unico: true,
      });
      return r !== null;
    } catch (erro) {
      this.logger.warn(
        `Comunicado de férias ${origemId} não entrou na fila: ${(erro as Error).name}.`,
      );
      return false;
    }
  }

  /** T226 — D7: o pedido de férias do Portal que aguarda o gestor. */
  async avisarGestor(
    empresaId: string,
    colaboradorId: string,
    gestorId: string,
    f: { inicio: string; fim: string; ferias: boolean },
    origemId: string,
  ): Promise<boolean> {
    try {
      const [mapa, doGestor, empresa] = await Promise.all([
        destinatariosDosColaboradores(this.prisma, empresaId, [colaboradorId]),
        // Revisão: o gestor desligado não recebe.
        destinatariosDosColaboradores(this.prisma, empresaId, [gestorId], {
          comVinculoAtivo: true,
        }),
        this.nomeDaEmpresa(empresaId),
      ]);
      const gestor = doGestor.get(gestorId);
      if (!gestor) return false;
      const nome =
        mapa.get(colaboradorId)?.nome ??
        (
          await this.prisma.colaborador.findUnique({
            where: { id: colaboradorId },
            select: { nome: true },
          })
        )?.nome ??
        "Uma pessoa da equipe";
      const r = await this.fila.enfileirar({
        categoria: "aviso",
        destinatario: gestor.email,
        assunto: assuntoAoGestor(f.ferias),
        conteudo: montarAvisoAoGestor(
          empresa,
          primeiroNome(gestor.nome),
          nome,
          f,
        ),
        empresaId,
        origem: "ferias_aviso_gestor",
        origemId,
        unico: true,
      });
      return r !== null;
    } catch (erro) {
      this.logger.warn(
        `Aviso ao gestor ${origemId} não entrou na fila: ${(erro as Error).name}.`,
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
