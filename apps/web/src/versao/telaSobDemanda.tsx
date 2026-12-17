/**
 * T261 — tela baixada só quando abre (`lazy` do React), preparada para o
 * deploy: quem ainda não atualizou continua na versão antiga, mas os
 * arquivos dela podem não estar mais no servidor. Sem isto, abrir uma tela
 * dessas derrubaria o sistema inteiro para uma página em branco.
 *
 * Se o arquivo não vem (versão antiga ou conexão), no lugar da tela aparece
 * a explicação com "Atualizar agora". A recarga é só no clique e passa pela
 * guarda de saída: edição pendente pergunta antes.
 *
 * Toda tela sob demanda usa esta função, nunca o `lazy` direto (há teste).
 */
import { lazy } from "react";
import type { ComponentType, LazyExoticComponent } from "react";
import { useGuardaDeSaida } from "../app/guardaDeSaida";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { PAGINA } from "./pagina";

function TelaDeOutraVersao() {
  const guarda = useGuardaDeSaida();
  return (
    <div role="alert">
      <EmptyState
        title="Atualize o Evolli para abrir esta tela"
        description="Saiu uma atualização depois que você abriu o sistema, ou a conexão falhou."
        action={
          <Button
            type="button"
            variant="primary"
            onClick={() =>
              guarda.solicitarSaida({ executar: () => PAGINA.recarregar() })
            }
          >
            Atualizar agora
          </Button>
        }
      />
    </div>
  );
}

// A mesma forma do `lazy` do React, que também pede `any` aqui: só assim as
// propriedades da tela são inferidas.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function telaSobDemanda<T extends ComponentType<any>>(
  importar: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(() =>
    importar().catch(() => ({
      default: TelaDeOutraVersao as ComponentType as T,
    })),
  );
}
