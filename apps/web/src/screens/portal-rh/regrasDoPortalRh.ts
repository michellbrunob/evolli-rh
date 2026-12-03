/**
 * T224 — regras puras do Portal no painel do RH: quem entra na gaveta "Quem
 * ainda não está no Portal", o estado de cada linha em texto, os filtros, o
 * lote do envio e o resumo do resultado. Sem React: testáveis sozinhas.
 */
import type {
  PessoaDoConvite,
  ResultadoDoConvite,
} from "../../api/portalClient";
import { diaCivilDeHoje, diaMesComZero } from "../../format/data";
import { plural } from "../../format/plural";

/** Dias civis (fuso de negócio) entre dois instantes. */
function diasEntre(de: Date, ate: Date): number {
  const dia = (d: Date) => Date.parse(`${diaCivilDeHoje(d)}T00:00:00Z`);
  return Math.round((dia(ate) - dia(de)) / 86_400_000);
}

/** O prazo do link: "expira em 6 dias", "expira em 1 dia", "expira hoje" ou "vencido". */
export function prazoDoConvite(
  expiraEm: string,
  agora: Date = new Date(),
): string {
  const fim = new Date(expiraEm);
  if (fim.getTime() <= agora.getTime()) return "vencido";
  const dias = diasEntre(agora, fim);
  return dias <= 0 ? "expira hoje" : `expira em ${plural(dias, "dia", "dias")}`;
}

export type FiltroDaGaveta =
  "todos" | "nao_convidados" | "convite_enviado" | "sem_email";

export const FILTROS_DA_GAVETA: readonly (readonly [FiltroDaGaveta, string])[] =
  [
    ["todos", "Todos"],
    ["nao_convidados", "Não convidados"],
    ["convite_enviado", "Convite enviado"],
    ["sem_email", "Sem e-mail"],
  ];

/**
 * Quem ainda não criou a conta: com e-mail (convidado ou não) e sem e-mail.
 * Quem já está no Portal e quem acessa por outra conta ficam fora.
 */
export function naGaveta(p: PessoaDoConvite): boolean {
  return (
    p.situacao === "nao_convidado" ||
    p.situacao === "expirado" ||
    p.situacao === "convidado" ||
    p.situacao === "sem_email"
  );
}

/** Ordem alfabética, sem diferenciar acento e caixa. */
export function pessoasDaGaveta(
  pessoas: readonly PessoaDoConvite[],
): PessoaDoConvite[] {
  return pessoas
    .filter(naGaveta)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/**
 * O filtro da linha. Convite vencido conta como "não convidado": o link não
 * vale mais e o próximo envio é um convite novo.
 */
export function noFiltro(p: PessoaDoConvite, f: FiltroDaGaveta): boolean {
  switch (f) {
    case "todos":
      return naGaveta(p);
    case "nao_convidados":
      return p.situacao === "nao_convidado" || p.situacao === "expirado";
    case "convite_enviado":
      return p.situacao === "convidado";
    case "sem_email":
      return p.situacao === "sem_email";
  }
}

/** O estado da linha, em texto simples: sem selo. */
export function estadoDaLinha(p: PessoaDoConvite): string {
  if (p.situacao === "sem_email") return "Sem e-mail no cadastro";
  if (p.situacao === "convidado" && p.convidadoEm) {
    return `Convite enviado em ${diaMesComZero(diaCivilDeHoje(new Date(p.convidadoEm)))}`;
  }
  // Texto neutro de gênero (decisão do projeto).
  return "Ainda sem convite";
}

/** "Cargo · Departamento", ou "Não informado". */
export function cargoEDepartamento(p: PessoaDoConvite): string {
  return (
    [p.cargo, p.departamento].filter(Boolean).join(" · ") || "Não informado"
  );
}

/**
 * O lote da gaveta e do cartão lateral: todos com e-mail e sem conta,
 * inclusive quem já tem convite enviado (o envio também reenvia).
 */
export function loteDaGaveta(pessoas: readonly PessoaDoConvite[]): string[] {
  return pessoasDaGaveta(pessoas)
    .filter((p) => p.situacao !== "sem_email")
    .map((p) => p.colaboradorId);
}

/**
 * O lote do cartão "Primeiros passos" e da página "Convidar o time": só quem
 * nunca recebeu (ou tem o link vencido).
 */
export function loteDosProntos(pessoas: readonly PessoaDoConvite[]): string[] {
  return pessoasDaGaveta(pessoas)
    .filter((p) => p.situacao === "nao_convidado" || p.situacao === "expirado")
    .map((p) => p.colaboradorId);
}

/** O que o envio disse, em uma frase, com plural. */
export function resumoDoEnvio(
  enviados: number,
  resultados: readonly { resultado: ResultadoDoConvite }[],
): string {
  const conta = (r: ResultadoDoConvite[]) =>
    resultados.filter((x) => r.includes(x.resultado)).length;
  const recentes = conta(["recente"]);
  const naFila = conta(["nao_enfileirado"]);
  const outros = resultados.length - enviados - recentes - naFila;
  const partes = [
    `${plural(enviados, "convite enviado", "convites enviados")}.`,
  ];
  if (recentes > 0) {
    partes.push(
      `${plural(recentes, "pessoa recebeu", "pessoas receberam")} o convite há menos de 5 minutos e ${recentes === 1 ? "fica" : "ficam"} para depois.`,
    );
  }
  if (naFila > 0) {
    partes.push(
      `${plural(naFila, "convite ficou", "convites ficaram")} para depois: a fila de e-mails não aceitou agora (limite do dia ou endereço fora da lista permitida).`,
    );
  }
  if (outros > 0) {
    partes.push(
      `${plural(outros, "pessoa ficou", "pessoas ficaram")} de fora (sem e-mail ou já no Portal).`,
    );
  }
  return partes.join(" ");
}

/** "Quarta-feira, 2 de dezembro": o dia da semana completo. */
export function comDiaDaSemanaCompleto(texto: string): string {
  return texto.replace(/^(Segunda|Terça|Quarta|Quinta|Sexta)(?=,)/, "$1-feira");
}

/** O primeiro nome do nome de exibição (ou `null`). */
export function primeiroNomeDe(nome: string | null | undefined): string | null {
  const p = (nome ?? "").trim().split(/\s+/)[0];
  return p ? p : null;
}

/** Quantos tons de avatar há (os tokens `--grafico-1` a `--grafico-6`). */
export const TONS_DE_AVATAR = 6;

/**
 * F-14 — o tom do avatar de iniciais de cada pessoa (1 a 6), sempre o mesmo
 * para o mesmo id: a cor muda entre pessoas, não entre visitas.
 */
export function tomDoAvatar(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) {
    h = (h * 31 + id.charCodeAt(i)) >>> 0;
  }
  return (h % TONS_DE_AVATAR) + 1;
}

/** A classe do avatar de iniciais com o tom da pessoa. */
export function classeDoAvatar(id: string, extra = ""): string {
  return [
    "portal-rh__avatar",
    `portal-rh__avatar--tom-${tomDoAvatar(id)}`,
    extra,
  ]
    .filter(Boolean)
    .join(" ");
}
