import { Injectable } from "@nestjs/common";
import { AuditAction, AuditEvent, AuditResult, Prisma } from "@prisma/client";
import { PinoLogger } from "nestjs-pino";
import { PrismaService } from "../database/prisma.service";
import { RecordAuditEventInput } from "./audit.types";

const USER_AGENT_MAX_LENGTH = 300;

export const AUDIT_EVENTS_MAX_PAGE_SIZE = 100;
export const AUDIT_EVENTS_DEFAULT_PAGE_SIZE = 20;
/** T250 (A3) — teto da exportação CSV: os mais recentes primeiro. */
export const AUDIT_EXPORT_MAX_EVENTS = 10_000;

export interface ListAuditEventsFilter {
  occurredFrom?: Date | undefined;
  occurredTo?: Date | undefined;
  actorUserId?: string | undefined;
  action?: AuditAction | undefined;
  resource?: string | undefined;
  /** `null` = só eventos sem empresa (escopo de quem não tem empresa). */
  companyId?: string | null | undefined;
  /** T250 — registro exato. */
  resourceId?: string | undefined;
  /** T250 — qualquer um destes registros (filtro por colaborador). */
  resourceIds?: readonly string[] | undefined;
  result?: AuditResult | undefined;
}

/**
 * T250 — evento como a tela o mostra: os metadados de sempre, mais quem fez
 * (nome de exibição ou e-mail) e o nome da empresa. Nada mais da conta.
 */
export type EventoDeAuditoriaConsultado = AuditEvent & {
  actorNome: string | null;
  empresaNome: string | null;
};

/**
 * T250 (A1) — tabelas cujo dono é o colaborador: os eventos delas usam o id
 * do próprio registro como `resourceId`, não o do colaborador.
 */
const TABELAS_DO_COLABORADOR = [
  "vinculoFuncional",
  "documentoMetadado",
  "solicitacaoDocumento",
  "vinculoHorario",
  "contatoColaborador",
  "ausencia",
  "anexoAusencia",
  "fotoColaborador",
  "documentoColaborador",
  "escalaColaborador",
  "dependenteColaborador",
  "pdi",
  "colaboradorComentario",
  "reuniao1a1",
  "portalConvite",
  "portalAlteracaoDados",
  "portalPedido",
  "contaBancariaColaborador",
  "beneficioPessoa",
  "reinicioPeriodoAquisitivo",
] as const;

/** T250 (A1) — tabelas ligadas ao vínculo (contrato) do colaborador. */
const TABELAS_DO_VINCULO = [
  "alteracaoSalarial",
  "movimentacaoFuncional",
  "alocacaoOrganizacional",
] as const;

type ConsultaDeIds = {
  findMany(args: {
    where: Record<string, unknown>;
    select: { id: true };
  }): Promise<Array<{ id: string }>>;
};

export interface ListAuditEventsPagination {
  page: number;
  pageSize: number;
}

export interface ListAuditEventsResult {
  items: EventoDeAuditoriaConsultado[];
  page: number;
  pageSize: number;
  total: number;
}

interface AtorResumido {
  nomeExibicao: string | null;
  email: string;
}

const INCLUIR_ATOR = {
  actorUser: { select: { nomeExibicao: true, email: true } },
} as const;

/**
 * Único ponto de escrita da trilha de auditoria formal (ADR 0004 §2) —
 * nenhum outro módulo grava em `audit_event` diretamente. Nunca aceita
 * campo de conteúdo livre/antes-depois; só os metadados fechados definidos
 * em `RecordAuditEventInput`.
 *
 * `record()` tem dois modos (ADR 0004 §2):
 * - Sem `tx`: melhor esforço — falha de persistência é capturada e logada
 *   (sem segredo), nunca propaga. A ação de negócio já decidida (permitir,
 *   negar, expirar) nunca é revertida por falha de auditoria.
 * - Com `tx`: participa da transação do chamador — erro propaga, revertendo
 *   a alteração sensível e o evento juntos (atomicidade exigida para ações
 *   sensíveis bem-sucedidas: criação/alteração/desativação de usuário,
 *   conclusão de redefinição de senha).
 */
