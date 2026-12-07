/**
 * T229 — Recrutamento, lado do RH (`/v1/recrutamento/...`), sempre na
 * empresa ativa da sessão. Escritas com CSRF (renovado uma vez se estiver
 * desatualizado). As recusas trazem `codigo` e, quando há, os campos.
 */
import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  repetirSeTokenDesatualizado,
  tokenCsrfParaGravacao,
} from "./csrfClient";

const BASE = "/v1/recrutamento";

export type SituacaoDaVaga = "rascunho" | "publicada" | "encerrada";
export type Etapa =
  "inscritos" | "triagem" | "entrevista" | "aprovados" | "reprovados";
export type OrigemDoTalento =
  "candidatura" | "cadastro_aberto" | "importado" | "cadastrado_rh";
export type Experiencia =
  "sem_experiencia" | "ate_2_anos" | "de_3_a_5_anos" | "mais_de_5_anos";
export type SituacaoDoCurriculo = "em_verificacao" | "aprovado" | "reprovado";
export type SituacaoDoTalento =
  "em_processo" | "contratado" | "ja_participou" | "sem_processo";

export interface CampoRecusado {
  readonly campo: string;
  readonly motivo: string;
}

export class ErroDoRecrutamento extends Error {
  readonly codigo: string | null;
  readonly campos: readonly CampoRecusado[];
  constructor(
    readonly status: number,
    corpo: unknown,
  ) {
    super("Erro na requisição do Recrutamento.");
    this.name = "ErroDoRecrutamento";
    const c = (typeof corpo === "object" && corpo !== null ? corpo : {}) as {
      codigo?: unknown;
      camposRecusados?: unknown;
    };
    this.codigo = typeof c.codigo === "string" ? c.codigo : null;
    this.campos = Array.isArray(c.camposRecusados)
      ? (c.camposRecusados as CampoRecusado[])
      : [];
  }
}

export interface BeneficioDaVaga {
  beneficioId: string | null;
  nome: string;
  detalhe: string | null;
}

export interface CompetenciaDaVaga {
  nome: string;
  indicador: string;
}

/** Os campos editáveis da vaga (o mesmo formato vai e volta). */
export interface DadosDaVaga {
  titulo: string;
  area: string | null;
  nivel: string | null;
  modeloTrabalho: string;
  modeloTrabalhoOutro: string | null;
  cidade: string | null;
  uf: string | null;
  regime: string;
  regimeOutro: string | null;
  descricao: string | null;
  responsabilidades: string[];
  requisitosObrigatorios: string[];
  requisitosDesejaveis: string[];
  formacaoMinima: string | null;
  salarioMinimo: number | null;
  salarioMaximo: number | null;
  mostrarSalario: boolean;
  beneficios: BeneficioDaVaga[];
  perfilDesejado: string | null;
  competencias: CompetenciaDaVaga[];
}

export type ContagemPorEtapa = Record<Etapa, number>;

export interface ItemDaListaDeVagas {
  id: string;
  codigo: string | null;
  slug: string | null;
  situacao: SituacaoDaVaga;
  titulo: string;
  area: string | null;
  nivel: string | null;
  modeloTrabalho: string;
  modeloTrabalhoOutro: string | null;
  regime: string;
  regimeOutro: string | null;
  cidade: string | null;
  uf: string | null;
  etapaAlcancada: number;
  metaDias: number | null;
  publicadaEm: string | null;
  encerradaEm: string | null;
  primeiraContratacaoEm: string | null;
  criadoEm: string;
  atualizadoEm: string;
  atualizadoPorNome: string | null;
  /** T232 — a primeira contratação da vaga ("Quem foi contratado"). */
  contratado?: { nome: string; em: string } | null;
  /** T232 — rascunho: a etapa que falta preencher (5 = pronto). */
  etapaPendente?: number | null;
  /** T232 — para o resumo do "Duplicar". */
  salarioMinimo?: number | null;
  salarioMaximo?: number | null;
  beneficios?: number;
  candidatos: {
    total: number;
    novos: number;
    etapas: ContagemPorEtapa;
    /** R-105 — em Inscritos há mais de 5 dias (só vagas abertas). */
    paraTriarAntigos?: number;
  };
}

export interface PaginaDeCarreiras {
  codigo: string;
  slug: string;
}

export interface ListaDeVagas {
  resumo: {
    abertas: number;
    paraTriar: number;
    paraTriarAntigos: number;
    diasAteContratar: number | null;
  };
  carreiras: PaginaDeCarreiras | null;
  vagas: ItemDaListaDeVagas[];
}

