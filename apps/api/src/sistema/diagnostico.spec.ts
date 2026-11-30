import { antivirus, armazenamento, variaveis } from "./diagnostico";

describe("T221 — diagnóstico sem valores", () => {
  it("só diz se a variável está presente, nunca o valor", () => {
    const r = variaveis({ A: "segredo-sintetico", B: " " }, ["A", "B", "C"]);
    expect(r).toEqual([
      { nome: "A", presente: true },
      { nome: "B", presente: false },
      { nome: "C", presente: false },
    ]);
    expect(JSON.stringify(r)).not.toContain("segredo-sintetico");
  });

  it("R2 configurado com conta ou endpoint, chave, segredo e bucket", () => {
    const base = {
      R2_ACCESS_KEY_ID: "x",
      R2_SECRET_ACCESS_KEY: "y",
      R2_BUCKET: "z",
    };
    expect(armazenamento(base).estado).toBe("nao_configurado");
    expect(armazenamento({ ...base, R2_ACCOUNT_ID: "c" }).estado).toBe(
      "configurado",
    );
    expect(armazenamento({ ...base, R2_ENDPOINT: "e" }).estado).toBe(
      "configurado",
    );
    expect(
      armazenamento({ EVOLLI_DOCUMENTOS_ARMAZENAMENTO: "memoria" }).modo,
    ).toBe("memoria");
    expect(
      JSON.stringify(armazenamento({ ...base, R2_ACCOUNT_ID: "c" })),
    ).not.toMatch(/"x"|"y"|"z"/);
  });

  it("antivírus: ClamAV com host e porta; o falso aparece como falso", () => {
    expect(antivirus({}).estado).toBe("nao_configurado");
    expect(antivirus({ CLAMAV_HOST: "h", CLAMAV_PORT: "1" }).estado).toBe(
      "configurado",
    );
    expect(antivirus({ EVOLLI_DOCUMENTOS_VERIFICADOR: "falso" }).estado).toBe(
      "falso",
    );
  });
});
