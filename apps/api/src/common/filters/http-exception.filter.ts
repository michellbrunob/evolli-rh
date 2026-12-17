import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { Request, Response } from "express";
import { descreverErroDeBanco } from "../diagnostico-banco";
import {
  CamposRecusadosException,
  type CodigoDeConflitoDeReferencia,
  ConflitoDeDocumentoException,
  ConflitoDoPdiException,
  type CodigoDeConflitoDoPdi,
  ConflitoDeReferenciaException,
  type ReferenciaExistente,
  CodigoDeRecusa,
  ConflitoDeCamposException,
  ErroDeCampo,
  IndisponibilidadeException,
  type CodigoDeIndisponibilidade,
  RecusaCsrfException,
  RecusaDeNegocioException,
} from "../erros/recusa-por-campo";
import {
  SenhaFracaException,
  type FaltaDaSenha,
} from "../../auth/password/password-policy.service";
import {
  RecusaDoPortalException,
  type CodigoDoPortal,
} from "../../portal/recusa-do-portal";
import {
  RecusaDoRecrutamentoException,
  type CodigoDoRecrutamento,
} from "../../recrutamento/recusa-do-recrutamento";
import type { ErroDoCampo as ErroDoCampoDoRecrutamento } from "../../recrutamento/regras-recrutamento";
import {
  RecusaDoCalendarioException,
  type CodigoDoCalendario,
} from "../../calendario/recusa-do-calendario";
import type { ErroDoEvento } from "../../calendario/regras-evento";
import {
  RecusaDoSuporteException,
  type CodigoDoSuporte,
} from "../../suporte/recusa-do-suporte";
import {
  RecusaDaFolhaException,
  type CampoDaFolha,
  type CodigoDaFolha,
} from "../../folha/recusa-da-folha";
import {
  RecusaDoRoadmapException,
  type CodigoDoRoadmap,
} from "../../roadmap/recusa-do-roadmap";
import type {
  BloqueioDoPedido,
  RecusaDeCampo,
} from "../../portal/regras-portal";

interface ErrorBody {
  status_code: number;
  message: string;
  request_id: string;
  timestamp: string;
  /** T179 — campos recusados e o motivo, sem o valor (`DP-ADM-15`). */
  erros?: readonly ErroDeCampo[];
  /** T179 — código estável de recusa de negócio sem campo próprio. */
  codigo?:
    | CodigoDeRecusa
    | CodigoDeConflitoDeReferencia
    | CodigoDeIndisponibilidade
    | ConflitoDeDocumentoException["codigo"]
    | CodigoDeConflitoDoPdi
    | CodigoDoPortal
    | CodigoDoRecrutamento
    | CodigoDoCalendario
    | CodigoDoSuporte
    | CodigoDoRoadmap
    | CodigoDaFolha
    | SenhaFracaException["codigo"];
  /** T243 — senha recusada: o que faltou (lista fechada, nunca o valor). */
  faltas?: readonly FaltaDaSenha[];
  /** T234 — Calendário: a mensagem própria (texto fixo do código). */
  mensagem?: string;
  /** T234 — Calendário: campos recusados com a mensagem fixa (sem valor). */
  camposDoCalendario?: readonly ErroDoEvento[];
  /** T238 — campos recusados do Suporte (nome e motivo). */
  camposDoSuporte?: Readonly<Record<string, string>>;
  /** T241 — campos recusados do Roadmap (nome e motivo). */
  camposDoRoadmap?: Readonly<Record<string, string>>;
  /** T258 — campos recusados da Folha (nome e motivo, sem valor). */
  camposDaFolha?: readonly CampoDaFolha[];
  /** T229 — Recrutamento: campos recusados (nome e motivo, sem valor). */
  camposRecusados?: readonly ErroDoCampoDoRecrutamento[];
  /** T224 — Portal: tentativas de CPF restantes no convite. */
  restantes?: number;
  /** T224 — Portal: campos recusados no "Editar meus dados" (sem valor). */
  campos?: readonly RecusaDeCampo[];
  /** T224 — Portal: regras que bloqueiam o pedido de férias ou ausência. */
  bloqueios?: readonly BloqueioDoPedido[];
  /** T197 — a referência ativa da empresa que já tem o nome (`nome_em_uso`). */
  referencia?: ReferenciaExistente;
  /** T217 (R1-01) — o documento que já ocupa o tipo (`documento_tipo_ja_enviado`). */
  documentoId?: string;
  /** T218 — o PDI vigente que impede outro (`pdi_ja_em_andamento`). */
  pdiId?: string;
}

