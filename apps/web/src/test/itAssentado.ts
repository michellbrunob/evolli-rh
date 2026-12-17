import { act } from "@testing-library/react";
import { it as itDoVitest } from "vitest";

/**
 * T260 — espera o que a tela ainda está carregando: as respostas simuladas da
 * API já resolvidas chegam ao React DENTRO do `act()`, em vez de depois.
 */
export async function assentar(): Promise<void> {
  await act(async () => {});
}

// `any` como no próprio Vitest: o corpo recebe o contexto ou os casos do `each`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Corpo = (...args: any[]) => void | Promise<void>;

/** O corpo do teste, sem mudança, e depois `assentar()`. */
function assentado(corpo: Corpo): Corpo {
  return async (...args) => {
    const r = corpo(...args);
    // Corpo síncrono: entra no `act()` na hora, sem ceder a vez a ninguém.
    if (r instanceof Promise) await r;
    await assentar();
  };
}

const each = (casos: readonly unknown[]) => {
  const registrar = itDoVitest.each(casos);
  return (nome: string, corpo: Corpo, tempoLimite?: number) =>
    registrar(nome, assentado(corpo), tempoLimite);
};

/**
 * T260 — o `it` do Vitest para telas que seguem carregando depois da última
 * verificação do teste. O corpo e as verificações não mudam; só o fim espera a
 * tela assentar. Se a atualização pendente quebrar a tela, o teste falha.
 */
export const it = Object.assign(
  (nome: string, corpo: Corpo, tempoLimite?: number) =>
    itDoVitest(nome, assentado(corpo), tempoLimite),
  // Os tipos são os do Vitest, para os casos seguirem conferidos nos testes.
  { each: each as unknown as typeof itDoVitest.each },
);
