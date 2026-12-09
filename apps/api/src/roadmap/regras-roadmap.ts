/**
 * T241 — regras puras do Roadmap (docs/decisions/t241-roadmap.md). Sem
 * banco nem HTTP: a conferência da sugestão (R-215) e da revisão do master
 * (R-218) e as situações do quadro (R-212, R-216, D4).
 */

export const SITUACOES_DO_ROADMAP = [
  "pendente",
  "ideias",
  "planejado",
  "em_desenvolvimento",
  "entregue",
  "recusado",
] as const;

export type SituacaoDoRoadmap = (typeof SITUACOES_DO_ROADMAP)[number];

/** As colunas do quadro, nesta ordem (D4). */
export const SITUACOES_DO_QUADRO = [
  "ideias",
  "planejado",
  "em_desenvolvimento",
  "entregue",
] as const satisfies readonly SituacaoDoRoadmap[];

export const LIMITE_DA_SUGESTAO = 500;
export const LIMITE_DO_TITULO = 100;
export const LIMITE_DA_DESCRICAO = 140;

/** Recusa sem campo (vira 422 com o código). */
export class RecusaDoRoadmap extends Error {
  constructor(readonly motivo: string) {
    super(motivo);
    this.name = "RecusaDoRoadmap";
  }
}

/** Erros por campo (vira 422 com `camposDoRoadmap`). */
export class CamposDoRoadmapRecusados extends Error {
  constructor(readonly campos: Readonly<Record<string, string>>) {
    super("campos_recusados");
    this.name = "CamposDoRoadmapRecusados";
  }
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

function ehSituacao(valor: unknown): valor is SituacaoDoRoadmap {
  return (SITUACOES_DO_ROADMAP as readonly unknown[]).includes(valor);
}

/** R-216 — só as quatro colunas aparecem no quadro de quem usa o painel. */
export function estaNoQuadro(situacao: string): boolean {
  return (SITUACOES_DO_QUADRO as readonly string[]).includes(situacao);
}

/** Descrição inicial no limite da revisão; `null` quando o texto cabe no título. */
function resumo(linha: readonly string[]): string | null {
  if (linha.length <= LIMITE_DO_TITULO) return null;
  if (linha.length <= LIMITE_DA_DESCRICAO) return linha.join("");
  const corte = linha.slice(0, LIMITE_DA_DESCRICAO - 1).join("");
  const espaco = corte.lastIndexOf(" ");
  const inteiro =
    espaco > LIMITE_DA_DESCRICAO / 2 ? corte.slice(0, espaco) : corte;
  return `${inteiro.trimEnd()}…`;
}

/**
 * R-215 — a sugestão: 1 a 500 caracteres. O título são os primeiros 100
 * caracteres, numa linha só (quebras e espaços seguidos viram um espaço).
 * A descrição já nasce no limite da revisão (140): vazia quando o texto cabe
 * no título, o texto inteiro quando cabe em 140 e, acima disso, cortada na
 * última palavra inteira com "…". O texto completo fica no original. Conta
 * por caractere: um emoji não é partido ao meio.
 */
export function conferirSugestao(corpo: Record<string, unknown>): {
  texto: string;
  titulo: string;
  descricao: string | null;
} {
  const valor = texto(corpo.texto);
  if (!valor) throw new CamposDoRoadmapRecusados({ texto: "obrigatorio" });
  if (valor.length > LIMITE_DA_SUGESTAO) {
    throw new CamposDoRoadmapRecusados({ texto: "longo_demais" });
  }
  const linha = Array.from(valor.replace(/\s+/g, " ").trim());
  const titulo = linha.slice(0, LIMITE_DO_TITULO).join("").trim();
  return { texto: valor, titulo, descricao: resumo(linha) };
}

/** R-218 — a revisão do master: título, descrição, situação e destaque. */
export function conferirRevisao(corpo: Record<string, unknown>): {
  titulo: string;
  descricao: string | null;
  situacao: SituacaoDoRoadmap;
  destaque: boolean;
} {
  const campos: Record<string, string> = {};
  const titulo = texto(corpo.titulo);
  if (!titulo) campos.titulo = "obrigatorio";
  else if (titulo.length > LIMITE_DO_TITULO) campos.titulo = "longo_demais";
  const descricao = texto(corpo.descricao);
  if (descricao.length > LIMITE_DA_DESCRICAO) campos.descricao = "longo_demais";
  if (!ehSituacao(corpo.situacao)) campos.situacao = "invalida";
  if (typeof corpo.destaque !== "boolean") campos.destaque = "invalido";
  if (Object.keys(campos).length > 0) {
    throw new CamposDoRoadmapRecusados(campos);
  }
  return {
    titulo,
    descricao: descricao || null,
    situacao: corpo.situacao as SituacaoDoRoadmap,
    destaque: corpo.destaque as boolean,
  };
}
