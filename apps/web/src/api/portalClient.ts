/**
 * T224 — Portal do colaborador.
 *
 * Público (sem sessão):
 *   POST /portal/ativacao/abrir        primeiro nome e empresa do convite
 *   POST /portal/ativacao/confirmar    etapa 1 (CPF) → login e telefone
 *   POST /portal/ativacao/concluir     etapa 2 → cria o acesso e entra
 *   POST /portal/primeiro-acesso       reenvia o link (resposta neutra)
 *
 * Portal (sessão de colaborador; a pessoa vem SEMPRE da sessão):
 *   GET  /portal/eu, /inicio, /calendario, /escala, /ponto, /dados,
 *        /documentos, /holerites, /beneficios, /ferias, /pesquisas,
 *        /desenvolvimento, /solicitacoes
 *   POST /portal/eu/dados/alteracoes, /ferias, /documentos, /senha, ...
 *
 * RH (rh/dp/master):
 *   GET  /portal/convites, /convites/previa, /convites/:colaboradorId
 *   POST /portal/convites, /convites/:colaboradorId/revogar
 *   GET  /portal/alteracoes ; POST /portal/alteracoes/:id/{aprovar,recusar}
 *
 * O token do convite vai no CORPO (nunca na URL do servidor).
 */
import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  repetirSeTokenDesatualizado,
  setCsrfToken,
  tokenCsrfParaGravacao,
} from "./csrfClient";
import { faltasDoCorpo, type FaltaDaSenha } from "../format/senha";
import type {
  AusenciaApi,
  AvisoCltApi,
  FeriasDoColaboradorApi,
  TipoAusencia,
} from "./ausenciasClient";

// ---------------------------------------------------------------- erros

export type CodigoDoPortal =
  | "convite_invalido"
  | "convite_expirado"
  | "convite_usado"
  | "cpf_nao_confere"
  | "cpf_ausente"
  | "senha_fraca"
  | "senha_atual_incorreta"
  | "termos_obrigatorios"
  | "email_em_uso"
  | "dados_recusados"
  | "alteracao_pendente"
  | "alteracao_decidida"
  | "pedido_bloqueado"
  | "pedido_nao_cancelavel"
  | "pesquisa_indisponivel"
  | "sem_sugestao"
  | "sem_cadastro"
  | "sem_vinculo_ativo";

export interface CampoRecusado {
  campo: string;
  motivo:
    | "nao_editavel"
    | "obrigatorio"
    | "invalido"
    | "longo_demais"
    | "sem_alteracao"
    | "futura";
}

export type ViolacaoDaPoliticaApi =
  | { regra: "antecedencia_minima"; dias: number; minimo: number }
  | { regra: "antecedencia_maxima"; meses: number; maximo: number }
  | { regra: "duracao_minima"; dias: number; minimo: number }
  | { regra: "duracao_maxima"; dias: number; maximo: number }
  | { regra: "periodos_por_ano"; ordem: number; maximo: number }
  | { regra: "periodo_maior"; minimo: number }
  | { regra: "intervalo"; dias: number; minimo: number }
  | {
      regra: "inicio_antes_de_descanso";
      antesDe: "domingo" | "feriado";
      dia: string;
    }
  | { regra: "inicio_no_descanso"; dia: string }
  | { regra: "volta_na_sexta"; dia: string }
  | { regra: "volta_na_vespera"; dia: string }
  | { regra: "bloqueio"; nome: string; inicio: string; fim: string }
  | { regra: "alem_do_saldo" }
  | { regra: "equipe"; fora: number; maximo: number };

export type BloqueioDoPedido =
  | { regra: "tipo_nao_permitido" }
  | { regra: "inicio_no_passado" }
  | { regra: "retroativo_demais"; limite: number }
  | { regra: "observacao_longa"; maximo: number }
  | { regra: "clt"; aviso: AvisoCltApi }
  | { regra: "politica"; violacao: ViolacaoDaPoliticaApi };

