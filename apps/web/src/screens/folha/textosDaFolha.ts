/**
 * T258 — os textos fixos da Folha de Pagamento (rótulos, conferência,
 * recusas). Textos próprios do Evolli.
 */
import type {
  CodigoDeInconsistencia,
  ErroDaFolha,
  MotivoForaDaFolha,
  NaturezaDaRubrica,
  OrigemDoLancamento,
  ResponsavelDaFolha,
  SituacaoDaFolha,
  TipoDeEventoDaFolha,
} from "../../api/folhaClient";
import type { StatusVariant } from "../../components";

export const FOLHA_TITULO_ID = "folha-titulo";

export const SITUACAO_DA_FOLHA: Readonly<
  Record<
    SituacaoDaFolha,
    { readonly rotulo: string; readonly tom: StatusVariant }
  >
> = {
  aberta: { rotulo: "Em preparação", tom: "info" },
  em_conferencia: { rotulo: "Em conferência", tom: "warning" },
  fechada: { rotulo: "Fechada", tom: "success" },
};

export const NATUREZA_DA_RUBRICA: Readonly<Record<NaturezaDaRubrica, string>> =
  {
    provento: "Provento",
    desconto: "Desconto",
    informativa: "Informativa",
  };

export const ORIGEM_DO_LANCAMENTO: Readonly<
  Record<OrigemDoLancamento, string>
> = {
  cadastro: "Cadastro",
  beneficio: "Benefícios",
  manual: "Lançado à mão",
  contabilidade: "Informado pela contabilidade",
  calculo: "Calculado pelo Evolli (conferência)",
  ausencia: "Férias e ausências",
};

export const RESPONSAVEL_DA_FOLHA: Readonly<
  Record<
    ResponsavelDaFolha,
    { readonly rotulo: string; readonly texto: string }
  >
> = {
  equipe_interna: {
    rotulo: "Equipe interna",
    texto: "RH ou DP da própria empresa",
  },
  escritorio_externo: {
    rotulo: "Escritório de contabilidade",
    texto: "Escritório externo",
  },
  software: {
    rotulo: "Outro sistema de folha",
    texto: "Sistema próprio de folha",
  },
};

export const EVENTO_DA_FOLHA: Readonly<Record<TipoDeEventoDaFolha, string>> = {
  aberta: "Folha aberta",
  sincronizada: "Atualizada com o cadastro",
  pessoas_incluidas: "Pessoas incluídas",
  pessoa_removida: "Pessoa tirada da competência",
  enviada_para_conferencia: "Enviada para conferência",
  devolvida_para_ajustes: "Devolvida para ajustes",
  fechada: "Folha fechada no Evolli",
  reaberta: "Folha reaberta",
};

export const MOTIVO_FORA_DA_FOLHA: Readonly<Record<MotivoForaDaFolha, string>> =
  {
    admissao_depois: "Admissão depois do mês",
    desligado_antes: "Desligado antes do mês",
    sem_admissao: "Sem data de admissão",
    removida: "Tirada desta competência",
    nao_incluida: "Ainda não incluída",
  };

export const INTEGRACOES_DA_FOLHA: Readonly<
  Record<
    "ponto" | "esocial" | "contabilidade",
    { readonly rotulo: string; readonly texto: string }
  >
> = {
  ponto: {
    rotulo: "Ponto e banco de horas",
    texto:
      "Horas extras, atrasos e banco de horas ainda não entram na folha. As faltas sem justificativa vêm de Férias e ausências. A forma de integração com o sistema de ponto aguarda decisão.",
  },
  esocial: {
    rotulo: "eSocial",
    texto:
      "O Evolli não transmite nada ao governo. Quem envia os eventos ao eSocial aguarda decisão.",
  },
  contabilidade: {
    rotulo: "Contabilidade",
    texto:
      "A troca de arquivos com a contabilidade aguarda decisão. Por enquanto, use Exportar › Resumo para a contabilidade e envie pelo canal de sempre.",
  },
};

export interface TextoDaConferencia {
  readonly titulo: string;
  readonly texto: string;
}

export const CONFERENCIA: Readonly<
  Record<CodigoDeInconsistencia, TextoDaConferencia>
