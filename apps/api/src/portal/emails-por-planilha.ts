import { isEmail } from "class-validator";
import {
  EMAIL_PESSOAL_FORMA,
  LIMITE_EMAIL_PESSOAL,
  normalizarEmailPessoal,
} from "../pessoas/contatos/normalizacao-contatos.util";

/**
 * T224 — D-20: completar os e-mails do time por planilha. A planilha leva o
 * id da pessoa (coluna técnica), o nome e a matrícula para conferência e a
 * coluna "E-mail". Só o e-mail pessoal do cadastro muda (o mesmo que o
 * convite do Portal usa); célula vazia não apaga nada.
 *
 * A conferência é pura: o serviço passa as pessoas ativas da empresa (id →
 * e-mail atual) e os e-mails já gravados na empresa (e-mail → id). Nada de
 * outra empresa entra, então "em uso" nunca revela alguém de fora.
 */
export interface LinhaDeEmail {
  /** A linha da planilha (para a prévia dizer onde corrigir). */
  readonly linha: number;
  readonly colaboradorId: string;
  readonly email: string | null;
}

export type MotivoDaLinha =
  | "formato"
  | "pessoa_nao_encontrada"
  | "em_uso"
  | "repetido_na_planilha"
  | "pessoa_repetida";

export interface ConferenciaDosEmails {
  readonly novos: number;
  readonly alterados: number;
  readonly iguais: number;
  readonly vazios: number;
  readonly erros: readonly { linha: number; motivo: MotivoDaLinha }[];
  /** Só as linhas válidas que mudam algo (o que gravar). */
  readonly mudancas: readonly { colaboradorId: string; email: string }[];
}

function normalizado(valor: string | null): string | null {
  if (valor === null) return null;
  const v = normalizarEmailPessoal(valor);
  return typeof v === "string" ? v : null;
}

function formatoValido(email: string): boolean {
  return (
    email.length <= LIMITE_EMAIL_PESSOAL &&
    EMAIL_PESSOAL_FORMA.test(email) &&
    isEmail(email)
  );
}

export function conferirEmails(
  linhas: readonly LinhaDeEmail[],
  pessoas: ReadonlyMap<string, string | null>,
  emailsDaEmpresa: ReadonlyMap<string, string>,
): ConferenciaDosEmails {
  const erros: { linha: number; motivo: MotivoDaLinha }[] = [];
  const porPessoa = new Map<string, number>();
  const porEmail = new Map<string, number>();
  const lidas = linhas.map((l) => ({ ...l, email: normalizado(l.email) }));
  for (const l of lidas) {
    porPessoa.set(l.colaboradorId, (porPessoa.get(l.colaboradorId) ?? 0) + 1);
    if (l.email) porEmail.set(l.email, (porEmail.get(l.email) ?? 0) + 1);
  }

  let novos = 0;
  let alterados = 0;
  let iguais = 0;
  let vazios = 0;
  const mudancas: { colaboradorId: string; email: string }[] = [];
  for (const l of lidas) {
    const erro = (motivo: MotivoDaLinha) =>
      erros.push({ linha: l.linha, motivo });
    if (!pessoas.has(l.colaboradorId)) {
      erro("pessoa_nao_encontrada");
      continue;
    }
    if ((porPessoa.get(l.colaboradorId) ?? 0) > 1) {
      erro("pessoa_repetida");
      continue;
    }
    if (l.email === null) {
      vazios += 1;
      continue;
    }
    if (!formatoValido(l.email)) {
      erro("formato");
      continue;
    }
    if ((porEmail.get(l.email) ?? 0) > 1) {
      erro("repetido_na_planilha");
      continue;
    }
    const atual = pessoas.get(l.colaboradorId) ?? null;
    if (atual === l.email) {
      iguais += 1;
      continue;
    }
    const dono = emailsDaEmpresa.get(l.email);
    if (dono !== undefined && dono !== l.colaboradorId) {
      erro("em_uso");
      continue;
    }
    if (atual === null) novos += 1;
    else alterados += 1;
    mudancas.push({ colaboradorId: l.colaboradorId, email: l.email });
  }
  return { novos, alterados, iguais, vazios, erros, mudancas };
}
