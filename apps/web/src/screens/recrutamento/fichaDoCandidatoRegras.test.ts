/**
 * T232 — R-15: as regras puras da ficha do candidato (linha do tempo,
 * etapa seguinte, seção pela URL, conferência do nome na exclusão, roteiro
 * de entrevista e documentos da candidatura). Dados sintéticos.
 */
import { describe, expect, it } from "vitest";
import type {
  AnotacaoDoTalento,
  DocumentoDaCandidatura,
  EventoDaCandidatura,
  PerguntaDoRoteiro,
} from "../../api/recrutamentoClient";
import {
  abaInicial,
  etapaSeguinte,
  linhaDoTempo,
  nomeConfere,
  participantes,
  quandoFoi,
  seloDoEmail,
  textoDoEvento,
} from "./linhaDoTempoDaFicha";
import {
  errosDaPergunta,
  perguntasEmOrdem,
  sinaisLimpos,
  textoDoRoteiro,
} from "./regrasDoRoteiro";
import { documentosAgrupados, erroDaEscolha } from "./DocumentosDaCandidatura";
import {
  correcaoAlterada,
  gruposDaBusca,
  seloDaEtapa,
} from "./FichaDoCandidato";

const nota = (
  id: string,
  em: string,
  autor: string | null,
): AnotacaoDoTalento => ({
  id,
  vagaId: "v1",
  vagaTitulo: "Vaga Sintética",
  texto: `Nota ${id}`,
  autorNome: autor,
  criadoEm: em,
  minha: false,
});
const evento = (
  id: string,
  em: string,
  tipo: EventoDaCandidatura["tipo"] = "mudanca_etapa",
): EventoDaCandidatura => ({
  id,
  tipo,
  etapaDe: "inscritos",
  etapaPara: "triagem",
  autorNome: "Pessoa do RH",
  criadoEm: em,
});

describe("T232 — linha do tempo da ficha", () => {
  const anotacoes = [nota("a1", "2026-11-03T10:00:00Z", "Ana")];
  const eventos = [evento("e1", "2026-11-02T10:00:00Z")];
  const emails = [
    {
      tipo: "confirmacao" as const,
      situacao: "enviado",
      em: "2026-11-04T10:00:00Z",
    },
  ];

  it("Tudo mistura anotações, atividade e e-mails, do mais novo ao mais antigo", () => {
    const l = linhaDoTempo(anotacoes, eventos, emails, "tudo");
    expect(l.map((i) => i.tipo)).toEqual(["email", "anotacao", "evento"]);
  });

  it("Anotações mostra só anotações; Atividade só eventos e e-mails", () => {
    expect(
      linhaDoTempo(anotacoes, eventos, emails, "anotacoes").map((i) => i.tipo),
    ).toEqual(["anotacao"]);
    expect(
      linhaDoTempo(anotacoes, eventos, emails, "atividade").map((i) => i.tipo),
    ).toEqual(["email", "evento"]);
  });

  it("a reprovação leva o motivo; mudança de etapa diz de onde para onde", () => {
    expect(
      textoDoEvento(
        evento("r", "x", "reprovacao"),
        "formulário",
        "Perfil não aderente",
      ),
    ).toBe("Reprovação registrada: Perfil não aderente");
    expect(textoDoEvento(evento("r", "x", "reprovacao"), "formulário")).toBe(
      "Reprovação registrada",
    );
    expect(textoDoEvento(evento("m", "x"), "formulário")).toBe(
      "Passou de Inscritos para Triagem",
    );
  });

  it("Quem participa: agrupa por autor, de quem anotou mais", () => {
    const q = participantes([
      nota("1", "2026-11-01T00:00:00Z", "Bruno"),
      nota("2", "2026-11-01T00:00:00Z", "Ana"),
      nota("3", "2026-11-01T00:00:00Z", "Ana"),
      nota("4", "2026-11-01T00:00:00Z", null),
    ]);
    expect(q).toEqual([
      { nome: "Ana", anotacoes: 2 },
      { nome: "Bruno", anotacoes: 1 },
      { nome: "RH", anotacoes: 1 },
    ]);
  });

  it("hoje mostra 'hoje, HH:MM'; outro dia, data e hora", () => {
    const agora = new Date("2026-11-10T15:00:00Z");
    expect(quandoFoi("2026-11-10T14:05:00Z", agora)).toMatch(
      /^hoje, \d\d:\d\d$/,
    );
    expect(quandoFoi("2026-11-01T14:05:00Z", agora)).toMatch(
      /^01\/11\/2026 às /,
    );
  });

  it("selo do e-mail de retorno", () => {
    expect(seloDoEmail(undefined).rotulo).toBe("Não enviado");
    expect(
      seloDoEmail({ tipo: "reprovacao", situacao: "enviado", em: "x" }).rotulo,
    ).toBe("Enviado");
    expect(
      seloDoEmail({ tipo: "reprovacao", situacao: "falhou", em: "x" }).rotulo,
    ).toBe("Não chegou");
    expect(
      seloDoEmail({ tipo: "reprovacao", situacao: "pendente", em: "x" }).rotulo,
    ).toBe("Na fila");
  });
});

