import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AccessUser, Prisma, type AuditAction } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { AuditService } from "../audit/audit.service";
import type { SessionRequestMetadata } from "../auth/session/session.service";
import { hojeEmSaoPaulo } from "../pessoas/ausencias/calculo-ausencias";
import { PortalAvisosService } from "./portal-avisos.service";
import type { AlvoDoPortal } from "./portal.guard";
import { RecusaDoPortalException } from "./recusa-do-portal";
import {
  conferirConta,
  conferirDependenteDoPortal,
  conferirFormacao,
  conferirTroca,
  situacaoInicialDoPedido,
  TIPOS_DE_PEDIDO,
  type ContaInformada,
  type FormacaoInformada,
  type TipoDePedido,
} from "./regras-pedidos";

type Db = Prisma.TransactionClient;

interface Contexto {
  actor: AccessUser;
  metadata: SessionRequestMetadata;
}

export type SituacaoDoPedido =
  "aguardando_gestor" | "pendente" | "aprovada" | "recusada" | "cancelada";

export interface PedidoApi {
  id: string;
  tipo: TipoDePedido;
  situacao: SituacaoDoPedido;
  conteudo: Record<string, unknown>;
  colaborador: { id: string; nome: string };
  documentoId: string | null;
  pedidoEm: string;
  decididoEm: string | null;
  motivoRecusa: string | null;
}

const SELECAO = {
  id: true,
  tipo: true,
  situacao: true,
  conteudo: true,
  documentoId: true,
  colaboradorId: true,
  colaborador: { select: { nome: true } },
  criadoEm: true,
  decididoEm: true,
  motivoRecusa: true,
} as const;

type Linha = Prisma.PortalPedidoGetPayload<{ select: typeof SELECAO }>;

function paraApi(l: Linha): PedidoApi {
  return {
    id: l.id,
    tipo: l.tipo as TipoDePedido,
    situacao: l.situacao as SituacaoDoPedido,
    conteudo: (l.conteudo ?? {}) as Record<string, unknown>,
    colaborador: { id: l.colaboradorId, nome: l.colaborador.nome },
    documentoId: l.documentoId,
    pedidoEm: l.criadoEm.toISOString(),
    decididoEm: l.decididoEm?.toISOString() ?? null,
    motivoRecusa: l.motivoRecusa,
  };
}

const ABERTOS = ["pendente", "aguardando_gestor"];
const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * T224 (paridade) — pedidos do Portal que o RH aprova: dependente, conta
 * bancária, formação acadêmica e troca na escala. A pessoa e a empresa vêm do
 * `PortalGuard`; aprovar grava o registro na mesma transação da decisão,
 * com o RH como autor. A troca na escala é registro do pedido (a Escala não
 * tem troca automática): o RH decide e ajusta o quadro.
 */
