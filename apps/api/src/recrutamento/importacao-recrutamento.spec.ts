import {
  classificarImportacao,
  conferirPessoaDoRh,
  LIMITE_DA_IMPORTACAO,
} from "./importacao-recrutamento";

/** CPFs sintéticos (dígitos verificadores válidos, de exemplo). */
const CPF_A = "11144477735";
const CPF_B = "52998224725";

describe("conferirPessoaDoRh (D-36, D-38)", () => {
  it("só nome e e-mail são obrigatórios", () => {
    const { dados, erros } = conferirPessoaDoRh({
      nome: "Pessoa Exemplo",
      email: "PESSOA@exemplo.com",
    });
    expect(erros).toEqual([]);
    expect(dados).toMatchObject({
      nome: "Pessoa Exemplo",
      email: "pessoa@exemplo.com",
      cpf: null,
      telefone: null,
      cidade: null,
      uf: null,
      cargoDesejado: null,
      experiencia: null,
    });
  });

  it("sem nome ou e-mail: recusa", () => {
    const { erros } = conferirPessoaDoRh({});
    expect(erros.map((e) => `${e.campo}:${e.motivo}`)).toEqual([
      "nome:obrigatorio",
      "email:obrigatorio",
    ]);
  });

  it("CPF e telefone, quando vêm, são conferidos", () => {
    const { erros } = conferirPessoaDoRh({
      nome: "Pessoa",
      email: "p@exemplo.com",
      cpf: "111.444.777-00",
      telefone: "1199",
    });
    expect(erros.map((e) => `${e.campo}:${e.motivo}`)).toEqual([
      "telefone:incompleto",
      "cpf:invalido",
    ]);
  });

  it("CPF e telefone válidos ficam só com os dígitos", () => {
    const { dados } = conferirPessoaDoRh({
      nome: "Pessoa",
      email: "p@exemplo.com",
      cpf: "111.444.777-35",
      telefone: "(11) 98888-7777",
      uf: "sp",
      cargoDesejado: "Assistente",
      experiencia: "ate_2_anos",
    });
    expect(dados).toMatchObject({
      cpf: CPF_A,
      telefone: "11988887777",
      uf: "SP",
      cargoDesejado: "Assistente",
      experiencia: "ate_2_anos",
    });
  });

  it("cargo desejado acima do limite e experiência inválida", () => {
    const { erros } = conferirPessoaDoRh({
      nome: "Pessoa",
      email: "p@exemplo.com",
      cargoDesejado: "x".repeat(141),
      experiencia: "muita",
    });
    expect(erros.map((e) => `${e.campo}:${e.motivo}`)).toEqual([
      "experiencia:invalido",
      "cargoDesejado:longo",
    ]);
  });
});

describe("classificarImportacao (D-36)", () => {
  const pessoa = (email: string, cpf: string | null = null) => ({
    nome: "Pessoa",
    email,
    cpf,
  });

  it("separa prontos, já no banco e com problema", () => {
    const r = classificarImportacao(
      [
        pessoa("nova@exemplo.com"),
        pessoa("antiga@exemplo.com"),
        pessoa("outra@exemplo.com", CPF_B),
        { nome: "", email: "x" },
      ],
      [
        { id: "t1", email: "Antiga@Exemplo.com", cpf: null },
        { id: "t2", email: "diferente@exemplo.com", cpf: CPF_B },
      ],
    );
    expect(r.map((i) => i.situacao)).toEqual([
      "pronto",
      "ja_no_banco",
      "ja_no_banco",
      "com_problema",
    ]);
    expect(r[1]!.talentoId).toBe("t1");
    expect(r[2]!.talentoId).toBe("t2");
    expect(r[3]!.erros.length).toBeGreaterThan(0);
  });

  it("o CPF decide antes do e-mail", () => {
    const r = classificarImportacao(
      [pessoa("a@exemplo.com", CPF_A)],
      [
        { id: "porEmail", email: "a@exemplo.com", cpf: null },
        { id: "porCpf", email: "b@exemplo.com", cpf: CPF_A },
      ],
    );
    expect(r[0]!.talentoId).toBe("porCpf");
  });

  it("repetido no lote (mesmo e-mail ou CPF): o segundo tem problema", () => {
    const r = classificarImportacao(
      [
        pessoa("a@exemplo.com", CPF_A),
        pessoa("A@exemplo.com"),
        pessoa("c@exemplo.com", CPF_A),
      ],
      [],
    );
    expect(r.map((i) => i.situacao)).toEqual([
      "pronto",
      "com_problema",
      "com_problema",
    ]);
    expect(r[1]!.erros).toEqual([{ campo: "email", motivo: "repetido" }]);
    expect(r[2]!.erros).toEqual([{ campo: "cpf", motivo: "repetido" }]);
  });

  it("limite de 50 arquivos por vez", () => {
    expect(LIMITE_DA_IMPORTACAO).toBe(50);
  });
});
