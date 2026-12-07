/**
 * T233 — os cinco cadastros da Estrutura organizacional, num formato só.
 *
 * A página é uma; o que muda por aba é o nome (com gênero e plural), as
 * funções da API e se a criação pede o departamento (a área). A ordem é a do
 * bloco "Cargo e estrutura" da ficha do colaborador. Equipes ficam fora da
 * tela (decisão de 07/12/2026); os dados e a API continuam.
 */
import {
  atualizarCargo,
  criarCargo,
  inativarCargo,
  listarCargos,
  reativarCargo,
} from "../../../api/cargoClient";
import {
  type ColaboradoresPorItemApi,
  atualizarArea,
  atualizarCentroCusto,
  atualizarDepartamento,
  atualizarUnidade,
  criarArea,
  criarCentroCusto,
  criarDepartamento,
  criarUnidade,
  inativarArea,
  inativarCentroCusto,
  inativarDepartamento,
  inativarUnidade,
  listarAreas,
  listarCentrosCusto,
  listarDepartamentos,
  listarUnidades,
  reativarArea,
  reativarCentroCusto,
  reativarDepartamento,
  reativarUnidade,
} from "../../../api/organizacaoClient";

export type TipoDaEstrutura =
  "cargos" | "departamentos" | "areas" | "centrosCusto" | "unidades";

/** O que a página lê de qualquer item, venha de qual cliente vier. */
export interface ItemDaEstrutura {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly status: string;
  /** Só nas áreas. */
  readonly departamentoId?: string;
}

export interface PaginaDaEstrutura {
  readonly itens: readonly ItemDaEstrutura[];
  readonly total: number;
}

export interface ConsultaDaEstrutura {
  readonly pagina: number;
  readonly tamanhoPagina: number;
  readonly status?: "ativo" | "inativo";
  readonly busca?: string;
}

export interface DadosDeCriacao {
  readonly nome: string;
  readonly empresaId: string;
  /** Obrigatório na área; ignorado nas demais. */
  readonly departamentoId?: string;
}

export interface DefinicaoDoTipo {
  readonly tipo: TipoDaEstrutura;
  /** Rótulo da aba. */
  readonly aba: string;
  readonly singular: string;
  readonly plural: string;
  readonly feminino: boolean;
  /** Onde a contagem de colaboradores deste tipo mora na resposta. */
  readonly chaveDaContagem: Exclude<
    keyof ColaboradoresPorItemApi,
    "equipesAtivas"
  >;
  /** Onde moram as equipes ativas que saem junto ao inativar (T233, D2). */
  readonly chaveDasEquipes: "departamentos" | "unidades" | null;
  readonly pedeDepartamento: boolean;
  readonly listar: (c: ConsultaDaEstrutura) => Promise<PaginaDaEstrutura>;
  readonly criar: (d: DadosDeCriacao) => Promise<ItemDaEstrutura>;
  readonly atualizar: (id: string, nome: string) => Promise<ItemDaEstrutura>;
  readonly inativar: (id: string) => Promise<ItemDaEstrutura>;
  readonly reativar: (id: string) => Promise<ItemDaEstrutura>;
}

/** A consulta como os clientes esperam: sem campo vazio. */
function consulta(c: ConsultaDaEstrutura) {
  return {
    pagina: c.pagina,
    tamanhoPagina: c.tamanhoPagina,
    ...(c.status ? { status: c.status } : {}),
    ...(c.busca ? { busca: c.busca } : {}),
  };
}

export const TIPOS_DA_ESTRUTURA: readonly DefinicaoDoTipo[] = [
  {
    tipo: "cargos",
    aba: "Cargos",
    singular: "cargo",
    plural: "cargos",
    feminino: false,
    chaveDaContagem: "cargos",
    chaveDasEquipes: null,
    pedeDepartamento: false,
    listar: (c) => listarCargos(consulta(c)),
    criar: (d) => criarCargo({ nome: d.nome, empresaId: d.empresaId }),
    atualizar: (id, nome) => atualizarCargo(id, { nome }),
    inativar: inativarCargo,
    reativar: reativarCargo,
  },
  {
    tipo: "departamentos",
    aba: "Departamentos",
    singular: "departamento",
    plural: "departamentos",
    feminino: false,
    chaveDaContagem: "departamentos",
    chaveDasEquipes: "departamentos",
    pedeDepartamento: false,
    listar: (c) => listarDepartamentos(consulta(c)),
    criar: (d) => criarDepartamento({ nome: d.nome, empresaId: d.empresaId }),
    atualizar: (id, nome) => atualizarDepartamento(id, { nome }),
    inativar: inativarDepartamento,
    reativar: reativarDepartamento,
  },
  {
    tipo: "areas",
    aba: "Áreas",
    singular: "área",
    plural: "áreas",
    feminino: true,
    chaveDaContagem: "areas",
    chaveDasEquipes: null,
    pedeDepartamento: true,
    listar: (c) => listarAreas(consulta(c)),
    criar: (d) =>
      criarArea({ nome: d.nome, departamentoId: d.departamentoId ?? "" }),
    atualizar: (id, nome) => atualizarArea(id, { nome }),
    inativar: inativarArea,
    reativar: reativarArea,
  },
  {
    tipo: "centrosCusto",
    aba: "Centros de custo",
    singular: "centro de custo",
    plural: "centros de custo",
    feminino: false,
    chaveDaContagem: "centrosCusto",
    chaveDasEquipes: null,
    pedeDepartamento: false,
    listar: (c) => listarCentrosCusto(consulta(c)),
    criar: (d) => criarCentroCusto({ nome: d.nome, empresaId: d.empresaId }),
    atualizar: (id, nome) => atualizarCentroCusto(id, { nome }),
    inativar: inativarCentroCusto,
    reativar: reativarCentroCusto,
  },
  {
    tipo: "unidades",
    aba: "Unidades",
    singular: "unidade",
    plural: "unidades",
    feminino: true,
    chaveDaContagem: "unidades",
    chaveDasEquipes: "unidades",
    pedeDepartamento: false,
    listar: (c) => listarUnidades(consulta(c)),
    criar: (d) => criarUnidade({ nome: d.nome, empresaId: d.empresaId }),
    atualizar: (id, nome) => atualizarUnidade(id, { nome }),
    inativar: inativarUnidade,
    reativar: reativarUnidade,
  },
];

/** Escolhe a forma masculina ou feminina conforme o tipo. */
export function g(
  def: Pick<DefinicaoDoTipo, "feminino">,
  masculino: string,
  feminino: string,
): string {
  return def.feminino ? feminino : masculino;
}

/** "Novo cargo", "Nova área". */
export function rotuloDeNovo(def: DefinicaoDoTipo): string {
  return `${g(def, "Novo", "Nova")} ${def.singular}`;
}

/** "Ativo"/"Ativa", "Inativo"/"Inativa". */
export function rotuloDaSituacao(def: DefinicaoDoTipo, status: string): string {
  return status === "ativo"
    ? g(def, "Ativo", "Ativa")
    : g(def, "Inativo", "Inativa");
}

/** "1 cargo", "3 áreas". */
export function quantidade(def: DefinicaoDoTipo, n: number): string {
  return `${n} ${n === 1 ? def.singular : def.plural}`;
}
