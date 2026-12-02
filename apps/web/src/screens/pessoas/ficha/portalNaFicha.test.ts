import { describe, expect, it } from "vitest";
import {
  diasParaExpirar,
  quandoFoiOAcesso,
  textoDaConta,
  textoDoConviteEnviado,
  textoDoPrazo,
} from "./portalNaFicha";

// 02/12/2026 15:00 em São Paulo (UTC−3).
const AGORA = new Date("2026-12-02T18:00:00Z");

describe("T224 — Portal na ficha", () => {
  it("último acesso: hoje, ontem ou a data", () => {
    expect(quandoFoiOAcesso("2026-12-02T17:05:00Z", AGORA)).toBe(
      "hoje às 14:05",
    );
    expect(quandoFoiOAcesso("2026-12-01T12:10:00Z", AGORA)).toBe(
      "ontem às 09:10",
    );
    expect(quandoFoiOAcesso("2026-11-03T11:00:00Z", AGORA)).toBe(
      "03/11/2026 às 08:00",
    );
  });

  it("conta: criação e último acesso; sem acesso", () => {
    expect(
      textoDaConta("2026-11-30T13:00:00Z", "2026-12-02T17:05:00Z", AGORA),
    ).toBe("Criou a conta em 30/11/2026 · último acesso hoje às 14:05");
    expect(textoDaConta("2026-11-30T13:00:00Z", null, AGORA)).toBe(
      "Criou a conta em 30/11/2026 · ainda sem acesso",
    );
    expect(textoDaConta(null, null, AGORA)).toBeNull();
  });

  it("prazo do convite com plural", () => {
    expect(diasParaExpirar("2026-12-03T17:00:00Z", AGORA)).toBe(1);
    expect(textoDoPrazo("2026-12-03T17:00:00Z", AGORA)).toBe("Expira em 1 dia");
    expect(textoDoPrazo("2026-12-08T18:00:00Z", AGORA)).toBe(
      "Expira em 6 dias",
    );
    expect(textoDoPrazo("2026-12-01T18:00:00Z", AGORA)).toBe("Expira hoje");
  });

  it("convite enviado: data, e-mail e prazo", () => {
    expect(
      textoDoConviteEnviado(
        "2026-12-02T12:00:00Z",
        "ana@exemplo.test",
        "2026-12-09T12:00:00Z",
        AGORA,
      ),
    ).toBe("Enviado em 02/12/2026 para ana@exemplo.test · expira em 7 dias");
  });
});
