/** T227/T261 — `versao.json` do build: nunca lança, nunca guarda cache. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { buscarReleaseDoServidor, lerReleaseDoServidor } from "./versaoClient";

const CORPO = {
  versao: "1.0.1",
  releaseId: "v1.0.1+bbb2222",
  publicadaEm: "2026-12-10",
};

afterEach(() => vi.unstubAllGlobals());

describe("buscarReleaseDoServidor", () => {
  it("lê a release com no-store e sem corpo", async () => {
    const fetchSimulado = vi.fn(
      async () => new Response(JSON.stringify(CORPO), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchSimulado);
    await expect(buscarReleaseDoServidor()).resolves.toEqual(CORPO);
    expect(fetchSimulado).toHaveBeenCalledWith("/versao.json", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
  });

  it("falha de rede vira null", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    await expect(buscarReleaseDoServidor()).resolves.toBeNull();
  });

  it("status diferente de 200 vira null", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
    await expect(buscarReleaseDoServidor()).resolves.toBeNull();
  });

  it("corpo que não é JSON vira null", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>", { status: 200 })),
    );
    await expect(buscarReleaseDoServidor()).resolves.toBeNull();
  });
});

describe("lerReleaseDoServidor", () => {
  it("aceita null nas três chaves", () => {
    expect(
      lerReleaseDoServidor({
        versao: null,
        releaseId: null,
        publicadaEm: null,
      }),
    ).toEqual({ versao: null, releaseId: null, publicadaEm: null });
  });

  it("recusa forma errada", () => {
    expect(lerReleaseDoServidor(null)).toBeNull();
    expect(lerReleaseDoServidor({ ...CORPO, releaseId: 42 })).toBeNull();
    expect(lerReleaseDoServidor({ versao: "1.0.1" })).toBeNull();
    expect(
      lerReleaseDoServidor({ ...CORPO, releaseId: "x".repeat(65) }),
    ).toBeNull();
  });

  it("só devolve as três chaves", () => {
    expect(
      Object.keys(lerReleaseDoServidor({ ...CORPO, extra: "x" }) ?? {}).sort(),
    ).toEqual(["publicadaEm", "releaseId", "versao"]);
  });
});
