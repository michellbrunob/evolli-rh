/**
 * T258 (entrega 7, P-49 a P-52) — a situação de cada pessoa na lista, os
 * filtros, os números e o que cada ação alcança. Regras puras.
 */
import type {
  AvisoDaLeitura,
  Holerite,
  HoleritesDaFolha,
  MotivoSemDono,
  PessoaDosHolerites,
  TipoDeHolerite,
} from "../../../api/holeritesClient";

export const TIPOS: readonly TipoDeHolerite[] = [
  "mensal",
  "adiantamento",
  "decimo_primeira",
  "decimo_segunda",
  "ferias",
  "plr",
];

export interface LinhaDaLista {
  readonly pessoa: PessoaDosHolerites;
  /** O que o RH vê: em conferência, no Portal ou retirado, nesta ordem. */
  readonly atual: Holerite | null;
  /** O que a pessoa vê hoje (pode haver uma versão nova em conferência). */
  readonly noPortal: Holerite | null;
  /** Todas as versões, da mais nova para a mais antiga. */
  readonly versoes: readonly Holerite[];
  /** Enviado pela ficha (Documentos), fora deste fluxo. */
  readonly pelaFichaEm: string | null;
  readonly foraDaFolha: boolean;
}

const maisNovoPrimeiro = (a: Holerite, b: Holerite) =>
  (b.versao ?? 0) - (a.versao ?? 0) || b.enviadoEm.localeCompare(a.enviadoEm);

export const emConferencia = (h: Holerite | null): boolean =>
  h?.situacao === "em_conferencia" || h?.situacao === "conferido";

/** As pessoas da aba: no mensal, todas; nos outros, só quem tem. */
export function linhasDaLista(
  d: HoleritesDaFolha,
  tipo: TipoDeHolerite,
): LinhaDaLista[] {
  return d.pessoas.flatMap((pessoa) => {
    const versoes = d.holerites
      .filter(
        (h) => h.tipo === tipo && h.colaboradorId === pessoa.colaboradorId,
      )
      .sort(maisNovoPrimeiro);
    const pelaFichaEm =
      d.pelaFicha.find(
        (f) => f.tipo === tipo && f.colaboradorId === pessoa.colaboradorId,
      )?.em ?? null;
    // O removido só conta para o histórico de quem já está na lista.
    const temAlgo =
      versoes.some((h) => h.situacao !== "descartado") || pelaFichaEm !== null;
    const naFolha = pessoa.folhaPessoaId !== null;
    if (!temAlgo && (tipo !== "mensal" || !naFolha)) return [];
    const noPortal = versoes.find((h) => h.situacao === "no_portal") ?? null;
    const atual =
      versoes.find(emConferencia) ??
      noPortal ??
      versoes.find((h) => h.situacao === "retirado") ??
      null;
    return [
      { pessoa, atual, noPortal, versoes, pelaFichaEm, foraDaFolha: !naFolha },
    ];
  });
}

/** Páginas que não são de ninguém (ainda). */
export const semDono = (d: HoleritesDaFolha, tipo: TipoDeHolerite) =>
  d.holerites.filter(
    (h) => h.tipo === tipo && h.colaboradorId === null && emConferencia(h),
  );

/** As abas: o mensal sempre; os outros tipos, só se houver. */
export function abasDosTipos(
  d: HoleritesDaFolha,
): { readonly tipo: TipoDeHolerite; readonly pessoas: number }[] {
  return TIPOS.flatMap((tipo) => {
    const com = linhasDaLista(d, tipo).filter(temHolerite).length;
    const vivo = com > 0 || semDono(d, tipo).length > 0 || tipo === "mensal";
    return vivo ? [{ tipo, pessoas: com }] : [];
  });
}

export const temHolerite = (l: LinhaDaLista): boolean =>
  l.atual !== null || l.pelaFichaEm !== null;

/** Avisos que pedem um olhar antes de conferir. */
const PEDEM_ATENCAO: readonly AvisoDaLeitura[] = [
  "outra_competencia",
  "outro_cnpj",
  "outra_filial",
  "outro_tipo",
  "continuacao_provavel",
  "recorte_da_pagina",
  "identificado_pelo_nome",
  "identificado_pela_matricula",
  "pessoa_em_dois_grupos",
  "totais_ilegiveis",
];

