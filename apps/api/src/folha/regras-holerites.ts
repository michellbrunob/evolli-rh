/**
 * T258 (entrega 7) — regras puras dos holerites: a leitura que o navegador
 * manda junto do PDF (listas fechadas, sem CPF inteiro), a diferença para a
 * folha e os nomes de arquivo.
 */
import type { TipoHolerite } from "@prisma/client";

export const TIPOS_DE_HOLERITE: readonly TipoHolerite[] = [
  "mensal",
  "adiantamento",
  "decimo_primeira",
  "decimo_segunda",
  "ferias",
  "plr",
];

/** Cada PDF de pessoa cabe no limite dos documentos da ficha (10 MB). */
export const HOLERITE_LIMITE_BYTES = 10 * 1024 * 1024;
export const ARQUIVOS_POR_ENVIO = 500;
export const ITENS_POR_PEDIDO = 500;
export const PUBLICACOES_POR_PEDIDO = 50;
/** Até 5 centavos não é diferença (arredondamento da contabilidade). */
export const TOLERANCIA_CENTAVOS = 5;

export const VIAS = ["cpf", "matricula", "nome", "rh"] as const;
export type ViaDaLeitura = (typeof VIAS)[number];

export const MOTIVOS_SEM_DONO = [
  "listagem",
  "sem_texto",
  "cpf_repetido_no_cadastro",
  "cpf_fora_da_empresa",
  "matricula_em_conflito",
  "sem_cpf",
  "varias_pessoas_na_pagina",
] as const;
export type MotivoSemDono = (typeof MOTIVOS_SEM_DONO)[number];

export const AVISOS_DA_LEITURA = [
  "outra_competencia",
  "outro_cnpj",
  "outra_filial",
  "outro_tipo",
  "continuacao_provavel",
  "recorte_da_pagina",
  "identificado_pelo_nome",
  "identificado_pela_matricula",
  "pessoa_em_dois_grupos",
  "pagina_juntada",
  "totais_ilegiveis",
] as const;
export type AvisoDaLeitura = (typeof AVISOS_DA_LEITURA)[number];

export interface LeituraDoHolerite {
  readonly via: ViaDaLeitura | null;
  readonly motivoSemDono: MotivoSemDono | null;
  readonly avisos: readonly AvisoDaLeitura[];
  /** "AAAA-MM" lida no PDF. */
  readonly competencia: string | null;
  readonly tipoLido: TipoHolerite | null;
  readonly proventos: number | null;
  readonly descontos: number | null;
  readonly liquido: number | null;
  /** `***.456.789-**`, para achar o dono de uma página. */
  readonly cpfMascarado: string | null;
  readonly sugestoes: readonly string[];
}

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const centavos = (v: unknown): number | null | undefined =>
  v === null || v === undefined
    ? null
    : typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= 99_999_999
      ? v
      : undefined;

const daLista = <T extends string>(
  lista: readonly T[],
  v: unknown,
): T | null | undefined =>
  v === null || v === undefined
    ? null
    : lista.includes(v as T)
      ? (v as T)
      : undefined;

/** A leitura conferida campo a campo, ou `null` se algo foge da forma. */
export function leituraValida(bruta: unknown): LeituraDoHolerite | null {
  if (typeof bruta !== "object" || bruta === null || Array.isArray(bruta))
    return null;
  const b = bruta as Record<string, unknown>;
  const via = daLista(VIAS, b.via);
  const motivoSemDono = daLista(MOTIVOS_SEM_DONO, b.motivoSemDono);
  const tipoLido = daLista(TIPOS_DE_HOLERITE, b.tipoLido);
  const proventos = centavos(b.proventos);
  const descontos = centavos(b.descontos);
  const liquido = centavos(b.liquido);
  const avisos = b.avisos ?? [];
  const sugestoes = b.sugestoes ?? [];
  const competencia = b.competencia ?? null;
  const cpfMascarado = b.cpfMascarado ?? null;
  if (
    via === undefined ||
    motivoSemDono === undefined ||
    tipoLido === undefined ||
    proventos === undefined ||
    descontos === undefined ||
    liquido === undefined ||
    !Array.isArray(avisos) ||
    !avisos.every((a) => AVISOS_DA_LEITURA.includes(a as AvisoDaLeitura)) ||
    !Array.isArray(sugestoes) ||
    sugestoes.length > 5 ||
    !sugestoes.every((s) => typeof s === "string" && UUID_V4.test(s)) ||
    (competencia !== null &&
      (typeof competencia !== "string" ||
        !/^20\d{2}-(0[1-9]|1[0-2])$/.test(competencia))) ||
    (cpfMascarado !== null &&
      (typeof cpfMascarado !== "string" ||
        !/^\*{3}\.\d{3}\.\d{3}-\*{2}$/.test(cpfMascarado)))
  ) {
    return null;
  }
  return {
    via,
    motivoSemDono,
    avisos: [...new Set(avisos as AvisoDaLeitura[])],
    competencia: competencia as string | null,
    tipoLido,
    proventos,
    descontos,
    liquido,
    cpfMascarado: cpfMascarado as string | null,
    sugestoes: [...new Set(sugestoes as string[])],
  };
}

export interface TotaisComparados {
  readonly proventos: number | null;
  readonly descontos: number | null;
  readonly liquido: number | null;
}

/**
 * Proventos, descontos ou líquido do PDF diferem dos da folha? Só o mensal
 * se compara; sem um dos dois valores, aquele total não diz nada.
 */
export function diferencaParaAFolha(
  tipo: TipoHolerite,
  lido: TotaisComparados,
  daFolha: TotaisComparados | null,
): boolean {
  if (tipo !== "mensal" || daFolha === null) return false;
  return (["proventos", "descontos", "liquido"] as const).some((k) => {
    const a = lido[k];
    const b = daFolha[k];
    return a !== null && b !== null && Math.abs(a - b) > TOLERANCIA_CENTAVOS;
  });
}

/** Página com mais de uma pessoa: nunca pode ser ligada a uma só. */
export const PAGINA_DE_VARIAS_PESSOAS: ReadonlySet<MotivoSemDono | null> =
  new Set<MotivoSemDono | null>(["listagem", "varias_pessoas_na_pagina"]);

/** PJ não recebe holerite (emite nota); os demais vínculos recebem. */
export const recebeHolerite = (tipoVinculo: string): boolean =>
  tipoVinculo !== "pj";

const ARQUIVO_DO_TIPO: Readonly<Record<TipoHolerite, string>> = {
  mensal: "holerite",
  adiantamento: "adiantamento",
  decimo_primeira: "13-primeira-parcela",
  decimo_segunda: "13-segunda-parcela",
  ferias: "ferias",
  plr: "plr",
};

/** `holerite-AAAA-MM.pdf`: sem nome de pessoa no cabeçalho do download. */
export const nomeDoArquivoDeHolerite = (
  tipo: TipoHolerite,
  competencia: string,
): string => `${ARQUIVO_DO_TIPO[tipo]}-${competencia}.pdf`;

export const chaveDoHolerite = (
  empresaId: string,
  envioId: string,
  holeriteId: string,
): string => `v1/empresas/${empresaId}/holerites/${envioId}/${holeriteId}`;

/** É um PDF de verdade? (`%PDF-` no começo, como a ficha confere.) */
export const pareceUmPdf = (bytes: Buffer): boolean =>
  bytes.length > 4 && bytes.subarray(0, 1024).includes("%PDF-");
