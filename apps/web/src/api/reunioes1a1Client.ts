/**
 * T222 — Reuniões 1:1 (módulo Desenvolvimento):
 *
 *   GET    /reunioes-1a1                       lista, indicadores e facetas
 *   GET    /reunioes-1a1/exportacao            linhas para o Excel
 *   GET    /reunioes-1a1/pessoas               seletor de quem registrar
 *   GET    /reunioes-1a1/preparo?colaboradorId gestor sugerido e abertos
 *   POST   /reunioes-1a1                       registra (CSRF)
 *   GET    /reunioes-1a1/:id                   página da 1:1
 *   PATCH  /reunioes-1a1/:id                   data, horário, comentários
 *   PUT    /reunioes-1a1/:id/nota              nota privada
 *   DELETE /reunioes-1a1/:id                   exclui
 *   POST   /reunioes-1a1/:id/entregaveis/:e/{concluir,reabrir,comentarios}
 *   PATCH|DELETE /reunioes-1a1/:id/entregaveis/:e
 *   GET    /colaboradores/:id/reunioes-1a1     histórico da pessoa
 *   GET    /reunioes-1a1/lembretes/gestores    gestores e situação
 *   GET    /reunioes-1a1/lembretes/previa      prévia do e-mail
 *   POST   /reunioes-1a1/lembretes/teste       teste para mim
 *   POST   /reunioes-1a1/lembretes             lembrar (agora ou agendado)
 */
import { pedir } from "./pesquisasClient";

export type SituacaoDe1a1 = "em_dia" | "atencao" | "sem";
export type ResponsavelDoEntregavel = "colaborador" | "gestor";
export type OrdenacaoDe1a1 = "tempo" | "nome";
export type AvisoPorEmail =
  "enfileirado" | "sem_email" | "bloqueado" | "sem_configuracao" | null;

export const SEM_GESTOR_1A1 = "nenhum";

export interface Ref {
  id: string;
  nome: string;
}

export interface LinhaDe1a1 {
  colaborador: Ref;
  cargo: Ref | null;
  departamento: Ref | null;
  gestor: Ref | null;
  ultima: string | null;
  diasDesde: number | null;
  total: number;
  primeira: string | null;
  entregaveisAbertos: number;
  situacao: SituacaoDe1a1;
  temPdi: boolean;
  meuTime: boolean;
}

export interface OpcaoDeFaceta extends Ref {
  total: number;
}

export interface ListaDe1a1Api {
  itens: LinhaDe1a1[];
  pagina: number;
  tamanhoPagina: number;
  total: number;
  indicadores: {
    cobertura: number;
    feitasNoMes: number;
    semUm: number;
    entregaveisAbertos: number;
  };
  facetas: {
    situacao: Record<SituacaoDe1a1, number>;
    gestores: OpcaoDeFaceta[];
    departamentos: OpcaoDeFaceta[];
  };
  totais: { ativos: number; gestoresComTime: number; reunioes: number };
  podeRegistrar: boolean;
  podeLembrar: boolean;
  emailDisponivel: boolean;
}

export interface FiltrosDe1a1Query {
  busca?: string;
  situacao?: SituacaoDe1a1[];
  gestorId?: string[];
  departamentoId?: string[];
  ordenar?: OrdenacaoDe1a1;
}

export interface ListarDe1a1Query extends FiltrosDe1a1Query {
  pagina?: number;
  tamanhoPagina?: number;
}

function consulta(q: ListarDe1a1Query): string {
  const p = new URLSearchParams();
  if (q.busca) p.set("busca", q.busca);
  if (q.situacao?.length) p.set("situacao", q.situacao.join(","));
  if (q.gestorId?.length) p.set("gestorId", q.gestorId.join(","));
  if (q.departamentoId?.length)
    p.set("departamentoId", q.departamentoId.join(","));
  if (q.ordenar) p.set("ordenar", q.ordenar);
  if (q.pagina) p.set("pagina", String(q.pagina));
  if (q.tamanhoPagina) p.set("tamanhoPagina", String(q.tamanhoPagina));
  const s = p.toString();
  return s ? `?${s}` : "";
}

