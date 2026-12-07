import { describe, expect, it } from "vitest";
import {
  htmlDoEditor,
  lerTextoFormatado,
  textoDoEditor,
  textoSemFormatacao,
} from "./textoFormatado";

describe("texto formatado da descrição da vaga", () => {
  it("lê parágrafos, listas e marcas de negrito, itálico e sublinhado", () => {
    const blocos = lerTextoFormatado(
      "Buscamos **alguém** para o *time*.\n\n- __Integrar__ pessoas\n- Cuidar da folha\n\n1. Primeiro\n2. Segundo",
    );
    expect(blocos).toEqual([
      {
        tipo: "paragrafo",
        trechos: [
          {
            texto: "Buscamos ",
            negrito: false,
            italico: false,
            sublinhado: false,
          },
          { texto: "alguém", negrito: true, italico: false, sublinhado: false },
          {
            texto: " para o ",
            negrito: false,
            italico: false,
            sublinhado: false,
          },
          { texto: "time", negrito: false, italico: true, sublinhado: false },
          { texto: ".", negrito: false, italico: false, sublinhado: false },
        ],
      },
      {
        tipo: "marcadores",
        itens: [
          [
            {
              texto: "Integrar",
              negrito: false,
              italico: false,
              sublinhado: true,
            },
            {
              texto: " pessoas",
              negrito: false,
              italico: false,
              sublinhado: false,
            },
          ],
          [
            {
              texto: "Cuidar da folha",
              negrito: false,
              italico: false,
              sublinhado: false,
            },
          ],
        ],
      },
      {
        tipo: "numerada",
        itens: [
          [
            {
              texto: "Primeiro",
              negrito: false,
              italico: false,
              sublinhado: false,
            },
          ],
          [
            {
              texto: "Segundo",
              negrito: false,
              italico: false,
              sublinhado: false,
            },
          ],
        ],
      },
    ]);
  });

  it("texto antigo, sem marcas, continua um parágrafo por bloco", () => {
    expect(lerTextoFormatado("Linha um\nLinha dois")).toEqual([
      {
        tipo: "paragrafo",
        trechos: [
          {
            texto: "Linha um\nLinha dois",
            negrito: false,
            italico: false,
            sublinhado: false,
          },
        ],
      },
    ]);
  });

  it("asterisco escapado é texto, não marca", () => {
    expect(textoSemFormatacao("Nota 5\\* e **forte**")).toBe("Nota 5* e forte");
  });

  it("conta só o texto: marcas e prefixos de lista não contam", () => {
    expect(textoSemFormatacao("- **ab**\n1. *c*")).toBe("ab\nc");
  });

  it("o HTML do editor escapa o que a pessoa digitou", () => {
    const html = htmlDoEditor("<script>x</script> **a**");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<b>a</b>");
  });

  it("ida e volta pelo editor preserva o texto formatado", () => {
    const original =
      "Buscamos **alguém** *atento* e __curioso__.\n\n- Um\n- Dois\n\n1. Três";
    const div = document.createElement("div");
    div.innerHTML = htmlDoEditor(original);
    expect(textoDoEditor(div)).toBe(original);
  });

  it("lê o que o navegador gera ao formatar (strong, em, div, br)", () => {
    const div = document.createElement("div");
    div.innerHTML =
      "Olá <strong>mundo</strong><div><em>linha</em> 2</div><ul><li>item <u>x</u></li></ul>";
    expect(textoDoEditor(div)).toBe("Olá **mundo**\n*linha* 2\n\n- item __x__");
  });

  it("escapa no texto as marcas digitadas pela pessoa", () => {
    const div = document.createElement("div");
    div.textContent = "2*3 = 6 e a_b";
    expect(textoDoEditor(div)).toBe("2\\*3 = 6 e a\\_b");
    expect(textoSemFormatacao(textoDoEditor(div))).toBe("2*3 = 6 e a_b");
  });
});
