import { releaseAtual } from "./release-atual";

describe("releaseAtual (T227 — metadados públicos da release)", () => {
  it("devolve versão, identificador e data do ambiente", () => {
    expect(
      releaseAtual({
        APP_VERSION: "1.0.0",
        EVOLLI_RELEASE_ID: "v1.0.0+abc1234",
        EVOLLI_RELEASE_DATE: "2026-12-09",
      }),
    ).toEqual({
      versao: "1.0.0",
      releaseId: "v1.0.0+abc1234",
      publicadaEm: "2026-12-09",
    });
  });

  it("sem identificador configurado, devolve null (nenhum aviso falso)", () => {
    expect(releaseAtual({ APP_VERSION: "1.0.0" })).toEqual({
      versao: "1.0.0",
      releaseId: null,
      publicadaEm: null,
    });
  });

  it("valor fora da forma vira null, nunca é repassado", () => {
    expect(
      releaseAtual({
        APP_VERSION: "1.0.0; rm -rf",
        EVOLLI_RELEASE_ID: "<script>alert(1)</script>",
        EVOLLI_RELEASE_DATE: "2026-13-45",
      }),
    ).toEqual({ versao: null, releaseId: null, publicadaEm: null });
  });

  it("identificador longo demais é recusado", () => {
    expect(
      releaseAtual({ EVOLLI_RELEASE_ID: `v1.0.0+${"a".repeat(80)}` }).releaseId,
    ).toBeNull();
  });

  it("espaços nas pontas são ignorados", () => {
    expect(
      releaseAtual({
        APP_VERSION: " 1.0.1 ",
        EVOLLI_RELEASE_ID: " v1.0.1+def5678 ",
        EVOLLI_RELEASE_DATE: " 2026-12-10 ",
      }),
    ).toEqual({
      versao: "1.0.1",
      releaseId: "v1.0.1+def5678",
      publicadaEm: "2026-12-10",
    });
  });

  it("só devolve as três chaves, mesmo com outras variáveis no ambiente", () => {
    const fontes = {
      APP_VERSION: "1.0.0",
      EVOLLI_RELEASE_ID: "v1.0.0+abc1234",
      DATABASE_URL: "postgresql://usuario:segredo@host/db",
      SMTP_PASSWORD: "segredo",
    };
    const release = releaseAtual(fontes);
    expect(Object.keys(release).sort()).toEqual([
      "publicadaEm",
      "releaseId",
      "versao",
    ]);
    expect(JSON.stringify(release)).not.toContain("segredo");
  });
});
