/**
 * T229 — páginas públicas do Recrutamento: o formulário só envia com
 * consentimento (LGPD) e currículo; o envio é em dois passos (dados → passe
 * → arquivo); o campo-armadilha só vai ao servidor se alguém o preencheu; o
 * CEP preenche a cidade; a recusa do arquivo deixa reenviar só o arquivo; e
 * a página da vaga nunca mostra dado interno. Dados sintéticos.
 */
import {
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
  CarreirasDeExemplo,
  comoTrabalhamos,
  errosDoFormulario,
  filtrarVagasPublicas,
  publicadaHa,
  salarioCurto,
  tamanhoDoArquivo,
  useTituloRestaurado,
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
  // O CEP traz cidade, UF e bairro (mostrados na ajuda do campo).
  expect(
    await screen.findByText("Cidade do CEP, MG · Bairro do CEP"),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/^Cargo que você procura/), {
    target: { value: "Analista" },
  });
  fireEvent.click(screen.getByRole("radio", { name: "Até 2 anos" }));
  if (opcoes.armadilha) {
    fireEvent.change(document.getElementById("pub-site")!, {
      target: { value: opcoes.armadilha },
    });
  }
  if (opcoes.consentir ?? true) fireEvent.click(screen.getByRole("checkbox"));
}

const enviar = () =>
  fireEvent.click(screen.getByRole("button", { name: "Enviar meu cadastro" }));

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
    enviar();
    expect(
      await screen.findByRole("heading", {
        name: "Cadastro recebido, Pessoa!",
      }),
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
      await screen.findByRole("heading", {
        name: "Cadastro recebido, Pessoa!",
      }),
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
      await screen.findByRole("heading", { name: "Banco de talentos fechado" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Voltar para a página de carreiras" }),
    ).toHaveAttribute("href", "#/carreiras/1234/empresa-teste");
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
    await screen.findByRole("heading", { name: "Analista Sintético" });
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
          RESUMO({ codigo: "x3", titulo: "Terceira Vaga" }),
        ],
      }),
    });
    render(<CarreirasDaEmpresa codigo="1234" api={api} />);
    expect(
      await screen.findByRole("heading", { name: "Empresa Teste" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Até 10 pessoas")).toBeInTheDocument();
    expect(screen.getByText("3 vagas abertas")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 4.000 – 6.000")).toHaveLength(2);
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
    expect(await screen.findByText("Contrato")).toBeInTheDocument();
    // T232 — sem salário à mostra, nada de bloco de salário.
    expect(screen.queryByText("Salário mensal")).not.toBeInTheDocument();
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
      await screen.findByText("Só a empresa vê seu currículo"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Entra na lista das próximas vagas"),
    ).toBeInTheDocument();
    expect(screen.getByText("Seus dados são seus")).toBeInTheDocument();
  });
});

// T232 — pente fino das páginas públicas contra a referência.
const VAGA_ABERTA = (extra: Record<string, unknown> = {}) => ({
  encerrada: false,
  vaga: {
    ...RESUMO(),
    nivel: "analista_pleno",
    modeloTrabalho: "remoto",
    regime: "clt",
    descricao: null,
    responsabilidades: [],
    requisitosObrigatorios: [],
    requisitosDesejaveis: [],
    formacaoMinima: null,
    salario: { minimo: 4000, maximo: 6000 },
    beneficios: [],
  },
  empresa: CARREIRAS.empresa,
  pagina: { ...CARREIRAS.pagina, contato: "vagas@exemplo.test" },
  outras: [RESUMO({ codigo: "x9", titulo: "Vaga Vizinha" })],
  totalAbertas: 2,
  ...extra,
});

