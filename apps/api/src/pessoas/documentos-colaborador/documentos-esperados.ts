import type {
  CategoriaDocumentoColaborador,
  FormatoDocumentoColaborador,
  GrupoDocumentoColaborador,
  RespostaTipoDocumento,
  TipoVinculo,
} from "@prisma/client";

/**
 * T217 — a lista de documentos esperados por tipo de vínculo (decisão da
 * proprietária de 2026-11-28, item 4): três grupos (exigidos por lei,
 * pedidos pela empresa e "se a pessoa tiver"), cada item obrigatório,
 * opcional ou "se aplicar". PJ, Estágio e Freelancer nunca cobram a Carteira
 * de Trabalho. Os tipos próprios da empresa entram no fim do grupo escolhido.
 *
 * Nada aqui bloqueia a admissão: a lista orienta o checklist e a pendência
 * do menu da edição.
 */

export type ExigenciaDoDocumento = "obrigatorio" | "opcional" | "se_aplicar";

/** Categorias que têm item de código (sem "outros" e "personalizado"). */
export type CategoriaDoCatalogo = Exclude<
  CategoriaDocumentoColaborador,
  "outros" | "personalizado"
>;

export const ROTULO_DA_CATEGORIA: Readonly<
  Record<CategoriaDocumentoColaborador, string>
> = {
  rg: "RG",
  cpf: "CPF",
  comprovante_endereco: "Comprovante de endereço",
  carteira_trabalho: "Carteira de Trabalho",
  certidoes: "Certidões",
  outros: "Outros",
  exame_admissional: "Exame admissional (ASO)",
  reservista: "Certificado de reservista",
  comprovante_escolaridade: "Comprovante de escolaridade",
  titulo_eleitor: "Título de eleitor",
  foto_3x4: "Foto 3x4",
  certidao_nascimento_filhos: "Certidão de nascimento dos filhos",
  vacinacao_filhos: "Carteira de vacinação dos filhos",
  declaracao_vale_transporte: "Declaração de vale-transporte",
  certidao_casamento: "Certidão de nascimento, casamento ou união estável",
  contrato_prestacao_servicos: "Contrato de prestação de serviços",
  cartao_cnpj: "Cartão CNPJ",
  contrato_social: "Contrato social ou certificado MEI",
  documento_responsavel: "Documento do responsável legal",
  comprovante_endereco_empresa: "Comprovante de endereço da empresa",
  certidoes_negativas: "Certidões negativas de débito",
  inscricao_municipal: "Inscrição municipal",
  termo_compromisso_estagio: "Termo de compromisso de estágio",
  comprovante_matricula: "Comprovante de matrícula",
  historico_escolar: "Histórico escolar",
  exame_medico: "Exame médico",
  personalizado: "Tipo da empresa",
  holerite: "Holerite",
  cnh: "CNH",
  diploma_certificado: "Diploma ou certificado",
  atestado_medico: "Atestado médico",
  quitacao_eleitoral: "Certidão de quitação eleitoral",
};

interface ItemDeCodigo {
  readonly categoria: CategoriaDoCatalogo;
  readonly grupo: GrupoDocumentoColaborador;
  readonly exigencia: ExigenciaDoDocumento;
  readonly dica?: string;
  readonly norma?: string;
  /** T217 (R1-05) — só o RH anexa (nunca pedido à pessoa pelo portal). */
  readonly soRh?: boolean;
}

const IDENTIDADE: ItemDeCodigo = {
  categoria: "rg",
  grupo: "lei",
  exigencia: "obrigatorio",
  dica: "RG ou CNH, frente e verso.",
  norma: "eSocial",
};
const CPF: ItemDeCodigo = {
  categoria: "cpf",
  grupo: "lei",
  exigencia: "obrigatorio",
  norma: "eSocial",
};

