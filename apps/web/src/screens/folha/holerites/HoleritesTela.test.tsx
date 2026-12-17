import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { registrarExportacao } from "../../../api/exportacoesClient";
import { ErroDaFolha } from "../../../api/folhaClient";
import type {
  ClienteDosHolerites,
  HoleritesDaFolha,
} from "../../../api/holeritesClient";
import { baixarArquivo } from "../../dashboard/exportacao";
import type { RotaDosHolerites } from "../rotasDaFolha";
import { HoleritesTela } from "./HoleritesTela";
import {
  ANA,
  BIA,
  CAIO,
  folhaComHolerites,
  holeriteSintetico as h,
  leituraSintetica as l,
} from "./dadosDeTeste";
import { pdfDeTeste } from "./pdfDeTeste";
import { usarPdfjs } from "./pdfNoNavegador";

vi.mock("../../../api/exportacoesClient", async (original) => ({
  ...(await original<typeof import("../../../api/exportacoesClient")>()),
  registrarExportacao: vi.fn(),
}));
vi.mock("../../dashboard/exportacao", async (original) => ({
  ...(await original<typeof import("../../dashboard/exportacao")>()),
  baixarArquivo: vi.fn(),
}));
// O desenho do PDF é conferido no navegador de verdade.
vi.mock("./VisorDePdf", () => ({
  VisorDePdf: ({ nome }: { nome: string }) => (
    <div role="region" aria-label={nome} />
  ),
  MiniaturaDoPdf: () => null,
}));

beforeAll(() => {
  usarPdfjs(
    import("pdfjs-dist/legacy/build/pdf.mjs") as unknown as Promise<
      typeof import("pdfjs-dist")
    >,
  );
});

const CPFS: Readonly<Record<string, string>> = {
  [ANA]: "52998224725",
  [BIA]: "11144477735",
};

function clienteFalso(dados: HoleritesDaFolha) {
  return {
    lista: vi.fn().mockResolvedValue(dados),
    cadastro: vi.fn().mockResolvedValue({
      competencia: "2026-12",
      cnpj: "11222333000181",
      pessoas: dados.pessoas.map((p) => ({
        colaboradorId: p.colaboradorId,
        nome: p.nome,
        cpf: CPFS[p.colaboradorId] ?? null,
        matriculas: p.matricula ? [p.matricula] : [],
        naFolha: true,
      })),
    }),
    iniciarEnvio: vi.fn().mockResolvedValue({ envioId: "e9" }),
    enviarItem: vi.fn().mockResolvedValue({ holeriteId: "x" }),
    arquivo: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
    mudarSituacao: vi
      .fn()
      .mockResolvedValue({ alterados: 1, comDiferenca: [] }),
    ligar: vi.fn().mockResolvedValue({ ligado: true }),
    publicar: vi.fn().mockResolvedValue({
      publicados: ["a"],
      falhas: [],
      avisados: 1,
      convidados: 0,
      semAviso: 0,
    }),
    retirar: vi.fn().mockResolvedValue({ retirados: 1 }),
    lembrar: vi.fn().mockResolvedValue({ lembrados: 1, semAcesso: 1 }),
  };
}

const onAviso = vi.fn();
let rotaAtual: RotaDosHolerites;

function montar(dados: HoleritesDaFolha, rota: Partial<RotaDosHolerites> = {}) {
  const cliente = clienteFalso(dados);
  function Casca() {
    const [r, setR] = useState<RotaDosHolerites>({
      tela: "holerites",
      folhaId: "f1",
      parte: "lista",
      tipo: "mensal",
      colaboradorId: null,
      ...rota,
    });
    rotaAtual = r;
    return (
      <HoleritesTela
        cliente={cliente as unknown as ClienteDosHolerites}
        rota={r}
        onIr={setR}
        onVoltar={vi.fn()}
        onAviso={onAviso}
      />
    );
  }
  render(<Casca />);
  return cliente;
}