export interface VagaCompleta extends DadosDaVaga {
  id: string;
  codigo: string | null;
  slug: string | null;
  situacao: SituacaoDaVaga;
  etapaAlcancada: number;
  metaDias: number | null;
  publicadaEm: string | null;
  encerradaEm: string | null;
  primeiraContratacaoEm: string | null;
  criadoEm: string;
  atualizadoEm: string;
  atualizadoPorNome: string | null;
}

export interface DetalheDaVaga {
  vaga: VagaCompleta;
  faltas: { etapa: number; campo: string }[];
  candidatos: { total: number; etapas: ContagemPorEtapa };
  carreiras: PaginaDeCarreiras | null;
}

/** R-122 — quem recebe o aviso de encerramento, por etapa. */
export interface PreviaDoEncerramento {
  avisados: number;
  porEtapa?: {
    etapa: "inscritos" | "triagem" | "entrevista";
    recebem: number;
    total: number;
  }[];
  semEmail?: string[];
  emailRepetido?: number;
  contratados?: number;
  aprovados?: number;
  reprovados?: number;
}

export interface ResultadoDaPublicacao {
  id: string;
  situacao: SituacaoDaVaga;
  codigo?: string;
  slug?: string;
  carreiras?: PaginaDeCarreiras;
}

export interface CandidaturaDoFunil {
  id: string;
  talentoId: string;
  nome: string;
  sobrenome: string | null;
  email: string;
  /** T231 — quem veio do RH pode não ter telefone nem CPF (D-38). */
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  experiencia: Experiencia | null;
  etapa: Etapa;
  etapaDesde: string;
  origem: "formulario" | "banco_de_talentos" | "importacao";
  criadoEm: string;
  colaboradorId: string | null;
  contratadaEm: string | null;
  reprovadaEm: string | null;
  motivoReprovacao: string | null;
  motivoNome: string | null;
  temCurriculo: boolean;
  /** T232 — o cargo da pessoa (no cartão do funil, com a cidade). */
  cargoDesejado?: string | null;
}

export interface CurriculoDoTalento {
  id: string;
  formato: string;
  tamanhoBytes: number;
  nomeOriginal: string | null;
  situacao: SituacaoDoCurriculo;
  enviadoPor: "candidato" | "rh";
  criadoEm: string;
}

export interface AnotacaoDoTalento {
  id: string;
  vagaId: string | null;
  vagaTitulo: string | null;
  texto: string;
  autorNome: string | null;
  criadoEm: string;
  minha: boolean;
  /** T232 — quem escreveu e quando corrigiu ("editada"). */
  autorId?: string;
  editadoEm?: string | null;
}

/** T232 — pergunta do roteiro de entrevista criada pelo RH (sem IA). */
export type BlocoDoRoteiro = "experiencia" | "pontos" | "fit";
export interface PerguntaDoRoteiro {
  id: string;
  bloco: BlocoDoRoteiro;
  pergunta: string;
  verifica: string | null;
  bomSinal: string[];
  alerta: string[];
  anotacao: string | null;
  criadoPorNome: string | null;
  criadoEm: string;
}
export interface DadosDaPergunta {
  bloco: BlocoDoRoteiro;
  pergunta: string;
  verifica: string;
  bomSinal: string[];
  alerta: string[];
}

/** T232 — documento extra anexado pelo RH na candidatura. */
export interface DocumentoDaCandidatura {
  id: string;
  tipo: string;
  rotulo: string;
  formato: string;
  tamanhoBytes: number;
  nomeOriginal: string | null;
  situacao: SituacaoDoCurriculo;
  criadoEm: string;
}

export interface EventoDaCandidatura {
  id: string;
  tipo:
    | "inscricao"
    | "mudanca_etapa"
    | "reprovacao"
    | "reprovacao_desfeita"
    | "contratacao"
    | "dados_corrigidos"
    | "curriculo_trocado"
    | "pesquisa_enviada"
    | "pesquisa_respondida";
  etapaDe: Etapa | null;
  etapaPara: Etapa | null;
  autorNome: string | null;
  criadoEm: string;
}

export interface EmailDaCandidatura {
  tipo: "confirmacao" | "reprovacao" | "encerramento";
  situacao: string;
  em: string;
}

export interface FichaDoCandidato {
  candidatura: CandidaturaDoFunil & {
    vagaId: string;
    cpf: string | null;
    cep: string | null;
    bairro: string | null;
    mensagem: string | null;
    comentarioReprovacao: string | null;
    etapaAntesDaReprovacao: Etapa | null;
    vaga: { id: string; titulo: string; situacao: SituacaoDaVaga };
  };
  talento: {
    id: string;
    origem: OrigemDoTalento;
    cargoDesejado: string | null;
    sobre: string | null;
    colaboradorId: string | null;
    criadoEm: string;
    candidaturas: number;
  };
  curriculos: CurriculoDoTalento[];
  anotacoes: AnotacaoDoTalento[];
  historico: EventoDaCandidatura[];
  emails: EmailDaCandidatura[];
}

