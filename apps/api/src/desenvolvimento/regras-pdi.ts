import {
  ehDiaUtil,
  somarDias,
  somarMeses,
  type Dia,
} from "../pessoas/ausencias/calculo-ausencias";
import {
  CADENCIAS_PDI,
  CATEGORIAS_PADRAO,
  CHAVES_CATEGORIA_PADRAO,
  DIAS_ANTES_DO_LEMBRETE,
  DIAS_SEM_ACOMPANHAMENTO,
  FOCOS_COM_CARGO,
  LIMITES_PDI,
  type CadenciaPdi,
  type EstadoEntregavel,
  type EstadoPdi,
  type FocoPdi,
  type ResultadoPonto,
} from "./pdi.tipos";

/**
 * T218 — regras puras do PDI (sem banco nem HTTP): pesos, progresso,
 * prazos, transições de estado, conferência do plano, pendências para
 * ativar, datas das conversas e o plano do próximo PDI.
 */

// ---------------------------------------------------------------------------
// Pesos dos entregáveis

/**
 * Divide `total` em `partes` inteiras o mais iguais possível; o resto vai
 * para as primeiras (100 em 3 → 34, 33, 33).
 */
export function distribuir(total: number, partes: number): number[] {
  if (partes <= 0) return [];
  const base = Math.floor(total / partes);
  const resto = total - base * partes;
  return Array.from({ length: partes }, (_, i) => base + (i < resto ? 1 : 0));
}

/** Pesos iguais que somam 100 (ao adicionar ou remover entregável). */
export function dividirPesos(quantidade: number): number[] {
  return distribuir(100, quantidade);
}

export interface PesoDoEntregavel {
  peso: number;
  pesoManual: boolean;
}

/**
 * Edição de um peso à mão: o editado fica com o valor (entre 1 e o máximo
 * que deixa pelo menos 1 para cada um dos demais) e marcado "editado à
 * mão"; os demais dividem o restante igualmente. Total sempre 100.
 */
export function rebalancearPesos(
  atuais: readonly PesoDoEntregavel[],
  indice: number,
  valor: number,
): PesoDoEntregavel[] {
  const n = atuais.length;
  if (n === 0 || indice < 0 || indice >= n)
    return atuais.map((p) => ({ ...p }));
  if (n === 1) return [{ peso: 100, pesoManual: false }];
  const maximo = 100 - (n - 1);
  const editado = Math.min(maximo, Math.max(1, Math.round(valor)));
  const demais = distribuir(100 - editado, n - 1);
  let j = 0;
  return atuais.map((p, i) =>
    i === indice
      ? { peso: editado, pesoManual: true }
      : { peso: demais[j++]!, pesoManual: false },
  );
}

/** "Dividir igualmente": pesos iguais, sem a marca de edição à mão. */
export function dividirIgualmente(quantidade: number): PesoDoEntregavel[] {
  return dividirPesos(quantidade).map((peso) => ({ peso, pesoManual: false }));
}

// ---------------------------------------------------------------------------
// Progresso (D10: o PDI e a categoria são a média simples dos pontos)

/** Progresso do ponto = soma dos pesos dos entregáveis concluídos. */
export function progressoDoPonto(
  entregaveis: readonly { peso: number; estado: EstadoEntregavel }[],
): number {
  const soma = entregaveis
    .filter((e) => e.estado === "concluido")
    .reduce((t, e) => t + e.peso, 0);
  return Math.min(100, soma);
}

/** Média simples arredondada (0 quando não há valores). */
export function mediaSimples(valores: readonly number[]): number {
  if (valores.length === 0) return 0;
  return Math.round(valores.reduce((t, v) => t + v, 0) / valores.length);
}

export type EstadoDoPrazo = "sem_prazo" | "concluido" | "vencido" | "no_prazo";