export class ErroDoPortal extends Error {
  readonly codigo: CodigoDoPortal | null;
  readonly restantes: number | null;
  readonly campos: readonly CampoRecusado[];
  readonly bloqueios: readonly BloqueioDoPedido[];
  /** Erros de campo das regras do cadastro (ex.: `sobreposicao`). */
  readonly erros: readonly { campo: string; motivo: string }[];
  /** T243 — na senha recusada (`senha_fraca`), o que faltou. */
  readonly faltas: readonly FaltaDaSenha[];

  constructor(
    readonly status: number,
    corpo: unknown,
  ) {
    super("Erro na requisição.");
    this.name = "ErroDoPortal";
    const c = (typeof corpo === "object" && corpo !== null ? corpo : {}) as {
      codigo?: unknown;
      restantes?: unknown;
      campos?: unknown;
      bloqueios?: unknown;
      erros?: unknown;
    };
    this.codigo =
      typeof c.codigo === "string" ? (c.codigo as CodigoDoPortal) : null;
    this.restantes = typeof c.restantes === "number" ? c.restantes : null;
    this.faltas = faltasDoCorpo(corpo);
    this.campos = Array.isArray(c.campos) ? (c.campos as CampoRecusado[]) : [];
    this.bloqueios = Array.isArray(c.bloqueios)
      ? (c.bloqueios as BloqueioDoPedido[])
      : [];
    this.erros = Array.isArray(c.erros)
      ? (c.erros as { campo: string; motivo: string }[])
      : [];
  }
}

type Metodo = "GET" | "POST";

