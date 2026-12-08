import type { TipoVinculo } from "@prisma/client";
import {
  somarDias,
  somarMeses,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import { anteciparParaDiaUtil, montarDia } from "./regras-datas";

/**
 * T234 — prazos trabalhistas do time (D9, regra própria aprovada), puros.
 * Por vínculo ativo na empresa:
 *
 * - experiência (CLT): 45º e 90º dia, contando a admissão como o 1º;
 * - direito a férias: o fim de cada período aquisitivo (só os futuros: o
 *   passado some);
 * - prazo para conceder: o fim do período concessivo dos períodos com saldo
 *   (enquanto não passou);
 * - férias vencidas: prazo passado com saldo (na data do prazo);
 * - aviso de férias: 30 dias antes do início das férias aprovadas;
 * - fim do estágio: véspera de 2 anos da admissão (o limite da lei);
 * - exame periódico: todo ano, na data da admissão (não para PJ e
 *   freelancer, que não são empregados);
 * - reajuste: 12 meses depois da última mudança de salário registrada, ou
 *   da admissão (não para PJ e freelancer);
 * - 13º: 1ª parcela até 30/11 e 2ª até 20/12, antecipadas para o dia útil
 *   anterior, sem pessoa.
 *
 * Os períodos de férias vêm do cálculo que já existe (`periodosAquisitivos`).
 */

export const TIPOS_DE_PRAZO = [
  "experiencia_fim",
  "ferias_direito",
  "ferias_limite",
  "ferias_vencidas",
  "ferias_aviso_previo",
  "estagio_limite",
  "exame_periodico",
  "reajuste_12m",
  "decimo_terceiro",
] as const;

export type TipoDePrazo = (typeof TIPOS_DE_PRAZO)[number];

export type SituacaoDoPrazo = "aberta" | "vencida" | "adiada" | "resolvida";

export interface PeriodoParaPrazos {
  readonly fim: Dia;
  readonly prazoGozo: Dia;
  readonly direito: number;
  readonly disponiveis: number;
}

export interface VinculoParaPrazos {
  readonly colaboradorId: string;
  readonly tipo: TipoVinculo;
  readonly admissao: Dia;
  /** A vigência da última alteração salarial registrada (ou `null`). */
  readonly ultimaMudancaSalario: Dia | null;
  readonly periodos: readonly PeriodoParaPrazos[];
  /** O início de cada férias aprovada. */
  readonly feriasAprovadas: readonly Dia[];
}

export interface PrazoCalculado {
  readonly tipo: TipoDePrazo;
  readonly colaboradorId: string | null;
  readonly data: Dia;
  readonly titulo: string;
  readonly descricao: string;
}

export interface Janela {
  readonly de: Dia;
  readonly ate: Dia;
}

const SEM_VINCULO_DE_EMPREGO: readonly TipoVinculo[] = ["pj", "freelancer"];

function formatar(dia: Dia): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
}

const dentro = (j: Janela, d: Dia) => d >= j.de && d <= j.ate;

