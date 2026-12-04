import type { Prisma } from "@prisma/client";
import {
  dataDoDia,
  hojeEmSaoPaulo,
} from "../pessoas/ausencias/calculo-ausencias";

type Db = Prisma.TransactionClient;

export interface Destinatario {
  nome: string;
  email: string;
}

/**
 * T221 — o e-mail de cada colaborador (o e-mail pessoal do cadastro de
 * contatos, ativo, na empresa). Quem não tem fica fora do mapa. O endereço
 * só sai daqui para a fila — nunca para log ou resposta.
 */
/**
 * T226 (revisão) — vínculo funcional ativo na empresa: situação "ativo" e
 * sem desligamento, ou com desligamento só no futuro (depois de `hoje`).
 */
export function filtroDeVinculoAtivo(
  empresaId: string,
  hoje: Date,
): Prisma.VinculoFuncionalListRelationFilter {
  return {
    some: {
      empresaId,
      situacao: "ativo",
      OR: [{ dataDesligamento: null }, { dataDesligamento: { gt: hoje } }],
    },
  };
}

export async function destinatariosDosColaboradores(
  db: Db,
  empresaId: string,
  colaboradorIds: readonly string[],
  /**
   * T226 (revisão) — avisos ao gestor: só quem ainda tem vínculo ativo na
   * empresa (o gestor desligado não recebe).
   */
  opcoes: { comVinculoAtivo?: boolean; hoje?: Date } = {},
): Promise<Map<string, Destinatario>> {
  const mapa = new Map<string, Destinatario>();
  if (colaboradorIds.length === 0) return mapa;
  const linhas = await db.contatoColaborador.findMany({
    where: {
      empresaId,
      colaboradorId: { in: [...new Set(colaboradorIds)] },
      ativo: true,
      emailPessoal: { not: null },
      ...(opcoes.comVinculoAtivo
        ? {
            colaborador: {
              vinculos: filtroDeVinculoAtivo(
                empresaId,
                opcoes.hoje ?? dataDoDia(hojeEmSaoPaulo()),
              ),
            },
          }
        : {}),
    },
    select: {
      colaboradorId: true,
      emailPessoal: true,
      colaborador: { select: { nome: true } },
    },
  });
  for (const l of linhas) {
    if (l.emailPessoal) {
      mapa.set(l.colaboradorId, {
        nome: l.colaborador.nome,
        email: l.emailPessoal,
      });
    }
  }
  return mapa;
}

/** "Ana Maria Souza" → "Ana". */
export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}
