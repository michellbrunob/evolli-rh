import { montarEmail, type EmailMontado } from "../email/modelo-email";
import { diasCorridos, type Dia } from "../pessoas/ausencias/calculo-ausencias";
import {
  TIPOS_DE_PRAZO,
  type SituacaoDoPrazo,
  type TipoDePrazo,
} from "./regras-prazos";

/**
 * T235 — R-18..R-22: o resumo diário de prazos ao RH e ao DP. Usa os
 * prazos do Calendário (T234) e manda, num e-mail só por pessoa e dia, os
 * que caem nas antecedências de cada tipo. Só nomes, títulos e datas.
 */
export const ORIGEM_DO_RESUMO = "resumo_prazos";

/** D18 — com quantos dias de antecedência cada tipo entra no resumo. */
export const ANTECEDENCIAS: Readonly<Record<TipoDePrazo, readonly number[]>> = {
  experiencia_fim: [7, 0],
  ferias_direito: [0],
  ferias_limite: [60, 30, 7, 0],
  ferias_vencidas: [],
  ferias_aviso_previo: [0],
  estagio_limite: [60, 30, 7, 0],
  exame_periodico: [30, 0],
  reajuste_12m: [30, 0],
  decimo_terceiro: [7, 0],
};
/** D18 — férias vencidas voltam a cada 30 dias depois do limite. */
export const CICLO_DAS_VENCIDAS = 30;
/** D20 — a partir de que hora (Brasília) o resumo sai. */
export const HORA_DO_RESUMO = 7;

const GRUPO: Readonly<Record<TipoDePrazo, string>> = {
  experiencia_fim: "Fim da experiência",
  ferias_direito: "Direito a férias",
  ferias_limite: "Prazo para conceder férias",
  ferias_vencidas: "Férias vencidas",
  ferias_aviso_previo: "Aviso de férias ao colaborador",
  estagio_limite: "Fim do estágio",
  exame_periodico: "Exame periódico",
  reajuste_12m: "Reajuste",
  decimo_terceiro: "13º salário",
};

export interface PrazoDoResumo {
  readonly tipo: TipoDePrazo;
  readonly nome: string | null;
  readonly data: Dia;
  readonly titulo: string;
  readonly situacao: SituacaoDoPrazo;
  readonly adiadoPara: Dia | null;
}

export interface ItemDoResumo {
  readonly tipo: TipoDePrazo;
  readonly nome: string | null;
  readonly titulo: string;
  readonly data: Dia;
  /** Dias até a data (negativo: passou). */
  readonly dias: number;
}

const diasAte = (de: Dia, ate: Dia) => diasCorridos(de, ate) - 1;

export function itensDoResumo(
  prazos: readonly PrazoDoResumo[],
  hoje: Dia,
): ItemDoResumo[] {
  const itens: ItemDoResumo[] = [];
  for (const p of prazos) {
    if (p.situacao === "resolvida") continue;
    const item = (data: Dia, dias: number) =>
      itens.push({ tipo: p.tipo, nome: p.nome, titulo: p.titulo, data, dias });
    if (p.adiadoPara) {
      if (p.adiadoPara === hoje) item(p.adiadoPara, 0);
      continue;
    }
    const dias = diasAte(hoje, p.data);
    if (p.tipo === "ferias_vencidas") {
      if (dias < 0 && -dias % CICLO_DAS_VENCIDAS === 0) item(p.data, dias);
      continue;
    }
    if (dias >= 0 && ANTECEDENCIAS[p.tipo].includes(dias)) item(p.data, dias);
  }
  return itens.sort((a, b) =>
    a.data !== b.data
      ? a.data < b.data
        ? -1
        : 1
      : (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR"),
  );
}

const dataBr = (dia: Dia) =>
  `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

function quando(i: ItemDoResumo): string {
  if (i.dias === 0) return `hoje (${dataBr(i.data)})`;
  if (i.dias > 0)
    return `em ${plural(i.dias, "dia", "dias")} (${dataBr(i.data)})`;
  return `desde ${dataBr(i.data)}`;
}

export function emailDoResumo(d: {
  empresa: string;
  itens: readonly ItemDoResumo[];
}): { assunto: string; conteudo: EmailMontado } {
  const paragrafos: string[] = [
    `Estes são os prazos da ${d.empresa} que pedem atenção hoje.`,
  ];
  for (const tipo of TIPOS_DE_PRAZO) {
    const doTipo = d.itens.filter((i) => i.tipo === tipo);
    if (doTipo.length === 0) continue;
    paragrafos.push(`${GRUPO[tipo]} (${doTipo.length})`);
    for (const i of doTipo) {
      const quem = i.nome ? `${i.nome} — ${i.titulo}` : i.titulo;
      paragrafos.push(`• ${quem}: ${quando(i)}`);
    }
  }
  return {
    assunto: `Resumo do RH: ${plural(d.itens.length, "prazo", "prazos")} para acompanhar hoje`,
    conteudo: montarEmail({
      empresa: d.empresa,
      titulo: "Prazos de hoje",
      paragrafos,
      acao: { rotulo: "Abrir o Calendário", caminho: "#/calendario" },
      observacao: `Você recebe este resumo porque faz parte do RH da ${d.empresa} no Evolli. Para não receber, desligue em Configurações › Meu perfil.`,
    }),
  };
}

/** D20 — já são 7h em Brasília? */
export function horaDoResumo(agora: Date): boolean {
  const hora = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(agora),
  );
  return hora >= HORA_DO_RESUMO;
}
