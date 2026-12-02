import { Injectable } from "@nestjs/common";
import {
  ArmazenamentoIndisponivel,
  type ArmazenamentoDeObjetos,
} from "./armazenamento-de-objetos";
import {
  assinarSigV4,
  codificarCaminho,
  hashSha256Hex,
} from "./assinatura-sigv4";

/**
 * T209 — Cloudflare R2 privado pela API compatível com S3 (ADR 0020), com a
 * assinatura SigV4 feita aqui (`assinatura-sigv4.ts`), sem SDK.
 *
 * Configuração só por variáveis de ambiente (arquivo local ignorado):
 * `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` e `R2_ENDPOINT`
 * (ou `R2_ACCOUNT_ID`, de onde o endpoint padrão é montado). Lidas a cada
 * operação; faltando alguma, a operação falha como indisponível. Nenhum
 * valor é registrado em log ou devolvido em erro.
 *
 * O bucket é privado: não existe URL pública. Quem lê a foto é a API, depois
 * de autorizar, e devolve os bytes ao navegador.
 */
export interface ConfiguracaoR2 {
  readonly endpoint: URL;
  readonly bucket: string;
  readonly chaveDeAcesso: string;
  readonly segredo: string;
  /** T221 — a região da assinatura (R2: "auto"). */
  readonly regiao: string;
}

const TEMPO_LIMITE_MS = 15_000;

/**
 * T221 — a configuração salva em Administração do Sistema › Armazenamento.
 * Tem precedência sobre as variáveis de ambiente e vale sem reiniciar: o
 * serviço da Administração a define ao subir, ao salvar e periodicamente
 * (para as demais instâncias). `null` = valem as variáveis.
 */
let configuracaoDaTela: ConfiguracaoR2 | null = null;

export function definirConfiguracaoR2DaTela(cfg: ConfiguracaoR2 | null): void {
  configuracaoDaTela = cfg;
}

/** De onde vem a configuração em uso agora. */
export function origemDaConfiguracaoR2(): "tela" | "ambiente" {
  return configuracaoDaTela ? "tela" : "ambiente";
}

/** Monta a configuração a partir dos campos (endpoint https obrigatório). */
export function montarConfiguracaoR2(campos: {
  endpoint: string | null | undefined;
  bucket: string | null | undefined;
  chaveDeAcesso: string | null | undefined;
  segredo: string | null | undefined;
  regiao?: string | null | undefined;
}): ConfiguracaoR2 | null {
  const { endpoint: e, bucket, chaveDeAcesso, segredo } = campos;
  if (!e || !bucket || !chaveDeAcesso || !segredo) return null;
  let endpoint: URL;
  try {
    endpoint = new URL(e);
  } catch {
    return null;
  }
  if (endpoint.protocol !== "https:") return null;
  return {
    endpoint,
    bucket,
    chaveDeAcesso,
    segredo,
    regiao: campos.regiao?.trim() || "auto",
  };
}

function configuracao(): ConfiguracaoR2 {
  if (configuracaoDaTela) return configuracaoDaTela;
  const chaveDeAcesso = process.env.R2_ACCESS_KEY_ID?.trim();
  const segredo = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  const conta = process.env.R2_ACCOUNT_ID?.trim();
  const endpointBruto =
    process.env.R2_ENDPOINT?.trim() ||
    (conta ? `https://${conta}.r2.cloudflarestorage.com` : "");
  if (!chaveDeAcesso || !segredo || !bucket || !endpointBruto) {
    throw new ArmazenamentoIndisponivel("armazenamento_nao_configurado");
  }
  let endpoint: URL;
  try {
    endpoint = new URL(endpointBruto);
  } catch {
    throw new ArmazenamentoIndisponivel("armazenamento_nao_configurado");
  }
  if (endpoint.protocol !== "https:") {
    throw new ArmazenamentoIndisponivel("armazenamento_nao_configurado");
  }
  return { endpoint, bucket, chaveDeAcesso, segredo, regiao: "auto" };
}

/**
 * T221 — "Testar conexão": um HeadBucket assinado (inofensivo, não lê nem
 * grava objeto). Devolve só se respondeu e o código HTTP — nunca o corpo,
 * cabeçalhos ou a configuração.
 */