const id = encodeURIComponent;

export const listarReunioes = (q: ListarDe1a1Query = {}) =>
  pedir<ListaDe1a1Api>(`/reunioes-1a1${consulta(q)}`, "GET");

export const exportarReunioes = (q: FiltrosDe1a1Query = {}) =>
  pedir<{ linhas: LinhaDe1a1[] }>(
    `/reunioes-1a1/exportacao${consulta(q)}`,
    "GET",
  );

export interface PessoasParaRegistrar {
  itens: LinhaDe1a1[];
  temTime: boolean;
  papel: string;
}

export const pessoasParaRegistrar = () =>
  pedir<PessoasParaRegistrar>("/reunioes-1a1/pessoas", "GET");

export interface EntregavelAberto {
  id: string;
  titulo: string;
  responsavel: ResponsavelDoEntregavel;
  prazo: string | null;
  origem: { reuniaoId: string; data: string };
}

export interface PreparoDa1a1 {
  colaborador: Ref;
  gestorDoCadastro: Ref | null;
  gestorSugerido: Ref | null;
  entregaveisAbertos: EntregavelAberto[];
  temPdi: boolean;
  podeNotaPrivada: boolean;
  podeTrocarGestor: boolean;
  /** Revisão T222 (item 11): "Enviar lembrete de 1:1" ao gestor. */
  podeLembrar?: boolean;
  emailDisponivel: boolean;
}

export const preparoDa1a1 = (colaboradorId: string) =>
  pedir<PreparoDa1a1>(
    `/reunioes-1a1/preparo?colaboradorId=${id(colaboradorId)}`,
    "GET",
  );

export interface EntregavelNovo {
  titulo: string;
  responsavel: ResponsavelDoEntregavel;
  prazo: string | null;
  levarProxima: boolean;
}

export interface RegistroDa1a1 {
  colaboradorId: string;
  gestorId: string | null;
  data: string;
  horario: string | null;
  comentarios: string | null;
  notaPrivada: string | null;
  entregaveis: EntregavelNovo[];
  concluirEntregaveis: string[];
  avisarColaborador: boolean;
}

export const registrarReuniao = (r: RegistroDa1a1) =>
  pedir<{ id: string; aviso: AvisoPorEmail }>("/reunioes-1a1", "POST", r);

export interface ComentarioDeEntregavel {
  id: string;
  texto: string;
  autor: { nome: string | null };
  criadoEm: string;
}

export interface EntregavelDa1a1 {
  id: string;
  titulo: string;
  responsavel: ResponsavelDoEntregavel;
  prazo: string | null;
  vencido: boolean;
  levarProxima: boolean;
  concluidoEm: string | null;
  concluidoPor: { nome: string | null } | null;
  comentarios: ComentarioDeEntregavel[];
}

export interface Reuniao1a1 {
  id: string;
  colaborador: Ref & { cargo: Ref | null };
  gestor: Ref | null;
  data: string;
  horario: string | null;
  comentarios: string | null;
  notaPrivada?: string | null;
  notaAtualizadaEm?: string | null;
  podeVerNota: boolean;
  registradaPor: { nome: string | null };
  registradaEm: string;
  anteriorId: string | null;
  proximaId: string | null;
  posicao: { numero: number; total: number };
  entregaveis: EntregavelDa1a1[];
  contagens: { entregaveis: number; comentarios: number; temNota: boolean };
  podeAlterar: boolean;
  emailDisponivel: boolean;
}

export const obterReuniao = (reuniaoId: string) =>
  pedir<Reuniao1a1>(`/reunioes-1a1/${id(reuniaoId)}`, "GET");

export const alterarReuniao = (
  reuniaoId: string,
  d: { data?: string; horario?: string | null; comentarios?: string | null },
) => pedir<Reuniao1a1>(`/reunioes-1a1/${id(reuniaoId)}`, "PATCH", d);

