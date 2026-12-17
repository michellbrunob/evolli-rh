/**
 * T258 (entrega 6, P-46) — o "Resumo da folha" para a contabilidade: A4
 * deitado, com as datas e quem faz, os totais por coluna e por pessoa e as
 * observações. Sem CPF. Serve de apoio a quem processa a folha: não é a
 * folha oficial, e o Evolli não a envia a ninguém.
 */
import {
  DocumentoPdf,
  cortarTexto,
  larguraDoTexto,
  type PaginaPdf,
} from "../common/pdf/pdf-simples";
import { CORES } from "../common/pdf/relatorio-paisagem";
import { quebrarLinhas } from "../common/pdf/relatorio-pdf";
import { GRUPOS, type GrupoDaColuna } from "./colunas-folha";
import {
  GRUPO,
  VINCULO,
  data,
  mesPorExtenso,
  quantidade,
  reais,
  textoNoPdf,
} from "./pdf-da-previa";
import type { PlanilhaApi } from "./folha.service";

export interface DadosDoResumo {
  readonly empresa: string;
  readonly planilha: Pick<
    PlanilhaApi,
    "competencia" | "situacao" | "colunas" | "linhas"
  >;
  readonly dataFechamento: string | null;
  readonly dataPagamento: string | null;
  /** Quem faz a folha, já por extenso. */
  readonly responsavel: string | null;
  readonly matriculas: ReadonlyMap<string, string | null>;
  /** A observação da folha (para quem a processa). */
  readonly observacaoDaFolha: string | null;
  readonly observacoes: ReadonlyMap<string, string>;
  /** O dia em que saiu (`AAAA-MM-DD`). */
  readonly geradoEm: string;
}

const MARGEM = 36;
const LINHA = 16;
const SITUACAO: Readonly<Record<string, string>> = {
  aberta: "Em preparação",
  em_conferencia: "Em conferência",
  fechada: "Fechada no Evolli",
};

interface ColunaDaTabela {
  readonly titulo: string;
  readonly largura: number;
  readonly direita?: boolean;
}

export interface TotaisPorGrupo {
  readonly ganhos: number;
  readonly adicionais: number;
  readonly descontos: number;
  readonly empresa: number;
}

/** Os totais de uma pessoa por grupo (quantidade não soma). */
export function totaisPorGrupo(
  colunas: PlanilhaApi["colunas"],
  celulas: PlanilhaApi["linhas"][number]["celulas"],
): TotaisPorGrupo {
  const de = (g: GrupoDaColuna) =>
    colunas
      .filter((c) => c.grupo === g && c.formato !== "quantidade")
      .reduce((s, c) => s + (celulas[c.id]?.centavos ?? 0), 0);
  return {
    ganhos: de("ganhos"),
    adicionais: de("adicionais"),
    descontos: de("descontos"),
    empresa: de("empresa"),
  };
}

const pessoas = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;

class Resumo {
  private readonly doc: DocumentoPdf;
  private pagina!: PaginaPdf;
  private y = 0;

  constructor(
    private readonly empresa: string,
    titulo: string,
  ) {
    this.doc = new DocumentoPdf(titulo);
    this.nova();
  }

  get largura(): number {
    return this.pagina.largura - 2 * MARGEM;
  }

  private nova(): void {
    this.pagina = this.doc.novaPagina(true);
    this.pagina.retangulo(0, 0, this.pagina.largura, 5, {
      preenchimento: CORES.azul,
    });
    this.pagina.texto(MARGEM, 26, cortarTexto(this.empresa, 500, 9, true), {
      tamanho: 9,
      negrito: true,
      cor: CORES.suave,
    });
    this.y = 40;
  }

  private cabe(altura: number): boolean {
    return this.y + altura <= this.pagina.altura - MARGEM;
  }

  titulo(texto: string): void {
    this.pagina.texto(MARGEM, this.y + 16, texto, {
      tamanho: 17,
      negrito: true,
      cor: CORES.tinta,
    });
    this.y += 26;
  }

