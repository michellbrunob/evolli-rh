import { deflateSync } from "node:zlib";
import type { FonteEmbutida } from "./pdf-simples";

/**
 * T223 — fonte TrueType embutida no PDF (Type0 / CIDFontType2, Identity-H):
 *
 * - o texto vai como ids de glifo, com o mapa `ToUnicode` (o texto continua
 *   pesquisável e copiável, com acentos);
 * - só os glifos usados no documento ficam no arquivo (subconjunto: os
 *   demais viram glifos vazios, mantendo os ids), comprimido (Flate) e em
 *   ASCII85, porque o gerador escreve o PDF só com ASCII;
 * - as larguras vêm da própria fonte (`hmtx`), as mesmas usadas para quebrar
 *   linhas e alinhar.
 *
 * Caractere que a fonte não tem vira o glifo do "?" (nunca some calado).
 */

interface Tabela {
  readonly offset: number;
  readonly tamanho: number;
}

export interface DadosDaFonte {
  readonly nomePostScript: string;
  readonly bytes: Buffer;
  readonly tabelas: ReadonlyMap<string, Tabela>;
  readonly unidades: number;
  readonly caixa: readonly [number, number, number, number];
  readonly ascendente: number;
  readonly descendente: number;
  readonly alturaDaMaiuscula: number;
  readonly avancos: readonly number[];
  readonly glifoDe: ReadonlyMap<number, number>;
  readonly loca: readonly number[];
}

function tabela(d: DadosDaFonte, tag: string): Tabela {
  const t = d.tabelas.get(tag);
  if (!t) throw new Error(`fonte sem a tabela ${tag}`);
  return t;
}