export const salvarNotaPrivada = (reuniaoId: string, notaPrivada: string) =>
  pedir<{ notaAtualizadaEm: string }>(
    `/reunioes-1a1/${id(reuniaoId)}/nota`,
    "PUT",
    { notaPrivada },
  );

export const excluirReuniao = (reuniaoId: string) =>
  pedir<void>(`/reunioes-1a1/${id(reuniaoId)}`, "DELETE");

const doEntregavel = (r: string, e: string) =>
  `/reunioes-1a1/${id(r)}/entregaveis/${id(e)}`;

export const concluirEntregavel = (r: string, e: string) =>
  pedir<Reuniao1a1>(`${doEntregavel(r, e)}/concluir`, "POST");
export const reabrirEntregavel = (r: string, e: string) =>
  pedir<Reuniao1a1>(`${doEntregavel(r, e)}/reabrir`, "POST");
export const alterarEntregavel = (
  r: string,
  e: string,
  d: Partial<EntregavelNovo>,
) => pedir<Reuniao1a1>(doEntregavel(r, e), "PATCH", d);
export const excluirEntregavel = (r: string, e: string) =>
  pedir<Reuniao1a1>(doEntregavel(r, e), "DELETE");
export const comentarEntregavel = (
  r: string,
  e: string,
  texto: string,
  avisar: boolean,
) =>
  pedir<Reuniao1a1 & { aviso: AvisoPorEmail }>(
    `${doEntregavel(r, e)}/comentarios`,
    "POST",
    { texto, avisar },
  );

export interface HistoricoDe1a1 {
  colaborador: Ref & { cargo: Ref | null };
  gestor: Ref | null;
  ativo: boolean;
  situacao: SituacaoDe1a1;
  ultima: string | null;
  diasDesde: number | null;
  total: number;
  primeira: string | null;
  entregaveisAbertos: number;
  pdi: { id: string; titulo: string | null } | null;
  reunioes: {
    id: string;
    data: string;
    horario: string | null;
    gestor: Ref | null;
    temComentarios: boolean;
    entregaveis: number;
    abertos: number;
  }[];
  podeRegistrar: boolean;
}

export const historicoDe1a1 = (colaboradorId: string) =>
  pedir<HistoricoDe1a1>(
    `/colaboradores/${id(colaboradorId)}/reunioes-1a1`,
    "GET",
  );

export interface GestorComTime extends Ref {
  time: number;
  emDia: number;
  cobertura: number;
  situacao: SituacaoDe1a1;
  temEmail: boolean;
  departamento: Ref | null;
  ultima: string | null;
  ultimoLembrete: string | null;
}

export interface GestoresParaLembrar {
  itens: GestorComTime[];
  indicadores: {
    gestores: number;
    /** % das pessoas dos times com 1:1 em 30 dias. */
    cobertura: number;
    lembretesNoMes: number;
    atencao: number;
  };
  emailDisponivel: boolean;
}

export const gestoresParaLembrar = () =>
  pedir<GestoresParaLembrar>("/reunioes-1a1/lembretes/gestores", "GET");

export const previaDoLembrete = (prazoSemanas: number) =>
  pedir<{ assunto: string; html: string; texto: string }>(
    `/reunioes-1a1/lembretes/previa?prazoSemanas=${prazoSemanas}`,
    "GET",
  );

export const testeDoLembrete = (prazoSemanas: number) =>
  pedir<{ situacao: string }>(
    `/reunioes-1a1/lembretes/teste?prazoSemanas=${prazoSemanas}`,
    "POST",
  );

export interface PedidoDeLembrete {
  gestorIds: string[];
  quando: "agora" | "agendar";
  enviarEm?: string;
  prazoSemanas: number;
  reenviar: boolean;
  /** Só estas pessoas do time (lembrete de uma 1:1). */
  colaboradorIds?: string[];
}

export const criarLembrete = (p: PedidoDeLembrete) =>
  pedir<{
    id: string;
    situacao: string;
    enfileirados: number;
    semEmail: number;
    bloqueados: number;
  }>("/reunioes-1a1/lembretes", "POST", p);
