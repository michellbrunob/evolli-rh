import {
  destinosDoAvisoDeCandidatura,
  emailDaPesquisaAoCandidato,
  emailDeNovaCandidatura,
  emailDoCandidato,
  ORIGEM_DA_NOVA_CANDIDATURA,
  ORIGEM_DA_PESQUISA,
  ORIGEM_DO_EMAIL,
} from "./emails-recrutamento";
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

describe("T235 — assuntos próprios (D6, R-07)", () => {
  it.each([
    ["confirmacao", "Recebemos sua candidatura: Vaga Exemplo"],
    ["reprovacao", "Retorno do processo seletivo: Vaga Exemplo"],
    ["encerramento", "Vaga encerrada: Vaga Exemplo"],
  ] as const)("%s", (tipo, assunto) => {
    expect(emailDoCandidato(tipo, DADOS).assunto).toBe(assunto);
  });

  it("convite de pesquisa ao candidato", () => {
    const e = emailDaPesquisaAoCandidato({
      ...DADOS,
      pesquisa: "Pesquisa Exemplo",
      token: "abc",
    });
    expect(e.assunto).toBe("Pesquisa do processo seletivo: Vaga Exemplo");
  });
});

describe("T235 — aviso de candidatura nova (R-01..R-04)", () => {
  const AVISO = {
    empresa: "Empresa Exemplo",
    vaga: "Vaga Exemplo",
    vagaId: "vaga-1",
    candidaturaId: "cand-1",
    candidato: "Pessoa Candidata",
    porCriar: true,
  };

  it("assunto, nome de quem se candidatou e botão para a ficha", () => {
    const e = emailDeNovaCandidatura(AVISO);
    expect(e.assunto).toBe("Novo candidato para Vaga Exemplo");
    expect(e.conteudo.texto).toContain("Pessoa Candidata");
    expect(e.conteudo.texto).toContain("Vaga Exemplo");
    expect(e.conteudo.texto).toContain(
      "#/recrutamento/vaga/vaga-1/candidato/cand-1",
    );
  });

  it("o motivo do recebimento muda quando vai ao RH da empresa", () => {
    const criador = emailDeNovaCandidatura(AVISO).conteudo.texto;
    const rh = emailDeNovaCandidatura({ ...AVISO, porCriar: false }).conteudo
      .texto;
    expect(criador).toContain("porque criou esta vaga");
    expect(rh).not.toContain("porque criou esta vaga");
    expect(rh).toContain("RH da Empresa Exemplo");
  });

  it("o nome não vira HTML", () => {
    const e = emailDeNovaCandidatura({ ...AVISO, candidato: "<b>x</b>" });
    expect(e.conteudo.html).not.toContain("<b>x</b>");
  });

  it("origem própria, com o prefixo da limpeza (LGPD) e até 40 caracteres", () => {
    expect(ORIGEM_DA_NOVA_CANDIDATURA.startsWith("recrutamento_")).toBe(true);
    expect(ORIGEM_DA_NOVA_CANDIDATURA.length).toBeLessThanOrEqual(40);
    expect([
      ...Object.values(ORIGEM_DO_EMAIL),
      ORIGEM_DA_PESQUISA,
    ]).not.toContain(ORIGEM_DA_NOVA_CANDIDATURA);
  });

  describe("destinos (D1)", () => {
    const RH = ["rh@example.test", "dp@example.test"];
    it("criador ativo com acesso: só ele", () => {
      expect(
        destinosDoAvisoDeCandidatura(
          { email: " Criador@Example.test ", ativo: true, temAcesso: true },
          RH,
        ),
      ).toEqual({ destinos: ["criador@example.test"], porCriar: true });
    });
    it("criador inativo: RH e DP da empresa", () => {
      expect(
        destinosDoAvisoDeCandidatura(
          { email: "criador@example.test", ativo: false, temAcesso: true },
          RH,
        ),
      ).toEqual({ destinos: RH, porCriar: false });
    });
    it("criador sem acesso à empresa: RH e DP da empresa", () => {
      expect(
        destinosDoAvisoDeCandidatura(
          { email: "criador@example.test", ativo: true, temAcesso: false },
          RH,
        ),
      ).toEqual({ destinos: RH, porCriar: false });
    });
    it("conta criadora apagada: RH e DP da empresa", () => {
      expect(destinosDoAvisoDeCandidatura(null, RH)).toEqual({
        destinos: RH,
        porCriar: false,
      });
    });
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