export interface MotivosDeReprovacao {
  padrao: { grupo: string; motivos: { codigo: string; nome: string }[] }[];
  proprios: { id: string; nome: string; usadoEm: string | null }[];
  /** T232 — os mais usados nas últimas reprovações da empresa (até 3). */
  recentes?: ((
    { codigo: string; nome: string } | { proprioId: string; nome: string }
  ) & { vezes?: number })[];
}

export type MotivoEscolhido =
  { codigo: string } | { proprioId: string } | { novo: string };

export interface ItemDoBanco {
  id: string;
  nome: string;
  sobrenome: string | null;
  email: string;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  cargoDesejado: string | null;
  experiencia: Experiencia | null;
  origem: OrigemDoTalento;
  situacao: SituacaoDoTalento;
  criadoEm: string;
  novo: boolean;
  temCurriculo: boolean;
  ultimaVaga: { id: string; titulo: string; etapa: Etapa } | null;
  vagas: number;
  /** T232 — R-24: as candidaturas (mais recente primeiro), para a coluna Vagas. */
  processos?: {
    vagaId: string;
    titulo: string;
    etapa: Etapa;
    aberta: boolean;
    contratada: boolean;
  }[];
  /** T232 — R-24: a entrada no banco ou a última candidatura. */
  atualizadoEm?: string;
}

/** T232 — R-24: as três situações do filtro do banco. */
export type SituacaoDoFiltroDoBanco = "em_processo" | "sem_vaga" | "contratado";

export interface PaginaDoBanco {
  resumo: {
    total: number;
    emProcesso: number;
    novos: number;
    cadastroAberto: number;
    /** T231 — importados ou cadastrados pelo RH. */
    peloRh: number;
    /** R-114 — quem entrou nos últimos 30 dias. */
    ultimos30?: number;
    /** T232 — R-24: vagas abertas com gente do banco em processo. */
    vagasEmProcesso?: number;
    importados?: number;
  };
  /** T232 — R-24: a contagem de cada atalho (sobre a busca). */
  segmentos?: Record<
    | "todos"
    | "em_processo"
    | "ja_participaram"
    | "cadastro_aberto"
    | "importados",
    number
  >;
  /** T232 — R-24: as contagens das opções da janela "Filtrar". */
  facetas?: {
    situacao: Record<SituacaoDoFiltroDoBanco, number>;
    origem: Record<OrigemDoTalento, number>;
    locais: { valor: string; rotulo: string; n: number }[];
  };
  total: number;
  pagina: number;
  paginas: number;
  porPagina: number;
  itens: ItemDoBanco[];
}

export interface FiltrosDoBanco {
  busca?: string;
  segmento?: string;
  situacao?: string;
  origem?: string;
  experiencia?: string;
  /** T232 — a cidade do filtro "Local" ("UF|cidade"). */
  local?: string;
  uf?: string;
  cidade?: string;
  pagina?: number;
}

/** Os filtros do banco na busca da URL (vazios ficam de fora). */
export function buscaDoBanco(f: FiltrosDoBanco): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v !== undefined && v !== "" && v !== null) p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** A planilha do banco leva todos os filtrados, sem a página. */
function semPagina(f: FiltrosDoBanco): FiltrosDoBanco {
  const r = { ...f };
  delete r.pagina;
  return r;
}

export interface PerfilDoTalento {
  talento: {
    id: string;
    nome: string;
    sobrenome: string | null;
    email: string;
    cpf: string | null;
    telefone: string | null;
    cep: string | null;
    cidade: string | null;
    uf: string | null;
    bairro: string | null;
    cargoDesejado: string | null;
    experiencia: Experiencia | null;
    sobre: string | null;
    origem: OrigemDoTalento;
    colaboradorId: string | null;
    criadoEm: string;
    situacao: SituacaoDoTalento;
    /** T232 — R-25: a entrada no banco ou a última candidatura. */
    atualizadoEm?: string;
  };
  candidaturas: {
    id: string;
    etapa: Etapa;
    etapaDesde: string;
    colaboradorId: string | null;
    contratadaEm: string | null;
    reprovadaEm: string | null;
    criadoEm: string;
    /** T232 — R-25: o motivo da reprovação (texto). */
    motivo?: string | null;
    vaga: {
      id: string;
      titulo: string;
      situacao: SituacaoDaVaga;
      cidade?: string | null;
      uf?: string | null;
      encerradaEm?: string | null;
    };
  }[];
  curriculos: CurriculoDoTalento[];
  anotacoes: AnotacaoDoTalento[];
}

