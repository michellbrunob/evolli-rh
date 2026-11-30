/**
 * T221 — Administração do Sistema (só o `master_tecnico`): o contrato de
 * `/v1/sistema/*`. Nenhuma resposta traz senha, chave ou valor de variável
 * de ambiente — só nomes e estados. A senha do SMTP só se escreve.
 */
import { ApiError } from "./colaboradoresClient";
import {
  clearCsrfToken,
  getCsrfToken,
  refreshCsrfToken,
  repetirSeTokenDesatualizado,
} from "./csrfClient";

export type SegurancaSmtp = "ssl" | "starttls" | "nenhuma";

export interface VariavelDeAmbiente {
  readonly nome: string;
  readonly presente: boolean;
}

export interface ConfiguracaoDaTela {
  readonly host: string | null;
  readonly porta: number | null;
  readonly seguranca: SegurancaSmtp | null;
  readonly usuario: string | null;
  readonly senhaDefinida: boolean;
  readonly senhaDefinidaEm: string | null;
  readonly remetenteNome: string | null;
  readonly remetenteEndereco: string | null;
  readonly urlDoSistema: string | null;
  readonly destinosPermitidos: readonly string[];
  readonly limite24h: number | null;
  readonly atualizadoEm: string;
}

export interface EstadoDoEmail {
  readonly origem: "tela" | "ambiente" | "nenhuma";
  readonly configurado: boolean;
  readonly faltas: readonly string[];
  readonly modoTeste: boolean;
  readonly limite24h: number;
  readonly usados24h: number;
  readonly pendentes: number;
  readonly falhas24h: number;
  readonly bloqueados24h: number;
  readonly chaveDeSegredos: boolean;
  readonly tela: ConfiguracaoDaTela | null;
  readonly ambiente: readonly VariavelDeAmbiente[];
}

export interface EntradaDoEmail {
  readonly host: string;
  readonly porta: number | null;
  readonly seguranca: SegurancaSmtp;
  readonly usuario: string;
  /** Vazia = mantém a gravada. */
  readonly senha: string;
  readonly removerSenha: boolean;
  readonly remetenteNome: string;
  readonly remetenteEndereco: string;
  readonly urlDoSistema: string;
  readonly destinosPermitidos: readonly string[];
  readonly limite24h: number | null;
}

export interface AndamentoDoTeste {
  readonly id: string;
  readonly situacao:
    | "pendente"
    | "enviando"
    | "enviado"
    | "falhou"
    | "bloqueado_teste"
    | "expirado";
  readonly tentativas: number;
  readonly ultimoErro: string | null;
  readonly enviadoEm: string | null;
}

export interface Integracao {
  readonly id: string;
  readonly nome: string;
  readonly descricao: string;
  readonly estado: "em_desenvolvimento";
}

export type EstadoDoServico =
  "ok" | "falha" | "configurado" | "nao_configurado" | "memoria" | "falso";

export interface Armazenamento {
  readonly modo: "r2" | "memoria";
  readonly estado: EstadoDoServico;
  readonly variaveis: readonly VariavelDeAmbiente[];
}

export interface Operacao {
  readonly versao: string;
  readonly ambiente: string;
  readonly iniciadaEm: string;
  readonly servicos: Readonly<
    Record<
      "api" | "banco" | "email" | "armazenamento" | "antivirus",
      EstadoDoServico
    >
  >;
}

export interface ContaInterna {
  readonly id: string;
  readonly nome: string | null;
  readonly email: string;
  readonly ativa: boolean;
  readonly ultimoAcesso: string | null;
}

export interface ServicoDoSistema {
  integracoes(): Promise<readonly Integracao[]>;
  email(): Promise<EstadoDoEmail>;
  salvarEmail(entrada: EntradaDoEmail): Promise<EstadoDoEmail>;
  testarEmail(destinatario: string): Promise<AndamentoDoTeste>;
  andamentoDoTeste(id: string): Promise<AndamentoDoTeste>;
  armazenamento(): Promise<Armazenamento>;
  operacao(): Promise<Operacao>;
  contasInternas(): Promise<readonly ContaInterna[]>;
}

async function pedir<T>(
  rota: string,
  metodo: "GET" | "POST" | "PUT",
  corpo?: unknown,
): Promise<T> {
  const escrita = metodo !== "GET";
  const enviar = async () =>
    fetch(`/v1/sistema${rota}`, {
      method: metodo,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(corpo !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(escrita
          ? { "x-csrf-token": getCsrfToken() ?? (await refreshCsrfToken()) }
          : {}),
      },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    });
  const res = escrita
    ? await repetirSeTokenDesatualizado(enviar)
    : await enviar();
  if (res.status === 401) clearCsrfToken();
  if (!res.ok) {
    const erro: unknown = await res.json().catch(() => ({}));
    throw new ApiError(res.status, "Erro na requisição.", erro);
  }
  return res.json() as Promise<T>;
}

export const servicoDoSistemaDoServidor: ServicoDoSistema = {
  integracoes: async () =>
    (await pedir<{ integracoes: Integracao[] }>("/integracoes", "GET"))
      .integracoes,
  email: () => pedir<EstadoDoEmail>("/email", "GET"),
  salvarEmail: (entrada) => pedir<EstadoDoEmail>("/email", "PUT", entrada),
  testarEmail: (destinatario) =>
    pedir<AndamentoDoTeste>("/email/teste", "POST", { destinatario }),
  andamentoDoTeste: (id) =>
    pedir<AndamentoDoTeste>(`/email/teste/${encodeURIComponent(id)}`, "GET"),
  armazenamento: () => pedir<Armazenamento>("/armazenamento", "GET"),
  operacao: () => pedir<Operacao>("/operacao", "GET"),
  contasInternas: async () =>
    (await pedir<{ contas: ContaInterna[] }>("/contas-internas", "GET")).contas,
};
