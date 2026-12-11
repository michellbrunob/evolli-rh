import { useEffect, useState } from "react";

/**
 * Uma consulta de mídia (`matchMedia`), acompanhando mudanças enquanto o
 * componente existe. Sem `matchMedia` (ambiente sem janela), responde
 * `padrao`.
 */
export function useConsultaDeMidia(consulta: string, padrao = false): boolean {
  const [corresponde, setCorresponde] = useState(() =>
    typeof window.matchMedia === "function"
      ? window.matchMedia(consulta).matches
      : padrao,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const lista = window.matchMedia(consulta);
    const aoMudar = () => setCorresponde(lista.matches);
    aoMudar();
    lista.addEventListener?.("change", aoMudar);
    return () => lista.removeEventListener?.("change", aoMudar);
  }, [consulta]);
  return corresponde;
}

/** `prefers-reduced-motion: reduce`, acompanhando mudanças. */
export function usePrefereMovimentoReduzido(): boolean {
  return useConsultaDeMidia("(prefers-reduced-motion: reduce)");
}
