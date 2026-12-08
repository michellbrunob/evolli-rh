/**
 * T238 — telas do Suporte com um cliente falso: lista e vazio (R-174 a
 * R-179), abrir chamado (R-180), conversa, avisos, resposta e avaliação
 * (R-183 a R-188), não encontrado (R-190), caixa da equipe (R-191) e a
 * janela do WhatsApp (R-187). Dados sintéticos.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ClienteDoSuporte,
  type DetalheDoChamado,
  ErroDoSuporte,
  type ListaDeChamados,
  type MensagemDoChamado,
  type ResumoDoChamado,
} from "../../api/suporteClient";
import { SuporteModulo } from "./SuporteModulo";

const resumo = (p: Partial<ResumoDoChamado> = {}): ResumoDoChamado => ({
  numero: 7,
  assunto: "Dúvida em Colaboradores",
  tipo: "duvida",
  area: "colaboradores",
  relato: "Como importo a planilha de colaboradores?",
  situacao: "com_a_equipe",
  criadoEm: "2026-12-07T13:00:00.000Z",
  ultimaMensagemEm: "2026-12-08T13:00:00.000Z",
  ultimaMensagemAutor: "equipe",
  resolvidoEm: null,
  encerradoEm: null,
  avaliacaoPedida: false,
  avaliacaoNota: null,
  respostaNova: false,
  ...p,
});

const msg = (i: number, p: Partial<MensagemDoChamado> = {}) => ({
  id: `m${i}`,
  autor: (i % 2 === 0 ? "usuario" : "equipe") as "usuario" | "equipe",
  autorNome: i % 2 === 0 ? "Você" : "Equipe de suporte",
  texto: `Mensagem ${i}`,
  criadaEm: "2026-12-08T13:00:00.000Z",
  anexos: [],
  ...p,
});

const detalhe = (p: Partial<DetalheDoChamado> = {}): DetalheDoChamado => {
  const { solicitante: _s, ...base } = resumo();
  void _s;
  return {
    ...base,
    tipoNome: "Dúvida",
    areaNome: "Colaboradores",
    email: "rh@example.test",
    telefone: null,
    avaliacaoComentario: null,
    equipe: false,
    mensagens: [msg(0), msg(1)],
    ...p,
  };
};

function clienteFalso(
  lista: Partial<ListaDeChamados> = {},
  d: DetalheDoChamado = detalhe(),
): ClienteDoSuporte {
  return {
    contato: vi.fn(async () => ({
      whatsapp: null,
      whatsappLink: null,
      tutoriaisUrl: null,
    })),
    listar: vi.fn(async () => ({
      equipe: false,
      email: "rh@example.test",
      telefoneSugerido: null,
      chamados: [],
      ...lista,
    })),
    abrir: vi.fn(async () => ({ numero: 8 })),
    detalhe: vi.fn(async () => d),
    responder: vi.fn(async (_n, p) =>
      detalhe({
        ...d,
        situacao: "com_a_equipe",
        ultimaMensagemEm: "2026-12-08T14:00:00.000Z",
        mensagens: [...d.mensagens, msg(9, { texto: p.texto })],
      }),
    ),
    alterarSituacao: vi.fn(async (_n, s) => ({ ...d, situacao: s })),
    avaliar: vi.fn(async (_n, nota, comentario) => ({
      ...d,
      avaliacaoNota: nota,
      avaliacaoComentario: comentario ?? d.avaliacaoComentario,
    })),
    descartarAnexo: vi.fn(async () => undefined),
    enderecoDoAnexo: (id: string) => `/v1/suporte/anexos/${id}/arquivo`,
    enviarAnexo: vi.fn(async (f: File) => ({
      id: `a-${f.name}`,
      nome: f.name,
      formato: "png",
      tamanhoBytes: f.size,
    })),
    configuracao: vi.fn(),
    salvarConfiguracao: vi.fn(),
    avaliarPeloLink: vi.fn(),
  } as unknown as ClienteDoSuporte;
}

function irPara(hash: string) {
  window.history.replaceState(null, "", hash);
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-08T15:00:00.000Z"));
  irPara("#/suporte");
});
afterEach(() => {
  vi.useRealTimers();
  window.history.replaceState(null, "", window.location.pathname);
});

describe("lista (R-174 a R-179)", () => {
  it("vazio: convite, sem o botão do cabeçalho; sem contato, sem atalhos", async () => {
    render(<SuporteModulo cliente={clienteFalso()} />);
    expect(
      await screen.findByRole("heading", {
        name: "Nenhum chamado aberto ainda",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Abrir chamado" }),
    ).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "WhatsApp" })).toBeNull();
    expect(screen.queryByRole("link", { name: /tutoriais/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Abrir chamado" }));
    expect(window.location.hash).toBe("#/suporte/novo");
  });

  it("abas com contagem, resposta nova, busca e a aba Resolvidos", async () => {
    const cliente = clienteFalso({
      chamados: [
        resumo({ numero: 3, respostaNova: true }),
        resumo({
          numero: 2,
          assunto: "Problema em Calendário",
          situacao: "aguardando_usuario",
          ultimaMensagemAutor: "usuario",
        }),
        resumo({
          numero: 1,
          assunto: "Sugestão em Dashboard",
          situacao: "resolvido",
          resolvidoEm: "2026-12-06T12:00:00.000Z",
          avaliacaoPedida: true,
        }),
      ],
    });
    render(<SuporteModulo cliente={cliente} />);
    const andamento = await screen.findByRole("button", {
      name: "Em andamento 2",
    });
    expect(andamento).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Resolvidos 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Todos 3" })).toBeTruthy();
    expect(
      screen.getByRole("row", {
        name: "Chamado #3: Dúvida em Colaboradores (resposta nova)",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText("Aguardando sua resposta").length,
    ).toBeGreaterThan(0);

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "calendario" },
    });
    expect(screen.queryByRole("row", { name: /Chamado #3/ })).toBeNull();
    expect(screen.getByRole("row", { name: /Chamado #2/ })).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "nada disso" },
    });
    expect(
      screen.getByText("Nenhum chamado encontrado nesta busca."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: "Resolvidos 1" }));
    expect(
      screen.getByRole("columnheader", { name: "Concluído em" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("columnheader", { name: "Sua avaliação" }),
    ).toBeTruthy();
    expect(screen.getByText("Avaliar")).toBeInTheDocument();

    fireEvent.keyDown(screen.getByRole("row", { name: /Chamado #1/ }), {
      key: "Enter",
    });
    expect(window.location.hash).toBe("#/suporte/1");
  });

  it("falha ao carregar convida a atualizar", async () => {
    const cliente = clienteFalso();
    vi.mocked(cliente.listar).mockRejectedValueOnce(new Error("rede"));
    render(<SuporteModulo cliente={cliente} />);
    fireEvent.click(await screen.findByRole("button", { name: "Atualizar" }));
    expect(
      await screen.findByRole("heading", {
        name: "Nenhum chamado aberto ainda",
      }),
    ).toBeInTheDocument();
  });

  it("WhatsApp e tutoriais configurados: janela antes de sair (R-187)", async () => {
    const cliente = clienteFalso({ chamados: [resumo()] });
    vi.mocked(cliente.contato).mockResolvedValue({
      whatsapp: "11987654321",
      whatsappLink: "https://wa.me/5511987654321",
      tutoriaisUrl: "https://ajuda.example.test",
    });
    render(<SuporteModulo cliente={cliente} />);
    expect(
      await screen.findByRole("link", { name: "Tutoriais" }),
    ).toHaveAttribute("href", "https://ajuda.example.test");
    fireEvent.click(screen.getByRole("button", { name: "WhatsApp" }));
    const janela = await screen.findByRole("dialog", {
      name: "Conversar pelo WhatsApp?",
    });
    expect(within(janela).getByText("(11) 98765-4321")).toBeInTheDocument();
    expect(
      within(janela).getByText(/não fica no histórico/),
    ).toBeInTheDocument();
    expect(
      within(janela).getByRole("link", { name: "Abrir WhatsApp" }),
    ).toHaveAttribute("href", "https://wa.me/5511987654321");
  });
});

describe("abrir chamado (R-180)", () => {
  it("erros só depois da tentativa; envia e abre o chamado com o aviso", async () => {
    irPara("#/suporte/novo?area=calendario");
    const cliente = clienteFalso({ telefoneSugerido: "11987654321" });
    render(<SuporteModulo cliente={cliente} />);
    expect(
      await screen.findByRole("heading", { name: "Abrir chamado" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Escolha o tipo do chamado.")).toBeNull();
    expect(screen.getByLabelText("E-mail")).toHaveValue("rh@example.test");
    expect(screen.getByLabelText("E-mail")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Telefone")).toHaveValue("(11) 98765-4321");
    expect(
      screen.getByRole("combobox", { name: /Área do sistema/ }),
    ).toHaveTextContent("Calendário");

    fireEvent.click(screen.getByRole("button", { name: "Enviar chamado" }));
    expect(
      await screen.findByText("Escolha o tipo do chamado."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Conte com pelo menos 10 caracteres."),
    ).toBeInTheDocument();
    expect(screen.getByText("Confira 2 campos.")).toBeInTheDocument();
    expect(cliente.abrir).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("combobox", { name: /Tipo/ }));
    fireEvent.click(screen.getByRole("option", { name: /^Problema/ }));
    fireEvent.change(screen.getByLabelText(/Relato/), {
      target: { value: "O calendário não abre no celular." },
    });
    expect(screen.getByText("33/2.000")).toBeInTheDocument();
    const arquivo = new File(["x"], "print.png", { type: "image/png" });
    const entrada = document.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    await act(async () => {
      fireEvent.change(entrada, { target: { files: [arquivo] } });
    });
    expect(await screen.findByText("print.png")).toBeInTheDocument();
    expect(screen.getByText(/Cabem mais 4 arquivos/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Enviar chamado" }));
    await waitFor(() => expect(cliente.abrir).toHaveBeenCalled());
    expect(vi.mocked(cliente.abrir).mock.calls[0]![0]).toEqual({
      tipo: "problema",
      area: "calendario",
      relato: "O calendário não abre no celular.",
      telefone: "11987654321",
      anexoIds: ["a-print.png"],
    });
    await waitFor(() => expect(window.location.hash).toBe("#/suporte/8"));
    expect(await screen.findByText("Chamado #8 aberto.")).toBeInTheDocument();
  });

  it("recusa do servidor aparece no campo", async () => {
    irPara("#/suporte/novo?tipo=duvida&area=outro");
    const cliente = clienteFalso();
    vi.mocked(cliente.abrir).mockRejectedValueOnce(
      new ErroDoSuporte(422, {
        codigo: "campos_recusados",
        camposDoSuporte: { telefone: "telefone_invalido" },
      }),
    );
    render(<SuporteModulo cliente={cliente} />);
    fireEvent.change(await screen.findByLabelText(/Relato/), {
      target: { value: "Uma dúvida sintética qualquer." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar chamado" }));
    expect(
      await screen.findByText("Telefone com DDD, 10 ou 11 dígitos."),
    ).toBeInTheDocument();
  });
});

describe("chamado (R-183 a R-190)", () => {
  it("conversa com separador e recorte; aviso de aguardando; responder", async () => {
    irPara("#/suporte/7");
    const mensagens = Array.from({ length: 9 }, (_, i) =>
      msg(i, {
        criadaEm:
          i === 0 ? "2026-12-07T13:00:00.000Z" : "2026-12-08T13:00:00.000Z",
      }),
    );
    const cliente = clienteFalso(
      {},
      detalhe({ situacao: "aguardando_usuario", mensagens }),
    );
    render(<SuporteModulo cliente={cliente} />);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Dúvida em Colaboradores",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/#7 · aberto em 07\/12\/2026, 10:00/)).toBeTruthy();
    expect(screen.getByText(/encerrado\.?$/, { selector: "p" })).toBeTruthy();
    expect(screen.getByText("Ontem")).toBeInTheDocument();
    expect(screen.getByText("Hoje")).toBeInTheDocument();
    expect(screen.getByText("Mensagem 0")).toBeInTheDocument();
    expect(screen.queryByText("Mensagem 3")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Mostrar 4 mensagens anteriores" }),
    );
    expect(screen.getByText("Mensagem 3")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Sua mensagem"), {
      target: { value: "Segue o que pediram." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar resposta" }));
    await waitFor(() =>
      expect(cliente.responder).toHaveBeenCalledWith(7, {
        texto: "Segue o que pediram.",
      }),
    );
    expect(await screen.findByText("Segue o que pediram.")).toBeInTheDocument();
    expect(screen.getByLabelText("Sua mensagem")).toHaveValue("");
  });

  it("encerrado: sem resposta, com Abrir chamado", async () => {
    irPara("#/suporte/7");
    render(
      <SuporteModulo
        cliente={clienteFalso(
          {},
          detalhe({
            situacao: "encerrado",
            encerradoEm: "2026-12-08T12:00:00.000Z",
          }),
        )}
      />,
    );
    expect(
      await screen.findByRole("heading", {
        name: "Este chamado foi encerrado",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Sua mensagem")).toBeNull();
    expect(screen.getByText("Encerrado em")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Abrir chamado" }));
    expect(window.location.hash).toBe("#/suporte/novo");
  });

  it("avaliação: nota, comentário opcional e Trocar nota (R-188)", async () => {
    irPara("#/suporte/7");
    const cliente = clienteFalso(
      {},
      detalhe({
        situacao: "resolvido",
        resolvidoEm: "2026-12-08T12:00:00.000Z",
        avaliacaoPedida: true,
      }),
    );
    render(<SuporteModulo cliente={cliente} />);
    expect(
      await screen.findByRole("heading", { name: "Como foi o atendimento?" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bom" }));
    await waitFor(() => expect(cliente.avaliar).toHaveBeenCalledWith(7, 4));
    fireEvent.change(
      await screen.findByLabelText("Comentário sobre o atendimento"),
      { target: { value: "Rápido e claro." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Enviar comentário" }));
    await waitFor(() =>
      expect(cliente.avaliar).toHaveBeenLastCalledWith(7, 4, "Rápido e claro."),
    );
    expect(
      await screen.findByRole("heading", { name: "Sua avaliação: Bom" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Rápido e claro.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Trocar nota" }));
    expect(screen.getByRole("button", { name: "Bom" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("não encontrado (R-190)", async () => {
    irPara("#/suporte/99");
    const cliente = clienteFalso();
    vi.mocked(cliente.detalhe).mockRejectedValueOnce(
      new ErroDoSuporte(404, {}),
    );
    render(<SuporteModulo cliente={cliente} />);
    expect(
      await screen.findByRole("heading", { name: "Chamado não encontrado" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/#99/)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Voltar para Suporte" }),
    );
    expect(window.location.hash).toBe("#/suporte");
  });
});

describe("caixa da equipe (R-191)", () => {
  it("lista com solicitante e empresa; sem abrir chamado", async () => {
    render(
      <SuporteModulo
        cliente={clienteFalso({
          equipe: true,
          chamados: [
            resumo({ solicitante: "Ana Sintética", empresa: "Empresa Teste" }),
          ],
        })}
      />,
    );
    expect(
      await screen.findByRole("columnheader", { name: "Solicitante" }),
    ).toBeTruthy();
    expect(screen.getByText("Ana Sintética")).toBeInTheDocument();
    expect(screen.getByText("Empresa Teste")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Abrir chamado" })).toBeNull();
  });

  it("no chamado: troca de situação, dados de quem abriu e situação na resposta", async () => {
    irPara("#/suporte/7");
    const cliente = clienteFalso(
      { equipe: true },
      detalhe({
        equipe: true,
        situacao: "recebido",
        telefone: "11987654321",
        solicitante: { nome: "Ana Sintética", email: "rh@example.test" },
        empresa: "Empresa Teste",
        mensagens: [msg(0, { autorNome: "Ana Sintética" })],
      }),
    );
    render(<SuporteModulo cliente={cliente} />);
    expect(await screen.findByText("(11) 98765-4321")).toBeInTheDocument();
    expect(screen.getByText("Empresa Teste")).toBeInTheDocument();
    // A equipe não vê o aviso de "Recebemos seu chamado".
    expect(screen.queryByText(/Recebemos seu chamado/)).toBeNull();

    fireEvent.click(screen.getByRole("combobox", { name: "Situação" }));
    fireEvent.click(screen.getByRole("option", { name: "Em correção" }));
    await waitFor(() =>
      expect(cliente.alterarSituacao).toHaveBeenCalledWith(7, "em_correcao"),
    );

    fireEvent.change(screen.getByLabelText("Sua mensagem"), {
      target: { value: "Corrigido, pode testar." },
    });
    fireEvent.click(screen.getByRole("combobox", { name: "Depois de enviar" }));
    fireEvent.click(screen.getByRole("option", { name: "Resolvido" }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar resposta" }));
    await waitFor(() =>
      expect(cliente.responder).toHaveBeenCalledWith(7, {
        texto: "Corrigido, pode testar.",
        situacao: "resolvido",
      }),
    );
  });
});
