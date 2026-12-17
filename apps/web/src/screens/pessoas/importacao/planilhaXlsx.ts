/**
 * T212 — planilha `.xlsx` da importação de colaboradores, só no navegador.
 *
 * - **Modelo:** gerado aqui, a partir da MESMA definição de colunas do
 *   importador (`DEFINICAO_DAS_COLUNAS`). T220 — colunas em blocos (título,
 *   aviso, blocos e títulos nas linhas 1 a 5; dados a partir da 6) e as abas
 *   Instruções, Exemplos e Listas. Nenhum binário versionado.
 * - **Leitura:** só a aba Colaboradores, com o cabeçalho exato do modelo
 *   atual ou do anterior (T212/T215, cabeçalho técnico na linha 1); as linhas
 *   viram a mesma estrutura do CSV (`PlanilhaLida`) e seguem para a
 *   conferência de sempre (`conferirPlanilha`). As outras abas nunca são
 *   lidas.
 *
 * Sem dependência nova (decisão X1 do dossiê da T212): um `.xlsx` é um ZIP
 * de XML. Para gerar, o ZIP é montado aqui, sem compressão, com CRC32 — o
 * Excel, o Google Planilhas e o LibreOffice abrem. Para ler, as entradas
 * comprimidas passam pela API nativa `DecompressionStream("deflate-raw")`, e o
 * XML, pelo `DOMParser`. O arquivo nunca sai da aba.
 */
import {
  COLUNAS_DO_MODELO,
  COLUNAS_DO_MODELO_ANTERIOR,
  DEFINICAO_DAS_COLUNAS,
  LIMITE_DE_LINHAS,
  LINHAS_ANTES_DO_CABECALHO,
  LINHA_DE_EXEMPLO,
  LISTAS_DO_MODELO,
  NOME_DA_LINHA_DE_EXEMPLO,
  ROTULOS_DO_CABECALHO,
  TIPOS_ACEITOS,
  colunasDoCabecalhoEmBlocos,
  ehCabecalhoDoModelo,
  type BlocoDoModelo,
  type Coluna,
  type LinhaLida,
  type PlanilhaLida,
} from "./planilhaColaboradores";

export const ABA_COLABORADORES = "Colaboradores";
export const ABA_EXEMPLOS = "Exemplos";
export const ABA_INSTRUCOES = "Instruções";
/** T220 — os valores aceitos das listas fechadas (só consulta). */
export const ABA_LISTAS = "Listas";
/** T220 — a linha dos títulos das colunas no modelo atual. */
export const LINHA_DO_CABECALHO = 5;
/** T220 — a primeira linha de dados no modelo atual. */
export const PRIMEIRA_LINHA_DE_DADOS = LINHA_DO_CABECALHO + 1;
export const NOME_DO_MODELO_XLSX = "modelo-importacao-colaboradores.xlsx";
export const TIPO_MIME_XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** T216 — formato de exibição de um número (o valor continua número). */
export type FormatoDeNumeroXlsx =
  "data" | "dataHora" | "percentual" | "decimal" | "moeda" | "moedaTotal";

/**
 * Uma célula: texto, número, número com formato (T216) ou fórmula com o
 * valor já calculado (T258: somas da folha). As fórmulas são sempre do
 * Evolli, nunca de texto digitado.
 */
export type CelulaXlsx =
  | string
  | number
  | { readonly numero: number; readonly formato: FormatoDeNumeroXlsx }
  | {
      readonly formula: string;
      readonly valor?: string | number;
      readonly formato?: FormatoDeNumeroXlsx;
    };

/** Estilo de cada formato de número (ver `ESTILOS`). */
const ESTILO_DO_FORMATO: Readonly<Record<FormatoDeNumeroXlsx, number>> = {
  data: 5,
  dataHora: 6,
  percentual: 7,
  decimal: 8,
  moeda: 14,
  moedaTotal: 15,
};

export interface AbaXlsx {
  readonly nome: string;
  readonly linhas: ReadonlyArray<ReadonlyArray<CelulaXlsx>>;
  /** Largura de cada coluna (caracteres). */
  readonly larguras?: readonly number[];
  /** Colunas de texto: o que se digita fica como texto (datas inclusive). */
  readonly colunasTexto?: boolean;
  /** Primeira linha em destaque e congelada. */
  readonly cabecalho?: boolean;
  /** Lista dos tipos aceitos na coluna B (linhas 2 a 201). */
  readonly listaDeTipos?: boolean;
  /** Texto quebrado na largura da coluna (Instruções). */
  readonly quebrarTexto?: boolean;
  /**
   * T216 — colunas (índice a partir de 0) cujos números são datas seriais
   * do Excel: "data" (dia) ou "dataHora" (dia e hora). O valor continua
   * número (ordena e filtra como data); só o formato de exibição muda.
   */
  readonly formatos?: Readonly<Record<number, "data" | "dataHora">>;
  /** T216 — a primeira linha é um título (negrito). */
  readonly titulo?: boolean;
  /** T216 — linhas (índice a partir de 0) com o estilo de cabeçalho. */
  readonly linhasDeCabecalho?: readonly number[];
  /**
   * T220 — painel congelado: as primeiras `linhas` (e `colunas`) ficam
   * sempre visíveis. Substitui o congelamento da 1ª linha de `cabecalho`.
   */
  readonly congelar?: { readonly linhas: number; readonly colunas?: number };
  /** T220 — células mescladas (ex.: "A1:AC1"). */
  readonly mesclagens?: readonly string[];
  /** T220 — listas de valores sugeridos (aviso, sem bloquear). */
  readonly validacoes?: readonly ValidacaoXlsx[];
  /** T220 — estilo por linha (índice a partir de 0). */
  readonly estilosDeLinha?: Readonly<Record<number, EstiloDeLinhaXlsx>>;
}

/** T220 — estilos de linha do modelo em blocos. */
export type EstiloDeLinhaXlsx =
  "titulo" | "aviso" | "bloco" | "cabecalho" | "exemplo" | "secao" | "total";

/** T220 — lista de valores numa faixa de células. */
export interface ValidacaoXlsx {
  /** Faixa, como "B6:B205". */
  readonly faixa: string;
  /** Origem da lista, como "Listas!$A$2:$A$10". */
  readonly origem: string;
  readonly titulo: string;
  readonly mensagem: string;
}

export interface OpcoesDoXlsx {
  /** Sistema de datas de 1904 (planilhas antigas do Mac). */
  readonly datas1904?: boolean;
  /** Textos em `sharedStrings.xml`, como o Excel grava. */
  readonly textosCompartilhados?: boolean;
  /** Entradas a mais no ZIP (testes de recusa). */
  readonly arquivosExtras?: Readonly<Record<string, string | Uint8Array>>;
}

// =================================================================== ZIP

const TABELA_CRC = (() => {
  const tabela = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tabela[n] = c >>> 0;
  }
  return tabela;
})();

