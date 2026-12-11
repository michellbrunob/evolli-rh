import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Request } from "express";
import { AccessUser } from "@prisma/client";
import { AuditService, ListAuditEventsFilter } from "./audit.service";
import {
  ExportAuditEventsQueryDto,
  ListAuditEventsQueryDto,
} from "./dto/list-audit-events-query.dto";
import { montarCsvAuditoria } from "./audit-csv";
import { AcaoComRotulo, listarAcoesComRotulo } from "./audit-rotulos";
import { SessionGuard } from "../auth/session/session.guard";
import { AuthorizationGuard } from "../auth/authorization/authorization.guard";
import { RequirePermission } from "../auth/authorization/require-permission.decorator";
import { CurrentUser } from "../auth/session/current-user.decorator";
import { extractRequestMetadata } from "../auth/request-metadata.util";

/**
 * Só consulta (spec §9) — nenhum endpoint de escrita direta de evento é
 * exposto; eventos só são criados internamente via `AuditService.record()`.
 * Leitura restrita ao recurso `access_log` do avaliador RBAC/ABAC (hoje:
 * `master_tecnico`; `auditor`/`dpo` existem mas não são atribuíveis) — toda
 * consulta bem-sucedida gera, ela mesma, um novo evento de auditoria (spec §7).
 *
 * T250 — tela Segurança › Registros de auditoria: filtros por registro,
 * colaborador e resultado, nomes legíveis, exportação CSV auditada (A3) e
 * escopo por empresa (A2): só o `master_tecnico` vê todas as empresas; outro
 * papel que leia a trilha fica preso à própria, qualquer que seja o filtro.
 */
@ApiTags("audit")
@Controller("audit")
@UseGuards(SessionGuard, AuthorizationGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  /** T250 — ações fechadas com rótulo, para o filtro da tela. */
  @Get("acoes")
  @RequirePermission("access_log", "read")
  listarAcoes(): AcaoComRotulo[] {
    return listarAcoesComRotulo();
  }

  @Get("events")
  @RequirePermission("access_log", "read")
  async list(
    @Query() query: ListAuditEventsQueryDto,
    @CurrentUser() user: AccessUser,
    @Req() req: Request,
  ) {
    const result = await this.auditService.findMany(
      await this.montarFiltro(query, user),
      { page: query.page, pageSize: query.pageSize },
    );

    await this.recordAccess(user, req, null, "success");

    return result;
  }

  /**
   * T250 (A3) — CSV com os mesmos filtros da tela (até 10.000 eventos). O
   * evento `exportacao_registrada` é gravado antes de responder; se não puder
   * ser gravado, nada sai (fail-closed, como a consulta).
   */
  @Get("events/export")
  @RequirePermission("access_log", "read")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header(
    "Content-Disposition",
    'attachment; filename="registros-de-auditoria.csv"',
  )
  @Header("Cache-Control", "no-store")
  async exportar(
    @Query() query: ExportAuditEventsQueryDto,
    @CurrentUser() user: AccessUser,
    @Req() req: Request,
  ): Promise<string> {
    const eventos = await this.auditService.listarParaExportacao(
      await this.montarFiltro(query, user),
    );

    const metadata = extractRequestMetadata(req);
    await this.auditService.recordOrThrow({
      actorType: "user",
      actorUserId: user.id,
      actorRole: user.role,
      companyId: user.companyId,
      action: "exportacao_registrada",
      resource: "exportacao_auditoria",
      resourceId: null,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
      result: "success",
      requestId: metadata.requestId,
    });

    return montarCsvAuditoria(eventos);
  }

  // Param nomeado `eventId` (não `id`) de propósito: `AuthorizationGuard`
  // resolve automaticamente `request.params.id` como alvo `AccessUser`
  // (usado por `other_account`/`user_role`, Fatia 3) — aqui o alvo é um
  // `AuditEvent`, não um usuário; usar outro nome evita esse acoplamento.
  @Get("events/:eventId")
  @RequirePermission("access_log", "read")
  async findOne(
    @Param("eventId") eventId: string,
    @CurrentUser() user: AccessUser,
    @Req() req: Request,
  ) {
    const event = await this.auditService.findById(eventId);

    await this.recordAccess(user, req, eventId, event ? "success" : "failure");

    if (!event) {
      throw new NotFoundException();
    }

    return event;
  }

  /**
   * T250 (A2) — escopo por empresa decidido no servidor: o `master_tecnico`
   * filtra por qualquer empresa (ou nenhuma); qualquer outro papel com
   * leitura da trilha vê só a própria empresa — o `companyId` pedido é
   * ignorado. O filtro por colaborador vira a lista de registros dele.
   */
  private async montarFiltro(
    query: ExportAuditEventsQueryDto,
    user: AccessUser,
  ): Promise<ListAuditEventsFilter> {
    const companyId =
      user.role === "master_tecnico" ? query.companyId : user.companyId;
    return {
      occurredFrom: query.occurredFrom
        ? new Date(query.occurredFrom)
        : undefined,
      occurredTo: query.occurredTo ? new Date(query.occurredTo) : undefined,
      actorUserId: query.actorUserId,
      action: query.action,
      resource: query.resource,
      companyId,
      resourceId: query.resourceId,
      resourceIds: query.colaboradorId
        ? await this.auditService.idsLigadosAoColaborador(query.colaboradorId)
        : undefined,
      result: query.result,
    };
  }

  /**
   * Não usa o modo best-effort padrão de `AuditService.record()` — se o
   * evento `audit_log_read` não puder ser persistido, este método propaga
   * o erro (via `recordOrThrow`) e o controller nunca chega a retornar os
   * dados consultados (spec §7: toda consulta bem-sucedida gera um novo
   * evento; sem o evento, a consulta não é reportada como bem-sucedida).
   * O erro propagado cai no `AllExceptionsFilter` (ADR 0001), que responde
   * 500 genérico sem vazar detalhe interno.
   */
  private async recordAccess(
    user: AccessUser,
    req: Request,
    resourceId: string | null,
    result: "success" | "failure",
  ): Promise<void> {
    const metadata = extractRequestMetadata(req);
    await this.auditService.recordOrThrow({
      actorType: "user",
      actorUserId: user.id,
      actorRole: user.role,
      companyId: user.companyId,
      action: "audit_log_read",
      resource: "audit_event",
      resourceId,
      ip: metadata.ip,
      userAgent: metadata.userAgent,
      result,
      requestId: metadata.requestId,
    });
  }
}
