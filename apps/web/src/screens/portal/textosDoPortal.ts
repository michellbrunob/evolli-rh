/**
 * T224 — textos e formatações das telas Meus dados, Férias, Solicitações e
 * Alterar senha do Portal. Palavras próprias, pt-BR, plural por quantidade.
 */
import type { StatusVariant } from "../../components";
import type {
  AlteracaoDeDados,
  BloqueioDoPedido,
  ViolacaoDaPoliticaApi,
} from "../../api/portalClient";
import type { AvisoCltApi, StatusAusencia } from "../../api/ausenciasClient";
import { formatarDiaCivil } from "../../format/data";
import { mascararTelefone, somenteDigitos } from "../../format/mascaras";
import { plural } from "../../format/plural";
import { OPCOES_ESCALA } from "../pessoas/opcoesDoCadastro";

export const ROTULO_DO_VINCULO: Readonly<Record<string, string>> = {
  clt: "CLT",
  estagio: "Estágio",
  aprendiz: "Aprendiz",
  pj: "PJ",
  temporario: "Temporário",
  outro_controlado: "Outro",
  part_time: "Meio período",
  freelancer: "Freelancer",
  trainee: "Trainee",
};

export function rotuloDoVinculo(tipo: string | null | undefined): string {
  if (!tipo) return "—";
  return ROTULO_DO_VINCULO[tipo] ?? codigoLegivel(tipo);
}

export const OPCOES_DE_GENERO = [
  { valor: "feminino", rotulo: "Feminino" },
  { valor: "masculino", rotulo: "Masculino" },
  { valor: "outro", rotulo: "Não binário" },
  { valor: "prefiro_nao_informar", rotulo: "Prefiro não informar" },
] as const;

export const OPCOES_DE_ESTADO_CIVIL = [
  "Solteiro(a)",
  "Casado(a)",
  "Divorciado(a)",
  "Viúvo(a)",
  "União estável",
] as const;

export const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export function rotuloDoGenero(g: string | null | undefined): string {
  if (!g) return "—";
  return (
    OPCOES_DE_GENERO.find((o) => o.valor === g)?.rotulo ?? codigoLegivel(g)
  );
}

export const ROTULO_DO_PARENTESCO: Readonly<Record<string, string>> = {
  conjuge: "Cônjuge",
  filho: "Filho(a)",
  pai_mae: "Pai / Mãe",
  irmao: "Irmão(ã)",
  grau_1: "Parente de 1º grau",
  grau_2: "Parente de 2º grau",
  grau_3: "Parente de 3º grau",
  outro: "Outro",
};

/** `+5511987654321` → `(11) 98765-4321`. */
export function formatarTelefone(valor: string | null | undefined): string {
  if (!valor) return "—";
  const d = somenteDigitos(valor);
  const nacional = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  return mascararTelefone(nacional) || valor;
}

/** `52998224725` → `529.982.247-25`. */
export function formatarCpf(valor: string | null | undefined): string {
  if (!valor) return "—";
  const d = somenteDigitos(valor);
  if (d.length !== 11) return valor;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function formatarCep(valor: string | null | undefined): string {
  if (!valor) return "—";
  const d = somenteDigitos(valor);
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : valor;
}

export function texto(valor: string | null | undefined): string {
  return valor && valor.trim() !== "" ? valor : "—";
}

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** `2024-03-10` → `março de 2024`. */
export function mesPorExtenso(dia: string | null | undefined): string {
  if (!dia || !/^\d{4}-\d{2}/.test(dia)) return "—";
  return `${MESES[Number(dia.slice(5, 7)) - 1]} de ${dia.slice(0, 4)}`;
}

/** Tempo de casa até `hoje`: "2 anos e 3 meses", "5 meses", "menos de 1 mês". */
export function tempoDeCasa(admissao: string | null, hoje: string): string {
  if (!admissao) return "—";
  const [a1, m1, d1] = admissao.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const [a2, m2, d2] = hoje.split("-").map(Number) as [number, number, number];
  let meses = (a2 - a1) * 12 + (m2 - m1);
  if (d2 < d1) meses -= 1;
  if (meses < 1) return "menos de 1 mês";
  const anos = Math.floor(meses / 12);
  const resto = meses % 12;
  const partes: string[] = [];
  if (anos > 0) partes.push(plural(anos, "ano", "anos"));
  if (resto > 0) partes.push(plural(resto, "mês", "meses"));
  return partes.join(" e ");
}

/** Reais em texto (`"1621.00"`) → `R$ 1.621,00`. */
export function reais(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  const n = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(n)) return "—";
  const centavos = Math.round(n * 100);
  const inteiros = String(Math.floor(Math.abs(centavos) / 100)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    ".",
  );
  return `${centavos < 0 ? "− " : ""}R$ ${inteiros},${String(Math.abs(centavos) % 100).padStart(2, "0")}`;
}

