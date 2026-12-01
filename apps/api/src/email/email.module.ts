import { Global, Module } from "@nestjs/common";
import { ConfiguracaoEmailService } from "./configuracao-email.service";
import { FilaDeEmail } from "./fila-de-email.service";
import { NotificadorDeSenhaPorEmail } from "./notificador-de-senha";
import { TRANSPORTE_DE_EMAIL, TransporteSmtp } from "./transporte-email";

/**
 * T221 — o núcleo do e-mail (configuração, fila e transporte). Global: os
 * módulos que avisam (senha, pesquisas, PDI, escala) só injetam a fila.
 */
@Global()
@Module({
  providers: [
    ConfiguracaoEmailService,
    FilaDeEmail,
    NotificadorDeSenhaPorEmail,
    { provide: TRANSPORTE_DE_EMAIL, useClass: TransporteSmtp },
  ],
  exports: [ConfiguracaoEmailService, FilaDeEmail, NotificadorDeSenhaPorEmail],
})
export class EmailModule {}