/** Lê o TrueType: tabelas, métricas, cmap (formato 4 ou 12) e loca. */
export function lerFonte(base64: string): DadosDaFonte {
  const b = Buffer.from(base64, "base64");
  const tabelas = new Map<string, Tabela>();
  const n = b.readUInt16BE(4);
  for (let i = 0; i < n; i += 1) {
    const o = 12 + i * 16;
    tabelas.set(b.toString("ascii", o, o + 4), {
      offset: b.readUInt32BE(o + 8),
      tamanho: b.readUInt32BE(o + 12),
    });
  }
  const get = (tag: string) => {
    const t = tabelas.get(tag);
    if (!t) throw new Error(`fonte sem a tabela ${tag}`);
    return t.offset;
  };
  const head = get("head");
  const unidades = b.readUInt16BE(head + 18);
  const caixa = [
    b.readInt16BE(head + 36),
    b.readInt16BE(head + 38),
    b.readInt16BE(head + 40),
    b.readInt16BE(head + 42),
  ] as const;
  const locaLonga = b.readInt16BE(head + 50) === 1;
  const hhea = get("hhea");
  const ascendente = b.readInt16BE(hhea + 4);
  const descendente = b.readInt16BE(hhea + 6);
  const metricas = b.readUInt16BE(hhea + 34);
  const numGlifos = b.readUInt16BE(get("maxp") + 4);
  const hmtx = get("hmtx");
  const avancos: number[] = [];
  for (let g = 0; g < numGlifos; g += 1) {
    avancos.push(b.readUInt16BE(hmtx + 4 * Math.min(g, metricas - 1)));
  }
  const os2 = tabelas.get("OS/2");
  const alturaDaMaiuscula =
    os2 && b.readUInt16BE(os2.offset) >= 2
      ? b.readInt16BE(os2.offset + 88)
      : Math.round(ascendente * 0.7);
  const loca: number[] = [];
  const pl = get("loca");
  for (let g = 0; g <= numGlifos; g += 1) {
    loca.push(
      locaLonga ? b.readUInt32BE(pl + 4 * g) : b.readUInt16BE(pl + 2 * g) * 2,
    );
  }
  // cmap: o subtítulo Unicode (3,10 formato 12 ou 3,1 / 0,x formato 4).
  const cmap = get("cmap");
  const glifoDe = new Map<number, number>();
  const nSub = b.readUInt16BE(cmap + 2);
  let melhor: { offset: number; formato: number } | null = null;
  for (let i = 0; i < nSub; i += 1) {
    const o = cmap + 4 + i * 8;
    const plataforma = b.readUInt16BE(o);
    const codificacao = b.readUInt16BE(o + 2);
    const off = cmap + b.readUInt32BE(o + 4);
    const formato = b.readUInt16BE(off);
    const unicode =
      plataforma === 0 ||
      (plataforma === 3 && (codificacao === 1 || codificacao === 10));
    if (!unicode || (formato !== 4 && formato !== 12)) continue;
    if (!melhor || formato > melhor.formato) melhor = { offset: off, formato };
  }
  if (!melhor) throw new Error("fonte sem cmap Unicode");
  const o = melhor.offset;
  if (melhor.formato === 12) {
    const grupos = b.readUInt32BE(o + 12);
    for (let i = 0; i < grupos; i += 1) {
      const g = o + 16 + i * 12;
      const ini = b.readUInt32BE(g);
      const fim = b.readUInt32BE(g + 4);
      const gid = b.readUInt32BE(g + 8);
      for (let c = ini; c <= fim; c += 1) glifoDe.set(c, gid + (c - ini));
    }
  } else {
    const seg = b.readUInt16BE(o + 6) / 2;
    const fins = o + 14;
    const inicios = fins + seg * 2 + 2;
    const deltas = inicios + seg * 2;
    const offsets = deltas + seg * 2;
    for (let i = 0; i < seg; i += 1) {
      const fim = b.readUInt16BE(fins + i * 2);
      const ini = b.readUInt16BE(inicios + i * 2);
      const delta = b.readInt16BE(deltas + i * 2);
      const ro = b.readUInt16BE(offsets + i * 2);
      for (let c = ini; c <= fim && c !== 0xffff; c += 1) {
        let gid: number;
        if (ro === 0) gid = (c + delta) & 0xffff;
        else {
          const p = offsets + i * 2 + ro + (c - ini) * 2;
          gid = b.readUInt16BE(p);
          if (gid !== 0) gid = (gid + delta) & 0xffff;
        }
        if (gid !== 0) glifoDe.set(c, gid);
      }
    }
  }
  const name = get("name");
  let nomePostScript = "Fonte";
  const nNomes = b.readUInt16BE(name + 2);
  const strings = name + b.readUInt16BE(name + 4);
  for (let i = 0; i < nNomes; i += 1) {
    const r = name + 6 + i * 12;
    if (b.readUInt16BE(r + 6) !== 6) continue;
    const plataforma = b.readUInt16BE(r);
    const tam = b.readUInt16BE(r + 8);
    const off = strings + b.readUInt16BE(r + 10);
    nomePostScript =
      plataforma === 3 || plataforma === 0
        ? Buffer.from(b.subarray(off, off + tam))
            .swap16()
            .toString("utf16le")
        : b.toString("latin1", off, off + tam);
    break;
  }
  return {
    nomePostScript: nomePostScript.replace(/[^A-Za-z0-9-]/g, ""),
    bytes: b,
    tabelas,
    unidades,
    caixa,
    ascendente,
    descendente,
    alturaDaMaiuscula,
    avancos,
    glifoDe,
    loca,
  };
}

/** Os componentes de um glifo composto (para o subconjunto). */
function componentes(d: DadosDaFonte, gid: number): number[] {
  const glyf = tabela(d, "glyf").offset;
  const ini = d.loca[gid]!;
  const fim = d.loca[gid + 1]!;
  if (fim <= ini) return [];
  const b = d.bytes;
  const o = glyf + ini;
  if (b.readInt16BE(o) >= 0) return [];
  const lista: number[] = [];
  let p = o + 10;
  for (;;) {
    const flags = b.readUInt16BE(p);
    lista.push(b.readUInt16BE(p + 2));
    p += 4 + (flags & 0x0001 ? 4 : 2);
    if (flags & 0x0008) p += 2;
    else if (flags & 0x0040) p += 4;
    else if (flags & 0x0080) p += 8;
    if (!(flags & 0x0020)) break;
  }
  return lista;
}

