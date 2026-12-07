/**
 * T229 — as regras puras da interface do Recrutamento: listas fechadas
 * (as mesmas do servidor), rótulos, plural, conferência por etapa da Nova
 * vaga, busca sem acento, filtros e ordenação da lista, textos prontos de
 * divulgação e o rascunho no navegador. Sem React e sem rede.
 */
import type {
  DadosDaVaga,
  Etapa,
  Experiencia,
  ItemDaListaDeVagas,
  OrigemDoTalento,
  SituacaoDoTalento,
} from "../../api/recrutamentoClient";
import { textoSemFormatacao } from "./textoFormatado";
import { plural } from "../../format/plural";
import { formatarInteiro, formatarReais } from "../../format/moeda";
import { formatarDiaDoInstante, formatarInstante } from "../../format/data";
import {
  digitosNacionaisDoTelefone,
  mascararCep,
  mascararTelefone,
} from "../../format/mascaras";

export { mascararCep };

export const AREAS: Readonly<Record<string, string>> = {
  comercial: "Comercial",
  financeiro: "Financeiro",
  rh: "RH",
  ti: "TI",
  operacional: "Operacional",
  juridico: "Jurídico",
  marketing: "Marketing",
  logistica: "Logística",
  producao: "Produção",
  outros: "Outros",
};

export const NIVEIS: Readonly<Record<string, string>> = {
  estagio: "Estágio",
  auxiliar: "Auxiliar",
  assistente: "Assistente",
  analista_junior: "Analista Júnior",
  analista_pleno: "Analista Pleno",
  analista_senior: "Analista Sênior",
  especialista: "Especialista",
  coordenador: "Coordenador",
  gerente: "Gerente",
  diretor: "Diretor",
};

export const MODELOS: Readonly<Record<string, string>> = {
  presencial: "Presencial",
  hibrido: "Híbrido",
  remoto: "Remoto",
  outro: "Outro",
};

export const REGIMES: Readonly<Record<string, string>> = {
  clt: "CLT",
  pj: "PJ",
  estagio: "Estágio",
  temporario: "Temporário",
  freelancer: "Freelancer",
  outro: "Outro",
};

export const UFS = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export const EXPERIENCIAS: Readonly<Record<Experiencia, string>> = {
  sem_experiencia: "Sem experiência",
  ate_2_anos: "Até 2 anos",
  de_3_a_5_anos: "3 a 5 anos",
  mais_de_5_anos: "Mais de 5 anos",
};

export const ETAPAS: readonly Etapa[] = [
  "inscritos",
  "triagem",
  "entrevista",
  "aprovados",
  "reprovados",
];

export const NOME_DA_ETAPA: Readonly<Record<Etapa, string>> = {
  inscritos: "Inscritos",
  triagem: "Triagem",
  entrevista: "Entrevista",
  aprovados: "Aprovados",
  reprovados: "Reprovados",
};

export const ORIGEM_DO_TALENTO: Readonly<Record<OrigemDoTalento, string>> = {
  candidatura: "Candidatura em vaga",
  cadastro_aberto: "Cadastro aberto",
  importado: "Importado",
  cadastrado_rh: "Cadastrado pelo RH",
};

export const SITUACAO_DO_TALENTO: Readonly<Record<SituacaoDoTalento, string>> =
  {
    em_processo: "Em processo",
    contratado: "Virou colaborador",
    ja_participou: "Já participou",
    sem_processo: "Sem processo",
  };

export const LIMITES = {
  titulo: 200,
  outro: 80,
  cidade: 100,
  descricao: 5000,
  itemDeLista: 300,
  responsabilidades: 8,
  requisitosObrigatorios: 6,
  requisitosDesejaveis: 4,
  formacaoMinima: 200,
  beneficios: 15,
  beneficioNome: 60,
  perfilDesejado: 3000,
  competencias: 6,
  salarioMinimo: 100,
  mensagem: 1000,
  cargoDesejado: 140,
  sobre: 1200,
  comentario: 2000,
  anotacao: 2000,
  motivoNome: 80,
} as const;

/** Quantidade com concordância ("1 candidato", "3 candidatos"). */
export const candidatos = (n: number) => plural(n, "candidato", "candidatos");
export const vagas = (n: number) => plural(n, "vaga", "vagas");
export const dias = (n: number) => plural(n, "dia", "dias");
export const talentos = (n: number) => plural(n, "pessoa", "pessoas");

export function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
}

const tamanho = (t: string) => [...t].length;

export const VAGA_VAZIA: DadosDaVaga = {
  titulo: "",
  area: null,
  nivel: null,
  modeloTrabalho: "presencial",
  modeloTrabalhoOutro: null,
  cidade: null,
  uf: null,
  regime: "clt",
  regimeOutro: null,
  descricao: null,
  responsabilidades: [],
  requisitosObrigatorios: [],
  requisitosDesejaveis: [],
  formacaoMinima: null,
  salarioMinimo: null,
  salarioMaximo: null,
  mostrarSalario: true,
  beneficios: [],
  perfilDesejado: null,
  competencias: [],
};

