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
import { plural } from "../../format/plural";
import { formatarInteiro, formatarReais } from "../../format/moeda";
import { formatarDiaDoInstante, formatarInstante } from "../../format/data";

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
    else if (tamanho(d.descricao!) > LIMITES.descricao)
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

/** "Faltam: Área, Nível e Cidade." — a mensagem agregada da etapa. */
const NOME_DO_CAMPO: Readonly<Record<string, string>> = {
  titulo: "Título",
  area: "Área",
  nivel: "Nível",
  modeloTrabalhoOutro: "Modelo de trabalho",
  cidade: "Cidade",
  uf: "UF",
  regimeOutro: "Tipo de contrato",
  descricao: "Descrição",
  responsabilidades: "Responsabilidades",
  requisitosObrigatorios: "Requisitos obrigatórios",
  listas: "Itens das listas",
  salario: "Faixa salarial",
  beneficios: "Benefícios",
  perfilDesejado: "Perfil desejado",
  competencias: "Competências",
};

export function resumoDosErros(erros: ErrosDaVaga): string {
  const nomes = Object.keys(erros).map((c) => NOME_DO_CAMPO[c] ?? c);
  if (nomes.length === 0) return "";
  const lista =
    nomes.length === 1
      ? nomes[0]
      : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
  return `Confira ${nomes.length === 1 ? "o campo" : "os campos"}: ${lista}.`;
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
    };
  } catch {
    return null;
  }
}

export function gravarRascunhoLocal(chave: string, r: RascunhoLocal): void {
  try {
    window.localStorage.setItem(chave, JSON.stringify(r));
  } catch {
    // Armazenamento cheio ou bloqueado: segue sem rascunho local.
  }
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

/** Quantos valores de filtro estão marcados (a busca não conta). */
export function quantosFiltros(f: FiltrosDasVagas): number {
  return f.area.length + f.modelo.length + f.regime.length + f.nivel.length;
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
        return b.candidatos.total - a.candidatos.total || data(b) - data(a);
      case "novos":
        return (
          b.candidatos.novos - a.candidatos.novos ||
          b.candidatos.total - a.candidatos.total ||
          data(b) - data(a)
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

export function progressoDoRascunho(etapaAlcancada: number): string {
  const n = Math.min(5, Math.max(1, Math.trunc(etapaAlcancada) || 1));
  return `Etapa ${n} de 5 · ${NOMES_DAS_ETAPAS_DA_VAGA[n - 1]}`;
}

/** R-105 — "há 3 dias por Ana" / "hoje por Ana" (última edição). */
export function editadoHa(
  iso: string,
  nome: string | null,
  agora: Date = new Date(),
): string {
  const n = diasDesde(iso, agora);
  const quando = n === 0 ? "hoje" : `há ${dias(n)}`;
  return nome ? `${quando} por ${nome}` : quando;
}

/** R-105 — dias da publicação até a primeira contratação (encerradas). */
export function diasAteContratar(v: {
  publicadaEm: string | null;
  primeiraContratacaoEm: string | null;
}): number | null {
  if (!v.publicadaEm || !v.primeiraContratacaoEm) return null;
  return Math.max(
    0,
    Math.round(
      (new Date(v.primeiraContratacaoEm).getTime() -
        new Date(v.publicadaEm).getTime()) /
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

const SECAO_DO_CAMPO: Readonly<
  Partial<Record<keyof DadosDaVaga, { secao: string; nome: string }>>
> = {
  titulo: { secao: "Sobre a vaga", nome: "título" },
  area: { secao: "Sobre a vaga", nome: "área" },
  nivel: { secao: "Sobre a vaga", nome: "nível" },
  modeloTrabalho: { secao: "Sobre a vaga", nome: "modelo de trabalho" },
  modeloTrabalhoOutro: { secao: "Sobre a vaga", nome: "modelo de trabalho" },
  cidade: { secao: "Sobre a vaga", nome: "cidade" },
  uf: { secao: "Sobre a vaga", nome: "UF" },
  regime: { secao: "Sobre a vaga", nome: "tipo de contrato" },
  regimeOutro: { secao: "Sobre a vaga", nome: "tipo de contrato" },
  descricao: { secao: "Descrição", nome: "descrição" },
  formacaoMinima: { secao: "Requisitos", nome: "formação mínima" },
  salarioMinimo: { secao: "Salário e benefícios", nome: "faixa salarial" },
  salarioMaximo: { secao: "Salário e benefícios", nome: "faixa salarial" },
  mostrarSalario: { secao: "Salário e benefícios", nome: "mostrar a faixa" },
  beneficios: { secao: "Salário e benefícios", nome: "benefícios" },
  perfilDesejado: { secao: "Perfil ideal", nome: "perfil desejado" },
  competencias: { secao: "Perfil ideal", nome: "competências" },
};

const SECAO_DA_LISTA = {
  responsabilidades: "Responsabilidades",
  requisitosObrigatorios: "Requisitos obrigatórios",
  requisitosDesejaveis: "Requisitos desejáveis",
} as const;

export interface MudancaDaVaga {
  readonly secao: string;
  readonly detalhe: string;
}

const igualJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * R-116 — o que mudou entre o salvo e o editado, por seção: "Sobre a vaga —
 * Mudou título e cidade"; nas listas, "Novo item: “…”" e "Item removido:
 * “…”". `total` conta os campos alterados ("3 alterações não salvas").
 */
export function mudancasDaVaga(
  antes: DadosDaVaga,
  depois: DadosDaVaga,
): { total: number; itens: MudancaDaVaga[] } {
  const porSecao = new Map<string, string[]>();
  let total = 0;
  for (const campo of Object.keys(SECAO_DO_CAMPO) as (keyof DadosDaVaga)[]) {
    if (igualJson(antes[campo], depois[campo])) continue;
    const { secao, nome } = SECAO_DO_CAMPO[campo]!;
    const nomes = porSecao.get(secao) ?? [];
    if (!nomes.includes(nome)) {
      nomes.push(nome);
      total += 1;
    }
    porSecao.set(secao, nomes);
  }
  const itens: MudancaDaVaga[] = [...porSecao].map(([secao, nomes]) => ({
    secao,
    detalhe: `Mudou ${listaComE(nomes)}`,
  }));
  for (const campo of Object.keys(
    SECAO_DA_LISTA,
  ) as (keyof typeof SECAO_DA_LISTA)[]) {
    const a = itens_(antes[campo]);
    const d = itens_(depois[campo]);
    if (igualJson(a, d)) continue;
    total += 1;
    const novos = d.filter((x) => !a.includes(x));
    const fora = a.filter((x) => !d.includes(x));
    const partes = [
      ...novos.map((x) => `Novo item: “${x}”`),
      ...fora.map((x) => `Item removido: “${x}”`),
    ];
    itens.push({
      secao: SECAO_DA_LISTA[campo],
      detalhe: partes.length > 0 ? partes.join(" · ") : "Mudou a ordem",
    });
  }
  return { total, itens };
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
