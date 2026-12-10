/**
 * T247 (AJ-02) — hash e UUID sem depender de contexto seguro: a homologação
 * é aberta pela rede em http, onde o navegador não expõe `crypto.subtle` nem
 * `crypto.randomUUID`. O resultado tem de ser idêntico ao da Web Crypto.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { sha256, sha256Hex, uuidAleatorio } from "./criptografiaLocal";

const hex = (b: Uint8Array) =>
  [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

const ENTRADAS = [
  "",
  "abc",
  "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
  "a".repeat(55),
  "a".repeat(56),
  "a".repeat(64),
  "a".repeat(1000),
  "evolli-importacao-v1 emp-1 joao da silva 1990-05-15 M-2",
  "Ação, coração e ç — 日本",
];

/** O navegador fora de contexto seguro: só `getRandomValues`. */
function semContextoSeguro() {
  const original = globalThis.crypto;
  vi.stubGlobal("crypto", {
    getRandomValues: original.getRandomValues.bind(original),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sha256", () => {
  it("vetores conhecidos", async () => {
    semContextoSeguro();
    expect(await sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it.each(ENTRADAS)(
    "sem contexto seguro dá o mesmo resumo da Web Crypto (%#)",
    async (texto) => {
      const bytes = new TextEncoder().encode(texto);
      const esperado = hex(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      );
      semContextoSeguro();
      expect(hex(await sha256(bytes))).toBe(esperado);
    },
  );
});

describe("uuidAleatorio", () => {
  it("sem randomUUID, monta um UUID v4 com getRandomValues", () => {
    semContextoSeguro();
    const a = uuidAleatorio();
    expect(a).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(uuidAleatorio()).not.toBe(a);
  });
});
