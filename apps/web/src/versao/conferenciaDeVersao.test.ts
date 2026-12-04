/**
 * T227 — a conferência da versão publicada: quando avisa, quando fica em
 * silêncio, o intervalo mínimo e a marca de "já avisada".
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReleaseDoServidor } from "../api/versaoClient";
import {
  ConferenciaDeVersao,
  INTERVALO_MINIMO_MS,
  esquecerReleasesAvisadas,
  marcarComoAvisada,
  type ReleaseNova,
} from "./conferenciaDeVersao";

const BUNDLE = "v1.0.0+aaa1111";
const NOVA: ReleaseDoServidor = {
  versao: "1.0.1",
  releaseId: "v1.0.1+bbb2222",
  publicadaEm: "2026-12-10",
};

function montar(
  buscar: () => Promise<ReleaseDoServidor | null>,
  relogio = { t: 0 },
) {
  const resultados: (ReleaseNova | null)[] = [];
  const conferencia = new ConferenciaDeVersao({
    releaseIdDoBundle: BUNDLE,
    buscar,
    aoConferir: (r) => resultados.push(r),
    agora: () => relogio.t,
  });
  return { conferencia, resultados, relogio };
}

afterEach(() => esquecerReleasesAvisadas());

describe("ConferenciaDeVersao", () => {
  it("informa a release nova quando o identificador do servidor é outro", async () => {
    const { conferencia, resultados } = montar(async () => NOVA);
    await conferencia.conferir("inicio");
    expect(resultados).toEqual([NOVA]);
  });

  it("mesma release do bundle: informa que não há nova (ex.: reversão)", async () => {
    const { conferencia, resultados } = montar(async () => ({
      ...NOVA,
      releaseId: BUNDLE,
    }));
    await conferencia.conferir("inicio");
    expect(resultados).toEqual([null]);
  });

  it("servidor sem identificador configurado não gera aviso", async () => {
    const { conferencia, resultados } = montar(async () => ({
      ...NOVA,
      releaseId: null,
    }));
    await conferencia.conferir("inicio");
    expect(resultados).toEqual([]);
  });

  it("falha de rede é silenciosa: não lança e não informa nada", async () => {
    const { conferencia, resultados } = montar(() =>
      Promise.reject(new TypeError("Failed to fetch")),
    );
    await expect(conferencia.conferir("inicio")).resolves.toBeUndefined();
    expect(resultados).toEqual([]);
  });

  it("resposta inválida (null do cliente) não informa nada", async () => {
    const { conferencia, resultados } = montar(async () => null);
    await conferencia.conferir("foco");
    expect(resultados).toEqual([]);
  });

  it("foco e rota respeitam o intervalo mínimo; a periódica, não", async () => {
    const buscar = vi.fn(async () => NOVA);
    const { conferencia, relogio } = montar(buscar);
    await conferencia.conferir("inicio");
    relogio.t = 10_000;
    await conferencia.conferir("foco");
    await conferencia.conferir("rota");
    expect(buscar).toHaveBeenCalledTimes(1);
    await conferencia.conferir("periodica");
    expect(buscar).toHaveBeenCalledTimes(2);
    relogio.t = 10_000 + INTERVALO_MINIMO_MS;
    await conferencia.conferir("rota");
    expect(buscar).toHaveBeenCalledTimes(3);
  });

  it("uma conferência por vez", async () => {
    let soltar: (r: ReleaseDoServidor) => void = () => undefined;
    const buscar = vi.fn(
      () => new Promise<ReleaseDoServidor>((ok) => (soltar = ok)),
    );
    const { conferencia } = montar(buscar);
    const primeira = conferencia.conferir("inicio");
    await conferencia.conferir("periodica");
    expect(buscar).toHaveBeenCalledTimes(1);
    soltar(NOVA);
    await primeira;
  });
});

describe("marcarComoAvisada", () => {
  it("só a primeira vez de cada release na sessão", () => {
    expect(marcarComoAvisada("v1.0.1+bbb2222")).toBe(true);
    expect(marcarComoAvisada("v1.0.1+bbb2222")).toBe(false);
    expect(marcarComoAvisada("v1.0.2+ccc3333")).toBe(true);
  });
});
