import type { Prisma } from "@prisma/client";
import { SESSION_INACTIVITY_TTL_MS } from "../auth/session/session.constants";

/**
 * T253 — regras puras da tela Segurança › Sessões no sistema
 * (docs/decisions/t253-sessoes-no-sistema.md).
 *
 * "Tempo real" aqui é a última ação de cada pessoa: `last_seen_at` é gravado
 * a cada requisição autenticada (`SessionService.validateAndTouch`). Não há
 * batimento: quem só lê uma tela sem clicar fica parado.
 */

/** D1 — online = alguma ação nos últimos 5 minutos (inclusive). */
export const JANELA_ONLINE_MS = 5 * 60_000;

/** S3 — no máximo um evento de leitura a cada 5 minutos por conta. */
export const JANELA_DA_AUDITORIA_DA_LEITURA_MS = 5 * 60_000;

export interface SituacaoDaSessao {
  online: boolean;
  inativaHaSegundos: number;
}

export function situacaoDaSessao(
  ultimaAtividade: Date,
  agora: Date,
): SituacaoDaSessao {
  const parada = Math.max(0, agora.getTime() - ultimaAtividade.getTime());
  return {
    online: parada <= JANELA_ONLINE_MS,
    inativaHaSegundos: Math.floor(parada / 1_000),
  };
}

/**
 * Sessão válida agora, com as mesmas condições do `SessionGuard`: não
 * encerrada, dentro do teto absoluto, ativa nos últimos 30 min e de conta
 * ativa. A expiração por inatividade só é gravada na próxima requisição, por
 * isso `revoked_at` sozinho não basta.
 */
export function filtroDeSessoesValidas(
  agora: Date,
): Prisma.AccessSessionWhereInput {
  return {
    revokedAt: null,
    expiresAt: { gt: agora },
    lastSeenAt: {
      gte: new Date(agora.getTime() - SESSION_INACTIVITY_TTL_MS),
    },
    user: { status: "active" },
  };
}

/** S3 — grava a leitura se a última registrada da conta tiver 5 min ou mais. */
export function precisaAuditarLeitura(
  ultimaLeituraRegistrada: Date | null,
  agora: Date,
): boolean {
  if (!ultimaLeituraRegistrada) return true;
  return (
    agora.getTime() - ultimaLeituraRegistrada.getTime() >=
    JANELA_DA_AUDITORIA_DA_LEITURA_MS
  );
}
