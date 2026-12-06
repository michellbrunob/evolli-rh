/**
 * T232 — as regras do funil da vaga (busca, filtros, "novo", linha do
 * cartão, tempo desde a inscrição, rótulos das janelas e desfazer em lote).
 * Dados sintéticos.
 */
import { describe, expect, it } from "vitest";
import type { CandidaturaDoFunil } from "../../api/recrutamentoClient";
import {
  andamentoDaMeta,
  atendeABusca,
  cidadesDoFiltro,
  ehNovo,
  filtrarDoFunil,
  gruposParaDesfazer,
  haQuanto,
  linhaDoCandidato,
  podeEncerrarAoAprovar,
  quantosFiltrosDoFunil,
  resumoDosNomes,
  rotuloDoAprovar,
  rotuloDoReprovar,
  SEM_FILTRO,
  serieDaAtracao,
} from "./regrasDoFunil";

const AGORA = new Date("2026-12-06T15:00:00.000Z");
const horasAntes = (h: number) =>
  new Date(AGORA.getTime() - h * 3_600_000).toISOString();

let seq = 0;
function cand(p: Partial<CandidaturaDoFunil> = {}): CandidaturaDoFunil {
  seq += 1;
  return {
    id: `c${seq}`,
    talentoId: `t${seq}`,
    nome: `Pessoa${seq}`,
    sobrenome: "Teste",
    email: `pessoa${seq}@exemplo.test`,
    telefone: null,
    cidade: null,
    uf: null,
    experiencia: null,
    etapa: "inscritos",
    etapaDesde: horasAntes(100),
    origem: "formulario",
    criadoEm: horasAntes(100),
    colaboradorId: null,
    contratadaEm: null,
    reprovadaEm: null,
    motivoReprovacao: null,
    motivoNome: null,
    temCurriculo: false,
    cargoDesejado: null,
    ...p,
  };
}

describe("T232 — busca e filtros do funil", () => {
  it("a busca acha por nome, e-mail, cargo ou cidade, sem acento", () => {
    const c = cand({
      nome: "Joana",
      cargoDesejado: "Analista de Logística",
      cidade: "São José",
    });
    expect(atendeABusca(c, "joana teste")).toBe(true);
    expect(atendeABusca(c, c.email.slice(0, 6))).toBe(true);
    expect(atendeABusca(c, "logistica")).toBe(true);
    expect(atendeABusca(c, "sao jose")).toBe(true);
    expect(atendeABusca(c, "curitiba")).toBe(false);
    expect(atendeABusca(c, "  ")).toBe(true);
  });

  it("novo: até 48 horas e ainda em Inscritos", () => {
    expect(ehNovo(cand({ criadoEm: horasAntes(47) }), AGORA)).toBe(true);
    expect(ehNovo(cand({ criadoEm: horasAntes(49) }), AGORA)).toBe(false);
    expect(
      ehNovo(cand({ criadoEm: horasAntes(2), etapa: "triagem" }), AGORA),
    ).toBe(false);
  });

  it("filtros: novos, com currículo, cidades e a etapa da URL", () => {
    const lista = [
      cand({ criadoEm: horasAntes(5), cidade: "Campinas", temCurriculo: true }),
      cand({ criadoEm: horasAntes(5), cidade: "Sorocaba" }),
      cand({ cidade: "Campinas", temCurriculo: true, etapa: "triagem" }),
    ];
    const ids = (l: CandidaturaDoFunil[]) => l.map((c) => c.id);
    expect(
      ids(
        filtrarDoFunil(lista, "", { ...SEM_FILTRO, novos: true }, null, AGORA),
      ),
    ).toEqual([lista[0]!.id, lista[1]!.id]);
    expect(
      filtrarDoFunil(
        lista,
        "",
        { ...SEM_FILTRO, comCurriculo: true },
        null,
        AGORA,
      ),
    ).toHaveLength(2);
    expect(
      filtrarDoFunil(
        lista,
        "",
        { ...SEM_FILTRO, cidades: ["Sorocaba"] },
        null,
        AGORA,
      ),
    ).toHaveLength(1);
    expect(
      filtrarDoFunil(lista, "", SEM_FILTRO, "triagem", AGORA),
    ).toHaveLength(1);
  });

  it("o número do botão Filtrar conta cada grupo ligado uma vez", () => {
    expect(quantosFiltrosDoFunil(SEM_FILTRO)).toBe(0);
    expect(
      quantosFiltrosDoFunil({
        novos: true,
        comCurriculo: false,
        cidades: ["A", "B"],
      }),
    ).toBe(2);
  });

  it("cidades da janela: as mais frequentes primeiro, no máximo 12", () => {
    const lista = [
      ...Array.from({ length: 13 }, (_, i) =>
        cand({ cidade: `Cidade ${i + 10}` }),
      ),
      cand({ cidade: "Cidade 99" }),
      cand({ cidade: "Cidade 99" }),
    ];
    const r = cidadesDoFiltro(lista);
    expect(r).toHaveLength(12);
    expect(r[0]).toEqual({ cidade: "Cidade 99", total: 2 });
  });
});

