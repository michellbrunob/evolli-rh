import type { Prisma } from "@prisma/client";
import { dataDoDia } from "../pessoas/ausencias/calculo-ausencias";
import { semDesativacaoVigente } from "../pessoas/colaborador/desativacao";
import { escolaridadeDoCadastro } from "./escolaridade-do-cadastro";
import { generoDoCadastro } from "./genero-do-cadastro";
import type { PeriodoDoRelatorio } from "./indicadores-do-ano";
import { formacoesPorColaborador } from "./leitura-do-ano";

/** O que os cards do time usam e pode faltar no cadastro. */
export type DadoQueFalta = "nascimento" | "sexo" | "escolaridade";

export interface PessoaComDadoEmBranco {
  readonly colaboradorId: string;
  readonly nome: string;
  readonly cargo: string | null;
  readonly departamento: string | null;
  readonly faltam: readonly DadoQueFalta[];
}

/**
 * T264 — quem ficou fora das contas de gênero, idade e gerações: as pessoas
 * ativas no fim do período (a mesma regra dos indicadores) sem data de
 * nascimento, gênero ou escolaridade no cadastro. Só sai quem é (nome, cargo e
 * departamento no fim do período) e O QUE falta; nenhum dado pessoal
 * preenchido sai daqui.
 */
export async function quemFalta(
  db: Prisma.TransactionClient,
  empresaId: string,
  periodo: PeriodoDoRelatorio,
): Promise<PessoaComDadoEmBranco[]> {
  const fim = dataDoDia(periodo.fim);
  const vinculos = await db.vinculoFuncional.findMany({
    where: {
      empresaId,
      dataAdmissao: { lte: fim },
      OR: [
        { situacao: "ativo" },
        { situacao: "encerrado", dataDesligamento: { gt: fim } },
      ],
      colaborador: semDesativacaoVigente(empresaId),
    },
    distinct: ["colaboradorId"],
    orderBy: { dataAdmissao: "desc" },
    select: {
      colaborador: { select: { id: true, nome: true } },
      alocacoes: {
        where: { vigenteDe: { lte: fim } },
        orderBy: { vigenteDe: "desc" },
        take: 1,
        select: {
          cargo: { select: { nome: true } },
          departamento: { select: { nome: true } },
        },
      },
    },
  });
  const formacoesDe = await formacoesPorColaborador(
    db,
    empresaId,
    vinculos.map((v) => v.colaborador.id),
  );
  const perfis = await db.perfilPessoalColaborador.findMany({
    where: {
      empresaId,
      colaboradorId: { in: vinculos.map((v) => v.colaborador.id) },
    },
    select: {
      colaboradorId: true,
      dataNascimento: true,
      genero: true,
      sexo: true,
      escolaridade: true,
    },
  });
  const perfilDe = new Map(perfis.map((p) => [p.colaboradorId, p]));
  return vinculos
    .map(({ colaborador: c, alocacoes: [lotacao] }) => {
      const perfil = perfilDe.get(c.id);
      const faltam: DadoQueFalta[] = [];
      if (!perfil?.dataNascimento) faltam.push("nascimento");
      if (!generoDoCadastro(perfil)) faltam.push("sexo");
      const escolaridade = escolaridadeDoCadastro(
        formacoesDe.get(c.id) ?? [],
        perfil?.escolaridade,
        periodo.fim,
      );
      if (!escolaridade) faltam.push("escolaridade");
      return {
        colaboradorId: c.id,
        nome: c.nome,
        cargo: lotacao?.cargo?.nome ?? null,
        departamento: lotacao?.departamento?.nome ?? null,
        faltam,
      };
    })
    .filter((p) => p.faltam.length > 0)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
