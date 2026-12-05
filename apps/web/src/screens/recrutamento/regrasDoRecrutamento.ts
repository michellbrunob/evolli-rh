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

export type OrdemDasVagas = "recentes" | "antigas" | "titulo" | "candidatos";

export interface FiltrosDasVagas {
  busca: string;
  area: string;
  modelo: string;
  regime: string;
  nivel: string;
}

export const FILTROS_VAZIOS: FiltrosDasVagas = {
  busca: "",
  area: "",
  modelo: "",
  regime: "",
  nivel: "",
};

/** Busca sem acento por título, área, cidade e nível (R-03). */
export function filtrarVagas(
  lista: readonly ItemDaListaDeVagas[],
  f: FiltrosDasVagas,
  ordem: OrdemDasVagas,
): ItemDaListaDeVagas[] {
  const termo = semAcento(f.busca.trim());
  const saida = lista.filter((v) => {
    if (f.area && v.area !== f.area) return false;
    if (f.modelo && v.modeloTrabalho !== f.modelo) return false;
    if (f.regime && v.regime !== f.regime) return false;
    if (f.nivel && v.nivel !== f.nivel) return false;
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
  const data = (v: ItemDaListaDeVagas) =>
    new Date(v.publicadaEm ?? v.atualizadoEm).getTime();
  return saida.sort((a, b) => {
    switch (ordem) {
      case "antigas":
        return data(a) - data(b);
      case "titulo":
        return a.titulo.localeCompare(b.titulo, "pt-BR");
      case "candidatos":
        return b.candidatos.total - a.candidatos.total;
      default:
        return data(b) - data(a);
    }
  });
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

export type EstiloDoTexto = "direto" | "acolhedor" | "objetivo";

export const ESTILOS: Readonly<Record<EstiloDoTexto, string>> = {
  direto: "Direto",
  acolhedor: "Acolhedor",
  objetivo: "Em tópicos",
};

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

/** Texto pronto para WhatsApp ou redes, montado só com os dados da vaga. */
export function textoDeDivulgacao(
  v: VagaParaDivulgar,
  estilo: EstiloDoTexto,
  canal: "whatsapp" | "redes",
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
  if (estilo === "objetivo") {
    return [
      `${negrito(`Vaga: ${v.titulo}`)} – ${v.empresa}`,
      `• Local: ${onde}`,
      `• Contrato: ${contrato}`,
      ...(salario ? [`• Salário: ${salario}`] : []),
      `Candidate-se: ${v.link}`,
    ].join("\n");
  }
  if (estilo === "acolhedor") {
    return [
      `A ${v.empresa} está crescendo e procura alguém para a vaga de ${negrito(v.titulo)}.`,
      `É uma oportunidade ${onde.toLocaleLowerCase("pt-BR")}, com contrato ${contrato}${salario ? ` e salário de ${salario.toLocaleLowerCase("pt-BR")}` : ""}.`,
      `Conhece alguém com esse perfil? Compartilhe! Para se candidatar: ${v.link}`,
    ].join("\n\n");
  }
  return [
    `${negrito(`Estamos contratando: ${v.titulo}`)}`,
    `${v.empresa} · ${onde} · ${contrato}${salario ? ` · ${salario}` : ""}`,
    `Envie seu currículo: ${v.link}`,
  ].join("\n");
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
