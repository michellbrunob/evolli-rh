/**
 * T222 — um relatório em texto corrido sobre o gerador simples: cabeçalho com
 * a identidade da empresa (o nome), título, seções, pares rótulo/valor,
 * parágrafos com quebra de linha e listas, com quebra de página automática e
 * o rodapé "Página N de M".
 */
import {
  DocumentoPdf,
  larguraDoTexto,
  type Cor,
  type PaginaPdf,
} from "./pdf-simples";

const MARGEM = 48;
const TINTA: Cor = [17, 24, 39];
const SUAVE: Cor = [75, 85, 99];
const LINHA: Cor = [209, 213, 219];
const ACAO: Cor = [29, 78, 216];

/** Quebra o texto em linhas que cabem na largura. */
export function quebrarLinhas(
  texto: string,
  largura: number,
  tamanho: number,
  negrito = false,
): string[] {
  const linhas: string[] = [];
  for (const paragrafo of texto.split(/\r?\n/)) {
    const palavras = paragrafo.split(/\s+/).filter(Boolean);
    if (palavras.length === 0) {
      linhas.push("");
      continue;
    }
    let atual = "";
    for (const p of palavras) {
      const tentativa = atual ? `${atual} ${p}` : p;
      if (larguraDoTexto(tentativa, tamanho, negrito) <= largura) {
        atual = tentativa;
      } else {
        if (atual) linhas.push(atual);
        atual = p;
      }
    }
    if (atual) linhas.push(atual);
  }
  return linhas;
}

export class RelatorioPdf {
  private readonly doc: DocumentoPdf;
  private pagina!: PaginaPdf;
  private y = 0;

  constructor(
    private readonly empresa: string,
    titulo: string,
  ) {
    this.doc = new DocumentoPdf(titulo);
    this.novaPagina();
  }

  private get largura(): number {
    return this.pagina.largura - 2 * MARGEM;
  }

  /** Começa outra página (também para separar documentos). */
  novaPagina(): void {
    this.pagina = this.doc.novaPagina();
    this.pagina.retangulo(0, 0, this.pagina.largura, 6, {
      preenchimento: ACAO,
    });
    this.pagina.texto(MARGEM, 32, this.empresa, {
      tamanho: 9,
      negrito: true,
      cor: SUAVE,
    });
    this.y = 56;
  }

  private garantir(altura: number): void {
    if (this.y + altura > this.pagina.altura - MARGEM) this.novaPagina();
  }

  titulo(texto: string): void {
    for (const l of quebrarLinhas(texto, this.largura, 18, true)) {
      this.garantir(24);
      this.pagina.texto(MARGEM, this.y + 16, l, {
        tamanho: 18,
        negrito: true,
        cor: TINTA,
      });
      this.y += 24;
    }
    this.y += 4;
  }

  secao(texto: string): void {
    // O título e ao menos uma linha: nunca sozinho no fim da página.
    this.garantir(48);
    this.y += 10;
    this.pagina.texto(MARGEM, this.y + 12, texto, {
      tamanho: 12,
      negrito: true,
      cor: TINTA,
    });
    this.y += 18;
    this.pagina.linha(MARGEM, this.y, MARGEM + this.largura, this.y, LINHA);
    this.y += 6;
  }

  /** "Rótulo: valor" numa linha (o valor quebra se precisar). */
  campo(rotulo: string, valor: string): void {
    const r = `${rotulo}: `;
    const larguraDoRotulo = larguraDoTexto(r, 10, true);
    const linhas = quebrarLinhas(valor, this.largura - larguraDoRotulo, 10);
    linhas.forEach((l, i) => {
      this.garantir(14);
      if (i === 0)
        this.pagina.texto(MARGEM, this.y + 10, r, {
          tamanho: 10,
          negrito: true,
          cor: SUAVE,
        });
      this.pagina.texto(MARGEM + larguraDoRotulo, this.y + 10, l, {
        tamanho: 10,
        cor: TINTA,
      });
      this.y += 14;
    });
  }

  paragrafo(texto: string, recuo = 0, estilo: { suave?: boolean } = {}): void {
    for (const l of quebrarLinhas(texto, this.largura - recuo, 10)) {
      this.garantir(14);
      this.pagina.texto(MARGEM + recuo, this.y + 10, l, {
        tamanho: 10,
        cor: estilo.suave ? SUAVE : TINTA,
      });
      this.y += 14;
    }
    this.y += 2;
  }

  /** Item de lista com marcador. */
  item(texto: string, nivel = 0): void {
    const recuo = 12 + nivel * 14;
    const linhas = quebrarLinhas(texto, this.largura - recuo - 10, 10);
    linhas.forEach((l, i) => {
      this.garantir(14);
      if (i === 0)
        this.pagina.texto(MARGEM + recuo, this.y + 10, "•", {
          tamanho: 10,
          cor: SUAVE,
        });
      this.pagina.texto(MARGEM + recuo + 10, this.y + 10, l, {
        tamanho: 10,
        cor: TINTA,
      });
      this.y += 14;
    });
  }

  bytes(): Uint8Array {
    const total = this.doc.paginas.length;
    this.doc.paginas.forEach((p, i) => {
      p.textoADireita(
        p.largura - MARGEM,
        p.altura - 24,
        `Página ${i + 1} de ${total}`,
        { tamanho: 8, cor: SUAVE },
      );
    });
    return this.doc.bytes();
  }
}

/**
 * O texto de um HTML já limpo pela lista branca (comentários da 1:1): os
 * parágrafos viram linhas e os itens de lista ganham o marcador.
 */
export function textoDoHtml(html: string | null): string {
  if (!html) return "";
  return html
    .replace(/<li>/g, "\n• ")
    .replace(/<\/(p|li|ul|ol)>/g, "\n")
    .replace(/<br>/g, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;|\u00a0/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\n{2,}/g, "\n")
    .trim();
}
