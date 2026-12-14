import { randomBytes } from "node:crypto";
import {
  avisosDoAmbiente,
  INTERVALOS_DOS_AGENDADORES,
} from "./avisos-do-ambiente";
import { intervaloDoResumo } from "../calendario/resumo-de-prazos.service";
import { intervaloDosLembretesDoPdi } from "../desenvolvimento/pdi-avisos.service";
import { CifraDeSegredos } from "../email/cifra-de-segredos";
import { configuracaoDoAmbiente } from "../email/configuracao-email.service";
import { loadTotpEncryptionKey } from "../auth/mfa/crypto/totp-secret-cipher";

const CHAVE = randomBytes(32).toString("base64");
const BANCO =
  "postgresql://app:segredo-do-teste@127.0.0.1:5432/evolli?connect_timeout=5";

const completo = {
  DATABASE_URL: BANCO,
  EMAIL_AGENDADOR_INTERVALO_MS: "60000",
  LEMBRETE_1A1_INTERVALO_MS: "0",
  MURAL_LIMPEZA_INTERVALO_MS: "3600000",
  RESUMO_PRAZOS_INTERVALO_MS: "3600000",
  PDI_LEMBRETES_INTERVALO_MS: "900000",
  EMAIL_PROCESSAR_AO_ENFILEIRAR: "false",
  EMAIL_LIMITE_24H: "100",
  SMTP_HOST: "smtp.exemplo.test",
  SMTP_PORT: "587",
  SMTP_USUARIO: "envio@exemplo.test",
  SMTP_SENHA: "senha-do-teste",
  EMAIL_REMETENTE: "envio@exemplo.test",
  EMAIL_URL_DO_SISTEMA: "https://evolli.exemplo.test",
  R2_ACCOUNT_ID: "conta-do-teste",
  R2_ACCESS_KEY_ID: "chave-do-teste",
  R2_SECRET_ACCESS_KEY: "segredo-do-teste",
  R2_BUCKET: "bucket-do-teste",
  CLAMAV_HOST: "127.0.0.1",
  CLAMAV_PORT: "3310",
  EVOLLI_CHAVE_SEGREDOS: CHAVE,
  MFA_TOTP_ENCRYPTION_KEY: CHAVE,
};

const sem = (nome: string): Record<string, string> =>
  Object.fromEntries(Object.entries(completo).filter(([k]) => k !== nome));