export type ErrosDaVaga = Partial<Record<string, string>>;

const preenchido = (v: string | null | undefined) => (v ?? "").trim() !== "";
const itens = (l: readonly string[]) => l.filter((i) => i.trim() !== "");

/**
 * Conferência da etapa (1 a 4) com as mensagens do que fazer. A etapa 5 é a
 * revisão: publicar confere as etapas 1 a 3 juntas.
 */
export function errosDaEtapa(etapa: number, d: DadosDaVaga): ErrosDaVaga {
  const e: ErrosDaVaga = {};
  if (etapa === 1) {
    if (!preenchido(d.titulo)) e.titulo = "Informe o título da vaga.";
    else if (tamanho(d.titulo.trim()) > LIMITES.titulo)
      e.titulo = `Use até ${LIMITES.titulo} caracteres.`;
    if (!d.area) e.area = "Escolha a área.";
    if (!d.nivel) e.nivel = "Escolha o nível.";
    if (d.modeloTrabalho === "outro" && !preenchido(d.modeloTrabalhoOutro))
      e.modeloTrabalhoOutro = "Descreva o modelo de trabalho.";
    if (
      !preenchido(d.cidade) ||
      semAcento(d.cidade!.trim()) === "nao informado"
    )
      e.cidade = "Informe a cidade da vaga.";
    if (!d.uf) e.uf = "Escolha a UF.";
    if (d.regime === "outro" && !preenchido(d.regimeOutro))
      e.regimeOutro = "Descreva o tipo de contrato.";
  }
  if (etapa === 2) {
    if (!preenchido(d.descricao)) e.descricao = "Escreva a descrição da vaga.";
    else if (tamanho(textoSemFormatacao(d.descricao!)) > LIMITES.descricao)
      e.descricao = `Use até ${formatarInteiro(LIMITES.descricao)} caracteres.`;
    if (itens(d.responsabilidades).length === 0)
      e.responsabilidades = "Inclua ao menos uma responsabilidade.";
    if (itens(d.requisitosObrigatorios).length === 0)
      e.requisitosObrigatorios = "Inclua ao menos um requisito obrigatório.";
    const longos = [
      ...d.responsabilidades,
      ...d.requisitosObrigatorios,
      ...d.requisitosDesejaveis,
    ].some((i) => tamanho(i) > LIMITES.itemDeLista);
    if (longos)
      e.listas = `Cada item pode ter até ${LIMITES.itemDeLista} caracteres.`;
  }
  if (etapa === 3) {
    const { salarioMinimo: min, salarioMaximo: max } = d;
    if (min === null && max === null)
      e.salario = "Informe ao menos um valor da faixa salarial.";
    else if (
      (min !== null && min < LIMITES.salarioMinimo) ||
      (max !== null && max < LIMITES.salarioMinimo)
    )
      e.salario = "O valor mínimo aceito é R$ 100,00.";
    else if (min !== null && max !== null && max < min)
      e.salario = "O valor máximo não pode ser menor que o mínimo.";
    if (d.beneficios.length > LIMITES.beneficios)
      e.beneficios = `Escolha até ${LIMITES.beneficios} benefícios.`;
  }
  if (etapa === 4) {
    if (tamanho(d.perfilDesejado ?? "") > LIMITES.perfilDesejado)
      e.perfilDesejado = `Use até ${formatarInteiro(LIMITES.perfilDesejado)} caracteres.`;
    if (
      d.competencias.some((c) => !preenchido(c.nome) && preenchido(c.indicador))
    )
      e.competencias = "Dê um nome a cada competência.";
  }
  return e;
}

/** A primeira etapa (1 a 3) com pendência, ou `null` se dá para publicar. */
export function etapaComPendencia(d: DadosDaVaga): number | null {
  for (const etapa of [1, 2, 3]) {
    if (Object.keys(errosDaEtapa(etapa, d)).length > 0) return etapa;
  }
  return null;
}

/**
 * T232 — a mensagem agregada do topo da etapa, como na referência: "Faltam
 * 5 campos para seguir: título da vaga, área, nível, cidade e UF." (nomes
 * sem repetir, plural pela quantidade).
 */
const NOME_DO_CAMPO: Readonly<Record<string, string>> = {
  titulo: "título da vaga",
  area: "área",
  nivel: "nível",
  modeloTrabalhoOutro: "descrição do modelo de trabalho",
  cidade: "cidade",
  uf: "UF",
  regimeOutro: "descrição do tipo de contrato",
  descricao: "descrição",
  responsabilidades: "responsabilidades",
  requisitosObrigatorios: "requisitos obrigatórios",
  listas: "itens das listas",
  salario: "faixa salarial",
  beneficios: "benefícios",
  perfilDesejado: "perfil desejado",
  competencias: "competências",
};

