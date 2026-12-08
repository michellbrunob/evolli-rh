import { montarEmail, type EmailMontado } from "../../email/modelo-email";
import {
  diasCorridos,
  type Dia,
  type PeriodoAquisitivo,
} from "./calculo-ausencias";

/**
 * T235 — R-12..R-16: o e-mail diário de prazos de férias ao RH/DP. Um por
 * empresa e dia, só quando há item: o limite para conceder chegando (60,
 * 30, 7 e 0 dias antes), férias vencidas (a cada 30 dias depois do limite,
 * enquanto houver saldo) e férias que começam em 30 dias (comunicar o
 * colaborador por escrito, CLT art. 135). Só nomes e datas; nenhum valor.
 */
export const ORIGEM_DOS_PRAZOS_DE_FERIAS = "ferias_prazos";

/** D13 — os marcos antes do limite para conceder. */
export const MARCOS_DO_LIMITE: readonly number[] = [60, 30, 7, 0];
/** D14 — de quanto em quanto tempo lembrar das férias vencidas. */
export const CICLO_DAS_VENCIDAS = 30;
/** D15 — antecedência do aviso de férias ao colaborador (art. 135). */
export const ANTECEDENCIA_DO_AVISO = 30;
/** D17 — a partir de que hora (Brasília) o e-mail do dia sai. */
export const HORA_DE_ENVIAR = 7;

export type ItemDosPrazos =
  | { tipo: "limite"; nome: string; limite: Dia; dias: number }
  | { tipo: "vencidas"; nome: string; limite: Dia; diasDepois: number }
  | { tipo: "comunicar"; nome: string; inicio: Dia };

/** Quantos dias de `de` até `ate` (negativo se `ate` já passou). */
function diasAte(de: Dia, ate: Dia): number {
  return diasCorridos(de, ate) - 1;
}

export function itensDaPessoa(e: {
  nome: string;
  periodos: readonly PeriodoAquisitivo[];
  ferias: readonly { inicio: Dia; status: string }[];
  hoje: Dia;
}): ItemDosPrazos[] {
  const itens: ItemDosPrazos[] = [];
  for (const p of e.periodos) {
    if (p.situacao === "em_aquisicao" || p.disponiveis <= 0) continue;
    const dias = diasAte(e.hoje, p.prazoGozo);
    if (dias >= 0) {
      if (MARCOS_DO_LIMITE.includes(dias)) {
        itens.push({ tipo: "limite", nome: e.nome, limite: p.prazoGozo, dias });
      }
    } else if (-dias % CICLO_DAS_VENCIDAS === 0) {
      itens.push({
        tipo: "vencidas",
        nome: e.nome,
        limite: p.prazoGozo,
        diasDepois: -dias,
      });
    }
  }
  for (const f of e.ferias) {
    if (
      f.status === "aprovada" &&
      diasAte(e.hoje, f.inicio) === ANTECEDENCIA_DO_AVISO
    ) {
      itens.push({ tipo: "comunicar", nome: e.nome, inicio: f.inicio });
    }
  }
  return itens;
}

const dataBr = (dia: Dia) =>
  `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

const ORDEM: Record<ItemDosPrazos["tipo"], number> = {
  limite: 0,
  vencidas: 1,
  comunicar: 2,
};

function frase(i: ItemDosPrazos): string {
  switch (i.tipo) {
    case "limite":
      return i.dias === 0
        ? `${i.nome}: o limite para conceder as férias é hoje (${dataBr(i.limite)}).`
        : `${i.nome}: o limite para conceder as férias é em ${plural(i.dias, "dia", "dias")} (${dataBr(i.limite)}).`;
    case "vencidas":
      return `${i.nome}: férias vencidas desde ${dataBr(i.limite)}. Os dias concedidos depois do limite são pagos em dobro.`;
    case "comunicar":
      return `${i.nome}: as férias começam em ${dataBr(i.inicio)}. Comunique a pessoa por escrito, com 30 dias de antecedência.`;
  }
}

export function emailDosPrazosDeFerias(d: {
  empresa: string;
  itens: readonly ItemDosPrazos[];
}): { assunto: string; conteudo: EmailMontado } {
  const itens = [...d.itens].sort(
    (a, b) =>
      ORDEM[a.tipo] - ORDEM[b.tipo] ||
      (a.tipo === "limite" && b.tipo === "limite" ? a.dias - b.dias : 0),
  );
  const n = itens.length;
  return {
    assunto: `Férias: ${plural(n, "prazo", "prazos")} para acompanhar hoje`,
    conteudo: montarEmail({
      empresa: d.empresa,
      titulo: "Prazos de férias de hoje",
      paragrafos: [
        `Estes são os prazos de férias da ${d.empresa} que pedem atenção hoje:`,
        ...itens.map(frase),
      ],
      acao: {
        rotulo: "Abrir Férias e ausências",
        caminho: "#/pessoas/colaboradores?aba=ferias",
      },
      observacao: `Você recebeu este aviso porque faz parte do RH da ${d.empresa} no Evolli.`,
    }),
  };
}

/** D17 — a hora de Brasília já chegou às 7h? */
export function horaDeEnviar(agora: Date): boolean {
  const hora = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(agora),
  );
  return hora >= HORA_DE_ENVIAR;
}