async function pedir<T>(
  rota: string,
  metodo: Metodo = "GET",
  corpo?: unknown,
  opcoes: { publico?: boolean } = {},
): Promise<T> {
  const escrita = metodo !== "GET" && !opcoes.publico;
  const enviar = async () =>
    fetch(`/v1${rota}`, {
      method: metodo,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(escrita ? { "x-csrf-token": await tokenCsrfParaGravacao() } : {}),
      },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    });
  const res = escrita
    ? await repetirSeTokenDesatualizado(enviar)
    : await enviar();
  if (res.status === 401) clearCsrfToken();
  if (escrita) await descartarTokenSeDesatualizado(res);
  if (!res.ok) {
    throw new ErroDoPortal(res.status, await res.json().catch(() => ({})));
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const q = encodeURIComponent;

// ---------------------------------------------------------------- público

export function abrirConvite(
  token: string,
): Promise<{ primeiroNome: string; empresa: string }> {
  return pedir("/portal/ativacao/abrir", "POST", { token }, { publico: true });
}

export function confirmarIdentidade(
  token: string,
  cpf: string,
): Promise<{ emailLogin: string; telefone: string | null }> {
  return pedir(
    "/portal/ativacao/confirmar",
    "POST",
    { token, cpf },
    { publico: true },
  );
}

/** Cria o acesso; a sessão nasce no servidor e o token CSRF fica em memória. */
export async function concluirAtivacao(dados: {
  token: string;
  cpf: string;
  senha: string;
  emailAvisos?: string;
  telefone?: string;
}): Promise<void> {
  const r = await pedir<{ csrfToken: string }>(
    "/portal/ativacao/concluir",
    "POST",
    { ...dados, aceiteTermos: true },
    { publico: true },
  );
  setCsrfToken(r.csrfToken);
}

export async function pedirPrimeiroAcesso(email: string): Promise<void> {
  await pedir("/portal/primeiro-acesso", "POST", { email }, { publico: true });
}

// ---------------------------------------------------------------- Portal

export type TipoVinculoApi =
  "clt" | "pj" | "estagio" | "aprendiz" | "temporario" | "freelancer" | string;

export interface PerfilDoPortal {
  nome: string;
  emailLogin: string;
  empresa: { nome: string; codigo: string; cnpj: string | null };
  /** "Minha escala" só no menu de quem tem escala ou padrão. */
  temEscala: boolean;
  cargo: string | null;
  departamento: string | null;
  tipoVinculo: TipoVinculoApi | null;
  admissao: string | null;
  matricula: string | null;
  pendencias: PendenciasDoPortal;
}

export interface PendenciasDoPortal {
  pesquisas: number;
  pedidosEmAberto: number;
  alteracaoPendente: boolean;
  /** T225 — publicações novas no mural desde a última visita. */
  muralNovas?: number;
  /** T258 — holerites em que o RH pediu a confirmação do recebimento. */
  holeritesAConfirmar?: number;
}

export function obterPerfil(): Promise<PerfilDoPortal> {
  return pedir("/portal/eu");
}

export interface InicioDoPortal {
  pendencias: PendenciasDoPortal;
  aniversarios: { nome: string; dia: string; voce: boolean }[];
  eventos: { dia: string; nome: string; tipo: "feriado" }[];
}

export function obterInicio(): Promise<InicioDoPortal> {
  return pedir("/portal/eu/inicio");
}

/** T225 — evento do mural no mês do calendário. */
export interface EventoDoMuralNoCalendario {
  id: string;
  titulo: string;
  dia: string;
  inicio: string;
  fim: string | null;
  formato: "local" | "online";
  local: string | null;
}

export interface CalendarioDoPortal {
  mes: string;
  /** T234 — `fecha: false` é ponto facultativo (opcional em respostas antigas). */
  feriados: { dia: string; nome: string; fecha?: boolean }[];
  aniversarios: { nome: string; dia: string; voce: boolean }[];
  ausencias: {
    id: string;
    tipo: TipoAusencia;
    inicio: string;
    fim: string | null;
    status: string;
  }[];
  /** T225 — os eventos do mural no mês (opcional em respostas antigas). */
  eventos?: EventoDoMuralNoCalendario[];
  /**
   * T234 (R-20) — "Próximos" (90 dias): o próximo evento com a resposta de
   * presença, as próximas férias aprovadas e até 4 feriados e aniversários.
   */
  proximos: ProximosDoPortal;
}

export type PresencaNoEvento = "vou" | "talvez" | "nao_vou";

export interface ProximosDoPortal {
  evento:
    (EventoDoMuralNoCalendario & { presenca: PresencaNoEvento | null }) | null;
  ferias: { inicio: string; fim: string; dias: number; volta: string } | null;
  datas: {
    dia: string;
    nome: string;
    tipo: "feriado" | "aniversario";
    voce: boolean;
    /** O dia fecha (ponto facultativo e aniversário, não). */
    fecha?: boolean;
  }[];
}

export function obterCalendario(mes: string): Promise<CalendarioDoPortal> {
  return pedir(`/portal/eu/calendario?mes=${q(mes)}`);
}

export interface PeriodoDaEscala {
  inicio?: string;
  fim?: string;
  [chave: string]: unknown;
}

export interface EscalaDoPortal {
  padrao: {
    modelo: string;
    diasTrabalho: number[];
    turno: string | null;
  } | null;
  empresaPublica: boolean;
  dias: {
    dia: string;
    tipo: string;
    turno: string | null;
    periodos: unknown;
    intervaloMinutos: number;
    observacao: string | null;
  }[];
}

export function obterEscala(
  inicio: string,
  fim: string,
): Promise<EscalaDoPortal> {
  return pedir(`/portal/eu/escala?inicio=${q(inicio)}&fim=${q(fim)}`);
}

export interface PontoDoPortal {
  mes: string;
  dias: { dia: string; marcacoes: { hora: string; tipo: string }[] }[];
}

export function obterPonto(mes: string): Promise<PontoDoPortal> {
  return pedir(`/portal/eu/ponto?mes=${q(mes)}`);
}

export type CampoEditavel =
  | "emailPessoal"
  | "celular"
  | "genero"
  | "estadoCivil"
  | "contatoEmergenciaNome"
  | "contatoEmergenciaTelefone"
  | "cep"
  | "logradouro"
  | "numero"
  | "complemento"
  | "bairro"
  | "cidade"
  | "estado";

export interface AlteracaoDeDados {
  id: string;
  colaborador: { id: string; nome: string };
  situacao: "pendente" | "aprovada" | "recusada" | "cancelada";
  mudancas: {
    campo: CampoEditavel;
    rotulo: string;
    de: string | null;
    para: string | null;
  }[];
  pedidoEm: string;
  decididoEm: string | null;
  motivoRecusa: string | null;
}

export interface SalarioDoPortal {
  id: string;
  vigenciaInicio: string;
  salarioBruto: string;
  cargo: string | null;
  modeloContrato: string | null;
  origem: string;
}

export interface DependenteDoPortal {
  id: string;
  nome: string;
  parentesco: string;
  dataNascimento: string | null;
  cpf: string | null;
}

export interface ContaBancariaDoPortal {
  id: string;
  banco: string;
  tipo: "corrente" | "poupanca" | "salario" | "pagamento";
  agencia: string;
  conta: string;
  pix: string | null;
  principal: boolean;
}

export interface FormacaoDoPortal {
  id: string;
  tipo: string;
  instituicao: string;
  curso: string;
  cargaHoraria: number | null;
  inicio: string | null;
  conclusao: string | null;
  documentoId: string | null;
}

export interface DadosDoPortal {
  nomeCompleto: string;
  contasBancarias: ContaBancariaDoPortal[];
  formacoes: FormacaoDoPortal[];
  pessoais: {
    dataNascimento: string | null;
    genero: string | null;
    estadoCivil: string | null;
    cpf: string | null;
    rg: string | null;
  };
  contatos: {
    emailPessoal: string | null;
    celular: string | null;
    telefone: string | null;
  };
  endereco: {
    cep: string | null;
    logradouro: string | null;
    numero: string | null;
    complemento: string | null;
    bairro: string | null;
    cidade: string | null;
    estado: string | null;
  } | null;
  emergencia: { nome: string | null; telefone: string | null };
  contrato: {
    tipo: TipoVinculoApi;
    cargo: string | null;
    admissao: string;
    matricula: string | null;
    jornadaSemanalHoras: number | null;
    /** O turno da escala vigente ou a jornada da ficha. */
    jornada?: string | null;
    escala: string | null;
  } | null;
  pendente: AlteracaoDeDados | null;
  ultimaDecidida: AlteracaoDeDados | null;
  salarios: SalarioDoPortal[];
  dependentes: DependenteDoPortal[];
}

export function obterDados(): Promise<DadosDoPortal> {
  return pedir("/portal/eu/dados");
}

export function pedirAlteracao(
  mudancas: Partial<Record<CampoEditavel, string | null>>,
): Promise<AlteracaoDeDados> {
  return pedir("/portal/eu/dados/alteracoes", "POST", { mudancas });
}

export function cancelarAlteracao(id: string): Promise<void> {
  return pedir(`/portal/eu/dados/alteracoes/${q(id)}/cancelar`, "POST");
}

export interface DocumentoDoPortal {
  id: string;
  categoria: string;
  nome: string | null;
  origem: "rh" | "portal";
  revisao: { situacao: string; motivo?: string | null } & Record<
    string,
    unknown
  >;
  nomeArquivo: string | null;
  formato?: string | null;
  estado?: string;
  enviadoEm?: string;
  [chave: string]: unknown;
}

export function listarDocumentos(): Promise<DocumentoDoPortal[]> {
  return pedir("/portal/eu/documentos");
}

export function urlDoDocumento(id: string): string {
  return `/v1/portal/eu/documentos/${q(id)}/arquivo`;
}

export async function anexarDocumento(dados: {
  categoria: string;
  nome?: string;
  arquivo: File;
}): Promise<DocumentoDoPortal> {
  const extensao = dados.arquivo.name.includes(".")
    ? dados.arquivo.name.split(".").pop()!.toLowerCase()
    : "";
  const enviar = async () =>
    fetch("/v1/portal/eu/documentos", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/octet-stream",
        "x-csrf-token": await tokenCsrfParaGravacao(),
        "x-evolli-documento-categoria": dados.categoria,
        "x-evolli-documento-tipo":
          dados.arquivo.type || "application/octet-stream",
        "x-evolli-documento-extensao": extensao,
        "x-evolli-documento-arquivo": encodeURIComponent(dados.arquivo.name),
        ...(dados.nome
          ? { "x-evolli-documento-nome": encodeURIComponent(dados.nome) }
          : {}),
      },
      body: dados.arquivo,
    });
  const res = await repetirSeTokenDesatualizado(enviar);
  if (res.status === 401) clearCsrfToken();
  if (!res.ok)
    throw new ErroDoPortal(res.status, await res.json().catch(() => ({})));
  return res.json() as Promise<DocumentoDoPortal>;
}

