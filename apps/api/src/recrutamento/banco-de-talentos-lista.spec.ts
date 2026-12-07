/**
 * T232 — R-24 e R-26: a lista do banco de talentos (atalhos, filtros com
 * vários valores, cidade do filtro "Local", contagens), a coluna "Vagas", o
 * "Atualizado", a planilha que segue os filtros e a origem de quem o RH
 * cadastra com currículo. Dados sintéticos.
 */
import { ImportacaoService, origemDoEnvioDoRh } from "./importacao.service";
import {
  atualizadoEm,
  chaveDoLocal,
  contagensDoBanco,
  filtrarBanco,
  LOCAIS_DO_FILTRO,
  passaNosFiltros,
  situacaoDoFiltro,
  vagasEmProcesso,
  type LinhaDoBanco,
} from "./talentos.service";

function linha(p: Partial<LinhaDoBanco> & { nome: string }): LinhaDoBanco {
  return {
    sobrenome: null,
    email: `${p.nome.toLowerCase()}@exemplo.com`,
    cpf: null,
    cidade: null,
    uf: null,
    cargoDesejado: null,
    experiencia: null,
    origem: "candidatura",
    situacao: "sem_processo",
    candidaturas: [],
    ...p,
  };
}

const ANA = linha({
  nome: "Ana",
  situacao: "em_processo",
  origem: "candidatura",
  experiencia: "ate_2_anos",
  cidade: "São Paulo",
  uf: "SP",
  candidaturas: [{}],
});
const BIA = linha({
  nome: "Bia",
  situacao: "ja_participou",
  origem: "importado",
  experiencia: "mais_de_5_anos",
  cidade: "Sao Paulo",
  uf: "SP",
  candidaturas: [{}],
});
const CAIO = linha({
  nome: "Caio",
  situacao: "contratado",
  origem: "cadastro_aberto",
  cidade: "Curitiba",
  uf: "PR",
  candidaturas: [{}],
});
const DANI = linha({
  nome: "Dani",
  situacao: "sem_processo",
  origem: "cadastrado_rh",
});
const TODOS = [ANA, BIA, CAIO, DANI];
const nomes = (l: readonly LinhaDoBanco[]) => l.map((t) => t.nome);

describe("T232 — filtros do banco", () => {
  it("as duas situações sem vaga viram uma só no filtro", () => {
    expect(situacaoDoFiltro("em_processo")).toBe("em_processo");
    expect(situacaoDoFiltro("contratado")).toBe("contratado");
    expect(situacaoDoFiltro("ja_participou")).toBe("sem_vaga");
    expect(situacaoDoFiltro("sem_processo")).toBe("sem_vaga");
  });

  it("vários valores por grupo (OU dentro do grupo, E entre grupos)", () => {
    expect(nomes(filtrarBanco(TODOS, { situacao: "sem_vaga" }))).toEqual([
      "Bia",
      "Dani",
    ]);
    expect(
      nomes(filtrarBanco(TODOS, { situacao: "em_processo,contratado" })),
    ).toEqual(["Ana", "Caio"]);
    expect(
      nomes(
        filtrarBanco(TODOS, {
          situacao: "sem_vaga,em_processo",
          origem: "importado,cadastrado_rh",
        }),
      ),
    ).toEqual(["Bia", "Dani"]);
    // Experiência: quem não informou fica de fora quando o grupo filtra.
    expect(
      nomes(filtrarBanco(TODOS, { experiencia: "ate_2_anos,mais_de_5_anos" })),
    ).toEqual(["Ana", "Bia"]);
    // Valor antigo de uma situação só continua valendo.
    expect(nomes(filtrarBanco(TODOS, { situacao: "ja_participou" }))).toEqual([
      "Bia",
    ]);
    // Valor desconhecido de origem é ignorado.
    expect(filtrarBanco(TODOS, { origem: "xyz" })).toHaveLength(4);
  });

  it("Local: a mesma cidade com ou sem acento", () => {
    expect(chaveDoLocal("São Paulo", "SP")).toBe("SP|sao paulo");
    expect(chaveDoLocal(" ", "SP")).toBeNull();
    expect(chaveDoLocal(null, null)).toBeNull();
    expect(nomes(filtrarBanco(TODOS, { local: "SP|sao paulo" }))).toEqual([
      "Ana",
      "Bia",
    ]);
    expect(passaNosFiltros(CAIO, { local: "SP|sao paulo" })).toBe(false);
  });

  it("atalhos: Importados é só a origem importado", () => {
    expect(nomes(filtrarBanco(TODOS, { segmento: "importados" }))).toEqual([
      "Bia",
    ]);
    expect(nomes(filtrarBanco(TODOS, { segmento: "pelo_rh" }))).toEqual([
      "Bia",
      "Dani",
    ]);
    expect(nomes(filtrarBanco(TODOS, { segmento: "ja_participaram" }))).toEqual(
      ["Ana", "Bia", "Caio"],
    );
    expect(filtrarBanco(TODOS, { segmento: "outro" })).toHaveLength(4);
  });

  it("contagens: atalhos pela busca; opções pelo atalho e pela busca", () => {
    const c = contagensDoBanco(TODOS, {
      segmento: "ja_participaram",
      situacao: "contratado",
    });
    expect(c.segmentos).toEqual({
      todos: 4,
      em_processo: 1,
      ja_participaram: 3,
      cadastro_aberto: 1,
      importados: 1,
    });
    // Os filtros não mudam as contagens das opções (só o atalho e a busca).
    expect(c.facetas.situacao).toEqual({
      em_processo: 1,
      sem_vaga: 1,
      contratado: 1,
    });
    expect(c.facetas.origem).toEqual({
      candidatura: 1,
      cadastro_aberto: 1,
      importado: 1,
      cadastrado_rh: 0,
    });
    // As duas grafias de São Paulo contam juntas, com o rótulo acentuado.
    expect(c.facetas.locais).toEqual([
      { valor: "SP|sao paulo", rotulo: "São Paulo, SP", n: 2 },
      { valor: "PR|curitiba", rotulo: "Curitiba, PR", n: 1 },
    ]);
    const busca = contagensDoBanco(TODOS, { busca: "bia" });
    expect(busca.segmentos.todos).toBe(1);
    expect(busca.segmentos.importados).toBe(1);
  });

  it("Local traz no máximo 60 cidades", () => {
    const muitas = Array.from({ length: LOCAIS_DO_FILTRO + 5 }, (_, i) =>
      linha({ nome: `P${i}`, cidade: `Cidade ${i}`, uf: "MG" }),
    );
    expect(contagensDoBanco(muitas, {}).facetas.locais).toHaveLength(
      LOCAIS_DO_FILTRO,
    );
  });
});

