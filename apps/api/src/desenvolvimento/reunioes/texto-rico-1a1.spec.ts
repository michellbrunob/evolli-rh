import { limparHtmlDoComentario } from "../../pessoas/comentarios/conteudo-comentario";
import {
  conferirComentarioDeEntregavel,
  conferirTextoDa1a1,
} from "./texto-rico-1a1";

/** T222 — texto rico da 1:1 (dados sintéticos). */
describe("T222 — texto rico da 1:1", () => {
  it("aceita negrito, itálico, listas e link; tira o resto", () => {
    const r = conferirTextoDa1a1(
      '<p><b>Meta</b> e <i>prazo</i></p><ul><li>um<li>dois</ul><ol><li><a href="https://exemplo.test" onclick="x()">link</a></li></ol><script>alert(1)</script><img src=x onerror=y>',
    );
    expect(r).toEqual({
      ok: true,
      html: '<p><strong>Meta</strong> e <em>prazo</em></p><ul><li>um</li><li>dois</li></ul><ol><li><a href="https://exemplo.test" target="_blank" rel="noopener noreferrer">link</a></li></ol>',
    });
  });
  it("link com javascript: perde o endereço", () => {
    const r = conferirTextoDa1a1('<a href="javascript:alert(1)">x</a>');
    expect(r).toEqual({ ok: true, html: "x" });
  });
  it("vazio, só espaços ou parágrafos vazios: null (pode salvar sem texto)", () => {
    expect(conferirTextoDa1a1(undefined)).toEqual({ ok: true, html: null });
    expect(conferirTextoDa1a1("<p> </p><p><br></p>")).toEqual({
      ok: true,
      html: null,
    });
  });
  it("tipo errado e excesso são recusados", () => {
    expect(conferirTextoDa1a1(42)).toEqual({ ok: false, motivo: "invalido" });
    expect(conferirTextoDa1a1("a".repeat(10_001))).toEqual({
      ok: false,
      motivo: "limite",
    });
  });
  it("os comentários da ficha continuam sem listas (T219)", () => {
    expect(limparHtmlDoComentario("<ul><li>a</li></ul>")).toBe("a");
  });
  it("comentário de entregável: 1 a 2.000 caracteres, aparado", () => {
    expect(conferirComentarioDeEntregavel("  ok  ")).toEqual({
      ok: true,
      texto: "ok",
    });
    expect(conferirComentarioDeEntregavel("   ")).toEqual({ ok: false });
    expect(conferirComentarioDeEntregavel("a".repeat(2001))).toEqual({
      ok: false,
    });
  });
});
