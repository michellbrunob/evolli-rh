/**
 * T218 — modelos de PDI (do sistema, só leitura, e da empresa):
 *
 *   GET    /pdi-modelos?origem=           galeria (sistema primeiro)
 *   GET    /pdi-modelos/:id               página do modelo
 *   POST   /pdi-modelos                   criar (CSRF)
 *   PUT    /pdi-modelos/:id               alterar (CSRF)
 *   DELETE /pdi-modelos/:id               arquivar (exclusão lógica; CSRF)
 *   POST   /pdi-modelos/:id/duplicar      cópia na empresa (CSRF)
 *
 * Os tipos seguem o apêndice B.7 de `docs/decisions/t218-desenvolvimento-ficha.md`.
 */
import { pedir } from "./pesquisasClient";
import type { CadenciaPdi, EstadoPdi, FocoPdi } from "./listaDePdisClient";

export type OrigemDoModeloPdi = "sistema" | "empresa";

export interface ModeloDePdiResumo {
  id: string;
  origem: OrigemDoModeloPdi;
  nome: string;
  descricao: string | null;
  foco: FocoPdi | null;
  publico: string | null;
  duracaoMeses: number;
  cadencia: CadenciaPdi;
  pontos: number;
  entregaveis: number;
  categorias: number;
  /** P2-12: as chaves das categorias com pontos ("propria" = da empresa). */
  chavesDasCategorias?: string[];
  usos: number;
  editavel: boolean;
}

export interface EntregavelDoModeloApi {
  titulo: string;
  peso: number;
}

export interface PontoDoModeloApi {
  titulo: string;
  descricao: string | null;
  /** Até o fim do Nº mês do PDI. */
  prazoMes: number;
  entregaveis: EntregavelDoModeloApi[];
}

export interface CategoriaDoModeloApi {
  /** Chave da categoria padrão, ou `null` na própria. */
  chave: string | null;
  nome: string;
  pontos: PontoDoModeloApi[];
}

export interface ModeloDePdiDetalhe extends ModeloDePdiResumo {
  tituloSugerido: string | null;
  plano: CategoriaDoModeloApi[];
  usadoEm: {
    pdiId: string;
    titulo: string | null;
    colaborador: string;
    estado: EstadoPdi;
  }[];
}

/** O corpo de `POST`/`PUT` (o plano no formato de `PUT /pdis/:id/plano`). */
export interface CorpoDoModeloDePdi {
  nome: string;
  descricao: string | null;
  tituloSugerido: string | null;
  foco: FocoPdi | null;
  publico: string | null;
  duracaoMeses: number;
  cadencia: CadenciaPdi;
  plano: {
    categorias: {
      chave?: string;
      nome?: string;
      pontos: {
        titulo: string;
        descricao: string | null;
        prazoRelativoMes: number | null;
        entregaveis: { titulo: string; peso: number; pesoManual?: boolean }[];
      }[];
    }[];
  };
}

const id = encodeURIComponent;

export function listarModelosDePdi(
  origem: "todos" | OrigemDoModeloPdi = "todos",
): Promise<ModeloDePdiResumo[]> {
  return pedir(`/pdi-modelos?origem=${origem}`, "GET");
}

export function obterModeloDePdi(
  modeloId: string,
): Promise<ModeloDePdiDetalhe> {
  return pedir(`/pdi-modelos/${id(modeloId)}`, "GET");
}

export function criarModeloDePdi(
  corpo: CorpoDoModeloDePdi,
): Promise<ModeloDePdiDetalhe> {
  return pedir("/pdi-modelos", "POST", corpo);
}

export function alterarModeloDePdi(
  modeloId: string,
  corpo: CorpoDoModeloDePdi,
): Promise<ModeloDePdiDetalhe> {
  return pedir(`/pdi-modelos/${id(modeloId)}`, "PUT", corpo);
}

export function arquivarModeloDePdi(modeloId: string): Promise<void> {
  return pedir(`/pdi-modelos/${id(modeloId)}`, "DELETE");
}

export function duplicarModeloDePdi(
  modeloId: string,
): Promise<ModeloDePdiDetalhe> {
  return pedir(`/pdi-modelos/${id(modeloId)}/duplicar`, "POST");
}