@Injectable()
export class PortalPedidosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly avisos: PortalAvisosService,
  ) {}

  private async auditar(
    db: Db,
    ctx: Contexto,
    action: AuditAction,
    resource: "portal_pedido" | "dependente_colaborador",
    resourceId: string,
    empresaId: string,
    result: "success" | "denied" = "success",
  ): Promise<void> {
    await this.auditService.record(
      {
        actorType: "user",
        actorUserId: ctx.actor.id,
        actorRole: ctx.actor.role,
        companyId: empresaId,
        action,
        resource,
        resourceId,
        ip: ctx.metadata.ip,
        userAgent: ctx.metadata.userAgent,
        result,
        requestId: ctx.metadata.requestId,
      },
      db,
    );
  }

  // ------------------------------------------------------------ Portal

  async criar(
    alvo: AlvoDoPortal,
    tipoBruto: string,
    conteudo: Record<string, unknown>,
    documentoId: string | undefined,
    ctx: Contexto,
  ): Promise<PedidoApi> {
    if (!(TIPOS_DE_PEDIDO as readonly string[]).includes(tipoBruto)) {
      throw new RecusaDoPortalException("dados_recusados", {
        campos: [{ campo: "tipo", motivo: "invalido" }],
      });
    }
    const tipo = tipoBruto as TipoDePedido;
    const conferido =
      tipo === "conta_bancaria"
        ? conferirConta(conteudo)
        : tipo === "formacao"
          ? conferirFormacao(conteudo)
          : tipo === "dependente"
            ? conferirDependenteDoPortal(conteudo)
            : conferirTroca(conteudo, hojeEmSaoPaulo());
    if (!conferido.valor) {
      throw new RecusaDoPortalException("dados_recusados", {
        campos: conferido.recusas,
      });
    }
    // O certificado da formação é um documento da própria pessoa.
    if (documentoId) {
      const doc = await this.prisma.documentoColaborador.findFirst({
        where: {
          id: documentoId,
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
          removidoEm: null,
        },
        select: { id: true },
      });
      if (!doc || tipo !== "formacao") throw new NotFoundException();
    }
    const vinculo = await this.prisma.vinculoFuncional.findFirst({
      where: {
        colaboradorId: alvo.colaboradorId,
        empresaId: alvo.empresaId,
        situacao: "ativo",
      },
      select: { contrato: { select: { gestorDiretoColaboradorId: true } } },
    });
    const gestorId = vinculo?.contrato?.gestorDiretoColaboradorId ?? null;
    // T226 — D2: a conta bancária grava na hora (sem aprovação do RH).
    const gravaNaHora = tipo === "conta_bancaria";
    const criadoApi = await this.prisma.$transaction(async (tx) => {
      const agora = new Date();
      const criado = await tx.portalPedido.create({
        data: {
          empresaId: alvo.empresaId,
          colaboradorId: alvo.colaboradorId,
          tipo,
          situacao: gravaNaHora
            ? "aprovada"
            : situacaoInicialDoPedido(tipo, gestorId, alvo.colaboradorId),
          conteudo: conferido.valor as Prisma.InputJsonValue,
          documentoId: documentoId ?? null,
          gestorId: tipo === "troca_escala" ? gestorId : null,
          pedidoPorId: ctx.actor.id,
          ...(gravaNaHora
            ? { decididoPorId: ctx.actor.id, decididoEm: agora }
            : {}),
        },
        select: SELECAO,
      });
      await this.auditar(
        tx,
        ctx,
        "portal_pedido_criado",
        "portal_pedido",
        criado.id,
        alvo.empresaId,
      );
      if (!gravaNaHora) return paraApi(criado);
      const registroId = await this.gravar(
        tx,
        {
          tipo,
          empresaId: alvo.empresaId,
          colaboradorId: alvo.colaboradorId,
          conteudo: conferido.valor as Prisma.JsonValue,
          documentoId: null,
        },
        ctx,
      );
      await tx.portalPedido.update({
        where: { id: criado.id },
        data: { registroId },
      });
      await this.auditar(
        tx,
        ctx,
        "portal_conta_bancaria_gravada",
        "portal_pedido",
        criado.id,
        alvo.empresaId,
      );
      return paraApi(criado);
    });
    // Depois do commit: os avisos (falha não derruba o pedido).
    if (gravaNaHora) {
      await this.avisos.avisarContaBancaria(
        alvo.empresaId,
        alvo.colaboradorId,
        criadoApi.id,
      );
    } else {
      await this.avisos.avisarRh(alvo.empresaId, tipo, criadoApi.id);
    }
    return criadoApi;
  }

  async daPessoa(alvo: AlvoDoPortal): Promise<PedidoApi[]> {
    const linhas = await this.prisma.portalPedido.findMany({
      where: { colaboradorId: alvo.colaboradorId, empresaId: alvo.empresaId },
      orderBy: { criadoEm: "desc" },
      take: 100,
      select: SELECAO,
    });
    return linhas.map(paraApi);
  }

  async cancelar(alvo: AlvoDoPortal, pedidoId: string, ctx: Contexto) {
    await this.prisma.$transaction(async (tx) => {
      const existe = await tx.portalPedido.findFirst({
        where: {
          id: pedidoId,
          colaboradorId: alvo.colaboradorId,
          empresaId: alvo.empresaId,
        },
        select: { id: true },
      });
      if (!existe) throw new NotFoundException();
      const r = await tx.portalPedido.updateMany({
        where: { id: pedidoId, situacao: { in: ABERTOS } },
        data: { situacao: "cancelada" },
      });
      if (r.count === 0)
        throw new RecusaDoPortalException("alteracao_decidida");
      await this.auditar(
        tx,
        ctx,
        "portal_pedido_cancelado",
        "portal_pedido",
        pedidoId,
        alvo.empresaId,
      );
    });
  }

  /** Contas e formações gravadas (a própria pessoa no Portal). */
  async registros(alvo: { colaboradorId: string; empresaId: string }) {
    const where = {
      colaboradorId: alvo.colaboradorId,
      empresaId: alvo.empresaId,
      removidoEm: null,
    };
    const [contas, formacoes] = await Promise.all([
      this.prisma.contaBancariaColaborador.findMany({
        where,
        orderBy: [{ principal: "desc" }, { criadoEm: "asc" }],
      }),
      this.prisma.formacaoColaborador.findMany({
        where,
        orderBy: [{ conclusao: "desc" }, { criadoEm: "desc" }],
      }),
    ]);
    return {
      contas: contas.map((c) => ({
        id: c.id,
        banco: c.banco,
        tipo: c.tipo,
        agencia: c.agencia,
        conta: c.conta,
        pix: c.pix,
        principal: c.principal,
      })),
      formacoes: formacoes.map((f) => ({
        id: f.id,
        tipo: f.tipo,
        instituicao: f.instituicao,
        curso: f.curso,
        cargaHoraria: f.cargaHoraria,
        inicio: dia(f.inicio),
        conclusao: dia(f.conclusao),
        documentoId: f.documentoId,
      })),
    };
  }

  // ------------------------------------------------------------ RH

  private empresaDoRh(ctx: Contexto): string {
    if (ctx.actor.companyId === null) throw new ForbiddenException();
    return ctx.actor.companyId;
  }

  async listar(
    situacao: "pendente" | "decididas" | undefined,
    ctx: Contexto,
  ): Promise<{ itens: PedidoApi[]; pendentes: number }> {
    const empresaId = this.empresaDoRh(ctx);
    const [linhas, pendentes] = await Promise.all([
      this.prisma.portalPedido.findMany({
        where: {
          empresaId,
          situacao:
            situacao === "decididas"
              ? { in: ["aprovada", "recusada"] }
              : { in: ABERTOS },
        },
        orderBy: { criadoEm: situacao === "decididas" ? "desc" : "asc" },
        take: 200,
        select: SELECAO,
      }),
      this.prisma.portalPedido.count({
        where: { empresaId, situacao: { in: ABERTOS } },
      }),
    ]);
    return { itens: linhas.map(paraApi), pendentes };
  }

  /** Os registros da pessoa para a ficha do RH (contas e formações). */
  async registrosDoColaborador(colaboradorId: string, ctx: Contexto) {
    const empresaId = this.empresaDoRh(ctx);
    const vinculo = await this.prisma.vinculoFuncional.findFirst({
      where: { colaboradorId, empresaId },
      select: { id: true },
    });
    if (!vinculo) throw new NotFoundException();
    return this.registros({ colaboradorId, empresaId });
  }

  async decidir(
    pedidoId: string,
    decisao: "aprovar" | "recusar",
    motivo: string | null,
    ctx: Contexto,
  ): Promise<PedidoApi> {
    const empresaId = this.empresaDoRh(ctx);
    const existe = await this.prisma.portalPedido.findFirst({
      where: { id: pedidoId, empresaId },
      select: { id: true, colaboradorId: true, tipo: true },
    });
    if (!existe) {
      await this.auditar(
        this.prisma,
        ctx,
        "authorization_denied",
        "portal_pedido",
        pedidoId,
        empresaId,
        "denied",
      );
      throw new NotFoundException();
    }
    // Uma transação só: a decisão, o registro criado e a trilha.
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.portalPedido.updateMany({
        where: { id: pedidoId, empresaId, situacao: { in: ABERTOS } },
        data: {
          situacao: decisao === "aprovar" ? "aprovada" : "recusada",
          decididoPorId: ctx.actor.id,
          decididoEm: new Date(),
          motivoRecusa: decisao === "recusar" ? motivo : null,
        },
      });
      if (r.count === 0) {
        throw new RecusaDoPortalException("alteracao_decidida");
      }
      if (decisao === "aprovar") {
        const pedido = await tx.portalPedido.findUniqueOrThrow({
          where: { id: pedidoId },
        });
        const registroId = await this.gravar(tx, pedido, ctx);
        if (registroId) {
          await tx.portalPedido.update({
            where: { id: pedidoId },
            data: { registroId },
          });
        }
      }
      await this.auditar(
        tx,
        ctx,
        decisao === "aprovar"
          ? "portal_pedido_aprovado"
          : "portal_pedido_recusado",
        "portal_pedido",
        pedidoId,
        empresaId,
      );
    });
    await this.avisos.avisarPessoa(
      empresaId,
      existe.colaboradorId,
      existe.tipo as TipoDePedido,
      decisao === "aprovar",
      pedidoId,
    );
    return paraApi(
      await this.prisma.portalPedido.findUniqueOrThrow({
        where: { id: pedidoId },
        select: SELECAO,
      }),
    );
  }

  private async gravar(
    tx: Db,
    p: {
      tipo: string;
      empresaId: string;
      colaboradorId: string;
      conteudo: Prisma.JsonValue;
      documentoId: string | null;
    },
    ctx: Contexto,
  ): Promise<string | null> {
    const base = {
      empresaId: p.empresaId,
      colaboradorId: p.colaboradorId,
      criadoPorId: ctx.actor.id,
    };
    const c = (p.conteudo ?? {}) as Record<string, unknown>;
    if (p.tipo === "conta_bancaria") {
      const conta = c as unknown as ContaInformada;
      if (conta.principal) {
        await tx.contaBancariaColaborador.updateMany({
          where: {
            colaboradorId: p.colaboradorId,
            empresaId: p.empresaId,
            removidoEm: null,
          },
          data: { principal: false },
        });
      }
      const criada = await tx.contaBancariaColaborador.create({
        data: { ...base, ...conta },
        select: { id: true },
      });
      return criada.id;
    }
    if (p.tipo === "formacao") {
      const f = c as unknown as FormacaoInformada;
      const criada = await tx.formacaoColaborador.create({
        data: {
          ...base,
          tipo: f.tipo,
          instituicao: f.instituicao,
          curso: f.curso,
          cargaHoraria: f.cargaHoraria,
          inicio: f.inicio ? new Date(`${f.inicio}T00:00:00Z`) : null,
          conclusao: f.conclusao ? new Date(`${f.conclusao}T00:00:00Z`) : null,
          documentoId: p.documentoId,
        },
        select: { id: true },
      });
      return criada.id;
    }
    if (p.tipo === "dependente") {
      const d = c as {
        nome: string;
        parentesco: string;
        dataNascimento: string | null;
        cpf: string | null;
        telefone: string | null;
        email: string | null;
      };
      const criado = await tx.dependenteColaborador.create({
        data: {
          ...base,
          nome: d.nome,
          parentesco: d.parentesco as never,
          dataNascimento: d.dataNascimento
            ? new Date(`${d.dataNascimento}T00:00:00Z`)
            : null,
          cpf: d.cpf,
          telefone: d.telefone,
          email: d.email,
        },
        select: { id: true },
      });
      await this.auditar(
        tx,
        ctx,
        "pessoas_dependente_criado",
        "dependente_colaborador",
        criado.id,
        p.empresaId,
      );
      return criado.id;
    }
    // Troca na escala: só a decisão (o RH ajusta o quadro da escala).
    return null;
  }
}
