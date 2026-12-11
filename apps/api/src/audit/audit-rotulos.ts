import type { AccessRole, AuditResult } from "@prisma/client";
import { AUDIT_ACTIONS } from "./audit.types";

/**
 * T250 — rótulos em português da trilha, para a tela Auditoria e a
 * exportação. A trilha guarda códigos fechados (ADR 0004 §5); aqui eles viram
 * texto legível. Ações da Etapa 0 (em inglês) têm rótulo próprio; as demais
 * seguem "Módulo › resto", com os acentos que o código não tem.
 */
const ROTULOS_PROPRIOS: Readonly<Record<string, string>> = {
  login_succeeded: "Entrada no sistema",
  login_failed: "Entrada recusada",
  logout: "Saída do sistema",
  session_revoked: "Sessão encerrada",
  session_expired: "Sessão expirada",
  password_reset_requested: "Redefinição de senha pedida",
  password_reset_completed: "Senha redefinida",
  user_created: "Conta de acesso criada",
  user_role_changed: "Perfil da conta alterado",
  user_disabled: "Conta de acesso desativada",
  users_listed: "Contas de acesso consultadas",
  authorization_denied: "Acesso negado",
  rate_limit_blocked: "Bloqueio por excesso de tentativas",
  audit_log_read: "Consulta à auditoria",
  mfa_enrollment_started: "Duas etapas: cadastro iniciado",
  mfa_confirmed: "Duas etapas: cadastro confirmado",
  mfa_challenge_succeeded: "Duas etapas: código aceito",
  mfa_challenge_failed: "Duas etapas: código recusado",
  mfa_recovery_code_used: "Duas etapas: código de recuperação usado",
  mfa_reset_by_admin: "Duas etapas: redefinidas pelo administrador",
  exportacao_registrada: "Exportação",
  acesso_sessoes_consultadas: "Sessões no sistema consultadas",
};

const MODULOS: Readonly<Record<string, string>> = {
  acesso: "Acesso",
  calendario: "Calendário",
  conta: "Conta",
  dashboard: "Dashboard",
  desenvolvimento: "Desenvolvimento",
  documentos: "Documentos",
  gestor: "Gestor",
  horarios: "Horários",
  master: "Master técnico",
  organizacao: "Estrutura",
  pesquisas: "Pesquisas",
  pessoas: "Pessoas",
  ponto: "Ponto",
  portal: "Portal",
  recrutamento: "Recrutamento",
  roadmap: "Roadmap",
  sistema: "Sistema",
  suporte: "Suporte",
};

const ACENTOS: Readonly<Record<string, string>> = {
  "1a1": "1:1",
  admissao: "admissão",
  alocacao: "alocação",
  alteracao: "alteração",
  area: "área",
  comentario: "comentário",
  concluido: "concluído",
  email: "e-mail",
  excluida: "excluída",
  excluido: "excluído",
  pdi: "PDI",
  reinicio: "reinício",
  rh: "RH",
  substituida: "substituída",
  substituido: "substituído",
  carreiras: "carreiras",
  analise: "análise",
  anotacao: "anotação",
  antivirus: "antivírus",
  ativacao: "ativação",
  atribuicao: "atribuição",
  ausencia: "ausência",
  avaliacao: "avaliação",
  bancaria: "bancária",
  beneficio: "benefício",
  calendario: "calendário",
  candidatura: "candidatura",
  configuracao: "configuração",
  conexao: "conexão",
  consulta: "consulta",
  correcao: "correção",
  curriculo: "currículo",
  efetivacao: "efetivação",
  enquete: "enquete",
  entregavel: "entregável",
  excecao: "exceção",
  exportacao: "exportação",
  ferias: "férias",
  horarios: "horários",
  informacao: "informação",
  inicio: "início",
  leitura: "leitura",
  lembrete: "lembrete",
  movimentacao: "movimentação",
  nao: "não",
  nota: "nota",
  organizacao: "organização",
  pendencia: "pendência",
  periodo: "período",
  politica: "política",
  reprovacao: "reprovação",
  revisao: "revisão",
  reuniao: "reunião",
  salario: "salário",
  serie: "série",
  sensivel: "sensível",
  situacao: "situação",
  solicitacao: "solicitação",
  sugestao: "sugestão",
  tipo: "tipo",
  unidade: "unidade",
  vinculo: "vínculo",
  ocorrencia: "ocorrência",
  relatorio: "relatório",
};

function legivel(palavras: string[]): string {
  return palavras.map((p) => ACENTOS[p] ?? p).join(" ");
}

function capitalizar(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
}

export function rotuloDaAcao(acao: string): string {
  const proprio = ROTULOS_PROPRIOS[acao];
  if (proprio) {
    return proprio;
  }
  const [primeira, ...resto] = acao.split("_");
  const modulo = primeira ? MODULOS[primeira] : undefined;
  if (modulo && resto.length > 0) {
    return `${modulo} › ${legivel(resto)}`;
  }
  return capitalizar(legivel(acao.split("_")));
}

export interface AcaoComRotulo {
  codigo: string;
  rotulo: string;
}

export function listarAcoesComRotulo(): AcaoComRotulo[] {
  return AUDIT_ACTIONS.map((codigo) => ({
    codigo,
    rotulo: rotuloDaAcao(codigo),
  })).sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

const PERFIS: Readonly<Record<AccessRole, string>> = {
  admin_tecnico: "Administrador técnico",
  rh: "RH",
  dp: "DP",
  gestor: "Gestor",
  financeiro: "Financeiro",
  colaborador: "Colaborador",
  auditor: "Auditor",
  dpo: "DPO",
  master_tecnico: "Master técnico",
};

export function rotuloDoPerfil(perfil: AccessRole | null): string {
  return perfil ? PERFIS[perfil] : "Sistema";
}

const RESULTADOS: Readonly<Record<AuditResult, string>> = {
  success: "Concluída",
  failure: "Falhou",
  denied: "Negada",
};

export function rotuloDoResultado(resultado: AuditResult): string {
  return RESULTADOS[resultado];
}
