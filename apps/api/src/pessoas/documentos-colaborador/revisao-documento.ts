import type {
  AuditAction,
  EstadoVerificacaoDocumento,
  OrigemEnvioDocumento,
  SituacaoRevisaoDocumento,
} from "@prisma/client";

/**
 * T217 — revisão humana do documento (decisão da proprietária de
 * 2026-11-28, item 4). Independe do antivírus:
 *
 * - o que o RH envia entra `aprovado` (ele mesmo é quem revisaria);
 * - o que vier do portal entra `aguardando_revisao`;
 * - só a versão `aguardando_revisao` aceita decisão: aprovar (com o
 *   antivírus aprovado), reprovar ou pedir correção (as duas com motivo).
 */

export const MOTIVO_REVISAO_MAXIMO = 500;

export type DecisaoDaRevisao = "aprovar" | "reprovar" | "pedir_correcao";

export type CodigoDaRecusaDaRevisao =
  | "documento_revisao_indisponivel"
  | "documento_revisao_sem_verificacao"
  | "documento_revisao_decisao_invalida"
  | "documento_revisao_motivo_obrigatorio"
  | "documento_revisao_motivo_invalido";

export class RevisaoRecusada extends Error {
  constructor(readonly codigo: CodigoDaRecusaDaRevisao) {
    super(codigo);
    this.name = "RevisaoRecusada";
  }
}

export function situacaoInicialDaRevisao(
  origem: OrigemEnvioDocumento,
): SituacaoRevisaoDocumento {
  return origem === "rh" ? "aprovado" : "aguardando_revisao";
}

const RESULTADO: Readonly<
  Record<
    DecisaoDaRevisao,
    { situacao: SituacaoRevisaoDocumento; acao: AuditAction }
  >
> = {
  aprovar: {
    situacao: "aprovado",
    acao: "pessoas_documento_colaborador_revisao_aprovada",
  },
  reprovar: {
    situacao: "reprovado",
    acao: "pessoas_documento_colaborador_revisao_reprovada",
  },
  pedir_correcao: {
    situacao: "correcao_pedida",
    acao: "pessoas_documento_colaborador_correcao_pedida",
  },
};

export interface RevisaoConferida {
  readonly situacao: SituacaoRevisaoDocumento;
  readonly motivo: string | null;
  readonly acao: AuditAction;
}

export function conferirRevisao(
  atual: {
    readonly revisao: SituacaoRevisaoDocumento;
    readonly estado: EstadoVerificacaoDocumento;
  },
  decisaoBruta: string | undefined,
  motivoBruto: string | undefined | null,
): RevisaoConferida {
  if (!decisaoBruta || !Object.hasOwn(RESULTADO, decisaoBruta)) {
    throw new RevisaoRecusada("documento_revisao_decisao_invalida");
  }
  const decisao = decisaoBruta as DecisaoDaRevisao;
  if (atual.revisao !== "aguardando_revisao") {
    throw new RevisaoRecusada("documento_revisao_indisponivel");
  }
  const { situacao, acao } = RESULTADO[decisao];
  if (decisao === "aprovar") {
    if (atual.estado !== "aprovado") {
      throw new RevisaoRecusada("documento_revisao_sem_verificacao");
    }
    return { situacao, motivo: null, acao };
  }
  const motivo = (motivoBruto ?? "").trim();
  if (motivo === "") {
    throw new RevisaoRecusada("documento_revisao_motivo_obrigatorio");
  }
  if (
    [...motivo].length > MOTIVO_REVISAO_MAXIMO ||
    // Quebra de linha e tabulação são aceitas; o resto do controle, não.
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(motivo)
  ) {
    throw new RevisaoRecusada("documento_revisao_motivo_invalido");
  }
  return { situacao, motivo, acao };
}
