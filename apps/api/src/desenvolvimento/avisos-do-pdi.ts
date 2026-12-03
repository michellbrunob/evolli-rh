/**
 * T226 — D9: os e-mails do PDI (modelo único da T221): lembrete automático
 * da conversa (2 dias antes), conversa sem registro (ao RH, 7 dias depois),
 * ativação, conferência de entregável e remarcação de conversa.
 *
 * Os textos levam só o primeiro nome de quem recebe, o nome de quem tem o
 * PDI (para o gestor e o RH), o título do PDI e as datas. Nada de nota
 * privada, comentário ou plano.
 */
import { DIAS_SEM_ACOMPANHAMENTO } from "./pdi.tipos";
import { montarEmail, type EmailMontado } from "../email/modelo-email";

export type PapelNoPdi = "colaborador" | "gestor" | "rh";

/** "2027-01-04" → "04/01/2027". */
export function diaDoPdi(dia: string): string {
  const [a, m, d] = dia.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

const CAMINHO = "#/";

interface Base {
  empresa: string;
  /** Primeiro nome de quem recebe (o RH recebe sem nome). */
  primeiroNome: string | null;
  papel: PapelNoPdi;
  titulo: string;
  /** Nome de quem tem o PDI. */
  pessoa: string;
}

const ola = (n: string | null) => (n ? `Olá, ${n}.` : "Olá.");

/**
 * T226 — D9: o lembrete gravado ainda vale hoje? O "antes da conversa" vale
 * do dia dele até o dia da conversa (depois disso, perdeu o sentido); o
 * "sem registro" vale do dia dele em diante, enquanto a conversa não for
 * registrada.
 */
export function lembreteDevido(
  l: { tipo: string; data: string },
  conversa: { dataPrevista: string | null; realizada: boolean },
  hoje: string,
): "enviar" | "aguardar" | "descartar" {
  if (conversa.realizada || conversa.dataPrevista === null) return "descartar";
  if (hoje < l.data) return "aguardar";
  if (l.tipo === "antes_da_conversa") {
    return hoje <= conversa.dataPrevista ? "enviar" : "descartar";
  }
  if (l.tipo === "sem_registro") return "enviar";
  return "descartar";
}

export function assuntoDoLembreteAutomatico(
  tipo: string,
  titulo: string,
): string {
  return tipo === "sem_registro"
    ? `Conversa do PDI sem registro: ${titulo}`
    : `Lembrete: conversa do PDI ${titulo}`;
}

export function montarLembreteAutomatico(
  b: Base & { tipo: string; dataPrevista: string },
): EmailMontado {
  const data = diaDoPdi(b.dataPrevista);
  const paragrafo =
    b.tipo === "sem_registro"
      ? `A conversa do PDI "${b.titulo}" de ${b.pessoa}, prevista para ${data}, ainda não foi registrada (${DIAS_SEM_ACOMPANHAMENTO} dias depois).`
      : b.papel === "colaborador"
        ? `A próxima conversa do seu PDI "${b.titulo}" está prevista para ${data}. Confira as entregas antes dela.`
        : `A próxima conversa do PDI "${b.titulo}" de ${b.pessoa} está prevista para ${data}.`;
  return montarEmail({
    empresa: b.empresa,
    titulo: assuntoDoLembreteAutomatico(b.tipo, b.titulo),
    paragrafos: [ola(b.primeiroNome), paragrafo],
    acao: { rotulo: "Abrir o Evolli", caminho: CAMINHO },
  });
}

export function assuntoDaAtivacao(titulo: string): string {
  return `PDI iniciado: ${titulo}`;
}

export function montarAvisoDeAtivacao(b: Base): EmailMontado {
  return montarEmail({
    empresa: b.empresa,
    titulo: assuntoDaAtivacao(b.titulo),
    paragrafos: [
      ola(b.primeiroNome),
      b.papel === "colaborador"
        ? `O seu plano de desenvolvimento "${b.titulo}" começou. Os pontos, as entregas e as conversas já estão no Evolli.`
        : `O plano de desenvolvimento "${b.titulo}" de ${b.pessoa}, que você acompanha, começou.`,
    ],
    acao: { rotulo: "Abrir o Evolli", caminho: CAMINHO },
  });
}

export type ConferenciaDoEntregavel = "concluir" | "pedir_ajuste";

export function assuntoDaConferencia(c: ConferenciaDoEntregavel): string {
  return c === "concluir"
    ? "Entrega do PDI concluída"
    : "Entrega do PDI com ajuste pedido";
}

export function montarAvisoDeConferencia(
  b: Base & { entregavel: string; conferencia: ConferenciaDoEntregavel },
): EmailMontado {
  return montarEmail({
    empresa: b.empresa,
    titulo: assuntoDaConferencia(b.conferencia),
    paragrafos: [
      ola(b.primeiroNome),
      b.conferencia === "concluir"
        ? `A entrega "${b.entregavel}" do seu PDI "${b.titulo}" foi conferida e concluída.`
        : `A entrega "${b.entregavel}" do seu PDI "${b.titulo}" voltou com um pedido de ajuste. O comentário está no Evolli.`,
    ],
    acao: { rotulo: "Abrir o Evolli", caminho: CAMINHO },
  });
}

export function assuntoDaRemarcacao(titulo: string): string {
  return `Conversa do PDI remarcada: ${titulo}`;
}

export function montarAvisoDeRemarcacao(
  b: Base & { de: string | null; para: string },
): EmailMontado {
  const quando = b.de
    ? `de ${diaDoPdi(b.de)} para ${diaDoPdi(b.para)}`
    : `para ${diaDoPdi(b.para)}`;
  return montarEmail({
    empresa: b.empresa,
    titulo: assuntoDaRemarcacao(b.titulo),
    paragrafos: [
      ola(b.primeiroNome),
      b.papel === "colaborador"
        ? `A conversa do seu PDI "${b.titulo}" foi remarcada ${quando}.`
        : `A conversa do PDI "${b.titulo}" de ${b.pessoa} foi remarcada ${quando}.`,
    ],
    acao: { rotulo: "Abrir o Evolli", caminho: CAMINHO },
  });
}
