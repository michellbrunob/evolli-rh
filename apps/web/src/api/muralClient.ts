/**
 * T225 — Mural do Portal.
 *
 * RH (rh/dp/master, empresa ativa):  /v1/portal/mural/...
 * Colaborador (sessão do Portal):     /v1/portal/eu/mural/...
 *
 * As duas pontas têm a mesma leitura (publicações, comentários, curtida,
 * arquivos, imagem fixada, próximos eventos); só o RH publica e modera e só
 * o colaborador vota e responde presença. A empresa vem sempre da sessão.
 */
import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  repetirSeTokenDesatualizado,
  tokenCsrfParaGravacao,
} from "./csrfClient";

export type LadoDoMural = "rh" | "colaborador";
export type TipoDaPublicacao = "comunicado" | "evento" | "enquete";
export type TipoDoAnexo = "imagem" | "video" | "pdf";
export type RespostaDePresenca = "vou" | "talvez" | "nao_vou";

export class ErroDoMural extends Error {
  readonly codigo: string | null;
  constructor(
    readonly status: number,
    corpo: unknown,
  ) {
    super("Erro na requisição do mural.");
    this.name = "ErroDoMural";
    const c = (typeof corpo === "object" && corpo !== null ? corpo : {}) as {
      codigo?: unknown;
    };
    this.codigo = typeof c.codigo === "string" ? c.codigo : null;
  }
}

export interface AnexoDoMural {
  id: string;
  tipo: TipoDoAnexo;
  formato: string;
  nome: string;
  tamanhoBytes: number;
}

export interface EventoDaPublicacao {
  inicio: string;
  fim: string | null;
  formato: "local" | "online";
  local: string | null;
  aconteceu: boolean;
  respostas: Record<RespostaDePresenca, number>;
  minhaResposta: RespostaDePresenca | null;
}

export interface EnqueteDaPublicacao {
  multipla: boolean;
  anonima: boolean;
  encerraEm: string | null;
  encerrada: boolean;
  votantes: number;
  meusVotos: string[];
  podeVotar: boolean;
  /** `votos` nulo: o resultado ainda não aparece para quem não votou. */
  opcoes: { id: string; texto: string; votos: number | null }[];
}

export interface CurtidasDaPublicacao {
  total: number;
  euCurti: boolean;
  recentes?: { nome: string }[];
}

export interface LeituraDaPublicacao {
  pedida: true;
  /** `AAAA-MM-DD`, opcional. */
  prazo: string | null;
  /** A própria confirmação (ISO), ou nula. */
  confirmadaEm: string | null;
  /** Só para o RH: quantos confirmaram e o público (contas ativas). */
  confirmados: number | null;
  publico: number | null;
}

export interface PublicacaoDoMural {
  id: string;
  tipo: TipoDaPublicacao;
  titulo: string | null;
  texto: string | null;
  fixada: boolean;
  /** M-16 — a confirmação de leitura (nula quando não foi pedida). */
  leitura: LeituraDaPublicacao | null;
  criadoEm: string;
  editadoEm: string | null;
  anexo: AnexoDoMural | null;
  evento: EventoDaPublicacao | null;
  enquete: EnqueteDaPublicacao | null;
  /** `recentes`: até 3 pessoas que curtiram por último (V-13). */
  curtidas: CurtidasDaPublicacao;
  comentarios: number;
  /** V-14 — o comentário mais recente, para a prévia no cartão. */
  comentarioEmDestaque?:
    | { texto: string; autor: { nome: string; papel: string } }
    | null
    | undefined;
  visualizacoes: number;
}

export interface PaginaDoMural {
  empresa: { nome: string };
  itens: PublicacaoDoMural[];
  pagina: number;
  temMais: boolean;
}

export interface ComentarioDoMural {
  id: string;
  texto: string;
  criadoEm: string;
  editado: boolean;
  autor: { nome: string; papel: string };
  meu: boolean;
  podeEditar: boolean;
  podeExcluir: boolean;
}

export interface EventoProximo {
  id: string;
  titulo: string;
  inicio: string;
  fim: string | null;
  formato: "local" | "online";
  local: string | null;
  vou?: boolean;
}

export interface ImagemFixada {
  link: string | null;
  atualizadoEm: string;
  formato: string;
}

