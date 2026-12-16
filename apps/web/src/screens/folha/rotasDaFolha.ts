/**
 * T258 — as rotas da Folha de Pagamento (`#/folha…`). O shell trata todas
 * como o destino `folha-de-pagamento`; a tela escolhe a página pelo endereço.
 *
 *   #/folha[?ano=AAAA]                       as competências do ano
 *   #/folha/configuracao                     quem faz, datas, rubricas, integrações
 *   #/folha/primeira                         a primeira folha (tela única)
 *   #/folha/colunas                          as colunas da empresa
 *   #/folha/<folhaId>/colunas                as colunas, vindo de uma folha
 *   #/folha/<folhaId>                        a folha da competência
 *   #/folha/<folhaId>/pessoas/<folhaPessoaId> a prévia individual
 *   #/folha/<folhaId>/holerites[?tipo=…]     os holerites do mês (entrega 7)
 *   #/folha/<folhaId>/holerites/enviar       o envio dos PDFs da contabilidade
 *   #/folha/<folhaId>/holerites/conferir/<colaboradorId> a conferência
 */
import type { TipoDeHolerite } from "../../api/holeritesClient";

export const ROTA_DA_FOLHA = "#/folha";
export const ROTA_DA_CONFIGURACAO_DA_FOLHA = "#/folha/configuracao";
export const ROTA_DA_PRIMEIRA_FOLHA = "#/folha/primeira";
export const ROTA_DAS_COLUNAS_DA_FOLHA = "#/folha/colunas";

export type RotaDaFolha =
  | { readonly tela: "ano"; readonly ano: number | null }
  | { readonly tela: "configuracao" }
  | { readonly tela: "primeira" }
  | { readonly tela: "colunas"; readonly folhaId: string | null }
  | { readonly tela: "folha"; readonly folhaId: string }
  | {
      readonly tela: "pessoa";
      readonly folhaId: string;
      readonly folhaPessoaId: string;
    }
  | RotaDosHolerites;

export interface RotaDosHolerites {
  readonly tela: "holerites";
  readonly folhaId: string;
  readonly parte: "lista" | "enviar" | "conferir";
  readonly tipo: TipoDeHolerite;
  /** Quem está sendo conferido (só em "conferir"). */
  readonly colaboradorId: string | null;
}

const TIPOS_DE_HOLERITE: readonly TipoDeHolerite[] = [
  "mensal",
  "adiantamento",
  "decimo_primeira",
  "decimo_segunda",
  "ferias",
  "plr",
];

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const FOLHA = new RegExp(`^#/folha/(${UUID})$`, "i");
const COLUNAS = new RegExp(`^#/folha/(${UUID})/colunas$`, "i");
const PESSOA = new RegExp(`^#/folha/(${UUID})/pessoas/(${UUID})$`, "i");

const HOLERITES = new RegExp(
  `^#/folha/(${UUID})/holerites(?:/(enviar)|/conferir/(${UUID}))?$`,
  "i",
);

/** A rota da Folha no fragmento, ou `null` se não é dela. */
export function rotaDaFolhaDoFragmento(fragmento: string): RotaDaFolha | null {
  const [caminhoBruto = "", busca = ""] = fragmento.split("?", 2);
  const caminho = caminhoBruto.replace(/\/$/, "");
  if (caminho === ROTA_DA_FOLHA) {
    const ano = Number(new URLSearchParams(busca).get("ano"));
    return {
      tela: "ano",
      ano: Number.isInteger(ano) && ano >= 2000 && ano <= 2100 ? ano : null,
    };
  }
  if (caminho === ROTA_DA_CONFIGURACAO_DA_FOLHA)
    return { tela: "configuracao" };
  if (caminho === ROTA_DA_PRIMEIRA_FOLHA) return { tela: "primeira" };
  if (caminho === ROTA_DAS_COLUNAS_DA_FOLHA)
    return { tela: "colunas", folhaId: null };
  const col = COLUNAS.exec(caminho);
  if (col) return { tela: "colunas", folhaId: col[1]!.toLowerCase() };
  const p = PESSOA.exec(caminho);
  if (p) {
    return {
      tela: "pessoa",
      folhaId: p[1]!.toLowerCase(),
      folhaPessoaId: p[2]!.toLowerCase(),
    };
  }
  const h = HOLERITES.exec(caminho);
  if (h) {
    const tipo = new URLSearchParams(busca).get("tipo");
    return {
      tela: "holerites",
      folhaId: h[1]!.toLowerCase(),
      parte: h[2] ? "enviar" : h[3] ? "conferir" : "lista",
      tipo: TIPOS_DE_HOLERITE.find((t) => t === tipo) ?? "mensal",
      colaboradorId: h[3]?.toLowerCase() ?? null,
    };
  }
  const f = FOLHA.exec(caminho);
  if (f) return { tela: "folha", folhaId: f[1]!.toLowerCase() };
  return null;
}

export function fragmentoDaRotaDaFolha(rota: RotaDaFolha): string {
  switch (rota.tela) {
    case "ano":
      return rota.ano === null
        ? ROTA_DA_FOLHA
        : `${ROTA_DA_FOLHA}?ano=${rota.ano}`;
    case "configuracao":
      return ROTA_DA_CONFIGURACAO_DA_FOLHA;
    case "primeira":
      return ROTA_DA_PRIMEIRA_FOLHA;
    case "colunas":
      return rota.folhaId === null
        ? ROTA_DAS_COLUNAS_DA_FOLHA
        : `${ROTA_DA_FOLHA}/${rota.folhaId}/colunas`;
    case "folha":
      return `${ROTA_DA_FOLHA}/${rota.folhaId}`;
    case "pessoa":
      return `${ROTA_DA_FOLHA}/${rota.folhaId}/pessoas/${rota.folhaPessoaId}`;
    case "holerites": {
      const parte =
        rota.parte === "conferir" && rota.colaboradorId
          ? `/conferir/${rota.colaboradorId}`
          : rota.parte === "enviar"
            ? "/enviar"
            : "";
      const tipo = rota.tipo === "mensal" ? "" : `?tipo=${rota.tipo}`;
      return `${ROTA_DA_FOLHA}/${rota.folhaId}/holerites${parte}${tipo}`;
    }
  }
}