describe("T232 — cartão e janelas", () => {
  it("a linha do cartão: cargo · cidade (ou UF); sem nada, vazia", () => {
    expect(
      linhaDoCandidato({
        cargoDesejado: "Vendedor",
        cidade: "Campinas",
        uf: "SP",
      }),
    ).toBe("Vendedor · Campinas");
    expect(
      linhaDoCandidato({ cargoDesejado: null, cidade: null, uf: "SP" }),
    ).toBe("SP");
    expect(
      linhaDoCandidato({ cargoDesejado: " ", cidade: null, uf: null }),
    ).toBe("");
  });

  it("tempo desde a inscrição", () => {
    expect(haQuanto(horasAntes(0), AGORA)).toBe("agora");
    expect(haQuanto(horasAntes(0.5), AGORA)).toBe("há 30 min");
    expect(haQuanto(horasAntes(5), AGORA)).toBe("há 5 h");
    expect(haQuanto(horasAntes(30), AGORA)).toBe("ontem");
    expect(haQuanto(horasAntes(24 * 4), AGORA)).toBe("há 4 dias");
    expect(haQuanto(horasAntes(24 * 40), AGORA)).toBe("há 1 mês");
    expect(haQuanto(horasAntes(24 * 400), AGORA)).toBe("há 1 ano");
  });

  it("nomes resumidos", () => {
    expect(resumoDosNomes(["Ana"])).toBe("Ana");
    expect(resumoDosNomes(["Ana", "Bia"])).toBe("Ana e Bia");
    expect(resumoDosNomes(["Ana", "Bia", "Cid", "Dri"])).toBe(
      "Ana, Bia e mais 2",
    );
  });

  it("reprovar: o botão diz quantos e se vai e-mail", () => {
    expect(rotuloDoReprovar(1, true)).toBe("Reprovar e enviar e-mail");
    expect(rotuloDoReprovar(3, true)).toBe("Reprovar 3 e enviar e-mail");
    expect(rotuloDoReprovar(1, false)).toBe("Reprovar");
    expect(rotuloDoReprovar(3, false)).toBe("Reprovar 3");
  });

  it("aprovar: encerrar só com a vaga aberta e ninguém sobrando em andamento", () => {
    expect(podeEncerrarAoAprovar(true, 0, "deixar")).toBe(true);
    expect(podeEncerrarAoAprovar(true, 2, "deixar")).toBe(false);
    expect(podeEncerrarAoAprovar(true, 2, "reprovar_sem_aviso")).toBe(true);
    expect(podeEncerrarAoAprovar(false, 0, "deixar")).toBe(false);
  });

  it("aprovar: o botão diz se reprova os outros", () => {
    expect(rotuloDoAprovar(true, 0, "deixar")).toBe(
      "Continuar para a admissão",
    );
    expect(rotuloDoAprovar(true, 2, "reprovar_avisando")).toBe(
      "Reprovar 2 e continuar",
    );
    expect(rotuloDoAprovar(false, 2, "deixar")).toBe("Mover para Aprovados");
    expect(rotuloDoAprovar(false, 2, "reprovar_sem_aviso")).toBe(
      "Mover e reprovar 2",
    );
  });

  it("desfazer em lote: cada um volta para a etapa de onde saiu", () => {
    const r = gruposParaDesfazer(
      new Map([
        ["a", "inscritos"],
        ["b", "triagem"],
        ["c", "inscritos"],
      ]),
    );
    expect(r).toEqual([
      { etapa: "inscritos", ids: ["a", "c"] },
      { etapa: "triagem", ids: ["b"] },
    ]);
  });
});

describe("T232 — indicadores: atração e meta", () => {
  const dia = (i: number) => ({ dia: `d${i}`, total: 1 });
  it("até 62 dias, ponto a ponto; acima, soma de 7 em 7", () => {
    const curto = serieDaAtracao(Array.from({ length: 62 }, (_, i) => dia(i)));
    expect(curto.semanal).toBe(false);
    expect(curto.pontos).toHaveLength(62);
    const longo = serieDaAtracao(Array.from({ length: 63 }, (_, i) => dia(i)));
    expect(longo.semanal).toBe(true);
    expect(longo.pontos).toHaveLength(9);
    expect(longo.pontos[0]).toEqual({ dia: "d0", total: 7 });
    expect(longo.pontos[8]).toEqual({ dia: "d56", total: 7 });
  });

  it("meta: dias restantes, atraso e o quanto já passou", () => {
    expect(andamentoDaMeta({ metaDias: 30, restantes: 10 })).toEqual({
      passados: 20,
      atrasada: false,
      texto: "10 dias restantes",
    });
    expect(andamentoDaMeta({ metaDias: 30, restantes: 0 }).texto).toBe(
      "0 dias restantes",
    );
    expect(andamentoDaMeta({ metaDias: 30, restantes: -1 })).toEqual({
      passados: 30,
      atrasada: true,
      texto: "1 dia de atraso",
    });
  });
});
