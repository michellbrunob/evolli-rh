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
  candidatos: { total: number; novos: number; etapas: ContagemPorEtapa };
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
  telefone: string;
  cidade: string | null;
  uf: string | null;
  experiencia: Experiencia | null;
  etapa: Etapa;
  etapaDesde: string;
  origem: "formulario" | "banco_de_talentos";
  criadoEm: string;
  colaboradorId: string | null;
  contratadaEm: string | null;
  reprovadaEm: string | null;
  motivoReprovacao: string | null;
  motivoNome: string | null;
  temCurriculo: boolean;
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
    | "curriculo_trocado";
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
    cpf: string;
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
}

export type MotivoEscolhido =
  { codigo: string } | { proprioId: string } | { novo: string };

export interface ItemDoBanco {
  id: string;
  nome: string;
  sobrenome: string | null;
  email: string;
  telefone: string;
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
}

export interface PaginaDoBanco {
  resumo: {
    total: number;
    emProcesso: number;
    novos: number;
    cadastroAberto: number;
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
  uf?: string;
  cidade?: string;
  pagina?: number;
}

export interface PerfilDoTalento {
  talento: {
    id: string;
    nome: string;
    sobrenome: string | null;
    email: string;
    cpf: string;
    telefone: string;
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
  };
  candidaturas: {
    id: string;
    etapa: Etapa;
    etapaDesde: string;
    colaboradorId: string | null;
    contratadaEm: string | null;
    reprovadaEm: string | null;
    criadoEm: string;
    vaga: { id: string; titulo: string; situacao: SituacaoDaVaga };
  }[];
  curriculos: CurriculoDoTalento[];
  anotacoes: AnotacaoDoTalento[];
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

/** Envia o currículo (octet-stream) com o CSRF da sessão. */
async function enviarArquivo<T>(rota: string, arquivo: File): Promise<T> {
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
    pedir<{ id: string; nome: string; categoria: string }[]>(
      "/beneficios-disponiveis",
    ),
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
    pedir<{ avisados: number }>(`/vagas/${q(id)}/encerramento`),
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
  talentos: (f: FiltrosDoBanco) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) {
      if (v !== undefined && v !== "" && v !== null) p.set(k, String(v));
    }
    const s = p.toString();
    return pedir<PaginaDoBanco>(`/talentos${s ? `?${s}` : ""}`);
  },
  talento: (id: string) => pedir<PerfilDoTalento>(`/talentos/${q(id)}`),
  excluirTalento: (id: string, confirmacao: string) =>
    pedir<{ id: string }>(`/talentos/${q(id)}/excluir`, "POST", {
      confirmacao,
    }),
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
};

export type ClienteDoRecrutamento = typeof recrutamentoClient;
