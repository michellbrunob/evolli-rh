import type { TipoHolerite } from "@prisma/client";
import { montarEmail, type EmailMontado } from "../../email/modelo-email";

/**
 * T235 — R-08..R-11: o aviso "holerite disponível" ao colaborador. Sai
 * quando o primeiro arquivo do holerite fica liberado (antivírus aprovado),
 * uma vez por holerite. Nunca leva valor: só o mês, a empresa e o botão
 * para a tela de holerites do Portal.
 */
export const ORIGEM_DO_AVISO_DE_HOLERITE = "holerite_disponivel";
/** T258 — publicado pela Folha (um aviso por holerite publicado). */
export const ORIGEM_DO_HOLERITE_PUBLICADO = "holerite_publicado";
/** T258 — lembrete a quem ainda não abriu (no máximo um por dia). */
export const ORIGEM_DO_LEMBRETE_DE_HOLERITE = "holerite_lembrete";
export const INTERVALO_DO_LEMBRETE_MS = 24 * 60 * 60 * 1000;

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
] as const;

/** A competência (dia 1 do mês, em UTC) como "novembro de 2026". */
export function competenciaPorExtenso(competencia: Date): string {
  return `${MESES[competencia.getUTCMonth()]} de ${competencia.getUTCFullYear()}`;
}

/** Cada tipo com o mês: "holerite de …", "13º salário (1ª parcela) de …". */
const NOME_DO_TIPO: Readonly<Record<TipoHolerite, string>> = {
  mensal: "holerite",
  adiantamento: "recibo de adiantamento",
  decimo_primeira: "recibo da 1ª parcela do 13º",
  decimo_segunda: "recibo da 2ª parcela do 13º",
  ferias: "recibo de férias",
  plr: "recibo de PLR",
};

export const nomeDoHolerite = (tipo: TipoHolerite, competencia: Date) =>
  `${NOME_DO_TIPO[tipo]} de ${competenciaPorExtenso(competencia)}`;

/** D9 — só o holerite novo (versão 1) e já liberado para baixar. */
export function deveAvisarHolerite(v: {
  readonly categoria: string;
  readonly numero: number;
  readonly estado: string;
}): boolean {
  return (
    v.categoria === "holerite" && v.numero === 1 && v.estado === "aprovado"
  );
}

export function emailDoHolerite(d: {
  readonly primeiroNome: string;
  readonly empresa: string;
  readonly competencia: Date;
}): { assunto: string; conteudo: EmailMontado } {
  const mes = competenciaPorExtenso(d.competencia);
  return {
    assunto: `Seu holerite de ${mes} está no Portal`,
    conteudo: montarEmail({
      empresa: d.empresa,
      titulo: "Holerite disponível",
      paragrafos: [
        `Olá, ${d.primeiroNome}! A ${d.empresa} publicou o seu holerite de ${mes}.`,
        "Entre no Portal do Colaborador para ver e baixar o PDF. Por segurança, os valores não vão por e-mail.",
      ],
      acao: { rotulo: "Ver meu holerite", caminho: "#/portal/holerites" },
      selos: ["Sem valores no e-mail"],
      observacao: `Você recebeu este aviso porque tem acesso ao Portal do Colaborador da ${d.empresa}.`,
    }),
  };
}

/**
 * T258 (entrega 7) — o e-mail do holerite que a Folha publicou: novo, trocado
 * ou lembrete. Nunca leva valor; o motivo da troca é o texto do RH.
 */
export function emailDoHoleritePublicado(d: {
  readonly primeiroNome: string;
  readonly empresa: string;
  readonly competencia: Date;
  readonly tipo: TipoHolerite;
  readonly momento: "novo" | "trocado" | "lembrete";
  readonly motivo?: string | null;
  readonly pedeConfirmacao?: boolean;
}): { assunto: string; conteudo: EmailMontado } {
  const nome = nomeDoHolerite(d.tipo, d.competencia);
  const texto = {
    novo: {
      assunto: `Seu ${nome} está no Portal`,
      titulo: "Holerite disponível",
      abertura: `Olá, ${d.primeiroNome}! A ${d.empresa} publicou o seu ${nome}.`,
    },
    trocado: {
      assunto: `Seu ${nome} foi atualizado`,
      titulo: "Holerite atualizado",
      abertura: `Olá, ${d.primeiroNome}! A ${d.empresa} trocou o seu ${nome} por uma versão nova. Vale a que está no Portal.`,
    },
    lembrete: {
      assunto: `Lembrete: seu ${nome} está no Portal`,
      titulo: "Você ainda não abriu o seu holerite",
      abertura: `Olá, ${d.primeiroNome}! O seu ${nome} está no Portal e ainda não foi aberto.`,
    },
  }[d.momento];
  return {
    assunto: texto.assunto,
    conteudo: montarEmail({
      empresa: d.empresa,
      titulo: texto.titulo,
      paragrafos: [
        texto.abertura,
        ...(d.momento === "trocado" && d.motivo
          ? [`Motivo informado pelo RH: ${d.motivo}`]
          : []),
        "Entre no Portal do Colaborador para ver e baixar o PDF. Por segurança, os valores não vão por e-mail.",
        ...(d.pedeConfirmacao
          ? ["Depois de conferir, confirme o recebimento na mesma tela."]
          : []),
      ],
      acao: { rotulo: "Ver meu holerite", caminho: "#/portal/holerites" },
      selos: ["Sem valores no e-mail"],
      observacao: `Você recebeu este aviso porque tem acesso ao Portal do Colaborador da ${d.empresa}.`,
    }),
  };
}