export function resumoDosErros(erros: ErrosDaVaga): string {
  const nomes = [
    ...new Set(
      Object.keys(erros)
        .filter((c) => erros[c])
        .map((c) => NOME_DO_CAMPO[c] ?? c),
    ),
  ];
  if (nomes.length === 0) return "";
  const quantos =
    nomes.length === 1 ? "Falta 1 campo" : `Faltam ${nomes.length} campos`;
  return `${quantos} para seguir: ${listaComE(nomes)}.`;
}

/** T232 — o rascunho do servidor reabre na 1ª etapa incompleta (1 a 4). */
export function etapaParaContinuar(d: DadosDaVaga): number {
  for (const etapa of [1, 2, 3, 4]) {
    if (Object.keys(errosDaEtapa(etapa, d)).length > 0) return etapa;
  }
  return 5;
}

/**
 * T232 — pular adiante pela trilha (de `de` para `para`, 1 a 5) confere as
 * etapas do caminho: devolve a primeira com pendência ou `null`.
 */
export function etapaQueBarra(
  de: number,
  para: number,
  d: DadosDaVaga,
): number | null {
  for (let etapa = de; etapa < para; etapa += 1) {
    if (Object.keys(errosDaEtapa(etapa, d)).length > 0) return etapa;
  }
  return null;
}

/**
 * T232 — item novo numa lista (responsabilidades, requisitos): sem vazio,
 * sem repetir (sem diferença de maiúsculas) e dentro do limite.
 */
export function incluirItem(
  lista: readonly string[],
  texto: string,
  limite: number,
): string[] {
  const novo = texto.trim();
  const repetido = lista.some(
    (i) =>
      i.trim().toLocaleLowerCase("pt-BR") === novo.toLocaleLowerCase("pt-BR"),
  );
  if (novo === "" || repetido || lista.length >= limite) return [...lista];
  return [...lista, novo];
}

/** Os dados como vão ao servidor (listas sem itens vazios). */
export function dadosParaEnviar(d: DadosDaVaga): DadosDaVaga {
  return {
    ...d,
    titulo: d.titulo.trim(),
    responsabilidades: itens(d.responsabilidades),
    requisitosObrigatorios: itens(d.requisitosObrigatorios),
    requisitosDesejaveis: itens(d.requisitosDesejaveis),
    competencias: d.competencias.filter((c) => preenchido(c.nome)),
  };
}

// ----------------------------------------------------- rascunho local

/** D-08: o rascunho do navegador, por empresa (e vaga, ao editar). */
export function chaveDoRascunho(
  empresaId: string | null,
  vagaId: string | null,
): string {
  return `evolli.recrutamento.rascunho.${empresaId ?? "sem-empresa"}.${vagaId ?? "nova"}`;
}

/** Só guarda quando já há título, descrição ou algum item de lista. */
export function valeGuardar(d: DadosDaVaga): boolean {
  return (
    preenchido(d.titulo) ||
    preenchido(d.descricao) ||
    itens(d.responsabilidades).length > 0 ||
    itens(d.requisitosObrigatorios).length > 0 ||
    itens(d.requisitosDesejaveis).length > 0
  );
}

export interface RascunhoLocal {
  readonly dados: DadosDaVaga;
  readonly etapa: number;
  readonly alcancada: number;
  /** T232 — quando a cópia foi gravada no navegador (ISO). */
  readonly salvoEm?: string;
}

export function lerRascunhoLocal(chave: string): RascunhoLocal | null {
  try {
    const bruto = window.localStorage.getItem(chave);
    if (!bruto) return null;
    const r = JSON.parse(bruto) as RascunhoLocal;
    if (typeof r !== "object" || r === null || typeof r.dados !== "object")
      return null;
    return {
      dados: { ...VAGA_VAZIA, ...r.dados },
      etapa: Math.min(5, Math.max(1, Number(r.etapa) || 1)),
      alcancada: Math.min(5, Math.max(1, Number(r.alcancada) || 1)),
      ...(typeof r.salvoEm === "string" ? { salvoEm: r.salvoEm } : {}),
    };
  } catch {
    return null;
  }
}

export function gravarRascunhoLocal(chave: string, r: RascunhoLocal): void {
  try {
    window.localStorage.setItem(
      chave,
      JSON.stringify({ ...r, salvoEm: new Date().toISOString() }),
    );
  } catch {
    // Armazenamento cheio ou bloqueado: segue sem rascunho local.
  }
}

/**
 * T232 — ao abrir um rascunho do servidor, a cópia do navegador só vale se
 * foi gravada depois da última gravação no servidor e se difere dela (senão
 * o servidor, salvo de outro lugar, ganharia de uma cópia velha).
 */
