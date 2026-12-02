import { conferirEmails, type LinhaDeEmail } from "./emails-por-planilha";

/** T224 — D-20: completar os e-mails do time por planilha (dados sintéticos). */
describe("conferirEmails (planilha de e-mails do Portal)", () => {
  const pessoas = new Map<string, string | null>([
    ["p1", null],
    ["p2", "antigo@example.test"],
    ["p3", "igual@example.test"],
    ["p4", null],
  ]);
  const daEmpresa = new Map<string, string>([
    ["antigo@example.test", "p2"],
    ["igual@example.test", "p3"],
    ["de.outra.pessoa@example.test", "p9"],
  ]);
  const l = (
    linha: number,
    colaboradorId: string,
    email: string | null,
  ): LinhaDeEmail => ({ linha, colaboradorId, email });

  it("novo, alterado, igual e vazio (vazio não apaga)", () => {
    const r = conferirEmails(
      [
        l(2, "p1", "  Nova.Pessoa@Example.TEST "),
        l(3, "p2", "trocado@example.test"),
        l(4, "p3", "igual@example.test"),
        l(5, "p4", ""),
      ],
      pessoas,
      daEmpresa,
    );
    expect(r.novos).toBe(1);
    expect(r.alterados).toBe(1);
    expect(r.iguais).toBe(1);
    expect(r.vazios).toBe(1);
    expect(r.erros).toEqual([]);
    expect(r.mudancas).toEqual([
      { colaboradorId: "p1", email: "nova.pessoa@example.test" },
      { colaboradorId: "p2", email: "trocado@example.test" },
    ]);
  });

  it("formato inválido, pessoa fora da empresa e e-mail de outra pessoa", () => {
    const r = conferirEmails(
      [
        l(2, "p1", "sem-arroba"),
        l(3, "fora", "alguem@example.test"),
        l(4, "p4", "de.outra.pessoa@example.test"),
      ],
      pessoas,
      daEmpresa,
    );
    expect(r.erros).toEqual([
      { linha: 2, motivo: "formato" },
      { linha: 3, motivo: "pessoa_nao_encontrada" },
      { linha: 4, motivo: "em_uso" },
    ]);
    expect(r.mudancas).toEqual([]);
  });

  it("o mesmo e-mail em duas linhas, e a mesma pessoa duas vezes", () => {
    const r = conferirEmails(
      [
        l(2, "p1", "dupla@example.test"),
        l(3, "p4", "dupla@example.test"),
        l(4, "p2", "um@example.test"),
        l(5, "p2", "dois@example.test"),
      ],
      pessoas,
      daEmpresa,
    );
    expect(r.erros).toEqual([
      { linha: 2, motivo: "repetido_na_planilha" },
      { linha: 3, motivo: "repetido_na_planilha" },
      { linha: 4, motivo: "pessoa_repetida" },
      { linha: 5, motivo: "pessoa_repetida" },
    ]);
    expect(r.mudancas).toEqual([]);
  });

  it("o e-mail que outra pessoa já usa conta como em uso mesmo em maiúsculas", () => {
    const r = conferirEmails(
      [l(2, "p1", "ANTIGO@example.test")],
      pessoas,
      daEmpresa,
    );
    expect(r.erros).toEqual([{ linha: 2, motivo: "em_uso" }]);
  });
});
