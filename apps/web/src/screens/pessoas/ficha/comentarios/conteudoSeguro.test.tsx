/** T219 — o conteúdo do comentário entra no editor por lista branca. */
import { describe, expect, it } from "vitest";
import { preencherEditor, textoDoEditor } from "./conteudoSeguro";

describe("T219 — preencherEditor", () => {
  it("cria só as tags permitidas, com link seguro, e nunca HTML cru", () => {
    const editor = document.createElement("div");
    preencherEditor(
      editor,
      '<p onclick="x()">Oi <b>Ana</b><img src=x onerror="y()"><script>z()</script> <a href="https://exemplo.test" style="x">site</a> <a href="javascript:alert(1)">ruim</a></p>',
    );
    expect(editor.innerHTML).toBe(
      '<p>Oi <strong>Ana</strong> <a href="https://exemplo.test" target="_blank" rel="noopener noreferrer">site</a> ruim</p>',
    );
  });

  it("texto do editor conta espaço duro como espaço", () => {
    const editor = document.createElement("div");
    editor.innerHTML = "<p>a&nbsp;b</p>";
    expect(textoDoEditor(editor)).toBe("a b");
    expect(textoDoEditor(null)).toBe("");
  });
});
