/**
 * T258 — as planilhas da folha, geradas no navegador com o que a tela já
 * mostra (entrega 6, P-45 e P-46): o mês no formato da planilha da tela
 * (grupos, uma coluna por rubrica visível, somas por fórmula e totais), o
 * ano com uma aba por mês e a prévia de uma pessoa. Sem CPF: só nome,
 * matrícula, contrato, cargo e departamento. O aviso do topo diz se é
 * prévia ou folha fechada no Evolli: nunca é a folha oficial.
 */
import type {
  FolhaDaCompetencia,
  PlanilhaDaFolha,
  PreviaDaPessoa,
  RubricaDaFolha,
} from "../../api/folhaClient";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import {
  type AbaXlsx,
  type CelulaXlsx,
  type EstiloDeLinhaXlsx,
  letras,
  montarXlsx,
} from "../pessoas/importacao/planilhaXlsx";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import {
  BLOCOS,
  TITULO_DO_BLOCO,
  TOTAL_DO_BLOCO,
  colunasDoBloco,
  rotuloDaColuna,
  totalDoBloco,
} from "./regrasDaPessoa";
import {
  CONFERENCIA,
  RESPONSAVEL_DA_FOLHA,
  SITUACAO_DA_FOLHA,
} from "./textosDaFolha";

const reais = (centavos: number) => ({
  numero: Math.round(centavos) / 100,
  formato: "moeda" as const,
});

export const nomeDaPlanilhaDaFolha = (competencia: string) =>
  `folha-${competencia}.xlsx`;

export function avisoDaPlanilha(folha: FolhaDaCompetencia): string {
  const mes = formatarCompetenciaPorExtenso(folha.competencia);
  return folha.situacao === "fechada"
    ? `Folha de ${mes} fechada no Evolli. Conferência interna: não substitui a folha oficial nem o holerite.`
    : `Prévia de ${mes} para conferência. Não é a folha oficial: os valores podem mudar.`;
}

/** A folha e a planilha da mesma competência, como a API devolve. */
export interface FolhaParaExportar {
  readonly folha: FolhaDaCompetencia;
  readonly planilha: PlanilhaDaFolha;
}

const INFORMACOES = [
  "Nome",
  "Matrícula",
  "Contrato",
  "Cargo",
  "Departamento",
] as const;
const GRUPOS_DA_PLANILHA = [
  // A mesma ordem da planilha na tela.
  { grupo: "ganhos", titulo: "Ganhos" },
  { grupo: "descontos", titulo: "Descontos" },
  { grupo: "adicionais", titulo: "Adicionais" },
  { grupo: "empresa", titulo: "Empresa" },
] as const;
const RESULTADO = [
  "Proventos",
  "Descontos",
  "Líquido",
  "Custo da empresa",
] as const;

/** Índices → "SUM(F7:H7,J7)"; sem colunas, "0". */
export function somaDasColunas(indices: readonly number[], linha: number) {
  const faixas: [number, number][] = [];
  for (const i of indices) {
    const ultima = faixas.at(-1);
    if (ultima && ultima[1] === i - 1) ultima[1] = i;
    else faixas.push([i, i]);
  }
  if (faixas.length === 0) return "0";
  return `SUM(${faixas
    .map(([a, b]) =>
      a === b
        ? `${letras(a)}${linha}`
        : `${letras(a)}${linha}:${letras(b)}${linha}`,
    )
    .join(",")})`;
}