export type TipoDoHoleriteNoPortal =
  | "mensal"
  | "adiantamento"
  | "decimo_primeira"
  | "decimo_segunda"
  | "ferias"
  | "plr";

export interface HoleriteDoPortal {
  id: string;
  /** T258 — do mesmo mês pode haver mais de um (mensal, férias, 13º…). */
  tipo: TipoDoHoleriteNoPortal;
  /** `AAAA-MM`. */
  competencia: string;
  formato: string | null;
  /** Verificado pelo antivírus: dá para ver e baixar. */
  disponivel: boolean;
  enviadoEm: string;
  /** T258 — o RH pediu a confirmação do recebimento. */
  pedeConfirmacao: boolean;
  confirmadoEm: string | null;
}

/** T258 — "recebi": só a primeira vez conta. */
export function confirmarHolerite(
  id: string,
): Promise<{ confirmadoEm: string }> {
  return pedir(`/portal/eu/holerites/${id}/confirmar`, "POST");
}

export function listarHolerites(): Promise<{
  itens: HoleriteDoPortal[];
  fonteDisponivel: boolean;
}> {
  return pedir("/portal/eu/holerites");
}

// ---- T224 (paridade): pedidos que o RH aprova e o CEP

export type TipoDePedidoDoPortal =
  "dependente" | "conta_bancaria" | "formacao" | "troca_escala";

