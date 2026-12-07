import { somarDias, type Dia } from "../pessoas/ausencias/calculo-ausencias";
import {
  anteciparParaDiaUtil,
  diaDaSemana,
  mesesEntre,
  montarDia,
  ultimoDiaUtilDoMes,
} from "./regras-datas";

/**
 * T234 — obrigações do DP, datas comemorativas de RH e a campanha de saúde
 * do mês (D10). Lista própria, em código, sem banco; textos curtos e
 * próprios. Os vencimentos que caem em dia sem expediente são antecipados
 * para o dia útil anterior (`anteciparParaDiaUtil`).
 */

export interface ObrigacaoDoDp {
  /** `codigo:AAAA-MM-DD` — estável para a tela. */
  readonly id: string;
  readonly data: Dia;
  readonly titulo: string;
  readonly descricao: string;
  readonly detalhes: readonly string[];
}

export interface DataComemorativa {
  readonly id: string;
  readonly data: Dia;
  readonly titulo: string;
  readonly descricao: string;
}

export interface CampanhaDoMes {
  readonly mes: number;
  readonly titulo: string;
}

interface Modelo {
  readonly codigo: string;
  readonly titulo: string;
  readonly descricao: string;
  readonly detalhes: readonly string[];
}

const MENSAIS_NO_DIA_20: readonly Modelo[] = [
  {
    codigo: "fgts_digital",
    titulo: "FGTS Digital",
    descricao: "Recolhimento do FGTS da folha do mês anterior.",
    detalhes: [
      "A guia sai no FGTS Digital a partir dos eventos da folha enviados ao eSocial.",
      "Confira admissões, desligamentos e afastamentos do mês antes de emitir.",
      "Vencido em dia sem expediente, o prazo volta para o dia útil anterior.",
    ],
  },
  {
    codigo: "darf_dctfweb",
    titulo: "DARF da DCTFWeb",
    descricao: "Pagamento da contribuição previdenciária e do IRRF da folha.",
    detalhes: [
      "O DARF é emitido na própria DCTFWeb depois que a declaração é gerada.",
      "Atraso gera multa e juros e pode travar a certidão da empresa.",
    ],
  },
  {
    codigo: "consignado_clt",
    titulo: "Repasse do consignado CLT",
    descricao:
      "Repasse das parcelas de crédito consignado descontadas em folha.",
    detalhes: [
      "Vale para quem tem empréstimo consignado com desconto no salário.",
      "Confira se cada parcela descontada na folha entrou no repasse.",
    ],
  },
];

const MENSAIS_NO_ULTIMO_DIA_UTIL: readonly Modelo[] = [
  {
    codigo: "dctfweb_transmissao",
    titulo: "Transmissão da DCTFWeb",
    descricao: "Envio da declaração com os débitos da folha do mês anterior.",
    detalhes: [
      "A DCTFWeb nasce dos eventos enviados ao eSocial e à EFD-Reinf.",
      "Feche e transmita depois de conferir os totais da folha.",
    ],
  },
  {
    codigo: "det_consulta",
    titulo: "Domicílio Eletrônico Trabalhista",
    descricao: "Consulta às mensagens da fiscalização do trabalho.",
    detalhes: [
      "Notificações não lidas no prazo contam como recebidas.",
      "Vale registrar quem consultou e o que foi encaminhado.",
    ],
  },
];

const ADIANTAMENTO_13_FERIAS: Modelo = {
  codigo: "adiantamento_13_ferias",
  titulo: "Adiantamento do 13º nas férias",
  descricao:
    "Último dia para o empregado pedir a 1ª parcela do 13º junto com as férias do ano.",
  detalhes: [
    "O pedido é do empregado, por escrito, e vale para as férias do ano corrente.",
    "Depois desta data, a empresa pode pagar a 1ª parcela só até 30 de novembro.",
  ],
};

const TRANSPARENCIA: Modelo = {
  codigo: "transparencia_salarial",
  titulo: "Relatório de transparência salarial",
  descricao: "Publicação do relatório semestral de igualdade salarial.",
  detalhes: [
    "Obrigatório para empresas com 100 ou mais empregados.",
    "O relatório é publicado em local visível ao time, como o site ou as redes da empresa.",
  ],
};

const DECIMO_1: Modelo = {
  codigo: "decimo_terceiro_1",
  titulo: "13º: 1ª parcela",
  descricao: "Pagamento da primeira parcela do 13º salário.",
  detalhes: [
    "Metade do salário do mês anterior, sem descontos.",
    "Quem já recebeu nas férias não recebe de novo.",
  ],
};

const DECIMO_2: Modelo = {
  codigo: "decimo_terceiro_2",
  titulo: "13º: 2ª parcela",
  descricao: "Pagamento da segunda parcela do 13º salário.",
  detalhes: [
    "Calculada sobre o salário de dezembro, com os descontos de INSS e IRRF.",
    "Médias de variáveis (horas extras, comissões) entram no cálculo.",
  ],
};

function item(m: Modelo, data: Dia): ObrigacaoDoDp {
  return {
    id: `${m.codigo}:${data}`,
    data,
    titulo: m.titulo,
    descricao: m.descricao,
    detalhes: m.detalhes,
  };
}

const ordenar = <T extends { data: Dia; id: string }>(lista: T[]): T[] =>
  lista.sort((a, b) =>
    a.data !== b.data ? (a.data < b.data ? -1 : 1) : a.id < b.id ? -1 : 1,
  );

/**
 * T234 — quem conta como empregado no limiar da transparência salarial:
 * os vínculos de emprego (CLT, aprendiz, tempo parcial e trainee). PJ,
 * freelancer, estágio, temporário (empregado da agência) e outros, não.
 */
