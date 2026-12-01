/**
 * T221 — Administração do Sistema › Armazenamento e Operação: o estado da
 * configuração pelos NOMES das variáveis (presente ou ausente), nunca pelos
 * valores. Puro, para teste.
 */

type Ambiente = Readonly<Record<string, string | undefined>>;

export interface Variavel {
  nome: string;
  presente: boolean;
}

const presente = (a: Ambiente, nome: string) => (a[nome]?.trim() ?? "") !== "";

export function variaveis(a: Ambiente, nomes: readonly string[]): Variavel[] {
  return nomes.map((nome) => ({ nome, presente: presente(a, nome) }));
}

export const VARIAVEIS_DO_R2 = [
  "R2_ACCOUNT_ID",
  "R2_ENDPOINT",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
] as const;

export const VARIAVEIS_DO_ANTIVIRUS = ["CLAMAV_HOST", "CLAMAV_PORT"] as const;

export const VARIAVEIS_DO_EMAIL = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USUARIO",
  "SMTP_SENHA",
  "EMAIL_REMETENTE",
  "EMAIL_URL_DO_SISTEMA",
  "EMAIL_DESTINOS_PERMITIDOS",
  "EMAIL_LIMITE_24H",
  "EVOLLI_CHAVE_SEGREDOS",
] as const;

export type EstadoDoServico =
  "ok" | "falha" | "configurado" | "nao_configurado" | "memoria" | "falso";

export interface Armazenamento {
  modo: "r2" | "memoria";
  estado: EstadoDoServico;
  variaveis: Variavel[];
}

/** R2: conta OU endpoint, mais chave, segredo e bucket. */
export function armazenamento(a: Ambiente): Armazenamento {
  const lista = variaveis(a, VARIAVEIS_DO_R2);
  if (a.EVOLLI_DOCUMENTOS_ARMAZENAMENTO?.trim() === "memoria") {
    return { modo: "memoria", estado: "memoria", variaveis: lista };
  }
  const ok =
    (presente(a, "R2_ACCOUNT_ID") || presente(a, "R2_ENDPOINT")) &&
    presente(a, "R2_ACCESS_KEY_ID") &&
    presente(a, "R2_SECRET_ACCESS_KEY") &&
    presente(a, "R2_BUCKET");
  return {
    modo: "r2",
    estado: ok ? "configurado" : "nao_configurado",
    variaveis: lista,
  };
}

export function antivirus(a: Ambiente): {
  estado: EstadoDoServico;
  variaveis: Variavel[];
} {
  const lista = variaveis(a, VARIAVEIS_DO_ANTIVIRUS);
  if (a.EVOLLI_DOCUMENTOS_VERIFICADOR?.trim() === "falso") {
    return { estado: "falso", variaveis: lista };
  }
  return {
    estado: lista.every((v) => v.presente) ? "configurado" : "nao_configurado",
    variaveis: lista,
  };
}