export function usarRascunhoLocal(
  local: RascunhoLocal | null,
  doServidor: DadosDaVaga,
  atualizadoEm: string,
): boolean {
  if (!local || !local.salvoEm) return false;
  if (new Date(local.salvoEm).getTime() <= new Date(atualizadoEm).getTime())
    return false;
  return JSON.stringify(local.dados) !== JSON.stringify(doServidor);
}

export function apagarRascunhoLocal(chave: string): void {
  try {
    window.localStorage.removeItem(chave);
  } catch {
    // idem
  }
}

// ---------------------------------------------------- lista de vagas

/**
 * R-111 — a ordem da lista. O padrão é "mais candidatos novos". As datas
 * seguem a aba: abertas pela publicação, rascunhos pela última edição e
 * encerradas pelo encerramento.
 */
export type OrdemDasVagas =
  "novos" | "candidatos" | "recentes" | "antigas" | "titulo";

/** R-112 — cada filtro aceita vários valores (lista vazia: todos). */
export interface FiltrosDasVagas {
  busca: string;
  area: readonly string[];
  modelo: readonly string[];
  regime: readonly string[];
  nivel: readonly string[];
}

export type GrupoDoFiltroDeVagas = Exclude<keyof FiltrosDasVagas, "busca">;

export const FILTROS_VAZIOS: FiltrosDasVagas = {
  busca: "",
  area: [],
  modelo: [],
  regime: [],
  nivel: [],
};

/** T232 — quantos grupos têm filtro marcado (a busca não conta). */
export function quantosFiltros(f: FiltrosDasVagas): number {
  return [f.area, f.modelo, f.regime, f.nivel].filter((g) => g.length > 0)
    .length;
}

/**
 * T232 — as ordens de cada aba (a primeira é a padrão). Rascunhos só pela
 * última edição ou pelo título; encerradas pelo encerramento, candidatos ou
 * título.
 */
export const ORDENS_DA_ABA: Readonly<
  Record<ItemDaListaDeVagas["situacao"], readonly OrdemDasVagas[]>
> = {
  publicada: ["novos", "candidatos", "recentes", "antigas", "titulo"],
  rascunho: ["recentes", "titulo"],
  encerrada: ["recentes", "candidatos", "titulo"],
};

/** T232 — a ordem que vale na aba: fora da lista dela, a primeira. */
export function ordemDaAba(
  situacao: ItemDaListaDeVagas["situacao"],
  ordem: OrdemDasVagas,
): OrdemDasVagas {
  const validas = ORDENS_DA_ABA[situacao];
  return validas.includes(ordem) ? ordem : validas[0]!;
}

/** A data que ordena a vaga na aba dela (R-111). */
export function dataDaOrdem(v: ItemDaListaDeVagas): number {
  const iso =
    v.situacao === "publicada"
      ? (v.publicadaEm ?? v.atualizadoEm)
      : v.situacao === "encerrada"
        ? (v.encerradaEm ?? v.atualizadoEm)
        : v.atualizadoEm;
  return new Date(iso).getTime();
}

/** Busca sem acento por título, área, cidade e nível (R-03). */
export function filtrarVagas(
  lista: readonly ItemDaListaDeVagas[],
  f: FiltrosDasVagas,
  ordem: OrdemDasVagas,
): ItemDaListaDeVagas[] {
  const termo = semAcento(f.busca.trim());
  const fora = (escolhidos: readonly string[], valor: string | null) =>
    escolhidos.length > 0 && !escolhidos.includes(valor ?? "");
  const saida = lista.filter((v) => {
    if (fora(f.area, v.area)) return false;
    if (fora(f.modelo, v.modeloTrabalho)) return false;
    if (fora(f.regime, v.regime)) return false;
    if (fora(f.nivel, v.nivel)) return false;
    if (!termo) return true;
    const texto = semAcento(
      [
        v.titulo,
        AREAS[v.area ?? ""] ?? "",
        v.cidade ?? "",
        NIVEIS[v.nivel ?? ""] ?? "",
      ].join(" "),
    );
    return texto.includes(termo);
  });
  const data = dataDaOrdem;
  return saida.sort((a, b) => {
    switch (ordem) {
      case "antigas":
        return data(a) - data(b);
      case "titulo":
        return a.titulo.localeCompare(b.titulo, "pt-BR");
      case "candidatos":
        return (
          b.candidatos.total - a.candidatos.total ||
          a.titulo.localeCompare(b.titulo, "pt-BR")
        );
      case "novos":
        // T232 — "novos" é quem espera triagem (Inscritos).
        return (
          (b.candidatos.etapas.inscritos ?? 0) -
            (a.candidatos.etapas.inscritos ?? 0) ||
          b.candidatos.total - a.candidatos.total ||
          a.titulo.localeCompare(b.titulo, "pt-BR")
        );
      default:
        return data(b) - data(a);
    }
  });
}