> = {
  sem_salario_base: {
    titulo: "Sem salário base",
    texto:
      "Não há salário na linha do tempo salarial para o mês. Registre a remuneração na ficha ou lance o salário à mão.",
  },
  liquido_negativo: {
    titulo: "Líquido negativo",
    texto: "Os descontos passam dos proventos. Revise os lançamentos.",
  },
  liquido_zerado: {
    titulo: "Líquido zerado",
    texto: "A pessoa não recebe nada no mês. Confirme se está certo.",
  },
  editado_manualmente: {
    titulo: "Valor ajustado à mão",
    texto:
      "Um valor do cadastro, de Benefícios ou de Férias e ausências foi ajustado. A atualização com o cadastro não o substitui.",
  },
  admitido_no_mes: {
    titulo: "Admitido no mês",
    texto:
      "O salário entra proporcional aos dias desde a admissão (mês de 30 dias). Confira com a contabilidade.",
  },
  desligado_no_mes: {
    titulo: "Desligado no mês",
    texto:
      "Verbas rescisórias não são calculadas no Evolli. Confira com quem faz a folha.",
  },
  alteracao_salarial_no_mes: {
    titulo: "Salário mudou no mês",
    texto:
      "Vale o salário vigente no fim do mês. Confira se há diferença a pagar.",
  },
  ferias_no_mes: {
    titulo: "Férias no mês",
    texto:
      "As férias aparecem como ocorrência, sem valor: a regra de férias na folha aguarda decisão.",
  },
  ausencia_no_mes: {
    titulo: "Ausência no mês",
    texto:
      "Licenças, afastamentos e faltas justificadas aparecem como ocorrência, sem desconto automático.",
  },
  faltas_desatualizadas: {
    titulo: "Faltas mudaram depois da folha",
    texto:
      "O desconto de faltas e do descanso (DSR) não bate com Férias e ausências. Use Mais ações › Atualizar com o cadastro na tela da folha.",
  },
  encargos_nao_informados: {
    titulo: "INSS ou IRRF não lançados",
    texto:
      "Use Calcular INSS e IRRF para a conferência ou lance o valor informado pela contabilidade.",
  },
  encargo_divergente: {
    titulo: "INSS ou IRRF diferente do cálculo",
    texto:
      "O valor lançado está mais de 5% longe do cálculo de conferência. O valor lançado não muda: confira com a contabilidade.",
  },
  calculo_desatualizado: {
    titulo: "Cálculo desatualizado",
    texto:
      "Os valores da pessoa mudaram depois do cálculo. Calcule de novo para atualizar o INSS e o IRRF.",
  },
  tabela_prevista: {
    titulo: "INSS pela tabela prevista",
    texto:
      "A tabela oficial do INSS deste ano ainda não saiu: o INSS e o IRRF são uma previsão. Quando ela entrar no Evolli, calcule de novo, ou lance o valor da contabilidade.",
  },
  ativo_fora_da_folha: {
    titulo: "Ativo fora da folha",
    texto: "Há pessoas ativas no mês que não estão nesta competência.",
  },
  fora_do_periodo: {
    titulo: "Contrato fora do mês",
    texto:
      "A admissão ou o desligamento deixa o mês fora do contrato. Confirme se a pessoa deve continuar nesta folha.",
  },
  cadastro_mudou: {
    titulo: "Cadastro mudou depois da folha",
    texto:
      "O salário ou os benefícios do cadastro não batem com a folha. Use Mais ações › Atualizar com o cadastro na tela da folha.",
  },
  salario_abaixo_do_minimo: {
    titulo: "Salário abaixo do mínimo",
    texto:
      "O salário do mês inteiro está abaixo do salário mínimo nacional. Confira a jornada e o cadastro.",
  },
};

/** A ordem de exibição: o que bloqueia primeiro. */
export const ORDEM_DA_CONFERENCIA: readonly CodigoDeInconsistencia[] = [
  "liquido_negativo",
  "sem_salario_base",
  "ativo_fora_da_folha",
  "encargos_nao_informados",
  "encargo_divergente",
  "calculo_desatualizado",
  "tabela_prevista",
  "cadastro_mudou",
  "faltas_desatualizadas",
  "fora_do_periodo",
  "salario_abaixo_do_minimo",
  "liquido_zerado",
  "editado_manualmente",
  "admitido_no_mes",
  "desligado_no_mes",
  "alteracao_salarial_no_mes",
  "ferias_no_mes",
  "ausencia_no_mes",
];

export const NIVEL_DA_CONFERENCIA: Readonly<
  Record<CodigoDeInconsistencia, "bloqueia" | "alerta">
> = {
  sem_salario_base: "bloqueia",
  liquido_negativo: "bloqueia",
  liquido_zerado: "alerta",
  editado_manualmente: "alerta",
  admitido_no_mes: "alerta",
  desligado_no_mes: "alerta",
  alteracao_salarial_no_mes: "alerta",
  ferias_no_mes: "alerta",
  ausencia_no_mes: "alerta",
  faltas_desatualizadas: "alerta",
  encargos_nao_informados: "alerta",
  encargo_divergente: "alerta",
  calculo_desatualizado: "alerta",
  tabela_prevista: "alerta",
  fora_do_periodo: "alerta",
  cadastro_mudou: "alerta",
  salario_abaixo_do_minimo: "alerta",
  ativo_fora_da_folha: "alerta",
};

