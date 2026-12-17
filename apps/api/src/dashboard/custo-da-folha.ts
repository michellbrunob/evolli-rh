import { FALTAS_OU_DSR } from "../folha/faltas-na-folha";
import { VINCULOS_COM_ENCARGOS } from "../folha/regras-folha";
import type { GrupoDaColuna } from "../folha/colunas-folha";
import { suprimirGrupos } from "../pesquisas/calculo-resultados";
import {
  comValor,
  MINIMO_DO_GRUPO,
  percentuaisQueFecham,
  semValor,
  type Grupo,
  type Indicador,
} from "./indicadores-do-ano";

/**
 * T266 — o custo de pessoas pela folha FECHADA (regra aprovada em
 * 17/12/2026: docs/decisions/t266-custo-da-folha-no-dashboard.md).
 *
 * Custo da pessoa = salários (ganhos e adicionais, menos faltas e DSR)
 * + benefícios (pagos em folha e a parte da empresa gravada no fechamento)
 * + encargos (o que foi lançado em "Custo da empresa"). Os outros descontos
 * já estão no salário bruto. Nada é estimado: o INSS patronal fica fora.
 *
 * Contas em centavos inteiros; a saída, em reais. Nada de 1 ou 2 pessoas
 * aparece separado (nem por diferença).
 */

export interface LancamentoDoCusto {
  readonly codigo: string;
  readonly grupo: GrupoDaColuna;
  readonly centavos: number;
}

export interface PessoaDoCusto {
  readonly tipoVinculo: string;
  readonly departamento: Grupo | null;
  /** Centavos; `null` = folha fechada antes de a parte da empresa existir. */
  readonly beneficiosEmpresa: number | null;
  readonly lancamentos: readonly LancamentoDoCusto[];
}

export interface FolhaDoCusto {
  /** Índice do mês (0 = janeiro). */
  readonly mes: number;
  readonly pessoas: readonly PessoaDoCusto[];
}

export interface ParteDoCusto {
  readonly id: "salarios" | "beneficios" | "encargos" | "juntas";
  readonly rotulo: string;
  readonly valor: number;
  /** Inteiro; as partes do mês somam 100. */
  readonly percentual: number;
}

export interface MesDoCusto {
  readonly mes: number;
  readonly pessoas: number;
  readonly total: Indicador;
  readonly porPessoa: Indicador;
  readonly partes: readonly ParteDoCusto[];
  /** Já dentro de Salários; aqui, à parte. */
  readonly horasExtras: Indicador;
  /** Alguém com direito a FGTS está sem o valor na folha. */
  readonly semFgts: boolean;
  /** A folha fechou antes de a parte da empresa ser gravada. */
  readonly semBeneficiosDaEmpresa: boolean;
}

export interface CustoDoDepartamento {
  readonly rotulo: string;
  readonly pessoas: number;
  readonly valor: number;
  readonly porPessoa: number;
  readonly percentual: number;
}

export interface CustoDaFolha {
  /** Só os meses com folha fechada, em ordem. */
  readonly meses: readonly MesDoCusto[];
  /** Do último mês fechado; `null` sem folha fechada. */
  readonly porDepartamento: {
    readonly itens: readonly CustoDoDepartamento[];
    readonly agrupados:
      (CustoDoDepartamento & { readonly grupos: number }) | null;
  } | null;
}

type IdDaParte = "salarios" | "beneficios" | "encargos";
const PARTES: readonly { readonly id: IdDaParte; readonly nome: string }[] = [
  { id: "salarios", nome: "Salários" },
  { id: "beneficios", nome: "Benefícios" },
  { id: "encargos", nome: "Encargos" },
];

const HORA_EXTRA = /^HORAS?_EXTRAS?(_|$)/;

type Custo = Record<IdDaParte | "horasExtras", number>;

const soma = (ns: readonly number[]) => ns.reduce((s, n) => s + n, 0);
const total = (c: Custo) => c.salarios + c.beneficios + c.encargos;
/** Centavos → reais, com no máximo 2 casas. */
const reais = (centavos: number) => Math.round(centavos) / 100;

function custoDaPessoa(p: PessoaDoCusto): Custo {
  const c: Custo = {
    salarios: 0,
    beneficios: p.beneficiosEmpresa ?? 0,
    encargos: 0,
    horasExtras: 0,
  };
  for (const l of p.lancamentos) {
    if (l.grupo === "empresa") c.encargos += l.centavos;
    else if (l.grupo === "descontos") {
      if (FALTAS_OU_DSR.test(l.codigo)) c.salarios -= l.centavos;
    } else if (l.codigo === "BENEFICIO_ADICIONAL") c.beneficios += l.centavos;
    else {
      c.salarios += l.centavos;
      if (HORA_EXTRA.test(l.codigo)) c.horasExtras += l.centavos;
    }
  }
  return c;
}

/**
 * As partes do mês. Uma parte de 1 ou 2 pessoas (o FGTS de uma só, por
 * exemplo, diz o salário dela) vai somada à menor das outras.
 */