/** R-105 — "Etapa 3 de 5 · Salário e benefícios" (o rascunho na lista). */
export const NOMES_DAS_ETAPAS_DA_VAGA = [
  "Sobre a vaga",
  "Descrição",
  "Salário e benefícios",
  "Perfil ideal",
  "Revisão",
] as const;

const etapaDoRascunho = (etapa: number) =>
  Math.min(5, Math.max(1, Math.trunc(etapa) || 1));

/** T232 — "Falta preencher": a etapa pendente; na 5, pronto para publicar. */
export function progressoDoRascunho(etapa: number): string {
  const n = etapaDoRascunho(etapa);
  return n === 5
    ? "Pronto para publicar"
    : `Etapa ${n} de 5 · ${NOMES_DAS_ETAPAS_DA_VAGA[n - 1]}`;
}

/** T232 — quanto da barra do rascunho está cheio (0 a 1). */
export function fracaoDoRascunho(etapa: number): number {
  const n = etapaDoRascunho(etapa);
  return n === 5 ? 1 : (n - 1) / 5;
}

/** T232 — "hoje", "ontem", "há 3 dias", "há 2 meses", "há 1 ano". */
export function quandoFoiEditado(
  iso: string,
  agora: Date = new Date(),
): string {
  const n = diasDesde(iso, agora);
  if (n === 0) return "hoje";
  if (n === 1) return "ontem";
  if (n < 30) return `há ${dias(n)}`;
  const meses = Math.floor(n / 30);
  if (meses < 12) return `há ${plural(meses, "mês", "meses")}`;
  return `há ${plural(Math.floor(meses / 12), "ano", "anos")}`;
}

/** R-105 — "há 3 dias por Ana" / "hoje por Ana" (última edição). */
export function editadoHa(
  iso: string,
  nome: string | null,
  agora: Date = new Date(),
): string {
  const quando = quandoFoiEditado(iso, agora);
  return nome ? `${quando} por ${nome}` : quando;
}

/**
 * T232 — "Tempo até contratar" da encerrada: dias da publicação (ou da
 * criação) até o encerramento. Só faz sentido quando houve contratação.
 */
export function diasAteContratar(v: {
  publicadaEm: string | null;
  criadoEm: string;
  encerradaEm: string | null;
}): number | null {
  if (!v.encerradaEm) return null;
  return Math.max(
    0,
    Math.round(
      (new Date(v.encerradaEm).getTime() -
        new Date(v.publicadaEm ?? v.criadoEm).getTime()) /
        86_400_000,
    ),
  );
}

// ----------------------------------------------------------- funil

/** R-103 — a ordem dos candidatos no funil (sem nota: sem IA). */
export function ordenarCandidatos<
  T extends { nome: string; sobrenome: string | null; criadoEm: string },
>(lista: readonly T[], ordem: "recentes" | "antigos" | "nome"): T[] {
  const data = (c: T) => new Date(c.criadoEm).getTime();
  return [...lista].sort((a, b) => {
    if (ordem === "nome")
      return nomeCompleto(a).localeCompare(nomeCompleto(b), "pt-BR", {
        sensitivity: "base",
      });
    return ordem === "antigos" ? data(a) - data(b) : data(b) - data(a);
  });
}

// ------------------------------------------------- guarda da edição (R-116)

export interface MudancaDaVaga {
  /** A etapa (seção) onde está o que mudou: o "Ver" leva até ela. */
  readonly etapa: number;
  readonly secao: string;
  readonly detalhe: string;
}

const igualJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * T232 — o resumo da mudança numa lista, como na referência: "Ordem
 * alterada", "Novo item: “…”", "Removido: “…”" ou "2 novos, 1 removido".
 */
function mudancaDaLista(
  antes: readonly string[],
  depois: readonly string[],
): string | null {
  const novos = depois.filter((x) => !antes.includes(x));
  const fora = antes.filter((x) => !depois.includes(x));
  if (novos.length === 0 && fora.length === 0)
    return igualJson(antes, depois) ? null : "Ordem alterada";
  if (novos.length === 1 && fora.length === 0)
    return `Novo item: “${novos[0]}”`;
  if (fora.length === 1 && novos.length === 0) return `Removido: “${fora[0]}”`;
  const partes: string[] = [];
  if (novos.length > 0)
    partes.push(`${novos.length} ${novos.length === 1 ? "novo" : "novos"}`);
  if (fora.length > 0)
    partes.push(
      `${fora.length} ${fora.length === 1 ? "removido" : "removidos"}`,
    );
  return partes.join(", ");
}

const valorOuNada = (v: number | null) => (v === null ? "sem valor" : moeda(v));

/**
 * R-116 / T232 — o que mudou entre o salvo e o editado, uma linha por parte
 * da vaga (como na referência): "Sobre a vaga — Mudou título, cidade";
 * "Descrição — Texto da descrição reescrito"; listas com "Novo item: “…”";
 * "Faixa salarial — R$ 3.000,00 a R$ 4.000,00". `total` conta as linhas
 * ("2 alterações não salvas").
 */