  secao(texto: string): void {
    // O título, o cabeçalho e ao menos duas linhas na mesma página.
    if (!this.cabe(26 + 3 * LINHA)) this.nova();
    this.y += 10;
    this.pagina.texto(MARGEM, this.y + 11, texto, {
      tamanho: 11.5,
      negrito: true,
      cor: CORES.tinta,
    });
    this.y += 18;
  }

  texto(conteudo: string, negrito = false): void {
    for (const l of quebrarLinhas(conteudo, this.largura, 9, negrito)) {
      if (!this.cabe(13)) this.nova();
      this.pagina.texto(MARGEM, this.y + 9, l, {
        tamanho: 9,
        negrito,
        cor: negrito ? CORES.tinta : CORES.suave,
      });
      this.y += 13;
    }
  }

  private linha(
    colunas: readonly ColunaDaTabela[],
    valores: readonly string[],
    estilo: "cabecalho" | "grupo" | "comum" | "total",
  ): void {
    const forte = estilo !== "comum";
    if (estilo !== "comum")
      this.pagina.retangulo(MARGEM, this.y, this.largura, LINHA, {
        preenchimento: estilo === "cabecalho" ? CORES.fundo : CORES.azulSuave,
      });
    let x = MARGEM;
    colunas.forEach((c, i) => {
      const t = cortarTexto(valores[i] ?? "", c.largura - 10, 8.5, forte);
      const e = {
        tamanho: 8.5,
        negrito: forte,
        cor: estilo === "cabecalho" ? CORES.suave : CORES.tinta,
      };
      if (c.direita)
        // Números e "R$" têm a mesma largura em negrito: alinham pela normal.
        this.pagina.texto(
          x + c.largura - 5 - larguraDoTexto(t, 8.5, estilo === "cabecalho"),
          this.y + 11,
          t,
          e,
        );
      else this.pagina.texto(x + 5, this.y + 11, t, e);
      x += c.largura;
    });
    this.y += LINHA;
    if (estilo === "comum")
      this.pagina.linha(
        MARGEM,
        this.y,
        MARGEM + this.largura,
        this.y,
        CORES.linha,
      );
  }

  /** A tabela repete o cabeçalho a cada página. */
  tabela(
    colunas: readonly ColunaDaTabela[],
    linhas: readonly {
      readonly valores: readonly string[];
      readonly estilo?: "grupo" | "total";
    }[],
  ): void {
    const titulos = colunas.map((c) => c.titulo);
    this.linha(colunas, titulos, "cabecalho");
    linhas.forEach((l) => {
      // O nome do grupo nunca fica sozinho no fim da página.
      if (!this.cabe(l.estilo === "grupo" ? 2 * LINHA : LINHA)) {
        this.nova();
        this.linha(colunas, titulos, "cabecalho");
      }
      this.linha(colunas, l.valores, l.estilo ?? "comum");
    });
  }

  bytes(rodape: string): Uint8Array {
    const total = this.doc.paginas.length;
    this.doc.paginas.forEach((p, i) => {
      const e = { tamanho: 8, cor: CORES.suave };
      p.texto(MARGEM, p.altura - 18, rodape, e);
      p.textoADireita(
        p.largura - MARGEM,
        p.altura - 18,
        `Página ${i + 1} de ${total}`,
        e,
      );
    });
    return this.doc.bytes();
  }
}