export async function testarConexaoR2(
  cfg: ConfiguracaoR2,
): Promise<{ ok: boolean; codigo: string }> {
  const caminho = codificarCaminho(`/${cfg.bucket}`);
  const hashDoCorpo = hashSha256Hex(Buffer.alloc(0));
  const cabecalhos: Record<string, string> = {
    host: cfg.endpoint.host,
    "x-amz-content-sha256": hashDoCorpo,
    "x-amz-date": agoraAmz(),
  };
  const autorizacao = assinarSigV4({
    metodo: "HEAD",
    caminho,
    cabecalhos,
    hashDoCorpo,
    regiao: cfg.regiao,
    servico: "s3",
    chaveDeAcesso: cfg.chaveDeAcesso,
    segredo: cfg.segredo,
  });
  try {
    const r = await fetch(new URL(caminho, cfg.endpoint), {
      method: "HEAD",
      headers: { ...cabecalhos, authorization: autorizacao },
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    return { ok: r.ok, codigo: `HTTP_${r.status}` };
  } catch {
    return { ok: false, codigo: "SEM_RESPOSTA" };
  }
}

function agoraAmz(): string {
  return new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

@Injectable()
export class ArmazenamentoR2 implements ArmazenamentoDeObjetos {
  private async pedir(
    metodo: "GET" | "PUT" | "DELETE",
    chave: string,
    corpo?: Buffer,
    tipo?: string,
    faixa?: string,
  ): Promise<Response> {
    const cfg = configuracao();
    const caminho = codificarCaminho(`/${cfg.bucket}/${chave}`);
    const hashDoCorpo = hashSha256Hex(corpo ?? Buffer.alloc(0));
    const cabecalhos: Record<string, string> = {
      host: cfg.endpoint.host,
      "x-amz-content-sha256": hashDoCorpo,
      "x-amz-date": agoraAmz(),
    };
    const autorizacao = assinarSigV4({
      metodo,
      caminho,
      cabecalhos,
      hashDoCorpo,
      regiao: cfg.regiao,
      servico: "s3",
      chaveDeAcesso: cfg.chaveDeAcesso,
      segredo: cfg.segredo,
    });
    try {
      return await fetch(new URL(caminho, cfg.endpoint), {
        method: metodo,
        headers: {
          ...cabecalhos,
          authorization: autorizacao,
          ...(tipo ? { "content-type": tipo } : {}),
          // T225 — a faixa vai fora da assinatura (cabeçalho não assinado).
          ...(faixa ? { range: faixa } : {}),
        },
        ...(corpo ? { body: corpo } : {}),
        signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      });
    } catch {
      // Rede, tempo esgotado: nada do pedido (nem da configuração) vaza.
      throw new ArmazenamentoIndisponivel();
    }
  }

  async gravar(chave: string, corpo: Buffer, tipo: string): Promise<void> {
    const r = await this.pedir("PUT", chave, corpo, tipo);
    await r.arrayBuffer().catch(() => undefined);
    if (!r.ok) throw new ArmazenamentoIndisponivel();
  }

  async ler(chave: string): Promise<Buffer | null> {
    const r = await this.pedir("GET", chave);
    if (r.status === 404) {
      await r.arrayBuffer().catch(() => undefined);
      return null;
    }
    if (!r.ok) {
      await r.arrayBuffer().catch(() => undefined);
      throw new ArmazenamentoIndisponivel();
    }
    return Buffer.from(await r.arrayBuffer());
  }

  /** T225 — só a faixa pedida (`Range: bytes=a-b`), sem baixar o resto. */
  async lerFaixa(
    chave: string,
    inicio: number,
    fim: number,
  ): Promise<Buffer | null> {
    const r = await this.pedir(
      "GET",
      chave,
      undefined,
      undefined,
      `bytes=${inicio}-${fim}`,
    );
    if (r.status === 404) {
      await r.arrayBuffer().catch(() => undefined);
      return null;
    }
    if (!r.ok) {
      await r.arrayBuffer().catch(() => undefined);
      throw new ArmazenamentoIndisponivel();
    }
    const bytes = Buffer.from(await r.arrayBuffer());
    // Servidor que ignora a faixa (200 com tudo): corta aqui.
    return r.status === 206 ? bytes : bytes.subarray(inicio, fim + 1);
  }

  async apagar(chave: string): Promise<void> {
    const r = await this.pedir("DELETE", chave);
    await r.arrayBuffer().catch(() => undefined);
    if (!r.ok && r.status !== 404) throw new ArmazenamentoIndisponivel();
  }
}
