import { VINCULOS_COM_DESCONTO_DE_FALTA } from "../pessoas/ausencias/desconto-das-faltas";
import type { EscalaPublicadaDaPessoa } from "../pessoas/escala/resumo-da-escala";
import { reaisNoTexto } from "./regras-folha";

/**
 * T258 — "Da escala do mês": o que a escala publicada sugere para a folha.
 * São sugestões: nada entra sozinho, e as horas reais (ponto) valem mais.
 *
 * - hora normal: salário ÷ (jornada da semana × 5), com a jornada do contrato
 *   até o limite legal do mês (44 h; 42 h e 40 h na transição da EC 141/2026);
 * - feriado trabalhado: em dobro (Lei 605/1949, art. 9º; Súmula 146 do TST);
 * - adicional noturno: 20 % entre 22h e 5h, hora de 52 min 30 s (CLT, art. 73);
 * - DSR sobre o noturno: adicional ÷ dias úteis × domingos e feriados;
 * - sobreaviso: 1/3 da hora (CLT, art. 244, § 2º, por analogia).
 *
 * No 12x36, feriado e DSR ficam de fora (CLT, art. 59-A, parágrafo único).
 * Estágio, PJ e os demais vínculos veem só os dias trabalhados.
 */
export const IDS_DAS_SUGESTOES = [
  "dias",
  "feriado",
  "noturno",
  "dsr_noturno",
  "sobreaviso",
] as const;
export type IdDaSugestao = (typeof IDS_DAS_SUGESTOES)[number];

export interface SugestaoDaEscala {
  readonly id: IdDaSugestao;
  readonly rotulo: string;
  readonly quantidade: string;
  readonly detalhe: string;
  /** O valor sugerido, ou `null` (só informação). */
  readonly centavos: number | null;
  /** A coluna visível que recebe o valor, ou `null` (a folha não tem). */
  readonly coluna: { readonly rubricaId: string; readonly nome: string } | null;
  /** A conta, para a memória do lançamento. */
  readonly memoria: string;
}

export interface ColunaParaSugestao {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly grupo: string;
  readonly formato: string;
  readonly editavel: boolean;
}

const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const DESCANSO = /\b(dsr|repouso|descanso)\b/;
/** A coluna de cada sugestão, pelo código ou pelo nome. */
const COLUNA_DA_SUGESTAO: Readonly<
  Record<Exclude<IdDaSugestao, "dias">, (codigo: string, n: string) => boolean>
> = {
  feriado: (_, n) => /feriado/.test(n),
  noturno: (c, n) =>
    c === "ADICIONAL_NOTURNO" || (/noturn/.test(n) && !DESCANSO.test(n)),
  dsr_noturno: (_, n) => DESCANSO.test(n) && /noturn/.test(n),
  sobreaviso: (_, n) => /sobreaviso/.test(n),
};

function colunaDa(
  id: Exclude<IdDaSugestao, "dias">,
  colunas: readonly ColunaParaSugestao[],
): SugestaoDaEscala["coluna"] {
  const c = colunas.find(
    (x) =>
      x.editavel &&
      x.formato === "moeda" &&
      (x.grupo === "adicionais" || x.grupo === "ganhos") &&
      COLUNA_DA_SUGESTAO[id](x.codigo, semAcento(x.nome)),
  );
  return c ? { rubricaId: c.id, nome: c.nome } : null;
}

/** 44 h; da transição em diante, 42 h; um ano depois, 40 h (EC 141/2026). */
export function limiteLegalSemanal(dia: string, transicao: string): number {
  const fim = `${Number(transicao.slice(0, 4)) + 1}${transicao.slice(4)}`;
  return dia >= fim ? 40 : dia >= transicao ? 42 : 44;
}

/** "7h30", "8h". */
export function horasNoTexto(minutos: number): string {
  const m = Math.round(minutos);
  const resto = m % 60;
  return `${Math.floor(m / 60)}h${resto ? String(resto).padStart(2, "0") : ""}`;
}

const diaMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const emLista = (itens: readonly string[]) =>
  itens.length < 2
    ? (itens[0] ?? "")
    : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
const dias = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

