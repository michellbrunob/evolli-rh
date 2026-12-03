import {
  VALIDADE_DO_CONVITE_DE_CONTA_MS,
  VALIDADE_DO_LINK_DE_SENHA_MS,
} from "../auth/email/email-notifier.interface";
import {
  assuntoDoConviteDeConta,
  montarConviteDeConta,
  montarEmailDaSenha,
  NotificadorDeSenhaPorEmail,
} from "./notificador-de-senha";

/** T226 — D1 (senha em 30 min) e D6 (convite de conta do painel). */
describe("T226 — e-mails de senha e de convite de conta", () => {
  it("D1: o link de senha vale 30 minutos e o e-mail diz isso", () => {
    expect(VALIDADE_DO_LINK_DE_SENHA_MS).toBe(30 * 60 * 1000);
    const e = montarEmailDaSenha("tok/1");
    expect(e.texto).toContain("30 minutos");
    expect(e.texto).toContain("só pode ser usado uma vez");
    expect(e.texto).toContain("só o mais novo funciona");
    expect(e.texto).toContain("#/redefinir-senha?token=tok%2F1");
  });

  it("D6: o convite de conta vale 7 dias, leva ao link de criar senha e não traz senha", () => {
    expect(VALIDADE_DO_CONVITE_DE_CONTA_MS).toBe(7 * 24 * 60 * 60 * 1000);
    const e = montarConviteDeConta("abc", {
      empresa: "Empresa <X>",
      papel: "RH",
    });
    expect(e.texto).toContain("#/redefinir-senha?token=abc&convite=1");
    expect(e.texto).toContain("7 dias");
    expect(e.texto).toContain("perfil RH");
    expect(e.html).toContain("Empresa &lt;X&gt;");
    expect(e.texto).not.toMatch(/senha (provisória|inicial|temporária)/i);
    expect(assuntoDoConviteDeConta("Empresa X")).toBe(
      "Sua conta no Evolli para a Empresa X está pronta",
    );
    expect(assuntoDoConviteDeConta(null)).toBe(
      "Sua conta no Evolli está pronta",
    );
  });

  it("a fila recebe a senha com prioridade 'senha' e vencimento em 30 min; o convite, 'convite' e 7 dias", async () => {
    const enfileirar = jest.fn().mockResolvedValue({ id: "e1" });
    const n = new NotificadorDeSenhaPorEmail({ enfileirar } as never);
    const antes = Date.now();
    await n.notifyPasswordResetRequested("a@example.test", "t1");
    await n.notifyAccountInvitation("b@example.test", "t2", {
      empresa: null,
      papel: "Gestor",
    });
    const [senha, convite] = enfileirar.mock.calls.map((c) => c[0]);
    expect(senha.categoria).toBe("senha");
    const s = senha.expiraEm.getTime() - antes;
    expect(s).toBeGreaterThanOrEqual(VALIDADE_DO_LINK_DE_SENHA_MS - 1000);
    expect(s).toBeLessThanOrEqual(VALIDADE_DO_LINK_DE_SENHA_MS + 1000);
    expect(convite.categoria).toBe("convite");
    const c = convite.expiraEm.getTime() - antes;
    expect(c).toBeGreaterThanOrEqual(VALIDADE_DO_CONVITE_DE_CONTA_MS - 1000);
  });
});
