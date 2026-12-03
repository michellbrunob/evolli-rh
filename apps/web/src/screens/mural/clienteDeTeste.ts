/**
 * T225 — um cliente do mural em memória, para os testes das telas que
 * mostram o mural (Início do Portal, página do RH). Dados sintéticos.
 */
import type {
  ClienteDoMural,
  LadoDoMural,
  PaginaDoMural,
  PublicacaoDoMural,
} from "../../api/muralClient";

export function publicacaoDeTeste(
  extra: Partial<PublicacaoDoMural> = {},
): PublicacaoDoMural {
  return {
    id: "p1",
    tipo: "comunicado",
    titulo: "Boas-vindas",
    texto: "Olá, **time**!",
    leitura: null,
    fixada: false,
    criadoEm: new Date().toISOString(),
    editadoEm: null,
    anexo: null,
    evento: null,
    enquete: null,
    curtidas: { total: 0, euCurti: false },
    comentarios: 0,
    visualizacoes: 0,
    ...extra,
  };
}

export function clienteDeTeste(
  lado: LadoDoMural,
  pagina: Partial<PaginaDoMural> = {},
  extra: Partial<ClienteDoMural> = {},
): ClienteDoMural {
  const resolve =
    <T>(v: T) =>
    () =>
      Promise.resolve(v);
  const base: ClienteDoMural = {
    lado,
    listar: resolve({
      empresa: { nome: "Empresa Sintética" },
      itens: [],
      pagina: 1,
      temMais: false,
      ...pagina,
    }),
    eventos: resolve([]),
    urlDoAnexo: (id) => `/arquivo/${id}`,
    curtir: resolve({ total: 1, euCurti: true }),
    comentarios: resolve([]),
    comentar: () => Promise.reject(new Error("sem")),
    editarComentario: () => Promise.reject(new Error("sem")),
    excluirComentario: resolve(undefined),
    imagemFixada: resolve({ imagem: null }),
    urlDaImagemFixada: (v) => `/imagem?v=${v}`,
    votar: () => Promise.reject(new Error("sem")),
    responderPresenca: () => Promise.reject(new Error("sem")),
    visualizar: resolve(undefined),
    marcarVisita: resolve(undefined),
    alcance: resolve({ comConta: 2, vagas: 100, foraDaCota: 0 }),
    confirmarLeitura: () => Promise.reject(new Error("sem")),
    publicar: () => Promise.reject(new Error("sem")),
    editar: () => Promise.reject(new Error("sem")),
    fixar: () => Promise.reject(new Error("sem")),
    encerrarEnquete: () => Promise.reject(new Error("sem")),
    excluir: resolve(undefined),
    interacoes: resolve({ anonima: null, pessoas: [] }),
    descartarAnexo: resolve(undefined),
    linkDaImagem: resolve({ imagem: null }),
    removerImagem: resolve(undefined),
  };
  return { ...base, ...extra };
}