// ---------------------------------------------------------------- ausências

export const ROTULO_DO_STATUS: Readonly<Record<StatusAusencia, string>> = {
  aguardando_gestor: "Aguardando o gestor",
  aguardando_rh: "Aguardando o RH",
  aprovada: "Aprovada",
  cancelamento_pedido: "Cancelamento pedido",
  ajuste_sugerido: "Outras datas sugeridas",
  recusada: "Recusada",
  cancelada: "Cancelada",
};

export const VARIANTE_DO_STATUS: Readonly<
  Record<StatusAusencia, StatusVariant>
> = {
  aguardando_gestor: "warning",
  aguardando_rh: "warning",
  aprovada: "success",
  cancelamento_pedido: "warning",
  ajuste_sugerido: "info",
  recusada: "danger",
  cancelada: "neutral",
};

export const EM_ABERTO: readonly StatusAusencia[] = [
  "aguardando_gestor",
  "aguardando_rh",
  "cancelamento_pedido",
  "ajuste_sugerido",
];

export const ROTULO_DO_TIPO: Readonly<Record<string, string>> = {
  ferias: "Férias",
  licenca_medica: "Licença médica",
  licenca_maternidade: "Licença maternidade",
  licenca_paternidade: "Licença paternidade",
  afastamento: "Afastamento",
  falta_justificada: "Falta justificada",
  falta_sem_justificativa: "Falta sem justificativa",
  day_off: "Day off de aniversário",
  home_office: "Home office",
  folga_compensatoria: "Folga compensatória",
};

export function rotuloDoTipo(tipo: string): string {
  return ROTULO_DO_TIPO[tipo] ?? codigoLegivel(tipo);
}

const dias = (n: number) => plural(n, "dia", "dias");

export function mensagemDoAvisoClt(a: AvisoCltApi): string {
  switch (a.regra) {
    case "minimo_5":
      return `Cada período de férias precisa ter pelo menos 5 dias (este tem ${dias(a.dias)}).`;
    case "um_com_14":
      return "Um dos períodos de férias do ano precisa ter 14 dias ou mais. Aumente este ou deixe saldo para isso.";
    case "ate_3_periodos":
      return "As férias de um período podem ser divididas em até 3 partes.";
    case "coletiva_minimo_10":
      return `Férias coletivas precisam ter pelo menos 10 dias (estas têm ${dias(a.dias)}).`;
    case "inicio_antes_de_descanso":
      return `As férias não podem começar nos 2 dias antes de ${a.antesDe === "domingo" ? "um domingo" : "um feriado"} (${formatarDiaCivil(a.dia)}). Escolha outro dia de início.`;
    case "pagamento_em_dobro":
      return `${dias(a.dias)} passam do prazo para tirar as férias; o RH vai conferir.`;
  }
}