export type SituacaoDoPedidoDoPortal =
  "aguardando_gestor" | "pendente" | "aprovada" | "recusada" | "cancelada";

export interface PedidoAoRh {
  id: string;
  tipo: TipoDePedidoDoPortal;
  situacao: SituacaoDoPedidoDoPortal;
  conteudo: Record<string, unknown>;
  colaborador: { id: string; nome: string };
  documentoId: string | null;
  pedidoEm: string;
  decididoEm: string | null;
  motivoRecusa: string | null;
}

/** Dependente, conta bancária, formação ou troca na escala (CSRF). */
export function fazerPedido(
  tipo: TipoDePedidoDoPortal,
  conteudo: Record<string, unknown>,
  documentoId?: string,
): Promise<PedidoAoRh> {
  return pedir("/portal/eu/pedidos", "POST", {
    tipo,
    conteudo,
    ...(documentoId ? { documentoId } : {}),
  });
}

export function listarMeusPedidos(): Promise<PedidoAoRh[]> {
  return pedir("/portal/eu/pedidos");
}

export function cancelarMeuPedido(id: string): Promise<void> {
  return pedir(`/portal/eu/pedidos/${q(id)}/cancelar`, "POST");
}

export interface EnderecoDoCep {
  cep: string;
  logradouro: string | null;
  bairro: string | null;
  cidade: string | null;
  /** A sigla da UF ("SP"). */
  uf: string | null;
  /** O nome do estado ("São Paulo"), quando o fornecedor informa. */
  estado: string | null;
  [chave: string]: unknown;
}

export function consultarCep(cep: string): Promise<EnderecoDoCep> {
  return pedir(`/portal/eu/cep/${q(cep.replace(/\D/g, ""))}`);
}

/** "Não é <nome>? Avise o RH": cancela o link e avisa o RH (público). */
export async function avisarQueNaoSou(token: string): Promise<void> {
  await pedir("/portal/ativacao/nao-sou", "POST", { token }, { publico: true });
}

// ---- RH: pedidos do Portal e registros da ficha

