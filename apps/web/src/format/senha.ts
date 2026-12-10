/**
 * T243 — a regra única de senha de todas as contas (painel e Portal do
 * colaborador): pelo menos 8 caracteres (T246), com letra e número, nunca uma
 * senha comum; no máximo 256. A mesma da API (`password-policy.service.ts`).
 *
 * A tela confere tamanho, letra e número antes de enviar; a lista de senhas
 * comuns fica só no servidor, que devolve na recusa (422 `senha_fraca`) a
 * lista do que faltou.
 */
export const SENHA_MINIMO = 8;
export const SENHA_MAXIMO = 256;

export const AJUDA_DA_SENHA =
  "Use pelo menos 8 caracteres, com letra e número. Evite senhas comuns.";

export type FaltaDaSenha =
  | "too_short"
  | "too_long"
  | "missing_letter"
  | "missing_number"
  | "common_password"
  | "same_as_current";

const FALTAS_CONHECIDAS: ReadonlySet<string> = new Set<FaltaDaSenha>([
  "too_short",
  "too_long",
  "missing_letter",
  "missing_number",
  "common_password",
  "same_as_current",
]);

const temLetra = (senha: string) => /\p{L}/u.test(senha);
const temNumero = (senha: string) => /\p{Nd}/u.test(senha);

/** O que falta, conferido na tela (sem a lista de senhas comuns). */
export function faltasDaSenha(senha: string): FaltaDaSenha[] {
  const faltas: FaltaDaSenha[] = [];
  const tamanho = Array.from(senha).length;
  if (tamanho < SENHA_MINIMO) faltas.push("too_short");
  if (tamanho > SENHA_MAXIMO) faltas.push("too_long");
  if (!temLetra(senha)) faltas.push("missing_letter");
  if (!temNumero(senha)) faltas.push("missing_number");
  return faltas;
}

/** As três regras que as telas do Portal mostram ao vivo. */
export function regrasDaSenha(senha: string, confirmacao: string) {
  const tamanho = Array.from(senha).length;
  return {
    tamanho: tamanho >= SENHA_MINIMO && tamanho <= SENHA_MAXIMO,
    letraENumero: temLetra(senha) && temNumero(senha),
    iguais: senha.length > 0 && senha === confirmacao,
  };
}

/** Força de 0 a 4 (só orienta; quem decide é a regra). */
export function forcaDaSenha(senha: string): 0 | 1 | 2 | 3 | 4 {
  if (senha.length === 0) return 0;
  const tamanho = Array.from(senha).length;
  let pontos = 0;
  if (tamanho >= SENHA_MINIMO) pontos += 1;
  if (tamanho >= 16) pontos += 1;
  if (/[a-z]/.test(senha) && /[A-Z]/.test(senha)) pontos += 1;
  if (temNumero(senha) && /[^\p{L}\p{Nd}]/u.test(senha)) pontos += 1;
  if (!temLetra(senha) || !temNumero(senha)) pontos = Math.min(pontos, 1);
  return Math.max(1, Math.min(4, pontos)) as 1 | 2 | 3 | 4;
}

function emLista(partes: readonly string[]): string {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

/** Exatamente o que faltou, numa frase só; sem detalhe, a regra inteira. */
export function mensagemDasFaltas(faltas: readonly FaltaDaSenha[]): string {
  if (faltas.includes("same_as_current")) {
    return "A senha nova precisa ser diferente da atual.";
  }
  const partes: string[] = [];
  if (faltas.includes("too_short")) {
    partes.push(`pelo menos ${SENHA_MINIMO} caracteres`);
  }
  if (faltas.includes("missing_letter")) partes.push("uma letra");
  if (faltas.includes("missing_number")) partes.push("um número");
  const frases: string[] = [];
  if (partes.length > 0) frases.push(`A senha precisa ter ${emLista(partes)}.`);
  if (faltas.includes("too_long")) {
    frases.push(`A senha pode ter no máximo ${SENHA_MAXIMO} caracteres.`);
  }
  if (faltas.includes("common_password")) {
    frases.push("Essa senha é comum demais. Escolha outra.");
  }
  return frases.length > 0 ? frases.join(" ") : AJUDA_DA_SENHA;
}

/** Só os códigos conhecidos da lista `faltas` do corpo da recusa. */
export function faltasDoCorpo(corpo: unknown): FaltaDaSenha[] {
  if (typeof corpo !== "object" || corpo === null) return [];
  const { faltas } = corpo as { faltas?: unknown };
  if (!Array.isArray(faltas)) return [];
  return faltas.filter(
    (f): f is FaltaDaSenha => typeof f === "string" && FALTAS_CONHECIDAS.has(f),
  );
}
