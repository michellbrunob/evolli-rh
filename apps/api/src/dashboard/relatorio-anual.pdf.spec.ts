import { PaginaPdf } from "../common/pdf/pdf-simples";
import { lerFonte } from "../common/pdf/fonte-truetype";
import { PARKINSANS_REGULAR } from "../common/pdf/fontes/parkinsans";
import {
  calcularIndicadoresDoAno,
  periodoDoRelatorio,
  type EntradaDoAno,
  type VinculoDoAno,
} from "./indicadores-do-ano";
import { montarRelatorioAnual, textoDoSelo } from "./relatorio-anual.pdf";
import {
  fraseDeEntradasESaidas,
  inteiro,
  nomeDoArquivo,
  percentual,
  plural,
} from "./textos-do-relatorio";

/**
 * T223 — o PDF do relatório do ano: estrutura (R-08), cabeçalho e rodapé
 * (R-09), "—" com motivo (R-10), sigilo (R-11), o mesmo número em todas as
 * páginas e plural certo (R-12), nenhum nome de pessoa (R-13). Dados
 * sintéticos.
 */

/** Captura o texto de cada página (o que vai para `PaginaPdf.texto`). */
function capturar(): { paginas: Map<PaginaPdf, string[]>; soltar: () => void } {
  const original = PaginaPdf.prototype.texto;
  const paginas = new Map<PaginaPdf, string[]>();
  PaginaPdf.prototype.texto = function (this: PaginaPdf, x, y, t, e) {
    const lista = paginas.get(this) ?? [];
    lista.push(t);
    paginas.set(this, lista);
    original.call(this, x, y, t, e);
  };
  return {
    paginas,
    soltar: () => {
      PaginaPdf.prototype.texto = original;
    },
  };
}

let seq = 0;
function vinculo(extra: Partial<VinculoDoAno> = {}): VinculoDoAno {
  seq += 1;
  return {
    id: `v${seq}`,
    colaboradorId: `c${seq}`,
    tipo: "clt",
    admissao: "2019-03-04",
    desligamento: null,
    departamento: { id: "d1", nome: "Operações" },
    unidade: { id: "u1", nome: "Matriz" },
    centroDeCusto: null,
    area: null,
    cargo: { id: "k1", nome: "Analista" },
    nivel: "Pleno",
    gestorColaboradorId: "c1",
    salario: 3200,
    nascimento: "1988-04-12",
    sexo: seq % 2 ? "feminino" : "masculino",
    escolaridade: "Superior completo",
    ...extra,
  };
}

function entrada(
  vs: VinculoDoAno[],
  extra: Partial<EntradaDoAno> = {},
): EntradaDoAno {
  return {
    periodo: periodoDoRelatorio(2026, "2026-12-01")!,
    hoje: "2026-12-01",
    vinculos: vs,
    movimentos: [],
    ausencias: [],
    reinicios: [],
    beneficios: [],
    pesquisas: [],
    ...extra,
  };
}

const META = {
  empresa: { nome: "Empresa Sintética Ágil", cnpj: "11222333000181" },
  geradoEm: "01/12/2026 às 11:16",
  autor: "Pessoa Exemplo",
};

function montar(e: EntradaDoAno) {
  const cap = capturar();
  try {
    const i = calcularIndicadoresDoAno(e);
    const r = montarRelatorioAnual(i, META);
    const textos = r.documento.paginas.map((p) => cap.paginas.get(p) ?? []);
    return { i, r, textos, tudo: textos.flat() };
  } finally {
    cap.soltar();
  }
}

const time = () => [
  ...Array.from({ length: 12 }, () => vinculo()),
  vinculo({ departamento: { id: "d9", nome: "Diretoria Restrita" } }),
  vinculo({ admissao: "2026-02-10" }),
  vinculo({ admissao: "2026-04-01" }),
  vinculo({ admissao: "2026-07-01" }),
  vinculo({ desligamento: "2026-06-30" }),
  vinculo({
    desligamento: "2026-09-15",
    departamento: { id: "d2", nome: "Comercial" },
  }),
];

