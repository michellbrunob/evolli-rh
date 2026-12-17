/**
 * T259 — conferência, na subida da API, das variáveis de ambiente que só são
 * lidas no momento do uso. Cada função continua lendo a variável como sempre,
 * com os mesmos padrões: aqui só se AVISA, para o erro de configuração
 * aparecer no log da subida e não no primeiro uso. Nada aqui recusa a subida.
 *
 * Cada aviso cita só o NOME da variável e o que está fora da forma — nunca o
 * valor, nem parte dele. A forma conferida é a mesma que o código de uso
 * aceita, para o aviso nunca discordar do comportamento real.
 */

type Ambiente = Readonly<Record<string, string | undefined>>;

/** Intervalos dos agendadores: `^\d+$` em ms; fora disso, o padrão. */
export const INTERVALOS_DOS_AGENDADORES = [
  "EMAIL_AGENDADOR_INTERVALO_MS",
  "LEMBRETE_1A1_INTERVALO_MS",
  "MURAL_LIMPEZA_INTERVALO_MS",
  "RESUMO_PRAZOS_INTERVALO_MS",
  "PDI_LEMBRETES_INTERVALO_MS",
] as const;

/** Inteiros positivos lidos por `inteiroPositivo` (fora disso, o padrão). */
export const INTEIROS_POSITIVOS = ["SMTP_PORT", "EMAIL_LIMITE_24H"] as const;

const BYTES_DAS_CHAVES = 32;

const definida = (a: Ambiente, nome: string): boolean =>
  a[nome] !== undefined && a[nome] !== "";

const preenchida = (a: Ambiente, nome: string): boolean =>
  (a[nome]?.trim() ?? "") !== "";

/** Mesma regra de `cifra-de-segredos.ts` (Base64 estrito de 32 bytes). */
function chaveBase64Valida(bruta: string): boolean {
  const v = bruta.trim();
  return (
    /^[A-Za-z0-9+/]+={0,2}$/.test(v) &&
    Buffer.from(v, "base64").length === BYTES_DAS_CHAVES
  );
}

function urlHttp(bruta: string): boolean {
  try {
    const u = new URL(bruta.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function avisosDoBanco(a: Ambiente): string[] {
  const bruta = a.DATABASE_URL?.trim();
  if (!bruta) return [];
  let url: URL;
  try {
    url = new URL(bruta);
  } catch {
    return ["DATABASE_URL: não está na forma de URL; o Prisma pode recusar."];
  }
  const avisos: string[] = [];
  if (url.hostname.toLowerCase() === "localhost") {
    avisos.push(
      "DATABASE_URL: usa o nome localhost, que pode resolver para outro " +
        "endereço (IPv6) e deixar a conexão presa; prefira 127.0.0.1.",
    );
  }
  if (!url.searchParams.has("connect_timeout")) {
    avisos.push(
      "DATABASE_URL: sem connect_timeout; uma conexão que não responde " +
        "espera sem prazo.",
    );
  }
  return avisos;
}

/** Os avisos do ambiente, só com nomes de variáveis (puro, para teste). */
export function avisosDoAmbiente(a: Ambiente): string[] {
  const avisos: string[] = [...avisosDoBanco(a)];

  for (const nome of INTERVALOS_DOS_AGENDADORES) {
    const v = a[nome];
    if (v !== undefined && !/^\d+$/.test(v)) {
      avisos.push(
        `${nome}: não é um número inteiro de milissegundos; usando o padrão.`,
      );
    }
  }

  for (const nome of INTEIROS_POSITIVOS) {
    const v = a[nome];
    if (!v) continue;
    const t = v.trim();
    if (!/^\d+$/.test(t) || Number(t) <= 0) {
      avisos.push(`${nome}: não é um inteiro positivo; usando o padrão.`);
    }
  }

  const processar = a.EMAIL_PROCESSAR_AO_ENFILEIRAR;
  if (
    processar !== undefined &&
    processar !== "true" &&
    processar !== "false"
  ) {
    avisos.push(
      'EMAIL_PROCESSAR_AO_ENFILEIRAR: aceita só "true" ou "false"; usando o padrão.',
    );
  }

  if (preenchida(a, "SMTP_USUARIO") !== definida(a, "SMTP_SENHA")) {
    avisos.push(
      "SMTP_USUARIO e SMTP_SENHA: só uma das duas está definida; o envio " +
        "pelo ambiente falha na autenticação.",
    );
  }

  const url = a.EMAIL_URL_DO_SISTEMA;
  if (url?.trim() && !urlHttp(url)) {
    avisos.push(
      "EMAIL_URL_DO_SISTEMA: não é um endereço http(s); os links dos " +
        "e-mails saem quebrados.",
    );
  }

  const r2 = {
    destino: preenchida(a, "R2_ACCOUNT_ID") || preenchida(a, "R2_ENDPOINT"),
    chave: preenchida(a, "R2_ACCESS_KEY_ID"),
    segredo: preenchida(a, "R2_SECRET_ACCESS_KEY"),
    bucket: preenchida(a, "R2_BUCKET"),
  };
  const partesDoR2 = Object.values(r2).filter(Boolean).length;
  if (partesDoR2 > 0 && partesDoR2 < 4) {
    const faltam = [
      ...(r2.destino ? [] : ["R2_ACCOUNT_ID ou R2_ENDPOINT"]),
      ...(r2.chave ? [] : ["R2_ACCESS_KEY_ID"]),
      ...(r2.segredo ? [] : ["R2_SECRET_ACCESS_KEY"]),
      ...(r2.bucket ? [] : ["R2_BUCKET"]),
    ];
    avisos.push(
      `R2: configuração incompleta, falta ${faltam.join(", ")}; sem a tela ` +
        "de Armazenamento, os uploads falham.",
    );
  }
  const endpoint = a.R2_ENDPOINT;
  if (endpoint?.trim() && !urlHttp(endpoint)) {
    avisos.push("R2_ENDPOINT: não é um endereço http(s).");
  }

  if (preenchida(a, "CLAMAV_HOST") !== preenchida(a, "CLAMAV_PORT")) {
    avisos.push(
      "CLAMAV_HOST e CLAMAV_PORT: só uma das duas está definida; sem a tela " +
        'de Antivírus, os arquivos ficam "em verificação".',
    );
  }

  const chaveDosSegredos = a.EVOLLI_CHAVE_SEGREDOS;
  if (chaveDosSegredos?.trim() && !chaveBase64Valida(chaveDosSegredos)) {
    avisos.push(
      "EVOLLI_CHAVE_SEGREDOS: não é Base64 de 32 bytes; os segredos da tela " +
        "de configurações não podem ser gravados nem lidos.",
    );
  }

  const chaveDoMfa = a.MFA_TOTP_ENCRYPTION_KEY;
  if (
    chaveDoMfa &&
    Buffer.from(chaveDoMfa, "base64").length !== BYTES_DAS_CHAVES
  ) {
    avisos.push(
      "MFA_TOTP_ENCRYPTION_KEY: não é Base64 de 32 bytes; o MFA falha ao " +
        "ser usado.",
    );
  }

  return avisos;
}