/** T224 — o contador do item "Portal" do menu (empresa ativa). */
export function contarPendentesDoPortal(): Promise<{ pendentes: number }> {
  return pedir("/portal/pendentes");
}

export function listarPedidosDoPortal(
  situacao: "pendente" | "decididas" = "pendente",
): Promise<{ itens: PedidoAoRh[]; pendentes: number }> {
  return pedir(`/portal/pedidos?situacao=${situacao}`);
}

export function aprovarPedidoDoPortal(id: string): Promise<PedidoAoRh> {
  return pedir(`/portal/pedidos/${q(id)}/aprovar`, "POST");
}

export function recusarPedidoDoPortal(
  id: string,
  motivo: string,
): Promise<PedidoAoRh> {
  return pedir(`/portal/pedidos/${q(id)}/recusar`, "POST", { motivo });
}

export function registrosDoColaborador(colaboradorId: string): Promise<{
  contas: ContaBancariaDoPortal[];
  formacoes: FormacaoDoPortal[];
}> {
  return pedir(`/portal/registros/${q(colaboradorId)}`);
}

export interface BeneficiosDoPortal {
  competencia: string;
  salarioBruto: number | null;
  beneficios: {
    id: string;
    nome: string;
    categoria: string;
    situacao: "ativo" | "pausado" | "encerrado";
    valor: number;
    empresa: number;
    desconto: number;
    adicional: number;
  }[];
}

export function listarBeneficios(
  competencia?: string,
): Promise<BeneficiosDoPortal> {
  return pedir(
    `/portal/eu/beneficios${competencia ? `?competencia=${q(competencia)}` : ""}`,
  );
}

export interface DetalheDoBeneficio {
  id: string;
  nome: string;
  categoria: string;
  situacao: "ativo" | "pausado" | "encerrado";
  desde: string;
  meses: {
    competencia: string;
    desconto: number;
    empresa: number;
    adicional: number;
  }[];
}

export function obterBeneficio(
  id: string,
  competencia?: string,
): Promise<DetalheDoBeneficio> {
  return pedir(
    `/portal/eu/beneficios/${q(id)}${competencia ? `?competencia=${q(competencia)}` : ""}`,
  );
}

export type AusenciaDoPortal = AusenciaApi & { pedidoPorVoce: boolean };

export type FeriasDoPortal = Omit<FeriasDoColaboradorApi, "historico"> & {
  historico: AusenciaDoPortal[];
};

export function obterFerias(): Promise<FeriasDoPortal> {
  return pedir("/portal/eu/ferias");
}

export type TipoDoPortal =
  | "ferias"
  | "day_off"
  | "licenca_medica"
  | "falta_justificada"
  | "home_office"
  | "licenca_maternidade"
  | "licenca_paternidade"
  | "folga_compensatoria";

export interface PedidoDoPortal {
  tipo: TipoDoPortal;
  inicio: string;
  fim: string;
  diasVendidos?: number;
  observacao?: string;
}

export interface SimulacaoDoPedido {
  dias: number | null;
  diasUteis: number | null;
  volta: string | null;
  saldoAntes: number | null;
  saldoDepois: number | null;
  maxVendaveis: number | null;
  bloqueios: BloqueioDoPedido[];
}

export function simularPedido(p: PedidoDoPortal): Promise<SimulacaoDoPedido> {
  const params = new URLSearchParams({
    tipo: p.tipo,
    inicio: p.inicio,
    fim: p.fim,
  });
  if (p.diasVendidos) params.set("diasVendidos", String(p.diasVendidos));
  if (p.observacao) params.set("observacao", p.observacao);
  return pedir(`/portal/eu/ferias/simulacao?${params.toString()}`);
}

export function enviarPedido(p: PedidoDoPortal): Promise<AusenciaApi> {
  return pedir("/portal/eu/ferias", "POST", p);
}

export function cancelarPedido(id: string): Promise<void> {
  return pedir(`/portal/eu/ferias/${q(id)}/cancelar`, "POST");
}

