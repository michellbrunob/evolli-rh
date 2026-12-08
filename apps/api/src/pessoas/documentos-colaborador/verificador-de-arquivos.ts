import { Socket } from "node:net";

/**
 * T213 — verificação antivírus dos documentos do colaborador (ADR 0021).
 *
 * Uma porta pequena: `verificar(bytes)` responde `aprovado` ou `reprovado`,
 * ou LANÇA `VerificacaoIndisponivel` — e então o arquivo continua bloqueado
 * (quarentena fail-closed). Em produção, o ClamAV do servidor (`clamd`, pelo
 * protocolo `INSTREAM`); nos testes, o verificador falso. O arquivo nunca vai
 * a serviço de terceiros.
 */
export const VERIFICADOR_DE_ARQUIVOS = Symbol("VERIFICADOR_DE_ARQUIVOS");

export type ResultadoDaVerificacao = "aprovado" | "reprovado";

export interface VerificadorDeArquivos {
  verificar(bytes: Buffer): Promise<ResultadoDaVerificacao>;
}

/** O antivírus não respondeu, falhou ou não está configurado. */
export class VerificacaoIndisponivel extends Error {
  constructor(motivo = "verificacao_indisponivel") {
    super(motivo);
    this.name = "VerificacaoIndisponivel";
  }
}

/**
 * T237 — sem antivírus em uso (não configurado no ambiente ou desligado pelo
 * master na Administração do Sistema): o arquivo passa sem verificação e
 * abre normalmente (decisão da proprietária e da diretoria, 08/12/2026; o
 * antivírus real é implementação futura). Antivírus configurado e fora do
 * ar continua recusando.
 */
export function semAntivirusEmUso(erro: unknown): boolean {
  return (
    erro instanceof VerificacaoIndisponivel &&
    (erro.message === "verificacao_nao_configurada" ||
      erro.message === "verificacao_desabilitada")
  );
}

/**
 * Assinatura de teste padrão dos antivírus (arquivo EICAR), montada em
 * partes para este código-fonte não ser ele mesmo marcado como ameaça.
 */
export const ASSINATURA_DE_TESTE_ANTIVIRUS = [
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$",
  "EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
].join("");

/** Tamanho de cada bloco enviado ao clamd. */
const BLOCO = 64 * 1024;

export interface ConfiguracaoDoClamav {
  readonly host: string;
  readonly porta: number;
  readonly tempoLimiteMs: number;
}

/** Cliente mínimo do `clamd` (TCP, `zINSTREAM`), sem dependência nova. */
export class VerificadorClamav implements VerificadorDeArquivos {
  constructor(private readonly config: ConfiguracaoDoClamav) {}

  verificar(bytes: Buffer): Promise<ResultadoDaVerificacao> {
    return new Promise((resolve, reject) => {
      const socket = new Socket();
      let resposta = "";
      let terminado = false;
      const terminar = (
        erro: Error | null,
        resultado?: ResultadoDaVerificacao,
      ) => {
        if (terminado) return;
        terminado = true;
        clearTimeout(relogio);
        socket.destroy();
        if (erro) reject(erro);
        else resolve(resultado!);
      };
      const relogio = setTimeout(
        () =>
          terminar(new VerificacaoIndisponivel("verificacao_tempo_esgotado")),
        this.config.tempoLimiteMs,
      );
      socket.on("error", () => terminar(new VerificacaoIndisponivel()));
      socket.on("data", (parte) => {
        resposta += parte.toString("utf8");
        if (resposta.includes("\0")) interpretar();
      });
      socket.on("end", () => interpretar());
      socket.on("close", () => interpretar());

      const interpretar = () => {
        if (terminado) return;
        const texto = resposta.replace(/\0[\s\S]*$/, "").trim();
        if (/: OK$/.test(texto)) return terminar(null, "aprovado");
        if (/ FOUND$/.test(texto)) return terminar(null, "reprovado");
        terminar(new VerificacaoIndisponivel("verificacao_resposta_invalida"));
      };

      socket.connect(this.config.porta, this.config.host, () => {
        socket.write("zINSTREAM\0");
        for (let i = 0; i < bytes.length; i += BLOCO) {
          const bloco = bytes.subarray(i, i + BLOCO);
          const tamanho = Buffer.alloc(4);
          tamanho.writeUInt32BE(bloco.length, 0);
          socket.write(tamanho);
          socket.write(bloco);
        }
        socket.write(Buffer.alloc(4));
      });
    });
  }
}

/** Sem antivírus configurado: nada é aprovado (fail-closed). */
export class VerificadorIndisponivel implements VerificadorDeArquivos {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async verificar(_bytes: Buffer): Promise<ResultadoDaVerificacao> {
    throw new VerificacaoIndisponivel("verificacao_nao_configurada");
  }
}

/**
 * Para os testes e para a prévia local: reprova a assinatura de teste
 * padrão e aprova o resto; `falhar` simula o antivírus fora do ar.
 */
export class VerificadorFalso implements VerificadorDeArquivos {
  falhar = false;
  /** T237 — simula o ambiente sem antivírus configurado. */
  naoConfigurado = false;
  readonly verificados: Buffer[] = [];

