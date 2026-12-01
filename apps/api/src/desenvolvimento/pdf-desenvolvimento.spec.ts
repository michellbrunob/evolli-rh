import {
  nomeDoArquivo,
  pdfDaReuniao,
  pdfDosPdis,
  type PdiParaPdf,
} from "./pdf-desenvolvimento";
import { textoDoHtml } from "../common/pdf/relatorio-pdf";

/** T222 — o PDF do PDI e da 1:1 (dados sintéticos). */
const texto = (b: Uint8Array) => Buffer.from(b).toString("latin1");

const PDI: PdiParaPdf = {
  titulo: "Crescer como analista",
  estado: "em_andamento",
  colaborador: { nome: "Ana Sintetica" },
  gestorResponsavel: { nome: "Gestora Exemplo" },
  inicio: "2026-12-01",
  fim: "2027-02-28",
  progresso: 40,
  descricao: null,
  categorias: [
    {
      nome: "Resultados",
      pontos: [
        {
          numero: 1,
          titulo: "Bater a meta",
          prazo: "2027-01-31",
          progresso: 50,
          entregaveis: [
            { titulo: "Plano de contas", peso: 50, estado: "concluido" },
          ],
        },
      ],
    },
  ],
  conversas: [
    {
      numero: 1,
      situacao: "realizada",
      data: "2026-12-10",
      andamento: "no_ritmo",
      texto: "Conversa sobre a meta",
    },
  ],
};

describe("T222 — PDF do PDI e da 1:1", () => {
  it("PDI: empresa no topo, dados, plano e conversas; um PDF válido", () => {
    const b = pdfDosPdis("Empresa Sintetica", [PDI]);
    const t = texto(b);
    expect(t.startsWith("%PDF-1.4")).toBe(true);
    expect(t.trimEnd().endsWith("%%EOF")).toBe(true);
    for (const s of [
      "Empresa Sintetica",
      "Crescer como analista",
      "Ana Sintetica",
      "Gestora Exemplo",
      "Bater a meta",
      "Plano de contas",
      "Conversa sobre a meta",
    ])
      expect(t).toContain(s);
  });

  it("vários PDIs: um por página", () => {
    const t = texto(
      pdfDosPdis("E", [PDI, { ...PDI, titulo: "Segundo plano" }]),
    );
    expect(t).toContain("/Count 2");
    expect(t).toContain("Segundo plano");
  });

  it("a nota privada nunca entra, mesmo se vier no objeto", () => {
    const comNota = {
      ...PDI,
      conversas: [{ ...PDI.conversas[0]!, notaPrivada: "SEGREDO-PDI" }],
    } as unknown as PdiParaPdf;
    expect(texto(pdfDosPdis("E", [comNota]))).not.toContain("SEGREDO");
    const reuniao = {
      colaborador: { nome: "Ana Sintetica", cargo: null },
      gestor: { nome: "Gestora Exemplo" },
      data: "2026-12-01",
      horario: "09:30",
      comentarios: "<p><strong>Metas</strong></p><ul><li>um</li></ul>",
      notaPrivada: "<p>SEGREDO-1A1</p>",
      registradaPor: { nome: "RH Exemplo" },
      entregaveis: [
        {
          titulo: "Revisar o relatorio",
          responsavel: "colaborador",
          prazo: null,
          concluidoEm: null,
          comentarios: [{ texto: "ok", autor: { nome: "RH" } }],
        },
      ],
    };
    const t = texto(pdfDaReuniao("Empresa Sintetica", reuniao));
    expect(t).not.toContain("SEGREDO");
    expect(t).toContain("Metas");
    expect(t).toContain("Revisar o relatorio");
    expect(t).toContain("Gestora Exemplo");
  });

  it("texto do HTML limpo e nome do arquivo", () => {
    expect(
      textoDoHtml("<p>a &amp; b</p><ul><li>um</li><li>dois</li></ul>"),
    ).toBe("a & b\n• um\n• dois");
    expect(nomeDoArquivo("PDI — Ana Lima")).toBe("pdi-ana-lima.pdf");
  });
});
