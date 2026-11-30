/**
 * T218 — o plano em edição no assistente (etapa 2): as 7 categorias padrão
 * sempre presentes, as próprias, a numeração global, mover pontos, conferir
 * um ponto antes de salvar e o corpo de `PUT /plano`.
 */
import { describe, expect, it } from "vitest";
import { categoria, ponto } from "./dadosDeTesteDoPdi";
import {
  adicionarCategoriaPropria,
  conferirPonto,
  moverPonto,
  numeracao,
  planoDoDetalhe,
  planoInicial,
  planoLocalParaEntrada,
  planoParaModelo,
  pontoVazio,
  prazosPeloInicio,
  resumoDaCategoriaLocal,
  totalDePontos,
} from "./planoLocal";

describe("plano local", () => {
  it("começa com as 7 categorias padrão, vazias", () => {
    const plano = planoInicial();
    expect(plano).toHaveLength(7);
    expect(plano.every((c) => c.pontos.length === 0)).toBe(true);
    expect(totalDePontos(plano)).toBe(0);
  });

  it("do detalhe: padrões na ordem, com os pontos; próprias no fim", () => {
    const plano = planoDoDetalhe([
      categoria({ chave: "responsabilidades", nome: "Responsabilidades" }),
      categoria({ id: "propria-1", chave: null, nome: "Idiomas", pontos: [] }),
    ]);
    expect(plano.map((c) => c.nome)).toEqual([
      "Habilidades técnicas",
      "Habilidades interpessoais",
      "Responsabilidades",
      "Competências comportamentais",
      "Competências organizacionais",
      "Resultados",
      "Liderança",
      "Idiomas",
    ]);
    expect(plano[2]!.pontos[0]!.id).toBe("ponto-1");
    expect(plano[2]!.pontos[0]!.entregaveis.map((e) => e.peso)).toEqual([
      50, 50,
    ]);
    expect(plano[7]!.id).toBe("propria-1");
  });

  it("numeração global pela ordem das categorias e dos pontos", () => {
    const plano = planoDoDetalhe([
      categoria({ chave: "lideranca", pontos: [ponto({ id: "z" })] }),
      categoria({
        chave: "habilidades_tecnicas",
        pontos: [ponto({ id: "a" }), ponto({ id: "b" })],
      }),
    ]);
    const n = numeracao(plano);
    const chave = (id: string) =>
      plano.flatMap((c) => c.pontos).find((p) => p.id === id)!.chave;
    expect(n.get(chave("a"))).toBe(1);
    expect(n.get(chave("b"))).toBe(2);
    expect(n.get(chave("z"))).toBe(3);
  });

  it("mover um ponto para cima e para baixo, sem sair da lista", () => {
    const plano = planoDoDetalhe([
      categoria({
        chave: "habilidades_tecnicas",
        pontos: [ponto({ id: "a" }), ponto({ id: "b" })],
      }),
    ]);
    const cat = plano[0]!.chave;
    const movido = moverPonto(plano, cat, 1, -1);
    expect(movido[0]!.pontos.map((p) => p.id)).toEqual(["b", "a"]);
    expect(moverPonto(plano, cat, 0, -1)).toBe(plano);
    expect(moverPonto(plano, cat, 1, 1)).toBe(plano);
  });

  it("categoria própria: nome até 40, sem repetir, até 10", () => {
    let plano = planoInicial();
    const r1 = adicionarCategoriaPropria(plano, "  Idiomas ");
    expect(r1.erro).toBeNull();
    plano = r1.plano;
    expect(plano[7]!.nome).toBe("Idiomas");
    expect(adicionarCategoriaPropria(plano, "idiomas").erro).toBe(
      "Já existe uma categoria com este nome.",
    );
    expect(adicionarCategoriaPropria(plano, "Liderança").erro).toBe(
      "Já existe uma categoria com este nome.",
    );
    expect(adicionarCategoriaPropria(plano, "").erro).toBe(
      "Dê um nome à categoria.",
    );
    expect(adicionarCategoriaPropria(plano, "x".repeat(41)).erro).toBe(
      "Use até 40 caracteres.",
    );
    for (let i = 0; i < 9; i++)
      plano = adicionarCategoriaPropria(plano, `C${i}`).plano;
    expect(adicionarCategoriaPropria(plano, "Outra").erro).toBe(
      "Cada PDI tem até 10 categorias próprias.",
    );
  });

  it("conferir o ponto: título, prazo e entregáveis com título", () => {
    const vazio = pontoVazio();
    expect(conferirPonto(vazio)).toEqual({
      titulo: "Dê um título ao ponto.",
      prazo: "Informe o prazo.",
      entregaveis: { 0: "Descreva o entregável." },
    });
    const ok = {
      ...vazio,
      titulo: "Curso",
      prazo: "2027-01-10",
      entregaveis: [{ ...vazio.entregaveis[0]!, titulo: "Certificado" }],
    };
    expect(conferirPonto(ok)).toEqual({});
    expect(conferirPonto({ ...ok, entregaveis: [] }).semEntregaveis).toBe(
      "Inclua pelo menos um entregável.",
    );
  });

  it("prazo relativo de modelo dispensa a data", () => {
    const p = { ...pontoVazio(), titulo: "X", prazoRelativoMes: 2 };
    p.entregaveis = [{ ...p.entregaveis[0]!, titulo: "Y" }];
    expect(conferirPonto(p)).toEqual({});
  });

  it("resumo da categoria: contagens e títulos", () => {
    const plano = planoDoDetalhe([
      categoria({
        chave: "habilidades_tecnicas",
        pontos: [ponto(), ponto({ id: "p2", titulo: "Outro" })],
      }),
    ]);
    expect(resumoDaCategoriaLocal(plano[0]!)).toBe(
      "2 pontos · 4 entregáveis · Ferramentas do dia a dia, Outro",
    );
    expect(resumoDaCategoriaLocal(plano[1]!)).toBe("Nenhum ponto ainda");
  });

  it("corpo de PUT /plano: padrão pela chave, própria por id ou nome", () => {
    let plano = planoDoDetalhe([
      categoria({ chave: "habilidades_tecnicas" }),
      categoria({ id: "propria-1", chave: null, nome: "Idiomas", pontos: [] }),
    ]);
    plano = adicionarCategoriaPropria(plano, "Nova").plano;
    const corpo = planoLocalParaEntrada(plano);
    expect(corpo.categorias).toHaveLength(9);
    expect(corpo.categorias[0]).toMatchObject({
      chave: "habilidades_tecnicas",
    });
    expect(corpo.categorias[0]!.pontos![0]).toEqual({
      id: "ponto-1",
      titulo: "Ferramentas do dia a dia",
      descricao: "Usar as ferramentas **sem ajuda**.",
      prazo: "2026-12-20",
      prazoRelativoMes: null,
      entregaveis: [
        {
          id: "ent-1",
          titulo: "Concluir o treinamento",
          peso: 50,
          pesoManual: false,
        },
        { id: "ent-2", titulo: "Usar sem ajuda", peso: 50, pesoManual: false },
      ],
    });
    expect(corpo.categorias[7]).toEqual({
      id: "propria-1",
      nome: "Idiomas",
      pontos: [],
    });
    expect(corpo.categorias[8]).toEqual({ nome: "Nova", pontos: [] });
  });

  it("prazos relativos acompanham o início; os escolhidos à mão ficam", () => {
    let plano = planoInicial();
    plano = plano.map((c, i) =>
      i === 0
        ? {
            ...c,
            pontos: [
              {
                ...pontoVazio(),
                titulo: "A",
                prazo: "2026-12-31",
                prazoRelativoMes: 1,
              },
              {
                ...pontoVazio(),
                titulo: "B",
                prazo: "2027-01-15",
                prazoRelativoMes: null,
              },
            ],
          }
        : c,
    );
    const novo = prazosPeloInicio(plano, "2027-01-10");
    expect(novo[0]!.pontos.map((p) => p.prazo)).toEqual([
      "2027-02-09",
      "2027-01-15",
    ]);
    // Sem pontos relativos, o mesmo objeto (nada a redesenhar).
    const vazio = planoInicial();
    expect(prazosPeloInicio(vazio, "2027-01-10")).toBe(vazio);
  });

  it("plano para modelo: prazo vira o mês relativo, dentro da duração", () => {
    let plano = planoInicial();
    plano = adicionarCategoriaPropria(plano, "Idiomas").plano;
    plano = plano.map((c, i) =>
      i === 0
        ? {
            ...c,
            pontos: [
              { ...pontoVazio(), titulo: "Mês 1", prazo: "2026-12-20" },
              { ...pontoVazio(), titulo: "Mês 2", prazo: "2027-01-31" },
              { ...pontoVazio(), titulo: "Passado", prazo: "2026-10-01" },
              { ...pontoVazio(), titulo: "Depois", prazo: "2027-08-01" },
              {
                ...pontoVazio(),
                titulo: "Relativo",
                prazo: "",
                prazoRelativoMes: 2,
              },
            ],
          }
        : c.chavePadrao === null
          ? { ...c, pontos: [{ ...pontoVazio(), titulo: "Inglês", prazo: "" }] }
          : c,
    );
    const m = planoParaModelo(plano, "2026-12-01", 3);
    expect(m.categorias[0]!.chave).toBe("habilidades_tecnicas");
    expect(m.categorias[0]!.pontos.map((p) => p.prazoRelativoMes)).toEqual([
      1, 2, 1, 3, 2,
    ]);
    const propria = m.categorias.find((c) => c.nome === "Idiomas")!;
    expect(propria.chave).toBeUndefined();
    // Sem prazo: o último mês.
    expect(propria.pontos[0]!.prazoRelativoMes).toBe(3);
    expect(propria.pontos[0]!.entregaveis[0]).toEqual({
      titulo: "",
      peso: 100,
      pesoManual: false,
    });
    // Sem categorias vazias.
    expect(m.categorias).toHaveLength(2);
  });
});
