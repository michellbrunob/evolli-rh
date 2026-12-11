import { describe, expect, it } from "vitest";
import { resumirNavegador, textoDoTempoParado } from "./sessoesNoSistema";

describe("T253 — navegador resumido", () => {
  it.each([
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Chrome no Windows",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      "Edge no Windows",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
      "Safari no macOS",
    ],
    [
      "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
      "Firefox no Linux",
    ],
    [
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      "Chrome no Android",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      "Safari no iOS",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0",
      "Opera no Windows",
    ],
  ])("%s → %s", (agente, esperado) => {
    expect(resumirNavegador(agente)).toBe(esperado);
  });

  it("só o sistema, quando o navegador é desconhecido", () => {
    expect(resumirNavegador("Ferramenta/1.0 (Windows NT 10.0)")).toBe(
      "Windows",
    );
  });

  it("desconhecido por inteiro: o próprio texto", () => {
    expect(resumirNavegador("NavegadorSintetico/1.0")).toBe(
      "NavegadorSintetico/1.0",
    );
  });

  it("sem navegador informado", () => {
    expect(resumirNavegador(null)).toBe("Não informado");
    expect(resumirNavegador("   ")).toBe("Não informado");
  });
});

describe("T253 — tempo sem atividade", () => {
  it("menos de 1 min: agora", () => {
    expect(textoDoTempoParado(0)).toBe("agora");
    expect(textoDoTempoParado(59)).toBe("agora");
  });

  it("em minutos inteiros", () => {
    expect(textoDoTempoParado(60)).toBe("há 1 min");
    expect(textoDoTempoParado(12 * 60 + 59)).toBe("há 12 min");
  });

  it("a partir de 1 hora, horas e minutos", () => {
    expect(textoDoTempoParado(3_600)).toBe("há 1 h");
    expect(textoDoTempoParado(3_600 + 5 * 60)).toBe("há 1 h 5 min");
  });
});