describe("T232 — cabeçalho e navegação da ficha", () => {
  it("etapa seguinte do 'Mover para'", () => {
    expect(etapaSeguinte("inscritos")).toBe("triagem");
    expect(etapaSeguinte("triagem")).toBe("entrevista");
    expect(etapaSeguinte("entrevista")).toBe("aprovados");
    expect(etapaSeguinte("aprovados")).toBeNull();
    expect(etapaSeguinte("reprovados")).toBeNull();
  });

  it("seção inicial: a da URL; sem ela, Reprovação (reprovado) ou Roteiro", () => {
    expect(abaInicial(null, true)).toBe("reprovacao");
    expect(abaInicial(null, false)).toBe("roteiro");
    expect(abaInicial("dados", true)).toBe("dados");
    expect(abaInicial("reprovacao", false)).toBe("roteiro");
  });

  it("selo ao lado do nome", () => {
    expect(seloDaEtapa("reprovados", false)).toEqual({
      rotulo: "Em Reprovados",
      variante: "danger",
    });
    expect(seloDaEtapa("aprovados", false).rotulo).toBe("Em Aprovados");
    expect(seloDaEtapa("aprovados", true).rotulo).toBe("Contratado");
  });

  it("busca nesta vaga: mesma etapa primeiro; sem termo, só a etapa", () => {
    const c = (id: string, nome: string, etapa: "triagem" | "entrevista") =>
      ({
        id,
        nome,
        sobrenome: null,
        email: `${id}@exemplo.test`,
        etapa,
      }) as never;
    const lista = [
      c("1", "Ana Lúcia", "triagem"),
      c("2", "Analu", "entrevista"),
      c("3", "Bia", "triagem"),
    ];
    expect(gruposDaBusca(lista, "triagem", "")).toEqual({
      mesma: [lista[0], lista[2]],
      outras: [],
    });
    const g = gruposDaBusca(lista, "triagem", "ana lu");
    expect(g.mesma.map((x) => x.id)).toEqual(["1"]);
    expect(
      gruposDaBusca(lista, "triagem", "analu").outras.map((x) => x.id),
    ).toEqual(["2"]);
  });

  it("LGPD: confere o nome completo sem acento, caixa nem espaços extras", () => {
    expect(nomeConfere("  joão   da SILVA ", "João da Silva")).toBe(true);
    expect(nomeConfere("João", "João da Silva")).toBe(false);
    expect(nomeConfere("", "João da Silva")).toBe(false);
    expect(nomeConfere("Joao da Silvaa", "João da Silva")).toBe(false);
  });

  it("janela de editar: só há mudança quando algum campo muda", () => {
    const base = {
      nome: "Ana",
      sobrenome: "",
      email: "a@exemplo.test",
      telefone: "",
      cpf: "",
      cep: "",
      cidade: "",
      uf: "",
      bairro: "",
      experiencia: "",
    };
    expect(correcaoAlterada(base, { ...base })).toBe(false);
    expect(correcaoAlterada(base, { ...base, nome: "Ana " })).toBe(false);
    expect(correcaoAlterada(base, { ...base, cpf: "529.982.247-25" })).toBe(
      true,
    );
  });
});

