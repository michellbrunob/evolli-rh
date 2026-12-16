import { describe, expect, it } from "vitest";
import {
  ANA,
  BIA,
  CAIO,
  DUDA,
  folhaComHolerites,
  holeriteSintetico as h,
  leituraSintetica as l,
} from "./dadosDeTeste";
import {
  abasDosTipos,
  donoDaPaginaAnterior,
  filaDaConferencia,
  ligacoesSugeridas,
  linhasDaLista,
  naBusca,
  noFiltroDaLista,
  nomeParaArquivo,
  numerosDosHolerites,
  precisaDeAtencao,
  proximaPorConferir,
  semPendencia,
  soDiferenca,
} from "./regrasDosHolerites";

describe("T258 — regras da lista de holerites", () => {
  it("em conferência vem antes do que está no Portal; o PJ não faz falta", () => {
    const d = folhaComHolerites([
      h("v1", { situacao: "no_portal", versao: 1 }),
      h("v2", { versao: 2 }),
      h("b", { colaboradorId: BIA, situacao: "retirado" }),
    ]);
    const linhas = linhasDaLista(d, "mensal");
    expect(linhas.map((x) => x.atual?.id ?? null)).toEqual([
      "v2",
      "b",
      null,
      null,
    ]);
    expect(linhas[0]!.noPortal!.id).toBe("v1");
    // Retirado e sem holerite pedem atenção; o PJ, não.
    expect(
      linhas.filter(precisaDeAtencao).map((x) => x.pessoa.colaboradorId),
    ).toEqual([BIA, CAIO]);
    expect(linhas.some((x) => x.pessoa.colaboradorId === DUDA)).toBe(true);
  });

  it("descartado e substituído não aparecem como atuais", () => {
    const d = folhaComHolerites([
      h("x", { situacao: "descartado" }),
      h("y", { situacao: "substituido" }),
    ]);
    expect(linhasDaLista(d, "mensal")[0]!.atual).toBeNull();
  });

  it("outro tipo só mostra quem tem, e só tem aba se houver algo", () => {
    const d = folhaComHolerites([
      h("f", { tipo: "ferias", colaboradorId: BIA }),
    ]);
    expect(linhasDaLista(d, "ferias")).toHaveLength(1);
    expect(abasDosTipos(d)).toEqual([
      { tipo: "mensal", pessoas: 0 },
      { tipo: "ferias", pessoas: 1 },
    ]);
  });

  it("números: páginas da contabilidade, quem recebe, atenção e Portal", () => {
    const d = folhaComHolerites([
      h("a", { situacao: "no_portal", vistoEm: "2026-12-16T10:00:00.000Z" }),
      h("b", { colaboradorId: BIA, diferenca: true }),
      h("s", {
        colaboradorId: null,
        leitura: l({ via: null, motivoSemDono: "sem_cpf" }),
      }),
    ]);
    expect(numerosDosHolerites(d, "mensal")).toMatchObject({
      paginas: 3,
      envios: 1,
      separados: 2,
      recebem: 3,
      // Bia com diferença, Caio sem holerite e a página sem dono.
      atencao: 3,
      noPortal: 1,
      viram: 1,
    });
  });

  it("lote: o limpo entra, a diferença à parte, o aviso só um a um", () => {
    expect(semPendencia(h("a"))).toBe(true);
    const dif = h("b", { diferenca: true });
    expect([semPendencia(dif), soDiferenca(dif)]).toEqual([false, true]);
    const aviso = h("c", {
      diferenca: true,
      leitura: l({ avisos: ["outra_competencia"] }),
    });
    expect([semPendencia(aviso), soDiferenca(aviso)]).toEqual([false, false]);
    // O que o RH ligou ou juntou à mão é conferido um a um.
    for (const leitura of [l({ via: "rh" }), l({ avisos: ["pagina_juntada"] })])
      for (const diferenca of [false, true]) {
        const x = h("d", { leitura, diferenca });
        expect([semPendencia(x), soDiferenca(x)]).toEqual([false, false]);
      }
  });

  it("filtros e busca sem acento", () => {
    const [ana] = linhasDaLista(
      folhaComHolerites([h("a", { situacao: "no_portal" })]),
      "mensal",
    );
    expect(noFiltroDaLista(ana!, "nao_abriram")).toBe(true);
    // Quem confirmou o recebimento não precisa de lembrete.
    const [confirmou] = linhasDaLista(
      folhaComHolerites([
        h("a", {
          situacao: "no_portal",
          confirmadoEm: "2026-12-16T10:00:00.000Z",
        }),
      ]),
      "mensal",
    );
    expect(noFiltroDaLista(confirmou!, "nao_abriram")).toBe(false);
    expect(noFiltroDaLista(ana!, "conferidos")).toBe(false);
    expect(naBusca(ana!.pessoa, "sintetica")).toBe(true);
    expect(naBusca(ana!.pessoa, "15")).toBe(true);
    expect(naBusca(ana!.pessoa, "bia")).toBe(false);
    expect(nomeParaArquivo("João d'Ávila Sá")).toBe("joao-d-avila-sa");
  });

  it("sugestões: uma só, de quem está sem holerite, e cada pessoa uma vez", () => {
    const solta = (id: string, sugestoes: string[]) =>
      h(id, {
        colaboradorId: null,
        leitura: l({ via: null, motivoSemDono: "sem_cpf", sugestoes }),
      });
    const d = folhaComHolerites([
      h("a"),
      solta("p1", [ANA]), // já tem
      solta("p2", [BIA]),
      solta("p3", [CAIO]),
      solta("p4", [CAIO]), // duas para a mesma pessoa
      solta("p5", [BIA, CAIO]), // dúvida
      solta("p6", [DUDA]), // PJ
    ]);
    expect(ligacoesSugeridas(d, "mensal")).toEqual([
      { holeriteId: "p2", colaboradorId: BIA },
    ]);
  });

  it("a página anterior e a próxima por conferir, dando a volta", () => {
    const solta = h("s", { colaboradorId: null, paginas: [2] });
    const d = folhaComHolerites([
      h("a"),
      h("b", { colaboradorId: BIA, situacao: "conferido", paginas: [3] }),
      h("c", { colaboradorId: CAIO, paginas: [4] }),
      solta,
    ]);
    expect(donoDaPaginaAnterior(d, solta)).toBe(ANA);
    const fila = filaDaConferencia(d, "mensal");
    expect(fila).toHaveLength(3);
    expect(proximaPorConferir(fila, ANA)).toBe(CAIO);
    expect(proximaPorConferir(fila, CAIO)).toBe(ANA);
  });
});
