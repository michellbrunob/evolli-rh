import { emailDoCandidato, ORIGEM_DO_EMAIL } from "./emails-recrutamento";
import {
  casaComBusca,
  nomeConfere,
  situacaoDoTalento,
} from "./talentos.service";
import { passeConfere } from "./publico.service";
import { passeDeEnvio, resumo } from "./regras-recrutamento";

const DADOS = {
  primeiroNome: "Pessoa",
  vaga: "Vaga Exemplo",
  empresa: "Empresa Exemplo",
};

describe("e-mails ao candidato (D-16)", () => {
  it.each(["confirmacao", "reprovacao", "encerramento"] as const)(
    "%s: primeiro nome, vaga e empresa; nada de motivo",
    (tipo) => {
      const e = emailDoCandidato(tipo, DADOS);
      expect(e.assunto).toContain("Vaga Exemplo");
      expect(e.conteudo.texto).toContain("Pessoa");
      expect(e.conteudo.texto).toContain("Empresa Exemplo");
      expect(e.conteudo.texto.toLowerCase()).not.toContain("motivo");
    },
  );

  it("o nome não vira HTML", () => {
    const e = emailDoCandidato("confirmacao", {
      ...DADOS,
      primeiroNome: "<b>x</b>",
    });
    expect(e.conteudo.html).not.toContain("<b>x</b>");
  });

  it("origem de até 40 caracteres, uma por tipo", () => {
    const origens = Object.values(ORIGEM_DO_EMAIL);
    expect(new Set(origens).size).toBe(3);
    for (const o of origens) expect(o.length).toBeLessThanOrEqual(40);
  });
});

describe("banco de talentos (R-24, D-15)", () => {
  const T = {
    nome: "José",
    sobrenome: "da Silva",
    email: "jose@example.test",
    cpf: "11144477735",
    cargoDesejado: "Técnico de manutenção",
  };

  it("busca sem acento por nome, cargo e e-mail; CPF a partir de 3 dígitos", () => {
    expect(casaComBusca(T, "jose")).toBe(true);
    expect(casaComBusca(T, "TECNICO")).toBe(true);
    expect(casaComBusca(T, "example.test")).toBe(true);
    expect(casaComBusca(T, "444.777")).toBe(true);
    expect(casaComBusca(T, "999")).toBe(false);
    expect(casaComBusca(T, "maria")).toBe(false);
  });

  it("exclusão confirmada pelo nome (ou nome completo), sem acento nem caixa", () => {
    expect(nomeConfere("jose", T)).toBe(true);
    expect(nomeConfere("JOSÉ DA SILVA", T)).toBe(true);
    expect(nomeConfere("José Silva", T)).toBe(false);
    expect(nomeConfere("", T)).toBe(false);
    expect(nomeConfere(undefined, T)).toBe(false);
  });

  it("situação: contratado, em processo, já participou, sem processo", () => {
    const v = (situacao: string) => ({ situacao });
    expect(situacaoDoTalento({ colaboradorId: "c", candidaturas: [] })).toBe(
      "contratado",
    );
    expect(
      situacaoDoTalento({
        colaboradorId: null,
        candidaturas: [
          { etapa: "triagem", colaboradorId: null, vaga: v("publicada") },
        ],
      }),
    ).toBe("em_processo");
    expect(
      situacaoDoTalento({
        colaboradorId: null,
        candidaturas: [
          { etapa: "triagem", colaboradorId: null, vaga: v("encerrada") },
        ],
      }),
    ).toBe("ja_participou");
    expect(situacaoDoTalento({ colaboradorId: null, candidaturas: [] })).toBe(
      "sem_processo",
    );
  });
});

describe("passe do envio (D-11)", () => {
  it("confere só o passe certo", () => {
    const passe = passeDeEnvio();
    expect(passeConfere(passe, resumo(passe))).toBe(true);
    expect(passeConfere(passeDeEnvio(), resumo(passe))).toBe(false);
    expect(passeConfere(passe, "abc")).toBe(false);
  });
});
