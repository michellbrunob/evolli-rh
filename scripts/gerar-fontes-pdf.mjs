/**
 * T223 — gera `apps/api/src/common/pdf/fontes/parkinsans.ts` a partir do
 * pacote local `@fontsource/parkinsans` (WOFF 1.0, subconjunto latin), sem
 * baixar nada: descompacta as tabelas (zlib), monta o TrueType (sfnt) só com
 * as tabelas que o PDF usa e grava em base64. A licença é a SIL OFL 1.1, que
 * permite embutir a fonte em documentos.
 *
 * Uso (na raiz): node scripts/gerar-fontes-pdf.mjs
 */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { inflateSync } from "node:zlib";

const require = createRequire(
  join(process.cwd(), "apps", "web", "package.json"),
);
const pacote = dirname(require.resolve("@fontsource/parkinsans/package.json"));
const versao = JSON.parse(
  readFileSync(join(pacote, "package.json"), "utf8"),
).version;

/** As tabelas que o PDF (FontFile2) precisa. */
const MANTER = new Set([
  "cmap",
  "glyf",
  "head",
  "hhea",
  "hmtx",
  "loca",
  "maxp",
  "name",
  "post",
  "OS/2",
]);

function woffParaTtf(woff) {
  if (woff.toString("ascii", 0, 4) !== "wOFF")
    throw new Error("não é WOFF 1.0");
  const flavor = woff.readUInt32BE(4);
  const n = woff.readUInt16BE(12);
  const tabelas = [];
  for (let i = 0; i < n; i += 1) {
    const o = 44 + i * 20;
    const tag = woff.toString("ascii", o, o + 4);
    const offset = woff.readUInt32BE(o + 4);
    const compLength = woff.readUInt32BE(o + 8);
    const origLength = woff.readUInt32BE(o + 12);
    const checksum = woff.readUInt32BE(o + 16);
    if (!MANTER.has(tag)) continue;
    const bruto = woff.subarray(offset, offset + compLength);
    const dados =
      compLength < origLength ? inflateSync(bruto) : Buffer.from(bruto);
    if (dados.length !== origLength) throw new Error(`tamanho de ${tag}`);
    tabelas.push({ tag, dados, checksum });
  }
  tabelas.sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const num = tabelas.length;
  let pot = 1;
  let log = 0;
  while (pot * 2 <= num) {
    pot *= 2;
    log += 1;
  }
  const cab = Buffer.alloc(12 + 16 * num);
  cab.writeUInt32BE(flavor, 0);
  cab.writeUInt16BE(num, 4);
  cab.writeUInt16BE(pot * 16, 6);
  cab.writeUInt16BE(log, 8);
  cab.writeUInt16BE(num * 16 - pot * 16, 10);
  const partes = [cab];
  let pos = cab.length;
  tabelas.forEach((t, i) => {
    const o = 12 + i * 16;
    cab.write(t.tag, o, "ascii");
    cab.writeUInt32BE(t.checksum, o + 4);
    cab.writeUInt32BE(pos, o + 8);
    cab.writeUInt32BE(t.dados.length, o + 12);
    const pad = (4 - (t.dados.length % 4)) % 4;
    partes.push(t.dados, Buffer.alloc(pad));
    pos += t.dados.length + pad;
  });
  return Buffer.concat(partes);
}

const pesos = { regular: 400, seminegrito: 600 };
const linhas = [
  "/**",
  ` * T223 — Parkinsans (@fontsource/parkinsans ${versao}, subconjunto latin), a`,
  " * fonte do sistema, em TrueType para embutir nos PDFs (FontFile2). Gerado por",
  " * `scripts/gerar-fontes-pdf.mjs` a partir do pacote local; não editar à mão.",
  " * Licença: SIL Open Font License 1.1 (permite embutir).",
  " */",
  "",
];
for (const [nome, peso] of Object.entries(pesos)) {
  const woff = readFileSync(
    join(pacote, "files", `parkinsans-latin-${peso}-normal.woff`),
  );
  const ttf = woffParaTtf(woff);
  linhas.push(`export const PARKINSANS_${nome.toUpperCase()} =`);
  linhas.push(`  "${ttf.toString("base64")}";`);
  linhas.push("");
}
const destino = join(
  process.cwd(),
  "apps",
  "api",
  "src",
  "common",
  "pdf",
  "fontes",
  "parkinsans.ts",
);
mkdirSync(dirname(destino), { recursive: true });
writeFileSync(destino, linhas.join("\n"));
console.log(`Gerado ${destino}`);