// ------------------------------------------------------------ T231

export type PeriodoDosIndicadores = "tudo" | "30" | "7";
export type EtapaEmAndamento = "inscritos" | "triagem" | "entrevista";
export type EtapaDeAvanco = Exclude<Etapa, "reprovados">;

export interface FaixasDeParado {
  ate2: number;
  de3a5: number;
  de6a10: number;
  mais10: number;
}

/** R-18 — os indicadores da vaga (D-26, D-27), calculados no servidor. */
export interface IndicadoresDaVaga {
  periodo: PeriodoDosIndicadores;
  poucos: boolean;
  total: number;
  ultimos7: number;
  serie14: { dia: string; total: number }[];
  /** T232 — as candidaturas dia a dia, no período inteiro. */
  porDia: { dia: string; total: number }[];
  emAndamento: number;
  semTriagem: number;
  /** T232 — quem espera há mais tempo em Inscritos ("Triar agora"). */
  paraTriar: { total: number; id: string; dias: number } | null;
  aprovados: number;
  /** T232 — aprovados ÷ candidatos, em %. */
  taxaAprovacao: number | null;
  tempoAteDecidir: number | null;
  gargalo: { etapa: EtapaEmAndamento; dias: number } | null;
  melhorDia: { dia: string; total: number } | null;
  diasSemCandidatura: number;
  funil: {
    etapa: EtapaDeAvanco;
    chegaram: number;
    seguiram: number | null;
    diasMedios: number | null;
    maisLenta: boolean;
  }[];
  ondeEstao: Record<Etapa, number>;
  tempoAberta: {
    dias: number | null;
    mediaEmpresa: number | null;
    mediaArea: number | null;
    maisRapida: number | null;
  };
  meta: { metaDias: number; restantes: number } | null;
  experiencia: Record<string, number>;
  parados: Record<EtapaEmAndamento, FaixasDeParado>;
  esperando: {
    id: string;
    nome: string;
    etapa: EtapaEmAndamento;
    dias: number;
  }[];
  reprovacoes: {
    total: number;
    porMotivo: { nome: string; total: number }[];
    porEtapa: Record<EtapaDeAvanco, number>;
    retornoPorEmail: number | null;
    lista: {
      id: string;
      nome: string;
      motivo: string | null;
      comentario: string | null;
      etapa: Etapa | null;
      data: string;
    }[];
  };
}

/** D-28 — a linha da planilha de candidatos (nunca CPF, CEP ou bairro). */
export interface CandidatoParaExportar {
  nome: string;
  sobrenome: string | null;
  email: string;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  etapa: Etapa;
  etapaDesde: string;
  criadoEm: string;
  origem: CandidaturaDoFunil["origem"];
  experiencia: Experiencia | null;
  reprovadaEm: string | null;
  motivo: string | null;
  contratado: boolean;
}

/** D-28 — a linha da planilha do banco. */
export interface TalentoParaExportar {
  nome: string;
  sobrenome: string | null;
  email: string;
  telefone: string | null;
  cidade: string | null;
  uf: string | null;
  cargoDesejado: string | null;
  experiencia: Experiencia | null;
  origem: OrigemDoTalento;
  criadoEm: string;
  situacao: SituacaoDoTalento;
  ultimaVaga: string | null;
  etapaAtual: Etapa | null;
  vagas: number;
  /** T232 — R-24: uma linha por candidatura na planilha. */
  candidaturas?: {
    vaga: string;
    vagaCidade: string | null;
    vagaUf: string | null;
    vagaSituacao: SituacaoDaVaga;
    etapa: Etapa;
    etapaDesde: string;
    criadoEm: string;
    reprovadaEm: string | null;
    contratado: boolean;
    motivo: string | null;
  }[];
}

export type OrdemDaPagina = "recentes" | "area" | "cidade";

/** R-21 — o que o editor da página de carreiras grava (D-29..D-35). */
export interface EdicaoDaPagina {
  slug: string;
  nomeNaPagina: string;
  frase: string;
  apresentacao: string;
  /** Uma por linha. */
  informacoes: string;
  corMarca: string;
  site: string;
  linkedin: string;
  instagram: string;
  youtube: string;
  /** T232 — a quinta rede. */
  facebook: string;
  /** T232 — o e-mail para dúvidas (rodapé da página). */
  contato: string;
  ordemVagas: OrdemDaPagina;
  bancoAberto: boolean;
  textoConvite: string;
  vagasOcultas: string[];
}

