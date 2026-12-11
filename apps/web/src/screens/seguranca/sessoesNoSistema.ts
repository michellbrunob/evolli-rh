/**
 * T253 — textos da tela Sessões no sistema: o navegador resumido ("Chrome no
 * Windows") e o tempo sem atividade ("há 12 min"). O texto completo do
 * navegador continua no `title` da célula.
 */

const NAVEGADORES: ReadonlyArray<readonly [RegExp, string]> = [
  // A ordem importa: Edge e Opera também dizem "Chrome"; Chrome diz "Safari".
  [/\bEdg(?:e|A|iOS)?\//, "Edge"],
  [/\bOPR\/|\bOpera\b/, "Opera"],
  [/\bFirefox\/|\bFxiOS\//, "Firefox"],
  [/\bChrome\/|\bCriOS\//, "Chrome"],
  [/\bVersion\/[\d.]+.*\bSafari\//, "Safari"],
];

const SISTEMAS: ReadonlyArray<readonly [RegExp, string]> = [
  // Android antes de Linux; iPhone/iPad antes de "Mac OS X".
  [/\bAndroid\b/, "Android"],
  [/\biPhone\b|\biPad\b|\biPod\b/, "iOS"],
  [/\bWindows NT\b|\bWindows\b/, "Windows"],
  [/\bMac OS X\b|\bMacintosh\b/, "macOS"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bLinux\b/, "Linux"],
];

function primeiro(
  texto: string,
  lista: ReadonlyArray<readonly [RegExp, string]>,
): string | null {
  for (const [padrao, nome] of lista) {
    if (padrao.test(texto)) return nome;
  }
  return null;
}

export function resumirNavegador(agente: string | null): string {
  const texto = agente?.trim() ?? "";
  if (!texto) return "Não informado";
  const navegador = primeiro(texto, NAVEGADORES);
  const sistema = primeiro(texto, SISTEMAS);
  if (navegador && sistema) return `${navegador} no ${sistema}`;
  return navegador ?? sistema ?? texto;
}

export function textoDoTempoParado(segundos: number): string {
  const minutos = Math.floor(segundos / 60);
  if (minutos < 1) return "agora";
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto === 0 ? `há ${horas} h` : `há ${horas} h ${resto} min`;
}