export const avisosDeAtencao = (h: Holerite) =>
  PEDEM_ATENCAO.filter((a) => h.leitura.avisos.includes(a));

/** O que o RH ligou ou juntou à mão é conferido olhando o PDF. */
const pelaMaoDoRh = (h: Holerite): boolean =>
  h.leitura.via === "rh" || h.leitura.avisos.includes("pagina_juntada");

const cabeNoLote = (h: Holerite): boolean =>
  h.situacao === "em_conferencia" &&
  h.colaboradorId !== null &&
  !pelaMaoDoRh(h) &&
  avisosDeAtencao(h).length === 0;

/** Em conferência, sem diferença e sem aviso: pode conferir em lote. */
export const semPendencia = (h: Holerite): boolean =>
  cabeNoLote(h) && !h.diferenca;

/** Só a diferença dos valores: entra no lote se a pessoa quiser. */
export const soDiferenca = (h: Holerite): boolean =>
  cabeNoLote(h) && h.diferenca;

/** Página com mais de uma pessoa: não é de ninguém, só se vê e descarta. */
const DE_VARIAS: readonly (MotivoSemDono | null)[] = [
  "listagem",
  "varias_pessoas_na_pagina",
];
export const deVariasPessoas = (h: Holerite): boolean =>
  DE_VARIAS.includes(h.leitura.motivoSemDono);

/** Diferença de até 5 centavos é arredondamento. */
const TOLERANCIA = 5;

export interface ValorComparado {
  readonly id: "proventos" | "descontos" | "liquido";
  readonly rotulo: string;
  readonly pdf: number | null;
  readonly folha: number | null;
  readonly difere: boolean;
}

/** Os três totais do PDF ao lado dos da folha (só o mensal compara). */
export function valoresComparados(
  h: Holerite,
  p: PessoaDosHolerites,
): ValorComparado[] {
  const compara = h.tipo === "mensal" && p.liquido !== null;
  return (
    [
      ["proventos", "Proventos"],
      ["descontos", "Descontos"],
      ["liquido", "Líquido a receber"],
    ] as const
  ).map(([id, rotulo]) => {
    const pdf = h.leitura[id];
    const folha = compara ? p[id] : null;
    return {
      id,
      rotulo,
      pdf,
      folha,
      difere:
        pdf !== null && folha !== null && Math.abs(pdf - folha) > TOLERANCIA,
    };
  });
}

/** Quem está no Portal e ainda não abriu nem confirmou o recebimento. */
export const naoAbriu = (l: LinhaDaLista): boolean =>
  l.noPortal !== null &&
  l.noPortal.vistoEm === null &&
  l.noPortal.confirmadoEm === null;

/** Recebe, está na folha e falta holerite ou há algo a olhar. */
export function precisaDeAtencao(l: LinhaDaLista): boolean {
  const h = l.atual;
  if (h === null || h.situacao === "retirado")
    return l.pessoa.recebe && !l.foraDaFolha && l.pelaFichaEm === null;
  return (
    h.situacao === "em_conferencia" &&
    (h.diferenca || avisosDeAtencao(h).length > 0)
  );
}

export type FiltroDaLista =
  | "todos"
  | "atencao"
  | "nao_conferidos"
  | "conferidos"
  | "no_portal"
  | "nao_abriram";

export function noFiltroDaLista(l: LinhaDaLista, f: FiltroDaLista): boolean {
  switch (f) {
    case "todos":
      return true;
    case "atencao":
      return precisaDeAtencao(l);
    case "nao_conferidos":
      return l.atual?.situacao === "em_conferencia";
    case "conferidos":
      return l.atual?.situacao === "conferido";
    case "no_portal":
      return l.noPortal !== null;
    case "nao_abriram":
      return naoAbriu(l);
  }
}

const simples = (t: string) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca por nome ou matrícula. */
export const naBusca = (
  p: Pick<PessoaDosHolerites, "nome" | "matricula">,
  busca: string,
): boolean => {
  const b = simples(busca.trim());
  return (
    b === "" ||
    simples(p.nome).includes(b) ||
    simples(p.matricula ?? "").includes(b)
  );
};