export interface QuemInteragiu {
  anonima: boolean | null;
  pessoas: {
    nome: string;
    papel: string;
    curtiu: boolean;
    comentou: boolean;
    visualizou: boolean;
    presenca: RespostaDePresenca | null;
    votos: string[];
    leituraEm?: string | null;
  }[];
  /** M-16 — se a publicação pediu confirmação de leitura. */
  leitura?: boolean;
  /** M-16 — quem do público ainda não confirmou a leitura. */
  naoConfirmaram?: { nome: string }[];
}

export interface PedidoDePublicacao {
  tipo: TipoDaPublicacao;
  titulo?: string;
  texto?: string;
  anexoId?: string;
  avisar?: boolean;
  pedirLeitura?: boolean;
  prazoLeitura?: string;
  nome?: string;
  data?: string;
  inicio?: string;
  termino?: string;
  formato?: "local" | "online";
  local?: string;
  pergunta?: string;
  opcoes?: string[];
  multipla?: boolean;
  anonima?: boolean;
  encerraEm?: "sem" | "1" | "3" | "7";
}

const BASE: Record<LadoDoMural, string> = {
  rh: "/v1/portal/mural",
  colaborador: "/v1/portal/eu/mural",
};

const q = encodeURIComponent;

async function pedir<T>(
  rota: string,
  metodo: "GET" | "POST" = "GET",
  corpo?: unknown,
): Promise<T> {
  const escrita = metodo !== "GET";
  const enviar = async () =>
    fetch(rota, {
      method: metodo,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(escrita ? { "x-csrf-token": await tokenCsrfParaGravacao() } : {}),
      },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    });
  const res = escrita
    ? await repetirSeTokenDesatualizado(enviar)
    : await enviar();
  if (res.status === 401) clearCsrfToken();
  if (escrita) await descartarTokenSeDesatualizado(res);
  if (!res.ok) {
    throw new ErroDoMural(res.status, await res.json().catch(() => ({})));
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** O cliente de um dos lados; as rotas exclusivas checam o lado. */
export function clienteDoMural(lado: LadoDoMural) {
  const base = BASE[lado];
  return {
    lado,
    listar: (tipo: TipoDaPublicacao | null, pagina: number) =>
      pedir<PaginaDoMural>(
        `${base}/publicacoes?pagina=${pagina}${tipo ? `&tipo=${tipo}` : ""}`,
      ),
    eventos: () => pedir<EventoProximo[]>(`${base}/eventos`),
    urlDoAnexo: (anexoId: string) => `${base}/anexos/${q(anexoId)}/arquivo`,
    curtir: (id: string) =>
      pedir<CurtidasDaPublicacao>(
        `${base}/publicacoes/${q(id)}/curtida`,
        "POST",
      ),
    comentarios: (id: string) =>
      pedir<ComentarioDoMural[]>(`${base}/publicacoes/${q(id)}/comentarios`),
    comentar: (id: string, texto: string) =>
      pedir<ComentarioDoMural>(
        `${base}/publicacoes/${q(id)}/comentarios`,
        "POST",
        { texto },
      ),
    editarComentario: (comentarioId: string, texto: string) =>
      pedir<ComentarioDoMural>(
        `${base}/comentarios/${q(comentarioId)}/editar`,
        "POST",
        { texto },
      ),
    excluirComentario: (comentarioId: string) =>
      pedir<void>(`${base}/comentarios/${q(comentarioId)}/excluir`, "POST"),
    imagemFixada: () =>
      pedir<{ imagem: ImagemFixada | null }>(`${base}/imagem-fixada`),
    urlDaImagemFixada: (versao: string) =>
      `${base}/imagem-fixada/arquivo?v=${q(versao)}`,
    // ---- só do colaborador
    votar: (id: string, opcaoIds: string[]) =>
      pedir<PublicacaoDoMural>(
        `${BASE.colaborador}/publicacoes/${q(id)}/voto`,
        "POST",
        { opcaoIds },
      ),
    responderPresenca: (id: string, resposta: RespostaDePresenca | null) =>
      pedir<PublicacaoDoMural>(
        `${BASE.colaborador}/publicacoes/${q(id)}/presenca`,
        "POST",
        { resposta },
      ),
    confirmarLeitura: (id: string) =>
      pedir<PublicacaoDoMural>(
        `${BASE.colaborador}/publicacoes/${q(id)}/leitura`,
        "POST",
      ),
    visualizar: (ids: string[]) =>
      pedir<void>(`${BASE.colaborador}/visualizacoes`, "POST", { ids }),
    marcarVisita: () => pedir<void>(`${BASE.colaborador}/visita`, "POST"),
    // ---- só do RH
    alcance: () =>
      pedir<{ comConta: number; vagas: number; foraDaCota: number }>(
        `${BASE.rh}/alcance`,
      ),
    publicar: (p: PedidoDePublicacao) =>
      pedir<{ publicacao: PublicacaoDoMural; avisados: number }>(
        `${BASE.rh}/publicacoes`,
        "POST",
        p,
      ),
    editar: (id: string, dados: { titulo?: string; texto?: string }) =>
      pedir<PublicacaoDoMural>(
        `${BASE.rh}/publicacoes/${q(id)}/editar`,
        "POST",
        dados,
      ),
    fixar: (id: string, fixada: boolean) =>
      pedir<PublicacaoDoMural>(
        `${BASE.rh}/publicacoes/${q(id)}/fixar`,
        "POST",
        { fixada },
      ),
    encerrarEnquete: (id: string, encerrada: boolean) =>
      pedir<PublicacaoDoMural>(
        `${BASE.rh}/publicacoes/${q(id)}/enquete`,
        "POST",
        { encerrada },
      ),
    excluir: (id: string) =>
      pedir<void>(`${BASE.rh}/publicacoes/${q(id)}/excluir`, "POST"),
    interacoes: (id: string) =>
      pedir<QuemInteragiu>(`${BASE.rh}/publicacoes/${q(id)}/interacoes`),
    descartarAnexo: (anexoId: string) =>
      pedir<void>(`${BASE.rh}/anexos/${q(anexoId)}/descartar`, "POST"),
    linkDaImagem: (link: string | null) =>
      pedir<{ imagem: ImagemFixada | null }>(
        `${BASE.rh}/imagem-fixada/link`,
        "POST",
        { link },
      ),
    removerImagem: () =>
      pedir<void>(`${BASE.rh}/imagem-fixada/remover`, "POST"),
  };
}

export type ClienteDoMural = ReturnType<typeof clienteDoMural>;

/** A extensão do nome do arquivo, em minúsculas (ou vazio). */
function extensaoDoArquivo(nome: string): string {
  return (/\.([^.]+)$/.exec(nome)?.[1] ?? "").toLowerCase();
}

/**
 * Envia um arquivo (anexo ou imagem fixada) com progresso. `cancelar()`
 * interrompe o envio.
 */
export function enviarArquivoDoMural(
  destino: "anexo" | "imagem",
  arquivo: File,
  aoProgredir?: (fracao: number) => void,
): { promessa: Promise<unknown>; cancelar: () => void } {
  const xhr = new XMLHttpRequest();
  const promessa = (async () => {
    const token = await tokenCsrfParaGravacao();
    const extensao = extensaoDoArquivo(arquivo.name);
    return new Promise<unknown>((resolve, reject) => {
      xhr.open(
        "POST",
        destino === "anexo" ? `${BASE.rh}/anexos` : `${BASE.rh}/imagem-fixada`,
      );
      xhr.withCredentials = true;
      xhr.setRequestHeader("Accept", "application/json");
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.setRequestHeader("x-csrf-token", token);
      xhr.setRequestHeader(
        "x-evolli-arquivo-tipo",
        arquivo.type || "application/octet-stream",
      );
      xhr.setRequestHeader("x-evolli-arquivo-extensao", extensao);
      xhr.setRequestHeader(
        "x-evolli-arquivo-nome",
        encodeURIComponent(arquivo.name),
      );
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && aoProgredir) aoProgredir(e.loaded / e.total);
      };
      xhr.onload = () => {
        let corpo: unknown = {};
        try {
          corpo = JSON.parse(xhr.responseText || "{}");
        } catch {
          corpo = {};
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(corpo);
        else {
          if (xhr.status === 401) clearCsrfToken();
          reject(new ErroDoMural(xhr.status, corpo));
        }
      };
      xhr.onerror = () => reject(new ErroDoMural(0, {}));
      xhr.onabort = () => reject(new ErroDoMural(-1, {}));
      xhr.send(arquivo);
    });
  })();
  return { promessa, cancelar: () => xhr.abort() };
}