export function sugestoesDaEscala(e: {
  readonly escala: EscalaPublicadaDaPessoa;
  readonly tipoVinculo: string;
  /** O salário vigente no cadastro (cheio), em centavos. */
  readonly salario: number | null;
  /** O primeiro dia do mês da folha. */
  readonly primeiroDia: string;
  readonly inicioTransicao: string;
  readonly colunas: readonly ColunaParaSugestao[];
}): SugestaoDaEscala[] {
  const r = e.escala.resumo;
  const lista: SugestaoDaEscala[] = [
    {
      id: "dias",
      rotulo: "Dias trabalhados",
      quantidade: String(r.diasTrabalhados),
      detalhe: r.cobreTudo
        ? "Pela escala publicada, sem férias e ausências"
        : `Só nos ${dias(r.diasPublicados)} com escala publicada`,
      centavos: null,
      coluna: null,
      memoria: "",
    },
  ];
  if (!VINCULOS_COM_DESCONTO_DE_FALTA.has(e.tipoVinculo)) return lista;

  const limite = limiteLegalSemanal(e.primeiroDia, e.inicioTransicao);
  const contrato = e.escala.jornadaSemanalHoras;
  const jornada =
    contrato && contrato > 0 ? Math.min(contrato, limite) : limite;
  const divisor = jornada * 5;
  const s = e.salario && e.salario > 0 ? e.salario : null;
  const hora = s
    ? `Hora normal: ${reaisNoTexto(s)} ÷ ${divisor} (${jornada} h por semana × 5).`
    : "";
  const valor = (horas: number, fator: number) =>
    s ? Math.round(((s * horas) / divisor) * fator) : null;
  const incluir = (
    id: Exclude<IdDaSugestao, "dias">,
    rotulo: string,
    quantidade: string,
    detalhe: string,
    centavos: number | null,
    conta: string,
  ) =>
    lista.push({
      id,
      rotulo,
      quantidade,
      detalhe:
        centavos === null
          ? `${detalhe} · sem salário no cadastro para calcular`
          : detalhe,
      centavos,
      coluna: centavos ? colunaDa(id, e.colunas) : null,
      memoria:
        centavos === null
          ? ""
          : `Sugerido pela escala publicada. ${conta} = ${reaisNoTexto(centavos)}. ${id === "dsr_noturno" ? "" : `${hora} `}Confira com as horas reais e com a contabilidade.`,
    });

  const feriados = r.feriadosTrabalhados;
  if (feriados.length > 0 && !e.escala.plantao12x36) {
    const minutos = feriados.reduce((n, f) => n + f.minutos, 0);
    const quais = emLista(feriados.map((f) => diaMes(f.dia)));
    incluir(
      "feriado",
      "Feriado trabalhado",
      dias(feriados.length),
      `${quais} · em dobro, se não houver folga em outro dia`,
      valor(minutos / 60, 2),
      `Feriado trabalhado em ${quais}: ${horasNoTexto(minutos)} em dobro`,
    );
  }

  if (r.minutosNoturnos > 0) {
    // Em centésimos de hora, como aparece na conta.
    const horas = Math.round((r.minutosNoturnos / 52.5) * 100) / 100;
    const noturno = valor(horas, 0.2);
    const relogio = horasNoTexto(r.minutosNoturnos);
    const noTexto = String(horas.toFixed(2)).replace(".", ",");
    incluir(
      "noturno",
      "Adicional noturno",
      relogio,
      `Entre 22h e 5h · ${noTexto} horas de 52 min 30 s a 20 %`,
      noturno,
      `Adicional noturno: ${relogio} entre 22h e 5h, ou ${noTexto} horas de 52 min 30 s, a 20 % da hora`,
    );
    if (noturno && !e.escala.plantao12x36 && r.diasUteis > 0) {
      const conta = `${reaisNoTexto(noturno)} ÷ ${r.diasUteis} dias úteis × ${r.diasDeRepouso} domingos e feriados`;
      const dsr = Math.round((noturno / r.diasUteis) * r.diasDeRepouso);
      incluir(
        "dsr_noturno",
        "DSR sobre o noturno",
        dias(r.diasDeRepouso),
        conta,
        dsr,
        `Descanso sobre o adicional noturno: ${conta}`,
      );
    }
  }

  if (r.minutosSobreaviso > 0) {
    const relogio = horasNoTexto(r.minutosSobreaviso);
    incluir(
      "sobreaviso",
      "Sobreaviso",
      relogio,
      "A 1/3 da hora normal",
      valor(r.minutosSobreaviso / 60, 1 / 3),
      `Sobreaviso: ${relogio} a 1/3 da hora`,
    );
  }
  return lista;
}