describe("T232 — roteiro de entrevista", () => {
  const p = (
    id: string,
    bloco: PerguntaDoRoteiro["bloco"],
    em: string,
  ): PerguntaDoRoteiro => ({
    id,
    bloco,
    pergunta: `Pergunta ${id}?`,
    verifica: id === "a" ? "Liderança" : null,
    bomSinal: id === "a" ? ["Dá exemplos"] : [],
    alerta: [],
    anotacao: null,
    criadoPorNome: "RH",
    criadoEm: em,
  });

  it("pergunta: mínimo de 3, máximo de 500; 'o que verificar' até 80; sinal até 120", () => {
    const d = {
      bloco: "pontos" as const,
      pergunta: "Oi",
      verifica: "",
      bomSinal: [],
      alerta: [],
    };
    expect(errosDaPergunta(d).pergunta).toBeDefined();
    expect(errosDaPergunta({ ...d, pergunta: "Por quê?" })).toEqual({});
    expect(
      errosDaPergunta({ ...d, pergunta: "x".repeat(501) }).pergunta,
    ).toBeDefined();
    expect(
      errosDaPergunta({ ...d, pergunta: "Por quê?", verifica: "x".repeat(81) })
        .verifica,
    ).toBeDefined();
    expect(
      errosDaPergunta({ ...d, pergunta: "Por quê?", alerta: ["x".repeat(121)] })
        .sinais,
    ).toBeDefined();
  });

  it("ordem por bloco e o texto para copiar", () => {
    const lista = [
      p("c", "fit", "2026-11-01"),
      p("b", "pontos", "2026-11-02"),
      p("a", "experiencia", "2026-11-03"),
    ];
    expect(perguntasEmOrdem(lista).map((x) => x.id)).toEqual(["a", "b", "c"]);
    const t = textoDoRoteiro("Ana", "Vaga Sintética", lista);
    expect(t).toContain("1. Pergunta a? [Verifica: Liderança]");
    expect(t).toContain("Bom sinal: Dá exemplos");
    expect(t).toContain("3. Pergunta c?");
    expect(sinaisLimpos([" a ", "", "  "])).toEqual(["a"]);
  });
});

describe("T232 — documentos da candidatura", () => {
  const doc = (
    id: string,
    tipo: string,
    rotulo: string,
    em: string,
  ): DocumentoDaCandidatura => ({
    id,
    tipo,
    rotulo,
    formato: "pdf",
    tamanhoBytes: 1000,
    nomeOriginal: null,
    situacao: "aprovado",
    criadoEm: em,
  });

  it("'Que documento é?' é obrigatório; 'Outro' pede um nome de 2 letras ou mais", () => {
    expect(erroDaEscolha("", "")).not.toBeNull();
    expect(erroDaEscolha("cpf", "")).toBeNull();
    expect(erroDaEscolha("outro", "a")).not.toBeNull();
    expect(erroDaEscolha("outro", "ab")).toBeNull();
  });

  it("agrupa por tipo, o mais novo como atual e as versões anteriores contadas", () => {
    const g = documentosAgrupados([
      doc("1", "cpf", "CPF", "2026-11-01"),
      doc("2", "cpf", "CPF", "2026-11-05"),
      doc("3", "outro", "Carta", "2026-11-02"),
      doc("4", "outro", "Laudo", "2026-11-03"),
    ]);
    expect(g.map((x) => [x.atual.id, x.anteriores])).toEqual([
      ["2", 1],
      ["4", 0],
      ["3", 0],
    ]);
  });
});
