/**
 * T224 — textos da faixa "Portal do colaborador" da ficha: a conta (criação e
 * último acesso) e o convite enviado (data, e-mail e prazo). Funções puras,
 * com o "agora" injetável nos testes.
 */
import { diaCivilDeHoje, formatarInstante } from "../../../format/data";
import { plural } from "../../../format/plural";

const DIA_MS = 24 * 60 * 60 * 1000;

/** `dd/mm/aaaa` de um instante (no fuso de negócio). */
export function diaDoInstante(valor: string): string {
  return formatarInstante(valor).split(" às ")[0] ?? "—";
}

/** "hoje às 14:05", "ontem às 09:10" ou "03/11/2026 às 08:00". */
export function quandoFoiOAcesso(valor: string, agora = new Date()): string {
  const completo = formatarInstante(valor);
  const [dia, hora] = completo.split(" às ");
  if (!dia || !hora) return completo;
  const hoje = diaCivilDeHoje(agora);
  const ontem = diaCivilDeHoje(new Date(agora.getTime() - DIA_MS));
  const civil = diaCivilDeHoje(new Date(valor));
  if (civil === hoje) return `hoje às ${hora}`;
  if (civil === ontem) return `ontem às ${hora}`;
  return completo;
}

/** "Criou a conta em 01/12/2026 · último acesso hoje às 14:05". */
export function textoDaConta(
  contaCriadaEm: string | null | undefined,
  ultimoAcessoEm: string | null | undefined,
  agora = new Date(),
): string | null {
  if (!contaCriadaEm) return null;
  const acesso = ultimoAcessoEm
    ? `último acesso ${quandoFoiOAcesso(ultimoAcessoEm, agora)}`
    : "ainda sem acesso";
  return `Criou a conta em ${diaDoInstante(contaCriadaEm)} · ${acesso}`;
}

/** Dias inteiros até vencer (arredonda para cima; vencido = 0). */
export function diasParaExpirar(expiraEm: string, agora = new Date()): number {
  const ms = new Date(expiraEm).getTime() - agora.getTime();
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / DIA_MS) : 0;
}

/** "Expira em 1 dia" / "Expira em 6 dias" / "Expira hoje". */
export function textoDoPrazo(expiraEm: string, agora = new Date()): string {
  const n = diasParaExpirar(expiraEm, agora);
  return n === 0 ? "Expira hoje" : `Expira em ${plural(n, "dia", "dias")}`;
}

/** "Enviado em 01/12/2026 para ana@exemplo.test · expira em 6 dias". */
export function textoDoConviteEnviado(
  convidadoEm: string | null | undefined,
  email: string | null | undefined,
  expiraEm: string | null | undefined,
  agora = new Date(),
): string {
  const partes = [
    `Enviado${convidadoEm ? ` em ${diaDoInstante(convidadoEm)}` : ""}${email ? ` para ${email}` : ""}`,
  ];
  if (expiraEm) {
    const prazo = textoDoPrazo(expiraEm, agora);
    partes.push(prazo.charAt(0).toLowerCase() + prazo.slice(1));
  }
  return partes.join(" · ");
}
