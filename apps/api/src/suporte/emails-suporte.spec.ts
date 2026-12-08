import { MARCADOR_DA_URL } from "../email/modelo-email";
import {
  emailDeChamadoAberto,
  emailDeEncerrado,
  emailDeResolvido,
  emailDeResposta,
  emailParaAEquipe,
} from "./emails-suporte";

const C = { numero: 42, assunto: "Dúvida em Colaboradores" };

describe("T238 — e-mails do Suporte (R-193)", () => {
  it("abertura: número, assunto e link do chamado", () => {
    const e = emailDeChamadoAberto(C, "Ana");
    expect(e.assunto).toBe("Chamado #42 aberto: Dúvida em Colaboradores");
    expect(e.conteudo.texto).toContain("Olá, Ana!");
    expect(e.conteudo.texto).toContain(`${MARCADOR_DA_URL}/#/suporte/42`);
    expect(e.conteudo.texto).toContain("Nunca mande senha ou CPF");
  });

  it("equipe: novo chamado e resposta, com a empresa", () => {
    const novo = emailParaAEquipe(C, "novo", "Empresa Teste");
    expect(novo.assunto).toBe("Novo chamado #42: Dúvida em Colaboradores");
    expect(novo.conteudo.texto).toContain("(Empresa Teste)");
    const resp = emailParaAEquipe(C, "resposta", null);
    expect(resp.assunto).toBe("Nova resposta no chamado #42");
    expect(resp.conteudo.texto).not.toContain("()");
  });

  it("resposta da equipe avisa o prazo quando aguarda o usuário", () => {
    expect(emailDeResposta(C, "Ana", true).conteudo.texto).toContain(
      "Sem resposta em 2 dias",
    );
    expect(emailDeResposta(C, "", false).conteudo.texto).not.toContain(
      "2 dias",
    );
    expect(emailDeResposta(C, "", false).conteudo.texto).toContain("Olá!");
  });

  it("resolvido leva o link público de avaliação", () => {
    const e = emailDeResolvido(C, "Ana", "tok123");
    expect(e.conteudo.texto).toContain(
      `${MARCADOR_DA_URL}/#/suporte/avaliar/tok123`,
    );
    expect(e.conteudo.texto).toContain("30 dias");
  });

  it("encerrado diz o motivo", () => {
    expect(emailDeEncerrado(C, "Ana", true).conteudo.texto).toContain(
      "2 dias sem o seu retorno",
    );
    expect(emailDeEncerrado(C, "Ana", false).conteudo.texto).toContain(
      "pela equipe de suporte",
    );
  });
});
