import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * T221 — cifra dos segredos gravados pela Administração do Sistema (hoje, a
 * senha do SMTP) com AES-256-GCM. A chave vem SÓ da variável de ambiente
 * `EVOLLI_CHAVE_SEGREDOS` (Base64 de 32 bytes) — nunca do banco, do
 * navegador ou do repositório. Sem chave válida, nada é cifrado nem
 * decifrado (a tela não aceita senha e avisa). Nenhuma mensagem de erro
 * carrega o valor da chave ou do segredo.
 *
 * Formato gravado: `v1.<iv>.<tag>.<cifrado>` (Base64 em cada parte).
 */
export const VARIAVEL_DA_CHAVE = "EVOLLI_CHAVE_SEGREDOS";
const VERSAO = "v1";
const BYTES_DA_CHAVE = 32;
const BYTES_DO_IV = 12;
const BYTES_DA_TAG = 16;

function chaveDe(
  ambiente: Readonly<Record<string, string | undefined>>,
): Buffer | null {
  const bruta = ambiente[VARIAVEL_DA_CHAVE]?.trim();
  if (!bruta) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(bruta)) return null;
  const chave = Buffer.from(bruta, "base64");
  return chave.length === BYTES_DA_CHAVE ? chave : null;
}

export class CifraDeSegredos {
  constructor(
    private readonly ambiente: Readonly<
      Record<string, string | undefined>
    > = process.env,
  ) {}

  /** Há chave válida para cifrar e decifrar? */
  disponivel(): boolean {
    return chaveDe(this.ambiente) !== null;
  }

  cifrar(segredo: string): string {
    const chave = chaveDe(this.ambiente);
    if (!chave) throw new Error(`${VARIAVEL_DA_CHAVE} ausente ou inválida.`);
    const iv = randomBytes(BYTES_DO_IV);
    const c = createCipheriv("aes-256-gcm", chave, iv);
    const cifrado = Buffer.concat([c.update(segredo, "utf8"), c.final()]);
    return [
      VERSAO,
      iv.toString("base64"),
      c.getAuthTag().toString("base64"),
      cifrado.toString("base64"),
    ].join(".");
  }

  /** O segredo, ou `null` se não há chave ou o valor não confere. */
  decifrar(gravado: string): string | null {
    const chave = chaveDe(this.ambiente);
    if (!chave) return null;
    const partes = gravado.split(".");
    if (partes.length !== 4 || partes[0] !== VERSAO) return null;
    try {
      const iv = Buffer.from(partes[1]!, "base64");
      const tag = Buffer.from(partes[2]!, "base64");
      if (iv.length !== BYTES_DO_IV || tag.length !== BYTES_DA_TAG) {
        return null;
      }
      const d = createDecipheriv("aes-256-gcm", chave, iv);
      d.setAuthTag(tag);
      return Buffer.concat([
        d.update(Buffer.from(partes[3]!, "base64")),
        d.final(),
      ]).toString("utf8");
    } catch {
      return null;
    }
  }
}
