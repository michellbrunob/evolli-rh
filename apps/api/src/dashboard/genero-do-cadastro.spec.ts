import { generoDoCadastro } from "./genero-do-cadastro";

describe("T264 — o gênero que o Dashboard usa é o da ficha", () => {
  it("vale o gênero da ficha, mesmo com o campo antigo vazio ou diferente", () => {
    expect(generoDoCadastro({ genero: "masculino", sexo: null })).toBe(
      "masculino",
    );
    expect(generoDoCadastro({ genero: "outro", sexo: "feminino" })).toBe(
      "outro",
    );
  });

  it("sem gênero na ficha, o cadastro antigo continua contando", () => {
    expect(generoDoCadastro({ genero: null, sexo: "feminino" })).toBe(
      "feminino",
    );
    expect(generoDoCadastro({ genero: "", sexo: "nao_informar" })).toBe(
      "prefiro_nao_informar",
    );
  });

  it("falta só quando os dois estão em branco; preferir não informar é resposta", () => {
    expect(generoDoCadastro(null)).toBeNull();
    expect(generoDoCadastro({ genero: null, sexo: " " })).toBeNull();
    expect(
      generoDoCadastro({ genero: "prefiro_nao_informar", sexo: null }),
    ).toBe("prefiro_nao_informar");
  });
});