const TIPOS_DE_EMPREGADO: ReadonlySet<string> = new Set([
  "clt",
  "aprendiz",
  "part_time",
  "trainee",
]);

export function contarEmpregados(
  pessoas: readonly { readonly tipo: string }[],
): number {
  return pessoas.filter((p) => TIPOS_DE_EMPREGADO.has(p.tipo)).length;
}

/** As obrigações do DP que vencem em `[de, ate]`. */
export function obrigacoesDoDpEntre(
  de: Dia,
  ate: Dia,
  empresa: { empregados: number },
): ObrigacaoDoDp[] {
  const lista: ObrigacaoDoDp[] = [];
  const add = (m: Modelo, data: Dia) => {
    if (data >= de && data <= ate) lista.push(item(m, data));
  };
  // Um mês a mais de cada lado: a antecipação pode trazer o vencimento do
  // mês seguinte para dentro da janela (ex.: dia 1º num domingo).
  const meses = mesesEntre(somarDias(de, -31), somarDias(ate, 31));
  for (const { ano, mes } of meses) {
    const dia20 = anteciparParaDiaUtil(montarDia(ano, mes, 20));
    for (const m of MENSAIS_NO_DIA_20) add(m, dia20);
    const ultimoUtil = ultimoDiaUtilDoMes(ano, mes);
    for (const m of MENSAIS_NO_ULTIMO_DIA_UTIL) add(m, ultimoUtil);
    if (mes === 1) add(ADIANTAMENTO_13_FERIAS, ultimoUtil);
    if ((mes === 3 || mes === 9) && empresa.empregados >= 100) {
      add(TRANSPARENCIA, ultimoUtil);
    }
    if (mes === 11) add(DECIMO_1, anteciparParaDiaUtil(montarDia(ano, 11, 30)));
    if (mes === 12) add(DECIMO_2, anteciparParaDiaUtil(montarDia(ano, 12, 20)));
  }
  return ordenar(lista);
}

/** O n-ésimo domingo do mês (Dia das Mães, Dia dos Pais). */
function domingoDoMes(ano: number, mes: number, n: number): Dia {
  const primeiro = montarDia(ano, mes, 1);
  const ate = (7 - diaDaSemana(primeiro)) % 7;
  return somarDias(primeiro, ate + 7 * (n - 1));
}

const FIXAS: readonly (readonly [string, string, string, string])[] = [
  [
    "03-08",
    "mulher",
    "Dia Internacional da Mulher",
    "Boa data para falar de equidade e reconhecimento.",
  ],
  [
    "04-28",
    "seguranca_trabalho",
    "Dia Mundial da Segurança e Saúde no Trabalho",
    "Lembra a prevenção de acidentes e doenças do trabalho.",
  ],
  [
    "06-03",
    "profissional_rh",
    "Dia do Profissional de RH",
    "Um dia para a própria equipe de pessoas.",
  ],
  [
    "09-21",
    "luta_pcd",
    "Dia Nacional de Luta da Pessoa com Deficiência",
    "Pauta de inclusão e acessibilidade no time.",
  ],
  [
    "10-10",
    "saude_mental",
    "Dia Mundial da Saúde Mental",
    "Espaço para cuidado e escuta no trabalho.",
  ],
  [
    "12-03",
    "pcd_internacional",
    "Dia Internacional da Pessoa com Deficiência",
    "Data para rever a inclusão no dia a dia.",
  ],
];

/** As datas comemorativas de RH em `[de, ate]`. */
export function datasComemorativasEntre(de: Dia, ate: Dia): DataComemorativa[] {
  const lista: DataComemorativa[] = [];
  const add = (
    codigo: string,
    data: Dia,
    titulo: string,
    descricao: string,
  ) => {
    if (data >= de && data <= ate) {
      lista.push({ id: `${codigo}:${data}`, data, titulo, descricao });
    }
  };
  for (
    let ano = Number(de.slice(0, 4));
    ano <= Number(ate.slice(0, 4));
    ano++
  ) {
    for (const [md, codigo, titulo, descricao] of FIXAS) {
      add(codigo, `${ano}-${md}`, titulo, descricao);
    }
    add(
      "dia_das_maes",
      domingoDoMes(ano, 5, 2),
      "Dia das Mães",
      "Segundo domingo de maio.",
    );
    add(
      "dia_dos_pais",
      domingoDoMes(ano, 8, 2),
      "Dia dos Pais",
      "Segundo domingo de agosto.",
    );
  }
  return ordenar(lista);
}

const CAMPANHAS: Readonly<Record<number, string>> = {
  1: "Janeiro Branco · saúde mental",
  2: "Fevereiro Roxo e Laranja · doenças crônicas e leucemia",
  3: "Março Lilás · prevenção do câncer do colo do útero",
  4: "Abril Verde · segurança e saúde no trabalho",
  5: "Maio Amarelo · segurança no trânsito",
  6: "Junho Vermelho · doação de sangue",
  7: "Julho Amarelo · hepatites virais",
  8: "Agosto Lilás · enfrentamento da violência contra a mulher",
  9: "Setembro Amarelo · prevenção do suicídio",
  10: "Outubro Rosa · prevenção do câncer de mama",
  11: "Novembro Azul · saúde do homem",
  12: "Dezembro Vermelho · prevenção do HIV",
};

/** A campanha de saúde de cada mês que a janela toca, em ordem. */
export function campanhasEntre(de: Dia, ate: Dia): CampanhaDoMes[] {
  return mesesEntre(de, ate).map(({ mes }) => ({
    mes,
    titulo: CAMPANHAS[mes]!,
  }));
}
