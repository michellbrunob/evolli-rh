/**
 * T218 — as rotas do módulo Desenvolvimento (`#/desenvolvimento…`). Cada
 * tela tem endereço próprio: recarregar, voltar e avançar do navegador e
 * compartilhar o link funcionam. O shell trata tudo o que começa com
 * `#/desenvolvimento` como o destino `desenvolvimento` e entrega a rota ao
 * módulo.
 *
 *   #/desenvolvimento                               lista de PDIs
 *   #/desenvolvimento/modelos[?origem=empresa]      modelos de PDI
 *   #/desenvolvimento/modelos/novo                  novo modelo da empresa
 *   #/desenvolvimento/modelos/<id>                  página do modelo
 *   #/desenvolvimento/modelos/<id>/editar           editar modelo da empresa
 *   #/desenvolvimento/pdis/novo[?colaborador&modelo] assistente Novo PDI
 *   #/desenvolvimento/pdis/<id>/rascunho            assistente com o rascunho
 *   #/desenvolvimento/pdis/<id>                     página do PDI
 */

export type OrigemDosModelos = "sistema" | "empresa";

export type RotaDeDesenvolvimento =
  | { readonly tela: "lista" }
  | { readonly tela: "modelos"; readonly origem: OrigemDosModelos }
  | { readonly tela: "novoModelo" }
  | { readonly tela: "modelo"; readonly id: string }
  | { readonly tela: "editarModelo"; readonly id: string }
  | {
      readonly tela: "novoPdi";
      readonly colaboradorId?: string;
      readonly modeloId?: string;
    }
  | { readonly tela: "rascunho"; readonly id: string }
  | { readonly tela: "pdi"; readonly id: string };

export const ROTA_DA_LISTA_DE_PDIS: RotaDeDesenvolvimento = { tela: "lista" };

const PREFIXO = "#/desenvolvimento";
const PREFIXO_COM_BARRA = "#/desenvolvimento/";
const PREFIXO_COM_BUSCA = "#/desenvolvimento?";

const parte = (t: string) => {
  try {
    return decodeURIComponent(t);
  } catch {
    return null;
  }
};

/** A rota do fragmento, ou `null` se ele não é do módulo. */
export function rotaDeDesenvolvimentoDoFragmento(
  fragmento: string,
): RotaDeDesenvolvimento | null {
  if (
    fragmento !== PREFIXO &&
    !fragmento.startsWith(PREFIXO_COM_BARRA) &&
    !fragmento.startsWith(PREFIXO_COM_BUSCA)
  )
    return null;
  const [caminho = "", busca = ""] = fragmento.slice(PREFIXO.length).split("?");
  const pedacos = caminho.split("/").filter(Boolean).map(parte);
  if (pedacos.some((p) => p === null || p === "")) return null;
  const p = pedacos as string[];
  const query = new URLSearchParams(busca);
  if (p.length === 0) return ROTA_DA_LISTA_DE_PDIS;
  if (p[0] === "modelos") {
    if (p.length === 1)
      return {
        tela: "modelos",
        origem: query.get("origem") === "empresa" ? "empresa" : "sistema",
      };
    if (p.length === 2)
      return p[1] === "novo"
        ? { tela: "novoModelo" }
        : { tela: "modelo", id: p[1]! };
    if (p.length === 3 && p[2] === "editar" && p[1] !== "novo")
      return { tela: "editarModelo", id: p[1]! };
    return null;
  }
  if (p[0] === "pdis") {
    if (p.length === 2 && p[1] === "novo") {
      const colaboradorId = query.get("colaborador");
      const modeloId = query.get("modelo");
      return {
        tela: "novoPdi",
        ...(colaboradorId ? { colaboradorId } : {}),
        ...(modeloId ? { modeloId } : {}),
      };
    }
    if (p.length === 2) return { tela: "pdi", id: p[1]! };
    if (p.length === 3 && p[2] === "rascunho" && p[1] !== "novo")
      return { tela: "rascunho", id: p[1]! };
    return null;
  }
  return null;
}

const enc = encodeURIComponent;

/** O fragmento canônico da rota. */
export function fragmentoDaRotaDeDesenvolvimento(
  rota: RotaDeDesenvolvimento,
): string {
  switch (rota.tela) {
    case "lista":
      return PREFIXO;
    case "modelos":
      return rota.origem === "empresa"
        ? `${PREFIXO}/modelos?origem=empresa`
        : `${PREFIXO}/modelos`;
    case "novoModelo":
      return `${PREFIXO}/modelos/novo`;
    case "modelo":
      return `${PREFIXO}/modelos/${enc(rota.id)}`;
    case "editarModelo":
      return `${PREFIXO}/modelos/${enc(rota.id)}/editar`;
    case "novoPdi": {
      const q = new URLSearchParams();
      if (rota.colaboradorId) q.set("colaborador", rota.colaboradorId);
      if (rota.modeloId) q.set("modelo", rota.modeloId);
      const qs = q.toString();
      return `${PREFIXO}/pdis/novo${qs ? `?${qs}` : ""}`;
    }
    case "rascunho":
      return `${PREFIXO}/pdis/${enc(rota.id)}/rascunho`;
    case "pdi":
      return `${PREFIXO}/pdis/${enc(rota.id)}`;
  }
}
