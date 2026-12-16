/**
 * T261 — a release gravada pelo build: o mesmo valor no código e no
 * `versao.json`, com a data da versão em Novidades.
 */
import { describe, expect, it } from "vitest";
import { arquivoDaVersao, releaseDoBuild } from "../../releaseDoBuild";
import { lerReleaseDoServidor } from "../api/versaoClient";
import { NOVIDADES } from "./novidades";

const BASE = {
  versao: "1.0.0",
  sha: "abc1234",
  agora: new Date("2027-03-01T14:05:09Z"),
};

describe("releaseDoBuild", () => {
  it("sem variáveis: versão + SHA e a data da versão em Novidades", () => {
    expect(releaseDoBuild({}, BASE)).toEqual({
      versao: "1.0.0",
      releaseId: "v1.0.0+abc1234",
      publicadaEm: NOVIDADES.find((n) => n.versao === "1.0.0")!.data,
    });
  });

  it("versão fora de Novidades: a data do build; sem git: a hora do build", () => {
    expect(releaseDoBuild({}, { ...BASE, versao: "9.9.9", sha: null })).toEqual(
      {
        versao: "9.9.9",
        releaseId: "v9.9.9+20270301140509",
        publicadaEm: "2027-03-01",
      },
    );
  });

  it("sem git, dois deploys nunca têm o mesmo identificador", () => {
    const semGit = { ...BASE, sha: null };
    const depois = { ...semGit, agora: new Date("2027-03-01T14:05:10Z") };
    expect(releaseDoBuild({}, semGit).releaseId).not.toBe(
      releaseDoBuild({}, depois).releaseId,
    );
  });

  it("as variáveis do deploy continuam valendo", () => {
    expect(
      releaseDoBuild(
        { EVOLLI_RELEASE_ID: "v1.0.0+vps", EVOLLI_RELEASE_DATE: "2026-12-31" },
        BASE,
      ),
    ).toEqual({
      versao: "1.0.0",
      releaseId: "v1.0.0+vps",
      publicadaEm: "2026-12-31",
    });
  });

  it("valor fora da forma derruba o build", () => {
    expect(() =>
      releaseDoBuild({ EVOLLI_RELEASE_ID: "<script>" }, BASE),
    ).toThrow(/EVOLLI_RELEASE_ID/);
    expect(() =>
      releaseDoBuild({ EVOLLI_RELEASE_DATE: "31/12/2026" }, BASE),
    ).toThrow(/EVOLLI_RELEASE_DATE/);
  });
});

describe("arquivoDaVersao", () => {
  it("só no build, publica versao.json que a tela sabe ler", () => {
    const release = releaseDoBuild({}, BASE);
    const plugin = arquivoDaVersao(release);
    expect(plugin.apply).toBe("build");
    const emitidos: { fileName?: string; source?: unknown }[] = [];
    (
      plugin.generateBundle as unknown as (this: {
        emitFile: (a: { fileName?: string; source?: unknown }) => void;
      }) => void
    ).call({ emitFile: (a) => emitidos.push(a) });
    expect(emitidos).toHaveLength(1);
    expect(emitidos[0]!.fileName).toBe("versao.json");
    expect(
      lerReleaseDoServidor(JSON.parse(String(emitidos[0]!.source))),
    ).toEqual(release);
  });
});