export function mudancasDaVaga(
  antes: DadosDaVaga,
  depois: DadosDaVaga,
): { total: number; itens: MudancaDaVaga[] } {
  const itens: MudancaDaVaga[] = [];
  const texto = (v: string | null) => (v ?? "").trim();
  const sobre: string[] = [];
  if (texto(antes.titulo) !== texto(depois.titulo)) sobre.push("título");
  if (antes.area !== depois.area || antes.nivel !== depois.nivel)
    sobre.push("área e nível");
  if (
    antes.modeloTrabalho !== depois.modeloTrabalho ||
    texto(antes.modeloTrabalhoOutro) !== texto(depois.modeloTrabalhoOutro)
  )
    sobre.push("modelo de trabalho");
  if (texto(antes.cidade) !== texto(depois.cidade) || antes.uf !== depois.uf)
    sobre.push("cidade");
  if (
    antes.regime !== depois.regime ||
    texto(antes.regimeOutro) !== texto(depois.regimeOutro)
  )
    sobre.push("tipo de contrato");
  if (sobre.length > 0)
    itens.push({
      etapa: 1,
      secao: "Sobre a vaga",
      detalhe: `Mudou ${sobre.join(", ")}`,
    });
  if ((antes.descricao ?? "") !== (depois.descricao ?? ""))
    itens.push({
      etapa: 2,
      secao: "Descrição",
      detalhe: "Texto da descrição reescrito",
    });
  for (const [campo, secao] of [
    ["responsabilidades", "Responsabilidades"],
    ["requisitosObrigatorios", "Requisitos obrigatórios"],
    ["requisitosDesejaveis", "Requisitos desejáveis"],
  ] as const) {
    const detalhe = mudancaDaLista(itens_(antes[campo]), itens_(depois[campo]));
    if (detalhe) itens.push({ etapa: 2, secao, detalhe });
  }
  if (texto(antes.formacaoMinima) !== texto(depois.formacaoMinima))
    itens.push({
      etapa: 2,
      secao: "Formação mínima",
      detalhe: texto(depois.formacaoMinima) || "Removida",
    });
  if (
    antes.salarioMinimo !== depois.salarioMinimo ||
    antes.salarioMaximo !== depois.salarioMaximo
  )
    itens.push({
      etapa: 3,
      secao: "Faixa salarial",
      detalhe: `${valorOuNada(depois.salarioMinimo)} a ${valorOuNada(depois.salarioMaximo)}`,
    });
  if (antes.mostrarSalario !== depois.mostrarSalario)
    itens.push({
      etapa: 3,
      secao: "Salário na vaga",
      detalhe: depois.mostrarSalario
        ? "Volta a aparecer para o candidato"
        : "Fica visível só para o RH",
    });
  const beneficios = mudancaDaLista(
    antes.beneficios.map((b) => b.nome),
    depois.beneficios.map((b) => b.nome),
  );
  if (beneficios)
    itens.push({ etapa: 3, secao: "Benefícios", detalhe: beneficios });
  if ((antes.perfilDesejado ?? "") !== (depois.perfilDesejado ?? ""))
    itens.push({
      etapa: 4,
      secao: "Perfil desejado",
      detalhe: "Texto do perfil reescrito",
    });
  // Nome e indicador juntos (mudar só o indicador também conta); no texto,
  // só o nome aparece.
  const SEPARADOR = "⁣";
  const chave = (c: { nome: string; indicador: string }) =>
    `${c.nome.trim()}${SEPARADOR}${c.indicador.trim()}`;
  const competencias = mudancaDaLista(
    antes.competencias.filter((c) => c.nome.trim()).map(chave),
    depois.competencias.filter((c) => c.nome.trim()).map(chave),
  );
  if (competencias)
    itens.push({
      etapa: 4,
      secao: "Competências",
      detalhe: competencias.replace(new RegExp(`${SEPARADOR}[^”]*”`, "g"), "”"),
    });
  return { total: itens.length, itens };
}

const itens_ = (l: readonly string[]) =>
  l.map((i) => i.trim()).filter((i) => i !== "");

