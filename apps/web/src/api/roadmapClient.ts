/**
 * T241 — cliente do módulo Roadmap (docs/decisions/t241-roadmap.md).
 *
 *   GET    /v1/roadmap                          quadro ou curadoria (R-212, R-217)
 *   POST   /v1/roadmap/sugestoes                sugerir melhoria (R-215)
 *   POST   /v1/roadmap/itens/:numero/curtida    curtir ou descurtir (R-214)
 *   PUT    /v1/roadmap/itens/:numero            revisão do master (R-218)
 *   POST   /v1/roadmap/itens/:numero/recusa     recusa do master (R-217)
 *   DELETE /v1/roadmap/itens/:numero            exclusão do master (R-218)
 */
import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  repetirSeTokenDesatualizado,
  tokenCsrfParaGravacao,
} from "./csrfClient";

export type SituacaoDoItem =
  | "pendente"
  | "ideias"
  | "planejado"
  | "em_desenvolvimento"
  | "entregue"
  | "recusado";

/** As quatro colunas do quadro, nesta ordem (D4). */
export const COLUNAS_DO_ROADMAP = [
  { situacao: "ideias", titulo: "Ideias" },
  { situacao: "planejado", titulo: "Planejado" },
  { situacao: "em_desenvolvimento", titulo: "Em desenvolvimento" },
  { situacao: "entregue", titulo: "Entregue" },
] as const satisfies readonly {
  situacao: SituacaoDoItem;
  titulo: string;
}[];

/** As situações da revisão (R-218). */
export const SITUACOES_DA_REVISAO: readonly {
  readonly valor: SituacaoDoItem;
  readonly rotulo: string;
}[] = [
  { valor: "pendente", rotulo: "Pendente" },
  { valor: "ideias", rotulo: "Ideias" },
  { valor: "planejado", rotulo: "Planejado" },
  { valor: "em_desenvolvimento", rotulo: "Em desenvolvimento" },
  { valor: "entregue", rotulo: "Entregue" },
  { valor: "recusado", rotulo: "Recusado" },
];

export const LIMITES_DO_ROADMAP = {
  sugestao: 500,
  titulo: 100,
  descricao: 140,
} as const;

export interface ItemDoRoadmap {
  readonly numero: number;
  readonly titulo: string;
  readonly descricao: string | null;
  readonly situacao: SituacaoDoItem;
  readonly destaque: boolean;
  readonly curtidas: number;
  readonly curtidoPorMim: boolean;
  readonly criadoEm: string;
  /** Só na curadoria. */
  readonly textoOriginal?: string;
  readonly sugeridoPor?: {
    readonly nome: string;
    readonly email: string;
    readonly empresa: string | null;
  } | null;
}

export interface QuadroDoRoadmap {
  readonly curadoria: boolean;
  readonly itens: readonly ItemDoRoadmap[];
}

export interface RevisaoDoItem {
  readonly titulo: string;
  readonly descricao: string;
  readonly situacao: SituacaoDoItem;
  readonly destaque: boolean;
}

/** Recusa do Roadmap: o código fixo e os campos (nome → motivo). */
export class ErroDoRoadmap extends Error {
  readonly codigo: string | null;
  readonly campos: Readonly<Record<string, string>>;

  constructor(
    readonly status: number,
    corpo: unknown,
  ) {
    super("Erro na requisição do roadmap.");
    this.name = "ErroDoRoadmap";
    const c = (typeof corpo === "object" && corpo !== null ? corpo : {}) as {
      codigo?: unknown;
      camposDoRoadmap?: unknown;
    };
    this.codigo = typeof c.codigo === "string" ? c.codigo : null;
    const campos: Record<string, string> = {};
    if (typeof c.camposDoRoadmap === "object" && c.camposDoRoadmap !== null) {
      for (const [k, v] of Object.entries(c.camposDoRoadmap)) {
        if (typeof v === "string") campos[k] = v;
      }
    }
    this.campos = campos;
  }
}

type Metodo = "GET" | "POST" | "PUT" | "DELETE";

async function pedir<T>(
  rota: string,
  metodo: Metodo = "GET",
  corpo?: unknown,
): Promise<T> {
  const escrita = metodo !== "GET";
  const enviar = async () =>
    fetch(`/v1${rota}`, {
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
    throw new ErroDoRoadmap(res.status, await res.json().catch(() => ({})));
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const item = (numero: number) =>
  `/roadmap/itens/${encodeURIComponent(String(numero))}`;

export const roadmapClient = {
  listar: () => pedir<QuadroDoRoadmap>("/roadmap"),
  sugerir: (texto: string) =>
    pedir<{ numero: number }>("/roadmap/sugestoes", "POST", { texto }),
  curtir: (numero: number) =>
    pedir<{ curtido: boolean; curtidas: number }>(
      `${item(numero)}/curtida`,
      "POST",
    ),
  revisar: (numero: number, revisao: RevisaoDoItem) =>
    pedir<ItemDoRoadmap>(item(numero), "PUT", revisao),
  recusar: (numero: number) =>
    pedir<{ numero: number; situacao: "recusado" }>(
      `${item(numero)}/recusa`,
      "POST",
    ),
  excluir: (numero: number) => pedir<void>(item(numero), "DELETE"),
};

export type ClienteDoRoadmap = typeof roadmapClient;