describe("T232 — resumo e linhas", () => {
  const vaga = (id: string, situacao = "publicada") => ({ id, situacao });
  it("vagas abertas com gente em processo, sem repetir a vaga", () => {
    expect(
      vagasEmProcesso([
        {
          colaboradorId: null,
          candidaturas: [
            { etapa: "triagem", colaboradorId: null, vaga: vaga("v1") },
            { etapa: "reprovados", colaboradorId: null, vaga: vaga("v2") },
            {
              etapa: "entrevista",
              colaboradorId: null,
              vaga: vaga("v3", "encerrada"),
            },
          ],
        },
        {
          colaboradorId: null,
          candidaturas: [
            { etapa: "inscritos", colaboradorId: null, vaga: vaga("v1") },
            { etapa: "aprovados", colaboradorId: "c1", vaga: vaga("v4") },
          ],
        },
        {
          colaboradorId: "c9",
          candidaturas: [
            { etapa: "triagem", colaboradorId: null, vaga: vaga("v5") },
          ],
        },
      ]),
    ).toBe(1);
  });

  it("Atualizado: a última candidatura, ou a entrada no banco", () => {
    const entrada = new Date("2026-11-01T10:00:00Z");
    const depois = new Date("2026-11-20T10:00:00Z");
    expect(atualizadoEm({ criadoEm: entrada, candidaturas: [] })).toBe(entrada);
    expect(
      atualizadoEm({
        criadoEm: entrada,
        candidaturas: [
          { criadoEm: new Date("2026-10-01") },
          { criadoEm: depois },
        ],
      }),
    ).toBe(depois);
  });

  it("cadastrar pessoa com currículo entra como cadastrado pelo RH", () => {
    expect(origemDoEnvioDoRh({ manual: true })).toBe("cadastrado_rh");
    expect(origemDoEnvioDoRh({ manual: "true" })).toBe("importado");
    expect(origemDoEnvioDoRh({})).toBe("importado");
  });
});

describe("T232 — planilha do banco segue os filtros (D-28)", () => {
  it("só quem passa nos filtros; sem CPF e sem id; uma entrada por candidatura", async () => {
    const criadoEm = new Date("2026-11-01T10:00:00Z");
    const talentos = [
      {
        id: "11111111-1111-4111-8111-111111111111",
        nome: "Ana",
        sobrenome: null,
        email: "ana@exemplo.com",
        cpf: "11144477735",
        telefone: null,
        cidade: "Curitiba",
        uf: "PR",
        cargoDesejado: null,
        experiencia: null,
        origem: "importado",
        colaboradorId: null,
        criadoEm,
        candidaturas: [
          {
            etapa: "reprovados",
            etapaDesde: criadoEm,
            colaboradorId: null,
            criadoEm,
            reprovadaEm: criadoEm,
            motivoReprovacao: null,
            motivoProprio: { nome: "Perfil diferente" },
            vaga: {
              titulo: "Vaga Teste",
              situacao: "publicada",
              cidade: "Curitiba",
              uf: "PR",
            },
          },
        ],
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        nome: "Bia",
        sobrenome: null,
        email: "bia@exemplo.com",
        cpf: null,
        telefone: null,
        cidade: null,
        uf: null,
        cargoDesejado: null,
        experiencia: null,
        origem: "candidatura",
        colaboradorId: null,
        criadoEm,
        candidaturas: [],
      },
    ];
    const registrarLeitura = jest.fn().mockResolvedValue(undefined);
    const s = new ImportacaoService(
      { talento: { findMany: jest.fn().mockResolvedValue(talentos) } } as never,
      { registrarLeitura } as never,
      {} as never,
    );
    const ctx = {
      actor: { id: "u1", role: "rh", companyId: "e1", email: "rh@exemplo.com" },
      metadata: { ip: null, userAgent: null, requestId: "r1" },
    } as never;
    const r = await s.exportarBanco({ segmento: "importados" }, ctx);
    expect(r.talentos).toHaveLength(1);
    const [ana] = r.talentos;
    expect(ana).not.toHaveProperty("cpf");
    expect(ana).not.toHaveProperty("id");
    expect(JSON.stringify(r)).not.toContain("11144477735");
    expect(ana?.candidaturas).toEqual([
      expect.objectContaining({
        vaga: "Vaga Teste",
        vagaCidade: "Curitiba",
        etapa: "reprovados",
        motivo: "Perfil diferente",
        contratado: false,
      }),
    ]);
    // A busca por CPF ainda funciona, mesmo sem o CPF sair na planilha.
    const porCpf = await s.exportarBanco({ busca: "144477" }, ctx);
    expect(porCpf.talentos.map((t) => t.nome)).toEqual(["Ana"]);
    expect(registrarLeitura).toHaveBeenCalledTimes(2);
  });
});
