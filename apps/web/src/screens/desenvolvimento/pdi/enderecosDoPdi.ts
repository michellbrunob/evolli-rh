/**
 * T218 — os endereços das telas do módulo Desenvolvimento que a aba da
 * ficha, o assistente e a página do PDI abrem. O formato é o das rotas do
 * módulo (`#/desenvolvimento…`, apêndice B.10 da decisão): quem monta a tela
 * é o shell. Ids são UUID (não são dado pessoal); nunca nome ou busca.
 */
const PREFIXO = "#/desenvolvimento";
const enc = encodeURIComponent;

export const enderecoDaListaDePdis = () => PREFIXO;

export function enderecoDoNovoPdi(
  opcoes: {
    readonly colaboradorId?: string | null;
    readonly modeloId?: string | null;
    /** P2-03: abre a pré-etapa com "Do zero" já marcado. */
    readonly doZero?: boolean;
  } = {},
): string {
  const q = new URLSearchParams();
  if (opcoes.colaboradorId) q.set("colaborador", opcoes.colaboradorId);
  if (opcoes.modeloId) q.set("modelo", opcoes.modeloId);
  if (opcoes.doZero) q.set("comecar", "zero");
  const qs = q.toString();
  return `${PREFIXO}/pdis/novo${qs ? `?${qs}` : ""}`;
}

export const enderecoDoRascunho = (pdiId: string) =>
  `${PREFIXO}/pdis/${enc(pdiId)}/rascunho`;

export const enderecoDoPdi = (pdiId: string) => `${PREFIXO}/pdis/${enc(pdiId)}`;

/** A galeria de modelos, já com a pessoa escolhida (vem da ficha). */
export const enderecoDosModelos = (colaboradorId?: string | null) =>
  colaboradorId
    ? `${PREFIXO}/modelos?colaborador=${enc(colaboradorId)}`
    : `${PREFIXO}/modelos`;

/** A ficha da pessoa, na aba Desenvolvimento. */
export const enderecoDaFicha = (colaboradorId: string) =>
  `#/pessoas/colaboradores/${enc(colaboradorId)}/desenvolvimento`;

/** Rascunho abre o assistente; os demais, a página do PDI. */
export const enderecoDoItem = (pdi: {
  readonly id: string;
  readonly estado: string;
}) =>
  pdi.estado === "rascunho"
    ? enderecoDoRascunho(pdi.id)
    : enderecoDoPdi(pdi.id);

/** Navegação padrão: troca o fragmento (o shell monta a tela). */
export function irPara(endereco: string): void {
  window.location.hash = endereco;
}