export function pdfDoResumo(d: DadosDoResumo): Uint8Array {
  const { planilha } = d;
  const mes = mesPorExtenso(planilha.competencia);
  const fechada = planilha.situacao === "fechada";
  const pdf = new Resumo(d.empresa, `Resumo da folha de ${mes}`);

  pdf.titulo(`Resumo da folha de ${mes}`);
  pdf.texto(
    [
      `Situação: ${SITUACAO[planilha.situacao] ?? planilha.situacao}`,
      `Fechamento: ${data(d.dataFechamento)}`,
      `Pagamento: ${data(d.dataPagamento)}`,
      `Quem faz a folha: ${d.responsavel ?? "não informado"}`,
      pessoas(planilha.linhas.length),
    ].join("   |   "),
    true,
  );
  pdf.texto(
    fechada
      ? "Valores de apoio para quem processa a folha. Não é a folha oficial nem holerite; INSS e IRRF calculados no Evolli servem de conferência."
      : "PRÉVIA: os valores ainda podem mudar até o fechamento. Não é a folha oficial nem holerite; INSS e IRRF calculados no Evolli servem de conferência.",
  );

  const somas = planilha.linhas.map((l) =>
    totaisPorGrupo(planilha.colunas, l.celulas),
  );
  const soma = (g: GrupoDaColuna) => somas.reduce((s, t) => s + t[g], 0);
  const liquido = planilha.linhas.reduce((s, l) => s + l.totais.liquido, 0);

  pdf.secao("Totais por coluna");
  const linhas: {
    valores: readonly string[];
    estilo?: "grupo" | "total";
  }[] = [];
  for (const g of GRUPOS) {
    const usadas = planilha.colunas
      .filter((c) => c.grupo === g)
      .map((c) => {
        const com = planilha.linhas.filter(
          (l) => (l.celulas[c.id]?.quantos ?? 0) > 0,
        );
        return {
          c,
          quantos: com.length,
          total: com.reduce((s, l) => s + l.celulas[c.id]!.centavos, 0),
        };
      })
      .filter((x) => x.quantos > 0);
    if (usadas.length === 0) continue;
    linhas.push({
      valores: [GRUPO[g] ?? g, "", reais(soma(g))],
      estilo: "grupo",
    });
    for (const u of usadas)
      linhas.push({
        valores: [
          u.c.nome,
          String(u.quantos),
          u.c.formato === "quantidade" ? quantidade(u.total) : reais(u.total),
        ],
      });
  }
  linhas.push({
    valores: ["Líquido (ganhos + adicionais - descontos)", "", reais(liquido)],
    estilo: "total",
  });
  pdf.tabela(
    [
      { titulo: "Coluna", largura: pdf.largura - 250 },
      { titulo: "Pessoas", largura: 90, direita: true },
      { titulo: "Total", largura: 160, direita: true },
    ],
    linhas,
  );

  pdf.secao("Por pessoa");
  const valor = 82;
  pdf.tabela(
    [
      { titulo: "Nome", largura: pdf.largura - 5 * valor - 130 },
      { titulo: "Matrícula", largura: 60 },
      { titulo: "Contrato", largura: 70 },
      { titulo: "Ganhos", largura: valor, direita: true },
      { titulo: "Adicionais", largura: valor, direita: true },
      { titulo: "Descontos", largura: valor, direita: true },
      { titulo: "Líquido", largura: valor, direita: true },
      { titulo: "Custo empresa", largura: valor, direita: true },
    ],
    [
      ...planilha.linhas.map((l, i) => ({
        valores: [
          l.nome,
          d.matriculas.get(l.folhaPessoaId) ?? "",
          VINCULO[l.tipoVinculo] ?? l.tipoVinculo,
          reais(somas[i]!.ganhos),
          reais(somas[i]!.adicionais),
          reais(somas[i]!.descontos),
          reais(l.totais.liquido),
          reais(somas[i]!.empresa),
        ],
      })),
      {
        valores: [
          "Total",
          "",
          "",
          reais(soma("ganhos")),
          reais(soma("adicionais")),
          reais(soma("descontos")),
          reais(liquido),
          reais(soma("empresa")),
        ],
        estilo: "total" as const,
      },
    ],
  );

  const notas = planilha.linhas.filter((l) =>
    d.observacoes.has(l.folhaPessoaId),
  );
  if (notas.length > 0 || d.observacaoDaFolha) {
    pdf.secao("Observações do RH");
    if (d.observacaoDaFolha) {
      pdf.texto("Da folha", true);
      pdf.texto(textoNoPdf(d.observacaoDaFolha));
    }
    for (const l of notas) {
      pdf.texto(l.nome, true);
      pdf.texto(textoNoPdf(d.observacoes.get(l.folhaPessoaId)!));
    }
  }
  return pdf.bytes(
    `Gerado no Evolli em ${data(d.geradoEm)}. Contém dados de salário: compartilhe só com quem processa a folha.`,
  );
}
