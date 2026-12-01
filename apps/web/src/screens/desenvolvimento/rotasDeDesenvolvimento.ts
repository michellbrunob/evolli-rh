/**
 * T218 — as rotas do módulo Desenvolvimento (`#/desenvolvimento…`). Cada
 * tela tem endereço próprio: recarregar, voltar e avançar do navegador e
 * compartilhar o link funcionam. O shell trata tudo o que começa com
 * `#/desenvolvimento` como o destino `desenvolvimento` e entrega a rota ao
 * módulo.
 *
 *   #/desenvolvimento                               lista de PDIs
 *   #/desenvolvimento/indicadores                   indicadores de PDI
 *   #/desenvolvimento/modelos[?origem=empresa][&colaborador] modelos de PDI
 *   #/desenvolvimento/modelos/novo                  novo modelo da empresa
 *   #/desenvolvimento/modelos/<id>[?colaborador]    página do modelo
 *   #/desenvolvimento/modelos/<id>/editar           editar modelo da empresa
 *   #/desenvolvimento/pdis/novo[?colaborador&modelo&anterior] assistente
 *
 * `colaborador` nos modelos: a galeria foi aberta pela ficha da pessoa e
 * "Usar em um PDI" já leva a pessoa escolhida. `anterior`: o próximo PDI
 * depois de um concluído (o rascunho só nasce ao avançar a etapa 1).
 *   #/desenvolvimento/pdis/<id>/rascunho            assistente com o rascunho
 *   #/desenvolvimento/pdis/<id>                     página do PDI
 *
 * T222 — Reuniões 1:1:
 *   #/desenvolvimento/1a1                           aba Reuniões 1:1
 *   #/desenvolvimento/1a1/nova[?colaborador]        registrar 1:1
 *   #/desenvolvimento/1a1/lembrete                  lembrar gestores
 *   #/desenvolvimento/1a1/pessoas/<id>              histórico da pessoa
 *   #/desenvolvimento/1a1/<id>                      página da 1:1
 */

export type OrigemDosModelos = "sistema" | "empresa";