function somaDeVerificacao(dados: Buffer): number {
  let s = 0;
  const pad = Buffer.concat([
    dados,
    Buffer.alloc((4 - (dados.length % 4)) % 4),
  ]);
  for (let i = 0; i < pad.length; i += 4) s = (s + pad.readUInt32BE(i)) >>> 0;
  return s;
}

/** O TrueType só com os glifos usados (ids mantidos; loca longa). */
export function subconjunto(
  d: DadosDaFonte,
  usados: ReadonlySet<number>,
): Buffer {
  const todos = new Set<number>([0, ...usados]);
  const fila = [...todos];
  while (fila.length) {
    for (const c of componentes(d, fila.pop()!)) {
      if (!todos.has(c)) {
        todos.add(c);
        fila.push(c);
      }
    }
  }
  const b = d.bytes;
  const glyf = tabela(d, "glyf").offset;
  const partes: Buffer[] = [];
  const loca = Buffer.alloc(4 * d.loca.length);
  let pos = 0;
  for (let g = 0; g < d.loca.length - 1; g += 1) {
    loca.writeUInt32BE(pos, g * 4);
    if (!todos.has(g)) continue;
    const dados = b.subarray(glyf + d.loca[g]!, glyf + d.loca[g + 1]!);
    const pad = (4 - (dados.length % 4)) % 4;
    partes.push(dados, Buffer.alloc(pad));
    pos += dados.length + pad;
  }
  loca.writeUInt32BE(pos, (d.loca.length - 1) * 4);
  const novas = new Map<string, Buffer>();
  for (const [tag, t] of d.tabelas) {
    novas.set(tag, Buffer.from(b.subarray(t.offset, t.offset + t.tamanho)));
  }
  novas.set("glyf", Buffer.concat(partes));
  novas.set("loca", loca);
  const head = novas.get("head")!;
  head.writeInt16BE(1, 50);
  head.writeUInt32BE(0, 8);
  const tags = [...novas.keys()].sort();
  const cab = Buffer.alloc(12 + 16 * tags.length);
  b.copy(cab, 0, 0, 12);
  let offset = cab.length;
  const corpo: Buffer[] = [];
  tags.forEach((tag, i) => {
    const dados = novas.get(tag)!;
    const o = 12 + i * 16;
    cab.write(tag, o, "ascii");
    cab.writeUInt32BE(somaDeVerificacao(dados), o + 4);
    cab.writeUInt32BE(offset, o + 8);
    cab.writeUInt32BE(dados.length, o + 12);
    const pad = (4 - (dados.length % 4)) % 4;
    corpo.push(dados, Buffer.alloc(pad));
    offset += dados.length + pad;
  });
  const arquivo = Buffer.concat([cab, ...corpo]);
  const ajuste = (0xb1b0afba - somaDeVerificacao(arquivo)) >>> 0;
  const iHead = tags.indexOf("head");
  arquivo.writeUInt32BE(ajuste, cab.readUInt32BE(12 + iHead * 16 + 8) + 8);
  return arquivo;
}

/** ASCII85 (o PDF do gerador é só ASCII). */
export function ascii85(dados: Buffer): string {
  let s = "";
  for (let i = 0; i < dados.length; i += 4) {
    const bloco = Buffer.alloc(4);
    dados.copy(bloco, 0, i, Math.min(i + 4, dados.length));
    const n = bloco.readUInt32BE(0);
    const usados = Math.min(4, dados.length - i);
    if (n === 0 && usados === 4) {
      s += "z";
      continue;
    }
    let v = n;
    const c: string[] = [];
    for (let k = 0; k < 5; k += 1) {
      c.unshift(String.fromCharCode((v % 85) + 33));
      v = Math.floor(v / 85);
    }
    s += c.slice(0, usados + 1).join("");
  }
  return `${s.replace(/(.{80})/g, "$1\n")}~>`;
}

