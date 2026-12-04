/**
 * T228 — serialização para provar que um valor NÃO vazou, sem falso positivo
 * de identificador aleatório.
 *
 * `JSON.stringify(eventos)).not.toContain("2777")` oscila: um UUID (id,
 * requestId, companyId...) é hexadecimal e às vezes contém a sequência
 * (ex.: `711d8a75-3133-492c-a89d-ab727772b4b9`). O mesmo vale para instantes
 * ISO (`occurredAt`/`createdAt`) diante de um horário como `08:00`.
 *
 * Aqui só se mascara o que é, por inteiro, ruído aleatório:
 *  - uma string que é exatamente um UUID (em qualquer campo) — nenhum valor de
 *    negócio vazado cabe nesse formato;
 *  - um instante ISO completo, mas só nos campos de carimbo de tempo.
 *
 * Todo o resto continua no texto, inclusive em campos de id: um valor gravado
 * num `requestId`, `resource`, `userAgent`, chave nova ou aninhada ainda faz o
 * `not.toContain` falhar.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTANTE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;
const CAMPOS_DE_INSTANTE = new Set(["occurredAt", "createdAt", "updatedAt"]);

export function serializarSemIds(valor: unknown): string {
  // `Date` já chega ao replacer como string ISO (o `toJSON` roda antes).
  return JSON.stringify(valor, (chave: string, v: unknown) => {
    if (typeof v !== "string") return v;
    if (UUID.test(v)) return "<uuid>";
    if (CAMPOS_DE_INSTANTE.has(chave) && INSTANTE_ISO.test(v)) {
      return "<instante>";
    }
    return v;
  });
}