export type RotaDeDesenvolvimento =
  | { readonly tela: "lista" }
  /** P2-05: a página "Indicadores de PDI". */
  | { readonly tela: "indicadores" }
  | {
      readonly tela: "modelos";
      readonly origem: OrigemDosModelos;
      readonly colaboradorId?: string;
    }
  | { readonly tela: "novoModelo" }
  | {
      readonly tela: "modelo";
      readonly id: string;
      readonly colaboradorId?: string;
    }
  | { readonly tela: "editarModelo"; readonly id: string }
  | {
      readonly tela: "novoPdi";
      readonly colaboradorId?: string;
      readonly modeloId?: string;
      readonly anteriorId?: string;
      /** P2-03: a pré-etapa "Como começar" com "Do zero" já marcado. */
      readonly comecar?: "zero";
      /** P2-12: "Duplicar para outra pessoa" abre o assistente com a cópia. */
      readonly copiaDeId?: string;
    }
  | { readonly tela: "rascunho"; readonly id: string }
  | {
      readonly tela: "pdi";
      readonly id: string;
      /** Rodada final T222: o ⋯ da linha abre o registro do acompanhamento. */
      readonly abrir?: "acompanhamento";
    }
  // T222 — Reuniões 1:1.
  | { readonly tela: "reunioes" }
  | { readonly tela: "novaReuniao"; readonly colaboradorId?: string }
  | { readonly tela: "lembrete1a1" }
  | { readonly tela: "historico1a1"; readonly colaboradorId: string }
  | { readonly tela: "reuniao"; readonly id: string };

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
  if (p.length === 1 && p[0] === "indicadores") return { tela: "indicadores" };
  if (p[0] === "modelos") {
    const pessoa = query.get("colaborador");
    const comPessoa = pessoa ? { colaboradorId: pessoa } : {};
    if (p.length === 1)
      return {
        tela: "modelos",
        origem: query.get("origem") === "empresa" ? "empresa" : "sistema",
        ...comPessoa,
      };
    if (p.length === 2)
      return p[1] === "novo"
        ? { tela: "novoModelo" }
        : { tela: "modelo", id: p[1]!, ...comPessoa };
    if (p.length === 3 && p[2] === "editar" && p[1] !== "novo")
      return { tela: "editarModelo", id: p[1]! };
    return null;
  }
  if (p[0] === "1a1") {
    if (p.length === 1) return { tela: "reunioes" };
    if (p.length === 2 && p[1] === "nova") {
      const c = query.get("colaborador");
      return { tela: "novaReuniao", ...(c ? { colaboradorId: c } : {}) };
    }
    if (p.length === 2 && p[1] === "lembrete") return { tela: "lembrete1a1" };
    if (p.length === 2 && p[1] !== "pessoas")
      return { tela: "reuniao", id: p[1]! };
    if (p.length === 3 && p[1] === "pessoas")
      return { tela: "historico1a1", colaboradorId: p[2]! };
    return null;
  }
  if (p[0] === "pdis") {
    if (p.length === 2 && p[1] === "novo") {
      const colaboradorId = query.get("colaborador");
      const modeloId = query.get("modelo");
      const anteriorId = query.get("anterior");
      return {
        tela: "novoPdi",
        ...(colaboradorId ? { colaboradorId } : {}),
        ...(modeloId ? { modeloId } : {}),
        ...(anteriorId ? { anteriorId } : {}),
        ...(query.get("comecar") === "zero"
          ? { comecar: "zero" as const }
          : {}),
        ...(query.get("copia") ? { copiaDeId: query.get("copia")! } : {}),
      };
    }
    if (p.length === 2)
      return query.get("abrir") === "acompanhamento"
        ? { tela: "pdi", id: p[1]!, abrir: "acompanhamento" }
        : { tela: "pdi", id: p[1]! };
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
    case "indicadores":
      return `${PREFIXO}/indicadores`;
    case "modelos": {
      const q = new URLSearchParams();
      if (rota.origem === "empresa") q.set("origem", "empresa");
      if (rota.colaboradorId) q.set("colaborador", rota.colaboradorId);
      const qs = q.toString();
      return `${PREFIXO}/modelos${qs ? `?${qs}` : ""}`;
    }
    case "novoModelo":
      return `${PREFIXO}/modelos/novo`;
    case "modelo":
      return `${PREFIXO}/modelos/${enc(rota.id)}${
        rota.colaboradorId ? `?colaborador=${enc(rota.colaboradorId)}` : ""
      }`;
    case "editarModelo":
      return `${PREFIXO}/modelos/${enc(rota.id)}/editar`;
    case "novoPdi": {
      const q = new URLSearchParams();
      if (rota.colaboradorId) q.set("colaborador", rota.colaboradorId);
      if (rota.modeloId) q.set("modelo", rota.modeloId);
      if (rota.anteriorId) q.set("anterior", rota.anteriorId);
      if (rota.comecar) q.set("comecar", rota.comecar);
      if (rota.copiaDeId) q.set("copia", rota.copiaDeId);
      const qs = q.toString();
      return `${PREFIXO}/pdis/novo${qs ? `?${qs}` : ""}`;
    }
    case "rascunho":
      return `${PREFIXO}/pdis/${enc(rota.id)}/rascunho`;
    case "pdi":
      return `${PREFIXO}/pdis/${enc(rota.id)}${rota.abrir ? `?abrir=${rota.abrir}` : ""}`;
    case "reunioes":
      return `${PREFIXO}/1a1`;
    case "novaReuniao":
      return `${PREFIXO}/1a1/nova${
        rota.colaboradorId ? `?colaborador=${enc(rota.colaboradorId)}` : ""
      }`;
    case "lembrete1a1":
      return `${PREFIXO}/1a1/lembrete`;
    case "historico1a1":
      return `${PREFIXO}/1a1/pessoas/${enc(rota.colaboradorId)}`;
    case "reuniao":
      return `${PREFIXO}/1a1/${enc(rota.id)}`;
  }
}
