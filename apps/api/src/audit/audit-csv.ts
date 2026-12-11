import type { EventoDeAuditoriaConsultado } from "./audit.service";
import {
  rotuloDaAcao,
  rotuloDoPerfil,
  rotuloDoResultado,
} from "./audit-rotulos";

/**
 * T250 (A3) — CSV da trilha para planilha em português: BOM UTF-8 (acentos
 * certos no Excel), `;` como separador, data e hora no fuso de Brasília.
 * Campos que começam como fórmula (`=`, `+`, `-`, `@`) ganham apóstrofo:
 * o navegador e o nome de exibição vêm de fora e não podem virar fórmula.
 */
const CABECALHO = [
  "Data e hora",
  "Quem fez",
  "Perfil",
  "Empresa",
  "Ação",
  "Código da ação",
  "Recurso",
  "Registro",
  "Resultado",
  "IP",
  "Navegador",
  "Request id",
];

const FORMATO_DATA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function dataHora(data: Date): string {
  return FORMATO_DATA.format(data).replace(",", "");
}

function celula(valor: string | null | undefined): string {
  let texto = valor ?? "";
  if (/^[=+\-@\t\r]/.test(texto)) {
    texto = `'${texto}`;
  }
  if (/[;"\r\n]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

export function montarCsvAuditoria(
  eventos: readonly EventoDeAuditoriaConsultado[],
): string {
  const linhas = [CABECALHO.join(";")];
  for (const e of eventos) {
    linhas.push(
      [
        dataHora(e.occurredAt),
        e.actorNome ?? e.actorSystemId ?? "",
        rotuloDoPerfil(e.actorRole),
        e.empresaNome ?? "",
        rotuloDaAcao(e.action),
        e.action,
        e.resource,
        e.resourceId ?? "",
        rotuloDoResultado(e.result),
        e.ip ?? "",
        e.userAgent ?? "",
        e.requestId,
      ]
        .map(celula)
        .join(";"),
    );
  }
  return `\uFEFF${linhas.join("\r\n")}`;
}
