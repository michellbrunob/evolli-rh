/**
 * T247 (AJ-03) — uma consulta que falha por instabilidade do servidor (5xx,
 * 429 ou rede) é repetida algumas vezes antes de desistir; recusa do próprio
 * pedido (4xx) não se repete.
 */
import { describe, expect, it, vi } from "vitest";
import { comNovaTentativa, falhaPassageira } from "./novaTentativa";

class ErroComStatus extends Error {
  constructor(readonly status: number) {
    super(`status ${status}`);
  }
}

const SEM_ESPERA = [0, 0];

describe("falhaPassageira", () => {
  it.each([
    [new ErroComStatus(500), true],
    [new ErroComStatus(503), true],
    [new ErroComStatus(429), true],
    [new TypeError("Failed to fetch"), true],
    [new ErroComStatus(401), false],
    [new ErroComStatus(403), false],
    [new ErroComStatus(404), false],
    [new Error("outra"), false],
  ])("%s → %s", (erro, esperado) => {
    expect(falhaPassageira(erro)).toBe(esperado);
  });
});

describe("comNovaTentativa", () => {
  it("falha passageira e depois sucesso: devolve o resultado", async () => {
    const chamada = vi
      .fn()
      .mockRejectedValueOnce(new ErroComStatus(500))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce("ok");
    await expect(comNovaTentativa(chamada, SEM_ESPERA)).resolves.toBe("ok");
    expect(chamada).toHaveBeenCalledTimes(3);
  });

  it("falha passageira em todas: desiste depois das esperas e repassa o erro", async () => {
    const chamada = vi.fn().mockRejectedValue(new ErroComStatus(500));
    await expect(comNovaTentativa(chamada, SEM_ESPERA)).rejects.toMatchObject({
      status: 500,
    });
    expect(chamada).toHaveBeenCalledTimes(3);
  });

  it("recusa do pedido (4xx) não se repete", async () => {
    const chamada = vi.fn().mockRejectedValue(new ErroComStatus(403));
    await expect(comNovaTentativa(chamada, SEM_ESPERA)).rejects.toMatchObject({
      status: 403,
    });
    expect(chamada).toHaveBeenCalledTimes(1);
  });
});
