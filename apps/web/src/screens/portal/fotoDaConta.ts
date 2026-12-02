/**
 * T224 (paridade) — a foto da conta (T208, ADR 0018) no Portal: lida de
 * `GET /v1/users/me` (versão da foto e do perfil). Trocar e remover usam as
 * rotas da própria conta, sem aprovação do RH: esse modelo não tem aprovação.
 */
import { useCallback, useEffect, useState } from "react";
import { obterUsuarioAtual, urlDaFotoPropria } from "../../api/usersClient";

export interface FotoDaConta {
  /** URL da foto atual, ou `null` sem foto (ou antes de carregar). */
  readonly url: string | null;
  /** Versão do perfil lida (a rota da foto confere a concorrência). */
  readonly perfilAtualizadoEm: string | null;
  readonly carregada: boolean;
  readonly recarregar: () => void;
}

export function useFotoDaConta(): FotoDaConta {
  const [estado, setEstado] = useState<{
    url: string | null;
    perfilAtualizadoEm: string | null;
    carregada: boolean;
  }>({ url: null, perfilAtualizadoEm: null, carregada: false });
  const [vez, setVez] = useState(0);
  useEffect(() => {
    let vivo = true;
    obterUsuarioAtual().then(
      (eu) => {
        if (!vivo) return;
        setEstado({
          url: eu.fotoVersao ? urlDaFotoPropria(eu.fotoVersao) : null,
          perfilAtualizadoEm: eu.perfilAtualizadoEm ?? null,
          carregada: true,
        });
      },
      () => {
        if (vivo) setEstado((e) => ({ ...e, carregada: true }));
      },
    );
    return () => {
      vivo = false;
    };
  }, [vez]);
  const recarregar = useCallback(() => setVez((v) => v + 1), []);
  return { ...estado, recarregar };
}