/** Os prazos de um vínculo ativo na janela. */
export function prazosDoVinculo(
  v: VinculoParaPrazos,
  janela: Janela,
  hoje: Dia,
  opcoes: { vencidasDeQualquerData?: boolean } = {},
): PrazoCalculado[] {
  const lista: PrazoCalculado[] = [];
  const add = (
    tipo: TipoDePrazo,
    data: Dia,
    titulo: string,
    descricao: string,
  ) =>
    lista.push({
      tipo,
      colaboradorId: v.colaboradorId,
      data,
      titulo,
      descricao,
    });

  if (v.tipo === "clt") {
    const d45 = somarDias(v.admissao, 44);
    const d90 = somarDias(v.admissao, 89);
    if (dentro(janela, d45)) {
      add(
        "experiencia_fim",
        d45,
        "Experiência: 45 dias",
        "Fim da primeira etapa do contrato de experiência. Decida se prorroga ou efetiva.",
      );
    }
    if (dentro(janela, d90)) {
      add(
        "experiencia_fim",
        d90,
        "Experiência: 90 dias",
        "Último dia do contrato de experiência.",
      );
    }
  }

  for (const p of v.periodos) {
    if (p.direito <= 0) continue;
    if (p.fim >= hoje && dentro(janela, p.fim)) {
      add(
        "ferias_direito",
        p.fim,
        "Direito a férias",
        "Fecha o período aquisitivo: as férias deste período passam a poder ser marcadas.",
      );
    }
    if (
      p.disponiveis > 0 &&
      p.prazoGozo >= hoje &&
      dentro(janela, p.prazoGozo)
    ) {
      add(
        "ferias_limite",
        p.prazoGozo,
        "Prazo para conceder férias",
        `Último dia para começar as férias do período (${p.disponiveis} dias de saldo).`,
      );
    }
    if (
      p.disponiveis > 0 &&
      p.prazoGozo < hoje &&
      (opcoes.vencidasDeQualquerData || dentro(janela, p.prazoGozo))
    ) {
      add(
        "ferias_vencidas",
        p.prazoGozo,
        "Férias vencidas",
        `O prazo para conceder passou com ${p.disponiveis} dias de saldo. Marque as férias.`,
      );
    }
  }

  for (const inicio of v.feriasAprovadas) {
    const aviso = somarDias(inicio, -30);
    if (dentro(janela, aviso)) {
      add(
        "ferias_aviso_previo",
        aviso,
        "Aviso de férias",
        `Entregue o aviso: as férias começam em ${formatar(inicio)}.`,
      );
    }
  }

  if (v.tipo === "estagio") {
    const limite = somarDias(somarMeses(v.admissao, 24), -1);
    if (dentro(janela, limite)) {
      add(
        "estagio_limite",
        limite,
        "Fim do prazo do estágio",
        "O estágio completa 2 anos na empresa, o máximo permitido.",
      );
    }
  }

  if (!SEM_VINCULO_DE_EMPREGO.includes(v.tipo)) {
    const primeiro = Math.max(
      1,
      Number(janela.de.slice(0, 4)) - Number(v.admissao.slice(0, 4)),
    );
    for (let k = primeiro; ; k++) {
      const data = somarMeses(v.admissao, 12 * k);
      if (data > janela.ate) break;
      if (data >= janela.de) {
        add(
          "exame_periodico",
          data,
          "Exame periódico",
          "Data de referência do exame médico periódico (ASO) anual.",
        );
      }
    }
    const reajuste = somarMeses(v.ultimaMudancaSalario ?? v.admissao, 12);
    if (dentro(janela, reajuste)) {
      add(
        "reajuste_12m",
        reajuste,
        "Reajuste salarial",
        v.ultimaMudancaSalario
          ? "12 meses desde a última mudança de salário registrada."
          : "12 meses desde a admissão, sem mudança de salário registrada.",
      );
    }
  }

  return lista.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}

/** Os prazos da empresa (sem pessoa): as parcelas do 13º. */
export function prazosDaEmpresa(janela: Janela): PrazoCalculado[] {
  const lista: PrazoCalculado[] = [];
  for (
    let ano = Number(janela.de.slice(0, 4));
    ano <= Number(janela.ate.slice(0, 4));
    ano++
  ) {
    const primeira = anteciparParaDiaUtil(montarDia(ano, 11, 30));
    const segunda = anteciparParaDiaUtil(montarDia(ano, 12, 20));
    if (dentro(janela, primeira)) {
      lista.push({
        tipo: "decimo_terceiro",
        colaboradorId: null,
        data: primeira,
        titulo: "13º: 1ª parcela",
        descricao: "Pagamento da primeira parcela do 13º salário.",
      });
    }
    if (dentro(janela, segunda)) {
      lista.push({
        tipo: "decimo_terceiro",
        colaboradorId: null,
        data: segunda,
        titulo: "13º: 2ª parcela",
        descricao: "Pagamento da segunda parcela do 13º salário.",
      });
    }
  }
  return lista;
}

/** D12 — a chave do estado da pendência: `tipo|colaborador|data`. */
export function chaveDoPrazo(p: {
  tipo: string;
  colaboradorId: string | null;
  data: Dia;
}): string {
  return `${p.tipo}|${p.colaboradorId ?? ""}|${p.data}`;
}

export function lerChaveDoPrazo(chave: string): {
  tipo: string;
  colaboradorId: string | null;
  data: Dia;
} {
  const [tipo = "", colaboradorId = "", data = ""] = chave.split("|");
  return { tipo, colaboradorId: colaboradorId || null, data };
}

/**
 * A situação do prazo: resolvida; adiada enquanto a nova data não passou;
 * vencida quando a data (ou a do adiamento) é antes de hoje; senão, aberta.
 */
export function situacaoDoPrazo(
  data: Dia,
  estado: { resolvida: boolean; adiadoPara: Dia | null } | null,
  hoje: Dia,
): SituacaoDoPrazo {
  if (estado?.resolvida) return "resolvida";
  if (estado?.adiadoPara)
    return estado.adiadoPara >= hoje ? "adiada" : "vencida";
  return data < hoje ? "vencida" : "aberta";
}
