/**
 * T229 — páginas públicas do Recrutamento: o formulário só envia com
 * consentimento (LGPD) e currículo; o envio é em dois passos (dados → passe
 * → arquivo); o campo-armadilha só vai ao servidor se alguém o preencheu; o
 * CEP preenche a cidade; a recusa do arquivo deixa reenviar só o arquivo; e
 * a página da vaga nunca mostra dado interno. Dados sintéticos.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ErroPublicoDoRecrutamento,
  type CarreirasPublicas,
  type criarClientePublicoDoRecrutamento,
  type PaginaDaVagaPublica,
} from "../../api/recrutamentoPublicoClient";
import {
  CadastroNoBancoDeTalentos,
  CarreirasDaEmpresa,
  errosDoFormulario,
  filtrarVagasPublicas,
  publicadaHa,
  salarioCurto,
  VagaPublicaDaEmpresa,
} from "./RecrutamentoPublico";

type Cliente = ReturnType<typeof criarClientePublicoDoRecrutamento>;

const CARREIRAS: CarreirasPublicas = {
  empresa: {
    nome: "Empresa Teste",
    cidade: "Cidade Teste",
    uf: "MG",
    porte: null,
  },
  pagina: { codigo: "1234", slug: "empresa-teste", bancoAberto: true },
  vagas: [],
};

const PASSE = {
  envioId: "e1",
  token: "t1",
  validoAte: "2099-01-01T00:00:00.000Z",
};

function falso(p: Partial<Cliente> = {}): Cliente {
  return {
    carreiras: vi.fn().mockResolvedValue(CARREIRAS),
    vaga: vi.fn(),
    candidatar: vi.fn().mockResolvedValue(PASSE),
    cadastrar: vi.fn().mockResolvedValue(PASSE),
    enviarCurriculo: vi.fn().mockResolvedValue({ ok: true, curriculo: "c1" }),
    cep: vi.fn().mockResolvedValue({
      cidade: "Cidade do CEP",
      uf: "MG",
      bairro: "Bairro do CEP",
    }),
    ...p,
  } as Cliente;
}

const pdf = () =>
  new File(["%PDF-1.4 sintetico"], "curriculo.pdf", {
    type: "application/pdf",
  });

async function preencher(
  api: Cliente,
  opcoes: { consentir?: boolean; armadilha?: string } = {},
) {
  render(<CadastroNoBancoDeTalentos codigo="1234" api={api} />);
  await screen.findByRole("heading", {
    name: "Faça parte do time da Empresa Teste",
  });
  fireEvent.change(document.getElementById("pub-arquivo")!, {
    target: { files: [pdf()] },
  });
  fireEvent.change(screen.getByLabelText(/^Nome/), {
    target: { value: "Pessoa Sintética" },
  });
  fireEvent.change(screen.getByLabelText(/^E-mail/), {
    target: { value: "pessoa@exemplo.test" },
  });
  fireEvent.change(screen.getByLabelText(/^Telefone com DDD/), {
    target: { value: "31999990000" },
  });
  fireEvent.change(screen.getByLabelText(/^CPF/), {
    target: { value: "52998224725" },
  });
  fireEvent.change(screen.getByLabelText(/^CEP/), {
    target: { value: "30140071" },
  });
  // O CEP preenche a cidade (resposta assíncrona do cliente falso).
  await waitFor(() =>
    expect(screen.getByLabelText(/^Cidade/)).toHaveValue("Cidade do CEP"),
  );
  fireEvent.change(screen.getByLabelText(/^Cargo que você procura/), {
    target: { value: "Analista" },
  });
  fireEvent.click(screen.getByLabelText("Até 2 anos"));
  if (opcoes.armadilha) {
    fireEvent.change(document.getElementById("pub-site")!, {
      target: { value: opcoes.armadilha },
    });
  }
  if (opcoes.consentir ?? true) fireEvent.click(screen.getByRole("checkbox"));
}

const enviar = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "Entrar no banco de talentos" }),
  );

describe("T229 — cadastro público no banco de talentos", () => {
  it("sem consentimento não envia nada ao servidor", async () => {
    const api = falso();
    await preencher(api, { consentir: false });
    enviar();
    expect(
      await screen.findByText("Marque que concorda com o uso dos dados."),
    ).toBeInTheDocument();
    expect(api.cadastrar).not.toHaveBeenCalled();
    expect(api.enviarCurriculo).not.toHaveBeenCalled();
  });

  it("consentimento leva à política de privacidade", async () => {
    await preencher(falso(), { consentir: false });
    const link = screen.getByRole("link", {
      name: "Ver política de privacidade",
    });
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("envia em dois passos (dados → passe → arquivo) e confirma; sem o campo-armadilha", async () => {
    const api = falso();
    await preencher(api);
    await waitFor(() =>
      expect(screen.getByLabelText(/^Cidade/)).toHaveValue("Cidade do CEP"),
    );
    enviar();
    expect(
      await screen.findByRole("heading", { name: "Cadastro feito" }),
    ).toBeInTheDocument();
    expect(api.cadastrar).toHaveBeenCalledTimes(1);
    const [codigo, corpo] = vi.mocked(api.cadastrar).mock.calls[0]!;
    expect(codigo).toBe("1234");
    expect(corpo).toMatchObject({
      nome: "Pessoa Sintética",
      email: "pessoa@exemplo.test",
      cidade: "Cidade do CEP",
      cargoDesejado: "Analista",
      experiencia: "ate_2_anos",
      consentimento: true,
    });
    expect(corpo).not.toHaveProperty("site");
    expect(api.enviarCurriculo).toHaveBeenCalledWith(PASSE, expect.any(File));
    expect(
      screen.getByText("Enviamos a confirmação para pessoa@exemplo.test."),
    ).toBeInTheDocument();
  });

  it("o campo-armadilha preenchido vai ao servidor (que recusa em silêncio)", async () => {
    const api = falso();
    await preencher(api, { armadilha: "https://spam.exemplo.test" });
    enviar();
    await waitFor(() => expect(api.cadastrar).toHaveBeenCalled());
    expect(vi.mocked(api.cadastrar).mock.calls[0]![1]).toHaveProperty(
      "site",
      "https://spam.exemplo.test",
    );
  });

  it("arquivo recusado pelo antivírus: os dados ficam, reenvia só o currículo", async () => {
    const enviarCurriculo = vi
      .fn()
      .mockRejectedValueOnce(
        new ErroPublicoDoRecrutamento(422, {
          codigo: "curriculo_reprovado_antivirus",
        }),
      )
      .mockResolvedValueOnce({ ok: true, curriculo: "c2" });
    const api = falso({ enviarCurriculo });
    await preencher(api);
    enviar();
    expect(
      await screen.findByText(
        "O antivírus bloqueou este arquivo. Envie outro.",
      ),
    ).toBeInTheDocument();
    fireEvent.change(document.getElementById("pub-arquivo")!, {
      target: { files: [pdf()] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reenviar currículo" }));
    expect(
      await screen.findByRole("heading", { name: "Cadastro feito" }),
    ).toBeInTheDocument();
    expect(api.cadastrar).toHaveBeenCalledTimes(1);
    expect(enviarCurriculo).toHaveBeenCalledTimes(2);
  });

  it("muitos envios (429) e duplicidade têm mensagem própria", async () => {
    const api = falso({
      cadastrar: vi
        .fn()
        .mockRejectedValue(
          new ErroPublicoDoRecrutamento(429, { codigo: "muitos_envios" }),
        ),
    });
    await preencher(api);
    enviar();
    expect(
      await screen.findByText(
        "Muitas tentativas seguidas. Aguarde um pouco e tente de novo.",
      ),
    ).toBeInTheDocument();
    expect(api.enviarCurriculo).not.toHaveBeenCalled();
  });

  it("recusa do servidor por campo marca o campo", async () => {
    const api = falso({
      cadastrar: vi.fn().mockRejectedValue(
        new ErroPublicoDoRecrutamento(400, {
          codigo: "dados_invalidos",
          camposRecusados: [{ campo: "cpf", motivo: "invalido" }],
        }),
      ),
    });
    await preencher(api);
    enviar();
    expect(
      await screen.findByText("CPF inválido. Confira os números."),
    ).toBeInTheDocument();
  });

  it("banco fechado não mostra formulário", async () => {
    const api = falso({
      carreiras: vi.fn().mockResolvedValue({
        ...CARREIRAS,
        pagina: { ...CARREIRAS.pagina, bancoAberto: false },
      }),
    });
    render(<CadastroNoBancoDeTalentos codigo="1234" api={api} />);
    expect(
      await screen.findByRole("heading", { name: "Cadastro fechado" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
});

describe("T229 — página pública da vaga", () => {
  it("mostra a vaga e o formulário, sem perfil ideal nem dado interno", async () => {
    const pagina = {
      encerrada: false,
      vaga: {
        codigo: "ab12cd",
        slug: "analista-sintetico",
        titulo: "Analista Sintético",
        area: "ti",
        areaNome: "TI",
        nivelNome: "Analista Pleno",
        modeloNome: "Remoto",
        regimeNome: "CLT",
        cidade: "Cidade Teste",
        uf: "MG",
        publicadaEm: "2026-11-01T12:00:00.000Z",
        nivel: "analista_pleno",
        modeloTrabalho: "remoto",
        regime: "clt",
        descricao: "Descrição pública sintética.",
        responsabilidades: ["Responsabilidade pública"],
        requisitosObrigatorios: ["Requisito público"],
        requisitosDesejaveis: [],
        formacaoMinima: null,
        salario: null,
        beneficios: [],
        // Mesmo que chegasse por engano, a página não mostra.
        perfilDesejado: "PERFIL INTERNO SINTÉTICO",
      },
      empresa: CARREIRAS.empresa,
      pagina: CARREIRAS.pagina,
      outras: [],
    } as unknown as PaginaDaVagaPublica;
    const api = falso({ vaga: vi.fn().mockResolvedValue(pagina) });
    const { unmount } = render(
      <VagaPublicaDaEmpresa
        codigoVaga="ab12cd"
        candidatura={false}
        api={api}
      />,
    );
    expect(
      await screen.findByText("Descrição pública sintética."),
    ).toBeInTheDocument();
    for (const link of screen.getAllByRole("link", { name: "Candidatar-se" }))
      expect(link).toHaveAttribute(
        "href",
        "#/vaga/empresa-teste/ab12cd/analista-sintetico?candidatura=1",
      );
    expect(document.body.textContent).not.toContain("PERFIL INTERNO SINTÉTICO");
    unmount();
    render(
      <VagaPublicaDaEmpresa codigoVaga="ab12cd" candidatura={true} api={api} />,
    );
    expect(
      await screen.findByRole("button", { name: "Enviar candidatura" }),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("PERFIL INTERNO SINTÉTICO");
  });

  it("vaga encerrada não aceita candidatura", async () => {
    const pagina: PaginaDaVagaPublica = {
      encerrada: true,
      vaga: { titulo: "Analista Sintético" },
      empresa: CARREIRAS.empresa,
      pagina: CARREIRAS.pagina,
      outras: [],
    };
    const api = falso({ vaga: vi.fn().mockResolvedValue(pagina) });
    render(
      <VagaPublicaDaEmpresa
        codigoVaga="ab12cd"
        candidatura={false}
        api={api}
      />,
    );
    await screen.findByText(/Analista Sintético/);
    expect(
      screen.queryByRole("button", { name: "Enviar candidatura" }),
    ).not.toBeInTheDocument();
  });
});

describe("T229 — conferência local do formulário público", () => {
  const BASE = {
    nome: "Pessoa Sintética",
    sobrenome: "",
    email: "pessoa@exemplo.test",
    telefone: "31999990000",
    cpf: "52998224725",
    cep: "30140071",
    cidade: "",
    uf: "",
    bairro: "",
    experiencia: "",
    mensagem: "",
    cargoDesejado: "",
    sobre: "",
    consentimento: true,
    site: "",
  };

  it("candidatura completa passa; cadastro exige cargo e experiência", () => {
    expect(errosDoFormulario(BASE, "vaga", pdf())).toEqual({});
    expect(
      Object.keys(errosDoFormulario(BASE, "cadastro", pdf())).sort(),
    ).toEqual(["cargoDesejado", "experiencia"]);
  });

  it("currículo obrigatório e até 10 MB", () => {
    expect(errosDoFormulario(BASE, "vaga", null).arquivo).toBe(
      "Envie seu currículo para continuar.",
    );
    const grande = new File(
      [new Uint8Array(10 * 1024 * 1024 + 1)],
      "grande.pdf",
      { type: "application/pdf" },
    );
    expect(errosDoFormulario(BASE, "vaga", grande).arquivo).toBe(
      "O arquivo passa de 10 MB.",
    );
  });

  it("e-mail, telefone, CPF, CEP e consentimento conferidos", () => {
    const e = errosDoFormulario(
      {
        ...BASE,
        email: "x@",
        telefone: "3199",
        cpf: "123",
        cep: "301",
        consentimento: false,
      },
      "vaga",
      pdf(),
    );
    expect(Object.keys(e).sort()).toEqual([
      "cep",
      "consentimento",
      "cpf",
      "email",
      "telefone",
    ]);
  });
});

// T231 — R-101/R-102/R-125: o desenho da referência nas páginas públicas.
const RESUMO = (extra: Record<string, unknown> = {}) => ({
  codigo: "ab12cd",
  slug: "analista-sintetico",
  titulo: "Analista Sintético",
  area: "ti",
  areaNome: "TI",
  nivelNome: "Analista Pleno",
  modeloNome: "Remoto",
  regimeNome: "CLT",
  cidade: "Cidade Teste",
  uf: "MG",
  publicadaEm: "2026-11-01T12:00:00.000Z",
  salario: { minimo: 4000, maximo: 6000 },
  ...extra,
});

describe("T231 — páginas públicas no desenho da referência", () => {
  it("publicada há: hoje, dias, semanas, meses e anos, com concordância", () => {
    const agora = new Date("2026-12-06T12:00:00.000Z");
    const ha = (dias: number) =>
      publicadaHa(
        new Date(agora.getTime() - dias * 864e5).toISOString(),
        agora,
      );
    expect(ha(0)).toBe("Publicada hoje");
    expect(ha(1)).toBe("Publicada há 1 dia");
    expect(ha(3)).toBe("Publicada há 3 dias");
    expect(ha(8)).toBe("Publicada há 1 semana");
    expect(ha(40)).toBe("Publicada há 1 mês");
    expect(ha(70)).toBe("Publicada há 2 meses");
    expect(ha(400)).toBe("Publicada há 1 ano");
    expect(publicadaHa(null)).toBeNull();
  });

  it("salário curto: faixa, valor único, a partir de e a combinar", () => {
    expect(salarioCurto({ minimo: 4000, maximo: 8000 })).toBe(
      "R$ 4.000 – 8.000",
    );
    expect(salarioCurto({ minimo: 4500, maximo: 4500 })).toBe("R$ 4.500");
    expect(salarioCurto({ minimo: null, maximo: 3000 })).toBe("R$ 3.000");
    expect(salarioCurto({ minimo: 5000, maximo: null })).toBe(
      "A partir de R$ 5.000",
    );
    expect(salarioCurto(null)).toBeNull();
  });

  it("a busca ignora acentos e casa título, área, nível e cidade; filtra por área", () => {
    const vagas = [
      RESUMO(),
      RESUMO({
        codigo: "x1",
        titulo: "Gestão de Pessoas",
        area: "rh",
        areaNome: "RH",
      }),
    ] as never;
    expect(
      filtrarVagasPublicas(vagas, "gestao", []).map((v) => v.codigo),
    ).toEqual(["x1"]);
    expect(filtrarVagasPublicas(vagas, "cidade teste", [])).toHaveLength(2);
    expect(
      filtrarVagasPublicas(vagas, "", ["ti"]).map((v) => v.codigo),
    ).toEqual(["ab12cd"]);
  });

  it("carreiras: porte, contador, cartões com salário ou a combinar e convite ao banco", async () => {
    const api = falso({
      carreiras: vi.fn().mockResolvedValue({
        ...CARREIRAS,
        empresa: { ...CARREIRAS.empresa, porte: "1_10" },
        vagas: [
          RESUMO(),
          RESUMO({ codigo: "x2", titulo: "Outra Vaga", salario: null }),
        ],
      }),
    });
    render(<CarreirasDaEmpresa codigo="1234" api={api} />);
    expect(
      await screen.findByRole("heading", { name: "Empresa Teste" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Até 10 pessoas")).toBeInTheDocument();
    expect(screen.getByText("2 vagas abertas")).toBeInTheDocument();
    expect(screen.getByText("R$ 4.000 – 6.000")).toBeInTheDocument();
    expect(screen.getByText("Salário a combinar")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar vaga" }), {
      target: { value: "outra" },
    });
    expect(screen.queryByText("Analista Sintético")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Entrar no banco de talentos" }),
    ).toHaveAttribute(
      "href",
      "#/carreiras/1234/empresa-teste/banco-de-talentos",
    );
  });

  it("vaga: resumo lateral, compartilhar e convite ao banco; salário oculto = a combinar", async () => {
    const api = falso({
      vaga: vi.fn().mockResolvedValue({
        encerrada: false,
        vaga: {
          ...RESUMO(),
          nivel: "analista_pleno",
          modeloTrabalho: "remoto",
          regime: "clt",
          descricao: "Descrição.",
          responsabilidades: [],
          requisitosObrigatorios: [],
          requisitosDesejaveis: [],
          formacaoMinima: null,
          salario: null,
          beneficios: [],
        },
        empresa: CARREIRAS.empresa,
        pagina: CARREIRAS.pagina,
        outras: [],
        totalAbertas: 4,
      }),
    });
    render(
      <VagaPublicaDaEmpresa
        codigoVaga="ab12cd"
        candidatura={false}
        api={api}
      />,
    );
    expect(await screen.findByText("A combinar")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Vagas abertas · 4" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Compartilhar" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Entrar no banco de talentos" }),
    ).toBeInTheDocument();
  });

  it("cadastro: as três garantias a quem deixa o currículo", async () => {
    render(<CadastroNoBancoDeTalentos codigo="1234" api={falso()} />);
    expect(
      await screen.findByText("Seu currículo fica com a empresa"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Você é lembrado nas próximas vagas"),
    ).toBeInTheDocument();
    expect(screen.getByText("Seus dados são seus")).toBeInTheDocument();
  });
});