const DEFAULT_CLIENT_MESSAGE = "Não foi possível processar a requisição.";
const DEFAULT_SERVER_MESSAGE =
  "Erro interno inesperado. Contate o suporte informando o request_id.";

// Mensagens públicas fixas por status HTTP. Nunca derivadas da mensagem da
// exceção — evita vazar SQL, caminho interno, stack trace ou entrada do
// usuário refletida na resposta.
const PUBLIC_MESSAGES: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: "Requisição inválida.",
  [HttpStatus.UNAUTHORIZED]: "Não autorizado.",
  [HttpStatus.FORBIDDEN]: "Acesso negado.",
  [HttpStatus.NOT_FOUND]: "Recurso não encontrado.",
  [HttpStatus.METHOD_NOT_ALLOWED]: "Método não permitido.",
  [HttpStatus.CONFLICT]: "Conflito ao processar a requisição.",
  [HttpStatus.UNPROCESSABLE_ENTITY]: "Dados inválidos.",
  [HttpStatus.TOO_MANY_REQUESTS]:
    "Muitas requisições. Tente novamente mais tarde.",
  [HttpStatus.SERVICE_UNAVAILABLE]: "Serviço temporariamente indisponível.",
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = request.requestId ?? "unknown";

    const isHttpException = exception instanceof HttpException;
    const statusCode = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const message = this.resolvePublicMessage(statusCode);

    if (!isHttpException || statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      // T161 — o log ganha SQLSTATE e identificador de constraint/trigger.
      //
      // Antes dizia so `errorName`, e isso bastava para saber que algo
      // quebrou, nunca O QUE quebrou: a falha de `main` em `0db3d70` chegou
      // como `PrismaClientUnknownRequestError` e a investigacao parou ali.
      //
      // `descreverErroDeBanco` extrai apenas artefatos de SCHEMA — classe,
      // codigo do Prisma, SQLSTATE, nome da constraint. Mensagem do banco,
      // `DETAIL` (que carrega os valores enviados), parametros e stack NAO
      // entram, e nada disto toca a resposta HTTP.
      this.logger.error({
        msg: "Erro não tratado na requisição",
        requestId,
        statusCode,
        errorName: exception instanceof Error ? exception.name : "UnknownError",
        ...descreverErroDeBanco(exception),
      });
    }

    const body: ErrorBody = {
      status_code: statusCode,
      message,
      request_id: requestId,
      timestamp: new Date().toISOString(),
      // T179 — só os detalhes tipados que a própria aplicação monta: caminho
      // do campo e motivo de uma lista fechada, ou um código fixo. Nada da
      // mensagem da exceção nem do valor enviado.
      ...(exception instanceof ConflitoDeCamposException ||
      exception instanceof CamposRecusadosException
        ? {
            erros: exception.erros.map(({ campo, motivo }) => ({
              campo,
              motivo,
            })),
          }
        : {}),
      ...(exception instanceof RecusaDeNegocioException ||
      exception instanceof RecusaCsrfException ||
      // T213 — 503 com código fixo (o que fazer), sem detalhe interno.
      exception instanceof IndisponibilidadeException
        ? { codigo: exception.codigo }
        : {}),
      // T217 (R1-01) — o tipo já tem documento: código e o id dele.
      ...(exception instanceof ConflitoDeDocumentoException
        ? { codigo: exception.codigo, documentoId: exception.documentoId }
        : {}),
      // T243 — senha recusada: código fixo e o que faltou (lista fechada).
      ...(exception instanceof SenhaFracaException
        ? { codigo: exception.codigo, faltas: [...exception.faltas] }
        : {}),
      // T218 — conflito de estado do PDI: código e, no vigente, o id dele.
      ...(exception instanceof ConflitoDoPdiException
        ? {
            codigo: exception.codigo,
            ...(exception.pdiId ? { pdiId: exception.pdiId } : {}),
          }
        : {}),
      // T224 — Portal: código fixo e os detalhes tipados que o próprio
      // Portal monta (contagem, nomes de campo, regras). Nunca valor.
      ...(exception instanceof RecusaDoPortalException
        ? {
            codigo: exception.codigo,
            ...(exception.detalhes.restantes !== undefined
              ? { restantes: exception.detalhes.restantes }
              : {}),
            ...(exception.detalhes.campos
              ? {
                  campos: exception.detalhes.campos.map(
                    ({ campo, motivo }) => ({ campo, motivo }),
                  ),
                }
              : {}),
            ...(exception.detalhes.bloqueios
              ? { bloqueios: exception.detalhes.bloqueios }
              : {}),
          }
        : {}),
      // T229 — Recrutamento: código fixo e os campos recusados (nome e
      // motivo de listas fechadas). Nunca valor enviado.
      ...(exception instanceof RecusaDoRecrutamentoException
        ? {
            codigo: exception.codigo,
            ...(exception.campos.length > 0
              ? {
                  camposRecusados: exception.campos.map(
                    ({ campo, motivo }) => ({ campo, motivo }),
                  ),
                }
              : {}),
          }
        : {}),
      // T234 — Calendário: código, mensagem fixa e os campos (caminho e
      // mensagem de listas fechadas). Nunca valor enviado.
      // T238 — Suporte: código fixo e os campos recusados (nome e motivo
      // de listas fechadas das regras). Nunca valor enviado.
      ...(exception instanceof RecusaDoSuporteException
        ? {
            codigo: exception.codigo,
            ...(Object.keys(exception.campos).length > 0
              ? { camposDoSuporte: { ...exception.campos } }
              : {}),
          }
        : {}),
      // T241 — Roadmap: código fixo e os campos recusados (nome e motivo
      // de listas fechadas das regras). Nunca valor enviado.
      ...(exception instanceof RecusaDoRoadmapException
        ? {
            codigo: exception.codigo,
            ...(Object.keys(exception.campos).length > 0
              ? { camposDoRoadmap: { ...exception.campos } }
              : {}),
          }
        : {}),
      ...(exception instanceof RecusaDoCalendarioException
        ? {
            codigo: exception.codigo,
            mensagem: exception.mensagem,
            ...(exception.campos.length > 0
              ? {
                  camposDoCalendario: exception.campos.map(
                    ({ campo, mensagem }) => ({ campo, mensagem }),
                  ),
                }
              : {}),
          }
        : {}),
      // T258 — Folha: código, mensagem fixa e os campos (nome e motivo de
      // listas fechadas). Nunca valor enviado.
      ...(exception instanceof RecusaDaFolhaException
        ? {
            codigo: exception.codigo,
            mensagem: exception.mensagem,
            ...(exception.campos.length > 0
              ? {
                  camposDaFolha: exception.campos.map(({ campo, motivo }) => ({
                    campo,
                    motivo,
                  })),
                }
              : {}),
          }
        : {}),
      // T197 — código do conflito e, no `nome_em_uso`, só id, código e nome
      // da referência da própria empresa, montados campo a campo.
      ...(exception instanceof ConflitoDeReferenciaException
        ? {
            codigo: exception.codigo,
            ...(exception.referencia
              ? {
                  referencia: {
                    id: exception.referencia.id,
                    codigo: exception.referencia.codigo,
                    nome: exception.referencia.nome,
                  },
                }
              : {}),
          }
        : {}),
    };

    response.status(statusCode).json(body);
  }

  private resolvePublicMessage(statusCode: number): string {
    const fixedMessage = PUBLIC_MESSAGES[statusCode];
    if (fixedMessage) {
      return fixedMessage;
    }
    return statusCode >= HttpStatus.INTERNAL_SERVER_ERROR
      ? DEFAULT_SERVER_MESSAGE
      : DEFAULT_CLIENT_MESSAGE;
  }
}
