import type {
  FormatoDocumentoColaborador,
  LadoDocumento,
  RespostaTipoDocumento,
} from "@prisma/client";

/**
 * T217 (R1-06) — regras do envio para um tipo próprio da empresa, conforme
 * as opções dele:
 *
 * - **Resposta:** o tipo "arquivo" recebe arquivo; o tipo "texto" recebe um
 *   valor curto (até 200 caracteres, sem caractere de controle), sem
 *   arquivo.
 * - **Formatos:** o arquivo precisa estar num dos formatos marcados no tipo
 *   (a conferência do conteúdo continua a mesma de todos os documentos).
 * - **Frente e verso:** o tipo que pede os dois lados recebe um documento
 *   por lado (`frente` ou `verso`); nos demais, o lado não é aceito.
 * - **Modelo:** o arquivo-modelo do tipo é PDF, DOC ou DOCX.
 */

export const VALOR_TEXTO_MAXIMO = 200;

export const FORMATOS_DO_MODELO: readonly FormatoDocumentoColaborador[] = [
  "pdf",
  "doc",
  "docx",
];

const LADOS: readonly LadoDocumento[] = ["frente", "verso"];

export type MotivoDaRespostaRecusada =
  | "documento_tipo_pede_texto"
  | "documento_tipo_pede_arquivo"
  | "documento_formato_nao_aceito_no_tipo"
  | "documento_lado_obrigatorio"
  | "documento_lado_invalido"
  | "documento_valor_obrigatorio"
  | "documento_valor_invalido"
  | "documento_modelo_formato_invalido";

export class RespostaRecusada extends Error {
  constructor(readonly codigo: MotivoDaRespostaRecusada) {
    super(codigo);
    this.name = "RespostaRecusada";
  }
}

export interface OpcoesDoTipo {
  readonly resposta: RespostaTipoDocumento;
  readonly formatos: readonly FormatoDocumentoColaborador[];
  readonly frenteVerso: boolean;
}

// eslint-disable-next-line no-control-regex
const CONTROLE = /[\u0000-\u001f\u007f]/;

/** O arquivo enviado para um tipo próprio: só no tipo "arquivo", no formato marcado. */
export function conferirArquivoParaOTipo(
  tipo: OpcoesDoTipo,
  formato: FormatoDocumentoColaborador,
): void {
  if (tipo.resposta !== "arquivo") {
    throw new RespostaRecusada("documento_tipo_pede_texto");
  }
  if (!tipo.formatos.includes(formato)) {
    throw new RespostaRecusada("documento_formato_nao_aceito_no_tipo");
  }
}

/**
 * O lado do documento: obrigatório (frente ou verso) no tipo que pede os
 * dois lados; fora dele (e fora do tipo próprio), não pode vir.
 */
export function conferirLado(
  bruto: string | undefined,
  frenteVerso: boolean,
): LadoDocumento | null {
  const lado = (bruto ?? "").trim();
  if (!frenteVerso) {
    if (lado !== "") throw new RespostaRecusada("documento_lado_invalido");
    return null;
  }
  if (lado === "") throw new RespostaRecusada("documento_lado_obrigatorio");
  if (!LADOS.includes(lado as LadoDocumento)) {
    throw new RespostaRecusada("documento_lado_invalido");
  }
  return lado as LadoDocumento;
}

/** O valor de um tipo "texto": aparado, de 1 a 200 caracteres, sem controle. */
export function conferirValorTexto(tipo: OpcoesDoTipo, bruto: unknown): string {
  if (tipo.resposta !== "texto") {
    throw new RespostaRecusada("documento_tipo_pede_arquivo");
  }
  if (bruto !== undefined && bruto !== null && typeof bruto !== "string") {
    throw new RespostaRecusada("documento_valor_invalido");
  }
  const valor = (bruto ?? "").trim().replace(/\s+/g, " ");
  if (valor === "") throw new RespostaRecusada("documento_valor_obrigatorio");
  if ([...valor].length > VALOR_TEXTO_MAXIMO || CONTROLE.test(valor)) {
    throw new RespostaRecusada("documento_valor_invalido");
  }
  return valor;
}

/** O formato do arquivo-modelo: PDF, DOC ou DOCX. */
export function conferirFormatoDoModelo(
  formato: FormatoDocumentoColaborador,
): void {
  if (!FORMATOS_DO_MODELO.includes(formato)) {
    throw new RespostaRecusada("documento_modelo_formato_invalido");
  }
}
