import { montarEmail, type EmailMontado } from "../../email/modelo-email";

/**
 * T235 — R-08..R-11: o aviso "holerite disponível" ao colaborador. Sai
 * quando o primeiro arquivo do holerite fica liberado (antivírus aprovado),
 * uma vez por holerite. Nunca leva valor: só o mês, a empresa e o botão
 * para a tela de holerites do Portal.
 */
export const ORIGEM_DO_AVISO_DE_HOLERITE = "holerite_disponivel";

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
