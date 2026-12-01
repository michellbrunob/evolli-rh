import { Injectable } from "@nestjs/common";
import { createTransport } from "nodemailer";
import type { ConfiguracaoSmtp } from "./configuracao-email.service";

/**
 * T221 — o transporte do e-mail. O padrão fala SMTP (nodemailer); os testes
 * trocam este provedor por um transporte falso (`TransporteFalso`) — nenhum
 * teste envia e-mail de verdade.
 */
export const TRANSPORTE_DE_EMAIL = Symbol("TRANSPORTE_DE_EMAIL");

export interface MensagemDeEmail {
  para: string;
  assunto: string;
  html: string;
  texto: string;
}

export interface TransporteDeEmail {
  /** Resolve quando o servidor aceitou; rejeita com o erro do SMTP. */
  enviar(smtp: ConfiguracaoSmtp, m: MensagemDeEmail): Promise<void>;
}

@Injectable()
export class TransporteSmtp implements TransporteDeEmail {
  async enviar(smtp: ConfiguracaoSmtp, m: MensagemDeEmail): Promise<void> {
    const t = createTransport({
      host: smtp.host,
      port: smtp.porta,
      secure: smtp.seguranca === "ssl",
      requireTLS: smtp.seguranca === "starttls",
      ignoreTLS: smtp.seguranca === "nenhuma",
      auth:
        smtp.usuario && smtp.senha
          ? { user: smtp.usuario, pass: smtp.senha }
          : undefined,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
      // Nunca loga a conversa SMTP (teria endereços e credenciais).
      logger: false,
      debug: false,
    });
    try {
      await t.sendMail({
        from: smtp.remetenteNome
          ? { name: smtp.remetenteNome, address: smtp.remetenteEndereco }
          : smtp.remetenteEndereco,
        to: m.para,
        subject: m.assunto,
        html: m.html,
        text: m.texto,
      });
    } finally {
      t.close();
    }
  }
}

/** Transporte dos testes: guarda as mensagens; pode falhar sob comando. */
export class TransporteFalso implements TransporteDeEmail {
  readonly enviadas: (MensagemDeEmail & { host: string })[] = [];
  falharCom: string | null = null;

  async enviar(smtp: ConfiguracaoSmtp, m: MensagemDeEmail): Promise<void> {
    if (this.falharCom) {
      throw Object.assign(new Error("falha simulada"), {
        code: this.falharCom,
      });
    }
    this.enviadas.push({ ...m, host: smtp.host });
  }
}