/**
 * T224 — resposta à sugestão de outras datas: aceitar troca as datas e o
 * pedido volta ao RH; recusar cancela o pedido.
 */
export function responderSugestao(
  id: string,
  resposta: "aceitar" | "recusar",
): Promise<AusenciaApi> {
  return pedir(`/portal/eu/ferias/${q(id)}/sugestao/${resposta}`, "POST");
}

export interface PesquisasDoPortal {
  paraResponder: {
    id: string;
    nome: string;
    descricao: string | null;
    modelo: string;
    identificacao: "identificada" | "confidencial" | "anonima";
    enviadaEm: string | null;
    encerraEm: string | null;
    perguntas: number;
    minutosEstimados: number;
  }[];
  respondidas: {
    id: string;
    nome: string;
    modelo: string;
    identificacao: "identificada" | "confidencial" | "anonima";
    respondidaEm: string | null;
  }[];
}

export function listarPesquisas(): Promise<PesquisasDoPortal> {
  return pedir("/portal/eu/pesquisas");
}

export function abrirPesquisa(id: string): Promise<{
  token: string;
  passe: string | null;
  primeiroNome: string | null;
}> {
  return pedir(`/portal/eu/pesquisas/${q(id)}/abrir`, "POST");
}

export interface DesenvolvimentoDoPortal {
  pdis: {
    id: string;
    titulo: string | null;
    descricao: string | null;
    foco: string | null;
    inicio: string | null;
    fim: string | null;
    estado: "em_andamento" | "pausado" | "concluido";
    concluidoEm: string | null;
    gestor: string | null;
    categorias: {
      id: string;
      nome: string;
      pontos: {
        id: string;
        titulo: string;
        descricao: string | null;
        prazo: string | null;
        resultado: string | null;
        entregaveis: {
          id: string;
          titulo: string;
          estado: string;
          peso: number;
        }[];
      }[];
    }[];
    conversas: {
      id: string;
      dataPrevista: string | null;
      realizadaEm: string | null;
      andamento: string | null;
      texto: string | null;
    }[];
  }[];
  reunioes: {
    id: string;
    data: string;
    horario: string | null;
    gestor: string | null;
    comentarios: string | null;
    entregaveis: {
      id: string;
      titulo: string;
      responsavel: "colaborador" | "gestor" | string;
      prazo: string | null;
      concluido: boolean;
    }[];
  }[];
}

export function obterDesenvolvimento(): Promise<DesenvolvimentoDoPortal> {
  return pedir("/portal/eu/desenvolvimento");
}

export interface SolicitacoesDoPortal {
  ausencias: AusenciaDoPortal[];
  alteracoes: AlteracaoDeDados[];
  central: { id: string; tipo: string; situacao: string; criadaEm: string }[];
}

export function obterSolicitacoes(): Promise<SolicitacoesDoPortal> {
  return pedir("/portal/eu/solicitacoes");
}

export function alterarSenha(
  senhaAtual: string,
  novaSenha: string,
): Promise<void> {
  return pedir("/portal/eu/senha", "POST", { senhaAtual, novaSenha });
}

// ---------------------------------------------------------------- RH

export type SituacaoNoPortal =
  | "no_portal"
  | "outra_conta"
  | "sem_email"
  | "convidado"
  | "expirado"
  | "nao_convidado";

export interface PessoaDoConvite {
  colaboradorId: string;
  nome: string;
  cargo: string | null;
  departamento: string | null;
  email: string | null;
  situacao: SituacaoNoPortal;
  convidadoEm: string | null;
  expiraEm: string | null;
  /** Só na ficha (`obterConviteDaPessoa`): quem está no Portal. */
  contaCriadaEm?: string | null;
  ultimoAcessoEm?: string | null;
}

export interface ResumoDosConvites {
  resumo: {
    ativos: number;
    /** Pode receber o convite agora (com e-mail, sem conta, sem convite valendo). */
    comEmail: number;
    /** Todos com e-mail no cadastro, inclusive quem já entrou (cobertura). */
    comEmailNoCadastro: number;
    semEmail: number;
    noPortal: number;
    prontos: number;
    /** Com convite enviado e valendo ("Mais N já convidados"; reenvio no lote). */
    convidados: number;
  };
  pessoas: PessoaDoConvite[];
}