  async verificar(bytes: Buffer): Promise<ResultadoDaVerificacao> {
    if (this.naoConfigurado) {
      throw new VerificacaoIndisponivel("verificacao_nao_configurada");
    }
    if (this.falhar) throw new VerificacaoIndisponivel();
    this.verificados.push(Buffer.from(bytes));
    return bytes.includes(Buffer.from(ASSINATURA_DE_TESTE_ANTIVIRUS))
      ? "reprovado"
      : "aprovado";
  }
}

const TEMPO_LIMITE_PADRAO_MS = 30_000;

/**
 * Padrão: o ClamAV em `CLAMAV_HOST`:`CLAMAV_PORT`; sem os dois, o
 * verificador indisponível (os arquivos ficam em verificação).
 * `EVOLLI_DOCUMENTOS_VERIFICADOR=falso` usa o falso — recusado em produção;
 * qualquer outro valor também é recusado, para nunca aprovar por engano.
 */
export function escolherVerificadorDeArquivos(
  ambiente: Readonly<Record<string, string | undefined>> = process.env,
): VerificadorDeArquivos {
  const modo = ambiente.EVOLLI_DOCUMENTOS_VERIFICADOR?.trim() ?? "";
  if (modo !== "") {
    if (modo !== "falso") {
      throw new Error("EVOLLI_DOCUMENTOS_VERIFICADOR: valor desconhecido.");
    }
    // Só em desenvolvimento (o padrão da configuração) e testes; produção ou
    // qualquer outro valor é recusado.
    const ambienteDoProcesso = ambiente.NODE_ENV?.trim() || "development";
    if (ambienteDoProcesso !== "development" && ambienteDoProcesso !== "test") {
      throw new Error(
        "EVOLLI_DOCUMENTOS_VERIFICADOR=falso não é permitido em produção.",
      );
    }
    return new VerificadorFalso();
  }
  const host = ambiente.CLAMAV_HOST?.trim() ?? "";
  const portaBruta = ambiente.CLAMAV_PORT?.trim() ?? "";
  if (host === "" || portaBruta === "") return new VerificadorIndisponivel();
  const porta = Number(portaBruta);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    throw new Error("CLAMAV_PORT inválida.");
  }
  return new VerificadorClamav({
    host,
    porta,
    tempoLimiteMs: TEMPO_LIMITE_PADRAO_MS,
  });
}

/**
 * T221 — Administração do Sistema › Antivírus: a configuração salva na tela
 * (vale sobre o ambiente e sem reiniciar). `null` = sem nada salvo: vale o
 * verificador escolhido pelo ambiente, como sempre.
 */
export interface ConfiguracaoDoAntivirusDaTela extends ConfiguracaoDoClamav {
  readonly habilitado: boolean;
}

let antivirusDaTela: ConfiguracaoDoAntivirusDaTela | null = null;

export function definirAntivirusDaTela(
  cfg: ConfiguracaoDoAntivirusDaTela | null,
): void {
  antivirusDaTela = cfg;
}

export function antivirusDaTelaEmUso(): ConfiguracaoDoAntivirusDaTela | null {
  return antivirusDaTela;
}

/**
 * O verificador em uso: com a tela desligada, nada é verificado (o documento
 * fica "em verificação" — não verificado — como já acontece quando o
 * antivírus não responde); com ela ligada, o ClamAV dela; sem tela, o do
 * ambiente. Decide a cada arquivo, então a mudança vale sem reiniciar.
 */
export class VerificadorComConfiguracaoDaTela implements VerificadorDeArquivos {
  constructor(
    private readonly doAmbiente: VerificadorDeArquivos,
    private readonly clamav: (
      cfg: ConfiguracaoDoClamav,
    ) => VerificadorDeArquivos = (cfg) => new VerificadorClamav(cfg),
  ) {}

  verificar(bytes: Buffer): Promise<ResultadoDaVerificacao> {
    const t = antivirusDaTela;
    if (!t) return this.doAmbiente.verificar(bytes);
    if (!t.habilitado) {
      return Promise.reject(
        new VerificacaoIndisponivel("verificacao_desabilitada"),
      );
    }
    return this.clamav(t).verificar(bytes);
  }
}

/** T221 — "Testar conexão": PING ao clamd (só quando pedido). */
export function pingClamav(
  cfg: ConfiguracaoDoClamav,
): Promise<{ ok: boolean; codigo: string }> {
  return new Promise((resolve) => {
    const socket = new Socket();
    let resposta = "";
    let feito = false;
    const fim = (ok: boolean, codigo: string) => {
      if (feito) return;
      feito = true;
      clearTimeout(relogio);
      socket.destroy();
      resolve({ ok, codigo });
    };
    const relogio = setTimeout(
      () => fim(false, "TEMPO_ESGOTADO"),
      cfg.tempoLimiteMs,
    );
    socket.on("error", () => fim(false, "SEM_RESPOSTA"));
    socket.on("data", (p) => {
      resposta += p.toString("utf8");
      if (resposta.includes("PONG")) fim(true, "PONG");
    });
    socket.on("close", () =>
      fim(
        resposta.includes("PONG"),
        resposta.includes("PONG") ? "PONG" : "RESPOSTA_INVALIDA",
      ),
    );
    socket.connect(cfg.porta, cfg.host, () => socket.write("zPING\0"));
  });
}
