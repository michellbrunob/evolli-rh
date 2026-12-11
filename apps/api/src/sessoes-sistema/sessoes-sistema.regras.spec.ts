import {
  JANELA_DA_AUDITORIA_DA_LEITURA_MS,
  JANELA_ONLINE_MS,
  filtroDeSessoesValidas,
  precisaAuditarLeitura,
  situacaoDaSessao,
} from "./sessoes-sistema.regras";
import { SESSION_INACTIVITY_TTL_MS } from "../auth/session/session.constants";

/**
 * T253 — regras da tela Sessões no sistema (decisões D1 e S3 de
 * docs/decisions/t253-sessoes-no-sistema.md).
 */
const AGORA = new Date("2026-12-11T15:00:00.000Z");
const antes = (ms: number) => new Date(AGORA.getTime() - ms);

describe("T253 — situação da sessão (D1: online = atividade nos últimos 5 min)", () => {
  it("a janela do online é de 5 minutos", () => {
    expect(JANELA_ONLINE_MS).toBe(5 * 60_000);
  });

  it("atividade agora: online, parada há 0 s", () => {
    expect(situacaoDaSessao(AGORA, AGORA)).toEqual({
      online: true,
      inativaHaSegundos: 0,
    });
  });

  it("exatamente 5 min parada ainda conta como online", () => {
    expect(situacaoDaSessao(antes(JANELA_ONLINE_MS), AGORA)).toEqual({
      online: true,
      inativaHaSegundos: 300,
    });
  });

  it("um segundo depois dos 5 min passa a ausente", () => {
    expect(situacaoDaSessao(antes(JANELA_ONLINE_MS + 1_000), AGORA)).toEqual({
      online: false,
      inativaHaSegundos: 301,
    });
  });

  it("arredonda o tempo parado para baixo, em segundos", () => {
    expect(situacaoDaSessao(antes(12 * 60_000 + 999), AGORA)).toEqual({
      online: false,
      inativaHaSegundos: 720,
    });
  });

  it("relógio adiantado no banco nunca dá tempo negativo", () => {
    expect(situacaoDaSessao(new Date(AGORA.getTime() + 2_000), AGORA)).toEqual({
      online: true,
      inativaHaSegundos: 0,
    });
  });
});

describe("T253 — sessão válida: as mesmas três condições do SessionGuard", () => {
  it("não encerrada, dentro do teto de 8 h, ativa nos últimos 30 min e conta ativa", () => {
    expect(filtroDeSessoesValidas(AGORA)).toEqual({
      revokedAt: null,
      expiresAt: { gt: AGORA },
      lastSeenAt: { gte: antes(SESSION_INACTIVITY_TTL_MS) },
      user: { status: "active" },
    });
  });
});

describe("T253 — auditoria da leitura (S3: no máximo um evento a cada 5 min)", () => {
  it("a janela é de 5 minutos", () => {
    expect(JANELA_DA_AUDITORIA_DA_LEITURA_MS).toBe(5 * 60_000);
  });

  it("sem leitura anterior registrada, audita", () => {
    expect(precisaAuditarLeitura(null, AGORA)).toBe(true);
  });

  it("leitura registrada há 30 s (atualização automática) não gera outra", () => {
    expect(precisaAuditarLeitura(antes(30_000), AGORA)).toBe(false);
  });

  it("leitura registrada há 4 min 59 s não gera outra", () => {
    expect(precisaAuditarLeitura(antes(5 * 60_000 - 1_000), AGORA)).toBe(false);
  });

  it("leitura registrada há exatamente 5 min gera evento novo", () => {
    expect(precisaAuditarLeitura(antes(5 * 60_000), AGORA)).toBe(true);
  });
});