function listaComE(nomes: readonly string[]): string {
  return nomes.length <= 1
    ? (nomes[0] ?? "")
    : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** R-118 — move o item `de` para a posição `para` (sem sair dos limites). */
export function moverItem<T>(
  lista: readonly T[],
  de: number,
  para: number,
): T[] {
  if (para < 0 || para >= lista.length || de === para) return [...lista];
  const nova = [...lista];
  const [item] = nova.splice(de, 1);
  nova.splice(para, 0, item!);
  return nova;
}

/** Dias desde a data (para "Aberta há 12 dias"). */
export function diasDesde(iso: string, agora: Date = new Date()): number {
  return Math.max(
    0,
    Math.floor((agora.getTime() - new Date(iso).getTime()) / 86_400_000),
  );
}

// ------------------------------------------------------------- texto

export function moeda(valor: number): string {
  return formatarReais(valor);
}

export function faixaSalarial(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return `${moeda(min)} a ${moeda(max)}`;
  if (min !== null) return `A partir de ${moeda(min)}`;
  if (max !== null) return `Até ${moeda(max)}`;
  return "A combinar";
}

export function local(v: {
  modeloTrabalho: string;
  modeloTrabalhoOutro?: string | null;
  cidade: string | null;
  uf: string | null;
}): string {
  const modelo =
    v.modeloTrabalho === "outro" && v.modeloTrabalhoOutro
      ? v.modeloTrabalhoOutro
      : (MODELOS[v.modeloTrabalho] ?? v.modeloTrabalho);
  const lugar = [v.cidade, v.uf].filter(Boolean).join(" – ");
  return lugar ? `${modelo} · ${lugar}` : modelo;
}

/** T231 — D-40: a linha de detalhes do cartaz (sem datas). */
export function detalhesDoCartaz(v: {
  area: string | null;
  nivel: string | null;
  modeloTrabalho: string;
  modeloTrabalhoOutro?: string | null;
  cidade: string | null;
  uf: string | null;
  regime: string;
}): string {
  return [
    AREAS[v.area ?? ""],
    NIVEIS[v.nivel ?? ""],
    local(v),
    REGIMES[v.regime],
  ]
    .filter(Boolean)
    .join(" · ");
}

export function nomeCompleto(p: {
  nome: string;
  sobrenome: string | null;
}): string {
  return [p.nome, p.sobrenome].filter(Boolean).join(" ");
}

export function iniciais(p: {
  nome: string;
  sobrenome: string | null;
}): string {
  return (
    (p.nome[0] ?? "") + (p.sobrenome?.[0] ?? p.nome[1] ?? "")
  ).toLocaleUpperCase("pt-BR");
}

/** T231 — quem veio do RH pode não ter telefone nem CPF (D-38). */
export const NAO_INFORMADO = "Não informado";

export function telefoneLegivel(digitos: string | null): string {
  if (!digitos) return NAO_INFORMADO;
  const d = digitos.replace(/\D/g, "");
  if (d.length === 11)
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10)
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return digitos;
}

export function cpfLegivel(cpf: string | null): string {
  if (!cpf) return NAO_INFORMADO;
  const d = cpf.replace(/\D/g, "");
  return d.length === 11
    ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
    : cpf;
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const decimos = Math.round((bytes / (1024 * 1024)) * 10);
  const resto = decimos % 10;
  return `${Math.floor(decimos / 10)}${resto ? `,${resto}` : ""} MB`;
}

export function dataCurta(iso: string | null): string {
  return formatarDiaDoInstante(iso);
}

export function dataEHora(iso: string): string {
  return formatarInstante(iso);
}

// ------------------------------------------------- divulgação (R-10)

/**
 * R-121 — 4 estilos, cada um com 3 modelos. "Gerar outro" passa ao modelo
 * seguinte do mesmo estilo. Sem IA: tudo sai dos dados da vaga.
 */
export type EstiloDoTexto = "curto" | "topicos" | "completo" | "cordial";

export const ESTILOS: Readonly<Record<EstiloDoTexto, string>> = {
  curto: "Curto",
  topicos: "Em tópicos",
  completo: "Completo",
  cordial: "Cordial",
};

/** Quantos modelos cada estilo tem ("Gerar outro" dá a volta). */
export const MODELOS_POR_ESTILO = 3;

export interface VagaParaDivulgar {
  readonly titulo: string;
  readonly empresa: string;
  readonly modeloTrabalho: string;
  readonly modeloTrabalhoOutro: string | null;
  readonly cidade: string | null;
  readonly uf: string | null;
  readonly regime: string;
  readonly regimeOutro: string | null;
  readonly salarioMinimo: number | null;
  readonly salarioMaximo: number | null;
  readonly mostrarSalario: boolean;
  readonly link: string;
}

/**
 * Texto pronto para WhatsApp ou redes, montado só com os dados da vaga. O
 * link vai sempre na última linha. `modelo` escolhe a variação do estilo
 * (qualquer inteiro; dá a volta em `MODELOS_POR_ESTILO`).
 */
