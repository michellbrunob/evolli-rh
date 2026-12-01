import { MARCADOR_DA_URL } from "../email/modelo-email";
import {
  assuntoDoConvite,
  caminhoDaAtivacao,
  montarEmailDoConvite,
} from "./email-do-convite";

/** T224 — o e-mail do convite (dados sintéticos). */
describe("e-mail do convite do Portal", () => {
  const email = montarEmailDoConvite({
    primeiroNome: "Ana",
    empresa: "Empresa <Sintética>",
    token: "tok+en/1",
  });

  it("assunto com o primeiro nome e a empresa", () => {
    expect(assuntoDoConvite("Ana", "Empresa X")).toBe(
      "Ana, a Empresa X liberou seu acesso ao Portal do Colaborador",
    );
  });

  it("o link de ativação leva o token no fragmento, codificado", () => {
    expect(caminhoDaAtivacao("tok+en/1")).toBe(
      "#/portal/ativar?token=tok%2Ben%2F1",
    );
    expect(email.html).toContain(
      `${MARCADOR_DA_URL}/#/portal/ativar?token=tok%2Ben%2F1`,
    );
    expect(email.texto).toContain(
      `${MARCADOR_DA_URL}/#/portal/ativar?token=tok%2Ben%2F1`,
    );
  });

  it("escapa o que vem do cadastro", () => {
    expect(email.html).toContain("Empresa &lt;Sintética&gt;");
    expect(email.html).not.toContain("<Sintética>");
  });

  it("traz validade, uso único, os passos e o aviso de segurança", () => {
    for (const trecho of [
      "Vale por 7 dias",
      "Uso único",
      "Informe seu CPF",
      "Crie sua senha",
      "Nenhum dado é liberado sem a confirmação do seu CPF",
      "RH da Empresa &lt;Sintética&gt;",
    ]) {
      expect(email.html).toContain(trecho);
    }
    expect(email.texto).toContain("Vale por 7 dias · Uso único");
  });

  it("sem imagem nem rastreador", () => {
    expect(email.html).not.toMatch(/<img/i);
    expect(email.html).not.toMatch(/utm_/i);
  });
});