const LISTA_CLT: readonly ItemDeCodigo[] = [
  IDENTIDADE,
  CPF,
  {
    categoria: "carteira_trabalho",
    grupo: "lei",
    exigencia: "obrigatorio",
    dica: "Digital: a tela do aplicativo com os dados da pessoa.",
    norma: "CLT, art. 29",
  },
  // R1-05 (paridade): não é pedido à pessoa nem gera pendência; o RH anexa
  // quando receber o exame.
  {
    categoria: "exame_admissional",
    grupo: "lei",
    exigencia: "opcional",
    dica: "Não é pedido à pessoa: o RH anexa quando receber da clínica.",
    norma: "NR-7",
    soRh: true,
  },
  {
    categoria: "reservista",
    grupo: "lei",
    exigencia: "se_aplicar",
    dica: "Homens de 18 a 45 anos.",
    norma: "Lei 4.375/1964",
  },
  {
    categoria: "comprovante_endereco",
    grupo: "empresa",
    exigencia: "obrigatorio",
    dica: "Emitido nos últimos 3 meses.",
  },
  // T247 (AJ-14) — pedidas pela empresa e obrigatórias (RH, 2026-12-11).
  {
    categoria: "certidao_casamento",
    grupo: "empresa",
    exigencia: "obrigatorio",
    dica: "De nascimento para quem é solteiro; de casamento ou união estável para quem é casado.",
  },
  {
    categoria: "quitacao_eleitoral",
    grupo: "empresa",
    exigencia: "obrigatorio",
    dica: "Emitida pela Justiça Eleitoral.",
  },
  {
    categoria: "comprovante_escolaridade",
    grupo: "empresa",
    exigencia: "opcional",
  },
  { categoria: "titulo_eleitor", grupo: "empresa", exigencia: "opcional" },
  { categoria: "foto_3x4", grupo: "empresa", exigencia: "opcional" },
  {
    categoria: "certidao_nascimento_filhos",
    grupo: "se_tiver",
    exigencia: "se_aplicar",
    dica: "Filhos menores de 14 anos (salário-família).",
  },
  {
    categoria: "vacinacao_filhos",
    grupo: "se_tiver",
    exigencia: "se_aplicar",
    dica: "Filhos menores de 7 anos.",
  },
  {
    categoria: "declaracao_vale_transporte",
    grupo: "se_tiver",
    exigencia: "se_aplicar",
    dica: "Quando a pessoa usa transporte público.",
  },
];

const LISTA_APRENDIZ: readonly ItemDeCodigo[] = [
  ...LISTA_CLT.filter((i) => i.grupo === "lei"),
  {
    categoria: "comprovante_matricula",
    grupo: "lei",
    exigencia: "se_aplicar",
    dica: "Enquanto não concluir o ensino médio.",
    norma: "CLT, art. 428",
  },
  ...LISTA_CLT.filter((i) => i.grupo !== "lei"),
];

/**
 * PJ (R2-05): os necessários para o contrato vêm no 1º grupo ("lei", que a
 * tela chama de "Necessários para o contrato" no PJ); o resto é pedido pela
 * empresa.
 */
const LISTA_PJ: readonly ItemDeCodigo[] = [
  {
    categoria: "contrato_prestacao_servicos",
    grupo: "lei",
    exigencia: "obrigatorio",
  },
  { categoria: "cartao_cnpj", grupo: "lei", exigencia: "obrigatorio" },
  { categoria: "contrato_social", grupo: "lei", exigencia: "obrigatorio" },
  {
    categoria: "documento_responsavel",
    grupo: "lei",
    exigencia: "obrigatorio",
    dica: "Documento com foto de quem assina pela empresa.",
  },
  {
    categoria: "comprovante_endereco_empresa",
    grupo: "empresa",
    exigencia: "obrigatorio",
  },
  {
    categoria: "certidoes_negativas",
    grupo: "empresa",
    exigencia: "opcional",
  },
  {
    categoria: "inscricao_municipal",
    grupo: "empresa",
    exigencia: "opcional",
  },
];

const LISTA_ESTAGIO: readonly ItemDeCodigo[] = [
  {
    categoria: "termo_compromisso_estagio",
    grupo: "lei",
    exigencia: "obrigatorio",
    dica: "Assinado pela pessoa, pela empresa e pela instituição de ensino.",
    norma: "Lei 11.788/2008",
  },
  {
    categoria: "comprovante_matricula",
    grupo: "lei",
    exigencia: "obrigatorio",
    norma: "Lei 11.788/2008",
  },
  IDENTIDADE,
  CPF,
  {
    categoria: "comprovante_endereco",
    grupo: "empresa",
    exigencia: "opcional",
    dica: "Emitido nos últimos 3 meses.",
  },
  { categoria: "historico_escolar", grupo: "empresa", exigencia: "opcional" },
  {
    categoria: "exame_medico",
    grupo: "empresa",
    exigencia: "opcional",
    dica: "Pedido pela empresa; a lei do estágio não exige.",
  },
];

/** Freelancer: prestação de serviço sem Carteira de Trabalho. */
const LISTA_AUTONOMO: readonly ItemDeCodigo[] = [
  IDENTIDADE,
  CPF,
  {
    categoria: "contrato_prestacao_servicos",
    grupo: "empresa",
    exigencia: "obrigatorio",
  },
  {
    categoria: "comprovante_endereco",
    grupo: "empresa",
    exigencia: "obrigatorio",
    dica: "Emitido nos últimos 3 meses.",
  },
];

export type PerfilDaLista = "clt" | "aprendiz" | "pj" | "estagio" | "autonomo";

const PERFIL_DO_VINCULO: Readonly<Record<TipoVinculo, PerfilDaLista>> = {
  clt: "clt",
  temporario: "clt",
  outro_controlado: "clt",
  part_time: "clt",
  trainee: "clt",
  aprendiz: "aprendiz",
  pj: "pj",
  estagio: "estagio",
  freelancer: "autonomo",
};