function partesDoMes(custos: readonly Custo[]): ParteDoCusto[] {
  const partes = PARTES.map(({ id, nome }) => ({
    id,
    nome,
    respostas: custos.filter((c) => c[id] !== 0).length,
    centavos: soma(custos.map((c) => c[id])),
  })).filter((p) => p.respostas > 0);
  const oculta = suprimirGrupos(partes, 0, MINIMO_DO_GRUPO);
  const juntas = partes.filter((p) => oculta.get(p.id) !== null);
  const linhas: { id: ParteDoCusto["id"]; rotulo: string; centavos: number }[] =
    partes
      .filter((p) => oculta.get(p.id) === null)
      .map((p) => ({ id: p.id, rotulo: p.nome, centavos: p.centavos }));
  if (juntas.length > 0) {
    const nomes = juntas.map((p, n) =>
      n === 0 ? p.nome : p.nome.toLowerCase(),
    );
    linhas.push({
      id: "juntas",
      rotulo:
        nomes.length > 1
          ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)!}`
          : nomes[0]!,
      centavos: soma(juntas.map((p) => p.centavos)),
    });
  }
  const pct = percentuaisQueFecham(linhas.map((p) => p.centavos));
  return linhas.map((p, n) => ({
    id: p.id,
    rotulo: p.rotulo,
    valor: reais(p.centavos),
    percentual: pct[n]!,
  }));
}

function mesDoCusto(f: FolhaDoCusto): MesDoCusto {
  const pessoas = f.pessoas.length;
  const base = {
    mes: f.mes,
    pessoas,
    semFgts: f.pessoas.some(
      (p) =>
        VINCULOS_COM_ENCARGOS.has(p.tipoVinculo) &&
        !p.lancamentos.some((l) => l.codigo === "FGTS"),
    ),
    semBeneficiosDaEmpresa: f.pessoas.some((p) => p.beneficiosEmpresa === null),
  };
  if (pessoas < MINIMO_DO_GRUPO) {
    const nada = semValor("menos de 3 pessoas na folha do mês");
    return {
      ...base,
      total: nada,
      porPessoa: nada,
      partes: [],
      horasExtras: nada,
    };
  }
  const custos = f.pessoas.map(custoDaPessoa);
  const centavos = soma(custos.map(total));
  const comHoraExtra = custos.filter((c) => c.horasExtras > 0).length;
  return {
    ...base,
    total: comValor(reais(centavos)),
    porPessoa: comValor(reais(centavos / pessoas)),
    partes: partesDoMes(custos),
    horasExtras:
      comHoraExtra > 0 && comHoraExtra < MINIMO_DO_GRUPO
        ? semValor("só 1 ou 2 pessoas com hora extra no mês")
        : comValor(reais(soma(custos.map((c) => c.horasExtras)))),
  };
}

/**
 * O custo em cada departamento, com os pequenos juntos e sem nome. "Sem
 * departamento" segue a mesma regra, e o conjunto junto nunca tem menos de
 * 3 pessoas (se faltar, o menor dos visíveis entra nele).
 */
function custoPorDepartamento(
  f: FolhaDoCusto,
): NonNullable<CustoDaFolha["porDepartamento"]> {
  if (f.pessoas.length < MINIMO_DO_GRUPO) return { itens: [], agrupados: null };
  const porId = new Map<
    string,
    { id: string; nome: string; respostas: number; centavos: number }
  >();
  for (const p of f.pessoas) {
    const id = p.departamento?.id ?? "";
    const g = porId.get(id) ?? {
      id,
      nome: p.departamento?.nome ?? "Sem departamento",
      respostas: 0,
      centavos: 0,
    };
    g.respostas += 1;
    g.centavos += total(custoDaPessoa(p));
    porId.set(id, g);
  }
  const grupos = [...porId.values()];
  const motivo = suprimirGrupos(grupos, 0, MINIMO_DO_GRUPO);
  const ocultos = grupos.filter((g) => motivo.get(g.id) !== null);
  const visiveis = grupos
    .filter((g) => motivo.get(g.id) === null)
    .sort(
      (a, b) =>
        b.respostas - a.respostas || b.nome.localeCompare(a.nome, "pt-BR"),
    );
  while (
    ocultos.length > 0 &&
    soma(ocultos.map((g) => g.respostas)) < MINIMO_DO_GRUPO &&
    visiveis.length > 0
  ) {
    ocultos.push(visiveis.pop()!);
  }
  visiveis.sort(
    (a, b) => b.centavos - a.centavos || a.nome.localeCompare(b.nome, "pt-BR"),
  );
  const juntos = {
    nome: "Grupos pequenos",
    respostas: soma(ocultos.map((g) => g.respostas)),
    centavos: soma(ocultos.map((g) => g.centavos)),
  };
  const pct = percentuaisQueFecham([
    ...visiveis.map((g) => g.centavos),
    juntos.centavos,
  ]);
  const linha = (
    g: { nome: string; respostas: number; centavos: number },
    n: number,
  ): CustoDoDepartamento => ({
    rotulo: g.nome,
    pessoas: g.respostas,
    valor: reais(g.centavos),
    porPessoa: reais(g.centavos / g.respostas),
    percentual: pct[n]!,
  });
  return {
    itens: visiveis.map(linha),
    agrupados:
      ocultos.length > 0
        ? { ...linha(juntos, visiveis.length), grupos: ocultos.length }
        : null,
  };
}

export function calcularCustoDaFolha(
  folhas: readonly FolhaDoCusto[],
): CustoDaFolha {
  const emOrdem = [...folhas].sort((a, b) => a.mes - b.mes);
  const ultima = emOrdem.at(-1);
  return {
    meses: emOrdem.map(mesDoCusto),
    porDepartamento: ultima ? custoPorDepartamento(ultima) : null,
  };
}