export function mensagemDaPolitica(v: ViolacaoDaPoliticaApi): string {
  switch (v.regra) {
    case "antecedencia_minima":
      return `A empresa pede o pedido com pelo menos ${dias(v.minimo)} de antecedência (${v.dias === 1 ? "falta" : "faltam"} ${dias(v.dias)} para o início).`;
    case "antecedencia_maxima":
      return `O pedido pode ser feito com até ${plural(v.maximo, "mês", "meses")} de antecedência.`;
    case "duracao_minima":
      return `Pela regra da empresa, cada período tem pelo menos ${dias(v.minimo)}.`;
    case "duracao_maxima":
      return `Pela regra da empresa, cada período tem no máximo ${dias(v.maximo)}.`;
    case "periodos_por_ano":
      return `A empresa permite até ${plural(v.maximo, "período", "períodos")} de férias por ano.`;
    case "periodo_maior":
      return `Um dos períodos precisa ter pelo menos ${dias(v.minimo)}.`;
    case "intervalo":
      return `Entre um período e outro, a empresa pede pelo menos ${dias(v.minimo)}.`;
    case "inicio_antes_de_descanso":
      return `Pela regra da empresa, as férias não começam logo antes de ${v.antesDe === "domingo" ? "um domingo" : "um feriado"}.`;
    case "inicio_no_descanso":
      return "Pela regra da empresa, as férias não começam em fim de semana ou feriado.";
    case "volta_na_sexta":
      return "Pela regra da empresa, a volta ao trabalho não pode cair numa sexta-feira.";
    case "volta_na_vespera":
      return "Pela regra da empresa, a volta ao trabalho não pode cair na véspera de feriado.";
    case "bloqueio":
      return `A empresa não libera férias de ${formatarDiaCivil(v.inicio)} a ${formatarDiaCivil(v.fim)} (${v.nome}).`;
    case "alem_do_saldo":
      return "O pedido passa do seu saldo de férias.";
    case "equipe":
      return `Já há ${plural(v.fora, "pessoa", "pessoas")} do seu departamento fora nessas datas (o limite é ${v.maximo}).`;
  }
}

export function mensagemDoBloqueio(b: BloqueioDoPedido): string {
  switch (b.regra) {
    case "tipo_nao_permitido":
      return "Esse tipo de ausência só o RH registra.";
    case "inicio_no_passado":
      return "Escolha um início a partir de amanhã.";
    case "retroativo_demais":
      return `Só dá para registrar até ${dias(b.limite)} para trás. Fale com o RH.`;
    case "observacao_longa":
      return `O recado pode ter até ${b.maximo} caracteres.`;
    case "clt":
      return mensagemDoAvisoClt(b.aviso);
    case "politica":
      return mensagemDaPolitica(b.violacao);
  }
}

// ---------------------------------------------------------------- dados

export const ROTULO_DA_ALTERACAO: Readonly<
  Record<AlteracaoDeDados["situacao"], string>
> = {
  pendente: "Aguardando o RH",
  aprovada: "Aprovada",
  recusada: "Recusada",
  cancelada: "Cancelada",
};

export const VARIANTE_DA_ALTERACAO: Readonly<
  Record<AlteracaoDeDados["situacao"], StatusVariant>
> = {
  pendente: "warning",
  aprovada: "success",
  recusada: "danger",
  cancelada: "neutral",
};

/** Valor de um campo editável como a pessoa lê. */
export function valorLegivel(campo: string, valor: string | null): string {
  if (valor === null || valor === "") return "(vazio)";
  if (campo === "celular" || campo === "contatoEmergenciaTelefone") {
    return formatarTelefone(valor);
  }
  if (campo === "cep") return formatarCep(valor);
  if (campo === "genero") return rotuloDoGenero(valor);
  return valor;
}

/**
 * P-01 — o nome legível do modelo de escala ("semana_espanhola" →
 * "Semana espanhola"); o Portal nunca mostra o código do banco. Código
 * desconhecido: sem "_" e com a primeira letra maiúscula.
 */
export function rotuloDoModeloDeEscala(
  codigo: string | null | undefined,
): string {
  if (!codigo) return "";
  const conhecido = OPCOES_ESCALA.find((o) => o.codigo === codigo);
  if (conhecido) return conhecido.nome;
  return codigoLegivel(codigo);
}

/**
 * P-01 — último recurso para um código sem rótulo conhecido: nunca o valor
 * cru do banco. Sem "_" e com a primeira letra maiúscula.
 */
export function codigoLegivel(codigo: string | null | undefined): string {
  if (!codigo) return "";
  const t = codigo.replace(/_/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
