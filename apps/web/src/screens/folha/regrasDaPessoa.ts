/**
 * T258 (entrega 5, P-39 a P-42) — as regras da tela da pessoa, sem React:
 * blocos por grupo, líquido ao vivo enquanto se digita, a frase que compara
 * com a folha anterior, os rótulos de cada linha e o filtro da navegação.
 */
import type {
  CelulaDaPlanilha,
  GrupoDaColuna,
  ItemDoCalculo,
  PessoaNaNavegacao,
  PreviaDaPessoa,
  RubricaDaFolha,
} from "../../api/folhaClient";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { formatarCentavos } from "../../format/moeda";

/** A ordem dos blocos na tela da pessoa. */
export const BLOCOS: readonly GrupoDaColuna[] = [
  "ganhos",
  "descontos",
  "adicionais",
  "empresa",
];

export const TITULO_DO_BLOCO: Readonly<Record<GrupoDaColuna, string>> = {
  ganhos: "Ganhos",
  descontos: "Descontos",
  adicionais: "Adicionais",
  empresa: "Custo da empresa",
};

export const TOTAL_DO_BLOCO: Readonly<Record<GrupoDaColuna, string>> = {
  ganhos: "Total ganhos",
  descontos: "Total descontos",
  adicionais: "Total adicionais",
  empresa: "Custo empresa",
};

export function descricaoDoBloco(
  g: GrupoDaColuna,
  tipoVinculo: string,
  fechada: boolean,
): string {
  const pj = tipoVinculo === "pj";
  if (g === "ganhos")
    return pj
      ? "Valor combinado no contrato"
      : fechada
        ? "O que entrou nesta folha"
        : "O que a pessoa recebe todo mês";
  if (g === "descontos")
    return pj
      ? "Só se houver retenção na nota"
      : fechada
        ? "O que saiu nesta folha"
        : "Sai do valor que a pessoa recebe";
  if (g === "adicionais")
    return fechada ? "Extras do mês" : "Extras deste mês, como horas extras";
  return "Pago pela empresa · não muda o líquido";
}

export const INCLUIR_NO_BLOCO: Readonly<
  Partial<Record<GrupoDaColuna, string>>
> = {
  ganhos: "Incluir outro ganho",
  descontos: "Incluir desconto (ex.: pensão, adiantamento)",
  adicionais: "Incluir bônus, comissão ou outro extra",
};

/** +1 soma no líquido, −1 subtrai, 0 não muda (custo da empresa). */
export function sinalDoGrupo(g: GrupoDaColuna): 1 | -1 | 0 {
  return g === "descontos" ? -1 : g === "empresa" ? 0 : 1;
}

export const colunasDoBloco = (
  colunas: readonly RubricaDaFolha[],
  g: GrupoDaColuna,
) => colunas.filter((c) => c.grupo === g);

/** Soma das colunas em dinheiro do grupo (quantidade não soma). */
export function totalDoBloco(
  colunas: readonly RubricaDaFolha[],
  celulas: Readonly<Record<string, CelulaDaPlanilha>>,
  g: GrupoDaColuna,
  digitando: { rubricaId: string; centavos: number } | null = null,
): number {
  return colunasDoBloco(colunas, g)
    .filter((c) => c.formato === "moeda")
    .reduce(
      (s, c) =>
        s +
        (digitando?.rubricaId === c.id
          ? digitando.centavos
          : (celulas[c.id]?.centavos ?? 0)),
      0,
    );
}

/** Quanto o valor em digitação muda o líquido (ainda sem salvar). */
export function efeitoNoLiquido(
  colunas: readonly RubricaDaFolha[],
  celulas: Readonly<Record<string, CelulaDaPlanilha>>,
  digitando: { rubricaId: string; centavos: number } | null,
): number {
  if (!digitando) return 0;
  const c = colunas.find((x) => x.id === digitando.rubricaId);
  if (!c || c.formato !== "moeda") return 0;
  return (
    (digitando.centavos - (celulas[c.id]?.centavos ?? 0)) *
    sinalDoGrupo(c.grupo)
  );
}

