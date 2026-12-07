/**
 * T234 — fatia 2 da tela: criação rápida ancorada e janela completa (R-10),
 * repetição (R-11), série (R-12), detalhe (R-13), "Toda a empresa" no Mural
 * com o limite de 20 (R-14), Feriado (R-18) e Registrar ausência (R-19).
 * Cliente falso, dados sintéticos e relógio fixo em 07/12/2026.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ErroDoCalendario,
  type PeriodoDoCalendarioApi,
} from "../../api/calendarioClient";
import type { ServicoDeAusencias } from "../pessoas/ferias/tiposAusencia";
import { clienteFalso, evento, periodo } from "./calendarioDeTeste";
import { CalendarioModulo, type ServicoDeFeriados } from "./CalendarioModulo";

const agora = () => new Date("2026-12-07T13:00:00Z");

const SEMANAL = {
  tipo: "semanal" as const,
  intervalo: 1,
  dias: [1],
  ate: null,
  vezes: 10,
};

const DADOS = periodo({
  eventos: [
    evento({
      id: "orc",
      chave: "orc",
      data: "2026-12-07",
      inicio: "09:00",
      fim: "09:30",
      titulo: "Revisão do orçamento",
      local: "https://exemplo.test/sala",
      online: true,
      participantes: [{ tipo: "colaborador", id: "c1", nome: "Ana Teste" }],
    }),
    evento({
      id: "comite",
      chave: "comite|2026-12-14",
      data: "2026-12-14",
      dataOcorrencia: "2026-12-14",
      dataSerie: "2026-12-07",
      inicio: "10:00",
      fim: "11:00",
      titulo: "Comitê semanal",
      recorrencia: SEMANAL,
    }),
    evento({
      id: "p1",
      chave: "mural:p1",
      tipo: "evento",
      origem: "mural",
      publicacaoId: "p1",
      data: "2026-12-09",
      inicio: "15:00",
      fim: "16:00",
      titulo: "Café de fim de ano",
      visibilidade: "empresa",
      ehMeu: false,
      autor: { id: "u9", nome: "Outra Pessoa" },
      presencas: { vou: 3, talvez: 1, naoVou: 0 },
    }),
    evento({
      id: "rel",
      chave: "rel|2026-12-16",
      tipo: "tarefa",
      data: "2026-12-16",
      dataOcorrencia: "2026-12-16",
      dataSerie: "2026-12-02",
      inicio: null,
      fim: null,
      titulo: "Relatório da folha",
      prioridade: "alta",
      recorrencia: { ...SEMANAL, dias: [3], vezes: 5 },
    }),
    evento({
      id: "alheio",
      chave: "alheio",
      data: "2026-12-11",
      titulo: "Reunião de outra pessoa",
      ehMeu: false,
      autor: { id: "u9", nome: "Outra Pessoa" },
    }),
  ],
});

function servicoDeAusenciasFalso() {
  return {
    listar: vi.fn(),
    registrar: vi.fn(),
    simular: vi.fn(() => new Promise(() => undefined)),
    aprovar: vi.fn(),
    recusar: vi.fn(),
    cancelar: vi.fn(),
    buscarPessoas: vi.fn(() => Promise.resolve([])),
  } as unknown as ServicoDeAusencias;
}

function montar(
  dados: PeriodoDoCalendarioApi = DADOS,
  extra: Partial<Parameters<typeof CalendarioModulo>[0]> = {},
) {
  const cliente = clienteFalso(dados);
  const servicoDeFeriados = {
    unidades: vi.fn(() =>
      Promise.resolve([
        { id: "un1", nome: "Unidade Centro" },
      ] as unknown as Awaited<ReturnType<ServicoDeFeriados["unidades"]>>),
    ),
    criar: vi.fn(() => Promise.resolve({})),
  };
  const onVerNoMural = vi.fn();
  render(
    <CalendarioModulo
      cliente={cliente}
      empresaId="emp-1"
      agora={agora}
      servicoDeAusencias={servicoDeAusenciasFalso()}
      servicoDeFeriados={servicoDeFeriados}
      onVerNoMural={onVerNoMural}
      {...extra}
    />,
  );
  return { cliente, servicoDeFeriados, onVerNoMural };
}

const celula = (dia: string) =>
  document.querySelector<HTMLElement>(`td[data-dia="${dia}"]`)!;

async function abrirRapida(dia: string) {
  await screen.findByRole("table");
  fireEvent.click(celula(dia));
  return screen.getByRole("dialog", { name: "Novo evento" });
}

async function abrirDetalhe(titulo: string, dia: string) {
  await screen.findByRole("table");
  fireEvent.click(
    within(celula(dia)).getByRole("button", { name: new RegExp(titulo) }),
  );
  return screen.getByRole("dialog", { name: titulo });
}

async function abrirJanelaNova() {
  await screen.findByRole("table");
  fireEvent.click(screen.getByRole("button", { name: /^Novo evento/ }));
  return screen.findByRole("dialog", { name: "Novo evento" });
}

function escolherNaLista(combobox: HTMLElement, rotulo: string) {
  fireEvent.click(combobox);
  fireEvent.click(screen.getByRole("option", { name: rotulo }));
}

describe("T234 — criação rápida (R-10)", () => {
  it("salva com o que foi preenchido, avisa e lê o período de novo", async () => {
    const { cliente } = montar();
    const rapida = await abrirRapida("2026-12-15");
    expect(within(rapida).getByLabelText(/^Título/)).toHaveFocus();
    fireEvent.change(within(rapida).getByLabelText(/^Título/), {
      target: { value: "Conversa de carreira" },
    });
    fireEvent.change(within(rapida).getByLabelText(/^Local/), {
      target: { value: "Sala 3" },
    });
    fireEvent.click(within(rapida).getByRole("radio", { name: "Só eu" }));
    fireEvent.click(within(rapida).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.criarEvento).toHaveBeenCalledTimes(1));
    expect(cliente.criarEvento.mock.calls[0]![0]).toEqual({
      tipo: "reuniao",
      titulo: "Conversa de carreira",
      data: "2026-12-15",
      inicio: "09:00",
      fim: "10:00",
      local: "Sala 3",
      anotacao: null,
      visibilidade: "privado",
      prioridade: null,
      recorrencia: {
        tipo: "nenhuma",
        intervalo: 1,
        dias: null,
        ate: null,
        vezes: null,
      },
      participantes: { usuarioIds: [], colaboradorIds: [] },
    });
    expect(await screen.findByText("Evento criado.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Novo evento" })).toBeNull();
    await waitFor(() => expect(cliente.periodo).toHaveBeenCalledTimes(2));
  });

  it("título obrigatório: avisa no campo e não envia", async () => {
    const { cliente } = montar();
    const rapida = await abrirRapida("2026-12-15");
    fireEvent.click(within(rapida).getByRole("button", { name: "Salvar" }));
    expect(
      within(rapida).getByText("Dê um título ao evento."),
    ).toBeInTheDocument();
    expect(within(rapida).getByLabelText(/^Título/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(cliente.criarEvento).not.toHaveBeenCalled();
  });

  it("hoje começa na próxima hora cheia; o fim acompanha o início", async () => {
    montar();
    const rapida = await abrirRapida("2026-12-07");
    expect(within(rapida).getByLabelText(/^Início/)).toHaveValue("11:00");
    expect(within(rapida).getByLabelText(/^Fim/)).toHaveValue("12:00");
    fireEvent.change(within(rapida).getByLabelText(/^Início/), {
      target: { value: "14:30" },
    });
    expect(within(rapida).getByLabelText(/^Fim/)).toHaveValue("15:30");
  });

  it("Mais opções leva o que já foi preenchido para a janela completa", async () => {
    montar();
    const rapida = await abrirRapida("2026-12-15");
    fireEvent.change(within(rapida).getByLabelText(/^Título/), {
      target: { value: "Planejamento" },
    });
    fireEvent.click(
      within(rapida).getByRole("button", { name: "Mais opções" }),
    );
    const janela = await screen.findByRole("dialog", { name: "Novo evento" });
    expect(within(janela).getByLabelText(/^Título/)).toHaveValue(
      "Planejamento",
    );
    expect(within(janela).getByLabelText(/^Data/)).toHaveValue("2026-12-15");
    expect(
      within(janela).getByRole("combobox", { name: "Repetir" }),
    ).toBeInTheDocument();
  });

  it("Escape fecha a criação rápida sem enviar", async () => {
    const { cliente } = montar();
    const rapida = await abrirRapida("2026-12-15");
    fireEvent.keyDown(within(rapida).getByLabelText(/^Título/), {
      key: "Escape",
    });
    expect(screen.queryByRole("dialog", { name: "Novo evento" })).toBeNull();
    expect(cliente.criarEvento).not.toHaveBeenCalled();
  });

  it("Ausência abre o registro de ausência de Férias e ausências (R-19)", async () => {
    montar();
    const rapida = await abrirRapida("2026-12-15");
    fireEvent.click(within(rapida).getByRole("button", { name: "Ausência" }));
    expect(
      await screen.findByRole("dialog", { name: "Registrar ausência" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Novo evento" })).toBeNull();
  });
});

describe("T234 — janela completa, pessoas e repetição (R-10, R-11)", () => {
  it("participantes: busca sem acento, ficha removível e envio separado", async () => {
    const { cliente } = montar();
    const janela = await abrirJanelaNova();
    fireEvent.change(within(janela).getByLabelText(/^Título/), {
      target: { value: "Alinhamento" },
    });
    const busca = within(janela).getByRole("combobox", {
      name: "Participantes",
    });
    await waitFor(() => expect(cliente.pessoas).toHaveBeenCalled());
    fireEvent.change(busca, { target: { value: "agata" } });
    fireEvent.mouseDown(
      await within(janela).findByRole("option", { name: /Conta Ágata/ }),
    );
    fireEvent.change(busca, { target: { value: "julio" } });
    fireEvent.mouseDown(
      within(janela).getByRole("option", { name: /Júlio Modelo/ }),
    );
    expect(
      within(janela).getByText("2 pessoas escolhidas de até 50."),
    ).toBeInTheDocument();
    fireEvent.click(
      within(janela).getByRole("button", { name: "Remover Júlio Modelo" }),
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.criarEvento).toHaveBeenCalled());
    expect(cliente.criarEvento.mock.calls[0]![0]).toMatchObject({
      participantes: { usuarioIds: ["u2"], colaboradorIds: [] },
    });
  });

  it("tarefa: prazo, prioridade, pessoas relacionadas só colaboradores, sem local", async () => {
    const { cliente } = montar();
    const janela = await abrirJanelaNova();
    fireEvent.click(within(janela).getByRole("radio", { name: "Tarefa" }));
    expect(within(janela).getByLabelText(/^Prazo/)).toBeInTheDocument();
    expect(within(janela).queryByLabelText(/^Local/)).toBeNull();
    expect(within(janela).queryByLabelText(/^Início/)).toBeNull();
    expect(
      within(janela).getByRole("radio", { name: "Toda a empresa" }),
    ).toBeDisabled();
    expect(
      within(janela).getByText("Tarefas não vão para o Mural."),
    ).toBeInTheDocument();
    const busca = within(janela).getByRole("combobox", {
      name: "Pessoas relacionadas",
    });
    await waitFor(() => expect(cliente.pessoas).toHaveBeenCalled());
    fireEvent.change(busca, { target: { value: "a" } });
    const opcoes = await within(janela).findAllByRole("option");
    expect(opcoes.map((o) => o.textContent)).not.toContainEqual(
      expect.stringContaining("Conta Ágata"),
    );
    fireEvent.click(within(janela).getByRole("radio", { name: "Alta" }));
    fireEvent.change(within(janela).getByLabelText(/^Título/), {
      target: { value: "Fechar a folha" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.criarEvento).toHaveBeenCalled());
    expect(cliente.criarEvento.mock.calls[0]![0]).toMatchObject({
      tipo: "tarefa",
      prioridade: "alta",
      inicio: null,
      fim: null,
      local: null,
    });
    expect(await screen.findByText("Tarefa criada.")).toBeInTheDocument();
  });

  it("Personalizar: a cada semana, dias marcados, termina depois de N vezes, com o resumo", async () => {
    const { cliente } = montar();
    const janela = await abrirJanelaNova();
    fireEvent.change(within(janela).getByLabelText(/^Título/), {
      target: { value: "Ritual" },
    });
    escolherNaLista(
      within(janela).getByRole("combobox", { name: "Repetir" }),
      "Toda semana na segunda",
    );
    expect(
      within(janela).getByText(
        "Sem data final, a série vai por 2 anos: 105 vezes, a última em 04/12/2028.",
      ),
    ).toBeInTheDocument();
    escolherNaLista(
      within(janela).getByRole("combobox", { name: "Repetir" }),
      "Personalizar…",
    );
    fireEvent.click(within(janela).getByRole("button", { name: "quarta" }));
    fireEvent.click(within(janela).getByRole("radio", { name: "Depois de" }));
    fireEvent.change(within(janela).getByLabelText("Número de vezes"), {
      target: { value: "3" },
    });
    expect(
      within(janela).getByText("Datas: 07/12/2026, 09/12/2026 e 14/12/2026."),
    ).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole("button", { name: "segunda" }));
    fireEvent.click(within(janela).getByRole("button", { name: "quarta" }));
    expect(
      within(janela).getByText("Escolha ao menos um dia da semana."),
    ).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole("button", { name: "sexta" }));
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.criarEvento).toHaveBeenCalled());
    expect(cliente.criarEvento.mock.calls[0]![0].recorrencia).toEqual({
      tipo: "semanal",
      intervalo: 1,
      dias: [5],
      ate: null,
      vezes: 3,
    });
  });

  it("a data final da repetição precisa ser escolhida (no início ou depois)", async () => {
    const { cliente } = montar();
    const janela = await abrirJanelaNova();
    fireEvent.change(within(janela).getByLabelText(/^Título/), {
      target: { value: "Ritual" },
    });
    escolherNaLista(
      within(janela).getByRole("combobox", { name: "Repetir" }),
      "Personalizar…",
    );
    fireEvent.click(within(janela).getByRole("radio", { name: "Em" }));
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    expect(
      within(janela).getAllByText(
        "A data final da repetição não pode ser antes do início.",
      ).length,
    ).toBeGreaterThan(0);
    expect(cliente.criarEvento).not.toHaveBeenCalled();
  });

  it("recusa do servidor com campos: a mensagem aparece no campo e a janela fica", async () => {
    const { cliente } = montar();
    cliente.criarEvento.mockRejectedValueOnce(
      new ErroDoCalendario(422, {
        codigo: "dados_invalidos",
        mensagem: "Revise os campos destacados.",
        camposDoCalendario: [
          { campo: "local", mensagem: "O local pode ter até 300 caracteres." },
        ],
      }),
    );
    const janela = await abrirJanelaNova();
    fireEvent.change(within(janela).getByLabelText(/^Título/), {
      target: { value: "Alinhamento" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    expect(
      await within(janela).findByText("O local pode ter até 300 caracteres."),
    ).toBeInTheDocument();
    expect(
      within(janela).getByText("Revise os campos destacados."),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Novo evento" })).toBe(janela);
  });
});

describe("T234 — Toda a empresa no Mural (R-14)", () => {
  it("publica no Mural: com horário, sem repetição e sem participantes", async () => {
    const { cliente } = montar();
    const janela = await abrirJanelaNova();
    fireEvent.change(within(janela).getByLabelText(/^Título/), {
      target: { value: "Palestra" },
    });
    fireEvent.click(within(janela).getByLabelText("Dia inteiro"));
    fireEvent.click(
      within(janela).getByRole("radio", { name: "Toda a empresa" }),
    );
    expect(within(janela).getByLabelText("Dia inteiro")).not.toBeChecked();
    expect(
      within(janela).getByRole("combobox", { name: "Repetir" }),
    ).toBeDisabled();
    expect(
      within(janela).getByText("No Mural, o evento não se repete."),
    ).toBeInTheDocument();
    expect(
      within(janela).queryByRole("combobox", { name: "Participantes" }),
    ).toBeNull();
    fireEvent.change(within(janela).getByLabelText("Texto no Mural"), {
      target: { value: "Todos convidados." },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.publicarNoMural).toHaveBeenCalled());
    expect(cliente.publicarNoMural.mock.calls[0]![0]).toEqual({
      titulo: "Palestra",
      data: "2026-12-07",
      inicio: "11:00",
      fim: "12:00",
      local: null,
      texto: "Todos convidados.",
    });
    expect(cliente.criarEvento).not.toHaveBeenCalled();
    expect(
      await screen.findByText("Evento publicado no Mural do Portal."),
    ).toBeInTheDocument();
  });

  it("Mural desligado: Toda a empresa indisponível, com o motivo", async () => {
    montar(
      periodo({ mural: { ligado: false, eventosFuturos: 0, proximos: [] } }),
    );
    const janela = await abrirJanelaNova();
    expect(
      within(janela).getByRole("radio", { name: "Toda a empresa" }),
    ).toBeDisabled();
    expect(
      within(janela).getByText(
        "O Mural do Portal não está disponível para esta empresa.",
      ),
    ).toBeInTheDocument();
  });

  it("no limite de 20: lista os 3 próximos com Excluir e salva para a Equipe de RH", async () => {
    const proximos = [
      { publicacaoId: "m1", data: "2026-12-10", titulo: "Evento A", vou: 2 },
      { publicacaoId: "m2", data: "2026-12-11", titulo: "Evento B", vou: 1 },
      { publicacaoId: "m3", data: "2026-12-12", titulo: "Evento C", vou: 0 },
    ];
    const { cliente } = montar(
      periodo({ mural: { ligado: true, eventosFuturos: 20, proximos } }),
    );
    const rapida = await abrirRapida("2026-12-15");
    fireEvent.change(within(rapida).getByLabelText(/^Título/), {
      target: { value: "Confraternização" },
    });
    fireEvent.click(
      within(rapida).getByRole("radio", { name: "Toda a empresa" }),
    );
    const limite = within(rapida).getByRole("region", {
      name: /O Mural já tem 20 eventos futuros/,
    });
    expect(within(limite).getAllByRole("listitem")).toHaveLength(3);
    expect(
      within(limite).getByText("10/12/2026 · 2 pessoas vão"),
    ).toBeInTheDocument();
    fireEvent.click(within(rapida).getByRole("button", { name: "Salvar" }));
    expect(cliente.publicarNoMural).not.toHaveBeenCalled();

    fireEvent.click(
      within(limite).getByRole("button", { name: "Excluir Evento B" }),
    );
    fireEvent.click(
      within(limite).getByRole("button", {
        name: "Confirmar a exclusão de Evento B",
      }),
    );
    await waitFor(() =>
      expect(cliente.excluirDoMural).toHaveBeenCalledWith("m2"),
    );
    expect(
      await screen.findByText("Evento excluído do Mural."),
    ).toBeInTheDocument();

    fireEvent.click(
      within(limite).getByRole("button", {
        name: "Salvar para a Equipe de RH",
      }),
    );
    await waitFor(() => expect(cliente.criarEvento).toHaveBeenCalled());
    expect(cliente.criarEvento.mock.calls[0]![0]).toMatchObject({
      titulo: "Confraternização",
      visibilidade: "equipe",
    });
  });

  it("o servidor recusa o 21º: a janela mostra o limite", async () => {
    const { cliente } = montar();
    cliente.publicarNoMural.mockRejectedValueOnce(
      new ErroDoCalendario(409, {
        codigo: "mural_limite",
        mensagem:
          "O Mural já tem 20 eventos futuros. Exclua um deles ou salve para a Equipe de RH.",
      }),
    );
    const rapida = await abrirRapida("2026-12-15");
    fireEvent.change(within(rapida).getByLabelText(/^Título/), {
      target: { value: "Confraternização" },
    });
    fireEvent.click(
      within(rapida).getByRole("radio", { name: "Toda a empresa" }),
    );
    fireEvent.click(within(rapida).getByRole("button", { name: "Salvar" }));
    expect(
      await within(rapida).findByRole("button", {
        name: "Salvar para a Equipe de RH",
      }),
    ).toBeInTheDocument();
  });
});

describe("T234 — detalhe do evento (R-13)", () => {
  it("mostra tipo, origem, quando, link clicável, participantes; Editar salva o evento", async () => {
    const { cliente } = montar();
    const detalhe = await abrirDetalhe("Revisão do orçamento", "2026-12-07");
    expect(detalhe).toHaveTextContent("Reunião · Equipe de RH");
    expect(detalhe).toHaveTextContent("Segunda, 7 de dezembro · 09:00 – 09:30");
    expect(
      within(detalhe).getByRole("link", { name: /exemplo\.test\/sala/ }),
    ).toHaveAttribute("href", "https://exemplo.test/sala");
    expect(detalhe).toHaveTextContent("Ana Teste");
    expect(detalhe).not.toHaveTextContent("Criado por");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Editar" }));
    const janela = await screen.findByRole("dialog", { name: "Editar evento" });
    expect(
      within(janela).getByRole("button", { name: "Salvar" }),
    ).toBeDisabled();
    fireEvent.change(within(janela).getByLabelText(/^Título/), {
      target: { value: "Revisão do orçamento 2027" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.editarEvento).toHaveBeenCalled());
    expect(cliente.editarEvento.mock.calls[0]![0]).toBe("orc");
    expect(cliente.editarEvento.mock.calls[0]![1]).toMatchObject({
      titulo: "Revisão do orçamento 2027",
      participantes: { usuarioIds: [], colaboradorIds: ["c1"] },
    });
    expect(await screen.findByText("Evento salvo.")).toBeInTheDocument();
  });

  it("de outra pessoa: sem Editar nem Excluir, com o motivo e Criado por", async () => {
    montar();
    const detalhe = await abrirDetalhe("Reunião de outra pessoa", "2026-12-11");
    expect(
      within(detalhe).queryByRole("button", { name: "Editar" }),
    ).toBeNull();
    expect(
      within(detalhe).queryByRole("button", { name: "Excluir" }),
    ).toBeNull();
    expect(
      within(detalhe).getByRole("button", { name: "Duplicar" }),
    ).toBeInTheDocument();
    expect(detalhe).toHaveTextContent("Criado porOutra Pessoa");
    expect(within(detalhe).getByRole("note")).toHaveTextContent(
      "Só quem criou este evento pode mudá-lo.",
    );
  });

  it("só leitura: nenhuma ação e o aviso", async () => {
    montar(periodo({ ...DADOS, podeEditar: false }));
    await screen.findByRole("table");
    fireEvent.click(
      within(celula("2026-12-07")).getByRole("button", {
        name: /Revisão do orçamento/,
      }),
    );
    const detalhe = screen.getByRole("dialog", {
      name: "Revisão do orçamento",
    });
    expect(
      within(detalhe).queryAllByRole("button", {
        name: /Editar|Duplicar|Excluir/,
      }),
    ).toHaveLength(0);
    expect(within(detalhe).getByRole("note")).toHaveTextContent("Só leitura");
  });

  it("Duplicar abre a janela com '(cópia)', sem repetição, e cria outro", async () => {
    const { cliente } = montar();
    const detalhe = await abrirDetalhe("Comitê semanal", "2026-12-14");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Duplicar" }));
    const janela = await screen.findByRole("dialog", {
      name: "Duplicar evento",
    });
    expect(within(janela).getByLabelText(/^Título/)).toHaveValue(
      "Comitê semanal (cópia)",
    );
    expect(
      within(janela).getByRole("combobox", { name: "Repetir" }),
    ).toHaveTextContent("Não se repete");
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.criarEvento).toHaveBeenCalled());
    expect(cliente.criarEvento.mock.calls[0]![0]).toMatchObject({
      titulo: "Comitê semanal (cópia)",
      data: "2026-12-14",
      recorrencia: { tipo: "nenhuma" },
    });
  });

  it("evento do Mural: presenças com a barra e as contagens; Ver no Mural", async () => {
    const { onVerNoMural } = montar();
    const detalhe = await abrirDetalhe("Café de fim de ano", "2026-12-09");
    expect(detalhe).toHaveTextContent("Evento · Mural do Portal");
    const presencas = within(detalhe).getByRole("region", {
      name: "Confirmações de presença",
    });
    expect(
      within(presencas)
        .getAllByRole("listitem")
        .map((l) => l.textContent),
    ).toEqual(["Vou: 3", "Talvez: 1", "Não vou: 0"]);
    expect(presencas).toHaveTextContent("4 respostas no Mural.");
    // Do Mural: quem edita muda, mesmo sem ser o autor.
    expect(
      within(detalhe).getByRole("button", { name: "Editar" }),
    ).toBeInTheDocument();
    fireEvent.click(
      within(detalhe).getByRole("button", { name: "Ver no Mural" }),
    );
    expect(onVerNoMural).toHaveBeenCalledTimes(1);
  });

  it("evento do Mural: editar muda a publicação; quem vê fica travado", async () => {
    const { cliente } = montar();
    const detalhe = await abrirDetalhe("Café de fim de ano", "2026-12-09");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Editar" }));
    const janela = await screen.findByRole("dialog", { name: "Editar evento" });
    expect(
      within(janela).getByRole("radio", { name: "Equipe de RH" }),
    ).toBeDisabled();
    fireEvent.change(within(janela).getByLabelText(/^Início/), {
      target: { value: "16:00" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.editarNoMural).toHaveBeenCalled());
    expect(cliente.editarNoMural.mock.calls[0]![0]).toBe("p1");
    expect(cliente.editarNoMural.mock.calls[0]![1]).toMatchObject({
      inicio: "16:00",
      fim: "17:00",
    });
  });

  it("da Equipe de RH para Toda a empresa: publica e arquiva o original", async () => {
    const { cliente } = montar();
    const detalhe = await abrirDetalhe("Revisão do orçamento", "2026-12-07");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Editar" }));
    const janela = await screen.findByRole("dialog", { name: "Editar evento" });
    fireEvent.click(
      within(janela).getByRole("radio", { name: "Toda a empresa" }),
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.publicarNoMural).toHaveBeenCalled());
    expect(cliente.publicarNoMural.mock.calls[0]![0]).toMatchObject({
      arquivarEventoId: "orc",
    });
    expect(cliente.editarEvento).not.toHaveBeenCalled();
  });
});

describe("T234 — série para Toda a empresa (R-12, R-14)", () => {
  async function paraTodaAEmpresa() {
    const montado = montar();
    const detalhe = await abrirDetalhe("Comitê semanal", "2026-12-14");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Editar" }));
    const janela = await screen.findByRole("dialog", { name: "Editar evento" });
    fireEvent.click(
      within(janela).getByRole("radio", { name: "Toda a empresa" }),
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    const pergunta = await screen.findByRole("dialog", {
      name: "Salvar a mudança",
    });
    return { ...montado, pergunta };
  }

  it("pergunta onde aplicar, com as três opções disponíveis", async () => {
    const { cliente, pergunta } = await paraTodaAEmpresa();
    expect(cliente.publicarNoMural).not.toHaveBeenCalled();
    for (const nome of [/Só este/, /Este e os seguintes/, /Todos/]) {
      expect(within(pergunta).getByRole("radio", { name: nome })).toBeEnabled();
    }
    expect(pergunta).toHaveTextContent(
      "Só esta data vai para o Mural; as outras seguem como estão.",
    );
  });

  it("Só este: publica a data e cancela só ela na série", async () => {
    const { cliente, pergunta } = await paraTodaAEmpresa();
    fireEvent.click(within(pergunta).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.publicarNoMural).toHaveBeenCalled());
    expect(cliente.publicarNoMural.mock.calls[0]![0]).toMatchObject({
      arquivarEventoId: "comite",
      arquivarEscopo: "so_este",
      arquivarData: "2026-12-14",
    });
  });

  it("Este e os seguintes: a série termina na véspera e só a data nova vai ao Mural", async () => {
    const { cliente, pergunta } = await paraTodaAEmpresa();
    fireEvent.click(
      within(pergunta).getByRole("radio", { name: /Este e os seguintes/ }),
    );
    fireEvent.click(within(pergunta).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.publicarNoMural).toHaveBeenCalled());
    expect(cliente.publicarNoMural.mock.calls[0]![0]).toMatchObject({
      arquivarEventoId: "comite",
      arquivarEscopo: "seguintes",
      arquivarData: "2026-12-14",
    });
    expect(cliente.dividirSerie).not.toHaveBeenCalled();
    expect(cliente.editarEvento).not.toHaveBeenCalled();
  });
});

describe("T234 — série e exclusão (R-12)", () => {
  it("editar uma data da série pergunta onde aplicar; Só este grava só a data", async () => {
    const { cliente } = montar();
    const detalhe = await abrirDetalhe("Comitê semanal", "2026-12-14");
    expect(detalhe).toHaveTextContent("Toda semana: segunda, 10 vezes");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Editar" }));
    const janela = await screen.findByRole("dialog", { name: "Editar evento" });
    fireEvent.change(within(janela).getByLabelText(/^Título/), {
      target: { value: "Comitê extraordinário" },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    const pergunta = await screen.findByRole("dialog", {
      name: "Salvar a mudança",
    });
    expect(
      within(pergunta)
        .getAllByRole("radio")
        .map((r) => (r as HTMLInputElement).value),
    ).toEqual(["so_este", "seguintes", "todos"]);
    expect(
      within(pergunta).getByRole("radio", { name: /Só este/ }),
    ).toBeChecked();
    fireEvent.click(within(pergunta).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.salvarOcorrencia).toHaveBeenCalled());
    expect(cliente.salvarOcorrencia.mock.calls[0]).toEqual([
      "comite",
      "2026-12-14",
      { campos: { titulo: "Comitê extraordinário" } },
    ]);
    expect(
      await screen.findByText("Mudança salva só nesta data."),
    ).toBeInTheDocument();
  });

  it("mudar pessoas não cabe numa data: Só este fica indisponível; Este e os seguintes divide", async () => {
    const { cliente } = montar();
    const detalhe = await abrirDetalhe("Comitê semanal", "2026-12-14");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Editar" }));
    const janela = await screen.findByRole("dialog", { name: "Editar evento" });
    await waitFor(() => expect(cliente.pessoas).toHaveBeenCalled());
    const busca = within(janela).getByRole("combobox", {
      name: "Participantes",
    });
    fireEvent.change(busca, { target: { value: "ana" } });
    fireEvent.mouseDown(
      await within(janela).findByRole("option", { name: /Ana Teste/ }),
    );
    fireEvent.click(within(janela).getByRole("button", { name: "Salvar" }));
    const pergunta = await screen.findByRole("dialog", {
      name: "Salvar a mudança",
    });
    expect(
      within(pergunta).getByRole("radio", { name: /Só este/ }),
    ).toBeDisabled();
    expect(pergunta).toHaveTextContent(
      "Tipo, pessoas, quem vê, prioridade e repetição valem para a série toda.",
    );
    fireEvent.click(
      within(pergunta).getByRole("radio", { name: /Este e os seguintes/ }),
    );
    fireEvent.click(within(pergunta).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.dividirSerie).toHaveBeenCalled());
    expect(cliente.dividirSerie.mock.calls[0]![0]).toBe("comite");
    expect(cliente.dividirSerie.mock.calls[0]![1]).toMatchObject({
      desde: "2026-12-14",
      nova: {
        data: "2026-12-14",
        recorrencia: { ...SEMANAL, vezes: 9 },
        participantes: { colaboradorIds: ["c1"] },
      },
    });
  });

  it("excluir da série: o texto conforme quem vê e Este e os seguintes encurta a série", async () => {
    const { cliente } = montar();
    const detalhe = await abrirDetalhe("Comitê semanal", "2026-12-14");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Excluir" }));
    const pergunta = await screen.findByRole("alertdialog", {
      name: "Excluir “Comitê semanal”?",
    });
    expect(pergunta).toHaveTextContent(
      "A equipe de RH deixa de ver este evento no calendário.",
    );
    fireEvent.click(
      within(pergunta).getByRole("radio", { name: /Este e os seguintes/ }),
    );
    fireEvent.click(within(pergunta).getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(cliente.editarEvento).toHaveBeenCalled());
    expect(cliente.editarEvento.mock.calls[0]).toEqual([
      "comite",
      { recorrencia: { ...SEMANAL, vezes: 1 } },
    ]);
    expect(
      await screen.findByText("Datas excluídas desta em diante."),
    ).toBeInTheDocument();
  });

  it("excluir evento do Mural: confirma e tira a publicação", async () => {
    const { cliente } = montar();
    const detalhe = await abrirDetalhe("Café de fim de ano", "2026-12-09");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Excluir" }));
    const pergunta = await screen.findByRole("alertdialog", {
      name: "Excluir “Café de fim de ano”?",
    });
    expect(pergunta).toHaveTextContent(
      "O evento sai do Mural do Portal e as respostas de presença deixam de aparecer.",
    );
    expect(within(pergunta).queryAllByRole("radio")).toHaveLength(0);
    fireEvent.click(within(pergunta).getByRole("button", { name: "Excluir" }));
    await waitFor(() =>
      expect(cliente.excluirDoMural).toHaveBeenCalledWith("p1"),
    );
  });

  it("a recusa do servidor vira aviso de erro com a mensagem dele", async () => {
    const { cliente } = montar();
    cliente.excluirEvento.mockRejectedValueOnce(
      new ErroDoCalendario(403, {
        codigo: "so_o_autor",
        mensagem: "Só quem criou o evento pode mudá-lo.",
      }),
    );
    const detalhe = await abrirDetalhe("Revisão do orçamento", "2026-12-07");
    fireEvent.click(within(detalhe).getByRole("button", { name: "Excluir" }));
    const pergunta = await screen.findByRole("alertdialog");
    fireEvent.click(within(pergunta).getByRole("button", { name: "Excluir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Só quem criou o evento pode mudá-lo.",
    );
  });

  it("concluir tarefa que se repete vale só para a data", async () => {
    const { cliente } = montar();
    const detalhe = await abrirDetalhe("Relatório da folha", "2026-12-16");
    expect(detalhe).toHaveTextContent("Prioridadealta");
    await act(async () => {
      fireEvent.click(
        within(detalhe).getByRole("checkbox", { name: "Concluída nesta data" }),
      );
    });
    expect(cliente.salvarOcorrencia).toHaveBeenCalledWith("rel", "2026-12-16", {
      concluida: true,
    });
    expect(
      await screen.findByText("Tarefa concluída nesta data."),
    ).toBeInTheDocument();
  });
});

describe("T234 — Feriado (R-18) e Registrar ausência (R-19) no botão dividido", () => {
  async function abrirMenu() {
    await screen.findByRole("table");
    fireEvent.pointerDown(
      screen.getByRole("button", { name: "Mais opções de criação" }),
      { button: 0, ctrlKey: false, pointerType: "mouse" },
    );
    return screen.findByRole("menu");
  }

  it("Feriado abre o cadastro de feriado local da Escala e lê o período de novo", async () => {
    const { cliente, servicoDeFeriados } = montar();
    const menu = await abrirMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Feriado" }));
    const dialogo = await screen.findByRole("dialog", {
      name: "Adicionar feriado",
    });
    await waitFor(() => expect(servicoDeFeriados.unidades).toHaveBeenCalled());
    fireEvent.change(within(dialogo).getByLabelText("Data"), {
      target: { value: "2026-12-08" },
    });
    fireEvent.change(within(dialogo).getByLabelText("Nome"), {
      target: { value: "Dia da cidade" },
    });
    fireEvent.click(
      within(dialogo).getByRole("button", { name: "Adicionar feriado" }),
    );
    await waitFor(() =>
      expect(servicoDeFeriados.criar).toHaveBeenCalledWith({
        data: "2026-12-08",
        nome: "Dia da cidade",
        tipo: "municipal",
        unidadeIds: [],
      }),
    );
    expect(await screen.findByText("Feriado adicionado.")).toBeInTheDocument();
    await waitFor(() => expect(cliente.periodo).toHaveBeenCalledTimes(2));
  });

  it("Registrar ausência abre o registro de Férias e ausências", async () => {
    montar();
    const menu = await abrirMenu();
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Registrar ausência" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Registrar ausência" }),
    ).toBeInTheDocument();
  });
});