export interface PaginaDoEditor {
  pagina: {
    codigo: string;
    slug: string;
    nomeNaPagina: string | null;
    frase: string | null;
    apresentacao: string | null;
    informacoes: string[];
    corMarca: string | null;
    site: string | null;
    linkedin: string | null;
    instagram: string | null;
    youtube: string | null;
    /** T232 — a quinta rede. */
    facebook?: string | null;
    contato: string | null;
    ordemVagas: OrdemDaPagina;
    bancoAberto: boolean;
    textoConvite: string | null;
    logo: boolean;
    capa: boolean;
    versao: string;
    /** T232 — "Editada em … por …". */
    atualizadoEm?: string;
    atualizadoPorNome?: string | null;
  } | null;
  sugestao: string;
  /** T232 — o nome da empresa (prévia da primeira vez e nome padrão). */
  nomeEmpresa?: string;
  vagas: {
    id: string;
    titulo: string;
    area: string | null;
    cidade: string | null;
    uf: string | null;
    publicadaEm: string | null;
    ocultaNaCarreira: boolean;
    /** T232 — a linha da vaga no editor: local · modelo · contrato. */
    modeloTrabalho?: string;
    modeloNome?: string;
    regimeNome?: string;
  }[];
}

export type MotivoDoEndereco =
  "curto" | "longo" | "sem_letra" | "invalido" | "em_uso";

/** R-26 — os dados que o RH preenche de quem entra pelo RH (D-36, D-38). */
export interface PessoaDoRh {
  nome: string;
  sobrenome?: string;
  email: string;
  cpf?: string;
  telefone?: string;
  cidade?: string;
  uf?: string;
  cargoDesejado?: string;
  experiencia?: Experiencia | "";
  consentimento: boolean;
  /** T232 — R-24: "Cadastrar pessoa" com currículo (origem Cadastrado pelo RH). */
  manual?: boolean;
}

export type SituacaoDaConferencia = "pronto" | "ja_no_banco" | "com_problema";

export interface ResultadoDaImportacao {
  talentoId: string;
  jaNoBanco: boolean;
  candidaturaId: string | null;
  curriculo: SituacaoDoCurriculo;
}

export interface PesquisaParaCandidato {
  id: string;
  nome: string;
  modelo: string;
}

export interface ResultadoDoEnvioDaPesquisa {
  enviadas: number;
  jaTinham: number;
  semCpf: number;
  foraDoProcesso: number;
  naFila: number;
}

export interface PesquisaDaCandidatura {
  id: string;
  pesquisaId: string;
  nome: string;
  modelo: string;
  enviadaEm: string;
  enviadaPorNome: string | null;
  /** A situação do e-mail do convite na fila. */
  email: string | null;
  respondidaEm: string | null;
  /** Só depois da resposta (o formato da página pública de Pesquisas). */
  secoes: unknown[] | null;
  valores: { perguntaId: string; valor: unknown }[] | null;
}

const q = encodeURIComponent;

async function pedir<T>(
  rota: string,
  metodo: "GET" | "POST" = "GET",
  corpo?: unknown,
): Promise<T> {
  const escrita = metodo !== "GET";
  const enviar = async () =>
    fetch(`${BASE}${rota}`, {
      method: metodo,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(escrita ? { "Content-Type": "application/json" } : {}),
        ...(escrita ? { "x-csrf-token": await tokenCsrfParaGravacao() } : {}),
      },
      ...(escrita ? { body: JSON.stringify(corpo ?? {}) } : {}),
    });
  const res = escrita
    ? await repetirSeTokenDesatualizado(enviar)
    : await enviar();
  if (res.status === 401) clearCsrfToken();
  if (escrita) await descartarTokenSeDesatualizado(res);
  if (!res.ok) {
    throw new ErroDoRecrutamento(
      res.status,
      await res.json().catch(() => ({})),
    );
  }
  return res.json() as Promise<T>;
}

/**
 * Envia o arquivo (octet-stream) com o CSRF da sessão. T231 — cabeçalhos a
 * mais (os dados da pessoa na importação).
 */
async function enviarArquivo<T>(
  rota: string,
  arquivo: File,
  extras: Record<string, string> = {},
): Promise<T> {
  const extensao = arquivo.name.includes(".")
    ? (arquivo.name.split(".").pop() ?? "").toLowerCase()
    : "";
  const enviar = async () =>
    fetch(`${BASE}${rota}`, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/octet-stream",
        "x-csrf-token": await tokenCsrfParaGravacao(),
        "x-evolli-arquivo-tipo": arquivo.type || "application/octet-stream",
        "x-evolli-arquivo-extensao": extensao,
        "x-evolli-arquivo-nome": encodeURIComponent(arquivo.name),
        ...extras,
      },
      body: arquivo,
    });
  const res = await repetirSeTokenDesatualizado(enviar);
  if (res.status === 401) clearCsrfToken();
  await descartarTokenSeDesatualizado(res);
  if (!res.ok) {
    throw new ErroDoRecrutamento(
      res.status,
      await res.json().catch(() => ({})),
    );
  }
  return res.json() as Promise<T>;
}

