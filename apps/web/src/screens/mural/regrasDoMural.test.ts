import { describe, expect, it } from "vitest";
import {
  MB,
  erroDaImagemFixada,
  erroDoArquivo,
  horarioDoEvento,
  localDoEvento,
  mensagemDoErro,
  motivoParaNaoPublicar,
  partesDoTexto,
  prazoDaEnquete,
  quandoFoiPublicado,
  rotuloDasCurtidas,
  textoCortado,
  vazioDoFiltro,
  type RascunhoDoCompositor,
} from "./regrasDoMural";

const AGORA = new Date("2026-12-02T15:00:00.000Z");

const RASCUNHO: RascunhoDoCompositor = {
  tipo: "comunicado",
  titulo: "",
  texto: "",
  temAnexo: false,
  enviandoAnexo: false,
  nome: "",
  data: "",
  inicio: "",
  pergunta: "",
  opcoes: ["", ""],
};

describe("T225 — regras da tela do mural", () => {
  it("negrito e links viram partes (sem HTML)", () => {
    expect(partesDoTexto("Olá **time** <b>x</b>")).toEqual([
      { tipo: "texto", valor: "Olá " },
      { tipo: "negrito", valor: "time" },
      { tipo: "texto", valor: " <b>x</b>" },
    ]);
    const comLink = partesDoTexto("Veja www.exemplo.test/vagas.");
    expect(comLink[1]).toEqual({
      tipo: "link",
      valor: "www.exemplo.test/vagas",
      href: "https://www.exemplo.test/vagas",
    });
    const longo = `https://exemplo.test/${"a".repeat(80)}`;
    const p = partesDoTexto(longo)[0] as { valor: string };
    expect([...p.valor]).toHaveLength(60);
    expect(p.valor.endsWith("…")).toBe(true);
  });

  it("corta em 420 caracteres", () => {
    expect(textoCortado("curto")).toEqual({ texto: "curto", cortado: false });
    const c = textoCortado("a".repeat(500));
    expect(c.cortado).toBe(true);
    expect([...c.texto]).toHaveLength(421);
  });

  it("anexo no navegador: tipo e limite de cada um", () => {
    expect(erroDoArquivo({ name: "a.exe", size: 1 })).toBe(
      "Formato não suportado. Use imagem, vídeo ou PDF.",
    );
    expect(erroDoArquivo({ name: "a.png", size: 10 * MB })).toBeNull();
    expect(erroDoArquivo({ name: "a.png", size: 10 * MB + 1 })).toBe(
      "Arquivo maior que o limite de 10 MB.",
    );
    expect(erroDoArquivo({ name: "a.mp4", size: 100 * MB + 1 })).toBe(
      "Arquivo maior que o limite de 100 MB.",
    );
    expect(erroDoArquivo({ name: "a.pdf", size: 20 * MB + 1 })).toBe(
      "Arquivo maior que o limite de 20 MB.",
    );
    expect(erroDaImagemFixada({ name: "a.gif", size: 1 })).toBe(
      "Envie uma imagem (PNG, JPG ou WEBP).",
    );
  });

  it("motivo do Publicar desligado, por tipo", () => {
    expect(motivoParaNaoPublicar(RASCUNHO)).toBe(
      "Escreva o comunicado ou anexe um arquivo.",
    );
    expect(motivoParaNaoPublicar({ ...RASCUNHO, temAnexo: true })).toBeNull();
    expect(motivoParaNaoPublicar({ ...RASCUNHO, tipo: "evento" })).toBe(
      "Dê um nome ao evento.",
    );
    expect(
      motivoParaNaoPublicar({ ...RASCUNHO, tipo: "evento", nome: "Festa" }),
    ).toBe("Informe a data e o horário do evento.");
    expect(
      motivoParaNaoPublicar({
        ...RASCUNHO,
        tipo: "enquete",
        pergunta: "?",
        opcoes: ["A", " "],
      }),
    ).toBe("Preencha pelo menos 2 opções.");
  });

  it("rótulos com plural", () => {
    expect(rotuloDasCurtidas(1, true)).toBe("Você");
    expect(rotuloDasCurtidas(3, true)).toBe("Você e mais 2");
    expect(rotuloDasCurtidas(1, false)).toBe("1 curtida");
    expect(rotuloDasCurtidas(2, false)).toBe("2 curtidas");
    expect(prazoDaEnquete("2026-12-03T14:00:00.000Z", false, AGORA)).toBe(
      "encerra amanhã",
    );
    expect(prazoDaEnquete("2026-12-05T15:00:00.000Z", false, AGORA)).toBe(
      "encerra em 3 dias",
    );
    expect(prazoDaEnquete(null, true, AGORA)).toBe("Enquete encerrada");
  });

  it("datas e horários de São Paulo", () => {
    expect(quandoFoiPublicado("2026-12-02T14:55:00.000Z", AGORA)).toBe(
      "há 5 min",
    );
    expect(quandoFoiPublicado("2026-12-01T12:00:00.000Z", AGORA)).toBe("ontem");
    expect(quandoFoiPublicado("2026-11-20T12:00:00.000Z", AGORA)).toBe(
      "20 de nov",
    );
    expect(
      horarioDoEvento({
        inicio: "2026-12-02T13:00:00.000Z",
        fim: "2026-12-02T14:30:00.000Z",
      }),
    ).toBe("Qua · 10:00 – 11:30");
    expect(localDoEvento({ formato: "online", local: null })).toBe("Online");
  });

  it("vazio do filtro, RH e colaborador", () => {
    expect(vazioDoFiltro("enquete", true).texto).toBe(
      "Quando você publicar uma enquete, ela aparece aqui.",
    );
    expect(vazioDoFiltro(null, false).titulo).toBe("Ainda não há comunicados");
  });

  it("mensagens dos erros do servidor", () => {
    expect(
      mensagemDoErro({ status: 422, codigo: "mural_evento_limite" }, "x"),
    ).toBe("Limite de eventos futuros atingido.");
    expect(mensagemDoErro({ status: 401 }, "x")).toBe(
      "Sessão expirada. Entre novamente para enviar.",
    );
    expect(mensagemDoErro({ status: 500 }, "Reserva")).toBe("Reserva");
  });
});
