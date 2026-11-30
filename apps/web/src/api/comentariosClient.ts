/**
 * T219 — Comentários da ficha do colaborador: o contrato de
 * `/v1/colaboradores/:id/comentarios` (apêndice de
 * `docs/decisions/t219-comentarios-ficha.md`).
 *
 * Só RH e DP. Escritas levam CSRF (com uma repetição quando o token ficou
 * desatualizado); nada usa o cache do navegador. `podeEditar` e
 * `podeExcluir` vêm do servidor, que decide cada requisição.
 */
import { ApiError } from "./colaboradoresClient";
import {
  clearCsrfToken,
  getCsrfToken,
  refreshCsrfToken,
  repetirSeTokenDesatualizado,
} from "./csrfClient";

export interface AutorDoComentario {
  readonly nome: string;
  readonly iniciais: string;
  /** Só quando o autor é quem está vendo (foto da própria conta). */
  readonly fotoVersao: string | null;
}

export interface Comentario {
  readonly id: string;
  /** HTML limpo no servidor (p, br, strong, em, u, a). */
  readonly conteudo: string;
  readonly autor: AutorDoComentario;
  readonly criadoEm: string;
  readonly editadoEm: string | null;
  readonly doAutor: boolean;
  readonly podeEditar: boolean;
  readonly podeExcluir: boolean;
}

export interface ListaDeComentarios {
  readonly itens: readonly Comentario[];
  readonly total: number;
  readonly pagina: number;
  readonly porPagina: number;
  readonly autorAtual: AutorDoComentario;
}

/** Limite de texto visível do comentário (o servidor confere de novo). */
export const LIMITE_DO_COMENTARIO = 5000;

export interface ServicoDeComentarios {
  listar(colaboradorId: string, pagina?: number): Promise<ListaDeComentarios>;
  criar(colaboradorId: string, conteudo: string): Promise<Comentario>;
  editar(
    colaboradorId: string,
    comentarioId: string,
    conteudo: string,
  ): Promise<Comentario>;
  excluir(colaboradorId: string, comentarioId: string): Promise<void>;
}

type Metodo = "GET" | "POST" | "PATCH" | "DELETE";

async function pedir<T>(
  rota: string,
  metodo: Metodo,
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
        ...(escrita
          ? { "x-csrf-token": getCsrfToken() ?? (await refreshCsrfToken()) }
          : {}),
      },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    });
  const res = escrita
    ? await repetirSeTokenDesatualizado(enviar)
    : await enviar();
  if (res.status === 401) clearCsrfToken();
  if (!res.ok) {
    const erro: unknown = await res.json().catch(() => ({}));
    throw new ApiError(res.status, "Erro na requisição.", erro);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const id = encodeURIComponent;
const base = (colaboradorId: string) =>
  `/colaboradores/${id(colaboradorId)}/comentarios`;

export const servicoDeComentariosDoServidor: ServicoDeComentarios = {
  listar: (colaboradorId, pagina = 1) =>
    pedir<ListaDeComentarios>(
      `${base(colaboradorId)}${pagina > 1 ? `?pagina=${pagina}` : ""}`,
      "GET",
    ),
  criar: (colaboradorId, conteudo) =>
    pedir<Comentario>(base(colaboradorId), "POST", { conteudo }),
  editar: (colaboradorId, comentarioId, conteudo) =>
    pedir<Comentario>(`${base(colaboradorId)}/${id(comentarioId)}`, "PATCH", {
      conteudo,
    }),
  excluir: (colaboradorId, comentarioId) =>
    pedir<void>(`${base(colaboradorId)}/${id(comentarioId)}`, "DELETE"),
};