describe("T223 — PDF do relatório do ano", () => {
  it("estrutura: capa, sumário, destaques, 5 capítulos, como calculamos e contracapa", () => {
    const { r, textos } = montar(entrada(time()));
    expect(r.paginas).toBe(r.documento.paginas.length);
    expect(r.paginas).toBe(20);
    expect(r.capitulos.map((c) => c.titulo)).toEqual([
      "Visão geral",
      "Pessoas",
      "Movimentação",
      "Remuneração",
      "Clima e saúde",
    ]);
    expect(textos[0]).toContain("Relatório do time");
    expect(textos[1]).toContain("SUMÁRIO");
    expect(textos[2]).toContain("Destaques do ano");
    expect(textos[r.paginas - 2]!.join(" ")).toContain(
      "Como os números são calculados",
    );
    expect(textos[r.paginas - 1]!.join(" ")).toContain("Antes de compartilhar");
    // As páginas dos capítulos não se sobrepõem e seguem em ordem.
    r.capitulos.reduce((anterior, c) => {
      expect(c.paginaInicial).toBe(anterior + 1);
      return c.paginaFinal;
    }, 3);
    // O PDF tem o número de páginas da paginação a seco.
    const bytes = Buffer.from(r.documento.bytes()).toString("latin1");
    expect(bytes).toContain(`/Count ${r.paginas}`);
    expect(bytes.startsWith("%PDF-1.4")).toBe(true);
  });

  it("cabeçalho e rodapé: capítulo, confidencialidade, data, autor e N / total", () => {
    const { r, textos } = montar(entrada(time()));
    const total = String(r.paginas).padStart(2, "0");
    textos.forEach((t, k) => {
      expect(t).toContain(`${String(k + 1).padStart(2, "0")} / ${total}`);
      expect(
        t.some(
          (x) =>
            x.startsWith("Confidencial") &&
            x.includes("11:16") &&
            x.includes("Pessoa Exemplo"),
        ),
      ).toBe(true);
    });
    expect(textos[4]).toContain("01 · Visão geral");
  });

  it("o mesmo número em todas as páginas (R-12)", () => {
    const { i, tudo, textos } = montar(entrada(time()));
    // O texto de cada página numa linha só (as frases quebram em linhas).
    const corrido = textos.map((t) => t.join(" ")).join(" | ");
    const ativos = inteiro(i.quadro.ativosNoFim);
    const ativosNasFrases = tudo
      .flatMap((t) => [...t.matchAll(/(\d[\d.]*) pessoas? ativas?(?=[.,]|$)/g)])
      .map((m) => m[1]);
    expect(ativosNasFrases.length).toBeGreaterThanOrEqual(4);
    expect(new Set(ativosNasFrases)).toEqual(new Set([ativos]));
    // Crescimento e turnover: o mesmo texto em toda frase que os cita.
    const cresc = percentual(i.quadro.crescimento.valor!);
    const nasFrasesDeCrescimento = [
      ...corrido.matchAll(/(?:cresceu|diminuiu) (\d+(?:,\d+)?)%/g),
    ].map((m) => `${m[1]}%`);
    expect(nasFrasesDeCrescimento.length).toBeGreaterThanOrEqual(3);
    expect(new Set(nasFrasesDeCrescimento)).toEqual(new Set([cresc]));
    const turnover = percentual(i.movimentacao.turnoverAnual.valor!);
    const nasFrasesDeTurnover = [
      ...corrido.matchAll(/turnover (?:do ano )?ficou em (\d+(?:,\d+)?)%/gi),
    ].map((m) => `${m[1]}%`);
    expect(nasFrasesDeTurnover.length).toBeGreaterThanOrEqual(2);
    expect(new Set(nasFrasesDeTurnover)).toEqual(new Set([turnover]));
    expect(tudo).toContain(
      fraseDeEntradasESaidas(i.quadro.entradas, i.quadro.saidas),
    );
    // A conta do "como calculamos" fecha com o quadro.
    expect(tudo).toContain(
      `${inteiro(i.quadro.ativosNoInicio)} + ${inteiro(i.quadro.entradas)} − ${inteiro(i.quadro.saidas)} = ${ativos}`,
    );
  });

  it("plural certo: nada de '1 pessoas', '1 saídas' ou '1 dias'", () => {
    const um = [vinculo(), vinculo({ desligamento: "2026-03-10" })];
    const { tudo } = montar(entrada(um));
    const errado = tudo.filter((t) =>
      /(^|[^\d,.])1 (pessoas|saídas|dias|admitidos|desligamentos|campos|pesquisas|respostas|benefícios|grupos|gestores|anos)\b/.test(
        t,
      ),
    );
    expect(errado).toEqual([]);
    expect(plural(1, "pessoa", "pessoas")).toBe("1 pessoa");
  });

  it("T247 (AJ-27): nada de módulo 'que ainda não existe' — o Recrutamento já existe", () => {
    const { tudo } = montar(entrada([vinculo()]));
    const texto = tudo.join(" ");
    expect(texto).not.toMatch(/quando o Evolli tiver|módulo de vagas/);
    expect(texto).toContain(
      "O funil de recrutamento fica no Dashboard, na aba Movimentação.",
    );
  });

  it("sem dado: '—' com o motivo, nunca zero (R-10)", () => {
    const { tudo } = montar(entrada([]));
    expect(tudo).toContain("—");
    expect(tudo.some((t) => t.includes("sem pessoas ativas no período"))).toBe(
      true,
    );
    expect(tudo.some((t) => t.includes("nenhuma pesquisa no ano"))).toBe(true);
    expect(tudo).not.toContain("0,0%");
  });

  it("sigilo: grupo com menos de 3 pessoas não aparece pelo nome (R-11)", () => {
    const { tudo } = montar(entrada(time()));
    expect(tudo.some((t) => t.includes("Diretoria Restrita"))).toBe(false);
    expect(tudo).toContain("Grupos pequenos");
    expect(tudo.some((t) => t.includes("Comercial"))).toBe(false);
  });

  it("fonte do sistema embutida (Parkinsans, com mapa Unicode); só caracteres que ela tem; nenhum nome", () => {
    const { r, tudo } = montar(entrada(time()));
    const fonte = lerFonte(PARKINSANS_REGULAR);
    const faltam = new Set(
      tudo
        .flatMap((t) => [...t])
        .filter((c) => !fonte.glifoDe.has(c.codePointAt(0)!)),
    );
    expect([...faltam]).toEqual([]);
    const pdf = Buffer.from(r.documento.bytes()).toString("latin1");
    expect(pdf).toMatch(/\/BaseFont \/[A-Z]{6}\+Parkinsans-Regular/);
    expect(pdf).toMatch(/\/BaseFont \/[A-Z]{6}\+Parkinsans-SemiBold/);
    expect(pdf).toContain("/FontFile2");
    expect(pdf).toContain("/ToUnicode");
    expect(pdf).not.toContain("/Helvetica");
    // "ó" (U+00F3) está no mapa Unicode: o texto continua pesquisável.
    expect(pdf).toContain("<00F3>");
    // Os ids técnicos das pessoas também não entram.
    expect(tudo.some((t) => /\bc\d+\b|\bv\d+\b/.test(t))).toBe(false);
  });

  it("selos: o texto que a prévia mostra", () => {
    expect(textoDoSelo({ tipo: "pesquisas", aFazer: 1 })).toBe(
      "1 pesquisa a fazer",
    );
    expect(textoDoSelo({ tipo: "pesquisas", aFazer: 2 })).toBe(
      "2 pesquisas a fazer",
    );
    expect(textoDoSelo({ tipo: "aguardando" })).toBe("Aguardando fonte");
    const { r } = montar(entrada([]));
    expect(r.capitulos[3]!.selo).toEqual({ tipo: "aguardando" });
    expect(r.capitulos[4]!.selo).toEqual({ tipo: "pesquisas", aFazer: 3 });
  });

  it("a marca do Evolli: na capa, no cabeçalho de toda página de conteúdo e na contracapa", () => {
    const original = PaginaPdf.prototype.caminhoSvg;
    const marcas = new Map<PaginaPdf, number>();
    PaginaPdf.prototype.caminhoSvg = function (this: PaginaPdf, ...args) {
      marcas.set(this, (marcas.get(this) ?? 0) + 1);
      original.apply(this, args);
    };
    try {
      const { r } = montar(entrada(time()));
      const paginas = r.documento.paginas;
      // Capa: a horizontal (8 caminhos); conteúdo: o símbolo (2 caminhos).
      expect(marcas.get(paginas[0]!)).toBe(8);
      paginas.slice(1, -1).forEach((p) => expect(marcas.get(p)).toBe(2));
      expect(marcas.get(paginas[paginas.length - 1]!)).toBe(10);
    } finally {
      PaginaPdf.prototype.caminhoSvg = original;
    }
  });

  it("R-07: o nome do arquivo", () => {
    expect(
      nomeDoArquivo(
        "Empresa Sintética Ágil",
        periodoDoRelatorio(2026, "2026-12-01")!,
      ),
    ).toBe("relatorio-do-time-empresa-sintetica-agil-2026-ate-01-12.pdf");
    expect(nomeDoArquivo("ACME", periodoDoRelatorio(2025, "2026-12-01")!)).toBe(
      "relatorio-do-time-acme-2025-ate-31-12.pdf",
    );
  });
});