describe("T232 — páginas públicas: pente fino", () => {
  it('como trabalhamos: 2 a 8 linhas, todas "Rótulo: texto"', () => {
    expect(
      comoTrabalhamos(["Benefícios: VR e plano", "Horário: 8h às 17h"]),
    ).toEqual([
      { rotulo: "Benefícios", valor: "VR e plano" },
      { rotulo: "Horário", valor: "8h às 17h" },
    ]);
    expect(comoTrabalhamos(["Benefícios: VR"])).toBeNull();
    expect(
      comoTrabalhamos(Array.from({ length: 9 }, (_, i) => `Item ${i}: x`)),
    ).toBeNull();
    expect(
      comoTrabalhamos(Array.from({ length: 8 }, (_, i) => `Item ${i}: x`)),
    ).toHaveLength(8);
    expect(comoTrabalhamos(["Benefícios: VR", "sem rótulo"])).toBeNull();
    expect(comoTrabalhamos(["A: x", "Horário: y"])).toBeNull();
    expect(comoTrabalhamos(["A : x", "Horário: y"])).toBeNull();
    expect(comoTrabalhamos([`${"a".repeat(41)}: x`, "Horário: y"])).toBeNull();
  });

  it("tamanho do arquivo em KB ou MB", () => {
    expect(tamanhoDoArquivo(820 * 1024)).toBe("820 KB");
    expect(tamanhoDoArquivo(1.4 * 1024 * 1024)).toBe("1,4 MB");
  });

  it("carreiras sem vagas e sem textos: uma coluna, convite e rodapé com contato e redes", async () => {
    const api = falso({
      carreiras: vi.fn().mockResolvedValue({
        ...CARREIRAS,
        pagina: {
          ...CARREIRAS.pagina,
          contato: "vagas@exemplo.test",
          facebook: "https://facebook.com/empresa-teste",
        },
      }),
    });
    render(<CarreirasDaEmpresa codigo="1234" api={api} />);
    expect(
      await screen.findByRole("heading", { name: "Empresa Teste" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Sobre a/ })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(
      screen.getByRole("heading", {
        name: "Quer ser lembrado quando abrir uma vaga?",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Banco de talentos" }),
    ).toHaveAttribute(
      "href",
      "#/carreiras/1234/empresa-teste/banco-de-talentos",
    );
    expect(
      screen.getByRole("link", { name: "Dúvidas: vagas@exemplo.test" }),
    ).toHaveAttribute("href", "mailto:vagas@exemplo.test");
    expect(
      screen.getByRole("link", { name: "Facebook da Empresa Teste" }),
    ).toHaveAttribute("href", "https://facebook.com/empresa-teste");
  });

  it('carreiras: grade "Como trabalhamos", busca sem resultado e "Ver todas"', async () => {
    const api = falso({
      carreiras: vi.fn().mockResolvedValue({
        ...CARREIRAS,
        pagina: {
          ...CARREIRAS.pagina,
          informacoes: ["Benefícios: VR", "Horário: 8h às 17h"],
        },
        vagas: [
          RESUMO(),
          RESUMO({ codigo: "x2", titulo: "Outra Vaga" }),
          RESUMO({ codigo: "x3", titulo: "Terceira Vaga" }),
        ],
      }),
    });
    render(<CarreirasDaEmpresa codigo="1234" api={api} />);
    expect(await screen.findByText("Como trabalhamos")).toBeInTheDocument();
    expect(screen.getByText("Horário")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Não achou a vaga certa?" }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar vaga" }), {
      target: { value: "nada parecido" },
    });
    expect(
      screen.getByText("Nenhuma vaga com essa busca."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver todas as vagas" }));
    expect(screen.getByText("Terceira Vaga")).toBeInTheDocument();
  });

  it("endereço antigo vira o atual na barra, sem recarregar", async () => {
    window.location.hash = "#/carreiras/1234/nome-antigo?secao=vagas";
    render(<CarreirasDaEmpresa codigo="1234" api={falso()} />);
    await screen.findByRole("heading", { name: "Empresa Teste" });
    expect(window.location.hash).toBe(
      "#/carreiras/1234/empresa-teste?secao=vagas",
    );
    window.location.hash = "";
  });

  it("falha de rede oferece tentar de novo", async () => {
    const carreiras = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("rede"))
      .mockResolvedValue(CARREIRAS);
    render(<CarreirasDaEmpresa codigo="1234" api={falso({ carreiras })} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Empresa Teste" }),
    ).toBeInTheDocument();
    expect(carreiras).toHaveBeenCalledTimes(2);
  });

  it("vaga encerrada: data, vagas abertas da empresa e convite ao banco", async () => {
    const api = falso({
      vaga: vi.fn().mockResolvedValue({
        encerrada: true,
        vaga: { titulo: "Analista Sintético" },
        encerradaEm: "2026-12-01T15:00:00.000Z",
        empresa: CARREIRAS.empresa,
        pagina: CARREIRAS.pagina,
        outras: [RESUMO({ codigo: "x9", titulo: "Vaga Vizinha" })],
      }),
    });
    render(
      <VagaPublicaDaEmpresa
        codigoVaga="ab12cd"
        candidatura={false}
        api={api}
      />,
    );
    expect(
      await screen.findByRole("heading", {
        name: "Esta vaga não recebe mais candidaturas",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/foi encerrada em 01\/12\/2026/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Vagas abertas na Empresa Teste" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Vaga Vizinha")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Deixar meu currículo" }),
    ).toHaveAttribute(
      "href",
      "#/carreiras/1234/empresa-teste/banco-de-talentos",
    );
  });

  it("vaga sem descrição avisa; com salário mostra o bloco; sem outras vagas na página", async () => {
    const api = falso({ vaga: vi.fn().mockResolvedValue(VAGA_ABERTA()) });
    render(
      <VagaPublicaDaEmpresa
        codigoVaga="ab12cd"
        candidatura={false}
        api={api}
      />,
    );
    expect(
      await screen.findByText(/ainda não escreveu uma descrição/),
    ).toBeInTheDocument();
    expect(screen.getByText("Salário mensal")).toBeInTheDocument();
    expect(screen.queryByText("Vaga Vizinha")).not.toBeInTheDocument();
  });

  it("no computador, compartilhar copia o link (não abre o compartilhar do sistema)", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const share = vi.fn();
    Object.assign(navigator, { clipboard: { writeText }, share });
    const api = falso({ vaga: vi.fn().mockResolvedValue(VAGA_ABERTA()) });
    render(
      <VagaPublicaDaEmpresa
        codigoVaga="ab12cd"
        candidatura={false}
        api={api}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Compartilhar" }),
    );
    expect(await screen.findByText("Link da vaga copiado")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
  });

  it("candidatura: partes numeradas, CEP não achado trava e a confirmação é uma página", async () => {
    const cep = vi
      .fn()
      .mockRejectedValueOnce(new ErroPublicoDoRecrutamento(404, {}))
      .mockResolvedValue({ cidade: "Cidade do CEP", uf: "MG", bairro: null });
    const api = falso({ vaga: vi.fn().mockResolvedValue(VAGA_ABERTA()), cep });
    render(
      <VagaPublicaDaEmpresa codigoVaga="ab12cd" candidatura={true} api={api} />,
    );
    expect(
      await screen.findByRole("heading", {
        name: "Tempo de experiência na área",
      }),
    ).toHaveTextContent(/^3/);
    fireEvent.change(document.getElementById("pub-arquivo")!, {
      target: { files: [pdf()] },
    });
    expect(screen.getByText(/pronto para enviar/)).toBeInTheDocument();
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
    expect(
      await screen.findByText("Não achamos esse CEP. Confira os números."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Enviar candidatura" }));
    expect(
      await screen.findByText("Confira o campo destacado."),
    ).toBeInTheDocument();
    expect(api.candidatar).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/^CEP/), {
      target: { value: "30140072" },
    });
    expect(await screen.findByText("Cidade do CEP, MG")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enviar candidatura" }));
    expect(
      await screen.findByRole("heading", {
        name: "Candidatura enviada, Pessoa!",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Enviamos a confirmação para pessoa@exemplo.test. É por esse e-mail que a Empresa Teste vai falar com você.",
      ),
    ).toBeInTheDocument();
    // T232 — os passos seguintes levam o número; o feito leva o visto.
    const passos = screen
      .getAllByRole("listitem")
      .filter((li) => li.closest(".recrut-pub__tempo"));
    expect(passos.map((li) => li.getAttribute("data-estado"))).toEqual([
      "feito",
      "agora",
      "depois",
    ]);
    expect(passos[1]).toHaveTextContent(/^2/);
    expect(passos[2]).toHaveTextContent(/^3/);
    expect(passos[0]).toHaveTextContent(
      /^Candidatura recebidaHoje, \d\d:\d\d$/,
    );
    expect(
      screen.getByRole("heading", { name: "Outras vagas da Empresa Teste" }),
    ).toBeInTheDocument();
    // "Ver vaga" é botão de contorno, como nos cartões de vaga.
    for (const l of screen.getAllByRole("link", { name: /^Ver a vaga / }))
      expect(l).toHaveClass("recrut-pub__botao-claro");
    expect(
      screen.queryByRole("button", { name: "Enviar candidatura" }),
    ).toBeNull();
  });

  it("CEP não achado entra na conferência local", () => {
    const base = {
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
    expect(errosDoFormulario(base, "vaga", pdf(), false)).toEqual({});
    expect(errosDoFormulario(base, "vaga", pdf(), true).cep).toBe(
      "Não achamos esse CEP. Confira os números.",
    );
  });

  it("cadastro: lead com o convite da empresa e a experiência desmarca no segundo clique", async () => {
    const api = falso({
      carreiras: vi.fn().mockResolvedValue({
        ...CARREIRAS,
        pagina: { ...CARREIRAS.pagina, textoConvite: "Convite sintético." },
      }),
    });
    render(<CadastroNoBancoDeTalentos codigo="1234" api={api} />);
    expect(await screen.findByText("Convite sintético.")).toBeInTheDocument();
    const exp = screen.getByRole("radio", { name: "3 a 5 anos" });
    fireEvent.click(exp);
    expect(exp).toHaveAttribute("aria-checked", "true");
    fireEvent.click(exp);
    expect(exp).toHaveAttribute("aria-checked", "false");
  });
});

describe("T232 — título da aba ao sair da página pública", () => {
  it("devolve o título anterior quando a página pública sai da tela", () => {
    document.title = "Painel";
    const h = renderHook(() => useTituloRestaurado());
    document.title = "Vaga pública";
    h.unmount();
    expect(document.title).toBe("Painel");
  });
});

describe("T232 — página de carreiras de exemplo", () => {
  it("mostra empresa e vagas fictícias sem chamar o servidor e sem sair da página", async () => {
    const buscar = vi.spyOn(globalThis, "fetch");
    window.location.hash = "#/carreiras-exemplo";
    render(<CarreirasDeExemplo />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Empresa Exemplo" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(/fictícias/);
    expect(
      screen.getAllByRole("link", { name: /Analista de/ }).length,
    ).toBeGreaterThan(0);
    // fireEvent.click devolve false quando o clique foi barrado.
    expect(
      fireEvent.click(screen.getAllByRole("link", { name: /Analista de/ })[0]!),
    ).toBe(false);
    expect(
      fireEvent.click(
        screen.getByRole("link", { name: "Entrar no banco de talentos" }),
      ),
    ).toBe(false);
    expect(window.location.hash).toBe("#/carreiras-exemplo");
    expect(document.title).toBe("Exemplo de página de carreiras");
    expect(buscar).not.toHaveBeenCalled();
    buscar.mockRestore();
  });
});

describe("T232 — página da vaga: abas e requisitos como a referência", () => {
  it("a aba marcada segue o clique; desejáveis têm cartão próprio", async () => {
    const pagina = VAGA_ABERTA();
    const vaga = {
      ...pagina.vaga,
      descricao: "Descrição sintética.",
      requisitosObrigatorios: ["Obrigatório sintético"],
      requisitosDesejaveis: ["Desejável sintético"],
    };
    const api = falso({
      vaga: vi.fn().mockResolvedValue({ ...pagina, vaga }),
    });
    render(
      <VagaPublicaDaEmpresa
        codigoVaga="ab12cd"
        candidatura={false}
        api={api}
      />,
    );
    const abas = await screen.findByRole("navigation", {
      name: "Partes da vaga",
    });
    const aVaga = within(abas).getByRole("button", { name: "A vaga" });
    const req = within(abas).getByRole("button", { name: "Requisitos" });
    expect(aVaga).toHaveAttribute("aria-current", "true");
    expect(req).not.toHaveAttribute("aria-current");
    fireEvent.click(req);
    expect(req).toHaveAttribute("aria-current", "true");
    expect(aVaga).not.toHaveAttribute("aria-current");
    expect(
      screen
        .getByText("Desejável sintético")
        .closest(".recrut-pub__requisitos"),
    ).toHaveClass("recrut-pub__requisitos--desejaveis");
  });
});
