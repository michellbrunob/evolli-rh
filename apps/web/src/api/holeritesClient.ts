/**
 * T258 (entrega 7) — cliente dos holerites da folha do mês.
 *
 *   GET   /v1/folha/:folhaId/holerites                     a situação por pessoa
 *   GET   /v1/folha/:folhaId/holerites/cadastro            nome, CPF e matrícula
 *   POST  /v1/folha/:folhaId/holerites/envios              começa um envio
 *   POST  /v1/folha/:folhaId/holerites/envios/:e/itens/:id um PDF já separado
 *   POST  /v1/folha/:folhaId/holerites/{situacao,publicar,retirar,lembrar}
 *   POST  /v1/folha/:folhaId/holerites/:id/ligar
 *   GET   /v1/folha/:folhaId/holerites/:id/arquivo         o PDF
 *
 * O PDF da contabilidade é lido e separado no navegador; só o holerite de
 * cada pessoa sobe. O CPF do cadastro fica na memória da tela e nunca volta
 * ao servidor inteiro.
 */
import {
  clearCsrfToken,
  descartarTokenSeDesatualizado,
  repetirSeTokenDesatualizado,
  tokenCsrfParaGravacao,
} from "./csrfClient";
import { ErroDaFolha, pedir } from "./folhaClient";

export type TipoDeHolerite =
  | "mensal"
  | "adiantamento"
  | "decimo_primeira"
  | "decimo_segunda"
  | "ferias"
  | "plr";

export type SituacaoDoHolerite =
  | "em_conferencia"
  | "conferido"
  | "no_portal"
  | "retirado"
  | "substituido"
  | "descartado";

export type MotivoSemDono =
  | "listagem"
  | "sem_texto"
  | "cpf_repetido_no_cadastro"
  | "cpf_fora_da_empresa"
  | "matricula_em_conflito"
  | "sem_cpf"
  | "varias_pessoas_na_pagina";

export type AvisoDaLeitura =
  | "outra_competencia"
  | "outro_cnpj"
  | "outra_filial"
  | "outro_tipo"
  | "continuacao_provavel"
  | "recorte_da_pagina"
  | "identificado_pelo_nome"
  | "identificado_pela_matricula"
  | "pessoa_em_dois_grupos"
  | "pagina_juntada"
  | "totais_ilegiveis";

export interface LeituraDoHolerite {
  readonly via: "cpf" | "matricula" | "nome" | "rh" | null;
  readonly motivoSemDono: MotivoSemDono | null;
  readonly avisos: readonly AvisoDaLeitura[];
  readonly competencia: string | null;
  readonly tipoLido: TipoDeHolerite | null;
  readonly proventos: number | null;
  readonly descontos: number | null;
  readonly liquido: number | null;
  readonly cpfMascarado: string | null;
  readonly sugestoes: readonly string[];
}

export interface Holerite {
  readonly id: string;
  readonly colaboradorId: string | null;
  readonly tipo: TipoDeHolerite;
  readonly origem: "contabilidade" | "individual";
  readonly situacao: SituacaoDoHolerite;
  readonly versao: number | null;
  readonly arquivoOrigem: string;
  readonly paginas: readonly number[];
  readonly leitura: LeituraDoHolerite;
  readonly diferenca: boolean;
  readonly conferidoComDiferenca: boolean;
  readonly conferidoEm: string | null;
  readonly publicadoEm: string | null;
  readonly pedirConfirmacao: boolean;
  readonly vistoEm: string | null;
  readonly confirmadoEm: string | null;
  readonly encerradoEm: string | null;
  readonly motivo: string | null;
  readonly enviadoEm: string;
}

export type AcessoAoPortal =
  | "no_portal"
  | "outra_conta"
  | "sem_email"
  | "convidado"
  | "expirado"
  | "nao_convidado"
  | "indisponivel";

export interface PessoaDosHolerites {
  readonly colaboradorId: string;
  readonly nome: string;
  readonly matricula: string | null;
  readonly folhaPessoaId: string | null;
  readonly tipoVinculo: string | null;
  readonly recebe: boolean;
  readonly proventos: number | null;
  readonly descontos: number | null;
  readonly liquido: number | null;
  readonly portal: AcessoAoPortal;
}

export interface HoleritesDaFolha {
  readonly competencia: string;
  readonly permissoes: { readonly operar: boolean };
  readonly pessoas: readonly PessoaDosHolerites[];
  readonly holerites: readonly Holerite[];
  readonly pelaFicha: readonly {
    readonly colaboradorId: string;
    readonly tipo: TipoDeHolerite;
    readonly em: string;
  }[];
  readonly envios: readonly {
    readonly id: string;
    readonly em: string;
    readonly tipo: TipoDeHolerite;
    readonly origem: string;
    readonly paginas: number;
    readonly arquivos: readonly {
      readonly nome: string;
      readonly impressao: string;
    }[];
  }[];
}

