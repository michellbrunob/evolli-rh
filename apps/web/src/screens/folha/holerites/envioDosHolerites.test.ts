import { beforeAll, describe, expect, it, vi } from "vitest";
import { ErroDaFolha } from "../../../api/folhaClient";
import type { ClienteDosHolerites } from "../../../api/holeritesClient";
import { montarZip } from "../../pessoas/importacao/planilhaXlsx";
import { receberArquivos, verificarArquivo } from "./arquivosDoEnvio";
import { ANA, leituraSintetica } from "./dadosDeTeste";
import { guardarHolerites } from "./guardarHolerites";
import { pdfComSenha, pdfDeTeste } from "./pdfDeTeste";
import { usarPdfjs } from "./pdfNoNavegador";

beforeAll(() => {
  usarPdfjs(
    import("pdfjs-dist/legacy/build/pdf.mjs") as unknown as Promise<
      typeof import("pdfjs-dist")
    >,
  );
});

/** O `File` do jsdom não tem `arrayBuffer`. */
const arquivo = (nome: string, bytes: Uint8Array, tamanho = bytes.length) =>
  ({
    name: nome,
    size: tamanho,
    arrayBuffer: async () => bytes.slice().buffer,
  }) as unknown as File;
const texto = (t: string) => new TextEncoder().encode(t);

describe("T258 — arquivos do envio", () => {
  it("aceita PDF pelo conteúdo e diz o que o resto é", async () => {
    const pdf = await pdfDeTeste([[{ t: "Ana", x: 50, y: 100 }]]);
    const r = await receberArquivos([
      arquivo("sem-extensao", pdf),
      arquivo("folha.xlsx", texto("PK...")),
      arquivo("foto.pdf", texto("isto não é um PDF")),
      arquivo("enorme.pdf", pdf, 51 * 1024 * 1024),
      arquivo("quebrado.zip", texto("nada")),
    ]);
    expect(r.map((a) => a.situacao)).toEqual([
      "verificando",
      "office",
      "nao_pdf",
      "grande",
      "zip_quebrado",
    ]);
  });

  it(".zip: abre em ordem natural e ignora sobras do sistema", async () => {
    const pdf = await pdfDeTeste([[]]);
    const zip = montarZip([
      ["pasta/folha 10.pdf", pdf],
      ["pasta/folha 2.pdf", pdf],
      ["__MACOSX/._folha 2.pdf", texto("x")],
      ["leia-me.txt", texto("oi")],
    ]);
    const r = await receberArquivos([arquivo("dezembro.zip", zip)]);
    expect(r.map((a) => [a.nome, a.situacao])).toEqual([
      ["folha 2.pdf", "verificando"],
      ["folha 10.pdf", "verificando"],
      ["leia-me.txt", "nao_pdf"],
    ]);
  });

  it("repetido, já enviado e com senha", async () => {
    const pdf = await pdfDeTeste([[]]);
    const [a, b] = await receberArquivos([
      arquivo("a.pdf", pdf),
      arquivo("b.pdf", pdf),
    ]);
    const um = await verificarArquivo(a!, new Map(), new Map());
    expect(um).toMatchObject({ situacao: "pronto", jaEnviadoEm: null });
    const dois = await verificarArquivo(
      b!,
      new Map([[um.impressao!, "a.pdf"]]),
      new Map(),
    );
    expect(dois).toMatchObject({ situacao: "repetido", igualA: "a.pdf" });
    const denovo = await verificarArquivo(
      b!,
      new Map(),
      new Map([[um.impressao!, "2026-12-01"]]),
    );
    expect(denovo).toMatchObject({
      situacao: "pronto",
      jaEnviadoEm: "2026-12-01",
    });

    const [s] = await receberArquivos([
      arquivo("s.pdf", pdfComSenha("Ana", "abc123")),
    ]);
    const pede = await verificarArquivo(s!, new Map(), new Map());
    expect(pede.situacao).toBe("senha");
    expect(
      (await verificarArquivo(pede, new Map(), new Map(), "x")).situacao,
    ).toBe("senha_incorreta");
    expect(
      (await verificarArquivo(pede, new Map(), new Map(), "abc123")).situacao,
    ).toBe("pronto");
  });
});

describe("T258 — guardar os holerites", () => {
  const item = (id: string) => ({
    id,
    colaboradorId: ANA,
    partes: [{ arquivo: 0, pagina: 2, recorte: null }],
    leitura: leituraSintetica(),
  });
  const base = {
    folhaId: "f1",
    tipo: "mensal" as const,
    origem: "contabilidade" as const,
    arquivos: [{ nome: "x.pdf", paginas: 2, tamanho: 10, impressao: "a" }],
    esperas: [0, 0],
  };

  it("conexão que cai é tentada de novo com o mesmo id; recusa, não", async () => {
    const enviarItem = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("rede"))
      .mockResolvedValueOnce({ holeriteId: "h1" })
      .mockRejectedValue(new ErroDaFolha(409, { codigo: "folha_fechada" }));
    const cliente = {
      iniciarEnvio: vi.fn().mockResolvedValue({ envioId: "e1" }),
      enviarItem,
    } as unknown as ClienteDosHolerites;
    const aoAvancar = vi.fn();
    const r1 = await guardarHolerites({
      ...base,
      cliente,
      itens: [item("h1")],
      montar: async () => new Uint8Array([1]),
      aoAvancar,
    });
    expect(r1).toMatchObject({ envioId: "e1", guardados: 1, falhas: [] });
    expect(enviarItem.mock.calls.map((c) => c[2])).toEqual(["h1", "h1"]);
    expect(enviarItem.mock.calls[0]![4]).toMatchObject({
      colaboradorId: ANA,
      paginas: [2],
      arquivo: "x.pdf",
    });
    expect(aoAvancar).toHaveBeenLastCalledWith(1);

    const r2 = await guardarHolerites({
      ...base,
      cliente,
      itens: [item("h2")],
      montar: async () => new Uint8Array([1]),
      envioId: "e1",
    });
    expect(r2.falhas).toHaveLength(1);
    expect(enviarItem).toHaveBeenCalledTimes(3);
    expect(cliente.iniciarEnvio).toHaveBeenCalledTimes(1);
  });

  it("servidor fora não é chamado de queda de conexão", async () => {
    const motivo = async (erro: unknown) =>
      (
        await guardarHolerites({
          ...base,
          esperas: [],
          cliente: {
            iniciarEnvio: vi.fn().mockResolvedValue({ envioId: "e1" }),
            enviarItem: vi.fn().mockRejectedValue(erro),
          } as unknown as ClienteDosHolerites,
          itens: [item("h1")],
          montar: async () => new Uint8Array([1]),
        })
      ).falhas[0]!.motivo;
    expect(await motivo(new ErroDaFolha(503, {}))).toMatch(/^O servidor/);
    expect(await motivo(new TypeError("rede"))).toMatch(/^A conexão caiu/);
  });

  it("PDF de uma pessoa acima do limite não sobe", async () => {
    const cliente = {
      iniciarEnvio: vi.fn().mockResolvedValue({ envioId: "e1" }),
      enviarItem: vi.fn(),
    } as unknown as ClienteDosHolerites;
    const r = await guardarHolerites({
      ...base,
      cliente,
      itens: [item("h1")],
      montar: async () => new Uint8Array(10 * 1024 * 1024 + 1),
    });
    expect(r.falhas).toHaveLength(1);
    expect(cliente.enviarItem).not.toHaveBeenCalled();
  });
});
