import {
  LIMITE_HTML_COMENTARIO,
  LIMITE_TEXTO_COMENTARIO,
  conferirConteudoDoComentario,
  limparHtmlDoComentario,
  textoVisivel,
} from "./conteudo-comentario";

/** T219 — limpeza do HTML do comentário por lista branca (D3). */
describe("T219 — limparHtmlDoComentario", () => {
  it("mantém negrito, itálico, sublinhado e parágrafos, em forma canônica", () => {
    expect(
      limparHtmlDoComentario(
        "<p><b>Combinado</b> e <i>feito</i> <u>hoje</u></p>",
      ),
    ).toBe("<p><strong>Combinado</strong> e <em>feito</em> <u>hoje</u></p>");
    expect(limparHtmlDoComentario("<strong>a</strong><em>b</em>")).toBe(
      "<strong>a</strong><em>b</em>",
    );
  });

  it("converte div do editor em parágrafo e mantém quebras de linha", () => {
    expect(limparHtmlDoComentario("um<div>dois<br>três</div>")).toBe(
      "um<p>dois<br>três</p>",
    );
  });

  it("link: só http, https e mailto, sempre em nova aba e com rel seguro", () => {
    expect(
      limparHtmlDoComentario(
        '<a href="https://exemplo.test/a?b=1&amp;c=2" onclick="x()">ver</a>',
      ),
    ).toBe(
      '<a href="https://exemplo.test/a?b=1&amp;c=2" target="_blank" rel="noopener noreferrer">ver</a>',
    );
    expect(
      limparHtmlDoComentario("<a href='mailto:rh@exemplo.test'>m</a>"),
    ).toBe(
      '<a href="mailto:rh@exemplo.test" target="_blank" rel="noopener noreferrer">m</a>',
    );
    // Esquema perigoso: o texto fica, o link não.
    expect(limparHtmlDoComentario('<a href="javascript:alert(1)">x</a>')).toBe(
      "x",
    );
    expect(
      limparHtmlDoComentario('<a href=" jav&#x09;ascript:alert(1)">x</a>'),
    ).toBe("x");
    expect(limparHtmlDoComentario('<a href="data:text/html,oi">x</a>')).toBe(
      "x",
    );
    expect(limparHtmlDoComentario("<a>sem endereço</a>")).toBe("sem endereço");
  });

  it("remove script, style e comentários com o conteúdo; outras tags ficam só com o texto", () => {
    expect(
      limparHtmlDoComentario(
        "a<script>alert(1)</script>b<style>p{}</style>c<!-- x -->d",
      ),
    ).toBe("abcd");
    expect(
      limparHtmlDoComentario(
        '<img src=x onerror="alert(1)"><span style="x">t</span>',
      ),
    ).toBe("t");
    expect(limparHtmlDoComentario("<iframe src=x></iframe>ok")).toBe("ok");
  });

  it("escapa texto e atributos: nada de HTML novo sai do texto", () => {
    expect(limparHtmlDoComentario("1 &lt; 2 &amp; 3 > 0")).toBe(
      "1 &lt; 2 &amp; 3 &gt; 0",
    );
    expect(limparHtmlDoComentario("<b>sem fechar")).toBe(
      "<strong>sem fechar</strong>",
    );
    expect(limparHtmlDoComentario("texto < solto")).toBe("texto &lt; solto");
    expect(
      limparHtmlDoComentario(
        '<a href="https://x.test/&quot;onmouseover=&quot;">l</a>',
      ),
    ).toBe(
      '<a href="https://x.test/&quot;onmouseover=&quot;" target="_blank" rel="noopener noreferrer">l</a>',
    );
  });

  it("fecha tags fora de ordem e ignora fechamento sem abertura", () => {
    expect(limparHtmlDoComentario("<b><i>x</b>y</i></u>")).toBe(
      "<strong><em>x</em></strong>y",
    );
    expect(
      limparHtmlDoComentario(
        "<a href='https://a.test'><a href='https://b.test'>x</a></a>",
      ),
    ).toBe(
      '<a href="https://a.test" target="_blank" rel="noopener noreferrer">x</a>',
    );
  });

  it("tira parágrafos e quebras vazios das pontas", () => {
    expect(limparHtmlDoComentario("<p><br></p><p>oi</p><p><br></p><br>")).toBe(
      "<p>oi</p>",
    );
  });
});

describe("T219 — conferirConteudoDoComentario", () => {
  it("vazio, só espaços ou parágrafos vazios: obrigatório", () => {
    for (const v of ["", "   ", "<p><br></p>", "<p>&nbsp;</p>", "<b> </b>"]) {
      expect(conferirConteudoDoComentario(v)).toEqual({
        ok: false,
        motivo: "obrigatorio",
      });
    }
  });

  it("tipo errado: inválido", () => {
    expect(conferirConteudoDoComentario(42)).toEqual({
      ok: false,
      motivo: "invalido",
    });
    expect(conferirConteudoDoComentario(undefined)).toEqual({
      ok: false,
      motivo: "obrigatorio",
    });
  });

  it("texto visível até o limite passa; um caractere a mais é recusado", () => {
    const no = "a".repeat(LIMITE_TEXTO_COMENTARIO);
    expect(conferirConteudoDoComentario(no)).toEqual({ ok: true, html: no });
    expect(conferirConteudoDoComentario(`${no}b`)).toEqual({
      ok: false,
      motivo: "limite",
    });
  });

  it("HTML limpo acima do teto é recusado mesmo com texto curto", () => {
    const muito = "<b>a</b>".repeat(LIMITE_HTML_COMENTARIO / 8 + 1);
    expect(conferirConteudoDoComentario(muito)).toEqual({
      ok: false,
      motivo: "limite",
    });
  });

  it("devolve o HTML limpo", () => {
    expect(
      conferirConteudoDoComentario('<p onclick="x">Oi <b>Ana</b></p>'),
    ).toEqual({ ok: true, html: "<p>Oi <strong>Ana</strong></p>" });
  });
});

describe("T219 — textoVisivel", () => {
  it("decodifica entidades e conta espaço duro como espaço", () => {
    expect(textoVisivel("<p>a&amp;b&nbsp;c</p>")).toBe("a&b c");
  });
});