export interface CadastroParaLeitura {
  readonly competencia: string;
  readonly cnpj: string | null;
  readonly pessoas: readonly {
    readonly colaboradorId: string;
    readonly nome: string;
    readonly cpf: string | null;
    readonly matriculas: readonly string[];
    readonly naFolha: boolean;
  }[];
}

export interface EnvioDeHolerites {
  readonly tipo: TipoDeHolerite;
  readonly origem: "contabilidade" | "individual";
  readonly arquivos: readonly {
    readonly nome: string;
    readonly paginas: number;
    readonly tamanho: number;
    readonly impressao: string;
  }[];
}

export interface ItemDoEnvio {
  readonly colaboradorId: string | null;
  readonly paginas: readonly number[];
  readonly arquivo: string;
  readonly leitura: LeituraDoHolerite;
  /** Páginas juntadas: os holerites que este substitui. */
  readonly troca?: readonly string[];
}

export interface ResultadoDaPublicacao {
  readonly publicados: readonly string[];
  readonly falhas: readonly string[];
  readonly avisados: number;
  readonly convidados: number;
  readonly semAviso: number;
}

const h = (folhaId: string) =>
  `/folha/${encodeURIComponent(folhaId)}/holerites`;

/** O PDF de uma pessoa, em bytes; o id do navegador permite repetir. */
async function enviarItem(
  folhaId: string,
  envioId: string,
  holeriteId: string,
  bytes: Uint8Array,
  item: ItemDoEnvio,
): Promise<{ holeriteId: string }> {
  const res = await repetirSeTokenDesatualizado(async () =>
    fetch(
      `/v1${h(folhaId)}/envios/${encodeURIComponent(envioId)}/itens/${encodeURIComponent(holeriteId)}`,
      {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/octet-stream",
          "x-evolli-holerite": encodeURIComponent(JSON.stringify(item)),
          "x-csrf-token": await tokenCsrfParaGravacao(),
        },
        body: bytes as BufferSource,
      },
    ),
  );
  if (res.status === 401) clearCsrfToken();
  await descartarTokenSeDesatualizado(res);
  if (!res.ok)
    throw new ErroDaFolha(res.status, await res.json().catch(() => ({})));
  return (await res.json()) as { holeriteId: string };
}

async function lerArquivo(
  folhaId: string,
  holeriteId: string,
): Promise<Uint8Array> {
  const res = await fetch(
    `/v1${h(folhaId)}/${encodeURIComponent(holeriteId)}/arquivo`,
    { credentials: "same-origin", cache: "no-store" },
  );
  if (res.status === 401) clearCsrfToken();
  if (!res.ok)
    throw new ErroDaFolha(res.status, await res.json().catch(() => ({})));
  return new Uint8Array(await res.arrayBuffer());
}

export const holeritesClient = {
  lista: (folhaId: string) => pedir<HoleritesDaFolha>(h(folhaId)),
  cadastro: (folhaId: string) =>
    pedir<CadastroParaLeitura>(`${h(folhaId)}/cadastro`),
  iniciarEnvio: (folhaId: string, envio: EnvioDeHolerites) =>
    pedir<{ envioId: string }>(`${h(folhaId)}/envios`, "POST", envio),
  enviarItem,
  arquivo: lerArquivo,
  mudarSituacao: (
    folhaId: string,
    corpo: {
      readonly ids: readonly string[];
      readonly acao: "conferir" | "desconferir" | "descartar";
      readonly comDiferenca?: boolean;
      readonly motivo?: string;
    },
  ) =>
    pedir<{ alterados: number; comDiferenca: string[] }>(
      `${h(folhaId)}/situacao`,
      "POST",
      corpo,
    ),
  ligar: (
    folhaId: string,
    holeriteId: string,
    corpo: {
      readonly colaboradorId: string;
      readonly substituirAtual?: boolean;
    },
  ) =>
    pedir<{ ligado: true }>(
      `${h(folhaId)}/${encodeURIComponent(holeriteId)}/ligar`,
      "POST",
      corpo,
    ),
  publicar: (
    folhaId: string,
    corpo: {
      readonly ids: readonly string[];
      readonly avisar: boolean;
      readonly convidar: boolean;
      readonly pedirConfirmacao: boolean;
      readonly motivo?: string;
    },
  ) => pedir<ResultadoDaPublicacao>(`${h(folhaId)}/publicar`, "POST", corpo),
  retirar: (folhaId: string, ids: readonly string[], motivo: string) =>
    pedir<{ retirados: number }>(`${h(folhaId)}/retirar`, "POST", {
      ids,
      motivo,
    }),
  lembrar: (folhaId: string, tipo: TipoDeHolerite) =>
    pedir<{ lembrados: number; semAcesso: number }>(
      `${h(folhaId)}/lembrar`,
      "POST",
      { tipo },
    ),
};

export type ClienteDosHolerites = typeof holeritesClient;