@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(AuditService.name);
  }

  async record(
    input: RecordAuditEventInput,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const data = this.toPersistedData(input);
    const client = tx ?? this.prisma;

    if (tx) {
      await client.auditEvent.create({ data });
      return;
    }

    try {
      await client.auditEvent.create({ data });
    } catch (error) {
      // Nunca logar a exceção original (pode conter fragmento de SQL/conexão)
      // — só o nome, mesmo padrão do PrismaService (ADR 0002) e do
      // AllExceptionsFilter (ADR 0001). A ação de negócio já ocorreu (ou foi
      // negada) independentemente desta falha — auditoria nunca bloqueia.
      this.logger.error(
        {
          action: input.action,
          errorName: error instanceof Error ? error.name : "UnknownError",
        },
        "Falha ao persistir evento de auditoria",
      );
    }
  }

  /**
   * Variante de `record()` que **não** captura falha de persistência —
   * propaga o erro para o chamador. Usada onde a ação de negócio em si é a
   * consulta à trilha (`GET /v1/audit/events*`): "toda consulta bem-
   * sucedida gera um novo evento" (spec §7) significa que, se o evento não
   * puder ser gravado, a consulta não pode ser reportada como bem-
   * sucedida — o chamador deixa o erro propagar para o
   * `AllExceptionsFilter` (ADR 0001), que responde com erro genérico sem
   * detalhe interno. Abre sua própria transação de uma escrita só, só para
   * garantir que a falha realmente propague (`record()` sem `tx` sempre
   * resolve, mesmo em erro).
   */
  async recordOrThrow(input: RecordAuditEventInput): Promise<void> {
    await this.prisma.$transaction((tx) => this.record(input, tx));
  }

  async findMany(
    filter: ListAuditEventsFilter,
    pagination: ListAuditEventsPagination,
  ): Promise<ListAuditEventsResult> {
    const where = this.montarWhere(filter);
    const skip = (pagination.page - 1) * pagination.pageSize;

    const [eventos, total] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where,
        orderBy: { occurredAt: "desc" },
        skip,
        take: pagination.pageSize,
        include: INCLUIR_ATOR,
      }),
      this.prisma.auditEvent.count({ where }),
    ]);

    return {
      items: await this.comNomes(eventos),
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
    };
  }

  /** T250 (A3) — mesma consulta da tela, sem paginação, até o teto. */
  async listarParaExportacao(
    filter: ListAuditEventsFilter,
  ): Promise<EventoDeAuditoriaConsultado[]> {
    const eventos = await this.prisma.auditEvent.findMany({
      where: this.montarWhere(filter),
      orderBy: { occurredAt: "desc" },
      take: AUDIT_EXPORT_MAX_EVENTS,
      include: INCLUIR_ATOR,
    });
    return this.comNomes(eventos);
  }

  /**
   * T250 (A1) — o próprio colaborador e todo registro de que ele é dono
   * (inclusive os do vínculo), para o filtro "colaborador" da tela.
   */
  async idsLigadosAoColaborador(colaboradorId: string): Promise<string[]> {
    const cliente = this.prisma as unknown as Record<string, ConsultaDeIds>;
    const diretos = await Promise.all(
      TABELAS_DO_COLABORADOR.map((tabela) =>
        cliente[tabela]!.findMany({
          where: { colaboradorId },
          select: { id: true },
        }),
      ),
    );
    const vinculoIds = diretos[0]!.map((r) => r.id);
    const doVinculo =
      vinculoIds.length === 0
        ? []
        : await Promise.all(
            TABELAS_DO_VINCULO.map((tabela) =>
              cliente[tabela]!.findMany({
                where: { vinculoId: { in: vinculoIds } },
                select: { id: true },
              }),
            ),
          );
    const ids = new Set<string>([colaboradorId]);
    for (const linhas of [...diretos, ...doVinculo]) {
      for (const linha of linhas) {
        ids.add(linha.id);
      }
    }
    return [...ids];
  }

  private montarWhere(
    filter: ListAuditEventsFilter,
  ): Prisma.AuditEventWhereInput {
    const where: Prisma.AuditEventWhereInput = {
      ...(filter.actorUserId !== undefined && {
        actorUserId: filter.actorUserId,
      }),
      ...(filter.action !== undefined && { action: filter.action }),
      ...(filter.resource !== undefined && { resource: filter.resource }),
      ...(filter.companyId !== undefined && { companyId: filter.companyId }),
      ...(filter.result !== undefined && { result: filter.result }),
      ...((filter.occurredFrom !== undefined ||
        filter.occurredTo !== undefined) && {
        occurredAt: {
          ...(filter.occurredFrom !== undefined && {
            gte: filter.occurredFrom,
          }),
          ...(filter.occurredTo !== undefined && { lte: filter.occurredTo }),
        },
      }),
    };
    const exato =
      filter.resourceId !== undefined
        ? { resourceId: filter.resourceId }
        : null;
    const lista =
      filter.resourceIds !== undefined
        ? { resourceId: { in: [...filter.resourceIds] } }
        : null;
    if (exato && lista) {
      return { ...where, AND: [exato, lista] };
    }
    return { ...where, ...exato, ...lista };
  }

  private async comNomes(
    eventos: Array<AuditEvent & { actorUser: AtorResumido | null }>,
  ): Promise<EventoDeAuditoriaConsultado[]> {
    const empresaIds = [
      ...new Set(
        eventos
          .map((e) => e.companyId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const empresas =
      empresaIds.length === 0
        ? []
        : await this.prisma.empresa.findMany({
            where: { id: { in: empresaIds } },
            select: { id: true, nome: true },
          });
    const nomeDaEmpresa = new Map(empresas.map((e) => [e.id, e.nome]));
    return eventos.map(({ actorUser, ...evento }) => ({
      ...evento,
      actorNome: actorUser ? (actorUser.nomeExibicao ?? actorUser.email) : null,
      empresaNome: evento.companyId
        ? (nomeDaEmpresa.get(evento.companyId) ?? null)
        : null,
    }));
  }

  async findById(id: string): Promise<AuditEvent | null> {
    return this.prisma.auditEvent.findUnique({ where: { id } });
  }

  private toPersistedData(
    input: RecordAuditEventInput,
  ): Prisma.AuditEventUncheckedCreateInput {
    const userAgent = input.userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null;

    if (input.actorType === "user") {
      return {
        occurredAt: new Date(),
        actorType: "user",
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        companyId: input.companyId ?? null,
        unitId: input.unitId ?? null,
        teamId: input.teamId ?? null,
        action: input.action,
        resource: input.resource,
        resourceId: input.resourceId ?? null,
        ip: input.ip,
        userAgent,
        result: input.result,
        requestId: input.requestId,
        correlationId: input.correlationId ?? null,
      };
    }

    return {
      occurredAt: new Date(),
      actorType: "system",
      actorSystemId: input.actorSystemId,
      companyId: input.companyId ?? null,
      unitId: input.unitId ?? null,
      teamId: input.teamId ?? null,
      action: input.action,
      resource: input.resource,
      resourceId: input.resourceId ?? null,
      ip: input.ip,
      userAgent,
      result: input.result,
      requestId: input.requestId,
      correlationId: input.correlationId ?? null,
    };
  }
}
