import type {
  AccessRole,
  CategoriaDocumentoColaborador,
  EstadoVerificacaoDocumento,
  FormatoDocumentoColaborador,
  LadoDocumento,
  OrigemEnvioDocumento,
  SituacaoRevisaoDocumento,
} from "@prisma/client";

/**
 * T217 — quem enviou a versão atual: nome (exibição, colaborador ligado ou
 * e-mail — R1-07) e papel.
 */
export interface EnviadoPorDto {
  readonly nome: string | null;
  readonly papel: AccessRole;
}

/** T217 — a revisão humana da versão atual. */
export interface RevisaoDoDocumentoDto {
  readonly situacao: SituacaoRevisaoDocumento;
  /** Só ao reprovar ou pedir correção, e nunca para o `master_tecnico`. */
  readonly motivo: string | null;
  readonly revisadoEm: string | null;
}

export interface DocumentoColaboradorDto {
  readonly id: string;
  readonly categoria: CategoriaDocumentoColaborador;
  /**
   * Em "outros", o nome livre (nunca para o `master_tecnico`); em
   * "personalizado" (T217), o nome do tipo da empresa.
   */
  readonly nome: string | null;
  /** T217 — só em "personalizado". */
  readonly tipoPersonalizadoId: string | null;
  /** T224 — no holerite, a competência `AAAA-MM`; nos demais, nulo. */
  readonly competencia: string | null;
  /** T217 — de onde veio a versão atual e a revisão dela. */
  readonly origem: OrigemEnvioDocumento;
  readonly revisao: RevisaoDoDocumentoDto;
  /** T217 — nome original do arquivo da versão atual (nunca ao `master_tecnico`). */
  readonly nomeArquivo: string | null;
  /** T217 — autor da versão atual (visível a quem lê a lista). */
  readonly enviadoPor: EnviadoPorDto | null;
  /**
   * T217 (R1-06) — "texto" quando a versão é um valor (tipo próprio de
   * texto/número): sem arquivo, `formato` e `tamanhoBytes` nulos.
   */
  readonly resposta: "arquivo" | "texto";
  /** T217 (R1-06) — o valor em texto (nunca ao `master_tecnico`). */
  readonly valor: string | null;
  /** T217 (R1-06) — o lado, no tipo próprio com frente e verso. */
  readonly lado: LadoDocumento | null;
  readonly estado: EstadoVerificacaoDocumento;
  readonly formato: FormatoDocumentoColaborador | null;
  readonly tamanhoBytes: number | null;
  readonly versao: number;
  readonly enviadoEm: string;
  readonly verificadoEm: string | null;
}

/**
 * Seleção do autor da versão (só o necessário para "Enviado por"). T217
 * (R1-07): também o e-mail e o colaborador ligado à conta (a ligação mais
 * recente; a vigência é conferida na projeção).
 */
export const AUTOR_DA_VERSAO = {
  select: {
    nomeExibicao: true,
    role: true,
    email: true,
    contaColaborador: {
      orderBy: { vigenciaInicio: "desc" },
      take: 1,
      select: { vigenciaFim: true, colaborador: { select: { nome: true } } },
    },
  },
} as const;

/** O autor como a projeção precisa dele (campos novos são opcionais). */
export interface AutorDaVersao {
  readonly nomeExibicao: string | null;
  readonly email?: string | null;
  readonly contaColaborador?: readonly {
    readonly vigenciaFim: Date | null;
    readonly colaborador: { readonly nome: string };
  }[];
}

/**
 * T217 (R1-07) — o nome de quem enviou: o nome de exibição da conta; sem
 * ele, o nome do colaborador ligado à conta (ligação vigente); sem os dois,
 * o e-mail da conta. O papel vai sempre junto (no DTO).
 */
export function nomeDeQuemEnviou(
  autor: AutorDaVersao,
  agora: Date = new Date(),
): string | null {
  const exibicao = autor.nomeExibicao?.trim();
  if (exibicao) return exibicao;
  const ligacao = autor.contaColaborador?.find(
    (l) => l.vigenciaFim === null || l.vigenciaFim.getTime() >= agora.getTime(),
  );
  const doColaborador = ligacao?.colaborador.nome.trim();
  if (doColaborador) return doColaborador;
  return autor.email?.trim() || null;
}

/**
 * T217 — o documento como a API devolve. O nome livre de "outros" e o nome
 * original do arquivo podem conter dado pessoal: ficam fora quando
 * `mostrarNomes` é falso (o `master_tecnico`). Quem enviou aparece para todos
 * que leem a lista.
 */
export function projetarDocumento(
  documento: {
    readonly id: string;
    readonly categoria: CategoriaDocumentoColaborador;
    readonly nomeOutros: string | null;
    readonly tipoPersonalizadoId?: string | null;
    readonly tipoPersonalizado?: { readonly nome: string } | null;
    readonly lado?: LadoDocumento | null;
    readonly competencia?: Date | null;
    readonly nomeExibicao?: string | null;
  },
  versao: {
    readonly estado: EstadoVerificacaoDocumento;
    readonly formato: FormatoDocumentoColaborador | null;
    readonly tamanhoBytes: number | null;
    readonly valorTexto?: string | null;
    readonly numero: number;
    readonly criadoEm: Date;
    readonly verificadoEm: Date | null;
    readonly nomeOriginal?: string | null;
    readonly origem?: OrigemEnvioDocumento;
    readonly revisao?: SituacaoRevisaoDocumento;
    readonly motivoRevisao?: string | null;
    readonly revisadoEm?: Date | null;
    readonly enviadaPor?:
      (AutorDaVersao & { readonly role: AccessRole }) | null;
  },
  opcoes: { readonly mostrarNomes: boolean },
): DocumentoColaboradorDto {
  return {
    id: documento.id,
    categoria: documento.categoria,
    // O nome do tipo próprio é do catálogo da empresa (não é dado pessoal):
    // sai para todos que veem a lista.
    nome:
      documento.categoria === "personalizado"
        ? (documento.tipoPersonalizado?.nome ?? null)
        : opcoes.mostrarNomes
          ? (documento.nomeOutros ?? documento.nomeExibicao ?? null)
          : null,
    tipoPersonalizadoId: documento.tipoPersonalizadoId ?? null,
    competencia: documento.competencia
      ? documento.competencia.toISOString().slice(0, 7)
      : null,
    origem: versao.origem ?? "rh",
    revisao: {
      situacao: versao.revisao ?? "aprovado",
      motivo: opcoes.mostrarNomes ? (versao.motivoRevisao ?? null) : null,
      revisadoEm: versao.revisadoEm?.toISOString() ?? null,
    },
    nomeArquivo: opcoes.mostrarNomes ? (versao.nomeOriginal ?? null) : null,
    enviadoPor: versao.enviadaPor
      ? {
          nome: nomeDeQuemEnviou(versao.enviadaPor),
          papel: versao.enviadaPor.role,
        }
      : null,
    resposta: versao.valorTexto ? "texto" : "arquivo",
    valor: opcoes.mostrarNomes && versao.valorTexto ? versao.valorTexto : null,
    lado: documento.lado ?? null,
    estado: versao.estado,
    formato: versao.formato,
    tamanhoBytes: versao.tamanhoBytes,
    versao: versao.numero,
    enviadoEm: versao.criadoEm.toISOString(),
    verificadoEm: versao.verificadoEm?.toISOString() ?? null,
  };
}
