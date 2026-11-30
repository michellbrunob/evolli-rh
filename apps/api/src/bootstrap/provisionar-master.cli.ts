/**
 * T221 — entrada de linha de comando do provisionamento do `master_tecnico`
 * (ver `provisionar-master.core.ts` e o doc da T221). Roda só no servidor:
 *
 *   pnpm --filter @evolli/api provisionar:master -- --email <x> [--nome <y>] [--confirmar]
 *
 * A senha gerada aparece só nesta saída, uma vez. Nunca imprime a string
 * de conexão nem grava a senha em arquivo.
 */
import { PrismaClient } from "@prisma/client";
import { PasswordHashService } from "../auth/password/password-hash.service";
import {
  lerArgumentos,
  provisionarMaster,
  RecusaDoProvisionamento,
} from "./provisionar-master.core";

async function main(): Promise<void> {
  const args = lerArgumentos(process.argv.slice(2));
  const prisma = new PrismaClient();
  try {
    const hash = new PasswordHashService();
    const r = await provisionarMaster(prisma, args, {
      ambiente: process.env,
      hash: (s) => hash.hash(s),
    });
    /* eslint-disable no-console */
    if (r.acao === "criada") {
      console.log("Conta master técnico criada.");
      console.log(
        "Senha (aparece só agora; guarde em local seguro e troque no primeiro acesso):",
      );
      console.log(r.senha);
    } else if (r.acao === "promovida") {
      console.log(
        "Conta existente promovida a master técnico. A senha dela não mudou; as sessões abertas foram encerradas.",
      );
    } else {
      console.log("A conta já é master técnico. Nada mudou.");
    }
    /* eslint-enable no-console */
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  const msg =
    e instanceof RecusaDoProvisionamento
      ? e.message
      : "Falha ao provisionar (confira a conexão com o banco).";
  // eslint-disable-next-line no-console
  console.error(`Provisionamento recusado: ${msg}`);
  process.exitCode = 1;
});