/** Dias entre dois dias civis (`b - a`). */
export function diasEntre(a: Dia, b: Dia): number {
  return Math.round(
    (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5,
  );
}

/**
 * Situação do prazo de um ponto: vencido = prazo antes de hoje e progresso
 * abaixo de 100. `dias`: há quantos dias venceu, ou em quantos vence.
 */
export function situacaoDoPrazo(
  prazo: Dia | null,
  progresso: number,
  hoje: Dia,
): { estado: EstadoDoPrazo; dias: number | null } {
  if (progresso >= 100) return { estado: "concluido", dias: null };
  if (!prazo) return { estado: "sem_prazo", dias: null };
  if (prazo < hoje) return { estado: "vencido", dias: diasEntre(prazo, hoje) };
  return { estado: "no_prazo", dias: diasEntre(hoje, prazo) };
}

/** Sugestão do resultado do ponto ao concluir: 100% atingido; 0 não. */
export function sugerirResultado(progresso: number): ResultadoPonto {
  if (progresso >= 100) return "atingido";
  if (progresso > 0) return "parcial";
  return "nao_atingido";
}

// ---------------------------------------------------------------------------
// Período

/**
 * O fim pela duração: o mesmo dia N meses depois do início (30/11 + 3
 * meses = 28/02, com o fim de mês ajustado).
 */
export function fimPelaDuracao(inicio: Dia, meses: number): Dia {
  return somarMeses(inicio, meses);
}

/** Duração em meses (arredondada para cima; mínimo 1). */
export function duracaoEmMeses(inicio: Dia, fim: Dia): number {
  let m = 1;
  while (somarMeses(inicio, m) < fim && m < 1200) m += 1;
  return m;
}

/** "Mês X de Y" (0 antes do início; no máximo Y). */
export function mesDoPdi(
  inicio: Dia,
  fim: Dia,
  hoje: Dia,
): { mesAtual: number; meses: number } {
  const meses = duracaoEmMeses(inicio, fim);
  if (hoje < inicio) return { mesAtual: 0, meses };
  let m = 1;
  while (somarMeses(inicio, m) <= hoje && m < meses) m += 1;
  return { mesAtual: m, meses };
}

/** Prazo relativo de modelo ("até o Nº mês"): o dia antes de início + N meses. */
export function prazoRelativo(inicio: Dia, mes: number): Dia {
  return somarDias(somarMeses(inicio, mes), -1);
}

// ---------------------------------------------------------------------------
// Conversas

/**
 * O intervalo entre conversas: quinzenal = 15 dias; mensal e bimestral, 1 e
 * 2 meses (P2-02).
 */
const INTERVALO_DA_CADENCIA: Readonly<
  Record<CadenciaPdi, { dias: number; meses: number }>
> = {
  quinzenal: { dias: 15, meses: 0 },
  mensal: { dias: 0, meses: 1 },
  bimestral: { dias: 0, meses: 2 },
};

export function diaUtilDoPdi(dia: Dia, feriados: ReadonlySet<Dia>): boolean {
  return ehDiaUtil(dia) && !feriados.has(dia);
}

/**
 * Quantas conversas cabem no período: a duração (em meses, arredondada para
 * cima) dividida pelo intervalo — 3 meses: quinzenal 6, mensal 3,
 * bimestral 1; 6 meses quinzenal 12. Pelo menos 1.
 */
export function quantidadeDeConversas(
  inicio: Dia,
  fim: Dia,
  cadencia: CadenciaPdi,
): number {
  if (fim < inicio) return 0;
  const meses = duracaoEmMeses(inicio, fim);
  if (cadencia === "quinzenal") return meses * 2;
  if (cadencia === "mensal") return meses;
  return Math.max(1, Math.floor(meses / 2));
}

/**
 * A agenda pela cadência, ancorada no FIM (a última conversa encerra o
 * PDI): do fim para trás, um intervalo por vez, na quantidade que cabe.
 * Sábado, domingo, feriado nacional e feriado local recuam para o útil
 * anterior; se o recuo passar do início, avança para o próximo útil.
 * Em ordem cronológica, sem datas repetidas.
 */
export function agendaPelaCadencia(p: {
  inicio: Dia;
  fim: Dia;
  cadencia: CadenciaPdi;
  feriados?: ReadonlySet<Dia>;
}): Dia[] {
  const feriados = p.feriados ?? new Set<Dia>();
  const passo = INTERVALO_DA_CADENCIA[p.cadencia];
  const n = Math.min(60, quantidadeDeConversas(p.inicio, p.fim, p.cadencia));
  const datas: Dia[] = [];
  for (let k = 0; k < n; k += 1) {
    const base =
      passo.meses > 0
        ? somarMeses(p.fim, -k * passo.meses)
        : somarDias(p.fim, -k * passo.dias);
    if (base < p.inicio) break;
    let d = base;
    while (!diaUtilDoPdi(d, feriados)) d = somarDias(d, -1);
    if (d < p.inicio) {
      d = base;
      while (!diaUtilDoPdi(d, feriados)) d = somarDias(d, 1);
      if (d > p.fim) continue;
    }
    const posterior = datas[datas.length - 1];
    if (posterior !== undefined && d >= posterior) continue;
    datas.push(d);
  }
  return datas.reverse();
}

/** A 1ª conversa sugerida: a primeira da agenda ancorada no fim. */
export function primeiraConversaSugerida(
  inicio: Dia,
  fim: Dia,
  cadencia: CadenciaPdi,
  feriados?: ReadonlySet<Dia>,
): Dia | null {
  return (
    agendaPelaCadencia({
      inicio,
      fim,
      cadencia,
      feriados: feriados ?? new Set<Dia>(),
    })[0] ?? null
  );
}

/**
 * Datas das conversas: a agenda ancorada no fim (`agendaPelaCadencia`).
 * Com a 1ª conversa escolhida à mão, ela abre a agenda (no dia útil, pelo
 * mesmo recuo) e seguem as datas ancoradas depois dela. Sem início, a 1ª
 * conversa faz as vezes dele. No máximo 60.
 */
export function datasDasConversas(p: {
  inicio?: Dia | null;
  primeira?: Dia | null;
  fim: Dia;
  cadencia: CadenciaPdi;
  feriados?: ReadonlySet<Dia>;
}): Dia[] {
  const feriados = p.feriados ?? new Set<Dia>();
  const inicio = p.inicio ?? p.primeira;
  if (!inicio || p.fim < inicio) return [];
  const ancoradas = agendaPelaCadencia({
    inicio,
    fim: p.fim,
    cadencia: p.cadencia,
    feriados,
  });
  if (!p.primeira) return ancoradas;
  if (p.primeira > p.fim) return [];
  let primeira = p.primeira;
  while (!diaUtilDoPdi(primeira, feriados)) primeira = somarDias(primeira, -1);
  if (primeira < inicio) {
    primeira = p.primeira;
    while (!diaUtilDoPdi(primeira, feriados)) primeira = somarDias(primeira, 1);
    if (primeira > p.fim) return ancoradas;
  }
  return [primeira, ...ancoradas.filter((d) => d > primeira)].slice(0, 60);
}

// ---------------------------------------------------------------------------
// Estados e ações

export type AcaoPdi =
  | "ativar"
  | "pausar"
  | "retomar"
  | "concluir"
  | "cancelar"
  | "arquivar"
  // Revisão T222 (menus, item 1): o arquivado volta ao estado anterior.
  | "desarquivar"
  | "excluir"
  | "editar_dados"
  | "editar_plano"
  | "conduzir"
  | "conversar"
  | "comentar"
  | "anexar";

const ESTADOS_DA_ACAO: Readonly<Record<AcaoPdi, readonly EstadoPdi[]>> = {
  ativar: ["rascunho"],
  pausar: ["em_andamento"],
  retomar: ["pausado"],
  concluir: ["em_andamento", "pausado"],
  // P2-07: o rascunho também pode ser cancelado (fica no histórico).
  cancelar: ["rascunho", "em_andamento", "pausado"],
  arquivar: ["concluido", "cancelado"],
  desarquivar: ["concluido", "cancelado"],
  excluir: ["rascunho"],
  editar_dados: ["rascunho", "em_andamento", "pausado"],
  editar_plano: ["rascunho", "em_andamento", "pausado"],
  // P2-08: no pausado, os entregáveis continuam conduzíveis.
  conduzir: ["em_andamento", "pausado"],
  // Registrar, agendar e mudar conversas continua no pausado (P1-08).
  conversar: ["em_andamento", "pausado"],
  comentar: ["em_andamento", "pausado"],
  anexar: ["rascunho", "em_andamento", "pausado"],
};

/** A ação é permitida no estado? Arquivado: só desarquivar. */
export function acaoPermitida(
  estado: EstadoPdi,
  arquivado: boolean,
  acao: AcaoPdi,
): boolean {
  if (acao === "desarquivar")
    return arquivado && ESTADOS_DA_ACAO.desarquivar.includes(estado);
  if (arquivado) return false;
  return ESTADOS_DA_ACAO[acao].includes(estado);
}

/** As ações permitidas no estado (para a tela esconder o resto). */
export function acoesPermitidas(
  estado: EstadoPdi,
  arquivado: boolean,
): AcaoPdi[] {
  return (Object.keys(ESTADOS_DA_ACAO) as AcaoPdi[]).filter((a) =>
    acaoPermitida(estado, arquivado, a),
  );
}

/** Entregável: transições do gestor/RH (o "entregue" nasce do Portal). */
export type AcaoEntregavel = "concluir" | "reabrir" | "pedir_ajuste";

export function proximoEstadoDoEntregavel(
  atual: EstadoEntregavel,
  acao: AcaoEntregavel,
): EstadoEntregavel | null {
  switch (acao) {
    case "concluir":
      return atual === "pendente" || atual === "para_conferir"
        ? "concluido"
        : null;
    case "reabrir":
      return atual === "concluido" ? "pendente" : null;
    case "pedir_ajuste":
      return atual === "nao_entregue" ? null : "pendente";
  }
}

// ---------------------------------------------------------------------------
// Textos

const DIA_ISO = /^\d{4}-\d{2}-\d{2}$/;

export function diaValido(v: unknown): v is Dia {
  if (typeof v !== "string" || !DIA_ISO.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuidValido(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

// eslint-disable-next-line no-control-regex
const CONTROLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const CONTROLE_LINHA = /[\u0000-\u001f\u007f]/;

/** Link aceito: só `http(s)://` com host, até 2000 caracteres. */
export function linkValido(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const t = v.trim();
  if (t === "" || t.length > LIMITES_PDI.url || CONTROLE_LINHA.test(t)) {
    return false;
  }
  try {
    const u = new URL(t);
    return (u.protocol === "https:" || u.protocol === "http:") && !!u.hostname;
  } catch {
    return false;
  }
}

export type TextoConferido =
  | { ok: true; valor: string | null }
  | { ok: false; motivo: "obrigatorio" | "invalido" };

/**
 * Texto de uma linha (título, nome, motivo): sem controle; espaços das
 * pontas aparados; vazio = `null` (ou `obrigatorio`).
 */
export function conferirLinha(
  v: unknown,
  max: number,
  obrigatorio: boolean,
): TextoConferido {
  if (v === undefined || v === null || v === "") {
    return obrigatorio
      ? { ok: false, motivo: "obrigatorio" }
      : { ok: true, valor: null };
  }
  if (typeof v !== "string") return { ok: false, motivo: "invalido" };
  const t = v.replace(/\s+/g, " ").trim();
  if (t === "") {
    return obrigatorio
      ? { ok: false, motivo: "obrigatorio" }
      : { ok: true, valor: null };
  }
  if ([...t].length > max || CONTROLE_LINHA.test(t)) {
    return { ok: false, motivo: "invalido" };
  }
  return { ok: true, valor: t };
}

const LINK_MARCACAO = /\]\(([^)\s]*)\)/g;

/**
 * Texto com marcação leve (descrição do PDI e do ponto, registro da
 * conversa): Markdown simples (negrito, itálico, listas e links). O
 * servidor guarda como texto — nunca HTML — e recusa caractere de controle
 * e link que não seja `http(s)://` ou `mailto:`.
 */
export function conferirTextoRico(
  v: unknown,
  max: number,
  obrigatorio = false,
): TextoConferido {
  if (v === undefined || v === null) {
    return obrigatorio
      ? { ok: false, motivo: "obrigatorio" }
      : { ok: true, valor: null };
  }
  if (typeof v !== "string") return { ok: false, motivo: "invalido" };
  const t = v.replace(/\r\n?/g, "\n").trim();
  if (t === "") {
    return obrigatorio
      ? { ok: false, motivo: "obrigatorio" }
      : { ok: true, valor: null };
  }
  if ([...t].length > max || CONTROLE.test(t)) {
    return { ok: false, motivo: "invalido" };
  }
  for (const m of t.matchAll(LINK_MARCACAO)) {
    const alvo = m[1] ?? "";
    if (!linkValido(alvo) && !/^mailto:[^\s@]+@[^\s@]+$/i.test(alvo)) {
      return { ok: false, motivo: "invalido" };
    }
  }
  return { ok: true, valor: t };
}

// ---------------------------------------------------------------------------
// Plano (categorias → pontos → entregáveis)

/** Caminho de um campo do plano, montado só com índices numéricos. */
export type CaminhoDoPlano = string & { readonly __caminhoDoPlano: true };

export function caminhoDoPlano(
  ...partes: readonly (string | number)[]
): CaminhoDoPlano {
  let s = "plano";
  for (const p of partes) s += typeof p === "number" ? `[${p}]` : `.${p}`;
  return s as CaminhoDoPlano;
}

export type MotivoDoPlano =
  | "obrigatorio"
  | "invalido"
  | "repetida"
  | "limite"
  | "sem_entregaveis"
  | "soma_diferente_de_100";

export interface ErroDoPlano {
  campo: CaminhoDoPlano;
  motivo: MotivoDoPlano;
}

export interface EntregavelConferido {
  id: string | null;
  titulo: string;
  peso: number;
  pesoManual: boolean;
}

export interface PontoConferido {
  id: string | null;
  titulo: string;
  descricao: string | null;
  prazo: Dia | null;
  prazoRelativoMes: number | null;
  entregaveis: EntregavelConferido[];
}

export interface CategoriaConferida {
  id: string | null;
  chave: string | null;
  nome: string;
  pontos: PontoConferido[];
}

export interface PlanoConferido {
  categorias: CategoriaConferida[];
}

const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Confere o plano inteiro. Cada ponto tem pelo menos 1 entregável e os
 * pesos (inteiros de 1 a 100) somam 100. As 7 categorias padrão sempre
 * existem (as que faltarem entram vazias, na ordem padrão, antes das
 * próprias); a própria tem nome de até 40 caracteres, sem repetir.
 */
export function conferirPlano(
  bruto: unknown,
): { ok: true; valor: PlanoConferido } | { ok: false; erros: ErroDoPlano[] } {
  const erros: ErroDoPlano[] = [];
  const categoriasBrutas =
    ehObjeto(bruto) && Array.isArray(bruto.categorias)
      ? bruto.categorias
      : null;
  if (!categoriasBrutas) {
    return {
      ok: false,
      erros: [{ campo: caminhoDoPlano("categorias"), motivo: "invalido" }],
    };
  }
  const padrao = new Map<string, CategoriaConferida>();
  const proprias: CategoriaConferida[] = [];
  const nomesProprios = new Set<string>();
  const idsVistos = new Set<string>();
  let totalPontos = 0;

  categoriasBrutas.forEach((c, ci) => {
    if (!ehObjeto(c)) {
      erros.push({
        campo: caminhoDoPlano("categorias", ci),
        motivo: "invalido",
      });
      return;
    }
    const id = c.id === undefined || c.id === null ? null : c.id;
    if (id !== null && !uuidValido(id)) {
      erros.push({
        campo: caminhoDoPlano("categorias", ci, "id"),
        motivo: "invalido",
      });
    } else if (id !== null) {
      if (idsVistos.has(id)) {
        erros.push({
          campo: caminhoDoPlano("categorias", ci, "id"),
          motivo: "repetida",
        });
      }
      idsVistos.add(id);
    }
    const chave = c.chave === undefined || c.chave === null ? null : c.chave;
    let nome: string;
    if (chave !== null) {
      if (
        typeof chave !== "string" ||
        !CHAVES_CATEGORIA_PADRAO.includes(chave)
      ) {
        erros.push({
          campo: caminhoDoPlano("categorias", ci, "chave"),
          motivo: "invalido",
        });
        return;
      }
      if (padrao.has(chave)) {
        erros.push({
          campo: caminhoDoPlano("categorias", ci, "chave"),
          motivo: "repetida",
        });
        return;
      }
      nome = CATEGORIAS_PADRAO.find((p) => p.chave === chave)!.nome;
    } else {
      const n = conferirLinha(c.nome, LIMITES_PDI.nomeCategoria, true);
      if (!n.ok) {
        erros.push({
          campo: caminhoDoPlano("categorias", ci, "nome"),
          motivo: n.motivo,
        });
        return;
      }
      nome = n.valor!;
      const normal = nome.toLocaleLowerCase("pt-BR");
      const colide =
        nomesProprios.has(normal) ||
        CATEGORIAS_PADRAO.some(
          (p) => p.nome.toLocaleLowerCase("pt-BR") === normal,
        );
      if (colide) {
        erros.push({
          campo: caminhoDoPlano("categorias", ci, "nome"),
          motivo: "repetida",
        });
        return;
      }
      nomesProprios.add(normal);
    }
    const pontosBrutos = c.pontos === undefined ? [] : c.pontos;
    if (!Array.isArray(pontosBrutos)) {
      erros.push({
        campo: caminhoDoPlano("categorias", ci, "pontos"),
        motivo: "invalido",
      });
      return;
    }
    const pontos: PontoConferido[] = [];
    pontosBrutos.forEach((p, pi) => {
      totalPontos += 1;
      const ponto = conferirPonto(
        p,
        (...r) => caminhoDoPlano("categorias", ci, "pontos", pi, ...r),
        erros,
        idsVistos,
      );
      if (ponto) pontos.push(ponto);
    });
    const categoria: CategoriaConferida = {
      id: typeof id === "string" && uuidValido(id) ? id : null,
      chave: chave as string | null,
      nome,
      pontos,
    };
    if (chave !== null) padrao.set(chave as string, categoria);
    else proprias.push(categoria);
  });

  if (proprias.length > LIMITES_PDI.categoriasProprias) {
    erros.push({ campo: caminhoDoPlano("categorias"), motivo: "limite" });
  }
  if (totalPontos > LIMITES_PDI.pontos) {
    erros.push({ campo: caminhoDoPlano("categorias"), motivo: "limite" });
  }
  if (erros.length > 0) return { ok: false, erros };
  const categorias: CategoriaConferida[] = [
    ...CATEGORIAS_PADRAO.map(
      (p) =>
        padrao.get(p.chave) ?? {
          id: null,
          chave: p.chave,
          nome: p.nome,
          pontos: [],
        },
    ),
    ...proprias,
  ];
  return { ok: true, valor: { categorias } };
}

function marcarId(
  id: unknown,
  campo: CaminhoDoPlano,
  erros: ErroDoPlano[],
  vistos: Set<string>,
): void {
  if (id === null) return;
  if (!uuidValido(id)) {
    erros.push({ campo, motivo: "invalido" });
    return;
  }
  if (vistos.has(id)) erros.push({ campo, motivo: "repetida" });
  vistos.add(id);
}

function conferirPonto(
  p: unknown,
  caminho: (...r: (string | number)[]) => CaminhoDoPlano,
  erros: ErroDoPlano[],
  idsVistos: Set<string>,
): PontoConferido | null {
  if (!ehObjeto(p)) {
    erros.push({ campo: caminho(), motivo: "invalido" });
    return null;
  }
  const antes = erros.length;
  const id = p.id === undefined || p.id === null ? null : p.id;
  marcarId(id, caminho("id"), erros, idsVistos);
  const titulo = conferirLinha(p.titulo, LIMITES_PDI.tituloPonto, true);
  if (!titulo.ok)
    erros.push({ campo: caminho("titulo"), motivo: titulo.motivo });
  const descricao = conferirTextoRico(p.descricao, LIMITES_PDI.descricaoPonto);
  if (!descricao.ok)
    erros.push({ campo: caminho("descricao"), motivo: descricao.motivo });
  const prazo =
    p.prazo === undefined || p.prazo === null || p.prazo === ""
      ? null
      : p.prazo;
  if (prazo !== null && !diaValido(prazo))
    erros.push({ campo: caminho("prazo"), motivo: "invalido" });
  const rel =
    p.prazoRelativoMes === undefined || p.prazoRelativoMes === null
      ? null
      : p.prazoRelativoMes;
  if (
    rel !== null &&
    (typeof rel !== "number" ||
      !Number.isInteger(rel) ||
      rel < 1 ||
      rel > LIMITES_PDI.duracaoMaximaMeses)
  ) {
    erros.push({ campo: caminho("prazoRelativoMes"), motivo: "invalido" });
  }
  const brutos = p.entregaveis;
  const entregaveis: EntregavelConferido[] = [];
  if (!Array.isArray(brutos)) {
    erros.push({ campo: caminho("entregaveis"), motivo: "invalido" });
  } else if (brutos.length === 0) {
    erros.push({ campo: caminho("entregaveis"), motivo: "sem_entregaveis" });
  } else if (brutos.length > LIMITES_PDI.entregaveisPorPonto) {
    erros.push({ campo: caminho("entregaveis"), motivo: "limite" });
  } else {
    let soma = 0;
    let pesosOk = true;
    brutos.forEach((e, ei) => {
      if (!ehObjeto(e)) {
        erros.push({ campo: caminho("entregaveis", ei), motivo: "invalido" });
        pesosOk = false;
        return;
      }
      const eid = e.id === undefined || e.id === null ? null : e.id;
      marcarId(eid, caminho("entregaveis", ei, "id"), erros, idsVistos);
      const t = conferirLinha(e.titulo, LIMITES_PDI.tituloEntregavel, true);
      if (!t.ok)
        erros.push({
          campo: caminho("entregaveis", ei, "titulo"),
          motivo: t.motivo,
        });
      const peso = e.peso;
      if (
        typeof peso !== "number" ||
        !Number.isInteger(peso) ||
        peso < 1 ||
        peso > 100
      ) {
        erros.push({
          campo: caminho("entregaveis", ei, "peso"),
          motivo: "invalido",
        });
        pesosOk = false;
      } else {
        soma += peso;
      }
      if (e.pesoManual !== undefined && typeof e.pesoManual !== "boolean") {
        erros.push({
          campo: caminho("entregaveis", ei, "pesoManual"),
          motivo: "invalido",
        });
      }
      if (t.ok) {
        entregaveis.push({
          id: typeof eid === "string" && uuidValido(eid) ? eid : null,
          titulo: t.valor!,
          peso: typeof peso === "number" ? peso : 0,
          pesoManual: e.pesoManual === true,
        });
      }
    });
    if (pesosOk && soma !== 100) {
      erros.push({
        campo: caminho("entregaveis"),
        motivo: "soma_diferente_de_100",
      });
    }
  }
  if (erros.length > antes) return null;
  return {
    id: id as string | null,
    titulo: (titulo as { valor: string }).valor,
    descricao: (descricao as { valor: string | null }).valor,
    prazo: prazo as Dia | null,
    prazoRelativoMes: rel as number | null,
    entregaveis,
  };
}

// ---------------------------------------------------------------------------
// Ativar

export interface DadosParaAtivar {
  titulo: string | null;
  foco: FocoPdi | null;
  cargoAlvoId: string | null;
  inicio: Dia | null;
  fim: Dia | null;
  cadencia: CadenciaPdi | null;
  primeiraConversa: Dia | null;
  pontos: readonly { prazo: Dia | null; entregaveis: number }[];
  /**
   * P3-01: sem gestor responsável o PDI não tem conversas — a cadência e a
   * 1ª conversa não são exigidas.
   */
  semGestor?: boolean;
}

export type CampoParaAtivar =
  | "titulo"
  | "foco"
  | "cargoAlvoId"
  | "inicio"
  | "fim"
  | "cadencia"
  | "primeiraConversa"
  | "plano";

export type MotivoParaAtivar =
  | "obrigatorio"
  | "invalido"
  | "fim_antes_do_inicio"
  | "fora_do_periodo"
  | "sem_pontos"
  | "sem_entregaveis";

/**
 * Pendências para ativar: título, foco (e o cargo-alvo nos focos que o
 * pedem), início e fim (fim depois do início; até 24 meses), cadência e a
 * 1ª conversa dentro do período (só com gestor responsável, P3-01), pelo
 * menos 1 ponto, e todo ponto com pelo menos 1 entregável (o prazo é
 * opcional, P3-04). Datas no passado são aceitas (D8).
 */
export function pendenciasParaAtivar(
  d: DadosParaAtivar,
): { campo: CampoParaAtivar; motivo: MotivoParaAtivar }[] {
  const e: { campo: CampoParaAtivar; motivo: MotivoParaAtivar }[] = [];
  if (!d.titulo) e.push({ campo: "titulo", motivo: "obrigatorio" });
  if (!d.foco) e.push({ campo: "foco", motivo: "obrigatorio" });
  else if (FOCOS_COM_CARGO.includes(d.foco) && !d.cargoAlvoId) {
    e.push({ campo: "cargoAlvoId", motivo: "obrigatorio" });
  }
  if (!d.inicio) e.push({ campo: "inicio", motivo: "obrigatorio" });
  if (!d.fim) e.push({ campo: "fim", motivo: "obrigatorio" });
  if (d.inicio && d.fim) {
    if (d.fim <= d.inicio)
      e.push({ campo: "fim", motivo: "fim_antes_do_inicio" });
    else if (duracaoEmMeses(d.inicio, d.fim) > LIMITES_PDI.duracaoMaximaMeses) {
      e.push({ campo: "fim", motivo: "invalido" });
    }
  }
  if (
    !d.semGestor &&
    (!d.cadencia || !(CADENCIAS_PDI as readonly string[]).includes(d.cadencia))
  ) {
    e.push({ campo: "cadencia", motivo: "obrigatorio" });
  }
  // P3-01: sem gestor não há conversas, nem 1ª conversa a conferir.
  if (!d.semGestor && !d.primeiraConversa)
    e.push({ campo: "primeiraConversa", motivo: "obrigatorio" });
  else if (
    !d.semGestor &&
    d.primeiraConversa &&
    d.inicio &&
    d.fim &&
    (d.primeiraConversa < d.inicio || d.primeiraConversa > d.fim)
  ) {
    e.push({ campo: "primeiraConversa", motivo: "fora_do_periodo" });
  }
  if (d.pontos.length === 0) e.push({ campo: "plano", motivo: "sem_pontos" });
  if (d.pontos.some((p) => p.entregaveis === 0)) {
    e.push({ campo: "plano", motivo: "sem_entregaveis" });
  }
  // P3-04: o prazo do ponto é opcional (ponto sem prazo nunca vence).
  return e;
}

// ---------------------------------------------------------------------------
// Próximo PDI (concluir com "criar o próximo")

export interface PontoParaProximo {
  categoriaChave: string | null;
  categoriaNome: string;
  titulo: string;
  descricao: string | null;
  resultado: ResultadoPonto | null;
  entregaveis: readonly { titulo: string; estado: EstadoEntregavel }[];
}

/**
 * O título do próximo PDI: "<título> · 2ª etapa"; quem já é uma etapa sobe
 * para a seguinte ("· 3ª etapa"). Cabe no limite do título.
 */
export function tituloDoProximoPdi(titulo: string | null): string {
  const base = (titulo ?? "").trim() || "PDI";
  const m = /^(.*) · (\d+)ª etapa$/.exec(base);
  const raiz = m ? m[1]!.trim() || "PDI" : base;
  const sufixo = ` · ${m ? Number(m[2]) + 1 : 2}ª etapa`;
  return `${raiz.slice(0, LIMITES_PDI.titulo - sufixo.length).trimEnd()}${sufixo}`;
}

/**
 * O plano do próximo PDI: os pontos parciais e não atingidos, só com os
 * entregáveis que faltaram (todos, se nenhum faltou), pesos divididos
 * igualmente e sem prazo.
 */
export function planoDoProximoPdi(
  pontos: readonly PontoParaProximo[],
): PlanoConferido {
  const porCategoria = new Map<string, CategoriaConferida>();
  for (const p of pontos) {
    if (p.resultado !== "parcial" && p.resultado !== "nao_atingido") continue;
    const faltaram = p.entregaveis.filter((e) => e.estado !== "concluido");
    const base = faltaram.length > 0 ? faltaram : p.entregaveis;
    const pesos = dividirPesos(base.length);
    const chaveMapa = p.categoriaChave ?? `propria:${p.categoriaNome}`;
    let cat = porCategoria.get(chaveMapa);
    if (!cat) {
      cat = {
        id: null,
        chave: p.categoriaChave,
        nome: p.categoriaNome,
        pontos: [],
      };
      porCategoria.set(chaveMapa, cat);
    }
    cat.pontos.push({
      id: null,
      titulo: p.titulo,
      descricao: p.descricao,
      prazo: null,
      prazoRelativoMes: null,
      entregaveis: base.map((e, i) => ({
        id: null,
        titulo: e.titulo,
        peso: pesos[i]!,
        pesoManual: false,
      })),
    });
  }
  const proprias = [...porCategoria.values()].filter((c) => c.chave === null);
  return {
    categorias: [
      ...CATEGORIAS_PADRAO.map(
        (c) =>
          porCategoria.get(c.chave) ?? {
            id: null,
            chave: c.chave,
            nome: c.nome,
            pontos: [],
          },
      ),
      ...proprias,
    ],
  };
}

// ---------------------------------------------------------------------------
// Lembretes (D9: gravados; o envio vem com o e-mail)

export interface PreferenciasDeLembrete {
  gestor: boolean;
  colaborador: boolean;
  rh: boolean;
}

export interface LembreteGerado {
  tipo: "antes_da_conversa" | "sem_registro";
  data: Dia;
  destinatarios: ("gestor" | "colaborador" | "rh")[];
}

/**
 * Lembretes de uma conversa prevista: 2 dias antes, para os destinatários
 * escolhidos; e, se o RH foi escolhido, 7 dias depois (sem registro).
 */
export function lembretesDaConversa(
  dataPrevista: Dia,
  p: PreferenciasDeLembrete,
): LembreteGerado[] {
  const destinatarios = (["gestor", "colaborador", "rh"] as const).filter(
    (d) => p[d],
  );
  const lembretes: LembreteGerado[] = [];
  if (destinatarios.length > 0) {
    lembretes.push({
      tipo: "antes_da_conversa",
      data: somarDias(dataPrevista, -DIAS_ANTES_DO_LEMBRETE),
      destinatarios: [...destinatarios],
    });
  }
  if (p.rh) {
    lembretes.push({
      tipo: "sem_registro",
      data: somarDias(dataPrevista, DIAS_SEM_ACOMPANHAMENTO),
      destinatarios: ["rh"],
    });
  }
  return lembretes;
}

/** Os ids que já existem no PDI (para a edição do plano). */
export interface IdsConhecidos {
  categoriasProprias: ReadonlySet<string>;
  pontos: ReadonlySet<string>;
  /** Entregável → ponto a que pertence. */
  entregaveis: ReadonlyMap<string, string>;
}

/**
 * Ids do plano (já conferido) que não são deste PDI: categoria própria,
 * ponto e entregável — o entregável só fica no mesmo ponto. A categoria
 * padrão é achada pela chave (o id dela é ignorado).
 */
export function idsDesconhecidos(
  bruto: unknown,
  k: IdsConhecidos,
): ErroDoPlano[] {
  const erros: ErroDoPlano[] = [];
  const categorias =
    ehObjeto(bruto) && Array.isArray(bruto.categorias) ? bruto.categorias : [];
  categorias.forEach((c: unknown, ci) => {
    if (!ehObjeto(c)) return;
    const chave = c.chave ?? null;
    if (chave === null && typeof c.id === "string") {
      if (!k.categoriasProprias.has(c.id)) {
        erros.push({
          campo: caminhoDoPlano("categorias", ci, "id"),
          motivo: "invalido",
        });
      }
    }
    const pontos = Array.isArray(c.pontos) ? c.pontos : [];
    pontos.forEach((p: unknown, pi) => {
      if (!ehObjeto(p)) return;
      const pid = typeof p.id === "string" ? p.id : null;
      if (pid !== null && !k.pontos.has(pid)) {
        erros.push({
          campo: caminhoDoPlano("categorias", ci, "pontos", pi, "id"),
          motivo: "invalido",
        });
      }
      const entregaveis = Array.isArray(p.entregaveis) ? p.entregaveis : [];
      entregaveis.forEach((e: unknown, ei) => {
        if (!ehObjeto(e) || typeof e.id !== "string") return;
        if (k.entregaveis.get(e.id) !== pid) {
          erros.push({
            campo: caminhoDoPlano(
              "categorias",
              ci,
              "pontos",
              pi,
              "entregaveis",
              ei,
              "id",
            ),
            motivo: "invalido",
          });
        }
      });
    });
  });
  return erros;
}