export interface NumerosDosHolerites {
  readonly paginas: number;
  readonly envios: number;
  readonly ultimoEnvio: string | null;
  /** Quem tem holerite valendo; o retirado do Portal não conta. */
  readonly separados: number;
  readonly recebem: number;
  readonly atencao: number;
  readonly noPortal: number;
  readonly viram: number;
}

export function numerosDosHolerites(
  d: HoleritesDaFolha,
  tipo: TipoDeHolerite,
): NumerosDosHolerites {
  const linhas = linhasDaLista(d, tipo);
  const envios = d.envios.filter(
    (e) => e.tipo === tipo && e.origem === "contabilidade",
  );
  const doPortal = linhas.filter((l) => l.noPortal);
  return {
    paginas: envios.reduce((s, e) => s + e.paginas, 0),
    envios: envios.length,
    ultimoEnvio: envios[0]?.em ?? null,
    separados: linhas.filter(
      (l) => temHolerite(l) && l.atual?.situacao !== "retirado",
    ).length,
    recebem: linhas.filter((l) => l.pessoa.recebe || temHolerite(l)).length,
    atencao: linhas.filter(precisaDeAtencao).length + semDono(d, tipo).length,
    noPortal: doPortal.length,
    viram: doPortal.filter((l) => !naoAbriu(l)).length,
  };
}

/**
 * Ligar pelas sugestões: só a página com UMA sugestão, de quem recebe e
 * ainda não tem holerite, e cada pessoa uma vez só.
 */
export function ligacoesSugeridas(
  d: HoleritesDaFolha,
  tipo: TipoDeHolerite,
): { readonly holeriteId: string; readonly colaboradorId: string }[] {
  const linhas = new Map(
    linhasDaLista(d, tipo).map((l) => [l.pessoa.colaboradorId, l]),
  );
  const candidatas = semDono(d, tipo)
    .filter((h) => !deVariasPessoas(h) && h.leitura.sugestoes.length === 1)
    .map((h) => ({
      holeriteId: h.id,
      colaboradorId: h.leitura.sugestoes[0]!,
    }));
  const vezes = new Map<string, number>();
  for (const c of candidatas)
    vezes.set(c.colaboradorId, (vezes.get(c.colaboradorId) ?? 0) + 1);
  return candidatas.filter((c) => {
    const l = linhas.get(c.colaboradorId);
    return (
      vezes.get(c.colaboradorId) === 1 &&
      l !== undefined &&
      l.pessoa.recebe &&
      !temHolerite(l)
    );
  });
}

/** De quem é a página logo antes desta, no mesmo arquivo. */
export function donoDaPaginaAnterior(
  d: HoleritesDaFolha,
  h: Holerite,
): string | null {
  const antes = Math.min(...h.paginas) - 1;
  return (
    d.holerites.find(
      (x) =>
        x.colaboradorId !== null &&
        x.situacao !== "descartado" &&
        x.arquivoOrigem === h.arquivoOrigem &&
        x.enviadoEm.slice(0, 10) === h.enviadoEm.slice(0, 10) &&
        x.paginas.includes(antes),
    )?.colaboradorId ?? null
  );
}

/** A fila da conferência: quem está em conferência, na ordem da lista. */
export const filaDaConferencia = (
  d: HoleritesDaFolha,
  tipo: TipoDeHolerite,
): LinhaDaLista[] =>
  linhasDaLista(d, tipo).filter((l) => emConferencia(l.atual));

/** A próxima pessoa ainda por conferir, depois desta (dá a volta). */
export function proximaPorConferir(
  fila: readonly LinhaDaLista[],
  colaboradorId: string,
): string | null {
  const i = fila.findIndex((l) => l.pessoa.colaboradorId === colaboradorId);
  const ordem = [...fila.slice(i + 1), ...fila.slice(0, Math.max(0, i))];
  return (
    ordem.find((l) => l.atual!.situacao === "em_conferencia")?.pessoa
      .colaboradorId ?? null
  );
}

/** "ana-teste-da-silva", para o nome do arquivo no computador do RH. */
export const nomeParaArquivo = (t: string): string =>
  simples(t)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
