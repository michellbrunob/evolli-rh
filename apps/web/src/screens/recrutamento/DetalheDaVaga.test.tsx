/**
 * T232 — o detalhe da vaga como na referência: cabeçalho e abas por
 * situação, o cartão do rascunho, a lista com o menu "Mover para" e
 * "Desfazer", a seleção com Shift e a barra flutuante (Esc limpa), a busca
 * sem resultado, a janela de filtros com a contagem, o vazio com o Banco de
 * talentos e a aba Sobre ("Preencher", a meta na própria linha e a
 * divulgação). Cliente falso, dados sintéticos.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  CandidaturaDoFunil,
  ClienteDoRecrutamento,
  DetalheDaVaga as Detalhe,
} from "../../api/recrutamentoClient";
import { ProvedorDeAvisos } from "../pesquisas/avisos";
import { DetalheDaVaga } from "./DetalheDaVaga";
import { VAGA_VAZIA } from "./regrasDoRecrutamento";
import type { AbaDaVaga, VistaDoFunil } from "./rotasDeRecrutamento";

const HA_10_DIAS = new Date(Date.now() - 10 * 86_400_000).toISOString();

function detalhe(p: Partial<Detalhe["vaga"]> = {}): Detalhe {
  return {
    vaga: {
      ...VAGA_VAZIA,
      id: "v1",
      codigo: "ab12cd",
      slug: "analista-sintetico",
      situacao: "publicada",
      titulo: "Analista Sintético",
      area: "tecnologia",
      cidade: "Cidade Teste",
      uf: "MG",
      etapaAlcancada: 5,
      metaDias: null,
      publicadaEm: "2026-11-01T12:00:00.000Z",
      encerradaEm: null,
      primeiraContratacaoEm: null,
      criadoEm: "2026-11-01T12:00:00.000Z",
      atualizadoEm: "2026-11-01T12:00:00.000Z",
      atualizadoPorNome: null,
      ...p,
    },
    faltas: [],
    candidatos: { total: 0, etapas: {} },
    carreiras: { codigo: "001", slug: "empresa-teste" },
  } as unknown as Detalhe;
}

let seq = 0;
function cand(p: Partial<CandidaturaDoFunil> = {}): CandidaturaDoFunil {
  seq += 1;
  return {
    id: `c${seq}`,
    talentoId: `t${seq}`,
    nome: `Pessoa${seq}`,
    sobrenome: "Teste",
    email: `pessoa${seq}@exemplo.test`,
    telefone: null,
    cidade: null,
    uf: null,
    experiencia: null,
    etapa: "inscritos",
    etapaDesde: HA_10_DIAS,
    origem: "formulario",
    criadoEm: HA_10_DIAS,
    colaboradorId: null,
    contratadaEm: null,
    reprovadaEm: null,
    motivoReprovacao: null,
    motivoNome: null,
    temCurriculo: false,
    cargoDesejado: null,
    ...p,
  };
}

function montar({
  d = detalhe(),
  lista = [] as CandidaturaDoFunil[],
  aba = "candidatos" as AbaDaVaga,
  vista = "lista" as VistaDoFunil,
  abrirMeta = false,
  extra = {} as Record<string, unknown>,
} = {}) {
  const cliente = {
    vaga: vi.fn().mockResolvedValue(d),
    funil: vi.fn().mockResolvedValue({ candidaturas: lista }),
    mover: vi.fn().mockResolvedValue({ movidas: 1 }),
    meta: vi
      .fn()
      .mockImplementation((_id: string, m: number | null) =>
        Promise.resolve({ metaDias: m }),
      ),
    motivos: vi
      .fn()
      .mockResolvedValue({ padrao: [], proprios: [], recentes: [] }),
    ...extra,
  };
  const onNavegar = vi.fn();
  render(
    <ProvedorDeAvisos>
      <DetalheDaVaga
        cliente={cliente as unknown as ClienteDoRecrutamento}
        vagaId="v1"
        aba={aba}
        vista={vista}
        abrirMeta={abrirMeta}
        onNavegar={onNavegar}
      />
    </ProvedorDeAvisos>,
  );
  return { cliente, onNavegar };
}

const abrirMenu = (el: HTMLElement) =>
  fireEvent.pointerDown(el, {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });

describe("T232 — cabeçalho e abas", () => {
  it("publicada: Editar e Copiar link; abas Candidatos (com o total), Indicadores e Sobre", async () => {
    montar({ lista: [cand(), cand()] });
    await screen.findByRole("heading", { name: "Analista Sintético" });
    expect(screen.getByText("Publicada")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Editar/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Copiar link/ }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
        "Candidatos2",
        "Indicadores",
        "Sobre a vaga",
      ]),
    );
    abrirMenu(screen.getByRole("button", { name: "Mais ações da vaga" }));
    expect(
      await screen.findByRole("menuitem", { name: /Encerrar vaga/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: /Excluir vaga/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Reabrir/ })).toBeNull();
  });

  it("rascunho: o cartão na aba Candidatos, sem Indicadores e sem contagem", async () => {
    montar({ d: detalhe({ situacao: "rascunho", publicadaEm: null }) });
    expect(
      await screen.findByText("Esta vaga ainda é um rascunho"),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Candidatos",
      "Sobre a vaga",
    ]);
    expect(
      screen.getAllByRole("button", { name: "Publicar vaga" }),
    ).toHaveLength(2);
    expect(screen.getByText(/editada há/)).toBeInTheDocument();
  });

  it("encerrada: Reabrir vaga e o vazio sem Copiar link", async () => {
    const { onNavegar } = montar({
      d: detalhe({
        situacao: "encerrada",
        encerradaEm: "2026-11-20T12:00:00.000Z",
      }),
      vista: "quadro",
    });
    expect(
      await screen.findByRole("button", { name: "Reabrir vaga" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Nenhum candidato nesta vaga"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Copiar link/ })).toBeNull();
    // Sem candidatos, a barra fica só com a busca e o "Ver como".
    expect(screen.queryByRole("button", { name: /Filtrar/ })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Buscar no Banco de talentos" }),
    );
    expect(onNavegar).toHaveBeenCalledWith({ tela: "banco" });
  });
});

describe("T232 — lista do funil", () => {
  it("Mover para pelo menu da linha, com Desfazer", async () => {
    const ana = cand({ nome: "Ana", sobrenome: "Teste" });
    const { cliente } = montar({ lista: [ana] });
    abrirMenu(
      await screen.findByRole("button", {
        name: "Etapa de Ana Teste: Inscritos. Mudar etapa",
      }),
    );
    const atual = await screen.findByRole("menuitem", { name: "Inscritos" });
    expect(atual).toHaveAttribute("data-disabled");
    fireEvent.click(screen.getByRole("menuitem", { name: "Triagem" }));
    await waitFor(() =>
      expect(cliente.mover).toHaveBeenCalledWith([ana.id], "triagem"),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() =>
      expect(cliente.mover).toHaveBeenLastCalledWith([ana.id], "inscritos"),
    );
  });

  it("seleção com Shift, barra flutuante e Esc limpa", async () => {
    const lista = [
      cand({ nome: "Ana", criadoEm: "2026-11-03T12:00:00.000Z" }),
      cand({ nome: "Bia", criadoEm: "2026-11-02T12:00:00.000Z" }),
      cand({ nome: "Cid", criadoEm: "2026-11-01T12:00:00.000Z" }),
    ];
    montar({ lista });
    fireEvent.click(
      await screen.findByRole("checkbox", { name: "Selecionar Ana Teste" }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Selecionar Cid Teste" }),
      { shiftKey: true },
    );
    const barra = screen.getByRole("toolbar", {
      name: "Ações para os selecionados",
    });
    expect(barra).toHaveTextContent("3 selecionados");
    expect(
      within(barra).getByRole("button", { name: /Enviar pesquisa/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Desmarcar todos" }),
    ).toBeChecked();

    fireEvent.click(within(barra).getByRole("button", { name: /Reprovar/ }));
    expect(
      await screen.findByText("Reprovar 3 candidatos"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(screen.queryByText("Reprovar 3 candidatos")).toBeNull(),
    );

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("toolbar")).toBeNull());
  });

  it("busca sem resultado: o aviso e Limpar busca", async () => {
    montar({ lista: [cand({ nome: "Ana", cargoDesejado: "Vendedora" })] });
    const busca = await screen.findByPlaceholderText("Buscar candidato");
    fireEvent.change(busca, { target: { value: "vendedora" } });
    expect(
      await screen.findByRole("button", { name: "Ana Teste" }),
    ).toBeInTheDocument();
    fireEvent.change(busca, { target: { value: "zzz" } });
    expect(screen.getByText(/Nenhum candidato para “zzz”/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(
      screen.getByRole("button", { name: "Ana Teste" }),
    ).toBeInTheDocument();
  });

  it("filtrar: a janela conta quem aparece e o botão mostra quantos filtros", async () => {
    montar({
      lista: [
        cand({ nome: "Ana", temCurriculo: true, cidade: "Campinas" }),
        cand({ nome: "Bia", cidade: "Sorocaba" }),
      ],
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Filtrar/ }));
    expect(await screen.findByText("Filtrar candidatos")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Ver 2 candidatos" }),
    ).toBeEnabled();
    fireEvent.click(
      screen.getByRole("checkbox", { name: /Com currículo anexado/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Ver 1 candidato" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Bia Teste" })).toBeNull(),
    );
    expect(
      screen.getByRole("button", { name: /^Filtrar ?1$/ }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(
      screen.getByRole("button", { name: "Bia Teste" }),
    ).toBeInTheDocument();
  });

  it("publicada sem candidatos: o vazio com o Banco e Copiar link", async () => {
    montar({ vista: "quadro" });
    expect(
      await screen.findByText("Nenhum candidato ainda"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Buscar no Banco de talentos" }),
    ).toBeInTheDocument();
  });
});

describe("T232 — aba Sobre a vaga", () => {
  it("vazio com Preencher, meta na própria linha e a divulgação", async () => {
    const { cliente, onNavegar } = montar({ aba: "sobre" });
    const descricao = await screen.findByRole("region", { name: "Descrição" });
    fireEvent.click(
      within(descricao).getByRole("button", { name: "Preencher" }),
    );
    expect(onNavegar).toHaveBeenCalledWith({
      tela: "editar",
      vagaId: "v1",
      secao: 2,
    });
    expect(screen.getByText("Sim")).toBeInTheDocument();
    expect(screen.getByText("Publicada em 01/11/2026")).toBeInTheDocument();
    expect(screen.getByText("Página de carreiras")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Definir" }));
    const campo = screen.getByRole("textbox", {
      name: "Meta para fechar, em dias",
    });
    fireEvent.change(campo, { target: { value: "400" } });
    expect(screen.getByText("De 1 a 365 dias")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
    fireEvent.change(campo, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(cliente.meta).toHaveBeenCalledWith("v1", 20));
    expect(
      await screen.findByText("Meta de 20 dias salva"),
    ).toBeInTheDocument();
  });

  it("meta=1 abre o campo; Esc cancela", async () => {
    montar({ aba: "sobre", abrirMeta: true, d: detalhe({ metaDias: 30 }) });
    const campo = await screen.findByRole("textbox", {
      name: "Meta para fechar, em dias",
    });
    expect(campo).toHaveValue("30");
    expect(
      screen.getByRole("button", { name: "Tirar a meta" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(
      await screen.findByRole("button", { name: "30 dias" }),
    ).toBeInTheDocument();
  });

  it("encerrada: a divulgação diz que saiu ao encerrar", async () => {
    montar({
      aba: "sobre",
      d: detalhe({
        situacao: "encerrada",
        encerradaEm: "2026-11-20T12:00:00.000Z",
      }),
    });
    expect(
      await screen.findByText("Encerrada em 20/11/2026"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Página de carreiras · saiu ao encerrar"),
    ).toBeInTheDocument();
  });
});
