/**
 * T218 — regras puras da tela do PDI (sem React nem rede): pesos dos
 * entregáveis (a mesma regra do servidor, que confere a soma), período,
 * textos de prazo e de datas, rótulos das listas fechadas e a conversão do
 * plano exibido para o corpo de `PUT /pdis/:id/plano`.
 */
import type {
  AndamentoConversa,
  CadenciaPdi,
  CategoriaDoPdi,
  Dia,
  EstadoDoPrazo,
  EstadoEntregavel,
  EstadoPdi,
  FocoPdi,
  PlanoEntrada,
  ResultadoPonto,
} from "../../../api/pdiClient";
import type { StatusVariant } from "../../../components/StatusBadge";
import {
  CATEGORIAS_PADRAO_PDI,
  dividirIgualmente as dividirTodos,
  editarPeso,
  FOCOS_PDI,
  ROTULO_DA_CADENCIA,
  ROTULO_DO_ESTADO as ROTULO_DO_ESTADO_DA_LISTA,
  ROTULO_DO_FOCO,
  TOM_DO_ESTADO,
} from "../regrasDeDesenvolvimento";
import {
  AUSENTE,
  diaCivilDeHoje,
  diaMesComZero,
  formatarDiaCivil,
  formatarInstante,
} from "../../../format/data";
import { plural } from "../../../format/plural";

// ---- pesos -----------------------------------------------------------------
// A regra é a do módulo (`regrasDeDesenvolvimento`): aqui só a forma enxuta
// ({peso, pesoManual}) que o editor do ponto usa.

export interface PesoDoEntregavel {
  readonly peso: number;
  readonly pesoManual: boolean;
}

const comoItem = (p: PesoDoEntregavel) => ({
  chaveLocal: "",
  titulo: "",
  peso: p.peso,
  pesoManual: p.pesoManual,
});
const soPeso = (p: PesoDoEntregavel): PesoDoEntregavel => ({
  peso: p.peso,
  pesoManual: p.pesoManual,
});

/** "Dividir igualmente": pesos iguais, sem a marca de edição à mão. */
export function dividirIgualmente(quantidade: number): PesoDoEntregavel[] {
  return dividirTodos(
    Array.from({ length: quantidade }, () =>
      comoItem({ peso: 0, pesoManual: false }),
    ),
  ).map(soPeso);
}

/** Pesos iguais que somam 100 (ao adicionar ou remover entregável). */
export function dividirPesos(quantidade: number): number[] {
  return dividirIgualmente(quantidade).map((p) => p.peso);
}

/**
 * Edição de um peso à mão: o editado fica com o valor (entre 1 e o máximo que
 * deixa 1 para cada um dos demais) e com a marca; os demais dividem o resto.
 */
export function rebalancearPesos(
  atuais: readonly PesoDoEntregavel[],
  indice: number,
  valor: number,
): PesoDoEntregavel[] {
  const n = atuais.length;
  if (n === 0 || indice < 0 || indice >= n) return atuais.map(soPeso);
  if (n === 1) return [{ peso: 100, pesoManual: false }];
  return editarPeso(atuais.map(comoItem), indice, valor).map(soPeso);
}

// ---- datas -----------------------------------------------------------------

const utc = (dia: Dia) =>
  Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10));
const paraDia = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function somarDias(dia: Dia, dias: number): Dia {
  return paraDia(utc(dia) + dias * 864e5);
}

