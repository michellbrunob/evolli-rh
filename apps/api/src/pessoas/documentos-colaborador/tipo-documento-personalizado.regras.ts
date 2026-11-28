import type { GrupoDocumentoColaborador, TipoVinculo } from "@prisma/client";

/**
 * T217 — regras do tipo de documento próprio da empresa: nome até 120
 * caracteres, orientação opcional até 200, um grupo, ao menos um vínculo e
 * a obrigatoriedade. O nome é único entre os tipos ATIVOS da empresa
 * (comparado sem diferenciar maiúsculas nem espaços repetidos).
 */

export const NOME_TIPO_MAXIMO = 120;
export const ORIENTACAO_TIPO_MAXIMO = 200;

const GRUPOS: readonly GrupoDocumentoColaborador[] = [
  "lei",
  "empresa",
  "se_tiver",
];

export const VINCULOS: readonly TipoVinculo[] = [
  "clt",
  "estagio",
  "aprendiz",
  "pj",
  "temporario",
  "outro_controlado",
  "part_time",
  "freelancer",
  "trainee",
];

export type CampoDoTipo =
  "nome" | "orientacao" | "grupo" | "vinculos" | "obrigatorio";

export class TipoRecusado extends Error {
  constructor(
    readonly campo: CampoDoTipo,
    readonly motivo: "obrigatorio" | "invalido" | "em_uso",
  ) {
    super(`${campo}:${motivo}`);
    this.name = "TipoRecusado";
  }
}

export interface TipoConferido {
  readonly nome: string;
  readonly orientacao: string | null;
  readonly grupo: GrupoDocumentoColaborador;
  readonly vinculos: TipoVinculo[];
  readonly obrigatorio: boolean;
}

// eslint-disable-next-line no-control-regex
const CONTROLE = /[\u0000-\u001f\u007f]/;

export function conferirTipoPersonalizado(entrada: {
  readonly nome?: unknown;
  readonly orientacao?: unknown;
  readonly grupo?: unknown;
  readonly vinculos?: unknown;
  readonly obrigatorio?: unknown;
}): TipoConferido {
  const nome = typeof entrada.nome === "string" ? entrada.nome.trim() : "";
  if (nome === "") throw new TipoRecusado("nome", "obrigatorio");
  if ([...nome].length > NOME_TIPO_MAXIMO || CONTROLE.test(nome)) {
    throw new TipoRecusado("nome", "invalido");
  }

  let orientacao: string | null = null;
  if (entrada.orientacao !== undefined && entrada.orientacao !== null) {
    if (typeof entrada.orientacao !== "string") {
      throw new TipoRecusado("orientacao", "invalido");
    }
    const limpa = entrada.orientacao.trim();
    if ([...limpa].length > ORIENTACAO_TIPO_MAXIMO || CONTROLE.test(limpa)) {
      throw new TipoRecusado("orientacao", "invalido");
    }
    orientacao = limpa === "" ? null : limpa;
  }

  const grupo = entrada.grupo as GrupoDocumentoColaborador;
  if (!GRUPOS.includes(grupo)) throw new TipoRecusado("grupo", "invalido");

  if (!Array.isArray(entrada.vinculos)) {
    throw new TipoRecusado("vinculos", "invalido");
  }
  if (entrada.vinculos.length === 0) {
    throw new TipoRecusado("vinculos", "obrigatorio");
  }
  if (!entrada.vinculos.every((v) => VINCULOS.includes(v as TipoVinculo))) {
    throw new TipoRecusado("vinculos", "invalido");
  }
  const vinculos = [...new Set(entrada.vinculos as TipoVinculo[])];

  if (
    entrada.obrigatorio !== undefined &&
    typeof entrada.obrigatorio !== "boolean"
  ) {
    throw new TipoRecusado("obrigatorio", "invalido");
  }

  return {
    nome,
    orientacao,
    grupo,
    vinculos,
    obrigatorio: entrada.obrigatorio === true,
  };
}

/** Para comparar nomes: sem diferença de maiúsculas e espaços. */
export function nomeComparavel(nome: string): string {
  return nome.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
}