/** A frase sob o líquido (P-41), na ordem de prioridade da referência. */
export function fraseDoLiquido(
  liquido: number,
  efeito: number,
  comparacao: PreviaDaPessoa["comparacao"],
): { texto: string; tom: "erro" | "atencao" | "neutro" } {
  if (liquido < 0)
    return { texto: "Ninguém pode receber um valor negativo.", tom: "erro" };
  if (Math.abs(efeito) > 0)
    return {
      texto: `${efeito > 0 ? "↑" : "↓"} ${formatarCentavos(Math.abs(efeito))} com a mudança que você está fazendo agora.`,
      tom: "neutro",
    };
  if (!comparacao)
    return {
      texto: "Primeira folha da pessoa no Evolli · sem mês para comparar.",
      tom: "neutro",
    };
  const mes = formatarCompetenciaPorExtenso(comparacao.competencia);
  const dif = liquido - comparacao.liquido;
  if (dif === 0) return { texto: `Igual a ${mes}.`, tom: "neutro" };
  return dif > 0
    ? {
        texto: `↑ ${formatarCentavos(dif)} a mais que em ${mes}.`,
        tom: "neutro",
      }
    : {
        texto: `↓ ${formatarCentavos(-dif)} a menos que em ${mes}.`,
        tom: "atencao",
      };
}

/** O nome da linha conforme o contrato (P-39). */
export function rotuloDaColuna(c: RubricaDaFolha, tipoVinculo: string): string {
  if (c.codigo === "SALARIO_BASE") {
    if (tipoVinculo === "pj") return "Valor do contrato";
    if (tipoVinculo === "estagio") return "Bolsa-auxílio";
    return "Salário base";
  }
  if (tipoVinculo === "pj" && (c.codigo === "INSS" || c.codigo === "IRRF"))
    return `${c.codigo} retido`;
  if (c.codigo === "IRRF") return "IRRF (Imposto de Renda)";
  return c.nome;
}

/** Por que o cálculo deu zero. */
const textoDoZero = (item: ItemDoCalculo) =>
  item.zeradoPelaReducao
    ? "Zerado pela redução da Lei 15.270"
    : "Isento pela tabela";

/** "22 dias úteis × R$ 30,00": a conta do benefício, tirada da memória. */
export function contaDoBeneficio(memoria: string): string | null {
  const conta = memoria.split("módulo Benefícios.")[1]?.trim();
  return conta ? conta.replace(/\.$/, "") : null;
}

/** De onde vem o valor da linha (subtítulo). */
export function origemDaLinha(
  c: RubricaDaFolha,
  celula: CelulaDaPlanilha | undefined,
  item: ItemDoCalculo | null | undefined,
  tipoVinculo: string,
): string {
  if (celula?.por) return `Digitado por ${celula.por.split(" ")[0]}`;
  if (c.codigo === "INSS" || c.codigo === "IRRF") {
    if (c.codigo === "INSS" && tipoVinculo === "estagio")
      return "Estágio não tem INSS";
    if (!item) return "Preencha se a contabilidade informar";
    if (item.estado === "desatualizado") return "Cálculo desatualizado";
    if (item.estado === "calculado")
      return item.calculado === 0
        ? textoDoZero(item)
        : "Calculado pelo Evolli · conferência";
    if (item.estado === "vazio")
      return item.calculado === 0 ? textoDoZero(item) : "Ainda não lançado";
  }
  if (!celula || celula.quantos === 0) return "Sem valor";
  if (celula.quantos > 1) return `${celula.quantos} lançamentos`;
  if (celula.origem === "cadastro") return "Vem do cadastro";
  if (celula.origem === "beneficio") return "Vem de Benefícios";
  if (celula.origem === "ausencia") return "Vem de Férias e ausências";
  if (celula.origem === "contabilidade") return "Informado pela contabilidade";
  if (celula.origem === "calculo") return "Calculado pelo Evolli · conferência";
  return "Lançado na folha";
}

const sem = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** A busca da navegação (sem acento) e o "Só com alerta". */
export function filtrarNavegacao(
  lista: readonly PessoaNaNavegacao[],
  busca: string,
  soComAlerta: boolean,
): PessoaNaNavegacao[] {
  const t = sem(busca.trim());
  return lista.filter(
    (p) =>
      (!soComAlerta || p.alerta === "negativo" || p.alerta === "divergente") &&
      (!t || sem(p.nome).includes(t)),
  );
}

export const ROTULO_NA_NAVEGACAO: Readonly<
  Record<NonNullable<PessoaNaNavegacao["alerta"]>, string>
> = {
  negativo: "Líquido negativo",
  divergente: "Valor diferente do cálculo",
  digitado: "Valor digitado à mão",
};

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  const a = partes[0]?.[0] ?? "";
  const b = partes.length > 1 ? (partes[partes.length - 1]?.[0] ?? "") : "";
  return `${a}${b}`.toUpperCase();
}