const LISTAS: Readonly<Record<PerfilDaLista, readonly ItemDeCodigo[]>> = {
  clt: LISTA_CLT,
  aprendiz: LISTA_APRENDIZ,
  pj: LISTA_PJ,
  estagio: LISTA_ESTAGIO,
  autonomo: LISTA_AUTONOMO,
};

export function perfilDoVinculo(tipo: TipoVinculo | null): PerfilDaLista {
  return tipo ? PERFIL_DO_VINCULO[tipo] : "clt";
}

/** Toda categoria que aparece em alguma lista de código. */
export const CATEGORIAS_DO_CATALOGO: readonly CategoriaDoCatalogo[] = [
  ...new Set(Object.values(LISTAS).flatMap((l) => l.map((i) => i.categoria))),
];

/** O tipo próprio, como a lista precisa dele. */
export interface TipoPersonalizadoDaLista {
  readonly id: string;
  readonly nome: string;
  readonly orientacao: string | null;
  readonly grupo: GrupoDocumentoColaborador;
  readonly vinculos: readonly TipoVinculo[];
  readonly obrigatorio: boolean;
  readonly arquivadoEm: Date | null;
  /** T217 (R1-06) — opções de envio (ausentes: arquivo, padrão do sistema). */
  readonly resposta?: RespostaTipoDocumento;
  readonly formatos?: readonly FormatoDocumentoColaborador[];
  readonly frenteVerso?: boolean;
  readonly modeloChave?: string | null;
}

export interface DocumentoEsperado {
  /** `categoria`, ou `personalizado:<id>` para o tipo próprio. */
  readonly chave: string;
  readonly categoria: CategoriaDocumentoColaborador;
  readonly tipoPersonalizadoId: string | null;
  readonly rotulo: string;
  readonly grupo: GrupoDocumentoColaborador;
  readonly exigencia: ExigenciaDoDocumento;
  readonly dica: string | null;
  readonly norma: string | null;
  /** T217 (R1-05) — só o RH anexa; não vai ao portal. */
  readonly soRh: boolean;
  /**
   * T217 (R1-06) — como responder: "arquivo" (formatos aceitos; `null` =
   * todos os do sistema) ou "texto"; frente e verso; se há modelo.
   */
  readonly resposta: RespostaTipoDocumento;
  readonly formatos: readonly FormatoDocumentoColaborador[] | null;
  readonly frenteVerso: boolean;
  readonly temModelo: boolean;
}

const ORDEM_DO_GRUPO: Readonly<Record<GrupoDocumentoColaborador, number>> = {
  lei: 0,
  empresa: 1,
  se_tiver: 2,
};

export const chaveDoTipoPersonalizado = (id: string) => `personalizado:${id}`;

/** A lista do vínculo, com os tipos próprios ativos que entram nele. */
export function documentosEsperados(
  tipo: TipoVinculo | null,
  personalizados: readonly TipoPersonalizadoDaLista[],
): DocumentoEsperado[] {
  const deCodigo: DocumentoEsperado[] = LISTAS[perfilDoVinculo(tipo)].map(
    (i) => ({
      chave: i.categoria,
      categoria: i.categoria,
      tipoPersonalizadoId: null,
      rotulo: ROTULO_DA_CATEGORIA[i.categoria],
      grupo: i.grupo,
      exigencia: i.exigencia,
      dica: i.dica ?? null,
      norma: i.norma ?? null,
      soRh: i.soRh ?? false,
      resposta: "arquivo" as const,
      formatos: null,
      frenteVerso: false,
      temModelo: false,
    }),
  );
  const vinculo = tipo ?? "clt";
  const proprios: DocumentoEsperado[] = personalizados
    .filter((t) => t.arquivadoEm === null && t.vinculos.includes(vinculo))
    .map((t) => ({
      chave: chaveDoTipoPersonalizado(t.id),
      categoria: "personalizado",
      tipoPersonalizadoId: t.id,
      rotulo: t.nome,
      grupo: t.grupo,
      exigencia:
        t.grupo === "se_tiver"
          ? "se_aplicar"
          : t.obrigatorio
            ? "obrigatorio"
            : "opcional",
      dica: t.orientacao,
      norma: null,
      soRh: false,
      resposta: t.resposta ?? "arquivo",
      formatos: t.formatos ? [...t.formatos] : null,
      frenteVerso: t.frenteVerso ?? false,
      temModelo: Boolean(t.modeloChave),
    }));
  // Ordem estável: por grupo; dentro dele, os de código antes dos próprios.
  return [...deCodigo, ...proprios]
    .map((item, indice) => ({ item, indice }))
    .sort(
      (a, b) =>
        ORDEM_DO_GRUPO[a.item.grupo] - ORDEM_DO_GRUPO[b.item.grupo] ||
        a.indice - b.indice,
    )
    .map(({ item }) => item);
}
