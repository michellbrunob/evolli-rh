/**
 * T238 — as rotas do módulo Suporte (`#/suporte…`). O shell trata todas como
 * o destino `suporte`; a tela escolhe a página pelo endereço.
 *
 *   #/suporte                                  lista (ou caixa da equipe)
 *   #/suporte/novo[?tipo=&area=&mensagem=]     abrir chamado (R-180)
 *   #/suporte/<numero>                         o chamado (R-183)
 *
 * `#/suporte/avaliar/<token>` é a página pública da avaliação (R-189), fora
 * do shell: não é rota deste módulo.
 */
import type { AreaDoSuporte, TipoDeChamado } from "../../api/suporteClient";
import { AREAS_DO_SUPORTE, TIPOS_DE_CHAMADO } from "../../api/suporteClient";

export const ROTA_DO_SUPORTE = "#/suporte";
export const ROTA_DO_NOVO_CHAMADO = "#/suporte/novo";

export interface PreenchimentoDoNovo {
  readonly tipo?: TipoDeChamado;
  readonly area?: AreaDoSuporte;
  readonly mensagem?: string;
}

export type RotaDeSuporte =
  | { readonly tela: "lista" }
  | { readonly tela: "novo"; readonly preenchimento: PreenchimentoDoNovo }
  | { readonly tela: "chamado"; readonly numero: number };

const ehTipo = (v: string | null): v is TipoDeChamado =>
  TIPOS_DE_CHAMADO.some((t) => t.valor === v);
const ehArea = (v: string | null): v is AreaDoSuporte =>
  AREAS_DO_SUPORTE.some((a) => a.valor === v);

/** A rota do Suporte no fragmento, ou `null` se não é dele. */
export function rotaDeSuporteDoFragmento(
  fragmento: string,
): RotaDeSuporte | null {
  const [caminhoBruto = "", busca = ""] = fragmento.split("?", 2);
  const caminho = caminhoBruto.replace(/\/$/, "");
  if (caminho === ROTA_DO_SUPORTE) return { tela: "lista" };
  if (caminho === ROTA_DO_NOVO_CHAMADO) {
    const p = new URLSearchParams(busca);
    const tipo = p.get("tipo");
    const area = p.get("area");
    const mensagem = (p.get("mensagem") ?? "").slice(0, 2000);
    return {
      tela: "novo",
      preenchimento: {
        ...(ehTipo(tipo) ? { tipo } : {}),
        ...(ehArea(area) ? { area } : {}),
        ...(mensagem ? { mensagem } : {}),
      },
    };
  }
  const m = /^#\/suporte\/([1-9]\d{0,8})$/.exec(caminho);
  if (m) return { tela: "chamado", numero: Number(m[1]) };
  return null;
}

export function fragmentoDoChamado(numero: number): string {
  return `${ROTA_DO_SUPORTE}/${numero}`;
}

/** R-180 — o endereço do novo chamado já preenchido (ex.: de outra tela). */
export function fragmentoDoNovoChamado(p: PreenchimentoDoNovo = {}): string {
  const busca = new URLSearchParams();
  if (p.tipo) busca.set("tipo", p.tipo);
  if (p.area) busca.set("area", p.area);
  if (p.mensagem) busca.set("mensagem", p.mensagem);
  const s = busca.toString();
  return s ? `${ROTA_DO_NOVO_CHAMADO}?${s}` : ROTA_DO_NOVO_CHAMADO;
}