const MENSAGEM_POR_CODIGO: Readonly<Record<string, string>> = {
  holerite_sem_arquivo:
    "O arquivo deste holerite não está mais guardado. Envie o PDF de novo.",
  holerite_grande: "O holerite de uma pessoa pode ter até 10 MB.",
  holerite_nao_e_pdf: "O arquivo não é um PDF.",
  holerite_ja_tem: "Esta pessoa já tem um holerite deste tipo em conferência.",
  holerite_reprovado: "O antivírus não aprovou este arquivo.",
  folha_mudou:
    "A folha mudou em outra aba ou por outra pessoa. Os dados foram recarregados: confira e repita.",
  folha_travada:
    "A folha não está em preparação: devolva para ajustes ou reabra antes de mudar.",
  situacao_invalida: "Essa ação não vale para a situação atual da folha.",
  fechamento_bloqueado:
    "Há pendências que impedem o fechamento. Resolva os itens marcados como bloqueio.",
  falta_ciencia: "Confirme que conferiu os alertas antes de fechar.",
  codigo_em_uso: "Já existe uma rubrica com esse código.",
  rubrica_do_sistema: "Rubricas do sistema não podem ser alteradas.",
  sugestao_mudou:
    "A escala, o salário ou as colunas mudaram. Os dados foram recarregados: confira a sugestão de novo.",
  rubrica_automatica:
    "Essa rubrica vem do cadastro, de Benefícios ou de Férias e ausências. Ajuste o lançamento que já existe.",
  ja_lancado: "Essa rubrica já tem valor para a pessoa. Ajuste o lançamento.",
  fora_da_competencia:
    "A pessoa não estava contratada nesta competência ou está sem data de admissão.",
  ja_na_folha: "A pessoa já está nesta folha.",
};

/** A mensagem de uma recusa da API (ou a genérica). */
export function mensagemDoErro(e: unknown, padrao: string): string {
  const erro = e as Partial<ErroDaFolha> | null;
  if (erro && typeof erro.codigo === "string") {
    const m = MENSAGEM_POR_CODIGO[erro.codigo];
    if (m) return m;
    if (erro.mensagem) return erro.mensagem;
  }
  if (erro && erro.status === 403) {
    return "Seu perfil não tem acesso a essa ação da folha.";
  }
  if (erro && erro.status === 404) {
    return "Não encontramos esse registro na empresa ativa.";
  }
  return padrao;
}

const MOTIVO_DO_CAMPO: Readonly<Record<string, string>> = {
  obrigatorio: "Preencha este campo.",
  invalido: "Valor inválido.",
  fora_do_limite: "Fora do limite permitido.",
  indisponivel: "Opção indisponível.",
  antes_do_fechamento: "O pagamento vem depois do fechamento.",
};

export function mensagemDoCampo(motivo: string | undefined): string | null {
  if (!motivo) return null;
  return MOTIVO_DO_CAMPO[motivo] ?? "Valor inválido.";
}

/**
 * "1.234,56" ou "1234,56" ou "1234.56" → "1234.56" (texto da API), ou `null`
 * quando não é valor com até duas casas.
 */
export function valorParaApi(texto: string): string | null {
  const t = texto.trim().replace(/^R\$\s*/, "");
  if (!t) return null;
  let normal: string;
  if (t.includes(",")) normal = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) normal = t.replace(/\./g, "");
  else normal = t;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(normal)) return null;
  const [inteiro = "0", fracao = ""] = normal.split(".");
  return `${String(Number(inteiro))}.${fracao.padEnd(2, "0")}`;
}

/** Centavos → "1234,56" (para preencher um campo). */
export function centavosParaCampo(centavos: number): string {
  const abs = Math.abs(Math.round(centavos));
  return `${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

export const LIMITES_DA_FOLHA = {
  justificativaMinima: 10,
  justificativaMaxima: 500,
  motivo: 200,
  descricao: 120,
  responsavelNome: 120,
  observacao: 500,
  nomeDaRubrica: 80,
} as const;

/** T258 (entrega 4) — o aviso depois de calcular INSS e IRRF. */
export function textoDoCalculo(r: {
  readonly calculados: number;
  readonly mantidos: number;
  readonly divergentes: number;
  readonly semTabela: boolean;
  readonly tabelaPrevista?: boolean;
  readonly mudaram?: number;
}): string {
  const previsao = "previsão: a tabela oficial do INSS ainda não saiu";
  if (r.mudaram === 0 && r.calculados > 0 && !r.semTabela && r.mantidos === 0)
    return r.tabelaPrevista
      ? `INSS e IRRF: nada mudou · ${previsao}`
      : "INSS e IRRF: já estavam certos. Nada mudou";
  const partes = [
    r.calculados === 1
      ? "1 valor calculado"
      : `${r.calculados} valores calculados`,
  ];
  if (r.mantidos > 0)
    partes.push(
      `${r.mantidos === 1 ? "1 valor lançado mantido" : `${r.mantidos} valores lançados mantidos`}${
        r.divergentes > 0
          ? ` (${r.divergentes === 1 ? "1 diferente" : `${r.divergentes} diferentes`} do cálculo)`
          : ""
      }`,
    );
  if (r.semTabela)
    partes.push(
      "sem tabela do INSS para o ano: INSS e IRRF de quem não tem o INSS lançado ficaram sem cálculo",
    );
  if (r.tabelaPrevista) partes.push(previsao);
  return `INSS e IRRF: ${partes.join(" · ")}`;
}

/** Linha da memória na tela: o “R$” não se separa do número na quebra. */
export function linhaDaMemoria(linha: string): string {
  return linha.replace(/R\$ (?=\d)/g, "R$\u00a0").replace(/(\d) %/g, "$1%");
}