function hex4(n: number): string {
  return n.toString(16).toUpperCase().padStart(4, "0");
}

let sequenciaDoPrefixo = 0;

/** Uma fonte embutida por documento (registra os glifos usados). */
export function fonteEmbutida(d: DadosDaFonte): FonteEmbutida {
  const usados = new Map<number, number>();
  const interrogacao = d.glifoDe.get(0x3f) ?? 0;
  const glifo = (cp: number) => d.glifoDe.get(cp) ?? interrogacao;
  const escala = 1000 / d.unidades;
  sequenciaDoPrefixo += 1;
  const prefixo = [...hex4(sequenciaDoPrefixo).padStart(6, "0")]
    .map((c) => String.fromCharCode(65 + (parseInt(c, 16) % 26)))
    .join("");
  return {
    temCaractere: (c: string) => d.glifoDe.has(c.codePointAt(0)!),
    codificar(texto: string): string {
      let h = "";
      for (const c of texto) {
        const cp = c.codePointAt(0)!;
        const g = glifo(cp);
        if (!usados.has(g)) usados.set(g, d.glifoDe.has(cp) ? cp : 0x3f);
        h += hex4(g);
      }
      return h;
    },
    largura(texto: string, tamanho: number): number {
      let total = 0;
      for (const c of texto) total += d.avancos[glifo(c.codePointAt(0)!)] ?? 0;
      return (total * escala * tamanho) / 1000;
    },
    escrever(adicionar: (conteudo: string) => number): number {
      const nome = `${prefixo}+${d.nomePostScript}`;
      const ttf = subconjunto(d, new Set(usados.keys()));
      const arquivo = ascii85(deflateSync(ttf));
      const nArquivo = adicionar(
        `<< /Length ${arquivo.length} /Length1 ${ttf.length} /Filter [/ASCII85Decode /FlateDecode] >>\nstream\n${arquivo}\nendstream`,
      );
      const [x0, y0, x1, y1] = d.caixa.map((v) => Math.round(v * escala));
      const descritor = adicionar(
        `<< /Type /FontDescriptor /FontName /${nome} /Flags 32 /FontBBox [${x0} ${y0} ${x1} ${y1}] /ItalicAngle 0 ` +
          `/Ascent ${Math.round(d.ascendente * escala)} /Descent ${Math.round(d.descendente * escala)} ` +
          `/CapHeight ${Math.round(d.alturaDaMaiuscula * escala)} /StemV 80 /FontFile2 ${nArquivo} 0 R >>`,
      );
      const gids = [...usados.keys()].sort((a, b) => a - b);
      const larguras = gids
        .map((g) => `${g} [${Math.round((d.avancos[g] ?? 0) * escala)}]`)
        .join(" ");
      const cid = adicionar(
        `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${nome} ` +
          `/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> ` +
          `/FontDescriptor ${descritor} 0 R /DW 0 /W [${larguras}] /CIDToGIDMap /Identity >>`,
      );
      const mapas = gids.map((g) => {
        const cp = usados.get(g)!;
        const u =
          cp > 0xffff
            ? hex4(0xd800 + ((cp - 0x10000) >> 10)) +
              hex4(0xdc00 + ((cp - 0x10000) & 0x3ff))
            : hex4(cp);
        return `<${hex4(g)}> <${u}>`;
      });
      const blocos: string[] = [];
      for (let i = 0; i < mapas.length; i += 100) {
        const fatia = mapas.slice(i, i + 100);
        blocos.push(
          `${fatia.length} beginbfchar\n${fatia.join("\n")}\nendbfchar`,
        );
      }
      const cmap =
        "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n" +
        "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n" +
        "/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n" +
        "1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n" +
        `${blocos.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
      const toUnicode = adicionar(
        `<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`,
      );
      return adicionar(
        `<< /Type /Font /Subtype /Type0 /BaseFont /${nome} /Encoding /Identity-H ` +
          `/DescendantFonts [${cid} 0 R] /ToUnicode ${toUnicode} 0 R >>`,
      );
    },
  };
}
