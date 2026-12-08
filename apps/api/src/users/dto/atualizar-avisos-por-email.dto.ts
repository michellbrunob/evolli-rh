import { IsBoolean } from "class-validator";

/**
 * T235 — `PATCH /v1/users/me/avisos-por-email`: só a preferência do resumo
 * diário de prazos, só da própria conta (a rota não tem `:id`). Campo a
 * mais é recusado pelo `ValidationPipe` (`forbidNonWhitelisted`).
 */
export class AtualizarAvisosPorEmailDto {
  @IsBoolean()
  resumoDiario!: boolean;
}
