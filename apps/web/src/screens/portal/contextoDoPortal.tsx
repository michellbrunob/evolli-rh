/**
 * T224 — o que toda tela do Portal recebe do shell: o perfil da sessão (nome,
 * empresa, pendências), a navegação entre telas (sempre pela guarda de saída
 * da T200) e as ações da conta. Nenhum id de pessoa circula aqui: a pessoa é
 * a da sessão, resolvida pelo servidor.
 */
import { iniciaisDe } from "../pessoas/iniciais";
import { createContext, useContext } from "react";
import type { PerfilDoPortal } from "../../api/portalClient";
import type { TelaDoPortal } from "./telasDoPortal";

export interface ContextoDoPortal {
  readonly perfil: PerfilDoPortal;
  /** Relê o perfil (ex.: depois de responder uma pesquisa). */
  readonly recarregarPerfil: () => void;
  /** Vai para outra tela do Portal (passa pela guarda de saída). */
  readonly navegar: (tela: TelaDoPortal) => void;
  readonly abrirAlterarSenha: () => void;
  readonly sair: () => void;
  /** Celular (até 767 px): barra inferior e folha "Mais". */
  readonly celular: boolean;
}

const Contexto = createContext<ContextoDoPortal | null>(null);

export const ProvedorDoPortal = Contexto.Provider;

export function usePortal(): ContextoDoPortal {
  const c = useContext(Contexto);
  if (!c) throw new Error("usePortal fora do Portal.");
  return c;
}

/**
 * "Ana Maria Souza" → "AS" (avatar de iniciais). A função comum do sistema:
 * só letras contam — número, pontuação e parênteses ficam fora.
 */
export function iniciais(nome: string): string {
  return iniciaisDe(nome) || "?";
}

/** "Ana Maria Souza" → "Ana". */
export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome;
}
