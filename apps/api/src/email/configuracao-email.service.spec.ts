import { randomBytes } from "node:crypto";
import { CifraDeSegredos, VARIAVEL_DA_CHAVE } from "./cifra-de-segredos";
import {
  configuracaoDaTela,
  configuracaoDoAmbiente,
  type LinhaDaConfiguracao,
} from "./configuracao-email.service";

describe("T221 — D2: configuração do e-mail", () => {
  const ambienteCompleto = {
    SMTP_HOST: "smtp.example.com",
    SMTP_PORT: "465",
    SMTP_USUARIO: "envio@example.com",
    SMTP_SENHA: "senha-sintetica",
    EMAIL_REMETENTE: "envio@example.com",
    EMAIL_URL_DO_SISTEMA: "https://rh.example.com",
    EMAIL_DESTINOS_PERMITIDOS: "a@example.com,@example.test",
    EMAIL_LIMITE_24H: "40",
  };

  it("sem variável nenhuma: não configurado, com o que falta", () => {
    const c = configuracaoDoAmbiente({});
    expect(c.origem).toBe("nenhuma");
    expect(c.configurado).toBe(false);
    expect(c.smtp).toBeNull();
    expect(c.faltas).toEqual([
      "SMTP_HOST",
      "EMAIL_REMETENTE",
      "EMAIL_URL_DO_SISTEMA",
    ]);
    expect(c.limite24h).toBe(100);
    expect(c.destinosPermitidos).toEqual([]);
  });

  it("cada variável obrigatória ausente impede o envio", () => {
    for (const nome of [
      "SMTP_HOST",
      "EMAIL_REMETENTE",
      "EMAIL_URL_DO_SISTEMA",
    ] as const) {
      const c = configuracaoDoAmbiente({ ...ambienteCompleto, [nome]: "" });
      expect(c.configurado).toBe(false);
      expect(c.faltas).toContain(nome);
    }
  });

  it("variáveis completas: configurado, com porta, SSL, lista e limite", () => {
    const c = configuracaoDoAmbiente(ambienteCompleto);
    expect(c.configurado).toBe(true);
    expect(c.origem).toBe("ambiente");
    expect(c.smtp).toMatchObject({
      host: "smtp.example.com",
      porta: 465,
      seguranca: "ssl",
    });
    expect(c.limite24h).toBe(40);
    expect(c.destinosPermitidos).toEqual(["a@example.com", "@example.test"]);
  });

  it("limite inválido volta ao padrão de 100", () => {
    for (const v of ["0", "-3", "abc", ""]) {
      expect(
        configuracaoDoAmbiente({ ...ambienteCompleto, EMAIL_LIMITE_24H: v })
          .limite24h,
      ).toBe(100);
    }
  });

  describe("a tela tem precedência", () => {
    const cifra = new CifraDeSegredos({
      [VARIAVEL_DA_CHAVE]: randomBytes(32).toString("base64"),
    });
    const linha: LinhaDaConfiguracao = {
      host: "smtp.tela.example.com",
      porta: 587,
      seguranca: "starttls",
      usuario: "u@example.com",
      senhaCifrada: cifra.cifrar("senha-da-tela"),
      remetenteNome: "Evolli",
      remetenteEndereco: "envio@example.com",
      urlDoSistema: "https://rh.example.com",
      destinosPermitidos: ["b@example.com"],
      limite24h: 10,
    };

    it("com servidor preenchido, vale a tela, com a senha decifrada", () => {
      const c = configuracaoDaTela(linha, cifra)!;
      expect(c.origem).toBe("tela");
      expect(c.configurado).toBe(true);
      expect(c.smtp?.senha).toBe("senha-da-tela");
      expect(c.limite24h).toBe(10);
    });

    it("sem servidor na tela, não há configuração da tela (cai no ambiente)", () => {
      expect(configuracaoDaTela({ ...linha, host: null }, cifra)).toBeNull();
      expect(configuracaoDaTela(null, cifra)).toBeNull();
    });

    it("senha que não decifra (chave trocada) impede o envio", () => {
      const outra = new CifraDeSegredos({
        [VARIAVEL_DA_CHAVE]: randomBytes(32).toString("base64"),
      });
      const c = configuracaoDaTela(linha, outra)!;
      expect(c.configurado).toBe(false);
      expect(c.faltas).toEqual(["EVOLLI_CHAVE_SEGREDOS"]);
    });

    it("sem remetente ou endereço do sistema, não configurado", () => {
      expect(
        configuracaoDaTela({ ...linha, remetenteEndereco: null }, cifra)!
          .configurado,
      ).toBe(false);
      expect(
        configuracaoDaTela({ ...linha, urlDoSistema: null }, cifra)!.faltas,
      ).toEqual(["urlDoSistema"]);
    });
  });
});