function informacoesDoMes({ folha, planilha }: FolhaParaExportar): string {
  const quem = folha.responsavel
    ? `${RESPONSAVEL_DA_FOLHA[folha.responsavel].rotulo}${folha.responsavelNome ? ` (${folha.responsavelNome})` : ""}`
    : "não informado";
  return [
    planilha.empresa,
    `Situação: ${SITUACAO_DA_FOLHA[folha.situacao].rotulo}`,
    `Fecha em ${formatarDiaCivil(folha.dataFechamento)}`,
    `Pagamento em ${formatarDiaCivil(folha.dataPagamento)}`,
    `Quem faz a folha: ${quem}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Uma aba com a folha do mês: pessoas × colunas visíveis, por grupo. As
 * somas são fórmulas (com o valor já calculado), para quem conferir ver de
 * onde saem; coluna de quantidade não entra em dinheiro.
 */
export function abaDoMes(dados: FolhaParaExportar, nome: string): AbaXlsx {
  const { folha, planilha } = dados;
  const matriculas = new Map(
    folha.pessoas.map((p) => [p.folhaPessoaId, p.matricula]),
  );
  const grupos = GRUPOS_DA_PLANILHA.map((g) => ({
    ...g,
    colunas: planilha.colunas.filter((c) => c.grupo === g.grupo),
  })).filter((g) => g.colunas.length > 0);
  const colunas: RubricaDaFolha[] = grupos.flatMap((g) => g.colunas);
  const inicio = INFORMACOES.length;
  const fim = inicio + colunas.length;
  const emDinheiro = (...de: string[]) =>
    colunas.flatMap((c, i) =>
      de.includes(c.grupo) && c.formato !== "quantidade" ? [inicio + i] : [],
    );
  const somas = [
    emDinheiro("ganhos", "adicionais"),
    emDinheiro("descontos"),
    emDinheiro("empresa"),
  ] as const;

  const blocos: string[] = [];
  const mesclagens: string[] = [];
  const CABECALHO = 5; // linhas antes da primeira pessoa, menos uma
  const bloco = (titulo: string, quantas: number) => {
    const de = blocos.length;
    blocos.push(titulo, ...Array.from({ length: quantas - 1 }, () => ""));
    if (quantas > 1)
      mesclagens.push(`${letras(de)}5:${letras(de + quantas - 1)}5`);
  };
  bloco("Informações", INFORMACOES.length);
  for (const g of grupos) bloco(g.titulo, g.colunas.length);
  bloco("Resultado", RESULTADO.length);

  const linhas: CelulaXlsx[][] = [
    [`Folha de ${formatarCompetenciaPorExtenso(folha.competencia)}`],
    [avisoDaPlanilha(folha)],
    [informacoesDoMes(dados)],
    [],
    blocos,
    [...INFORMACOES, ...colunas.map((c) => c.nome), ...RESULTADO],
  ];
  const valores = planilha.linhas.map((l) =>
    colunas.map((c) => l.celulas[c.id]?.centavos ?? 0),
  );
  const somar = (v: readonly number[], indices: readonly number[]) =>
    indices.reduce((s, i) => s + (v[i - inicio] ?? 0), 0);
  const resultado = (
    v: readonly number[],
    linha: number,
    formato: "moeda" | "moedaTotal",
  ): CelulaXlsx[] => {
    const [proventos, descontos, empresa] = somas.map((s) => somar(v, s)) as [
      number,
      number,
      number,
    ];
    const celula = (formula: string, centavos: number): CelulaXlsx => ({
      formula,
      valor: centavos / 100,
      formato,
    });
    return [
      celula(somaDasColunas(somas[0], linha), proventos),
      celula(somaDasColunas(somas[1], linha), descontos),
      celula(
        `${letras(fim)}${linha}-${letras(fim + 1)}${linha}`,
        proventos - descontos,
      ),
      celula(somaDasColunas(somas[2], linha), empresa),
    ];
  };
  const primeira = CABECALHO + 2;
  planilha.linhas.forEach((l, n) => {
    linhas.push([
      l.nome,
      matriculas.get(l.folhaPessoaId) ?? "",
      rotuloDoVinculo(l.tipoVinculo),
      l.cargo ?? "",
      l.departamento ?? "",
      // Sem lançamento, a célula fica vazia (não é zero).
      ...colunas.map((c, i): CelulaXlsx => {
        if ((l.celulas[c.id]?.quantos ?? 0) === 0) return "";
        const v = valores[n]![i]!;
        return c.formato === "quantidade" ? v / 100 : reais(v);
      }),
      ...resultado(valores[n]!, primeira + n, "moeda"),
    ]);
  });
  const estilosDeLinha: Record<number, EstiloDeLinhaXlsx> = {
    0: "titulo",
    1: "aviso",
    2: "aviso",
    4: "bloco",
    5: "secao",
  };
  if (planilha.linhas.length === 0) {
    linhas.push(["Nenhuma pessoa nesta folha."]);
  } else {
    const ultima = primeira + planilha.linhas.length - 1;
    const totais = colunas.map((_, i) =>
      valores.reduce((s, v) => s + v[i]!, 0),
    );
    estilosDeLinha[linhas.length] = "total";
    linhas.push([
      "Total",
      "",
      "",
      "",
      "",
      ...colunas.map((c, i): CelulaXlsx => {
        const col = letras(inicio + i);
        const formula = `SUM(${col}${primeira}:${col}${ultima})`;
        const valor = totais[i]! / 100;
        return c.formato === "quantidade"
          ? { formula, valor }
          : { formula, valor, formato: "moedaTotal" };
      }),
      ...resultado(totais, ultima + 1, "moedaTotal"),
    ]);
  }
  return {
    nome,
    linhas,
    mesclagens,
    estilosDeLinha,
    congelar: { linhas: CABECALHO + 1, colunas: 1 },
    larguras: [
      34,
      14,
      14,
      24,
      22,
      ...colunas.map((c) => Math.min(26, Math.max(14, c.nome.length + 2))),
      16,
      16,
      16,
      18,
    ],
  };
}

/** O mês: a planilha, os totais por coluna e o que falta conferir. */
export function planilhaDaFolha(dados: FolhaParaExportar): Uint8Array {
  const { folha, planilha } = dados;
  const porColuna: AbaXlsx = {
    nome: "Por coluna",
    cabecalho: true,
    larguras: [16, 36, 10, 18],
    linhas: [
      ["Grupo", "Coluna", "Pessoas", "Total"],
      ...GRUPOS_DA_PLANILHA.flatMap((g) =>
        planilha.colunas
          .filter((c) => c.grupo === g.grupo)
          .map((c): CelulaXlsx[] => {
            const com = planilha.linhas.filter(
              (l) => (l.celulas[c.id]?.quantos ?? 0) > 0,
            );
            const total = com.reduce(
              (s, l) => s + (l.celulas[c.id]?.centavos ?? 0),
              0,
            );
            return [
              g.titulo,
              c.nome,
              com.length,
              c.formato === "quantidade" ? total / 100 : reais(total),
            ];
          }),
      ),
    ],
  };
  const itens = folha.pessoas.flatMap((p) =>
    p.inconsistencias.map((i) => [
      p.nome,
      i.nivel === "bloqueia" ? "Impede fechar" : "Atenção",
      CONFERENCIA[i.codigo].titulo,
    ]),
  );
  const conferencia: AbaXlsx = {
    nome: "Conferência",
    cabecalho: true,
    larguras: [34, 16, 60],
    linhas: [
      ["Nome", "Nível", "O que conferir"],
      ...(itens.length > 0 ? itens : [["Nada a conferir."]]),
    ],
  };
  return montarXlsx([abaDoMes(dados, "Folha"), porColuna, conferencia]);
}

export const nomeDaPlanilhaDoAno = (ano: number) => `folha-${ano}.xlsx`;

const MESES_CURTOS = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

/**
 * O ano numa planilha: um resumo e, por mês com pessoas, uma aba igual à da
 * planilha do mês. Nunca a folha oficial.
 */
export function planilhaDoAno(
  ano: number,
  folhas: readonly FolhaParaExportar[],
): Uint8Array {
  const ordenadas = [...folhas].sort((a, b) =>
    a.folha.competencia.localeCompare(b.folha.competencia),
  );
  const primeira = 4;
  const ultima = primeira + ordenadas.length - 1;
  const soma = (
    coluna: string,
    de: (t: FolhaDaCompetencia["totais"]) => number,
  ): CelulaXlsx => ({
    formula: `SUM(${coluna}${primeira}:${coluna}${ultima})`,
    valor: ordenadas.reduce((s, x) => s + de(x.folha.totais), 0) / 100,
    formato: "moedaTotal",
  });
  const resumo: AbaXlsx = {
    nome: "Resumo do ano",
    larguras: [22, 18, 10, 18, 18, 18],
    congelar: { linhas: 3 },
    estilosDeLinha: {
      0: "titulo",
      1: "aviso",
      2: "secao",
      [ordenadas.length + 3]: "total",
    },
    linhas: [
      [`Folhas de ${ano}`],
      [
        "Para conferência, com as folhas em aberto e as fechadas no Evolli. Não substitui a folha oficial nem os holerites.",
      ],
      [
        "Competência",
        "Situação",
        "Pessoas",
        "Proventos",
        "Descontos",
        "Líquido",
      ],
      ...ordenadas.map(({ folha }): CelulaXlsx[] => [
        formatarCompetenciaPorExtenso(folha.competencia),
        SITUACAO_DA_FOLHA[folha.situacao].rotulo,
        folha.pessoas.length,
        reais(folha.totais.proventos),
        reais(folha.totais.descontos),
        reais(folha.totais.liquido),
      ]),
      [
        "Total",
        "",
        "",
        soma("D", (t) => t.proventos),
        soma("E", (t) => t.descontos),
        soma("F", (t) => t.liquido),
      ],
    ],
  };
  const meses = ordenadas
    .filter((x) => x.planilha.linhas.length > 0)
    .map((x) => {
      const m = Number(x.folha.competencia.slice(5, 7));
      return abaDoMes(x, `${MESES_CURTOS[m - 1]} ${ano}`);
    });
  return montarXlsx([resumo, ...meses]);
}

/** T258 (entrega 5, P-42) — o nome do arquivo da prévia de uma pessoa. */
export const nomeDaPreviaDaPessoa = (p: PreviaDaPessoa) =>
  `previa-${p.competencia}-${p.pessoa.matricula ?? "pessoa"}.xlsx`;

/** A prévia de uma pessoa: colunas por grupo, mês anterior e cálculo. */
export function planilhaDaPrevia(previa: PreviaDaPessoa): Uint8Array {
  const mes = formatarCompetenciaPorExtenso(previa.competencia);
  const p = previa.pessoa;
  const antes = previa.comparacao;
  const linhas: (string | number | ReturnType<typeof reais>)[][] = [
    [
      previa.situacao === "fechada"
        ? `Folha de ${mes} fechada no Evolli. Conferência interna: não é holerite nem a folha oficial.`
        : `Prévia de ${mes} para conferência. Não é holerite nem a folha oficial: os valores podem mudar.`,
    ],
    [],
    ["Pessoa", p.nome],
    ["Contrato", rotuloDoVinculo(p.tipoVinculo)],
    ["Cargo", p.cargo ?? ""],
    ["Departamento", p.departamento ?? ""],
    [],
    [
      "Grupo",
      "Coluna",
      antes ? formatarCompetenciaPorExtenso(antes.competencia) : "Mês anterior",
      mes,
      "Diferença",
    ],
  ];
  for (const g of BLOCOS) {
    for (const c of colunasDoBloco(previa.colunas, g)) {
      // Horas e dias são número puro; dinheiro vai como moeda.
      const valorDe = (v: number) =>
        c.formato === "quantidade" ? v / 100 : reais(v);
      const atual = previa.celulas[c.id]?.centavos ?? 0;
      const anterior = antes?.valores[c.id];
      linhas.push([
        TITULO_DO_BLOCO[g],
        rotuloDaColuna(c, p.tipoVinculo),
        anterior === undefined ? "" : valorDe(anterior),
        valorDe(atual),
        anterior === undefined ? "" : valorDe(atual - anterior),
      ]);
    }
    linhas.push([
      "",
      TOTAL_DO_BLOCO[g],
      "",
      reais(totalDoBloco(previa.colunas, previa.celulas, g)),
      "",
    ]);
  }
  linhas.push(
    [],
    ["", "Líquido", antes ? reais(antes.liquido) : "", reais(p.totais.liquido)],
  );
  if (previa.observacao)
    linhas.push([], ["Observação para a contabilidade", previa.observacao]);
  const calculo: AbaXlsx = {
    nome: "Cálculo",
    larguras: [90],
    linhas: [
      ["Como o INSS e o IRRF foram calculados (conferência)"],
      ...[p.calculo?.inss, p.calculo?.irrf]
        .filter((i) => i !== null && i !== undefined)
        .flatMap((i) => i.memoria.map((m) => [m])),
      [],
      ...previa.memoria.map((m) => [m]),
    ],
  };
  return montarXlsx([
    { nome: "Prévia", larguras: [22, 34, 18, 18, 16], linhas },
    calculo,
  ]);
}
