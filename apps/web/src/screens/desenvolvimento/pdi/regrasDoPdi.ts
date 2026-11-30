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
import { plural } from "../../../format/plural";

// ---- pesos -----------------------------------------------------------------

/** Divide `total` em `partes` inteiras quase iguais; o resto nas primeiras. */
export function distribuir(total: number, partes: number): number[] {
  if (partes <= 0) return [];
  const base = Math.floor(total / partes);
  const resto = total - base * partes;
  return Array.from({ length: partes }, (_, i) => base + (i < resto ? 1 : 0));
}

/** Pesos iguais que somam 100 (ao adicionar ou remover entregável). */
export function dividirPesos(quantidade: number): number[] {
  return distribuir(100, quantidade);
}

export interface PesoDoEntregavel {
  readonly peso: number;
  readonly pesoManual: boolean;
}

/** "Dividir igualmente": pesos iguais, sem a marca de edição à mão. */
export function dividirIgualmente(quantidade: number): PesoDoEntregavel[] {
  return dividirPesos(quantidade).map((peso) => ({ peso, pesoManual: false }));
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
  if (n === 0 || indice < 0 || indice >= n)
    return atuais.map((p) => ({ ...p }));
  if (n === 1) return [{ peso: 100, pesoManual: false }];
  const maximo = 100 - (n - 1);
  const editado = Math.min(maximo, Math.max(1, Math.round(valor) || 1));
  const demais = distribuir(100 - editado, n - 1);
  let j = 0;
  return atuais.map((_, i) =>
    i === indice
      ? { peso: editado, pesoManual: true }
      : { peso: demais[j++]!, pesoManual: false },
  );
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

/** O fim pela duração: o dia anterior a início + N meses. */
export function fimPelaDuracao(inicio: Dia, meses: number): Dia {
  return somarDias(somarMeses(inicio, meses), -1);
}

/** Duração em meses (arredondada para cima; mínimo 1). */
export function duracaoDoIntervalo(inicio: Dia, fim: Dia): number {
  const depois = somarDias(fim, 1);
  let m = 1;
  while (somarMeses(inicio, m) < depois && m < 1200) m += 1;
  return m;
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

/** `dd/mm/aaaa`. */
export const dataCompleta = (dia: Dia | null | undefined) =>
  dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : "—";

/** `dd/mm`. */
export const diaEMes = (dia: Dia | null | undefined) =>
  dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : "—";

/** O dia de um instante ISO (o dia de São Paulo, para "concluído em"). */
export function diaDoInstante(instante: string | null | undefined): Dia | null {
  if (!instante) return null;
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** "às HH:MM" de um instante, no fuso de São Paulo. */
export function horaDoInstante(instante: string | null | undefined): string {
  if (!instante) return "";
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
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
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0]!.charAt(0);
  const ultima = partes.length > 1 ? partes[partes.length - 1]!.charAt(0) : "";
  return `${primeira}${ultima}`.toUpperCase();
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

export const ROTULO_DO_ESTADO: Readonly<Record<EstadoPdi, string>> = {
  rascunho: "Rascunho",
  em_andamento: "Em andamento",
  pausado: "Pausado",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

export const VARIANTE_DO_ESTADO: Readonly<Record<EstadoPdi, StatusVariant>> = {
  rascunho: "warning",
  em_andamento: "info",
  pausado: "neutral",
  concluido: "success",
  cancelado: "danger",
};

export const ROTULO_DO_FOCO: Readonly<Record<FocoPdi, string>> = {
  crescer_no_cargo: "Crescer no cargo atual",
  preparar_outro_cargo: "Preparar para outro cargo",
  novo_no_cargo: "Novo no cargo",
  sucessao: "Sucessão",
};

export const FOCOS: readonly FocoPdi[] = [
  "crescer_no_cargo",
  "preparar_outro_cargo",
  "novo_no_cargo",
  "sucessao",
];

/** Focos que pedem o cargo-alvo para ativar. */
export const FOCOS_COM_CARGO: readonly FocoPdi[] = [
  "preparar_outro_cargo",
  "novo_no_cargo",
  "sucessao",
];

export const ROTULO_DA_CADENCIA: Readonly<Record<CadenciaPdi, string>> = {
  quinzenal: "Quinzenal",
  mensal: "Mensal",
  bimestral: "Bimestral",
};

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
export const CATEGORIAS_PADRAO = [
  { chave: "habilidades_tecnicas", nome: "Habilidades técnicas" },
  { chave: "habilidades_interpessoais", nome: "Habilidades interpessoais" },
  { chave: "responsabilidades", nome: "Responsabilidades" },
  { chave: "comportamentais", nome: "Competências comportamentais" },
  { chave: "organizacionais", nome: "Competências organizacionais" },
  { chave: "resultados", nome: "Resultados" },
  { chave: "lideranca", nome: "Liderança" },
] as const;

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
