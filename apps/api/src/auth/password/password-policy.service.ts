import { HttpException, HttpStatus, Injectable } from "@nestjs/common";
import { isCommonPassword } from "./common-passwords";

// T243 — uma só regra para TODAS as contas (painel e Portal do colaborador),
// decisão da proprietária de 09/12/2026 (ADR 0003 §4, revisada), com o mínimo
// revisto em 10/12/2026 (T246): pelo menos 8 caracteres, com letra e número,
// nunca uma senha comum. O teto de 256 é limite técnico anti-abuso
// (payload/DoS), o mesmo para todas as contas.
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 256;

/** O que faltou na senha (lista fechada; nunca leva o valor). */
export type FaltaDaSenha =
  | "too_short"
  | "too_long"
  | "missing_letter"
  | "missing_number"
  | "common_password"
  | "same_as_current";

export interface PasswordPolicyViolation {
  code: Exclude<FaltaDaSenha, "same_as_current">;
}

/**
 * Tudo o que faltou, de uma vez e numa ordem fixa. Unicode e espaço são
 * permitidos: o comprimento conta code points (não UTF-16 units) e qualquer
 * letra Unicode vale como letra. Sem expiração periódica.
 */
export function faltasDaSenha(
  plaintext: string,
): PasswordPolicyViolation["code"][] {
  const faltas: PasswordPolicyViolation["code"][] = [];
  const length = Array.from(plaintext).length;

  if (length < PASSWORD_MIN_LENGTH) faltas.push("too_short");
  if (length > PASSWORD_MAX_LENGTH) faltas.push("too_long");
  if (!/\p{L}/u.test(plaintext)) faltas.push("missing_letter");
  if (!/\p{Nd}/u.test(plaintext)) faltas.push("missing_number");
  if (isCommonPassword(plaintext)) faltas.push("common_password");

  return faltas;
}

/**
 * Recusa 422 com o código `senha_fraca` e a lista do que faltou — o corpo
 * é montado pelo filtro HTTP só com esses códigos, nunca com o valor.
 */
export class SenhaFracaException extends HttpException {
  readonly codigo = "senha_fraca" as const;

  constructor(readonly faltas: readonly FaltaDaSenha[]) {
    super("senha_fraca", HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

/**
 * Exige a regra única; na troca, a senha nova também precisa ser diferente
 * da atual. Lança `SenhaFracaException` com o que faltou.
 */
export function exigirSenhaValida(
  plaintext: string,
  opcoes: { readonly atual?: string } = {},
): void {
  const faltas: FaltaDaSenha[] = faltasDaSenha(plaintext);
  if (
    faltas.length === 0 &&
    opcoes.atual !== undefined &&
    plaintext === opcoes.atual
  ) {
    faltas.push("same_as_current");
  }
  if (faltas.length > 0) throw new SenhaFracaException(faltas);
}

@Injectable()
export class PasswordPolicyService {
  validate(plaintext: string): PasswordPolicyViolation[] {
    return faltasDaSenha(plaintext).map((code) => ({ code }));
  }

  isValid(plaintext: string): boolean {
    return faltasDaSenha(plaintext).length === 0;
  }

  /** Lança `SenhaFracaException` (422) com o que faltou. */
  exigir(plaintext: string): void {
    exigirSenhaValida(plaintext);
  }
}