const acao = async (menu: string, item: RegExp) => {
  const b = await screen.findByRole("button", { name: menu });
  fireEvent.keyDown(b, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
};
const linhaDe = async (nome: string) =>
  (await screen.findByRole("rowheader", { name: new RegExp(nome) })).closest(
    "tr",
  )!;
const arquivo = (nome: string, bytes: Uint8Array) => {
  const f = new File([bytes as BlobPart], nome, { type: "application/pdf" });
  Object.defineProperty(f, "arrayBuffer", {
    value: async () => bytes.slice().buffer,
  });
  return f;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("T258 — lista dos holerites", () => {
  it("sem nada: explica, diz quem recebe e leva ao envio", async () => {
    montar(folhaComHolerites([], { envios: [] }));
    expect(
      await screen.findByText("Envie os holerites da contabilidade"),
    ).toBeInTheDocument();
    expect(screen.getByText("3 pessoas")).toBeInTheDocument();
    expect(screen.getByText("1 pessoa")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enviar PDFs" }));
    expect(rotaAtual.parte).toBe("enviar");
  });

  it("mostra a diferença com a folha, o que falta e o que foi aberto", async () => {
    montar(
      folhaComHolerites([
        h("a", { diferenca: true, leitura: l({ liquido: 240000 }) }),
        h("b", {
          colaboradorId: BIA,
          situacao: "no_portal",
          vistoEm: "2026-12-16T10:00:00.000Z",
        }),
      ]),
    );
    const ana = await linhaDe("Ana");
    expect(ana).toHaveTextContent(/2\.400,00/);
    expect(ana).toHaveTextContent(/Folha: .*2\.500,00/);
    expect(await linhaDe("Bia")).toHaveTextContent(/Aberto em/);
    expect(
      within(await linhaDe("Caio")).getByRole("button", {
        name: "Enviar o holerite de Caio Sintético",
      }),
    ).toBeInTheDocument();
    // O PJ não recebe: nada a enviar.
    expect(
      within(await linhaDe("Duda")).queryByRole("button", { name: /Enviar/ }),
    ).toBeNull();
  });

  it("quem só consulta não abre PDF nem muda nada", async () => {
    montar(
      folhaComHolerites(
        [
          h("a"),
          h("s", {
            colaboradorId: null,
            leitura: l({ via: null, motivoSemDono: "sem_cpf" }),
          }),
        ],
        { permissoes: { operar: false } },
      ),
      { parte: "conferir", colaboradorId: ANA },
    );
    expect(await linhaDe("Ana")).toHaveTextContent("Aguardando conferência");
    for (const nome of [/Enviar/, /^Conferir/, /Ligar/, /Descartar/, /^Ver/])
      expect(screen.queryByRole("button", { name: nome })).toBeNull();
    await acao("Ações de Ana Sintética", /^Histórico/);
    const painel = await screen.findByRole("dialog");
    expect(within(painel).queryByRole("button", { name: /Ver a/ })).toBeNull();
  });

  it("conferir em lote: os prontos; com diferença só se pedir", async () => {
    const cliente = montar(
      folhaComHolerites([
        h("a"),
        h("b", { colaboradorId: BIA, diferenca: true }),
        h("c", {
          colaboradorId: CAIO,
          leitura: l({ avisos: ["identificado_pelo_nome"] }),
        }),
      ]),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Conferir em lote (3)" }),
    );
    const janela = await screen.findByRole("dialog");
    expect(janela).toHaveTextContent(
      "1 holerite tem aviso ou foi ligado pelo RH",
    );
    fireEvent.click(
      within(janela).getByRole("button", {
        name: "Conferir também os com diferença (1)",
      }),
    );
    await waitFor(() =>
      expect(cliente.mudarSituacao).toHaveBeenCalledWith("f1", {
        ids: ["a", "b"],
        acao: "conferir",
        comDiferenca: true,
      }),
    );
  });

  it("publicar: avisa quem acessa, convida quem falta e manda o motivo da troca", async () => {
    const cliente = montar(
      folhaComHolerites([
        h("a0", { situacao: "no_portal" }),
        h("a", { situacao: "conferido", versao: 2 }),
        h("b", { colaboradorId: BIA, situacao: "conferido" }),
      ]),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Publicar no Portal (2)" }),
    );
    const janela = await screen.findByRole("dialog");
    fireEvent.change(
      within(janela).getByRole("textbox", { name: /Motivo da troca/ }),
      { target: { value: "Valor corrigido" } },
    );
    fireEvent.click(
      within(janela).getByRole("checkbox", { name: /confirme o recebimento/ }),
    );
    fireEvent.click(
      within(janela).getByRole("button", { name: "Convidar 1 e publicar" }),
    );
    await waitFor(() =>
      expect(cliente.publicar).toHaveBeenCalledWith("f1", {
        ids: ["a", "b"],
        avisar: true,
        convidar: true,
        pedirConfirmacao: true,
        motivo: "Valor corrigido",
      }),
    );
    await waitFor(() =>
      expect(onAviso).toHaveBeenCalledWith(
        "1 holerite no Portal",
        "sucesso",
        "1 e-mail de aviso",
      ),
    );
  });

  it("publicar sem convidar nem avisar não manda e-mail", async () => {
    const cliente = montar(
      folhaComHolerites([
        h("a", { situacao: "conferido" }),
        h("b", { colaboradorId: BIA, situacao: "conferido" }),
      ]),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Publicar no Portal (2)" }),
    );
    const janela = await screen.findByRole("dialog");
    fireEvent.click(within(janela).getByRole("checkbox", { name: /Convidar/ }));
    fireEvent.click(within(janela).getByRole("checkbox", { name: /Avisar/ }));
    fireEvent.click(within(janela).getByRole("button", { name: "Publicar" }));
    await waitFor(() =>
      expect(cliente.publicar).toHaveBeenCalledWith("f1", {
        ids: ["a", "b"],
        avisar: false,
        convidar: false,
        pedirConfirmacao: false,
      }),
    );
  });

  it("retirar exige o motivo; o erro fica na janela", async () => {
    const cliente = montar(
      folhaComHolerites([h("a", { situacao: "no_portal" })]),
    );
    cliente.retirar.mockRejectedValueOnce(new Error("x"));
    await acao("Ações de Ana Sintética", /^Retirar do Portal/);
    const janela = await screen.findByRole("dialog");
    const botao = within(janela).getByRole("button", { name: "Retirar" });
    fireEvent.click(botao);
    expect(
      within(janela).getByText("Preencha este campo."),
    ).toBeInTheDocument();
    expect(cliente.retirar).not.toHaveBeenCalled();
    fireEvent.change(within(janela).getByRole("textbox", { name: /Motivo/ }), {
      target: { value: "Pessoa errada" },
    });
    fireEvent.click(botao);
    expect(await within(janela).findByRole("alert")).toHaveTextContent(
      "Não foi possível retirar.",
    );
    fireEvent.click(botao);
    await waitFor(() =>
      expect(cliente.retirar).toHaveBeenLastCalledWith(
        "f1",
        ["a"],
        "Pessoa errada",
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("página sem dono: liga, troca o que a pessoa já tem ou descarta", async () => {
    const cliente = montar(
      folhaComHolerites([
        h("a"),
        h("s", {
          colaboradorId: null,
          paginas: [2],
          leitura: l({ via: null, motivoSemDono: "sem_cpf", sugestoes: [BIA] }),
        }),
      ]),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /^Ligar a alguém/ }),
    );
    let janela = await screen.findByRole("dialog");
    // A sugestão vem primeiro, com a dona da página anterior.
    const daAna = within(janela).getByRole("radio", { name: /Ana/ });
    expect(daAna.closest("label")).toHaveTextContent(/Dona da página anterior/);
    expect(
      within(janela).getByRole("radio", { name: /Bia/ }).closest("label"),
    ).toHaveTextContent(/Nome ou matrícula na página/);
    expect(
      within(janela).getAllByRole("radio").slice(0, 2).includes(daAna),
    ).toBe(true);
    fireEvent.click(daAna);
    expect(
      within(janela).getByRole("button", { name: "Juntar ao holerite atual" }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Trocar pelo desta página" }),
    );
    await waitFor(() =>
      expect(cliente.ligar).toHaveBeenCalledWith("f1", "s", {
        colaboradorId: ANA,
        substituirAtual: true,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /^Descartar:/ }));
    janela = await screen.findByRole("dialog");
    fireEvent.click(within(janela).getByRole("button", { name: "Descartar" }));
    await waitFor(() =>
      expect(cliente.mudarSituacao).toHaveBeenCalledWith("f1", {
        ids: ["s"],
        acao: "descartar",
        motivo: "Página descartada pelo RH",
      }),
    );
  });

  it("baixar todos registra na trilha antes; sem registro, não baixa", async () => {
    const cliente = montar(folhaComHolerites([h("a")]));
    vi.mocked(registrarExportacao).mockRejectedValueOnce(new Error("x"));
    await acao("Mais ações dos holerites", /^Baixar todos/);
    await waitFor(() => expect(onAviso).toHaveBeenCalled());
    expect(cliente.arquivo).not.toHaveBeenCalled();
    vi.mocked(registrarExportacao).mockResolvedValueOnce(undefined);
    await acao("Mais ações dos holerites", /^Baixar todos/);
    await waitFor(() =>
      expect(baixarArquivo).toHaveBeenCalledWith(
        expect.anything(),
        "holerites-2026-12.zip",
        "application/zip",
      ),
    );
    expect(registrarExportacao).toHaveBeenLastCalledWith(
      "folha_de_pagamento",
      "f1",
    );
  });

  it("página com várias pessoas não é ligada a ninguém", async () => {
    montar(
      folhaComHolerites([
        h("s", {
          colaboradorId: null,
          leitura: l({ via: null, motivoSemDono: "listagem" }),
        }),
        h("t", {
          colaboradorId: null,
          paginas: [2],
          leitura: l({ via: null, motivoSemDono: "varias_pessoas_na_pagina" }),
        }),
      ]),
    );
    expect(await screen.findByText("Resumo da folha")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Ver:/ })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^Ligar/ })).toBeNull();
  });

  it("descartar a página sem sair da janela de ligar", async () => {
    montar(
      folhaComHolerites([
        h("s", {
          colaboradorId: null,
          leitura: l({ via: null, motivoSemDono: "sem_cpf" }),
        }),
      ]),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /^Ligar a alguém/ }),
    );
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Descartar a página",
      }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Descartar esta página?" }),
    ).toBeInTheDocument();
  });

  it("acha pelo CPF, sem levar o CPF para a lista", async () => {
    const cliente = montar(folhaComHolerites([h("a")]));
    const busca = await screen.findByRole("searchbox", {
      name: "Buscar pessoa",
    });
    fireEvent.change(busca, { target: { value: "111.444.777-35" } });
    expect(await linhaDe("Bia")).toBeInTheDocument();
    expect(screen.queryByRole("rowheader", { name: /Ana/ })).toBeNull();
    expect(cliente.cadastro).toHaveBeenCalledTimes(1);
  });

  it("desmarcar conferido pela lista; só com retirado, nada a baixar", async () => {
    const cliente = montar(
      folhaComHolerites([
        h("a", { situacao: "conferido" }),
        h("b", { colaboradorId: BIA, situacao: "retirado" }),
      ]),
    );
    await acao("Ações de Ana Sintética", /^Desmarcar conferido/);
    await waitFor(() =>
      expect(cliente.mudarSituacao).toHaveBeenCalledWith("f1", {
        ids: ["a"],
        acao: "desconferir",
      }),
    );
  });

  it("só retirados: “Baixar todos” fica desativado", async () => {
    montar(folhaComHolerites([h("b", { situacao: "retirado" })]));
    fireEvent.keyDown(
      await screen.findByRole("button", { name: "Mais ações dos holerites" }),
      { key: "Enter" },
    );
    expect(
      await screen.findByRole("menuitem", { name: /^Baixar todos/ }),
    ).toHaveAttribute("aria-disabled", "true");
  });

  it("o histórico mostra a versão removida", async () => {
    montar(
      folhaComHolerites([
        h("v1", {
          situacao: "descartado",
          encerradoEm: "2026-12-15T13:00:00.000Z",
          motivo: "Removido pelo RH",
        }),
        h("v2", { versao: 2 }),
      ]),
    );
    await acao("Ações de Ana Sintética", /^Histórico/);
    const painel = await screen.findByRole("dialog");
    expect(within(painel).getByText("Versão 1")).toBeInTheDocument();
    expect(within(painel).getByText(/Removido em/)).toBeInTheDocument();
  });

  it("lembrar só quem acessa o Portal e não abriu", async () => {
    const cliente = montar(
      folhaComHolerites([
        h("a", { situacao: "no_portal" }),
        h("b", { colaboradorId: BIA, situacao: "no_portal" }),
      ]),
    );
    await acao("Mais ações dos holerites", /^Lembrar quem não abriu \(1\)/);
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Enviar lembrete",
      }),
    );
    await waitFor(() =>
      expect(cliente.lembrar).toHaveBeenCalledWith("f1", "mensal"),
    );
    await waitFor(() =>
      expect(onAviso).toHaveBeenCalledWith(
        "1 lembrete enviado",
        "sucesso",
        "1 pessoa não recebeu: falta o acesso ao Portal ou o e-mail.",
      ),
    );
  });
});

