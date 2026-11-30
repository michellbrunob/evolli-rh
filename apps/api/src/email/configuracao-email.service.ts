import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { CifraDeSegredos } from "./cifra-de-segredos";
import {
  LIMITE_24H_PADRAO,
  lerListaPermitida,
  segurancaPadrao,
  SEGURANCAS,
  type SegurancaSmtp,
} from "./regras-email";

/**
 * T221 — D2: a configuração do e-mail que vale agora. Precedência: a
 * configuração feita na Administração do Sistema (quando o servidor está
 * preenchido nela); sem ela, as variáveis de ambiente. Nunca as duas
 * misturadas — a origem é uma só, e a tela diz qual.
 *
 * A senha decifrada só existe aqui, em memória, para o transporte: nunca
 * vai para log, auditoria ou resposta.
 */

export const ID_DA_CONFIGURACAO = "sistema";

export interface ConfiguracaoSmtp {
  host: string;
  porta: number;
  seguranca: SegurancaSmtp;
  usuario: string | null;
  senha: string | null;
  remetenteNome: string | null;
  remetenteEndereco: string;
}

export interface ConfiguracaoEfetiva {
  origem: "tela" | "ambiente" | "nenhuma";
  /** Pronta para enviar (nada obrigatório faltando). */
  configurado: boolean;
  /** O que falta, por nome (do campo da tela ou da variável). */
  faltas: string[];
  smtp: ConfiguracaoSmtp | null;
  urlDoSistema: string | null;
  destinosPermitidos: string[];
  limite24h: number;
  /** D3: fora da produção só a lista permitida recebe. */
  modoTeste: boolean;
}

type Ambiente = Readonly<Record<string, string | undefined>>;

function inteiroPositivo(v: string | undefined): number | null {
  if (!v || !/^\d+$/.test(v.trim())) return null;
  const n = Number(v.trim());
  return n > 0 ? n : null;
}

/** A configuração pelas variáveis de ambiente (pura, para teste). */
export function configuracaoDoAmbiente(
  ambiente: Ambiente,
): Omit<ConfiguracaoEfetiva, "modoTeste"> {
  const host = ambiente.SMTP_HOST?.trim() || null;
  const porta = inteiroPositivo(ambiente.SMTP_PORT) ?? 587;
  const remetente = ambiente.EMAIL_REMETENTE?.trim() || null;
  const url = ambiente.EMAIL_URL_DO_SISTEMA?.trim() || null;
  const faltas = [
    ...(host ? [] : ["SMTP_HOST"]),
    ...(remetente ? [] : ["EMAIL_REMETENTE"]),
    ...(url ? [] : ["EMAIL_URL_DO_SISTEMA"]),
  ];
  return {
    origem: host ? "ambiente" : "nenhuma",
    configurado: faltas.length === 0,
    faltas,
    smtp:
      host && remetente
        ? {
            host,
            porta,
            seguranca: segurancaPadrao(porta),
            usuario: ambiente.SMTP_USUARIO?.trim() || null,
            senha: ambiente.SMTP_SENHA || null,
            remetenteNome: null,
            remetenteEndereco: remetente,
          }
        : null,
    urlDoSistema: url,
    destinosPermitidos: lerListaPermitida(ambiente.EMAIL_DESTINOS_PERMITIDOS),
    limite24h: inteiroPositivo(ambiente.EMAIL_LIMITE_24H) ?? LIMITE_24H_PADRAO,
  };
}

export interface LinhaDaConfiguracao {
  host: string | null;
  porta: number | null;
  seguranca: string | null;
  usuario: string | null;
  senhaCifrada: string | null;
  remetenteNome: string | null;
  remetenteEndereco: string | null;
  urlDoSistema: string | null;
  destinosPermitidos: string[];
  limite24h: number | null;
}

/** A configuração pela tela (pura, para teste). `null` = não há. */
export function configuracaoDaTela(
  linha: LinhaDaConfiguracao | null,
  cifra: CifraDeSegredos,
): Omit<ConfiguracaoEfetiva, "modoTeste"> | null {
  if (!linha?.host) return null;
  const porta = linha.porta ?? 587;
  const senha = linha.senhaCifrada ? cifra.decifrar(linha.senhaCifrada) : null;
  const faltas = [
    ...(linha.remetenteEndereco ? [] : ["remetenteEndereco"]),
    ...(linha.urlDoSistema ? [] : ["urlDoSistema"]),
    // A senha foi gravada mas não se decifra (chave ausente ou trocada).
    ...(linha.senhaCifrada && senha === null ? ["EVOLLI_CHAVE_SEGREDOS"] : []),
  ];
  const seguranca = SEGURANCAS.includes(linha.seguranca as SegurancaSmtp)
    ? (linha.seguranca as SegurancaSmtp)
    : segurancaPadrao(porta);
  return {
    origem: "tela",
    configurado: faltas.length === 0,
    faltas,
    smtp: linha.remetenteEndereco
      ? {
          host: linha.host,
          porta,
          seguranca,
          usuario: linha.usuario,
          senha,
          remetenteNome: linha.remetenteNome,
          remetenteEndereco: linha.remetenteEndereco,
        }
      : null,
    urlDoSistema: linha.urlDoSistema,
    destinosPermitidos: linha.destinosPermitidos,
    limite24h: linha.limite24h ?? LIMITE_24H_PADRAO,
  };
}

@Injectable()
export class ConfiguracaoEmailService {
  readonly cifra: CifraDeSegredos;

  constructor(private readonly prisma: PrismaService) {
    this.cifra = new CifraDeSegredos(process.env);
  }

  modoTeste(): boolean {
    return process.env.NODE_ENV !== "production";
  }

  async linha() {
    return this.prisma.configuracaoEmail.findUnique({
      where: { id: ID_DA_CONFIGURACAO },
    });
  }

  async efetiva(): Promise<ConfiguracaoEfetiva> {
    const daTela = configuracaoDaTela(await this.linha(), this.cifra);
    const base = daTela ?? configuracaoDoAmbiente(process.env);
    return { ...base, modoTeste: this.modoTeste() };
  }
}
