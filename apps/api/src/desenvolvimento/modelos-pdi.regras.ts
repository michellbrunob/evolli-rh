import {
  CADENCIAS_PDI,
  FOCOS_PDI,
  LIMITES_PDI,
  type CadenciaPdi,
  type FocoPdi,
} from "./pdi.tipos";
import type { CategoriaDoModelo, ConteudoDoModelo } from "./modelos-do-sistema";
import {
  caminhoDoPlano,
  conferirLinha,
  conferirPlano,
  conferirTextoRico,
  prazoRelativo,
  type CaminhoDoPlano,
  type PlanoConferido,
} from "./regras-pdi";
import type { Dia } from "../pessoas/ausencias/calculo-ausencias";

/**
 * T218 — modelos de PDI: conferência do modelo da empresa, conversão do
 * modelo (do sistema ou da empresa) em plano do PDI e o cálculo dos prazos
 * relativos pelo início.
 */

export type CampoDoModelo =
  | "nome"
  | "descricao"
  | "tituloSugerido"
  | "foco"
  | "publico"
  | "duracaoMeses"
  | "cadencia"
  | CaminhoDoPlano;

export interface ErroDoModelo {
  campo: CampoDoModelo;
  motivo: string;
}

/** O plano do modelo como entrada de `conferirPlano` (prazos relativos). */
export function planoDoModelo(
  categorias: readonly CategoriaDoModelo[],
): unknown {
  return {
    categorias: categorias.map((c) => ({
      ...(c.chave ? { chave: c.chave } : { nome: c.nome }),
      pontos: c.pontos.map((p) => ({
        titulo: p.titulo,
        descricao: p.descricao,
        prazoRelativoMes: p.prazoMes,
        entregaveis: p.entregaveis.map((e) => ({
          titulo: e.titulo,
          peso: e.peso,
        })),
      })),
    })),
  };
}

/** O plano conferido de volta ao formato guardado no modelo. */
export function categoriasDoPlano(plano: PlanoConferido): CategoriaDoModelo[] {
  return plano.categorias
    .filter((c) => c.pontos.length > 0 || c.chave === null)
    .map((c) => ({
      chave: c.chave,
      nome: c.nome,
      pontos: c.pontos.map((p) => ({
        titulo: p.titulo,
        descricao: p.descricao,
        prazoMes: p.prazoRelativoMes ?? 1,
        entregaveis: p.entregaveis.map((e) => ({
          titulo: e.titulo,
          peso: e.peso,
        })),
      })),
    }));
}

/**
 * Confere o modelo da empresa: nome (até 120), textos opcionais, foco,
 * duração de 1 a 24 meses, cadência e o plano (as mesmas regras do PDI),
 * com todo ponto tendo prazo relativo dentro da duração.
 */
export function conferirModelo(
  bruto: Record<string, unknown>,
):
  { ok: true; valor: ConteudoDoModelo } | { ok: false; erros: ErroDoModelo[] } {
  const erros: ErroDoModelo[] = [];
  const nome = conferirLinha(bruto.nome, LIMITES_PDI.nomeModelo, true);
  if (!nome.ok) erros.push({ campo: "nome", motivo: nome.motivo });
  const descricao = conferirTextoRico(
    bruto.descricao,
    LIMITES_PDI.descricaoModelo,
  );
  if (!descricao.ok)
    erros.push({ campo: "descricao", motivo: descricao.motivo });
  const titulo = conferirLinha(bruto.tituloSugerido, LIMITES_PDI.titulo, false);
  if (!titulo.ok)
    erros.push({ campo: "tituloSugerido", motivo: titulo.motivo });
  const publico = conferirLinha(
    bruto.publico,
    LIMITES_PDI.publicoModelo,
    false,
  );
  if (!publico.ok) erros.push({ campo: "publico", motivo: publico.motivo });
  const foco =
    bruto.foco === undefined || bruto.foco === null ? null : bruto.foco;
  if (foco !== null && !(FOCOS_PDI as readonly unknown[]).includes(foco)) {
    erros.push({ campo: "foco", motivo: "invalido" });
  }
  const duracao = bruto.duracaoMeses;
  const duracaoOk =
    typeof duracao === "number" &&
    Number.isInteger(duracao) &&
    duracao >= 1 &&
    duracao <= LIMITES_PDI.duracaoMaximaMeses;
  if (!duracaoOk) erros.push({ campo: "duracaoMeses", motivo: "invalido" });
  if (!(CADENCIAS_PDI as readonly unknown[]).includes(bruto.cadencia)) {
    erros.push({ campo: "cadencia", motivo: "obrigatorio" });
  }
  const plano = conferirPlano(bruto.plano);
  if (!plano.ok) {
    erros.push(...plano.erros);
  } else {
    plano.valor.categorias.forEach((c, ci) =>
      c.pontos.forEach((p, pi) => {
        const rel = p.prazoRelativoMes;
        if (rel === null || (duracaoOk && rel > (duracao as number))) {
          erros.push({
            campo: caminhoDoPlano(
              "categorias",
              ci,
              "pontos",
              pi,
              "prazoRelativoMes",
            ),
            motivo: rel === null ? "obrigatorio" : "fora_do_periodo",
          });
        }
      }),
    );
  }
  if (erros.length > 0 || !plano.ok) return { ok: false, erros };
  return {
    ok: true,
    valor: {
      nome: nome.ok ? nome.valor! : "",
      descricao: descricao.ok ? descricao.valor : null,
      tituloSugerido: titulo.ok ? titulo.valor : null,
      foco: foco as FocoPdi | null,
      publico: publico.ok ? publico.valor : null,
      duracaoMeses: duracao as number,
      cadencia: bruto.cadencia as CadenciaPdi,
      categorias: categoriasDoPlano(plano.valor),
    },
  };
}

/**
 * Resolve os prazos relativos pelo início: ponto com `prazoRelativoMes`
 * ganha o prazo calculado (sem início, fica sem prazo); os demais mantêm o
 * prazo informado.
 */
export function planoComPrazos(
  plano: PlanoConferido,
  inicio: Dia | null,
): PlanoConferido {
  return {
    categorias: plano.categorias.map((c) => ({
      ...c,
      pontos: c.pontos.map((p) =>
        p.prazoRelativoMes === null
          ? p
          : {
              ...p,
              prazo: inicio ? prazoRelativo(inicio, p.prazoRelativoMes) : null,
            },
      ),
    })),
  };
}

/** Contagens do modelo (pontos e entregáveis) para a galeria. */
export function contagensDoModelo(categorias: readonly CategoriaDoModelo[]): {
  pontos: number;
  entregaveis: number;
  categorias: number;
  chavesDasCategorias: string[];
} {
  const pontos = categorias.flatMap((c) => c.pontos);
  const comPontos = categorias.filter((c) => c.pontos.length > 0);
  return {
    pontos: pontos.length,
    entregaveis: pontos.reduce((t, p) => t + p.entregaveis.length, 0),
    categorias: comPontos.length,
    // P2-12: os ícones das categorias no cartão ("propria" = da empresa).
    chavesDasCategorias: comPontos.map((c) => c.chave ?? "propria"),
  };
}
