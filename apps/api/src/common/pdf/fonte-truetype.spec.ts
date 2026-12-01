import { inflateSync } from "node:zlib";
import { DocumentoPdf, comFontes, larguraDoTexto } from "./pdf-simples";
import {
  ascii85,
  fonteEmbutida,
  lerFonte,
  subconjunto,
} from "./fonte-truetype";
import {
  PARKINSANS_REGULAR,
  PARKINSANS_SEMINEGRITO,
} from "./fontes/parkinsans";

/** T223 — a Parkinsans (fonte do sistema) embutida nos PDFs. */
function deAscii85(s: string): Buffer {
  const limpo = s.replace(/\s/g, "").replace(/~>$/, "");
  const bytes: number[] = [];
  let grupo: number[] = [];
  for (const c of limpo) {
    if (c === "z" && grupo.length === 0) {
      bytes.push(0, 0, 0, 0);
      continue;
    }
    grupo.push(c.charCodeAt(0) - 33);
    if (grupo.length === 5) {
      const n = grupo.reduce((a, v) => a * 85 + v, 0);
      bytes.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
      grupo = [];
    }
  }
  if (grupo.length) {
    const k = grupo.length;
    while (grupo.length < 5) grupo.push(84);
    const n = grupo.reduce((a, v) => a * 85 + v, 0);
    bytes.push(
      ...[(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].slice(
        0,
        k - 1,
      ),
    );
  }
  return Buffer.from(bytes);
}

describe("T223 — fonte TrueType embutida", () => {
  const fonte = lerFonte(PARKINSANS_REGULAR);

  it("lê a fonte: nome, unidades e os acentos e sinais usados", () => {
    expect(fonte.nomePostScript).toBe("Parkinsans-Regular");
    expect(lerFonte(PARKINSANS_SEMINEGRITO).nomePostScript).toBe(
      "Parkinsans-SemiBold",
    );
    for (const c of "áéíóúâêôãõçÁÉÍÓÚÇ—–·÷×−º•") {
      expect([c, fonte.glifoDe.has(c.codePointAt(0)!)]).toEqual([c, true]);
    }
  });

  it("subconjunto: menor, com os glifos usados e os outros vazios", () => {
    const a = fonte.glifoDe.get(0x61)!;
    const sub = subconjunto(fonte, new Set([a]));
    expect(sub.length).toBeLessThan(fonte.bytes.length);
    const sub2 = lerFonte(sub.toString("base64"));
    expect(sub2.loca[a + 1]! - sub2.loca[a]!).toBeGreaterThan(0);
    const b = fonte.glifoDe.get(0x62)!;
    expect(sub2.loca[b + 1]! - sub2.loca[b]!).toBe(0);
  });

  it("ASCII85 volta aos mesmos bytes", () => {
    const dados = Buffer.from([0, 0, 0, 0, 1, 2, 3, 250, 251, 7]);
    expect(deAscii85(ascii85(dados))).toEqual(dados);
  });

  it("no documento: texto em glifos, larguras da fonte e a fonte comprimida", () => {
    const fontes = {
      normal: fonteEmbutida(fonte),
      negrito: fonteEmbutida(lerFonte(PARKINSANS_SEMINEGRITO)),
    };
    const doc = new DocumentoPdf("t", fontes);
    const p = doc.novaPagina(true);
    p.texto(10, 10, "Ação");
    expect(p.operacoes[0]).toMatch(/<[0-9A-F]{16}> Tj/);
    const helvetica = larguraDoTexto("Relatório", 10);
    const parkinsans = comFontes(fontes, () => larguraDoTexto("Relatório", 10));
    expect(parkinsans).not.toBeCloseTo(helvetica, 1);
    const pdf = Buffer.from(doc.bytes()).toString("latin1");
    const m =
      /\/Length1 (\d+) \/Filter \[\/ASCII85Decode \/FlateDecode\] >>\nstream\n([\s\S]*?)\nendstream/.exec(
        pdf,
      )!;
    const ttf = inflateSync(deAscii85(m[2]!));
    expect(ttf.length).toBe(Number(m[1]));
    expect(lerFonte(ttf.toString("base64")).nomePostScript).toBe(
      "Parkinsans-Regular",
    );
    expect(pdf).toContain("<00E7>"); // "ç" no mapa Unicode
  });
});