export function textoDeDivulgacao(
  v: VagaParaDivulgar,
  estilo: EstiloDoTexto,
  canal: "whatsapp" | "redes",
  modelo = 0,
): string {
  const contrato =
    v.regime === "outro" && v.regimeOutro
      ? v.regimeOutro
      : (REGIMES[v.regime] ?? v.regime);
  const onde = local(v);
  const salario = v.mostrarSalario
    ? faixaSalarial(v.salarioMinimo, v.salarioMaximo)
    : null;
  const negrito = (t: string) => (canal === "whatsapp" ? `*${t}*` : t);
  const m =
    ((Math.trunc(modelo) % MODELOS_POR_ESTILO) + MODELOS_POR_ESTILO) %
    MODELOS_POR_ESTILO;
  const minusculo = (t: string) => t.toLocaleLowerCase("pt-BR");
  const linhas = (() => {
    switch (estilo) {
      case "topicos": {
        const cabeca = [
          `${negrito(`Vaga: ${v.titulo}`)} – ${v.empresa}`,
          `${negrito(v.titulo)} | ${v.empresa}`,
          `${negrito("Oportunidade aberta")}: ${v.titulo} (${v.empresa})`,
        ][m]!;
        const pe = [
          `Candidate-se: ${v.link}`,
          `Inscrições pelo link: ${v.link}`,
          `Para participar: ${v.link}`,
        ][m]!;
        return [
          cabeca,
          `• Local: ${onde}`,
          `• Contrato: ${contrato}`,
          ...(salario ? [`• Salário: ${salario}`] : []),
          pe,
        ];
      }
      case "completo":
        return [
          [
            `${negrito(`Vaga aberta: ${v.titulo}`)}`,
            `${negrito(`${v.empresa} contrata: ${v.titulo}`)}`,
            `${negrito(`Processo seletivo – ${v.titulo}`)}`,
          ][m]!,
          `Empresa: ${v.empresa}`,
          `Modelo e local: ${onde}`,
          `Contrato: ${contrato}`,
          ...(salario ? [`Faixa salarial: ${salario}`] : []),
          [
            "Veja a descrição completa, os requisitos e os benefícios na página da vaga.",
            "Na página da vaga estão as atividades, os requisitos e os benefícios.",
            "Leia todos os detalhes da vaga antes de se candidatar.",
          ][m]!,
          `Candidate-se: ${v.link}`,
        ];
      case "cordial":
        return [
          [
            `A ${v.empresa} está crescendo e procura alguém para a vaga de ${negrito(v.titulo)}.`,
            `Que tal fazer parte da ${v.empresa}? Abrimos a vaga de ${negrito(v.titulo)}.`,
            `Temos uma vaga de ${negrito(v.titulo)} na ${v.empresa} e queremos conhecer você.`,
          ][m]!,
          `É uma oportunidade ${minusculo(onde)}, com contrato ${contrato}${salario ? ` e salário de ${minusculo(salario)}` : ""}.`,
          [
            `Conhece alguém com esse perfil? Compartilhe! Para se candidatar: ${v.link}`,
            `Se combina com você, candidate-se: ${v.link}`,
            `Indique para quem tem o perfil. Inscrições: ${v.link}`,
          ][m]!,
        ];
      default:
        return [
          [
            `${negrito(`Estamos contratando: ${v.titulo}`)}`,
            `${negrito(`Vaga: ${v.titulo}`)}`,
            `${negrito(`Contratamos: ${v.titulo}`)}`,
          ][m]!,
          `${v.empresa} · ${onde} · ${contrato}${salario ? ` · ${salario}` : ""}`,
          [
            `Envie seu currículo: ${v.link}`,
            `Candidate-se: ${v.link}`,
            `Inscreva-se: ${v.link}`,
          ][m]!,
        ];
    }
  })();
  return linhas.join(estilo === "cordial" ? "\n\n" : "\n");
}

// ------------------------------------------------------- currículo

/** A recusa do currículo pelo servidor, nas palavras de quem enviou. */
export function mensagemDoArquivo(codigo: string | null): string {
  switch (codigo) {
    case "curriculo_vazio":
      return "O arquivo está vazio. Escolha outro.";
    case "curriculo_grande_demais":
      return "O arquivo passa de 10 MB.";
    case "curriculo_formato_invalido":
      return "Formato não aceito. Use PDF, Word (.doc ou .docx) ou imagem (PNG, JPG ou WEBP).";
    case "curriculo_malformado":
      return "O arquivo parece corrompido. Gere de novo e envie outra vez.";
    case "curriculo_com_macro":
      return "Arquivos com macro não são aceitos. Salve como PDF ou .docx sem macro.";
    case "curriculo_reprovado_antivirus":
      return "O antivírus bloqueou este arquivo. Envie outro.";
    case "curriculo_armazenamento_indisponivel":
      return "Não deu para guardar o arquivo agora. Tente de novo em alguns minutos.";
    default:
      return "Não foi possível enviar o arquivo. Tente de novo.";
  }
}

/** T232 — CPF com máscara progressiva (`000.000.000-00`). */
export function mascararCpf(texto: string): string {
  const d = texto.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/**
 * T232 — telefone no campo: com até 11 dígitos nacionais, `(00) 00000-0000`;
 * outra forma (estrangeiro, legado) aparece como veio.
 */
export function telefoneNoCampo(texto: string): string {
  const d = digitosNacionaisDoTelefone(texto);
  return d.length <= 11 ? mascararTelefone(d) : texto;
}