describe("T258 — conferência", () => {
  it("diferença: mostra os dois valores e pede a confirmação à parte", async () => {
    const cliente = montar(
      folhaComHolerites([
        h("a", { diferenca: true, leitura: l({ liquido: 240000 }) }),
        h("b", { colaboradorId: BIA }),
      ]),
      { parte: "conferir", colaboradorId: ANA },
    );
    expect(
      await screen.findByRole("heading", { name: "Ana Sintética", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText("1 de 2")).toBeInTheDocument();
    expect(
      screen.getByText(/Líquido a receber: R\$\s100,00 a menos no holerite/),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Conferido mesmo assim" }),
    );
    await waitFor(() =>
      expect(cliente.mudarSituacao).toHaveBeenCalledWith("f1", {
        ids: ["a"],
        acao: "conferir",
        comDiferenca: true,
      }),
    );
    await waitFor(() => expect(rotaAtual.colaboradorId).toBe(BIA));
  });

  it("diferença só nos proventos também pede confirmação e aparece no selo", async () => {
    montar(
      folhaComHolerites([
        h("a", {
          diferenca: true,
          leitura: l({ proventos: 310000, descontos: 60000 }),
        }),
      ]),
      { parte: "conferir", colaboradorId: ANA },
    );
    expect(
      await screen.findByText("Valores diferentes da folha"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Proventos: R\$\s100,00 a mais no holerite/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Líquido a receber:/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Conferido mesmo assim" }),
    ).toBeInTheDocument();
  });

  it("baixa com o nome do tipo do holerite", async () => {
    montar(folhaComHolerites([h("f", { tipo: "ferias" })]), {
      parte: "conferir",
      tipo: "ferias",
      colaboradorId: ANA,
    });
    fireEvent.click(await screen.findByRole("button", { name: "Baixar PDF" }));
    await waitFor(() =>
      expect(baixarArquivo).toHaveBeenCalledWith(
        expect.anything(),
        "ferias-ana-sintetica-2026-12.pdf",
        "application/pdf",
      ),
    );
  });

  it("a última conferida volta à lista", async () => {
    montar(folhaComHolerites([h("a")]), {
      parte: "conferir",
      colaboradorId: ANA,
    });
    fireEvent.click(await screen.findByRole("button", { name: "Conferido" }));
    await waitFor(() => expect(rotaAtual.parte).toBe("lista"));
    expect(onAviso).toHaveBeenCalledWith(
      "Tudo conferido",
      "sucesso",
      expect.any(String),
    );
  });

  it("pessoa sem holerite deste tipo: diz e oferece a lista", async () => {
    montar(folhaComHolerites([h("a")]), {
      parte: "conferir",
      colaboradorId: CAIO,
    });
    expect(
      await screen.findByText(/não tem holerite deste tipo/),
    ).toBeInTheDocument();
  });
});

describe("T258 — envio", () => {
  const folha = (competencia = "12/2026") =>
    pdfDeTeste(
      [
        ["Ana Sintetica", "529.982.247-25"],
        ["Bia Sintetica", "111.444.777-35"],
      ].map(([nome, cpf]) => [
        { t: "Recibo de Pagamento de Salario", x: 50, y: 50 },
        { t: `Competencia: ${competencia}`, x: 50, y: 70 },
        { t: "CNPJ 11.222.333/0001-81", x: 50, y: 90 },
        { t: nome!, x: 50, y: 110 },
        { t: `CPF: ${cpf}`, x: 300, y: 110 },
        { t: "Valor Liquido", x: 300, y: 400 },
        { t: "2.500,00", x: 450, y: 400 },
      ]),
    );
  const escolher = async (bytes: Uint8Array) => {
    fireEvent.change(await screen.findByLabelText("PDFs da contabilidade"), {
      target: { files: [arquivo("folha.pdf", bytes)] },
    });
    expect(await screen.findByText(/2 páginas/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Separar holerites" }));
  };

  it("separa por pessoa, guarda e volta à lista; o CPF não sai do navegador", async () => {
    const cliente = montar(folhaComHolerites([]), { parte: "enviar" });
    await escolher(await folha());
    await waitFor(() => expect(rotaAtual.parte).toBe("lista"));
    const itens = cliente.enviarItem.mock.calls.map((c) => c[4]);
    expect(itens.map((i) => i.colaboradorId).sort()).toEqual([ANA, BIA]);
    expect(JSON.stringify(itens)).not.toMatch(/52998224725|529\.982\.247/);
    expect(onAviso).toHaveBeenCalledWith(
      "2 holerites separados",
      "sucesso",
      undefined,
    );
  });

  it("tirar o primeiro de dois iguais põe o outro no lugar", async () => {
    montar(folhaComHolerites([]), { parte: "enviar" });
    const bytes = await folha();
    fireEvent.change(await screen.findByLabelText("PDFs da contabilidade"), {
      target: { files: [arquivo("um.pdf", bytes), arquivo("dois.pdf", bytes)] },
    });
    expect(await screen.findByText(/Igual a um\.pdf/)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Tirar um.pdf do envio" }),
    );
    expect(await screen.findByText(/2 páginas/)).toBeInTheDocument();
    expect(screen.queryByText(/Igual a/)).toBeNull();
  });

  it("outro mês: pergunta antes; cancelar não envia nada", async () => {
    const cliente = montar(folhaComHolerites([]), { parte: "enviar" });
    await escolher(await folha("11/2026"));
    const janela = await screen.findByRole("dialog", {
      name: /parece ser de novembro de 2026/i,
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Enviar outro arquivo" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(cliente.iniciarEnvio).not.toHaveBeenCalled();
  });

  it("falha ao guardar: mostra quem faltou e reenvia só ele, no mesmo envio", async () => {
    const cliente = montar(folhaComHolerites([]), { parte: "enviar" });
    cliente.enviarItem.mockRejectedValueOnce(new ErroDaFolha(409, {}));
    await escolher(await folha());
    const lista = await screen.findByRole("list", {
      name: "O que não foi guardado",
    });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(1);
    const idQueFalhou = cliente.enviarItem.mock.calls[0]![2];
    fireEvent.click(screen.getByRole("button", { name: "Enviar de novo" }));
    await waitFor(() => expect(rotaAtual.parte).toBe("lista"));
    expect(cliente.iniciarEnvio).toHaveBeenCalledTimes(1);
    expect(cliente.enviarItem).toHaveBeenCalledTimes(3);
    expect(cliente.enviarItem.mock.calls[2]![2]).toBe(idQueFalhou);
  });
});

describe("T258 — PDF de uma pessoa", () => {
  const semAna = () => folhaComHolerites([h("b", { colaboradorId: BIA })]);
  const escolher = async (cpf: string | null) => {
    const bytes = await pdfDeTeste([
      [
        { t: "Recibo de Pagamento de Salario 12/2026", x: 50, y: 50 },
        ...(cpf ? [{ t: `CPF: ${cpf}`, x: 50, y: 110 }] : []),
      ],
    ]);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Enviar o holerite de Ana Sintética",
      }),
    );
    const janela = await screen.findByRole("dialog");
    fireEvent.change(within(janela).getByLabelText("PDF do holerite"), {
      target: { files: [arquivo("um.pdf", bytes)] },
    });
    return janela;
  };

  it("de outra pessoa não passa; dá para ligar a quem ele é", async () => {
    const cliente = montar(semAna());
    const janela = await escolher("111.444.777-35");
    expect(await within(janela).findByRole("alert")).toHaveTextContent(
      "Este PDF é de Bia Sintética.",
    );
    expect(
      within(janela).getByRole("button", { name: "Enviar para conferência" }),
    ).toBeDisabled();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Ligar a Bia Sintética" }),
    );
    await waitFor(() => expect(cliente.enviarItem).toHaveBeenCalledTimes(1));
    expect(cliente.enviarItem.mock.calls[0]![4]).toMatchObject({
      colaboradorId: BIA,
      leitura: { via: "cpf" },
    });
  });

  it("sem identificação: só depois de a pessoa confirmar", async () => {
    const cliente = montar(semAna());
    const janela = await escolher(null);
    const marca = await within(janela).findByRole("checkbox", {
      name: /Conferi: este PDF é de Ana/,
    });
    const enviar = within(janela).getByRole("button", {
      name: "Enviar para conferência",
    });
    expect(enviar).toBeDisabled();
    fireEvent.click(marca);
    fireEvent.click(enviar);
    await waitFor(() => expect(cliente.enviarItem).toHaveBeenCalledTimes(1));
    expect(cliente.iniciarEnvio.mock.calls[0]![1]).toMatchObject({
      origem: "individual",
    });
    expect(cliente.enviarItem.mock.calls[0]![4]).toMatchObject({
      colaboradorId: ANA,
      leitura: { via: "rh", motivoSemDono: null },
    });
  });
});