function crc32(dados: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < dados.length; i += 1) {
    crc = TABELA_CRC[(crc ^ dados[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const UTF8 = new TextEncoder();

/** ZIP sem compressão (método 0), nomes em UTF-8. */
export function montarZip(
  arquivos: ReadonlyArray<readonly [string, Uint8Array]>,
): Uint8Array {
  const locais: Uint8Array[] = [];
  const centrais: Uint8Array[] = [];
  let deslocamento = 0;
  for (const [nome, dados] of arquivos) {
    const nomeBytes = UTF8.encode(nome);
    const crc = crc32(dados);
    const local = new Uint8Array(30 + nomeBytes.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x0800, true); // nome em UTF-8
    l.setUint16(8, 0, true); // sem compressão
    l.setUint16(10, 0, true);
    l.setUint16(12, 0x21, true); // 01/01/1980
    l.setUint32(14, crc, true);
    l.setUint32(18, dados.length, true);
    l.setUint32(22, dados.length, true);
    l.setUint16(26, nomeBytes.length, true);
    l.setUint16(28, 0, true);
    local.set(nomeBytes, 30);

    const central = new Uint8Array(46 + nomeBytes.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, 0, true);
    c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, dados.length, true);
    c.setUint32(24, dados.length, true);
    c.setUint16(28, nomeBytes.length, true);
    c.setUint32(42, deslocamento, true);
    central.set(nomeBytes, 46);

    locais.push(local, dados);
    centrais.push(central);
    deslocamento += local.length + dados.length;
  }
  const tamanhoCentral = centrais.reduce((t, c) => t + c.length, 0);
  const fim = new Uint8Array(22);
  const f = new DataView(fim.buffer);
  f.setUint32(0, 0x06054b50, true);
  f.setUint16(8, arquivos.length, true);
  f.setUint16(10, arquivos.length, true);
  f.setUint32(12, tamanhoCentral, true);
  f.setUint32(16, deslocamento, true);
  return juntar([...locais, ...centrais, fim]);
}

function juntar(partes: readonly Uint8Array[]): Uint8Array {
  const total = partes.reduce((t, p) => t + p.length, 0);
  const saida = new Uint8Array(total);
  let i = 0;
  for (const parte of partes) {
    saida.set(parte, i);
    i += parte.length;
  }
  return saida;
}

/** Erro que recusa o arquivo inteiro, com a mensagem para a pessoa. */
class ArquivoRecusado extends Error {}

const MENSAGEM_INVALIDO =
  "O arquivo não é uma planilha .xlsx válida (ou está corrompido). Baixe o modelo do Evolli e tente de novo.";
const MENSAGEM_SENHA =
  "O arquivo está protegido por senha ou é uma planilha antiga (.xls). Salve sem senha, no formato .xlsx, e tente de novo.";
const MENSAGEM_MACRO =
  "O arquivo tem macros e não é aceito. Salve como pasta de trabalho .xlsx, sem macros.";

/** Teto do conteúdo descompactado: protege a aba contra arquivo-bomba. */
const LIMITE_DESCOMPACTADO = 20 * 1024 * 1024;
const LIMITE_DE_ENTRADAS = 500;

export interface EntradaDoZip {
  readonly nome: string;
  readonly metodo: number;
  readonly cifrada: boolean;
  readonly tamanho: number;
  readonly inicioDosDados: number;
  readonly tamanhoComprimido: number;
}

/** As entradas de um .zip (T258: também o .zip de holerites). */
export function lerDiretorio(
  bytes: Uint8Array,
  maximo = LIMITE_DE_ENTRADAS,
): Map<string, EntradaDoZip> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let fim = -1;
  for (
    let i = bytes.length - 22;
    i >= Math.max(0, bytes.length - 65557);
    i -= 1
  ) {
    if (v.getUint32(i, true) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new ArquivoRecusado(MENSAGEM_INVALIDO);
  const quantidade = v.getUint16(fim + 10, true);
  const inicioCentral = v.getUint32(fim + 16, true);
  if (quantidade > maximo || inicioCentral >= bytes.length) {
    throw new ArquivoRecusado(MENSAGEM_INVALIDO);
  }
  const entradas = new Map<string, EntradaDoZip>();
  const decodificador = new TextDecoder();
  let p = inicioCentral;
  for (let n = 0; n < quantidade; n += 1) {
    if (p + 46 > bytes.length || v.getUint32(p, true) !== 0x02014b50) {
      throw new ArquivoRecusado(MENSAGEM_INVALIDO);
    }
    const flags = v.getUint16(p + 8, true);
    const metodo = v.getUint16(p + 10, true);
    const tamanhoComprimido = v.getUint32(p + 20, true);
    const tamanho = v.getUint32(p + 24, true);
    const tamNome = v.getUint16(p + 28, true);
    const tamExtra = v.getUint16(p + 30, true);
    const tamComentario = v.getUint16(p + 32, true);
    const inicioLocal = v.getUint32(p + 42, true);
    const nome = decodificador.decode(bytes.subarray(p + 46, p + 46 + tamNome));
    if (
      inicioLocal + 30 > bytes.length ||
      v.getUint32(inicioLocal, true) !== 0x04034b50
    ) {
      throw new ArquivoRecusado(MENSAGEM_INVALIDO);
    }
    const inicioDosDados =
      inicioLocal +
      30 +
      v.getUint16(inicioLocal + 26, true) +
      v.getUint16(inicioLocal + 28, true);
    if (inicioDosDados + tamanhoComprimido > bytes.length) {
      throw new ArquivoRecusado(MENSAGEM_INVALIDO);
    }
    entradas.set(nome, {
      nome,
      metodo,
      cifrada: (flags & 1) === 1,
      tamanho,
      inicioDosDados,
      tamanhoComprimido,
    });
    p += 46 + tamNome + tamExtra + tamComentario;
  }
  return entradas;
}

/** Descompacta (deflate) até o limite; acima dele, recusa. */
export async function inflar(
  dados: Uint8Array,
  limite: number,
): Promise<Uint8Array> {
  const fluxo = new DecompressionStream("deflate-raw");
  const escritor = fluxo.writable.getWriter();
  void escritor.write(dados as unknown as BufferSource).catch(() => undefined);
  void escritor.close().catch(() => undefined);
  const leitor = fluxo.readable.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.length;
    if (total > limite) {
      await leitor.cancel().catch(() => undefined);
      throw new ArquivoRecusado(MENSAGEM_INVALIDO);
    }
    partes.push(value);
  }
  return juntar(partes);
}

interface PastaAberta {
  readonly entradas: Map<string, EntradaDoZip>;
  readonly texto: (nome: string) => Promise<string | null>;
}

function abrirPasta(bytes: Uint8Array): PastaAberta {
  // Contêiner OLE (D0 CF 11 E0): é o que o Excel grava quando a pasta tem
  // senha — e também o .xls antigo.
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    throw new ArquivoRecusado(MENSAGEM_SENHA);
  }
  if (
    bytes.length < 22 ||
    bytes[0] !== 0x50 ||
    bytes[1] !== 0x4b ||
    bytes[2] !== 0x03 ||
    bytes[3] !== 0x04
  ) {
    throw new ArquivoRecusado(MENSAGEM_INVALIDO);
  }
  const entradas = lerDiretorio(bytes);
  let consumido = 0;
  const decodificador = new TextDecoder("utf-8", { fatal: false });
  return {
    entradas,
    async texto(nome) {
      const entrada = entradas.get(nome);
      if (!entrada) return null;
      if (entrada.cifrada) throw new ArquivoRecusado(MENSAGEM_SENHA);
      const bruto = bytes.subarray(
        entrada.inicioDosDados,
        entrada.inicioDosDados + entrada.tamanhoComprimido,
      );
      const restante = LIMITE_DESCOMPACTADO - consumido;
      let dados: Uint8Array;
      if (entrada.metodo === 0) dados = bruto;
      else if (entrada.metodo === 8) {
        try {
          dados = await inflar(bruto, restante);
        } catch (erro) {
          if (erro instanceof ArquivoRecusado) throw erro;
          throw new ArquivoRecusado(MENSAGEM_INVALIDO);
        }
      } else throw new ArquivoRecusado(MENSAGEM_INVALIDO);
      consumido += dados.length;
      if (consumido > LIMITE_DESCOMPACTADO) {
        throw new ArquivoRecusado(MENSAGEM_INVALIDO);
      }
      return decodificador.decode(dados);
    },
  };
}

// =================================================================== XML

function escapar(texto: string): string {
  return (
    texto
      // Caracteres que o XML 1.0 não aceita.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
  );
}

const CABECALHO_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NS_REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_PKG_REL =
  "http://schemas.openxmlformats.org/package/2006/relationships";

/** Coluna (0, 1, …) → letras (A, B, …). */
export function letras(indice: number): string {
  let n = indice + 1;
  let saida = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    saida = String.fromCharCode(65 + r) + saida;
    n = Math.floor((n - 1) / 26);
  }
  return saida;
}

/** Letras → coluna (A → 0). */
function indiceDaColuna(referencia: string): number {
  const letrasDaRef = /^[A-Z]+/.exec(referencia)?.[0] ?? "A";
  let n = 0;
  for (const c of letrasDaRef) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

// Estilos: 0 normal; 1 texto (@); 2 cabeçalho (negrito, fundo, texto);
// 3 texto quebrado (Instruções); 4 título das instruções (negrito);
// 5 data (formato embutido 14); 6 data e hora (formato embutido 22);
// 7 percentual (formato embutido 9, "0%"); 8 decimal com uma casa ("0.0").
// T220 (só acrescentados, sem mudar os anteriores): 9 título do modelo
// (negrito, maior); 10 aviso (itálico); 11 bloco (negrito, fundo, centro);
// 12 linha de exemplo (texto, itálico, cinza); 13 título de seção (negrito,
// fundo, quebra). T258: 14 dinheiro (1.234,56); 15 dinheiro na linha de
// total (negrito, fundo); 16 linha de total.
const ESTILO_DA_LINHA: Readonly<Record<EstiloDeLinhaXlsx, number>> = {
  titulo: 9,
  aviso: 10,
  bloco: 11,
  cabecalho: 2,
  exemplo: 12,
  secao: 13,
  total: 16,
};

const ESTILOS =
  CABECALHO_XML +
  `<styleSheet xmlns="${NS_MAIN}">` +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts>' +
  '<fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
  '<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>' +
  '<font><b/><sz val="14"/><name val="Calibri"/><family val="2"/></font>' +
  '<font><i/><sz val="11"/><color rgb="FF5F6B7A"/><name val="Calibri"/><family val="2"/></font></fonts>' +
  '<fills count="4"><fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFE8F0FB"/><bgColor indexed="64"/></patternFill></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFD3E1F5"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="17">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="22" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
  '<xf numFmtId="49" fontId="3" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' +
  '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="4" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
  "</cellXfs>" +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  "</styleSheet>";

function folhaXml(
  aba: AbaXlsx,
  primeira: boolean,
  indiceDeTexto: (texto: string) => number | null,
): string {
  const estiloPadrao = aba.colunasTexto ? 1 : aba.quebrarTexto ? 3 : 0;
  const larguras = aba.larguras ?? [];
  const cols =
    larguras.length > 0
      ? "<cols>" +
        larguras
          .map(
            (largura, i) =>
              `<col min="${i + 1}" max="${i + 1}" width="${largura}" customWidth="1"${estiloPadrao ? ` style="${estiloPadrao}"` : ""}/>`,
          )
          .join("") +
        "</cols>"
      : "";
  const visao =
    `<sheetViews><sheetView workbookViewId="0"${primeira ? ' tabSelected="1"' : ""}>` +
    (aba.congelar
      ? painelCongelado(aba.congelar.linhas, aba.congelar.colunas ?? 0)
      : aba.cabecalho
        ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>'
        : "") +
    "</sheetView></sheetViews>";
  const linhas = aba.linhas
    .map((linha, i) => {
      const numero = i + 1;
      const daLinha = aba.estilosDeLinha?.[i];
      const destaque =
        daLinha !== undefined
          ? ESTILO_DA_LINHA[daLinha]
          : (aba.cabecalho && i === 0) || aba.linhasDeCabecalho?.includes(i)
            ? 2
            : (aba.quebrarTexto || aba.titulo) && i === 0
              ? 4
              : estiloPadrao;
      const celulas = linha
        .map((celula, j) => {
          const ref = `${letras(j)}${numero}`;
          const s = destaque ? ` s="${destaque}"` : "";
          if (typeof celula === "number") {
            const formato =
              i > 0 || !aba.cabecalho ? aba.formatos?.[j] : undefined;
            const sNumero = formato ? ` s="${formato === "data" ? 5 : 6}"` : s;
            return `<c r="${ref}"${sNumero}><v>${celula}</v></c>`;
          }
          if (typeof celula === "object" && "numero" in celula) {
            return `<c r="${ref}" s="${ESTILO_DO_FORMATO[celula.formato]}"><v>${celula.numero}</v></c>`;
          }
          if (typeof celula === "object") {
            const valor = celula.valor ?? "";
            const sFormula = celula.formato
              ? ` s="${ESTILO_DO_FORMATO[celula.formato]}"`
              : s;
            return `<c r="${ref}"${sFormula}${typeof valor === "string" ? ' t="str"' : ""}><f>${escapar(celula.formula)}</f><v>${escapar(String(valor))}</v></c>`;
          }
          if (celula === "")
            return daLinha === "total" ? `<c r="${ref}"${s}/>` : "";
          const compartilhado = indiceDeTexto(celula);
          return compartilhado === null
            ? `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapar(celula)}</t></is></c>`
            : `<c r="${ref}"${s} t="s"><v>${compartilhado}</v></c>`;
        })
        .join("");
      return `<row r="${numero}">${celulas}</row>`;
    })
    .join("");
  const validacao = aba.listaDeTipos
    ? `<dataValidations count="1"><dataValidation type="list" errorStyle="warning" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="Tipo de vínculo" error="Use um dos tipos da lista." promptTitle="Tipo de vínculo" prompt="Escolha um dos tipos aceitos." sqref="B2:B${LIMITE_DE_LINHAS + 1}"><formula1>"${TIPOS_ACEITOS.map(([codigo]) => codigo).join(",")}"</formula1></dataValidation></dataValidations>`
    : aba.validacoes && aba.validacoes.length > 0
      ? `<dataValidations count="${aba.validacoes.length}">` +
        aba.validacoes
          .map(
            (v) =>
              `<dataValidation type="list" errorStyle="warning" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="${escapar(v.titulo)}" error="Use um dos valores da aba ${ABA_LISTAS}." promptTitle="${escapar(v.titulo)}" prompt="${escapar(v.mensagem)}" sqref="${v.faixa}"><formula1>${escapar(v.origem)}</formula1></dataValidation>`,
          )
          .join("") +
        "</dataValidations>"
      : "";
  const mesclagens =
    aba.mesclagens && aba.mesclagens.length > 0
      ? `<mergeCells count="${aba.mesclagens.length}">` +
        aba.mesclagens.map((ref) => `<mergeCell ref="${ref}"/>`).join("") +
        "</mergeCells>"
      : "";
  return (
    CABECALHO_XML +
    `<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">` +
    visao +
    '<sheetFormatPr defaultRowHeight="15"/>' +
    cols +
    `<sheetData>${linhas}</sheetData>` +
    mesclagens +
    validacao +
    "</worksheet>"
  );
}

/** T220 — painel congelado acima de `linhas` e à esquerda de `colunas`. */
function painelCongelado(linhas: number, colunas: number): string {
  const canto = `${letras(colunas)}${linhas + 1}`;
  const painel = colunas > 0 ? "bottomRight" : "bottomLeft";
  return (
    `<pane${colunas > 0 ? ` xSplit="${colunas}"` : ""} ySplit="${linhas}" topLeftCell="${canto}" activePane="${painel}" state="frozen"/>` +
    `<selection pane="${painel}" activeCell="${canto}" sqref="${canto}"/>`
  );
}

/** Monta um `.xlsx` com as abas dadas (o modelo e os testes usam isto). */
export function montarXlsx(
  abas: readonly AbaXlsx[],
  opcoes: OpcoesDoXlsx = {},
): Uint8Array {
  const textos: string[] = [];
  const indiceDeTexto = (texto: string): number | null => {
    if (!opcoes.textosCompartilhados) return null;
    const existente = textos.indexOf(texto);
    if (existente >= 0) return existente;
    textos.push(texto);
    return textos.length - 1;
  };
  const folhas = abas.map((aba, i) => folhaXml(aba, i === 0, indiceDeTexto));
  const usaTextos = textos.length > 0;

  const tipos =
    CABECALHO_XML +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    abas
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join("") +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    (usaTextos
      ? '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
      : "") +
    "</Types>";
  const relsRaiz =
    CABECALHO_XML +
    `<Relationships xmlns="${NS_PKG_REL}">` +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    "</Relationships>";
  const pasta =
    CABECALHO_XML +
    `<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}">` +
    (opcoes.datas1904 ? '<workbookPr date1904="1"/>' : "<workbookPr/>") +
    '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
    abas
      .map(
        (aba, i) =>
          `<sheet name="${escapar(aba.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
      )
      .join("") +
    "</sheets></workbook>";
  const relsPasta =
    CABECALHO_XML +
    `<Relationships xmlns="${NS_PKG_REL}">` +
    abas
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join("") +
    `<Relationship Id="rId${abas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    (usaTextos
      ? `<Relationship Id="rId${abas.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>`
      : "") +
    "</Relationships>";
  const compartilhados =
    CABECALHO_XML +
    `<sst xmlns="${NS_MAIN}" count="${textos.length}" uniqueCount="${textos.length}">` +
    textos
      .map((t) => `<si><t xml:space="preserve">${escapar(t)}</t></si>`)
      .join("") +
    "</sst>";

  const arquivos: Array<[string, Uint8Array]> = [
    ["[Content_Types].xml", UTF8.encode(tipos)],
    ["_rels/.rels", UTF8.encode(relsRaiz)],
    ["xl/workbook.xml", UTF8.encode(pasta)],
    ["xl/_rels/workbook.xml.rels", UTF8.encode(relsPasta)],
    ["xl/styles.xml", UTF8.encode(ESTILOS)],
    ...folhas.map(
      (xml, i) =>
        [`xl/worksheets/sheet${i + 1}.xml`, UTF8.encode(xml)] as [
          string,
          Uint8Array,
        ],
    ),
    ...(usaTextos
      ? [
          ["xl/sharedStrings.xml", UTF8.encode(compartilhados)] as [
            string,
            Uint8Array,
          ],
        ]
      : []),
    ...Object.entries(opcoes.arquivosExtras ?? {}).map(
      ([nome, conteudo]) =>
        [
          nome,
          typeof conteudo === "string" ? UTF8.encode(conteudo) : conteudo,
        ] as [string, Uint8Array],
    ),
  ];
  return montarZip(arquivos);
}

// =================================================================== modelo

/**
 * T220 — exemplos fictícios (aba Exemplos, nunca lida). Os CPFs são os de
 * `CPFS_DOS_EXEMPLOS`: copiados para a aba Colaboradores, são recusados.
 */
const EXEMPLOS: ReadonlyArray<Partial<Record<Coluna, string>>> = [
  {
    nome: "Ana Fictícia Souza",
    cpf: "200.000.002-99",
    data_nascimento: "15/05/1990",
    rg: "00.111.222-3",
    genero: "Feminino",
    estado_civil: "Casado(a)",
    email_pessoal: "ana.ficticia@exemplo.invalid",
    celular: "(11) 90000-0001",
    telefone: "(11) 3000-0001",
    contato_emergencia_nome: "Bruno Fictício Souza",
    contato_emergencia_telefone: "(11) 90000-0002",
    tipo_vinculo: "CLT",
    data_admissao: "01/12/2026",
    matricula: "MAT-001",
    departamento_codigo: "ADMINISTRATIVO",
    area_codigo: "PESSOAS",
    cargo_codigo: "ANALISTA-RH",
    unidade_codigo: "SEDE",
    centro_custo_codigo: "CC-ADM",
    salario: "3.500,00",
    nivel: "Pleno",
    jornada_semanal_horas: "44",
    escala: "5x2",
    cep: "01001-000",
    logradouro: "Rua do Exemplo",
    numero: "100",
    complemento: "Sala 1",
    bairro: "Centro",
    cidade: "São Paulo",
    uf: "SP",
  },
  {
    nome: "Bruno Fictício Lima",
    cpf: "300.000.003-88",
    data_nascimento: "20/08/2004",
    email_pessoal: "bruno.ficticio@exemplo.invalid",
    celular: "(21) 90000-0003",
    tipo_vinculo: "Estágio",
    data_admissao: "05/01/2027",
    departamento_codigo: "OPERACOES",
    cargo_codigo: "ESTAGIARIO",
    salario: "1.200,00",
    jornada_semanal_horas: "30",
    escala: "5x2",
  },
  {
    nome: "Carla Fictícia Rocha",
    cpf: "400.000.004-77",
    data_nascimento: "1985-11-30",
    genero: "Prefiro não informar",
    tipo_vinculo: "PJ",
    data_admissao: "2027-02-01",
    matricula: "PJ-010",
    departamento_codigo: "TECNOLOGIA",
    cargo_codigo: "DESENVOLVEDOR",
    unidade_codigo: "FILIAL-SUL",
    salario: "8.000,00",
    nivel: "Sênior",
    escala: "Outra",
    cidade: "Porto Alegre",
    uf: "RS",
  },
  {
    nome: "Diego Fictício Alves",
    cpf: "500.000.005-66",
    data_nascimento: "10/02/2008",
    tipo_vinculo: "Aprendiz",
    data_admissao: "01/03/2027",
    departamento_codigo: "LOGISTICA",
    cargo_codigo: "APRENDIZ-ADM",
    salario: "1.000,00",
  },
];

/** Os valores de uma linha, na ordem das colunas do modelo. */
function naOrdem(valores: Partial<Record<Coluna, string>>): string[] {
  return COLUNAS_DO_MODELO.map((coluna) => valores[coluna] ?? "");
}

const ULTIMA_COLUNA = letras(COLUNAS_DO_MODELO.length - 1);
const LARGURAS_DO_MODELO = DEFINICAO_DAS_COLUNAS.map((d) => d.largura);

/**
 * T220 — as linhas 1 a 5 do layout em blocos: título, aviso, linha vazia,
 * o nome de cada bloco (mesclado sobre as suas colunas) e os títulos das
 * colunas (obrigatórias com `*`).
 */
function topoDoModelo(
  titulo: string,
  aviso: string,
): { linhas: string[][]; mesclagens: string[] } {
  const blocos: string[] = COLUNAS_DO_MODELO.map(() => "");
  const mesclagens = [`A1:${ULTIMA_COLUNA}1`, `A2:${ULTIMA_COLUNA}2`];
  let inicio = 0;
  DEFINICAO_DAS_COLUNAS.forEach((definicao, i) => {
    const anterior: BlocoDoModelo | undefined =
      DEFINICAO_DAS_COLUNAS[i - 1]?.bloco;
    const seguinte: BlocoDoModelo | undefined =
      DEFINICAO_DAS_COLUNAS[i + 1]?.bloco;
    if (anterior !== definicao.bloco) {
      inicio = i;
      blocos[i] = definicao.bloco;
    }
    if (seguinte !== definicao.bloco && i > inicio) {
      mesclagens.push(`${letras(inicio)}4:${letras(i)}4`);
    }
  });
  return {
    linhas: [[titulo], [aviso], [], blocos, [...ROTULOS_DO_CABECALHO]],
    mesclagens,
  };
}

/** Estilo das linhas 1 a 5 (índice a partir de 0). */
const ESTILOS_DO_TOPO: Readonly<Record<number, EstiloDeLinhaXlsx>> = {
  0: "titulo",
  1: "aviso",
  3: "bloco",
  4: "cabecalho",
};

/** As colunas de lista fechada e a lista (aba Listas) de cada uma. */
const COLUNAS_COM_LISTA: ReadonlyArray<readonly [Coluna, string]> = [
  ["tipo_vinculo", "Tipo de vínculo"],
  ["genero", "Gênero"],
  ["estado_civil", "Estado civil"],
  ["nivel", "Nível"],
  ["escala", "Escala"],
  ["uf", "UF"],
];

const VALIDACOES_DO_MODELO: readonly ValidacaoXlsx[] = COLUNAS_COM_LISTA.map(
  ([coluna, titulo]) => {
    const letra = letras(COLUNAS_DO_MODELO.indexOf(coluna));
    const indiceDaLista = LISTAS_DO_MODELO.findIndex(([t]) => t === titulo);
    const lista = letras(indiceDaLista);
    const quantos = LISTAS_DO_MODELO[indiceDaLista]![1].length;
    return {
      faixa: `${letra}${PRIMEIRA_LINHA_DE_DADOS}:${letra}${LINHA_DO_CABECALHO + LIMITE_DE_LINHAS}`,
      origem: `${ABA_LISTAS}!$${lista}$2:$${lista}$${quantos + 1}`,
      titulo,
      mensagem: `Escolha um valor da aba ${ABA_LISTAS}.`,
    };
  },
);

const TIPOS_POR_EXTENSO = TIPOS_ACEITOS.map(([, rotulo]) => rotulo).join(", ");

const OBRIGATORIAS_POR_EXTENSO = DEFINICAO_DAS_COLUNAS.filter(
  (d) => d.obrigatoria,
)
  .map((d) => d.rotulo)
  .join(", ");

/** T220 — o texto da aba Instruções: `secao` marca o título de cada parte. */
const INSTRUCOES: ReadonlyArray<{
  readonly texto: string;
  readonly secao?: boolean;
}> = [
  { texto: "Como preencher a planilha de colaboradores do Evolli" },
  {
    texto:
      "Cada linha da aba Colaboradores vira uma admissão, como no cadastro individual. Leia este guia antes de preencher.",
  },
  { texto: "" },
  { texto: "1. Passo a passo", secao: true },
  {
    texto: `• Preencha uma pessoa por linha na aba Colaboradores, a partir da linha ${PRIMEIRA_LINHA_DE_DADOS} (logo abaixo dos títulos das colunas).`,
  },
  {
    texto: `• Apague a linha de exemplo ("${NOME_DA_LINHA_DE_EXEMPLO}") antes de enviar. Se ela for enviada, o Evolli a recusa.`,
  },
  {
    texto: `• Não mude as linhas 1 a ${LINHA_DO_CABECALHO}: não renomeie, não apague e não reordene colunas — nem as que você não vai usar. Deixe em branco o que não souber.`,
  },
  {
    texto: `• As abas ${ABA_INSTRUCOES}, ${ABA_EXEMPLOS} e ${ABA_LISTAS} são só para consulta: o Evolli nunca as lê.`,
  },
  {
    texto:
      "• Salve como .xlsx e escolha o arquivo em Pessoas › Colaboradores › Adicionar colaborador › Importar planilha. Antes de importar, o Evolli mostra a conferência de cada linha.",
  },
  { texto: "" },
  { texto: "2. Empresa", secao: true },
  {
    texto:
      "Todas as pessoas entram na empresa selecionada no Evolli no momento da importação. A planilha não tem coluna de empresa nem de CNPJ: para outra empresa, troque a empresa no seletor e importe um arquivo só com as pessoas dela.",
  },
  { texto: "" },
  { texto: "3. Dados obrigatórios (marcados com *)", secao: true },
  {
    texto: `${OBRIGATORIAS_POR_EXTENSO}. Os demais campos são opcionais e podem ser completados depois, pela ficha.`,
  },
  {
    texto:
      "Salário bruto: o salário mensal da admissão, em reais (por exemplo, 1.621,00). Ele abre a linha do tempo salarial da pessoa; ninguém é admitido sem ele.",
  },
  { texto: "" },
  { texto: "4. Lotação por códigos ativos", secao: true },
  {
    texto:
      "Departamento, Área, Cargo, Unidade e Centro de custo usam os códigos ativos da empresa selecionada (Pessoas › Colaboradores › Organograma). A área precisa ser do departamento informado. Código inativo ou inexistente recusa a linha: a planilha não cria cadastros novos.",
  },
  { texto: "" },
  { texto: "5. Listas de valores", secao: true },
  {
    texto: `Tipo de vínculo, Gênero, Estado civil, Nível, Escala e UF aceitam os valores da aba ${ABA_LISTAS}, sem diferença de maiúsculas ou acentos. Tipos de vínculo aceitos: ${TIPOS_POR_EXTENSO}.`,
  },
  { texto: "" },
  { texto: "6. Datas, CPF, telefones e endereço", secao: true },
  {
    texto:
      "Datas: DD/MM/AAAA (por exemplo, 01/12/2026) ou AAAA-MM-DD. A data de nascimento não pode estar no futuro, e nenhuma data pode ser anterior a 01/01/1900.",
  },
  {
    texto:
      "CPF: os 11 dígitos, com ou sem pontos e hífen; o Evolli confere os dígitos verificadores. Telefones: brasileiros, com DDD, com ou sem máscara. CEP: 8 dígitos, com ou sem hífen. O endereço é considerado no Brasil.",
  },
  {
    texto:
      "Matrícula: de 2 a 32 letras, números, hífen ou sublinhado (o Evolli usa maiúsculas). Jornada semanal: horas por semana, de 1 a 80.",
  },
  { texto: "" },
  { texto: "7. Dados únicos e reenvio", secao: true },
  {
    texto:
      "CPF, matrícula e e-mail pessoal não podem se repetir no arquivo nem pertencer a outra pessoa da empresa.",
  },
  {
    texto:
      'Reimportar o mesmo arquivo não duplica ninguém: quem já entrou aparece como "já importada antes". A mesma pessoa com outros dados é recusada; corrija pela ficha.',
  },
  { texto: "" },
  { texto: "8. Limites e formatos", secao: true },
  {
    texto: `Até ${LIMITE_DE_LINHAS} linhas de dados e 1 MB por arquivo. Para mais pessoas, divida em arquivos. Sem fórmulas: cole só os valores. Arquivos com senha ou com macros são recusados.`,
  },
  {
    texto:
      "No Excel: preencha a aba Colaboradores e salve normalmente, mantendo o formato .xlsx.",
  },
  {
    texto:
      "No Google Planilhas: Arquivo › Importar › Fazer upload do modelo; depois de preencher, Arquivo › Fazer download › Microsoft Excel (.xlsx).",
  },
  {
    texto:
      'CSV: o Evolli aceita .csv em UTF-8 — o modelo em CSV (cabeçalho técnico na linha 1) ou esta aba salva como "CSV UTF-8". O modelo anterior do Evolli, com o cabeçalho técnico na linha 1, também continua aceito.',
  },
  { texto: "" },
  { texto: "9. Privacidade", secao: true },
  {
    texto:
      "A planilha é lida só no seu navegador; o arquivo não é enviado nem guardado. Cada linha válida vira uma admissão, enviada uma a uma. A conferência e o relatório de erros dizem a linha, o campo e o motivo — nunca o valor digitado.",
  },
];

/** O modelo `.xlsx` do Evolli, gerado agora, no navegador. */
export function gerarModeloXlsx(): Uint8Array {
  const colaboradores = topoDoModelo(
    "Evolli RH · Importação de colaboradores",
    `Campos com * são obrigatórios. Preencha a partir da linha ${PRIMEIRA_LINHA_DE_DADOS}, uma pessoa por linha, e apague a linha de exemplo. Veja as abas ${ABA_INSTRUCOES}, ${ABA_EXEMPLOS} e ${ABA_LISTAS}.`,
  );
  const exemplos = topoDoModelo(
    "Exemplos fictícios",
    "Só para consulta: o Evolli nunca lê esta aba. Copie o formato, não os dados.",
  );
  const maiorLista = Math.max(...LISTAS_DO_MODELO.map(([, v]) => v.length));
  return montarXlsx([
    {
      nome: ABA_COLABORADORES,
      linhas: [...colaboradores.linhas, [...LINHA_DE_EXEMPLO]],
      larguras: LARGURAS_DO_MODELO,
      colunasTexto: true,
      congelar: { linhas: LINHA_DO_CABECALHO, colunas: 1 },
      mesclagens: colaboradores.mesclagens,
      validacoes: VALIDACOES_DO_MODELO,
      estilosDeLinha: { ...ESTILOS_DO_TOPO, [LINHA_DO_CABECALHO]: "exemplo" },
    },
    {
      nome: ABA_INSTRUCOES,
      linhas: INSTRUCOES.map((linha) => [linha.texto]),
      larguras: [120],
      quebrarTexto: true,
      estilosDeLinha: Object.fromEntries(
        INSTRUCOES.flatMap((linha, i): Array<[number, EstiloDeLinhaXlsx]> =>
          i === 0 ? [[i, "titulo"]] : linha.secao ? [[i, "secao"]] : [],
        ),
      ),
    },
    {
      nome: ABA_EXEMPLOS,
      linhas: [...exemplos.linhas, ...EXEMPLOS.map(naOrdem)],
      larguras: LARGURAS_DO_MODELO,
      colunasTexto: true,
      congelar: { linhas: LINHA_DO_CABECALHO, colunas: 1 },
      mesclagens: exemplos.mesclagens,
      estilosDeLinha: ESTILOS_DO_TOPO,
    },
    {
      nome: ABA_LISTAS,
      linhas: [
        LISTAS_DO_MODELO.map(([titulo]) => titulo),
        ...Array.from({ length: maiorLista }, (_, i) =>
          LISTAS_DO_MODELO.map(([, valores]) => valores[i] ?? ""),
        ),
      ],
      larguras: [18, 22, 16, 16, 20, 8],
      colunasTexto: true,
      cabecalho: true,
    },
  ]);
}

// =================================================================== leitura

function parse(xml: string): Document {
  const documento = new DOMParser().parseFromString(xml, "application/xml");
  if (documento.getElementsByTagName("parsererror").length > 0) {
    throw new ArquivoRecusado(MENSAGEM_INVALIDO);
  }
  return documento;
}

function filhos(no: Element | Document, nome: string): Element[] {
  return Array.from(no.getElementsByTagNameNS("*", nome));
}

/** O texto de um `<si>` ou `<is>` (com ou sem trechos formatados). */
function textoRico(no: Element): string {
  return filhos(no, "t")
    .map((t) => t.textContent ?? "")
    .join("");
}

interface CelulaLida {
  readonly coluna: number;
  readonly texto: string;
  readonly numerica: boolean;
  readonly formula: boolean;
}

interface LinhaDaFolha {
  readonly numero: number;
  readonly celulas: readonly CelulaLida[];
}

interface FolhaLida {
  readonly datas1904: boolean;
  readonly linhas: readonly LinhaDaFolha[];
}

/** As abas da pasta, na ordem, e o leitor de cada uma. */
async function abrirAbas(bytes: Uint8Array): Promise<{
  readonly nomes: readonly string[];
  readonly folha: (nome: string) => Promise<FolhaLida | null>;
  readonly arquivos: PastaAberta;
}> {
  const pasta = abrirPasta(bytes);
  const nomes = [...pasta.entradas.keys()];
  const tiposXml = (await pasta.texto("[Content_Types].xml")) ?? "";
  if (
    nomes.some((nome) => /vbaProject\.bin$/i.test(nome)) ||
    /macroEnabled/i.test(tiposXml)
  ) {
    throw new ArquivoRecusado(MENSAGEM_MACRO);
  }
  const pastaXml = await pasta.texto("xl/workbook.xml");
  const relsXml = await pasta.texto("xl/_rels/workbook.xml.rels");
  if (pastaXml === null || relsXml === null) {
    throw new ArquivoRecusado(MENSAGEM_INVALIDO);
  }
  const doc = parse(pastaXml);
  const propriedades = filhos(doc, "workbookPr")[0];
  const marca1904 = propriedades?.getAttribute("date1904");
  const datas1904 = marca1904 === "1" || marca1904 === "true";
  const alvos = new Map(
    filhos(parse(relsXml), "Relationship").map((r) => [
      r.getAttribute("Id") ?? "",
      r.getAttribute("Target") ?? "",
    ]),
  );
  const abas = filhos(doc, "sheet").map((folha) => ({
    nome: (folha.getAttribute("name") ?? "").trim(),
    id: folha.getAttributeNS(NS_REL, "id") ?? folha.getAttribute("r:id") ?? "",
  }));

  let compartilhados: string[] | null = null;
  async function textosCompartilhados(): Promise<string[]> {
    if (compartilhados === null) {
      const xml = await pasta.texto("xl/sharedStrings.xml");
      compartilhados =
        xml === null ? [] : filhos(parse(xml), "si").map(textoRico);
    }
    return compartilhados;
  }

  return {
    nomes: abas.map((a) => a.nome),
    arquivos: pasta,
    async folha(nome) {
      const aba = abas.find((a) => a.nome === nome);
      if (!aba) return null;
      const alvo = alvos.get(aba.id) ?? "";
      const caminho = alvo.startsWith("/")
        ? alvo.slice(1)
        : `xl/${alvo.replace(/^\.\//, "")}`;
      const xml = await pasta.texto(caminho);
      if (xml === null) throw new ArquivoRecusado(MENSAGEM_INVALIDO);
      const textos = await textosCompartilhados();
      const linhas = filhos(parse(xml), "row").map((linha, i) => {
        const numero = Number(linha.getAttribute("r")) || i + 1;
        const celulas = filhos(linha, "c").map((c, j): CelulaLida => {
          const ref = c.getAttribute("r");
          const coluna = ref ? indiceDaColuna(ref) : j;
          const tipo = c.getAttribute("t");
          const formula = filhos(c, "f").length > 0;
          const valor = filhos(c, "v")[0]?.textContent ?? "";
          let texto: string;
          if (tipo === "s") texto = textos[Number(valor)] ?? "";
          else if (tipo === "inlineStr") {
            const is = filhos(c, "is")[0];
            texto = is ? textoRico(is) : "";
          } else texto = valor;
          return {
            coluna,
            texto,
            numerica: (tipo === null || tipo === "n") && valor !== "",
            formula,
          };
        });
        return { numero, celulas };
      });
      return { datas1904, linhas };
    },
  };
}

/** Para inspeção (testes e conferência do modelo): cada aba como texto. */
export async function lerAbasXlsx(
  bytes: Uint8Array,
): Promise<Record<string, string[][]>> {
  const pasta = await abrirAbas(bytes);
  const saida: Record<string, string[][]> = {};
  for (const nome of pasta.nomes) {
    const folha = await pasta.folha(nome);
    const linhas: string[][] = [];
    for (const linha of folha?.linhas ?? []) {
      const valores: string[] = [];
      for (const celula of linha.celulas) valores[celula.coluna] = celula.texto;
      linhas[linha.numero - 1] = Array.from(valores, (v) => v ?? "");
    }
    saida[nome] = Array.from(linhas, (l) => l ?? []);
  }
  return saida;
}

/** O XML cru de cada entrada (testes do modelo). */
lerAbasXlsx.cru = async function cru(
  bytes: Uint8Array,
): Promise<{ arquivos: Record<string, string> }> {
  const pasta = abrirPasta(bytes);
  const arquivos: Record<string, string> = {};
  for (const nome of pasta.entradas.keys()) {
    arquivos[nome] = (await pasta.texto(nome)) ?? "";
  }
  return { arquivos };
};

const COLUNAS_DE_DATA = new Set<Coluna>(["data_admissao", "data_nascimento"]);

/**
 * T220 — números que o Excel guarda sem os zeros à esquerda: o CPF volta aos
 * 11 dígitos e o CEP, aos 8.
 */
const DIGITOS_DA_COLUNA: Partial<Record<Coluna, number>> = { cpf: 11, cep: 8 };

/** Número de data do Excel → `DD/MM/AAAA`. */
function dataDoExcel(serie: number, datas1904: boolean): string | null {
  if (!Number.isFinite(serie) || serie < 1 || serie > 2958465) return null;
  const base = datas1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const data = new Date(base + Math.floor(serie) * 86400000);
  const dia = String(data.getUTCDate()).padStart(2, "0");
  const mes = String(data.getUTCMonth() + 1).padStart(2, "0");
  return `${dia}/${mes}/${data.getUTCFullYear()}`;
}

/** Número que não é data → texto sem casas decimais desnecessárias. */
function numeroComoTexto(texto: string): string {
  const n = Number(texto);
  if (!Number.isFinite(n)) return texto;
  return Number.isInteger(n) ? String(n) : String(n);
}

/**
 * T215 — salário em célula numérica: o Excel guarda o número binário (às
 * vezes com ruído, como 2045.0000000000002, ou com casas a mais). Na
 * leitura, arredonda a 2 casas, meio para cima, a partir dos 15 algarismos
 * que o Excel mostra; devolve "2045.00". Texto digitado não passa por aqui
 * (casas a mais no texto continuam recusadas na conferência).
 */
function reaisComoTexto(texto: string): string {
  const n = Number(texto);
  if (!Number.isFinite(n) || n < 0 || n >= 1e15) return numeroComoTexto(texto);
  const [inteiro = "0", fracao = ""] = Number(n.toPrecision(15))
    .toFixed(10)
    .split(".");
  let centavos = BigInt(inteiro) * 100n + BigInt(fracao.slice(0, 2) || "0");
  if (Number(fracao[2] ?? "0") >= 5) centavos += 1n;
  return `${centavos / 100n}.${String(centavos % 100n).padStart(2, "0")}`;
}

/** Colunas de valor em reais (célula numérica arredonda a centavos). */
const COLUNAS_DE_REAIS = new Set<Coluna>(["salario"]);

/** Os textos de uma linha da folha, por coluna (vazio onde não há célula). */
function textosDaLinha(linha: LinhaDaFolha): string[] {
  const textos: string[] = [];
  for (const celula of linha.celulas) textos[celula.coluna] = celula.texto;
  return Array.from(textos, (texto) => (texto ?? "").trim());
}

/** Sem as células vazias do fim. */
function semVaziasNoFim(textos: readonly string[]): string[] {
  const saida = [...textos];
  while (saida.length > 0 && saida[saida.length - 1] === "") saida.pop();
  return saida;
}

/** O texto da célula numérica, conforme a coluna (data, reais, dígitos). */
function textoDoNumero(
  coluna: Coluna,
  texto: string,
  datas1904: boolean,
): string {
  if (COLUNAS_DE_DATA.has(coluna)) {
    return dataDoExcel(Number(texto), datas1904) ?? texto;
  }
  if (COLUNAS_DE_REAIS.has(coluna)) return reaisComoTexto(texto);
  const digitos = DIGITOS_DA_COLUNA[coluna];
  const numero = numeroComoTexto(texto);
  if (digitos !== undefined && /^\d+$/.test(numero)) {
    return numero.padStart(digitos, "0");
  }
  return numero;
}

const MENSAGEM_CABECALHO_ALTERADO = `O cabeçalho da aba ${ABA_COLABORADORES} foi alterado. Use o modelo do Evolli sem mudar as linhas 1 a ${LINHA_DO_CABECALHO} (os títulos das colunas ficam na linha ${LINHA_DO_CABECALHO}) — ou o modelo anterior, com a linha 1 exatamente: ${COLUNAS_DO_MODELO_ANTERIOR.join(", ")}.`;
const MENSAGEM_COLUNAS_A_MAIS = `O cabeçalho da aba ${ABA_COLABORADORES} tem colunas fora do modelo. Use o modelo do Evolli, sem colunas a mais.`;

/**
 * Onde está o cabeçalho e quais colunas ele traz: o modelo atual (títulos na
 * linha em blocos, até a 10ª linha preenchida) ou o anterior (cabeçalho
 * técnico exato na linha 1), ou a mensagem que recusa o arquivo.
 */
function localizarCabecalho(
  preenchidas: readonly LinhaDaFolha[],
):
  | { readonly indice: number; readonly colunas: readonly Coluna[] }
  | { readonly erro: string } {
  const primeira = preenchidas[0];
  if (primeira?.numero === 1) {
    const textos = semVaziasNoFim(textosDaLinha(primeira));
    if (
      textos.length === COLUNAS_DO_MODELO_ANTERIOR.length &&
      COLUNAS_DO_MODELO_ANTERIOR.every((coluna, i) => textos[i] === coluna)
    ) {
      return { indice: 0, colunas: COLUNAS_DO_MODELO_ANTERIOR };
    }
  }
  const candidatas = preenchidas.slice(0, LINHAS_ANTES_DO_CABECALHO);
  const indice = candidatas.findIndex((linha) =>
    ehCabecalhoDoModelo(textosDaLinha(linha)),
  );
  if (indice >= 0) {
    // T230 — o modelo atual ou o da T220 (sem "Gestor direto").
    const colunas = colunasDoCabecalhoEmBlocos(
      textosDaLinha(candidatas[indice]!),
    )!;
    return { indice, colunas };
  }

  // Um dos cabeçalhos conhecidos, com colunas a mais no fim?
  const comColunasAMais = candidatas.some((linha, i) => {
    const textos = semVaziasNoFim(textosDaLinha(linha));
    const anterior =
      i === 0 &&
      linha.numero === 1 &&
      COLUNAS_DO_MODELO_ANTERIOR.every((coluna, j) => textos[j] === coluna);
    const atual = ehCabecalhoDoModelo(
      textos.slice(0, ROTULOS_DO_CABECALHO.length),
    );
    const tamanho = anterior
      ? COLUNAS_DO_MODELO_ANTERIOR.length
      : ROTULOS_DO_CABECALHO.length;
    return (anterior || atual) && textos.length > tamanho;
  });
  return {
    erro: comColunasAMais
      ? MENSAGEM_COLUNAS_A_MAIS
      : MENSAGEM_CABECALHO_ALTERADO,
  };
}

/**
 * Lê a aba Colaboradores para a mesma estrutura do CSV (`PlanilhaLida`), ou
 * devolve o erro que recusa o arquivo inteiro. T220 — aceita o modelo atual
 * (em blocos) e o anterior; as outras abas nunca são lidas.
 */
export async function lerPlanilhaXlsx(
  bytes: Uint8Array,
): Promise<PlanilhaLida> {
  try {
    const pasta = await abrirAbas(bytes);
    const folha = await pasta.folha(ABA_COLABORADORES);
    if (folha === null) {
      return {
        erro: `A planilha não tem a aba ${ABA_COLABORADORES}. Use o modelo do Evolli, sem renomear as abas.`,
      };
    }

    for (const linha of folha.linhas) {
      if (linha.celulas.some((c) => c.formula)) {
        return {
          erro: `A planilha tem fórmula na linha ${linha.numero}. Cole só os valores e tente de novo.`,
        };
      }
    }

    const preenchidas = folha.linhas.filter((linha) =>
      linha.celulas.some((c) => c.texto.trim() !== ""),
    );
    const cabecalho = localizarCabecalho(preenchidas);
    if ("erro" in cabecalho) return { erro: cabecalho.erro };
    const { colunas } = cabecalho;

    const linhas: LinhaLida[] = [];
    for (const linha of preenchidas.slice(cabecalho.indice + 1)) {
      const fora = linha.celulas.some(
        (c) => c.coluna >= colunas.length && c.texto.trim() !== "",
      );
      if (fora) {
        return {
          erro: `A linha ${linha.numero} tem conteúdo fora das ${colunas.length} colunas do modelo. Apague o que estiver depois da coluna ${letras(colunas.length - 1)}.`,
        };
      }
      const valores: Partial<Record<Coluna, string>> = {};
      for (const celula of linha.celulas) {
        const coluna = colunas[celula.coluna];
        if (coluna === undefined) continue;
        valores[coluna] = celula.numerica
          ? textoDoNumero(coluna, celula.texto, folha.datas1904)
          : celula.texto;
      }
      for (const coluna of colunas) valores[coluna] ??= "";
      linhas.push({ numero: linha.numero, valores, sobra: false });
    }
    if (linhas.length === 0) {
      return {
        erro: "A planilha não tem nenhuma linha de dados abaixo do cabeçalho.",
      };
    }
    if (linhas.length > LIMITE_DE_LINHAS) {
      return {
        erro: `A planilha tem mais de ${LIMITE_DE_LINHAS} linhas de dados. Divida em arquivos menores.`,
      };
    }
    return { colunas, linhas };
  } catch (erro) {
    if (erro instanceof ArquivoRecusado) return { erro: erro.message };
    return { erro: MENSAGEM_INVALIDO };
  }
}

/** `.xlsx` pelo nome ou pelo conteúdo (assinatura de ZIP). */
export function pareceXlsx(nome: string, primeirosBytes: Uint8Array): boolean {
  if (/\.xlsx$/i.test(nome)) return true;
  return (
    primeirosBytes[0] === 0x50 &&
    primeirosBytes[1] === 0x4b &&
    primeirosBytes[2] === 0x03 &&
    primeirosBytes[3] === 0x04
  );
}
