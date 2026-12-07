import {
  conferirEdicaoDaPagina,
  conferirEndereco,
  corDoTextoSobre,
  ordenarVagasDaPagina,
} from "./carreiras-recrutamento";

describe("conferirEndereco (D-30)", () => {
  it("aceita letras minúsculas, números e hífen, com uma letra", () => {
    expect(conferirEndereco("empresa-exemplo-2")).toEqual({
      slug: "empresa-exemplo-2",
      erro: null,
    });
  });

  it("normaliza caixa e espaços nas pontas", () => {
    expect(conferirEndereco("  Empresa-Exemplo ").slug).toBe("empresa-exemplo");
  });

  it("recusa curto, sem letra, caractere inválido e longo", () => {
    expect(conferirEndereco("ab").erro).toBe("curto");
    expect(conferirEndereco("123").erro).toBe("sem_letra");
    expect(conferirEndereco("empresa_x").erro).toBe("invalido");
    expect(conferirEndereco("empresa x").erro).toBe("invalido");
    expect(conferirEndereco("-empresa").erro).toBe("invalido");
    expect(conferirEndereco("a".repeat(61)).erro).toBe("longo");
    expect(conferirEndereco("a".repeat(60)).erro).toBeNull();
  });
});

describe("corDoTextoSobre (D-33)", () => {
  it("cor escura: texto claro; cor clara: texto escuro", () => {
    expect(corDoTextoSobre("#1A1A2E")).toBe("#FFFFFF");
    expect(corDoTextoSobre("#FFE066")).toBe("#111111");
    expect(corDoTextoSobre("#FFFFFF")).toBe("#111111");
    expect(corDoTextoSobre("#000000")).toBe("#FFFFFF");
  });
});

const VALIDA = {
  slug: "empresa-exemplo",
  nomeNaPagina: "Empresa Exemplo",
  frase: "Fazemos coisas boas",
  apresentacao: "Primeiro parágrafo.\n\nSegundo.",
  informacoes: "Benefício A\n\n  Benefício B  \n",
  corMarca: "#3366cc",
  site: "https://exemplo.com.br",
  linkedin: "https://www.linkedin.com/company/exemplo",
  instagram: "https://instagram.com/exemplo",
  youtube: "https://www.youtube.com/@exemplo",
  facebook: "https://www.facebook.com/exemplo",
  contato: "rh@exemplo.com.br",
  ordemVagas: "area",
  bancoAberto: true,
  textoConvite: "Deixe seu currículo",
  vagasOcultas: ["7e1f2b84-5a8c-4d4c-9a2f-6a4a0f6d9b10"],
};

