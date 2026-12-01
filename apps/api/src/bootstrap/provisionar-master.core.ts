import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * T221 — provisionamento do `master_tecnico` (ADR 0012; regra da T030: o
 * papel nunca é atribuído pelas rotas comuns). Só por este comando, no
 * servidor:
 *
 *   pnpm --filter @evolli/api provisionar:master -- --email <x> [--nome <y>] [--confirmar]
 *
 * - Cria a conta (com senha aleatória, mostrada UMA vez no terminal) ou
 *   promove uma conta existente (a senha dela não muda e as sessões abertas
 *   são encerradas).
 * - Conta nominal: recusa endereços genéricos (admin@, root@...).
 * - Com NODE_ENV=production, só com `--confirmar`.
 * - A trilha recebe só o id da conta. A senha nunca vai para log, arquivo
 *   ou auditoria — só para a saída do terminal de quem rodou.
 */

export interface ArgumentosDoProvisionamento {
  email: string;
  nome: string | null;
  confirmar: boolean;
}

export class RecusaDoProvisionamento extends Error {}

/** Partes locais genéricas: a conta master precisa ser de uma pessoa. */
const GENERICOS = new Set([
  "admin",
  "administrador",
  "administrator",
  "root",
  "master",
  "sistema",
  "system",
  "suporte",
  "support",
  "ti",
  "it",
  "rh",
  "dp",
  "contato",
  "info",
  "noreply",
  "no-reply",
  "postmaster",
  "webmaster",
  "teste",
  "test",
]);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function lerArgumentos(
  argv: readonly string[],
): ArgumentosDoProvisionamento {
  let email: string | null = null;
  let nome: string | null = null;
  let confirmar = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--") continue;
    if (a === "--email") email = argv[++i] ?? null;
    else if (a === "--nome") nome = argv[++i] ?? null;
    else if (a === "--confirmar") confirmar = true;
    else throw new RecusaDoProvisionamento(`Argumento desconhecido: ${a}`);
  }
  if (!email) {
    throw new RecusaDoProvisionamento(
      "Informe o e-mail: --email nome.sobrenome@empresa.com.br",
    );
  }
  return {
    email: email.trim().toLowerCase(),
    nome: nome?.trim() || null,
    confirmar,
  };
}

export function emailNominal(email: string): boolean {
  if (!EMAIL.test(email)) return false;
  const local = email.slice(0, email.indexOf("@")).toLowerCase();
  return !GENERICOS.has(local) && !GENERICOS.has(local.split(/[.+_-]/)[0]!);
}

/** Senha aleatória forte (32 caracteres, base64url). */
export function senhaAleatoria(): string {
  return randomBytes(24).toString("base64url");
}

export interface ResultadoDoProvisionamento {
  userId: string;
  acao: "criada" | "promovida" | "ja_era_master";
  /** Só na criação: mostrada uma vez, nunca gravada. */
  senha: string | null;
}

export async function provisionarMaster(
  prisma: PrismaClient,
  args: ArgumentosDoProvisionamento,
  deps: {
    ambiente: Readonly<Record<string, string | undefined>>;
    hash: (senha: string) => Promise<string>;
    gerarSenha?: () => string;
  },
): Promise<ResultadoDoProvisionamento> {
  if (deps.ambiente.NODE_ENV === "production" && !args.confirmar) {
    throw new RecusaDoProvisionamento(
      "NODE_ENV=production: rode de novo com --confirmar para provisionar.",
    );
  }
  if (!emailNominal(args.email)) {
    throw new RecusaDoProvisionamento(
      "Use o e-mail nominal de uma pessoa (endereços genéricos como admin@ ou root@ são recusados).",
    );
  }
  if (args.nome !== null && args.nome.length > 80) {
    throw new RecusaDoProvisionamento("O nome tem no máximo 80 caracteres.");
  }
  const existente = await prisma.accessUser.findUnique({
    where: { email: args.email },
    select: { id: true, role: true },
  });
  let resultado: ResultadoDoProvisionamento;
  if (existente?.role === "master_tecnico") {
    return { userId: existente.id, acao: "ja_era_master", senha: null };
  }
  if (existente) {
    await prisma.$transaction(async (tx) => {
      await tx.accessUser.update({
        where: { id: existente.id },
        data: {
          role: "master_tecnico",
          companyId: null,
          unitId: null,
          teamId: null,
          status: "active",
          ...(args.nome ? { nomeExibicao: args.nome } : {}),
        },
      });
      // O papel mudou: as sessões abertas recomeçam.
      await tx.accessSession.updateMany({
        where: { userId: existente.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    resultado = { userId: existente.id, acao: "promovida", senha: null };
  } else {
    const senha = (deps.gerarSenha ?? senhaAleatoria)();
    const criada = await prisma.accessUser.create({
      data: {
        email: args.email,
        passwordHash: await deps.hash(senha),
        role: "master_tecnico",
        companyId: null,
        nomeExibicao: args.nome,
      },
      select: { id: true },
    });
    resultado = { userId: criada.id, acao: "criada", senha };
  }
  await prisma.auditEvent.create({
    data: {
      occurredAt: new Date(),
      actorType: "system",
      actorSystemId: "provisionar-master",
      action: "master_conta_provisionada",
      resource: "access_user",
      resourceId: resultado.userId,
      result: "success",
      ip: null,
      userAgent: null,
      requestId: `provisionar-master:${resultado.userId}`,
    },
  });
  return resultado;
}
