/**
 * T222 — Reuniões 1:1: textos e regras da tela (puras, testadas). A
 * situação vem do servidor; aqui ficam os rótulos, o plural e as
 * conferências do formulário antes de enviar.
 */
import type { StatusVariant } from "../../../components";
import { plural } from "../../../format/plural";
import { formatarDiaCivil } from "../../../format/data";
import type {
  AvisoPorEmail,
  EntregavelNovo,
  ResponsavelDoEntregavel,
  SituacaoDe1a1,
} from "../../../api/reunioes1a1Client";

export const TAMANHO_DA_PAGINA_DE_1A1 = 20;

export const ROTULO_DA_SITUACAO: Readonly<Record<SituacaoDe1a1, string>> = {
  em_dia: "Em dia",
  atencao: "Atenção",
  sem: "Sem 1:1",
};

export const TOM_DA_SITUACAO: Readonly<Record<SituacaoDe1a1, StatusVariant>> = {
  em_dia: "success",
  atencao: "warning",
  sem: "danger",
};

export const AJUDA_DA_SITUACAO: Readonly<Record<SituacaoDe1a1, string>> = {
  em_dia: "1:1 nos últimos 30 dias",
  atencao: "Última 1:1 entre 31 e 44 dias",
  sem: "Nunca teve ou faz 45 dias ou mais",
};

export const ROTULO_DO_RESPONSAVEL: Readonly<
  Record<ResponsavelDoEntregavel, string>
> = { colaborador: "Colaborador", gestor: "Gestor" };

/** "hoje", "há 1 dia", "há 12 dias". */
export function textoHaDias(dias: number | null): string {
  if (dias === null) return "Nunca";
  if (dias === 0) return "hoje";
  return `há ${plural(dias, "dia", "dias")}`;
}

/** "Mostrando 1–20 de 45 pessoas". */
export function textoDaContagem(
  pagina: number,
  naPagina: number,
  total: number,
): string {
  const pessoas = plural(total, "pessoa", "pessoas");
  if (total === 0 || naPagina === 0) return pessoas;
  const primeiro = (pagina - 1) * TAMANHO_DA_PAGINA_DE_1A1 + 1;
  return `Mostrando ${primeiro}–${primeiro + naPagina - 1} de ${pessoas}`;
}

const DIAS_DA_SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

/** O dia da semana de `AAAA-MM-DD`. */
export function diaDaSemana(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  return DIAS_DA_SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]!;
}

/** `AAAA-MM-DD` → `DD/MM/AAAA` (o formatador central). */
export function dataCurta(dia: string | null): string {
  return formatarDiaCivil(dia);
}

export interface ErrosDaEtapa1 {
  colaborador?: string;
  data?: string;
  horario?: string;
}

/** R-11 — a etapa 1 antes de avançar: pessoa, data (nunca futura), hora. */
export function conferirEtapa1(
  e: { colaboradorId: string | null; data: string; horario: string },
  hoje: string,
): ErrosDaEtapa1 {
  const erros: ErrosDaEtapa1 = {};
  if (!e.colaboradorId) erros.colaborador = "Escolha o colaborador.";
  if (!e.data) erros.data = "Informe a data da 1:1.";
  else if (e.data > hoje)
    erros.data =
      "A data não pode ser no futuro: registre a conversa depois que ela acontecer.";
  if (e.horario && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.horario))
    erros.horario = "Informe o horário no formato 00:00.";
  return erros;
}

/** R-16 — o que vai para o servidor: sem título, o entregável fica de fora. */
export function entregaveisParaEnviar(
  lista: readonly EntregavelNovo[],
): EntregavelNovo[] {
  return lista
    .map((e) => ({ ...e, titulo: e.titulo.trim() }))
    .filter((e) => e.titulo !== "");
}

/** O aviso depois de salvar, conforme o e-mail (D2). */
export function textoDoAviso(aviso: AvisoPorEmail): string | null {
  switch (aviso) {
    case "enfileirado":
      return "O colaborador vai receber o aviso por e-mail.";
    case "bloqueado":
      return "O aviso por e-mail ficou retido pelo modo de teste.";
    case "sem_email":
      return "O colaborador não tem e-mail no cadastro: o aviso não foi enviado.";
    case "sem_configuracao":
      return "O e-mail do sistema não está configurado: o aviso não foi enviado.";
    default:
      return null;
  }
}

/** O motivo das opções de e-mail desabilitadas (D2). */
export const MOTIVO_SEM_EMAIL =
  "O e-mail do sistema ainda não está configurado. Peça ao administrador para configurá-lo em Administração do Sistema.";

/** O resultado do lembrete aos gestores. */
export function textoDoLembrete(r: {
  situacao: string;
  enfileirados: number;
  semEmail: number;
  bloqueados: number;
}): string {
  if (r.situacao === "agendado") return "Lembrete agendado.";
  const partes = [
    `${plural(r.enfileirados, "gestor vai", "gestores vão")} receber o lembrete`,
  ];
  if (r.semEmail > 0) partes.push(`${plural(r.semEmail, "sem", "sem")} e-mail`);
  if (r.bloqueados > 0)
    partes.push(
      `${plural(r.bloqueados, "retido", "retidos")} pelo modo de teste`,
    );
  return `${partes.join("; ")}.`;
}

/** A data mínima do agendamento (`datetime-local`), daqui a 1 hora. */
export function agendamentoMinimo(agora: Date = new Date()): string {
  const d = new Date(agora.getTime() + 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
