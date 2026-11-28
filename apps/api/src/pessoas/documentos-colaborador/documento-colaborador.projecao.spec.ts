import { projetarDocumento } from "./documento-colaborador.projecao";

const documento = {
  id: "d1",
  categoria: "outros" as const,
  nomeOutros: "Contrato de experiência",
};
const versao = {
  estado: "aprovado" as const,
  formato: "docx" as const,
  tamanhoBytes: 2048,
  numero: 2,
  criadoEm: new Date("2026-11-28T13:45:00.000Z"),
  verificadoEm: new Date("2026-11-28T13:45:01.000Z"),
  nomeOriginal: "contrato-experiencia.docx",
  enviadaPor: { nomeExibicao: "Ana Souza", role: "rh" as const },
};

describe("projetarDocumento (T217)", () => {
  it("traz o nome original, quem enviou (nome e papel) e a data da versão", () => {
    expect(
      projetarDocumento(documento, versao, { mostrarNomes: true }),
    ).toEqual({
      id: "d1",
      categoria: "outros",
      nome: "Contrato de experiência",
      nomeArquivo: "contrato-experiencia.docx",
      enviadoPor: { nome: "Ana Souza", papel: "rh" },
      estado: "aprovado",
      formato: "docx",
      tamanhoBytes: 2048,
      versao: 2,
      enviadoEm: "2026-11-28T13:45:00.000Z",
      verificadoEm: "2026-11-28T13:45:01.000Z",
      // T217 (frente B) — sem tipo próprio e, sem revisão informada, do RH e
      // aprovado.
      tipoPersonalizadoId: null,
      origem: "rh",
      revisao: { situacao: "aprovado", motivo: null, revisadoEm: null },
    });
  });

  it("master técnico: sem o nome livre e sem o nome do arquivo, mas vê quem enviou", () => {
    const dto = projetarDocumento(documento, versao, { mostrarNomes: false });
    expect(dto.nome).toBeNull();
    expect(dto.nomeArquivo).toBeNull();
    expect(dto.enviadoPor).toEqual({ nome: "Ana Souza", papel: "rh" });
  });

  it("conta sem nome de exibição: só o papel", () => {
    const dto = projetarDocumento(
      documento,
      { ...versao, enviadaPor: { nomeExibicao: null, role: "dp" as const } },
      { mostrarNomes: true },
    );
    expect(dto.enviadoPor).toEqual({ nome: null, papel: "dp" });
  });

  it("versão anterior à T217 (sem nome original): nomeArquivo nulo", () => {
    const dto = projetarDocumento(
      documento,
      { ...versao, nomeOriginal: null },
      { mostrarNomes: true },
    );
    expect(dto.nomeArquivo).toBeNull();
    expect(dto.nome).toBe("Contrato de experiência");
  });

  it("autor ausente: enviadoPor nulo", () => {
    const dto = projetarDocumento(
      documento,
      { ...versao, enviadaPor: null },
      { mostrarNomes: true },
    );
    expect(dto.enviadoPor).toBeNull();
  });

  it("verificação ainda não feita: verificadoEm nulo", () => {
    const dto = projetarDocumento(
      documento,
      { ...versao, estado: "em_verificacao" as const, verificadoEm: null },
      { mostrarNomes: true },
    );
    expect(dto.verificadoEm).toBeNull();
    expect(dto.estado).toBe("em_verificacao");
  });

  it("T217 — tipo próprio: o nome do tipo sai para todos, inclusive o master", () => {
    const proprio = {
      id: "d2",
      categoria: "personalizado" as const,
      nomeOutros: null,
      tipoPersonalizadoId: "t1",
      tipoPersonalizado: { nome: "Certificado de NR-35" },
    };
    for (const mostrarNomes of [true, false]) {
      const dto = projetarDocumento(proprio, versao, { mostrarNomes });
      expect(dto.nome).toBe("Certificado de NR-35");
      expect(dto.tipoPersonalizadoId).toBe("t1");
    }
  });

  it("T217 — revisão: origem, situação e data; o motivo não vai ao master", () => {
    const comRevisao = {
      ...versao,
      origem: "portal" as const,
      revisao: "correcao_pedida" as const,
      motivoRevisao: "Falta o verso.",
      revisadoEm: new Date("2026-11-28T14:00:00.000Z"),
    };
    expect(
      projetarDocumento(documento, comRevisao, { mostrarNomes: true }),
    ).toMatchObject({
      origem: "portal",
      revisao: {
        situacao: "correcao_pedida",
        motivo: "Falta o verso.",
        revisadoEm: "2026-11-28T14:00:00.000Z",
      },
    });
    expect(
      projetarDocumento(documento, comRevisao, { mostrarNomes: false }).revisao
        .motivo,
    ).toBeNull();
  });
});
