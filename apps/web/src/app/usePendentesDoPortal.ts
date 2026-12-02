/**
 * T224 — o contador do item "Portal" do menu lateral: alterações de dados e
 * pedidos do Portal pendentes na empresa ativa. Só para quem decide (RH, DP
 * e o master técnico) e com empresa ativa; relê a cada troca de tela. Falha
 * na leitura não aparece: o menu fica sem contador.
 */
import { useEffect, useState } from "react";
import { contarPendentesDoPortal } from "../api/portalClient";

const PAPEIS_QUE_DECIDEM = new Set(["rh", "dp", "master_tecnico"]);

export function usePendentesDoPortal(
  papel: string | null,
  temEmpresaAtiva: boolean,
  destinoAtivoId: string,
): Readonly<Record<string, number>> {
  const [pendentes, setPendentes] = useState(0);
  const pode =
    papel !== null && PAPEIS_QUE_DECIDEM.has(papel) && temEmpresaAtiva;
  useEffect(() => {
    if (!pode) {
      setPendentes(0);
      return;
    }
    let vivo = true;
    contarPendentesDoPortal().then(
      (r) => {
        if (vivo) setPendentes(r.pendentes);
      },
      () => {
        if (vivo) setPendentes(0);
      },
    );
    return () => {
      vivo = false;
    };
  }, [pode, destinoAtivoId]);
  return pendentes > 0 ? { "portal-colaborador": pendentes } : {};
}
