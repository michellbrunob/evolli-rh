/**
 * T227 — a conferência da versão publicada, a forma mais simples e confiável
 * de saber que saiu uma release nova: perguntar ao servidor
 * (`GET /v1/versao`) e comparar o identificador com o deste bundle.
 *
 * ## Quando conferir
 *
 * - ao abrir a sessão autenticada;
 * - ao voltar o foco ou a visibilidade da aba;
 * - ao trocar de rota (hash, voltar/avançar ou o destino do shell);
 * - a cada 5 minutos.
 *
 * As três primeiras respeitam um intervalo mínimo de 60 s entre si (trocar
 * de tela dez vezes não faz dez requisições); a periódica sempre confere.
 * Uma conferência por vez.
 *
 * ## Falha
 *
 * Falha de rede, status diferente de 200 ou resposta fora da forma não
 * mudam nada e não aparecem para ninguém. Servidor sem identificador
 * configurado (`releaseId: null`) também não: configuração incompleta não
 * pode gerar aviso falso.
 *
 * ## Uma vez por sessão
 *
 * As releases já avisadas ficam na memória da página (como o registro de
 * edições da T189): sem `localStorage` nem `sessionStorage`. Depois de
 * atualizar, o bundle novo JÁ É a release do servidor — não há o que avisar.
 */
import { useEffect, useState } from "react";
import {
  buscarReleaseDoServidor,
  type ReleaseDoServidor,
} from "../api/versaoClient";

export const INTERVALO_PERIODICO_MS = 5 * 60_000;
export const INTERVALO_MINIMO_MS = 60_000;

export type MotivoDaConferencia = "inicio" | "foco" | "rota" | "periodica";

/** Uma release do servidor diferente da deste bundle. */
export interface ReleaseNova {
  readonly versao: string | null;
  readonly releaseId: string;
  readonly publicadaEm: string | null;
}

export type BuscarRelease = () => Promise<ReleaseDoServidor | null>;

export interface OpcoesDaConferencia {
  /** O identificador da release deste bundle. */
  readonly releaseIdDoBundle: string;
  readonly buscar: BuscarRelease;
  /**
   * Resultado de uma conferência que respondeu: a release nova, ou `null`
   * quando o servidor está na mesma release deste bundle (ex.: reversão).
   */
  readonly aoConferir: (nova: ReleaseNova | null) => void;
  readonly agora?: () => number;
  readonly intervaloMinimoMs?: number;
}

export class ConferenciaDeVersao {
  private emAndamento = false;
  private ultima = Number.NEGATIVE_INFINITY;

  constructor(private readonly opcoes: OpcoesDaConferencia) {}

  async conferir(motivo: MotivoDaConferencia): Promise<void> {
    if (this.emAndamento) return;
    const agora = (this.opcoes.agora ?? Date.now)();
    const minimo = this.opcoes.intervaloMinimoMs ?? INTERVALO_MINIMO_MS;
    if (motivo !== "periodica" && agora - this.ultima < minimo) return;
    this.ultima = agora;
    this.emAndamento = true;
    try {
      const servidor = await this.opcoes.buscar();
      if (servidor === null || servidor.releaseId === null) return;
      if (servidor.releaseId === this.opcoes.releaseIdDoBundle) {
        this.opcoes.aoConferir(null);
        return;
      }
      this.opcoes.aoConferir({
        versao: servidor.versao,
        releaseId: servidor.releaseId,
        publicadaEm: servidor.publicadaEm,
      });
    } catch {
      // Silêncio: o aviso é conveniência, nunca um erro na tela.
    } finally {
      this.emAndamento = false;
    }
  }
}

const RELEASES_AVISADAS = new Set<string>();

/** `true` só na primeira vez desta release nesta sessão da página. */
export function marcarComoAvisada(releaseId: string): boolean {
  if (RELEASES_AVISADAS.has(releaseId)) return false;
  RELEASES_AVISADAS.add(releaseId);
  return true;
}

/** Só para testes: a página "recarregada". */
export function esquecerReleasesAvisadas(): void {
  RELEASES_AVISADAS.clear();
}

const OUVINTES_DE_ROTA = new Set<() => void>();

/**
 * O shell avisa que trocou de destino. Necessário porque `pushState` não
 * dispara `hashchange` nem `popstate`.
 */
export function sinalizarTrocaDeRota(): void {
  for (const ouvinte of OUVINTES_DE_ROTA) ouvinte();
}

/**
 * A release nova, se houver, conferida nos momentos descritos acima. Nunca
 * lança, nunca recarrega.
 */
export function useReleaseNova(
  releaseIdDoBundle: string,
  buscar: BuscarRelease = buscarReleaseDoServidor,
): ReleaseNova | null {
  const [nova, setNova] = useState<ReleaseNova | null>(null);

  useEffect(() => {
    let ativo = true;
    const conferencia = new ConferenciaDeVersao({
      releaseIdDoBundle,
      buscar,
      aoConferir: (resultado) => {
        if (!ativo) return;
        setNova((atual) =>
          atual !== null &&
          resultado !== null &&
          atual.releaseId === resultado.releaseId
            ? atual
            : resultado,
        );
      },
    });
    const conferir = (motivo: MotivoDaConferencia) =>
      void conferencia.conferir(motivo);
    const aoMudarVisibilidade = () => {
      if (document.visibilityState === "visible") conferir("foco");
    };
    const aoFocar = () => conferir("foco");
    const aoTrocarRota = () => conferir("rota");

    conferir("inicio");
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    window.addEventListener("focus", aoFocar);
    window.addEventListener("hashchange", aoTrocarRota);
    window.addEventListener("popstate", aoTrocarRota);
    OUVINTES_DE_ROTA.add(aoTrocarRota);
    const periodica = setInterval(
      () => conferir("periodica"),
      INTERVALO_PERIODICO_MS,
    );
    return () => {
      ativo = false;
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
      window.removeEventListener("focus", aoFocar);
      window.removeEventListener("hashchange", aoTrocarRota);
      window.removeEventListener("popstate", aoTrocarRota);
      OUVINTES_DE_ROTA.delete(aoTrocarRota);
      clearInterval(periodica);
    };
  }, [releaseIdDoBundle, buscar]);

  return nova;
}