describe("conferirEdicaoDaPagina (D-29, D-31, D-34)", () => {
  it("dados válidos: normalizados, informações uma por linha", () => {
    const { dados, erros } = conferirEdicaoDaPagina(VALIDA);
    expect(erros).toEqual([]);
    expect(dados.informacoes).toEqual(["Benefício A", "Benefício B"]);
    expect(dados.corMarca).toBe("#3366CC");
    expect(dados.ordemVagas).toBe("area");
    expect(dados.vagasOcultas).toHaveLength(1);
  });

  it("campos opcionais vazios viram nulos", () => {
    const { dados, erros } = conferirEdicaoDaPagina({
      slug: "empresa-exemplo",
      nomeNaPagina: "Empresa Exemplo",
      bancoAberto: false,
    });
    expect(erros).toEqual([]);
    expect(dados).toMatchObject({
      frase: null,
      apresentacao: null,
      informacoes: [],
      corMarca: null,
      site: null,
      facebook: null,
      contato: null,
      ordemVagas: "recentes",
      bancoAberto: false,
      textoConvite: null,
    });
  });

  it("links só https; redes só no domínio da rede", () => {
    const { erros } = conferirEdicaoDaPagina({
      ...VALIDA,
      site: "http://exemplo.com.br",
      linkedin: "https://exemplo.com/linkedin",
      instagram: "javascript:alert(1)",
      youtube: "https://youtube.com.golpe.example/x",
      facebook: "https://facebook.com.golpe.example/x",
    });
    expect(erros.map((e) => e.campo).sort()).toEqual([
      "facebook",
      "instagram",
      "linkedin",
      "site",
      "youtube",
    ]);
  });

  it("T232 — link sem https:// ganha o prefixo (como a referência)", () => {
    const { dados, erros } = conferirEdicaoDaPagina({
      ...VALIDA,
      site: "exemplo.com.br",
      linkedin: "linkedin.com/company/exemplo",
      facebook: "fb.com/exemplo",
    });
    expect(erros).toEqual([]);
    expect(dados.site).toBe("https://exemplo.com.br");
    expect(dados.linkedin).toBe("https://linkedin.com/company/exemplo");
    expect(dados.facebook).toBe("https://fb.com/exemplo");
  });

  it("T232 — nome na página é obrigatório", () => {
    const { erros } = conferirEdicaoDaPagina({ ...VALIDA, nomeNaPagina: "  " });
    expect(erros).toEqual([{ campo: "nomeNaPagina", motivo: "obrigatorio" }]);
  });

  it("T232 — contato para dúvidas é um e-mail", () => {
    const { dados, erros } = conferirEdicaoDaPagina({
      ...VALIDA,
      contato: " RH@Exemplo.com.br ",
    });
    expect(erros).toEqual([]);
    expect(dados.contato).toBe("rh@exemplo.com.br");
    expect(
      conferirEdicaoDaPagina({ ...VALIDA, contato: "fale com o RH" }).erros,
    ).toEqual([{ campo: "contato", motivo: "invalido" }]);
  });

  it("aceita subdomínio legítimo da rede (www, m.)", () => {
    const { erros } = conferirEdicaoDaPagina({
      ...VALIDA,
      youtube: "https://m.youtube.com/@exemplo",
    });
    expect(erros).toEqual([]);
  });

  it("limites: nome, frase, apresentação, informações, cor, ordem e convite", () => {
    const { erros } = conferirEdicaoDaPagina({
      ...VALIDA,
      nomeNaPagina: "x".repeat(81),
      frase: "x".repeat(81),
      apresentacao: "x".repeat(5001),
      informacoes: Array.from({ length: 21 }, (_, i) => `Item ${i}`).join("\n"),
      corMarca: "azul",
      ordemVagas: "salario",
      textoConvite: "x".repeat(241),
      contato: `${"x".repeat(110)}@exemplo.com`,
    });
    expect(Object.fromEntries(erros.map((e) => [e.campo, e.motivo]))).toEqual({
      nomeNaPagina: "longo",
      frase: "longo",
      apresentacao: "longo",
      informacoes: "muitos",
      corMarca: "invalido",
      ordemVagas: "invalido",
      textoConvite: "longo",
      contato: "longo",
    });
  });

  it("apresentação guarda texto simples (nenhuma tag vira HTML)", () => {
    const { dados } = conferirEdicaoDaPagina({
      ...VALIDA,
      apresentacao: "<b>negrito</b>",
    });
    expect(dados.apresentacao).toBe("<b>negrito</b>");
  });

  it("T232 — no limite (80, 80, 240) passa", () => {
    const { erros } = conferirEdicaoDaPagina({
      ...VALIDA,
      nomeNaPagina: "x".repeat(80),
      frase: "x".repeat(80),
      textoConvite: "x".repeat(240),
    });
    expect(erros).toEqual([]);
  });

  it("endereço inválido entra nos erros", () => {
    const { erros } = conferirEdicaoDaPagina({ ...VALIDA, slug: "x" });
    expect(erros).toEqual([{ campo: "slug", motivo: "curto" }]);
  });

  it("vagas ocultas: só ids válidos, sem repetir", () => {
    const id = "7e1f2b84-5a8c-4d4c-9a2f-6a4a0f6d9b10";
    const { dados } = conferirEdicaoDaPagina({
      ...VALIDA,
      vagasOcultas: [id, id, "nao-e-id", 3],
    });
    expect(dados.vagasOcultas).toEqual([id]);
  });
});

describe("ordenarVagasDaPagina (D-29)", () => {
  const vagas = [
    {
      titulo: "B",
      area: "ti",
      cidade: "Curitiba",
      publicadaEm: new Date("2026-12-01"),
    },
    {
      titulo: "A",
      area: "comercial",
      cidade: "Belém",
      publicadaEm: new Date("2026-12-03"),
    },
    {
      titulo: "C",
      area: "rh",
      cidade: "Aracaju",
      publicadaEm: new Date("2026-12-02"),
    },
  ];

  it("mais recentes primeiro", () => {
    expect(
      ordenarVagasDaPagina(vagas, "recentes").map((v) => v.titulo),
    ).toEqual(["A", "C", "B"]);
  });

  it("T232 — sem área ou sem cidade vai para o fim", () => {
    const comVazio = [
      {
        titulo: "Sem",
        area: null,
        cidade: null,
        publicadaEm: new Date("2026-12-09"),
      },
      ...vagas,
    ];
    expect(ordenarVagasDaPagina(comVazio, "area").map((v) => v.titulo)).toEqual(
      ["A", "C", "B", "Sem"],
    );
    expect(
      ordenarVagasDaPagina(comVazio, "cidade").map((v) => v.titulo),
    ).toEqual(["C", "A", "B", "Sem"]);
  });

  it("por área vence a data: a mais antiga de área anterior vem antes", () => {
    const outras = [
      {
        titulo: "Nova",
        area: "ti",
        cidade: null,
        publicadaEm: new Date("2026-12-04"),
      },
      {
        titulo: "Antiga",
        area: "comercial",
        cidade: null,
        publicadaEm: new Date("2026-11-01"),
      },
    ];
    expect(ordenarVagasDaPagina(outras, "area").map((v) => v.titulo)).toEqual([
      "Antiga",
      "Nova",
    ]);
    expect(ordenarVagasDaPagina(outras, "cidade").map((v) => v.titulo)).toEqual(
      ["Nova", "Antiga"],
    );
  });

  it("por área (nome da área) e por cidade, sem acento", () => {
    expect(ordenarVagasDaPagina(vagas, "area").map((v) => v.titulo)).toEqual([
      "A",
      "C",
      "B",
    ]);
    expect(ordenarVagasDaPagina(vagas, "cidade").map((v) => v.titulo)).toEqual([
      "C",
      "A",
      "B",
    ]);
  });
});