describe("T259 — avisosDoAmbiente", () => {
  it("ambiente vazio e ambiente completo e correto: nenhum aviso", () => {
    expect(avisosDoAmbiente({})).toEqual([]);
    expect(avisosDoAmbiente(completo)).toEqual([]);
  });

  it.each([
    ["EMAIL_AGENDADOR_INTERVALO_MS", "1 minuto"],
    ["LEMBRETE_1A1_INTERVALO_MS", "-5"],
    ["MURAL_LIMPEZA_INTERVALO_MS", "1e3"],
    ["RESUMO_PRAZOS_INTERVALO_MS", ""],
    ["PDI_LEMBRETES_INTERVALO_MS", " 900000"],
    ["EMAIL_PROCESSAR_AO_ENFILEIRAR", "sim"],
    ["EMAIL_LIMITE_24H", "0"],
    ["SMTP_PORT", "porta"],
    ["EMAIL_URL_DO_SISTEMA", "evolli.exemplo.test"],
    ["R2_ENDPOINT", "ftp://r2.exemplo.test"],
    ["EVOLLI_CHAVE_SEGREDOS", "curta"],
    ["MFA_TOTP_ENCRYPTION_KEY", "curta"],
  ])("%s fora da forma: um aviso com o nome", (nome, valor) => {
    const avisos = avisosDoAmbiente({ ...completo, [nome]: valor });
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain(nome);
  });

  it.each([
    ["SMTP_SENHA", "SMTP_USUARIO e SMTP_SENHA"],
    ["R2_BUCKET", "falta R2_BUCKET"],
    ["CLAMAV_PORT", "CLAMAV_HOST e CLAMAV_PORT"],
  ])("grupo sem %s: um aviso", (nome, trecho) => {
    const avisos = avisosDoAmbiente(sem(nome));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain(trecho);
  });

  it("R2 com endpoint no lugar da conta está completo", () => {
    expect(
      avisosDoAmbiente({
        ...sem("R2_ACCOUNT_ID"),
        R2_ENDPOINT: "https://r2.exemplo.test",
      }),
    ).toEqual([]);
  });

  it("DATABASE_URL: localhost e falta de connect_timeout, sem o valor", () => {
    const avisos = avisosDoAmbiente({
      DATABASE_URL: "postgresql://app:segredo-do-teste@localhost:5432/evolli",
    });
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toContain("localhost");
    expect(avisos[1]).toContain("connect_timeout");
  });

  it("nenhum aviso contém o valor da variável", () => {
    const ruim = {
      DATABASE_URL: "postgresql://app:segredo-do-teste@localhost:5432/evolli",
      EMAIL_AGENDADOR_INTERVALO_MS: "segredo-do-teste",
      SMTP_USUARIO: "segredo-do-teste",
      EMAIL_URL_DO_SISTEMA: "segredo-do-teste",
      R2_ACCESS_KEY_ID: "segredo-do-teste",
      R2_ENDPOINT: "segredo-do-teste",
      CLAMAV_HOST: "segredo-do-teste",
      EVOLLI_CHAVE_SEGREDOS: "segredo-do-teste",
      MFA_TOTP_ENCRYPTION_KEY: "segredo-do-teste",
    };
    const avisos = avisosDoAmbiente(ruim);
    expect(avisos.length).toBeGreaterThanOrEqual(9);
    for (const aviso of avisos) {
      expect(aviso).not.toContain("segredo-do-teste");
      expect(aviso).not.toContain("5432");
    }
  });

  describe("equivalência com o código que lê a variável", () => {
    const amostras = [
      undefined,
      "",
      "0",
      "60000",
      " 60000",
      "60000 ",
      "-1",
      "1.5",
      "1e3",
      "abc",
      "007",
    ];

    it.each(amostras)(
      "intervalo %p: avisa exatamente quando o agendador cai no padrão",
      (v) => {
        const amb = { NODE_ENV: "development", RESUMO_PRAZOS_INTERVALO_MS: v };
        const caiNoPadrao =
          v === undefined ? false : intervaloDoResumo(amb) !== Number(v);
        const pdi = { NODE_ENV: "development", PDI_LEMBRETES_INTERVALO_MS: v };
        const pdiNoPadrao =
          v === undefined
            ? false
            : intervaloDosLembretesDoPdi(pdi) !== Number(v);
        const avisa = (nome: string) =>
          avisosDoAmbiente({ [nome]: v }).some((a) => a.startsWith(nome));
        expect(avisa("RESUMO_PRAZOS_INTERVALO_MS")).toBe(caiNoPadrao);
        expect(avisa("PDI_LEMBRETES_INTERVALO_MS")).toBe(pdiNoPadrao);
        // Os cinco agendadores usam a mesma regra.
        for (const nome of INTERVALOS_DOS_AGENDADORES) {
          expect(avisa(nome)).toBe(caiNoPadrao);
        }
      },
    );

    it.each(amostras)(
      "EMAIL_LIMITE_24H %p: avisa exatamente quando o limite cai no padrão",
      (v) => {
        const lido = configuracaoDoAmbiente({ EMAIL_LIMITE_24H: v }).limite24h;
        const caiNoPadrao = !!v && lido !== Number(v.trim());
        const avisa = avisosDoAmbiente({ EMAIL_LIMITE_24H: v }).length > 0;
        expect(avisa).toBe(caiNoPadrao);
      },
    );

    it.each([
      CHAVE,
      ` ${CHAVE} `,
      "curta",
      randomBytes(16).toString("base64"),
      "não é base64 de jeito nenhum!!",
      CHAVE.replace(/=+$/, ""),
    ])(
      "EVOLLI_CHAVE_SEGREDOS: avisa exatamente quando a cifra fica indisponível",
      (v) => {
        const disponivel = new CifraDeSegredos({
          EVOLLI_CHAVE_SEGREDOS: v,
        }).disponivel();
        const avisa = avisosDoAmbiente({ EVOLLI_CHAVE_SEGREDOS: v }).length > 0;
        expect(avisa).toBe(!disponivel);
      },
    );

    it.each([CHAVE, "curta", randomBytes(16).toString("base64")])(
      "MFA_TOTP_ENCRYPTION_KEY: avisa exatamente quando a chave é recusada",
      (v) => {
        let recusada = false;
        try {
          loadTotpEncryptionKey({ MFA_TOTP_ENCRYPTION_KEY: v });
        } catch {
          recusada = true;
        }
        const avisa =
          avisosDoAmbiente({ MFA_TOTP_ENCRYPTION_KEY: v }).length > 0;
        expect(avisa).toBe(recusada);
      },
    );
  });
});
