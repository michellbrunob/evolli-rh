import { describe, expect, it } from "vitest";
import {
  codigoLegivel,
  rotuloDoModeloDeEscala,
  rotuloDoTipo,
} from "./textosDoPortal";

describe("P-01 — o Portal nunca mostra o código cru do banco", () => {
  it("modelo de escala pelo nome do cadastro", () => {
    expect(rotuloDoModeloDeEscala("semana_espanhola")).toBe("Semana espanhola");
    expect(rotuloDoModeloDeEscala("5x2")).toBe("5x2");
    expect(rotuloDoModeloDeEscala("fim_de_semana")).toBe("Fim de semana");
    expect(rotuloDoModeloDeEscala("modelo_novo_x")).toBe("Modelo novo x");
    expect(rotuloDoModeloDeEscala(null)).toBe("");
  });

  it("código sem rótulo: sem '_' e com maiúscula", () => {
    expect(codigoLegivel("licenca_paternidade")).toBe("Licenca paternidade");
    expect(rotuloDoTipo("tipo_desconhecido")).toBe("Tipo desconhecido");
  });
});
