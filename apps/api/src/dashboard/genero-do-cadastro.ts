/**
 * T264 — o gênero de uma pessoa para o Dashboard, o relatório do ano e a
 * lista de quem falta: o campo `genero`, que a ficha edita (T209). O campo
 * `sexo` (T179) não aparece mais na ficha e só vale quando o gênero está em
 * branco, para o cadastro antigo continuar contando. `null` = não informado;
 * "prefiro_nao_informar" é resposta, não falta.
 */
export function generoDoCadastro(
  perfil:
    | { readonly genero: string | null; readonly sexo: string | null }
    | null
    | undefined,
): string | null {
  const genero = perfil?.genero?.trim();
  if (genero) return genero;
  const antigo = perfil?.sexo?.trim();
  if (!antigo) return null;
  return antigo === "nao_informar" ? "prefiro_nao_informar" : antigo;
}