/** Soma meses mantendo o dia (limitado ao último dia do mês). */
export function somarMeses(dia: Dia, meses: number): Dia {
  const ano = +dia.slice(0, 4);
  const mes = +dia.slice(5, 7) - 1 + meses;
  const alvoAno = ano + Math.floor(mes / 12);
  const alvoMes = ((mes % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(alvoAno, alvoMes + 1, 0)).getUTCDate();
  return paraDia(
    Date.UTC(alvoAno, alvoMes, Math.min(+dia.slice(8, 10), ultimo)),
  );
}

/** Dias entre dois dias civis (`b - a`). */
export function diasEntre(a: Dia, b: Dia): number {
  return Math.round((utc(b) - utc(a)) / 864e5);
}

/**
 * O fim pela duração: o mesmo dia N meses depois do início (30/11 + 3
 * meses = 28/02), como no servidor.
 */
export function fimPelaDuracao(inicio: Dia, meses: number): Dia {
  return somarMeses(inicio, meses);
}

/** Duração em meses (arredondada para cima; mínimo 1). */
export function duracaoDoIntervalo(inicio: Dia, fim: Dia): number {
  let m = 1;
  while (somarMeses(inicio, m) < fim && m < 1200) m += 1;
  return m;
}

/** Prazo relativo de modelo ("até o Nº mês"): o dia antes de início + N meses. */
export function prazoRelativo(inicio: Dia, mes: number): Dia {
  return somarDias(somarMeses(inicio, mes), -1);
}

/**
 * O título do próximo PDI: "<título> · 2ª etapa"; quem já é uma etapa sobe
 * para a seguinte. A mesma regra do servidor.
 */
export function tituloDoProximoPdi(titulo: string | null): string {
  const base = (titulo ?? "").trim() || "PDI";
  const m = /^(.*) · (\d+)ª etapa$/.exec(base);
  const raiz = m ? m[1]!.trim() || "PDI" : base;
  const sufixo = ` · ${m ? Number(m[2]) + 1 : 2}ª etapa`;
  return `${raiz.slice(0, LIMITES.titulo - sufixo.length).trimEnd()}${sufixo}`;
}

const INTERVALO_DA_CADENCIA: Readonly<
  Record<CadenciaPdi, { dias: number; meses: number }>
> = {
  quinzenal: { dias: 15, meses: 0 },
  mensal: { dias: 0, meses: 1 },
  bimestral: { dias: 0, meses: 2 },
};

const fimDeSemana = (dia: Dia) => {
  const d = new Date(utc(dia)).getUTCDay();
  return d === 0 || d === 6;
};

/**
 * Quantas conversas cabem: a duração (meses, para cima) ÷ o intervalo —
 * 3 meses: quinzenal 6, mensal 3, bimestral 1. A mesma regra do servidor.
 */
export function quantidadeDeConversas(
  inicio: Dia,
  fim: Dia,
  cadencia: CadenciaPdi,
): number {
  if (fim < inicio) return 0;
  const meses = duracaoDoIntervalo(inicio, fim);
  if (cadencia === "quinzenal") return meses * 2;
  if (cadencia === "mensal") return meses;
  return Math.max(1, Math.floor(meses / 2));
}

/**
 * A agenda ancorada no FIM (P2-02): do fim para trás, um intervalo por vez
 * (15 dias, 1 ou 2 meses); fim de semana recua para sexta, e o recuo que
 * passa do início avança. Os feriados da empresa o servidor conhece (a
 * agenda prévia da etapa 3 vem dele).
 */
export function agendaPelaCadencia(p: {
  readonly inicio: Dia;
  readonly fim: Dia;
  readonly cadencia: CadenciaPdi;
}): Dia[] {
  const passo = INTERVALO_DA_CADENCIA[p.cadencia];
  const n = Math.min(60, quantidadeDeConversas(p.inicio, p.fim, p.cadencia));
  const datas: Dia[] = [];
  for (let k = 0; k < n; k += 1) {
    const base =
      passo.meses > 0
        ? somarMeses(p.fim, -k * passo.meses)
        : somarDias(p.fim, -k * passo.dias);
    if (base < p.inicio) break;
    let d = base;
    while (fimDeSemana(d)) d = somarDias(d, -1);
    if (d < p.inicio) {
      d = base;
      while (fimDeSemana(d)) d = somarDias(d, 1);
      if (d > p.fim) continue;
    }
    const posterior = datas[datas.length - 1];
    if (posterior !== undefined && d >= posterior) continue;
    datas.push(d);
  }
  return datas.reverse();
}

/**
 * A 1ª conversa sugerida pela cadência: a primeira da agenda ancorada no
 * fim (a última encerra o PDI). Sem data que caiba, o próprio fim.
 */
export function primeiraConversaPadrao(
  inicio: Dia,
  fim: Dia,
  cadencia: CadenciaPdi,
): Dia {
  return agendaPelaCadencia({ inicio, fim, cadencia })[0] ?? fim;
}

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;
const SEMANA_EXTENSO = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;
const MESES = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

export const diaDaSemanaCurto = (dia: Dia) =>
  SEMANA[new Date(utc(dia)).getUTCDay()]!;
export const diaDaSemanaPorExtenso = (dia: Dia) =>
  SEMANA_EXTENSO[new Date(utc(dia)).getUTCDay()]!;
export const mesCurto = (dia: Dia) => MESES[+dia.slice(5, 7) - 1]!;

/** `dd/mm/aaaa` (o formatador central; ausente vira "—"). */
export function dataCompleta(dia: Dia | null | undefined): string {
  return formatarDiaCivil(dia);
}

/** `dd/mm` (o formatador central; ausente vira "—"). */
export function diaEMes(dia: Dia | null | undefined): string {
  return dia ? diaMesComZero(dia) : AUSENTE;
}

/** O dia de um instante ISO (o dia de São Paulo, para "concluído em"). */
export function diaDoInstante(instante: string | null | undefined): Dia | null {
  if (!instante) return null;
  const d = new Date(instante);
  return Number.isNaN(d.getTime()) ? null : diaCivilDeHoje(d);
}

/** "HH:MM" de um instante, no fuso de São Paulo (formatador central). */
export function horaDoInstante(instante: string | null | undefined): string {
  const texto = formatarInstante(instante);
  return texto === AUSENTE ? "" : texto.slice(-5);
}

/** "em 30 dias", "amanhã", "hoje", "há 2 dias". */
export function textoEmDias(hoje: Dia, dia: Dia): string {
  const n = diasEntre(hoje, dia);
  if (n === 0) return "hoje";
  if (n === 1) return "amanhã";
  if (n === -1) return "ontem";
  return n > 0
    ? `em ${plural(n, "dia", "dias")}`
    : `há ${plural(-n, "dia", "dias")}`;
}

/** O texto do prazo do ponto; `null` quando não há o que dizer. */
export function textoDoPrazo(situacao: {
  readonly estado: EstadoDoPrazo;
  readonly dias: number | null;
}): string | null {
  if (situacao.estado === "vencido")
    return `venceu há ${plural(situacao.dias ?? 0, "dia", "dias")}`;
  if (situacao.estado === "no_prazo") {
    const d = situacao.dias ?? 0;
    return d === 0 ? "vence hoje" : `vence em ${plural(d, "dia", "dias")}`;
  }
  return null;
}

// ---- textos ----------------------------------------------------------------

export function iniciais(nome: string): string {
  // P3-12: só palavras com letra ("Aprendiz 02" → "A", não "0").
  const partes = nome
    .trim()
    .split(/\s+/)
    .filter((p) => /\p{L}/u.test(p));
  if (partes.length === 0) return "?";
  const primeira = partes[0]!.charAt(0);
  const ultima = partes.length > 1 ? partes[partes.length - 1]!.charAt(0) : "";
  return `${primeira}${ultima}`.toUpperCase();
}

/**
 * P3-11: de onde o PDI veio — modelo, cópia de outro PDI ou do zero
 * (minúsculo, para compor "foco · origem").
 */
export function textoDaOrigem(pdi: {
  readonly modeloOrigem: { readonly nome: string } | null;
  readonly copiaDe?: { readonly titulo: string | null } | null;
}): string {
  if (pdi.copiaDe)
    return `cópia de “${pdi.copiaDe.titulo?.trim() || "PDI sem título"}”`;
  if (pdi.modeloOrigem) return `modelo ${pdi.modeloOrigem.nome}`;
  return "do zero";
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}

export function textoDoTamanho(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
  return `${String(mb).replace(".", ",")} MB`;
}

// ---- rótulos ---------------------------------------------------------------
// Estado, foco, cadência e categorias são os do módulo (um rótulo só).

export { ROTULO_DA_CADENCIA, ROTULO_DO_FOCO };
export const FOCOS: readonly FocoPdi[] = FOCOS_PDI;
export const CATEGORIAS_PADRAO = CATEGORIAS_PADRAO_PDI;
export const ROTULO_DO_ESTADO: Readonly<Record<EstadoPdi, string>> =
  ROTULO_DO_ESTADO_DA_LISTA;
export const VARIANTE_DO_ESTADO: Readonly<Record<EstadoPdi, StatusVariant>> =
  TOM_DO_ESTADO;

/** Focos que pedem o cargo-alvo para ativar. */
export const FOCOS_COM_CARGO: readonly FocoPdi[] = [
  "preparar_outro_cargo",
  "novo_no_cargo",
  "sucessao",
];

export const ROTULO_DO_ANDAMENTO: Readonly<Record<AndamentoConversa, string>> =
  {
    sem_andamento: "Sem andamento",
    no_ritmo: "No ritmo",
    atencao: "Atenção",
    em_risco: "Em risco",
    travado: "Travado",
  };

export const VARIANTE_DO_ANDAMENTO: Readonly<
  Record<AndamentoConversa, StatusVariant>
> = {
  sem_andamento: "neutral",
  no_ritmo: "success",
  atencao: "warning",
  em_risco: "danger",
  travado: "danger",
};

export const ROTULO_DO_RESULTADO: Readonly<Record<ResultadoPonto, string>> = {
  atingido: "Atingido",
  parcial: "Parcialmente",
  nao_atingido: "Não atingido",
};

export const VARIANTE_DO_RESULTADO: Readonly<
  Record<ResultadoPonto, StatusVariant>
> = {
  atingido: "success",
  parcial: "warning",
  nao_atingido: "danger",
};

export const ROTULO_DO_ENTREGAVEL: Readonly<Record<EstadoEntregavel, string>> =
  {
    pendente: "Pendente",
    para_conferir: "Para conferir",
    concluido: "Concluído",
    nao_entregue: "Não entregue",
  };

/** As 7 categorias padrão, na ordem do contrato (textos do Evolli). */

export const LIMITES = {
  titulo: 120,
  descricao: 5000,
  nomeCategoria: 40,
  categoriasProprias: 10,
  tituloPonto: 80,
  tituloEntregavel: 120,
  entregaveisPorPonto: 20,
  motivo: 500,
  aprendizados: 5000,
  comentario: 2000,
  textoConversa: 10000,
  notaPrivada: 5000,
  campoPorPonto: 2000,
  anexoBytes: 10 * 1024 * 1024,
  url: 2000,
} as const;

// ---- validação da etapa 1 --------------------------------------------------

export interface DadosDaEtapaUm {
  readonly colaboradorId: string;
  readonly foco: FocoPdi | null;
  readonly cargoAlvoId: string;
  readonly titulo: string;
}

export type PendenciasDaEtapaUm = Partial<Record<keyof DadosDaEtapaUm, string>>;

export function pendenciasDaEtapaUm(d: DadosDaEtapaUm): PendenciasDaEtapaUm {
  const p: PendenciasDaEtapaUm = {};
  if (!d.colaboradorId) p.colaboradorId = "Escolha o colaborador.";
  if (!d.foco) p.foco = "Escolha o foco do PDI.";
  else if (FOCOS_COM_CARGO.includes(d.foco) && !d.cargoAlvoId)
    p.cargoAlvoId = "Informe o cargo.";
  if (!d.titulo.trim()) p.titulo = "Dê um título ao PDI.";
  return p;
}

// ---- plano -----------------------------------------------------------------

/** O plano exibido (do detalhe) no formato de `PUT /plano`, com os ids. */
export function planoParaEntrada(
  categorias: readonly CategoriaDoPdi[],
): PlanoEntrada {
  return {
    categorias: categorias.map((c) => ({
      ...(c.chave ? { chave: c.chave } : { id: c.id, nome: c.nome }),
      pontos: c.pontos.map((p) => ({
        id: p.id,
        titulo: p.titulo,
        descricao: p.descricao,
        prazo: p.prazo,
        prazoRelativoMes: p.prazoRelativoMes,
        entregaveis: p.entregaveis.map((e) => ({
          id: e.id,
          titulo: e.titulo,
          peso: e.peso,
          pesoManual: e.pesoManual,
        })),
      })),
    })),
  };
}
