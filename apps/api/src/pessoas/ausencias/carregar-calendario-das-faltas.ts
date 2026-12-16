import { Prisma } from "@prisma/client";
import {
  ehDiaUtil,
  feriadoEstadualFixo,
  modeloDePlantao,
  proporcaoDoModelo,
} from "../beneficios/dias-beneficio";
import { diaDaSemana, resolverDiaDoPadrao } from "../escala/dia-do-padrao";
import { padraoDoDia } from "../escala/dia-do-padrao";
import {
  type EscalaProjetada,
  PROJECAO,
  projetar,
} from "../escala/escala-colaborador.service";
import { dataDoDia, diaDe, ehFeriadoNacional } from "./calculo-ausencias";
import type { CalendarioDaPessoa } from "./desconto-das-faltas";

/**
 * T258 — os dias de trabalho e os feriados de cada vínculo entre `de` e
 * `ate`, para o desconto das faltas. Vale, nesta ordem: o dia PUBLICADO na
 * escala, o padrão da escala e a escala do cadastro (6x1: segunda a sábado;
 * 5x2, "outra" e sem escala: segunda a sexta). Feriado é dia de trabalho só
 * no plantão ou quando o dia foi publicado. Plantão sem padrão cadastrado
 * não diz os dias: vale o dia em que a falta foi registrada.
 */
export async function carregarCalendarioDasFaltas(
  db: Prisma.TransactionClient,
  empresaId: string,
  vinculoIds: readonly string[],
  de: string,
  ate: string,
): Promise<Map<string, CalendarioDaPessoa>> {
  const resultado = new Map<string, CalendarioDaPessoa>();
  if (vinculoIds.length === 0) return resultado;
  const vinculos = await db.vinculoFuncional.findMany({
    where: { empresaId, id: { in: [...vinculoIds] } },
    select: {
      id: true,
      colaboradorId: true,
      contrato: { select: { escala: true } },
      alocacoes: {
        where: { vigenteAte: null },
        select: { unidadeOrganizacionalId: true },
        take: 1,
      },
    },
  });
  const ids = vinculos.map((v) => v.colaboradorId);
  const inicio = dataDoDia(de);
  const fim = dataDoDia(ate);
  const [escalas, publicados, empresa, municipais] = await Promise.all([
    db.escalaColaborador.findMany({
      where: {
        empresaId,
        colaboradorId: { in: ids },
        vigenciaInicio: { lte: fim },
        OR: [{ vigenciaFim: null }, { vigenciaFim: { gt: inicio } }],
      },
      orderBy: [{ vigenciaInicio: "desc" }],
      select: { ...PROJECAO, colaboradorId: true },
    }),
    db.escalaDia.findMany({
      where: {
        empresaId,
        camada: "publicado",
        colaboradorId: { in: ids },
        dia: { gte: inicio, lte: fim },
      },
      select: { colaboradorId: true, dia: true, tipo: true },
    }),
    db.empresa.findUnique({ where: { id: empresaId }, select: { uf: true } }),
    db.escalaFeriadoLocal.findMany({
      where: {
        empresaId,
        arquivadoEm: null,
        tipo: "municipal",
        data: { gte: inicio, lte: fim },
      },
      select: { data: true, unidadeIds: true },
    }),
  ]);
  const uf = empresa?.uf ?? null;
  for (const v of vinculos) {
    const unidade = v.alocacoes[0]?.unidadeOrganizacionalId ?? null;
    const daUnidade = new Set(
      municipais
        .filter(
          (f) =>
            f.unidadeIds.length === 0 ||
            (unidade !== null && f.unidadeIds.includes(unidade)),
        )
        .map((f) => diaDe(f.data)),
    );
    const minhas: EscalaProjetada[] = escalas
      .filter((e) => e.colaboradorId === v.colaboradorId)
      .map((e) => projetar(e));
    const meusDias = new Map(
      publicados
        .filter((d) => d.colaboradorId === v.colaboradorId)
        .map((d) => [diaDe(d.dia), d.tipo as string]),
    );
    const cadastro = v.contrato?.escala ?? null;
    const feriado = (dia: string) =>
      ehFeriadoNacional(dia) ||
      feriadoEstadualFixo(dia, uf) ||
      daUnidade.has(dia);
    const trabalha = (dia: string): boolean => {
      const publicado = meusDias.get(dia);
      if (publicado) return publicado === "trabalho";
      const padrao = resolverDiaDoPadrao(minhas, dia);
      if (padrao) {
        const modelo = padraoDoDia(minhas, dia)?.modelo ?? null;
        return (
          padrao.tipo === "trabalho" &&
          (modeloDePlantao(modelo) || !feriado(dia))
        );
      }
      if (cadastro === "6x1" || cadastro === "semana_espanhola")
        return diaDaSemana(dia) <= 6 && !feriado(dia);
      if (proporcaoDoModelo(cadastro) !== null) return true;
      return ehDiaUtil(dia, uf, daUnidade);
    };
    resultado.set(v.id, { trabalha, feriado });
  }
  return resultado;
}
