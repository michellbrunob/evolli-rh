/**
 * T224 (paridade) — pedidos de navegação entre Meus dados e Editar meus
 * dados: qual aba abrir (e se o formulário de formação já vem aberto) e qual
 * seção da edição focar. Vale para UMA montagem: quem lê consome.
 */

export type AbaDeMeusDados =
  | "pessoais"
  | "salarios"
  | "dependentes"
  | "bancarios"
  | "documentos"
  | "formacao";

export const ABAS_DE_MEUS_DADOS: readonly AbaDeMeusDados[] = [
  "pessoais",
  "salarios",
  "dependentes",
  "bancarios",
  "documentos",
  "formacao",
];

export type SecaoDaEdicao =
  "foto" | "contato" | "pessoais" | "endereco" | "emergencia" | "formacao";

let abaPedida: { aba: AbaDeMeusDados; abrirFormacao: boolean } | null = null;
let secaoPedida: SecaoDaEdicao | null = null;

export function pedirAbaDeMeusDados(
  aba: AbaDeMeusDados,
  abrirFormacao = false,
): void {
  abaPedida = { aba, abrirFormacao };
}

export function consumirAbaPedida(): {
  aba: AbaDeMeusDados;
  abrirFormacao: boolean;
} | null {
  const a = abaPedida;
  abaPedida = null;
  return a;
}

export function pedirSecaoDaEdicao(secao: SecaoDaEdicao): void {
  secaoPedida = secao;
}

export function consumirSecaoPedida(): SecaoDaEdicao | null {
  const s = secaoPedida;
  secaoPedida = null;
  return s;
}