export const recrutamentoClient = {
  listarVagas: () => pedir<ListaDeVagas>("/vagas"),
  vaga: (id: string) => pedir<DetalheDaVaga>(`/vagas/${q(id)}`),
  beneficiosDisponiveis: () =>
    pedir<
      {
        id: string;
        nome: string;
        categoria: string;
        /** R-119 — "R$ 30,00 por dia útil · coparticipação" (ou nada). */
        detalhe?: string | null;
      }[]
    >("/beneficios-disponiveis"),
  /** R-117 — a cidade e a UF do cadastro da empresa ativa. */
  localDaEmpresa: () =>
    pedir<{ cidade: string | null; uf: string | null }>("/local-da-empresa"),
  previaDoEmail: (tipo: "reprovacao" | "encerramento", vagaId: string) =>
    pedir<{ assunto: string; texto: string }>(
      `/emails/previa?tipo=${tipo}&vagaId=${q(vagaId)}`,
    ),
  garantirCarreiras: () =>
    pedir<PaginaDeCarreiras & { bancoAberto: boolean }>(
      "/carreiras/garantir",
      "POST",
    ),
  criarVaga: (dados: DadosDaVaga, publicar: boolean, etapaAlcancada: number) =>
    pedir<ResultadoDaPublicacao>("/vagas", "POST", {
      ...dados,
      publicar,
      etapaAlcancada,
    }),
  editarVaga: (id: string, dados: DadosDaVaga, etapaAlcancada: number) =>
    pedir<{ id: string; situacao: SituacaoDaVaga }>(
      `/vagas/${q(id)}/editar`,
      "POST",
      {
        ...dados,
        etapaAlcancada,
      },
    ),
  publicar: (id: string) =>
    pedir<ResultadoDaPublicacao>(`/vagas/${q(id)}/publicar`, "POST"),
  previaDoEncerramento: (id: string) =>
    pedir<PreviaDoEncerramento>(`/vagas/${q(id)}/encerramento`),
  encerrar: (id: string, avisar: boolean) =>
    pedir<{ avisados: number }>(`/vagas/${q(id)}/encerrar`, "POST", { avisar }),
  reabrir: (id: string) =>
    pedir<{ id: string }>(`/vagas/${q(id)}/reabrir`, "POST"),
  duplicar: (
    id: string,
    titulo: string,
    levarSalario: boolean,
    levarPerfil: boolean,
  ) =>
    pedir<{ id: string }>(`/vagas/${q(id)}/duplicar`, "POST", {
      titulo,
      levarSalario,
      levarPerfil,
    }),
  excluir: (id: string, confirmarCandidatos: boolean) =>
    pedir<{ candidaturasApagadas: number }>(`/vagas/${q(id)}/excluir`, "POST", {
      confirmarCandidatos,
    }),
  meta: (id: string, metaDias: number | null) =>
    pedir<{ metaDias: number | null }>(`/vagas/${q(id)}/meta`, "POST", {
      metaDias,
    }),
  funil: (vagaId: string) =>
    pedir<{ candidaturas: CandidaturaDoFunil[] }>(
      `/vagas/${q(vagaId)}/candidaturas`,
    ),
  adicionarDoBanco: (vagaId: string, talentoIds: string[]) =>
    pedir<{ adicionados: number; jaEstavam: number }>(
      `/vagas/${q(vagaId)}/candidaturas`,
      "POST",
      { talentoIds },
    ),
  ficha: (candidaturaId: string) =>
    pedir<FichaDoCandidato>(`/candidaturas/${q(candidaturaId)}`),
  mover: (ids: string[], etapa: Etapa) =>
    pedir<{ movidas: number }>("/candidaturas/mover", "POST", { ids, etapa }),
  reprovar: (
    ids: string[],
    motivo: MotivoEscolhido,
    comentario: string,
    avisar: boolean,
  ) =>
    pedir<{ reprovadas: number; avisos: number }>(
      "/candidaturas/reprovar",
      "POST",
      {
        ids,
        motivo,
        comentario,
        avisar,
      },
    ),
  desfazerReprovacao: (id: string) =>
    pedir<{ etapa: Etapa }>(
      `/candidaturas/${q(id)}/desfazer-reprovacao`,
      "POST",
    ),
  aprovar: (
    id: string,
    demais: "deixar" | "reprovar_avisando" | "reprovar_sem_aviso",
    encerrarVaga: boolean,
  ) =>
    pedir<{ reprovadas: number; avisos: number; vagaEncerrada: boolean }>(
      `/candidaturas/${q(id)}/aprovar`,
      "POST",
      { demais, encerrarVaga },
    ),
  registrarContratacao: (id: string, colaboradorId: string) =>
    pedir<{ colaboradorId: string }>(
      `/candidaturas/${q(id)}/contratacao`,
      "POST",
      {
        colaboradorId,
      },
    ),
  corrigirDados: (id: string, dados: Record<string, unknown>) =>
    pedir<{ id: string }>(`/candidaturas/${q(id)}/dados`, "POST", dados),
  anotar: (id: string, texto: string) =>
    pedir<{ id: string }>(`/candidaturas/${q(id)}/anotacoes`, "POST", {
      texto,
    }),
  excluirAnotacao: (anotacaoId: string) =>
    pedir<{ id: string }>(`/anotacoes/${q(anotacaoId)}/excluir`, "POST"),
  motivos: () => pedir<MotivosDeReprovacao>("/motivos"),
  arquivarMotivo: (id: string) =>
    pedir<{ id: string }>(`/motivos/${q(id)}/arquivar`, "POST"),
  talentos: (f: FiltrosDoBanco) =>
    pedir<PaginaDoBanco>(`/talentos${buscaDoBanco(f)}`),
  talento: (id: string) => pedir<PerfilDoTalento>(`/talentos/${q(id)}`),
  excluirTalento: (id: string, confirmacao: string) =>
    pedir<{ id: string }>(`/talentos/${q(id)}/excluir`, "POST", {
      confirmacao,
    }),
  // R-106 e R-107 — lote do banco, edição e anotação no perfil.
  excluirTalentos: (talentoIds: string[], confirmacao: string) =>
    pedir<{ excluidos: number }>("/talentos/exclusao", "POST", {
      talentoIds,
      confirmacao,
    }),
  corrigirTalento: (id: string, dados: PessoaDoRh) =>
    pedir<{ id: string }>(`/talentos/${q(id)}/dados`, "POST", dados),
  anotarTalento: (id: string, texto: string) =>
    pedir<{ id: string }>(`/talentos/${q(id)}/anotacoes`, "POST", { texto }),
  /** R-110 — os bytes do currículo, para o visualizador (blob local). */
  arquivoDoCurriculo: async (curriculoId: string): Promise<Blob> => {
    const res = await fetch(`${BASE}/curriculos/${q(curriculoId)}/arquivo`, {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) throw new ErroDoRecrutamento(res.status, {});
    return res.blob();
  },
  adicionarAVaga: (talentoId: string, vagaId: string) =>
    pedir<{ adicionados: number; jaEstavam: number }>(
      `/talentos/${q(talentoId)}/vagas`,
      "POST",
      { vagaId },
    ),
  trocarCurriculo: (talentoId: string, arquivo: File, candidaturaId?: string) =>
    enviarArquivo<{ id: string; situacao: SituacaoDoCurriculo }>(
      `/talentos/${q(talentoId)}/curriculos${candidaturaId ? `?candidaturaId=${q(candidaturaId)}` : ""}`,
      arquivo,
    ),
  urlDoCurriculo: (curriculoId: string, ver = false) =>
    `${BASE}/curriculos/${q(curriculoId)}/arquivo${ver ? "?ver=1" : ""}`,
  verificarCurriculo: (curriculoId: string) =>
    pedir<{ situacao: SituacaoDoCurriculo }>(
      `/curriculos/${q(curriculoId)}/verificacao`,
      "POST",
    ),
  // -------------------------------------------------------------- T232
  roteiro: (candidaturaId: string) =>
    pedir<PerguntaDoRoteiro[]>(`/candidaturas/${q(candidaturaId)}/roteiro`),
  criarPergunta: (candidaturaId: string, dados: DadosDaPergunta) =>
    pedir<PerguntaDoRoteiro>(
      `/candidaturas/${q(candidaturaId)}/roteiro`,
      "POST",
      dados,
    ),
  editarPergunta: (perguntaId: string, dados: DadosDaPergunta) =>
    pedir<PerguntaDoRoteiro>(`/roteiro/${q(perguntaId)}`, "POST", dados),
  arquivarPergunta: (perguntaId: string) =>
    pedir<{ id: string }>(`/roteiro/${q(perguntaId)}/arquivar`, "POST"),
  restaurarPergunta: (perguntaId: string) =>
    pedir<{ id: string }>(`/roteiro/${q(perguntaId)}/restaurar`, "POST"),
  anotarPergunta: (perguntaId: string, texto: string) =>
    pedir<{ id: string; anotacao: string | null }>(
      `/roteiro/${q(perguntaId)}/anotacao`,
      "POST",
      { texto },
    ),
  documentos: (candidaturaId: string) =>
    pedir<DocumentoDaCandidatura[]>(
      `/candidaturas/${q(candidaturaId)}/documentos`,
    ),
  anexarDocumento: (
    candidaturaId: string,
    tipo: string,
    rotulo: string,
    arquivo: File,
  ) =>
    enviarArquivo<{
      id: string;
      situacao: SituacaoDoCurriculo;
      rotulo: string;
    }>(
      `/candidaturas/${q(candidaturaId)}/documentos?tipo=${q(tipo)}&rotulo=${q(rotulo)}`,
      arquivo,
    ),
  urlDoDocumento: (documentoId: string) =>
    `${BASE}/documentos/${q(documentoId)}/arquivo`,
  editarAnotacao: (anotacaoId: string, texto: string) =>
    pedir<{ id: string; editadoEm: string }>(
      `/anotacoes/${q(anotacaoId)}/editar`,
      "POST",
      { texto },
    ),
  avisarReprovacao: (candidaturaId: string) =>
    pedir<{ avisado: boolean }>(
      `/candidaturas/${q(candidaturaId)}/avisar-reprovacao`,
      "POST",
    ),
  // -------------------------------------------------------------- T231
  indicadores: (vagaId: string, periodo: PeriodoDosIndicadores) =>
    pedir<IndicadoresDaVaga>(
      `/vagas/${q(vagaId)}/indicadores?periodo=${periodo}`,
    ),
  exportarCandidatos: (vagaId: string) =>
    pedir<{ vaga: { titulo: string }; candidatos: CandidatoParaExportar[] }>(
      `/vagas/${q(vagaId)}/exportacao`,
    ),
  paginaDeCarreiras: () => pedir<PaginaDoEditor>("/carreiras"),
  enderecoDisponivel: (slug: string) =>
    pedir<{
      slug: string;
      disponivel: boolean;
      motivo: MotivoDoEndereco | null;
    }>(`/carreiras/endereco?slug=${q(slug)}`),
  criarPaginaDeCarreiras: (slug: string) =>
    pedir<{ codigo: string; slug: string; criada: boolean }>(
      "/carreiras/criar",
      "POST",
      { slug },
    ),
  salvarPaginaDeCarreiras: (dados: EdicaoDaPagina) =>
    pedir<{ alterou: boolean; codigo: string; slug: string }>(
      "/carreiras/salvar",
      "POST",
      dados,
    ),
  trocarImagemDaPagina: (tipo: "logo" | "capa", arquivo: File) =>
    enviarArquivo<{ tipo: string; ok: true }>(
      `/carreiras/imagem?tipo=${tipo}`,
      arquivo,
    ),
  removerImagemDaPagina: (tipo: "logo" | "capa") =>
    pedir<{ tipo: string; ok: true }>(
      `/carreiras/imagem/remover?tipo=${tipo}`,
      "POST",
    ),
  conferirImportacao: (itens: PessoaDoRh[]) =>
    pedir<{
      itens: {
        situacao: SituacaoDaConferencia;
        talentoId: string | null;
        erros: CampoRecusado[];
      }[];
    }>("/banco/importacao/conferir", "POST", { itens }),
  importarCurriculo: (
    dados: PessoaDoRh,
    arquivo: File,
    vagaId: string | null,
  ) =>
    enviarArquivo<ResultadoDaImportacao>(
      `/banco/importacao${vagaId ? `?vagaId=${q(vagaId)}` : ""}`,
      arquivo,
      {
        "x-evolli-importacao-dados": encodeURIComponent(JSON.stringify(dados)),
      },
    ),
  cadastrarPessoa: (dados: PessoaDoRh) =>
    pedir<{ id: string; jaNoBanco: boolean }>("/banco/pessoas", "POST", dados),
  // T232 — R-24: a planilha segue a busca, o atalho e os filtros da tela.
  exportarBanco: (f: FiltrosDoBanco = {}) =>
    pedir<{ talentos: TalentoParaExportar[] }>(
      `/banco/exportacao${buscaDoBanco(semPagina(f))}`,
    ),
  pesquisasDisponiveis: () =>
    pedir<PesquisaParaCandidato[]>("/pesquisas-disponiveis"),
  enviarPesquisa: (
    vagaId: string,
    candidaturaIds: string[],
    pesquisaId: string,
  ) =>
    pedir<ResultadoDoEnvioDaPesquisa>(`/vagas/${q(vagaId)}/pesquisas`, "POST", {
      candidaturaIds,
      pesquisaId,
    }),
  pesquisasDaCandidatura: (candidaturaId: string) =>
    pedir<PesquisaDaCandidatura[]>(
      `/candidaturas/${q(candidaturaId)}/pesquisas`,
    ),
};

export type ClienteDoRecrutamento = typeof recrutamentoClient;
