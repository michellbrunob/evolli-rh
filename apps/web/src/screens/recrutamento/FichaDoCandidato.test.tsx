/**
 * T232 — R-15: a ficha do candidato na vaga, em abas guardadas na URL.
 * Reprovação só para quem foi reprovado (com "Enviar agora" do retorno),
 * "Mover para {próxima}" com Desfazer, navegação J/K e "X de N", editar
 * dados só com mudança, exclusão pela LGPD só com o nome conferido e o
 * estado de não encontrado. Dados sintéticos.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, vi } from "vitest";
import { assentar, it } from "../../test/itAssentado";
import {
  ErroDoRecrutamento,
  type CandidaturaDoFunil,
  type ClienteDoRecrutamento,
  type FichaDoCandidato as Ficha,
  type PerguntaDoRoteiro,
} from "../../api/recrutamentoClient";
import { MENSAGEM_EXPORTACAO_NAO_REGISTRADA } from "../../api/exportacoesClient";
import {
  esperarRegistroAntesDe,
  falharORegistroDaExportacao,
} from "../../test/registroDeExportacao";
import { baixarArquivo } from "../dashboard/exportacao";
import { GarantirAvisos } from "../pesquisas/avisos";
import { FichaDoCandidato } from "./FichaDoCandidato";
import type { AbaDaFicha } from "./rotasDeRecrutamento";

vi.mock("../dashboard/exportacao", async (original) => {
  const actual = await original<typeof import("../dashboard/exportacao")>();
  return { ...actual, baixarArquivo: vi.fn() };
});

const VAGA = "11111111-1111-4111-8111-111111111111";
const CAND = "22222222-2222-4222-8222-222222222222";
const OUTRA = "33333333-3333-4333-8333-333333333333";

function ficha(
  p: Partial<Ficha["candidatura"]> = {},
  extra: Partial<Ficha> = {},
): Ficha {
  return {
    candidatura: {
      id: CAND,
      talentoId: "t1",
      nome: "Joana",
      sobrenome: "Sintética Teste",
      email: "joana@exemplo.test",
      telefone: "31999990000",
      cidade: "Cidade Sintética",
      uf: "MG",
      experiencia: null,
      etapa: "inscritos",
      etapaDesde: "2026-11-01T12:00:00.000Z",
      origem: "formulario",
      criadoEm: "2026-11-01T12:00:00.000Z",
      colaboradorId: null,
      contratadaEm: null,
      reprovadaEm: null,
      motivoReprovacao: null,
      motivoNome: null,
      temCurriculo: false,
      vagaId: VAGA,
      cpf: null,
      cep: null,
      bairro: null,
      mensagem: null,
      comentarioReprovacao: null,
      etapaAntesDaReprovacao: null,
      vaga: { id: VAGA, titulo: "Analista Sintético", situacao: "publicada" },
      ...p,
    },
    talento: {
      id: "t1",
      origem: "candidatura",
      cargoDesejado: "Analista",
      sobre: null,
      colaboradorId: null,
      criadoEm: "2026-11-01T12:00:00.000Z",
      candidaturas: 1,
    },
    curriculos: [],
    anotacoes: [],
    historico: [],
    emails: [],
    ...extra,
  };
}

const vizinho = (
  id: string,
  etapa: CandidaturaDoFunil["etapa"],
  nome: string,
) =>
  ({
    id,
    nome,
    sobrenome: null,
    email: `${id.slice(0, 4)}@exemplo.test`,
    etapa,
  }) as CandidaturaDoFunil;

function montar(
  f: Ficha | Error,
  {
    aba = null,
    vizinhos = [] as CandidaturaDoFunil[],
    roteiro = [] as PerguntaDoRoteiro[],
  }: {
    aba?: AbaDaFicha | null;
    vizinhos?: CandidaturaDoFunil[];
    roteiro?: PerguntaDoRoteiro[];
  } = {},
) {
  const cliente = {
    ficha:
      f instanceof Error
        ? vi.fn().mockRejectedValue(f)
        : vi.fn().mockResolvedValue(f),
    funil: vi.fn().mockResolvedValue({ candidaturas: vizinhos }),
    roteiro: vi.fn().mockResolvedValue(roteiro),
    documentos: vi.fn().mockResolvedValue([]),
    mover: vi.fn().mockResolvedValue({ movidas: 1 }),
    desfazerReprovacao: vi.fn().mockResolvedValue({ etapa: "triagem" }),
    avisarReprovacao: vi.fn().mockResolvedValue({ avisado: true }),
    excluirTalento: vi.fn().mockResolvedValue({ id: "t1" }),
    corrigirDados: vi.fn().mockResolvedValue({ id: CAND }),
    pesquisasDaCandidatura: vi.fn().mockResolvedValue([]),
    previaDoEmail: vi
      .fn()
      .mockResolvedValue({ assunto: "Assunto", texto: "Texto" }),
    urlDoCurriculo: vi.fn(() => "#"),
    arquivoDoCurriculo: vi.fn(),
    anotar: vi.fn(),
    editarAnotacao: vi.fn(),
    excluirAnotacao: vi.fn(),
  } as unknown as ClienteDoRecrutamento &
    Record<string, ReturnType<typeof vi.fn>>;
  const onNavegar = vi.fn();
  render(
    <GarantirAvisos>
      <FichaDoCandidato
        cliente={cliente}
        vagaId={VAGA}
        candidaturaId={CAND}
        aba={aba}
        onNavegar={onNavegar}
      />
    </GarantirAvisos>,
  );
  return { cliente, onNavegar };
}

describe("T232 — ficha do candidato em abas", () => {
  it("abre a seção da URL e troca de aba sem criar histórico", async () => {
    const { onNavegar } = montar(ficha(), { aba: "dados" });
    const aba = await screen.findByRole("tab", { name: "Dados pessoais" });
    expect(aba).toHaveAttribute("aria-selected", "true");
    expect(
      screen.queryByRole("tab", { name: "Reprovação" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Candidatura" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Anotações/ }));
    expect(onNavegar).toHaveBeenCalledWith(
      {
        tela: "candidato",
        vagaId: VAGA,
        candidaturaId: CAND,
        aba: "anotacoes",
      },
      { substituir: true },
    );
  });

  it("sem aba na URL, abre o roteiro; o cabeçalho tem o selo e a faixa de contato", async () => {
    montar(ficha());
    expect(
      await screen.findByRole("tab", { name: "Roteiro de entrevista" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      within(screen.getByRole("heading", { level: 1 })).getByText(
        "Em Inscritos",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("joana@exemplo.test")).toBeInTheDocument();
    // CPF ausente aparece como "Não informado".
    expect(screen.getAllByText("Não informado").length).toBeGreaterThan(0);
  });

  it("reprovado: abre a Reprovação, mostra quem reprovou e envia o retorno que faltou", async () => {
    const { cliente } = montar(
      ficha(
        {
          etapa: "reprovados",
          reprovadaEm: "2026-11-05T12:00:00.000Z",
          motivoNome: "Perfil diferente da vaga",
          etapaAntesDaReprovacao: "triagem",
        },
        {
          historico: [
            {
              id: "e1",
              tipo: "reprovacao",
              etapaDe: "triagem",
              etapaPara: "reprovados",
              autorNome: "Pessoa do RH",
              criadoEm: "2026-11-05T12:00:00.000Z",
            },
          ],
        },
      ),
    );
    expect(
      await screen.findByRole("tab", { name: "Reprovação" }),
    ).toHaveAttribute("aria-selected", "true");
    expect(screen.getAllByText("Pessoa do RH").length).toBeGreaterThan(0);
    expect(
      within(screen.getByRole("heading", { level: 1 })).getByText(
        "Em Reprovados",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Desfazer reprovação/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Reprovar" }),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enviar agora" }));
    await waitFor(() =>
      expect(cliente.avisarReprovacao).toHaveBeenCalledWith(CAND),
    );
  });

  it("reprovado com o retorno já registrado: sem 'Enviar agora'", async () => {
    montar(
      ficha(
        { etapa: "reprovados" },
        {
          emails: [
            {
              tipo: "reprovacao",
              situacao: "enviado",
              em: "2026-11-05T12:00:00.000Z",
            },
          ],
        },
      ),
    );
    await screen.findByRole("heading", { name: "E-mail de retorno" });
    expect(screen.getByText("Enviado")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Enviar agora" }),
    ).not.toBeInTheDocument();
  });

  it("'Mover para Triagem' move e o aviso desfaz voltando para Inscritos", async () => {
    const { cliente } = montar(ficha());
    fireEvent.click(
      await screen.findByRole("button", { name: /Mover para Triagem/ }),
    );
    await waitFor(() =>
      expect(cliente.mover).toHaveBeenCalledWith([CAND], "triagem"),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() =>
      expect(cliente.mover).toHaveBeenLastCalledWith([CAND], "inscritos"),
    );
  });

  it("navegador: 'X de N em {etapa}' e J abre o próximo da mesma etapa", async () => {
    const { onNavegar } = montar(ficha(), {
      vizinhos: [
        vizinho(CAND, "inscritos", "Joana"),
        vizinho("44444444-4444-4444-8444-444444444444", "triagem", "Fora"),
        vizinho(OUTRA, "inscritos", "Bruna"),
      ],
    });
    expect(
      await screen.findByRole("button", { name: /1 de 2 em Inscritos/ }),
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "j" });
    expect(onNavegar).toHaveBeenCalledWith(
      { tela: "candidato", vagaId: VAGA, candidaturaId: OUTRA },
      { substituir: true },
    );
  });

  it("navegador: a busca agrupa a etapa e avisa quando ninguém confere", async () => {
    montar(ficha(), {
      vizinhos: [
        vizinho(CAND, "inscritos", "Joana"),
        vizinho(OUTRA, "triagem", "Bruna"),
      ],
    });
    fireEvent.click(
      await screen.findByRole("button", { name: /1 de 1 em Inscritos/ }),
    );
    const busca = screen.getByRole("combobox", { name: "Buscar nesta vaga" });
    fireEvent.change(busca, { target: { value: "bru" } });
    const lista = screen.getByRole("listbox", {
      name: "Candidatos desta vaga",
    });
    expect(within(lista).getByText("Outras etapas")).toBeInTheDocument();
    fireEvent.change(busca, { target: { value: "zzz" } });
    expect(
      screen.getByText("Ninguém com esse nome nesta vaga."),
    ).toBeInTheDocument();
  });

  it("editar dados: Salvar só habilita com mudança; o CPF explica para que serve", async () => {
    const { cliente } = montar(ficha(), { aba: "dados" });
    fireEvent.click(
      await screen.findByRole("button", { name: "Editar dados pessoais" }),
    );
    const dialogo = await screen.findByRole("dialog");
    const salvar = within(dialogo).getByRole("button", { name: "Salvar" });
    expect(salvar).toBeDisabled();
    expect(
      within(dialogo).getByText(
        "Necessário para o candidato responder pesquisas.",
      ),
    ).toBeInTheDocument();
    // T232 — CPF, telefone e CEP com máscara enquanto digita.
    fireEvent.change(within(dialogo).getByLabelText(/^CPF/), {
      target: { value: "52998224725" },
    });
    expect(within(dialogo).getByLabelText(/^CPF/)).toHaveValue(
      "529.982.247-25",
    );
    fireEvent.change(within(dialogo).getByLabelText(/^Telefone com DDD/), {
      target: { value: "31999990000" },
    });
    expect(within(dialogo).getByLabelText(/^Telefone com DDD/)).toHaveValue(
      "(31) 99999-0000",
    );
    fireEvent.change(within(dialogo).getByLabelText(/^CEP/), {
      target: { value: "30140072" },
    });
    expect(within(dialogo).getByLabelText(/^CEP/)).toHaveValue("30140-072");
    expect(salvar).toBeEnabled();
    fireEvent.click(salvar);
    await waitFor(() =>
      expect(cliente.corrigirDados).toHaveBeenCalledWith(
        CAND,
        expect.objectContaining({ cpf: "529.982.247-25" }),
      ),
    );
  });

  it("LGPD: 'Excluir dados' só habilita com o nome completo conferido", async () => {
    const { cliente, onNavegar } = montar(ficha(), { aba: "dados" });
    fireEvent.click(
      await screen.findByRole("button", { name: "Excluir dados" }),
    );
    const dialogo = await screen.findByRole("dialog");
    const botao = within(dialogo).getByRole("button", {
      name: "Excluir dados",
    });
    const campo = within(dialogo).getByLabelText(/Para confirmar/);
    expect(botao).toBeDisabled();
    fireEvent.change(campo, { target: { value: "Joana" } });
    expect(botao).toBeDisabled();
    fireEvent.change(campo, { target: { value: "  joana  sintetica teste " } });
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    await waitFor(() =>
      expect(cliente.excluirTalento).toHaveBeenCalledWith(
        "t1",
        "joana sintetica teste",
      ),
    );
    await waitFor(() =>
      expect(onNavegar).toHaveBeenCalledWith(
        { tela: "vaga", vagaId: VAGA, aba: "candidatos", vista: "quadro" },
        { substituir: true },
      ),
    );
  });

  it("não encontrado: oferece voltar para a vaga", async () => {
    const { onNavegar } = montar(new ErroDoRecrutamento(404, {}));
    expect(
      await screen.findByText("Candidato não encontrado"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voltar para a vaga" }));
    expect(onNavegar).toHaveBeenCalledWith({
      tela: "vaga",
      vagaId: VAGA,
      aba: "candidatos",
      vista: "quadro",
    });
  });

  it("falha ao abrir: 'Tentar de novo' carrega outra vez", async () => {
    const { cliente } = montar(new ErroDoRecrutamento(500, {}));
    fireEvent.click(
      await screen.findByRole("button", { name: "Tentar de novo" }),
    );
    await waitFor(() => expect(cliente.ficha).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Não deu para abrir a ficha")).toBeInTheDocument();
  });
});

describe("T242 — exportações da ficha registradas na trilha (R-227)", () => {
  const PERGUNTA: PerguntaDoRoteiro = {
    id: "q1",
    bloco: "experiencia",
    pergunta: "Conte sobre você.",
    verifica: null,
    bomSinal: [],
    alerta: [],
    anotacao: null,
    criadoPorNome: null,
    criadoEm: "2026-11-01T12:00:00.000Z",
  };

  async function exportar(item: RegExp) {
    vi.mocked(baixarArquivo).mockClear();
    montar(ficha(), { roteiro: [PERGUNTA] });
    await screen.findByRole("tab", { name: "Roteiro de entrevista" });
    fireEvent.pointerDown(screen.getByRole("button", { name: "Exportar" }), {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    const opcao = await screen.findByRole("menuitem", { name: item });
    await waitFor(() =>
      expect(opcao).not.toHaveAttribute("aria-disabled", "true"),
    );
    fireEvent.click(opcao);
    await assentar();
  }

  it.each([[/Ficha completa em PDF/], [/Roteiro de entrevista em PDF/]])(
    "%s: registra o candidato antes de baixar",
    async (item) => {
      await exportar(item);
      await waitFor(() => expect(baixarArquivo).toHaveBeenCalledTimes(1));
      esperarRegistroAntesDe(baixarArquivo, "ficha_do_candidato", CAND);
    },
  );

  it.each([[/Ficha completa em PDF/], [/Roteiro de entrevista em PDF/]])(
    "%s sem registro: nada sai e o aviso de erro aparece",
    async (item) => {
      falharORegistroDaExportacao();
      await exportar(item);
      expect(
        await screen.findByText(MENSAGEM_EXPORTACAO_NAO_REGISTRADA),
      ).toBeInTheDocument();
      expect(baixarArquivo).not.toHaveBeenCalled();
    },
  );
});
