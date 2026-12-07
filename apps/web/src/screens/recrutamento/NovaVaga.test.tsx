/**
 * T231/T232 — Nova vaga e edição com cliente falso e dados sintéticos:
 * cidade da empresa (R-117), reordenar (R-118), detalhe do benefício
 * (R-119), "Editar" no topo da revisão (R-120) e o pente fino contra a
 * referência (T232): cabeçalho e rodapé, mensagem agregada, Enter só na
 * etapa 1, pular etapas adiante, rascunho do servidor, falha ao carregar,
 * edição por seções, guarda de saída, listas, benefícios, competências e
 * a revisão.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClienteDoRecrutamento } from "../../api/recrutamentoClient";
import { avisoDaSituacao, NovaVaga } from "./NovaVaga";
import { chaveDoRascunho, VAGA_VAZIA } from "./regrasDoRecrutamento";

const VAGA = {
  id: "v1",
  codigo: "abc123",
  slug: "analista-de-testes",
  situacao: "publicada",
  etapaAlcancada: 5,
  titulo: "Analista de testes",
  area: null,
  nivel: null,
  modeloTrabalho: "presencial",
  modeloTrabalhoOutro: null,
  cidade: "Campinas",
  uf: "SP",
  regime: "clt",
  regimeOutro: null,
  descricao: "Cuidar da qualidade.",
  responsabilidades: ["Escrever casos", "Rodar testes"],
  requisitosObrigatorios: ["Atenção"],
  requisitosDesejaveis: [],
  formacaoMinima: null,
  salarioMinimo: null,
  salarioMaximo: null,
  mostrarSalario: false,
  beneficios: [],
  perfilDesejado: null,
  competencias: [],
  atualizadoEm: "2026-12-05T15:00:00.000Z",
  atualizadoPorNome: "Ana Teste",
};

const COMPLETA = {
  ...VAGA,
  area: "ti",
  nivel: "analista_pleno",
  salarioMinimo: 3000,
  salarioMaximo: 4000,
};

function clienteDaVaga(
  extra: Record<string, unknown> = {},
  vaga: Record<string, unknown> = VAGA,
) {
  return {
    beneficiosDisponiveis: vi
      .fn()
      .mockResolvedValue([
        { id: "b1", nome: "Vale-refeição", detalhe: "R$ 30,00 por dia útil" },
      ]),
    vaga: vi.fn().mockResolvedValue({
      vaga,
      candidatos: { total: 2 },
      carreiras: { codigo: "001", slug: "empresa-teste" },
    }),
    localDaEmpresa: vi.fn().mockResolvedValue({ cidade: "Sorocaba", uf: "SP" }),
    ...extra,
  } as unknown as ClienteDoRecrutamento;
}

const campoCidade = () => screen.getByRole("textbox", { name: "Cidade" });

const rodape = () =>
  document.querySelector(".cadastro-etapas__rodape") as HTMLElement;

beforeEach(() => {
  window.localStorage.clear();
});

describe("T231 — nova vaga e edição", () => {
  it("R-117: a vaga nova começa com a cidade da empresa, sem contar como alteração", async () => {
    const onNavegar = vi.fn();
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-teste-117"
        empresaNome="Empresa Teste"
        onNavegar={onNavegar}
      />,
    );
    await waitFor(() => expect(campoCidade()).toHaveValue("Sorocaba"));
    fireEvent.click(
      screen.getAllByRole("button", { name: "Voltar para as vagas" })[0]!,
    );
    expect(onNavegar).toHaveBeenCalledWith({ tela: "lista", aba: "abertas" });
  });

  it("R-116 e R-118: reordenar conta como mudança e a saída lista o que mudou", async () => {
    const onNavegar = vi.fn();
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-teste"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={2}
        onNavegar={onNavegar}
      />,
    );
    const primeira = await screen.findByLabelText("Responsabilidade 1");
    expect(primeira).toHaveValue("Escrever casos");
    // A primeira não sobe; Alt + seta para baixo a desce.
    fireEvent.keyDown(primeira, { key: "ArrowUp", altKey: true });
    expect(screen.getByLabelText("Responsabilidade 1")).toHaveValue(
      "Escrever casos",
    );
    fireEvent.keyDown(primeira, { key: "ArrowDown", altKey: true });
    expect(screen.getByLabelText("Responsabilidade 1")).toHaveValue(
      "Rodar testes",
    );
    expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();

    fireEvent.click(
      screen.getAllByRole("button", { name: "Voltar para a vaga" })[0]!,
    );
    expect(
      await screen.findByText("Sair sem salvar as alterações?"),
    ).toBeInTheDocument();
    expect(screen.getByText(/— Ordem alterada/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Você mudou 1 parte da vaga Analista de testes. Se sair agora, essas mudanças se perdem.",
      ),
    ).toBeInTheDocument();
    expect(onNavegar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sair sem salvar" }));
    expect(onNavegar).toHaveBeenCalledWith({
      tela: "vaga",
      vagaId: "v1",
      aba: "sobre",
      vista: "quadro",
    });
  });

  it("R-119: o benefício do módulo mostra o detalhe do valor", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-teste"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={3}
        onNavegar={vi.fn()}
      />,
    );
    expect(
      await screen.findByText("R$ 30,00 por dia útil"),
    ).toBeInTheDocument();
  });

  it("R-120: o cartão do topo da revisão leva à etapa Sobre a vaga", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-teste"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={5}
        onNavegar={vi.fn()}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Editar sobre a vaga" }),
    );
    expect(await screen.findByRole("textbox", { name: "Cidade" })).toHaveValue(
      "Campinas",
    );
  });
});

describe("T232 — cabeçalho, rodapé e conferência da Nova vaga", () => {
  it("Salvar rascunho fica no cabeçalho; etapa 1 tem Cancelar, as outras só Voltar", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga({
          localDaEmpresa: vi.fn().mockResolvedValue(null),
        })}
        empresaId="e-232a"
        empresaNome="Empresa Teste"
        onNavegar={vi.fn()}
      />,
    );
    const cabecalho = document.querySelector(
      ".cadastro-etapas__cabecalho",
    ) as HTMLElement;
    expect(
      within(cabecalho).getByRole("button", { name: "Salvar rascunho" }),
    ).toBeInTheDocument();
    expect(
      within(rodape()).queryByRole("button", { name: "Salvar rascunho" }),
    ).toBeNull();
    expect(
      within(rodape()).getByRole("button", { name: "Cancelar" }),
    ).toBeInTheDocument();
    expect(
      within(rodape()).queryByRole("button", { name: "Voltar" }),
    ).toBeNull();

    // Vazio: a mensagem agregada aparece no topo da etapa.
    fireEvent.click(screen.getByRole("button", { name: "Próximo: Descrição" }));
    const alerta = await screen.findByText(
      "Faltam 5 campos para seguir: título da vaga, área, nível, cidade e UF.",
    );
    const etapa = alerta.closest("section") as HTMLElement;
    expect(
      etapa.querySelector(".cadastro-etapas__etapa-cabecalho")!
        .nextElementSibling!.firstElementChild,
    ).toBe(alerta);
  });

  it("Enter só avança na etapa 1; na etapa 2 o Enter num campo não envia", async () => {
    window.localStorage.setItem(
      chaveDoRascunho("e-232b", null),
      JSON.stringify({
        dados: { ...VAGA_VAZIA, titulo: "Vaga sintética" },
        etapa: 2,
        alcancada: 2,
      }),
    );
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232b"
        empresaNome="Empresa Teste"
        onNavegar={vi.fn()}
      />,
    );
    const formacao = await screen.findByLabelText("Formação mínima");
    expect(fireEvent.keyDown(formacao, { key: "Enter" })).toBe(false);
    expect(
      within(rodape()).getByRole("button", { name: "Voltar" }),
    ).toBeInTheDocument();
    expect(
      within(rodape()).queryByRole("button", { name: "Cancelar" }),
    ).toBeNull();
    fireEvent.click(within(rodape()).getByRole("button", { name: "Voltar" }));
    expect(
      fireEvent.keyDown(screen.getByLabelText(/^Título da vaga/), {
        key: "Enter",
      }),
    ).toBe(true);
  });

  it("pular adiante pela trilha para na primeira etapa com pendência", async () => {
    window.localStorage.setItem(
      chaveDoRascunho("e-232c", null),
      JSON.stringify({
        dados: {
          ...VAGA_VAZIA,
          titulo: "Vaga sintética",
          area: "ti",
          nivel: "auxiliar",
          cidade: "Cidade Teste",
          uf: "MG",
        },
        etapa: 1,
        alcancada: 4,
      }),
    );
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232c"
        empresaNome="Empresa Teste"
        onNavegar={vi.fn()}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Etapa 4: Perfil ideal/ }),
    );
    expect(
      await screen.findByText(
        "Faltam 3 campos para seguir: descrição, responsabilidades e requisitos obrigatórios.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Próximo: Salário e benefícios" }),
    ).toBeInTheDocument();
  });

  it("revisão: o que falta em cada cartão, Salvar como rascunho e o aviso do link", async () => {
    window.localStorage.setItem(
      chaveDoRascunho("e-232d", null),
      JSON.stringify({
        dados: { ...VAGA_VAZIA, titulo: "Vaga sintética" },
        etapa: 5,
        alcancada: 5,
      }),
    );
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232d"
        empresaNome="Empresa Teste"
        onNavegar={vi.fn()}
      />,
    );
    expect(
      await screen.findByText("Falta escrever a descrição."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Adicione ao menos uma responsabilidade."),
    ).toBeInTheDocument();
    expect(screen.getByText("Nenhum ainda.")).toBeInTheDocument();
    expect(screen.getByText("Falta a faixa salarial.")).toBeInTheDocument();
    expect(screen.getByText("Sem perfil descrito.")).toBeInTheDocument();
    const capa = screen.getByRole("region", { name: "Resumo da vaga" });
    expect(within(capa).getByText("Salário").nextSibling).toHaveTextContent(
      "—",
    );
    expect(
      within(rodape()).getByRole("button", { name: "Salvar como rascunho" }),
    ).toBeInTheDocument();
    expect(
      within(rodape()).getByText("A vaga ganha um link próprio ao publicar."),
    ).toBeInTheDocument();
    expect(
      within(rodape()).getByRole("button", { name: "Publicar vaga" }),
    ).toBeInTheDocument();
  });
});

describe("T232 — listas, benefícios e competências", () => {
  it("item novo entra pelo Enter, sem repetir; Esc fecha", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232e"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={2}
        onNavegar={vi.fn()}
      />,
    );
    await screen.findByLabelText("Responsabilidade 1");
    // O campo novo fica sempre aberto no topo da lista.
    const novo = screen.getByLabelText("Nova responsabilidade");
    fireEvent.change(novo, { target: { value: "  Revisar entregas " } });
    fireEvent.keyDown(novo, { key: "Enter" });
    expect(screen.getByLabelText("Responsabilidade 3")).toHaveValue(
      "Revisar entregas",
    );
    fireEvent.change(screen.getByLabelText("Nova responsabilidade"), {
      target: { value: "rodar TESTES" },
    });
    fireEvent.keyDown(screen.getByLabelText("Nova responsabilidade"), {
      key: "Enter",
    });
    expect(screen.queryByLabelText("Responsabilidade 4")).toBeNull();
    fireEvent.change(screen.getByLabelText("Nova responsabilidade"), {
      target: { value: "Rascunho" },
    });
    fireEvent.keyDown(screen.getByLabelText("Nova responsabilidade"), {
      key: "Escape",
    });
    // Esc desiste do texto, sem incluir.
    expect(screen.getByLabelText("Nova responsabilidade")).toHaveValue("");
    expect(screen.queryByLabelText("Responsabilidade 4")).toBeNull();
    expect(screen.getAllByText("3 de 8").length).toBeGreaterThan(0);
  });

  it("benefício só desta vaga entra na mesma lista, marcado e com o aviso", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232f"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={3}
        onNavegar={vi.fn()}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Adicionar benefício que não está no sistema",
      }),
    );
    const campo = screen.getByLabelText("Benefício que não está no sistema");
    fireEvent.change(campo, { target: { value: "Day off" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(screen.getByRole("checkbox", { name: "Day off" })).toBeChecked();
    expect(
      screen.getByText("Só nesta vaga · não está no módulo Benefícios"),
    ).toBeInTheDocument();
    // O interruptor da faixa é um switch.
    const interruptor = screen.getByRole("switch", {
      name: "Mostrar a faixa na página da vaga",
    });
    expect(interruptor).toHaveAttribute("aria-checked", "false");
    fireEvent.click(interruptor);
    expect(interruptor).toHaveAttribute("aria-checked", "true");
  });

  it("competência com nome e o que observar, editável pelo clique", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232g"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={4}
        onNavegar={vi.fn()}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Adicionar competência" }),
    );
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Nome"), {
      target: { value: "Comunicação" },
    });
    fireEvent.change(screen.getByLabelText("Como observar na entrevista"), {
      target: { value: "Explica com clareza" },
    });
    expect(
      screen.getByText("1 de 6 competências · só o RH vê"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    expect(
      screen.getByText("Como observar: Explica com clareza"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Editar competência Comunicação" }),
    );
    expect(screen.getByLabelText("Nome")).toHaveValue("Comunicação");
    expect(screen.getByRole("button", { name: "Salvar" })).toBeInTheDocument();
  });
});

describe("T232 — máscara da faixa salarial", () => {
  it("separa o milhar ao digitar e completa os centavos ao sair", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232m"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={3}
        onNavegar={vi.fn()}
      />,
    );
    const minimo = await screen.findByLabelText("Salário mínimo em reais");
    const maximo = screen.getByLabelText("Salário máximo em reais");
    fireEvent.change(minimo, { target: { value: "2000" } });
    expect(minimo).toHaveValue("2.000");
    fireEvent.blur(minimo);
    expect(minimo).toHaveValue("2.000,00");
    fireEvent.change(maximo, { target: { value: "5000,5" } });
    expect(maximo).toHaveValue("5.000,5");
    fireEvent.blur(maximo);
    expect(maximo).toHaveValue("5.000,50");
    fireEvent.change(maximo, { target: { value: "abc" } });
    expect(maximo).toHaveValue("");
  });
});

describe("T232 — rascunho do servidor e falha ao carregar", () => {
  it("o rascunho reabre na primeira etapa incompleta e ignora a cópia velha do navegador", async () => {
    const chave = chaveDoRascunho("e-232h", "v1");
    window.localStorage.setItem(
      chave,
      JSON.stringify({
        dados: { ...VAGA, situacao: undefined, titulo: "Cópia velha" },
        etapa: 1,
        alcancada: 1,
        salvoEm: "2026-12-01T10:00:00.000Z",
      }),
    );
    render(
      <NovaVaga
        cliente={clienteDaVaga({}, { ...VAGA, situacao: "rascunho" })}
        empresaId="e-232h"
        empresaNome="Empresa Teste"
        vagaId="v1"
        onNavegar={vi.fn()}
      />,
    );
    // Falta área e nível: etapa 1; título do servidor, sem a cópia velha.
    expect(await screen.findByLabelText(/^Título da vaga/)).toHaveValue(
      "Analista de testes",
    );
    expect(window.localStorage.getItem(chave)).toBeNull();
    expect(
      screen.getByRole("heading", { level: 1, name: "Analista de testes" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Rascunho")).toBeInTheDocument();
    // Todas as etapas abertas na trilha.
    expect(
      screen.getByRole("button", { name: /Etapa 5: Revisão/ }),
    ).toBeInTheDocument();
  });

  it("sem pendência, o rascunho reabre na revisão", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga({}, { ...COMPLETA, situacao: "rascunho" })}
        empresaId="e-232i"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={2}
        onNavegar={vi.fn()}
      />,
    );
    expect(await screen.findByText("Pronta para publicar")).toBeVisible();
  });

  it("falha ao carregar não abre o formulário vazio; tentar de novo recarrega", async () => {
    const vaga = vi
      .fn()
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValue({
        vaga: VAGA,
        candidatos: { total: 0 },
        carreiras: null,
      });
    render(
      <NovaVaga
        cliente={clienteDaVaga({ vaga })}
        empresaId="e-232j"
        empresaNome="Empresa Teste"
        vagaId="v1"
        onNavegar={vi.fn()}
      />,
    );
    expect(
      await screen.findByText("Não foi possível carregar a vaga"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Título da vaga/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByLabelText(/^Título da vaga/)).toHaveValue(
      "Analista de testes",
    );
    expect(vaga).toHaveBeenCalledTimes(2);
  });
});

describe("T232 — edição da vaga publicada", () => {
  it("seções livres, aviso de situação, última alteração, Ver vaga e um só Salvar alterações", async () => {
    const abrir = vi.spyOn(window, "open").mockReturnValue(null);
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232k"
        empresaNome="Empresa Teste"
        vagaId="v1"
        onNavegar={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "Editar Analista de testes",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Publicada")).toBeInTheDocument();
    expect(
      screen.getAllByText(
        "Salvar não muda a situação: a vaga continua publicada e os 2 candidatos continuam no processo.",
      ).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Última alteração: 05/12 por Ana Teste").length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("Seções")).toBeInTheDocument();
    expect(
      within(rodape()).queryByRole("button", { name: "Voltar" }),
    ).toBeNull();
    const salvar = within(rodape()).getByRole("button", {
      name: "Salvar alterações",
    });
    expect(salvar).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Título da vaga/), {
      target: { value: "Analista de qualidade" },
    });
    fireEvent.change(campoCidade(), {
      target: { value: "Jundiaí" },
    });
    expect(salvar).toBeEnabled();
    expect(screen.getByText("1 alteração não salva")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver vaga" }));
    expect(abrir).toHaveBeenCalledWith(
      expect.stringContaining("#/vaga/empresa-teste/abc123/analista-de-testes"),
      "_blank",
      "noopener,noreferrer",
    );
    abrir.mockRestore();
  });

  it("na saída, Ver leva à seção do que mudou", async () => {
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232l"
        empresaNome="Empresa Teste"
        vagaId="v1"
        secaoInicial={2}
        onNavegar={vi.fn()}
      />,
    );
    fireEvent.change(await screen.findByLabelText("Formação mínima"), {
      target: { value: "Superior completo" },
    });
    // Seção 2 da edição: sem "Voltar" nem "Próximo", só Cancelar e salvar.
    expect(
      within(rodape()).queryByRole("button", { name: "Voltar" }),
    ).toBeNull();
    expect(
      within(rodape()).getByRole("button", { name: "Cancelar" }),
    ).toBeInTheDocument();
    expect(
      within(rodape()).queryByRole("button", { name: /Próximo/ }),
    ).toBeNull();
    fireEvent.click(
      screen.getAllByRole("button", { name: "Voltar para a vaga" })[0]!,
    );
    expect(await screen.findByText("O que mudou")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ao salvar, a vaga continua publicada e as mudanças aparecem na hora para os candidatos.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Ver formação mínima" }),
    );
    await waitFor(() => expect(screen.queryByText("O que mudou")).toBeNull());
    expect(screen.getByLabelText("Formação mínima")).toBeVisible();
  });

  it("aviso da situação com plural pela quantidade", () => {
    expect(avisoDaSituacao("encerrada", 0)).toBe(
      "Salvar não muda a situação: a vaga continua encerrada.",
    );
    expect(avisoDaSituacao("publicada", 1)).toBe(
      "Salvar não muda a situação: a vaga continua publicada e o candidato continua no processo.",
    );
  });
});

describe("T232 — guarda de saída da vaga nova", () => {
  it("sem título, descrição nem itens, sai sem perguntar", async () => {
    const onNavegar = vi.fn();
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232m"
        empresaNome="Empresa Teste"
        onNavegar={onNavegar}
      />,
    );
    await waitFor(() => expect(campoCidade()).toHaveValue("Sorocaba"));
    fireEvent.click(screen.getByRole("button", { name: "Remoto" }));
    fireEvent.click(within(rodape()).getByRole("button", { name: "Cancelar" }));
    expect(onNavegar).toHaveBeenCalledWith({ tela: "lista", aba: "abertas" });
    expect(screen.queryByText("Sair sem publicar a vaga?")).toBeNull();
  });

  it("com título, pergunta e oferece manter o rascunho no navegador", async () => {
    const onNavegar = vi.fn();
    render(
      <NovaVaga
        cliente={clienteDaVaga()}
        empresaId="e-232n"
        empresaNome="Empresa Teste"
        onNavegar={onNavegar}
      />,
    );
    fireEvent.change(await screen.findByLabelText(/^Título da vaga/), {
      target: { value: "Vaga sintética" },
    });
    fireEvent.click(within(rodape()).getByRole("button", { name: "Cancelar" }));
    expect(
      await screen.findByText("Sair sem publicar a vaga?"),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Sair e manter rascunho" }),
    );
    expect(onNavegar).toHaveBeenCalledWith({ tela: "lista", aba: "abertas" });
    expect(
      window.localStorage.getItem(chaveDoRascunho("e-232n", null)),
    ).toContain("Vaga sintética");
  });
});
