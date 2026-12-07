import { Injectable } from "@nestjs/common";
import { AccessUser, Prisma, StatusOrganizacional } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { intersectarEmpresaSolicitada, resolverEscopo } from "../escopo.util";

/** Quantos colaboradores cada item da estrutura tem, por id. */
export type ContagemPorId = Record<string, number>;

export interface ColaboradoresPorItem {
  readonly cargos: ContagemPorId;
  readonly departamentos: ContagemPorId;
  readonly areas: ContagemPorId;
  readonly centrosCusto: ContagemPorId;
  readonly unidades: ContagemPorId;
  /**
   * Equipes ativas por departamento e por unidade: saem junto quando o item é
   * inativado (T233, D2), e a janela de inativar avisa quantas.
   */
  readonly equipesAtivas: {
    readonly departamentos: ContagemPorId;
    readonly unidades: ContagemPorId;
  };
}

const VAZIO: ColaboradoresPorItem = {
  cargos: {},
  departamentos: {},
  areas: {},
  centrosCusto: {},
  unidades: {},
  equipesAtivas: { departamentos: {}, unidades: {} },
};

/** `groupBy` do Prisma em mapa `id → total`, sem as linhas sem o campo. */
function emMapa<C extends string>(
  grupos: readonly ({ [K in C]: string | null } & {
    _count: { _all: number };
  })[],
  campo: C,
): ContagemPorId {
  const mapa: ContagemPorId = {};
  for (const g of grupos) {
    const id = g[campo];
    if (id) mapa[id] = g._count._all;
  }
  return mapa;
}

/**
 * T233 (D4) — a coluna "Colaboradores" da Estrutura organizacional.
 *
 * Conta, por cargo, departamento, área, centro de custo e unidade, as
 * alocações **vigentes** (`vigenteAte: null`) de vínculos **ativos** — a mesma
 * regra de `contarDependentesFuncionaisAtivos`, que bloqueia a inativação.
 * Devolve só números, nunca quem são as pessoas; a rota exige leitura de
 * colaboradores (quem não lê pessoas não recebe nem a contagem).
 *
 * O escopo de empresa é o da sessão, interseccionado com o pedido, como nas
 * listagens da estrutura.
 */
@Injectable()
export class ColaboradoresPorItemService {
  constructor(private readonly prisma: PrismaService) {}

  async contar(
    actor: AccessUser,
    empresaId: string | undefined,
  ): Promise<ColaboradoresPorItem> {
    const filtro = intersectarEmpresaSolicitada(
      resolverEscopo(actor),
      empresaId,
    );
    if (filtro === null) return VAZIO;

    const where: Prisma.AlocacaoOrganizacionalWhereInput = {
      ...filtro,
      vigenteAte: null,
      vinculo: { situacao: "ativo" },
    };
    const contagem = { _count: { _all: true } } as const;
    const tabela = this.prisma.alocacaoOrganizacional;

    const equipeAtiva: Prisma.EquipeWhereInput = {
      ...filtro,
      status: StatusOrganizacional.ativo,
    };

    const [
      cargos,
      departamentos,
      areas,
      centrosCusto,
      unidades,
      equipesPorDepartamento,
      equipesPorUnidade,
    ] = await Promise.all([
      tabela.groupBy({
        by: ["cargoId"],
        where: { ...where, cargoId: { not: null } },
        ...contagem,
      }),
      tabela.groupBy({
        by: ["departamentoId"],
        where: { ...where, departamentoId: { not: null } },
        ...contagem,
      }),
      tabela.groupBy({
        by: ["areaId"],
        where: { ...where, areaId: { not: null } },
        ...contagem,
      }),
      tabela.groupBy({
        by: ["centroCustoId"],
        where: { ...where, centroCustoId: { not: null } },
        ...contagem,
      }),
      tabela.groupBy({
        by: ["unidadeOrganizacionalId"],
        where: { ...where, unidadeOrganizacionalId: { not: null } },
        ...contagem,
      }),
      this.prisma.equipe.groupBy({
        by: ["departamentoId"],
        where: equipeAtiva,
        ...contagem,
      }),
      this.prisma.equipe.groupBy({
        by: ["unidadeOrganizacionalId"],
        where: { ...equipeAtiva, unidadeOrganizacionalId: { not: null } },
        ...contagem,
      }),
    ]);

    return {
      cargos: emMapa(cargos, "cargoId"),
      departamentos: emMapa(departamentos, "departamentoId"),
      areas: emMapa(areas, "areaId"),
      centrosCusto: emMapa(centrosCusto, "centroCustoId"),
      unidades: emMapa(unidades, "unidadeOrganizacionalId"),
      equipesAtivas: {
        departamentos: emMapa(equipesPorDepartamento, "departamentoId"),
        unidades: emMapa(equipesPorUnidade, "unidadeOrganizacionalId"),
      },
    };
  }
}