export function obterConvites(): Promise<ResumoDosConvites> {
  return pedir("/portal/convites");
}

export function obterConviteDaPessoa(
  colaboradorId: string,
): Promise<PessoaDoConvite> {
  return pedir(`/portal/convites/${q(colaboradorId)}`);
}

export function previaDoConvite(colaboradorId?: string): Promise<{
  assunto: string;
  /** O remetente configurado (T221), para o "De:" da prévia. */
  de?: string | null;
  para: string | null;
  html: string;
}> {
  return pedir(
    `/portal/convites/previa${colaboradorId ? `?colaboradorId=${q(colaboradorId)}` : ""}`,
  );
}

/** D-06 — próximos aniversariantes ativos da empresa (só dia e mês). */
export interface AniversarianteDoPortal {
  colaboradorId: string;
  nome: string;
  /** "MM-DD". */
  mesDia: string;
}

export function obterAniversariantesDoPortal(): Promise<{
  aniversariantes: AniversarianteDoPortal[];
}> {
  return pedir("/portal/aniversariantes");
}

export type ResultadoDoConvite =
  | "enviado"
  | "sem_email"
  | "no_portal"
  | "outra_conta"
  | "indisponivel"
  /** Convite enviado há menos de 5 minutos: o reenvio espera. */
  | "recente"
  /** A fila de e-mail recusou (cota de 24 h ou lista permitida). */
  | "nao_enfileirado";

export function enviarConvites(colaboradorIds: string[]): Promise<{
  enviados: number;
  resultados: { colaboradorId: string; resultado: ResultadoDoConvite }[];
}> {
  return pedir("/portal/convites", "POST", { colaboradorIds });
}

export function revogarConvite(
  colaboradorId: string,
): Promise<{ revogados: number }> {
  return pedir(`/portal/convites/${q(colaboradorId)}/revogar`, "POST");
}

export function listarAlteracoes(
  situacao: "pendente" | "decididas" = "pendente",
): Promise<{ itens: AlteracaoDeDados[]; pendentes: number }> {
  return pedir(`/portal/alteracoes?situacao=${situacao}`);
}

export function aprovarAlteracao(id: string): Promise<AlteracaoDeDados> {
  return pedir(`/portal/alteracoes/${q(id)}/aprovar`, "POST");
}

export function recusarAlteracao(
  id: string,
  motivo: string,
): Promise<AlteracaoDeDados> {
  return pedir(`/portal/alteracoes/${q(id)}/recusar`, "POST", { motivo });
}

// ---- T224 (D-20): e-mails do time por planilha

export interface PessoaDaPlanilhaDeEmails {
  colaboradorId: string;
  nome: string;
  matricula: string | null;
  email: string | null;
}

export interface LinhaDaPlanilhaDeEmails {
  linha: number;
  colaboradorId: string;
  email: string | null;
}

export type MotivoDaLinhaDeEmail =
  | "formato"
  | "pessoa_nao_encontrada"
  | "em_uso"
  | "repetido_na_planilha"
  | "pessoa_repetida";

export interface PreviaDosEmails {
  novos: number;
  alterados: number;
  iguais: number;
  vazios: number;
  erros: { linha: number; motivo: MotivoDaLinhaDeEmail }[];
}

export function listarEmailsDoTime(): Promise<PessoaDaPlanilhaDeEmails[]> {
  return pedir("/portal/emails");
}

export function conferirEmailsDoTime(
  linhas: readonly LinhaDaPlanilhaDeEmails[],
): Promise<PreviaDosEmails> {
  return pedir("/portal/emails/conferir", "POST", { linhas });
}

export function gravarEmailsDoTime(
  linhas: readonly LinhaDaPlanilhaDeEmails[],
): Promise<{ gravados: number; erros: PreviaDosEmails["erros"] }> {
  return pedir("/portal/emails", "POST", { linhas });
}
