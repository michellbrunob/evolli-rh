import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  enviarDocumentoDoColaborador,
  listarDocumentosDoColaborador,
  listarDocumentosEsperados,
  listarTiposDeDocumento,
  revisarDocumentoDoColaborador,
  type DocumentoColaboradorApi,
  type DocumentoEsperadoApi,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import { ArquivosDoColaborador } from "./ArquivosDoColaborador";

/**
 * T217 — a lista do vínculo na edição: grupos (lei, empresa, se tiver),
 * exigência, pendência, documentos fora da lista, tipo próprio e revisão.
 * Arquivos sintéticos; a API é simulada.
 */
vi.mock("../../../api/colaboradoresClient");

const COLABORADOR = "22222222-2222-2222-2222-222222222222";

const esperado = (
  chave: string,
  rotulo: string,
  sobre: Partial<DocumentoEsperadoApi> = {},
): DocumentoEsperadoApi => ({
  chave,
  categoria: (chave.startsWith("personalizado:")
    ? "personalizado"
    : chave) as DocumentoEsperadoApi["categoria"],
  tipoPersonalizadoId: chave.startsWith("personalizado:")
    ? chave.slice("personalizado:".length)
    : null,
  rotulo,
  grupo: "lei",
  exigencia: "obrigatorio",
  dica: null,
  norma: null,
  ...sobre,
});

const CLT: ListaEsperadaApi = {
  tipoVinculo: "clt",
  itens: [
    esperado("rg", "RG", {
      dica: "RG ou CNH, frente e verso.",
      norma: "eSocial",
    }),
    esperado("cpf", "CPF"),
    esperado("carteira_trabalho", "Carteira de Trabalho", {
      norma: "CLT, art. 29",
    }),
    esperado("reservista", "Certificado de reservista", {
      exigencia: "se_aplicar",
    }),
    esperado("comprovante_endereco", "Comprovante de endereço", {
      grupo: "empresa",
    }),
    esperado("titulo_eleitor", "Título de eleitor", {
      grupo: "empresa",
      exigencia: "opcional",
    }),
    esperado("personalizado:t1", "Certificado de NR-35", {
      grupo: "empresa",
    }),
    esperado("certidao_casamento", "Certidão de casamento", {
      grupo: "se_tiver",
      exigencia: "se_aplicar",
    }),
  ],
};

const PJ: ListaEsperadaApi = {
  tipoVinculo: "pj",
  itens: [
    esperado("cartao_cnpj", "Cartão CNPJ"),
    esperado("contrato_social", "Contrato social"),
    esperado("certidoes_negativas", "Certidões negativas", {
      grupo: "empresa",
      exigencia: "opcional",
    }),
  ],
};

const doc = (
  id: string,
  categoria: DocumentoColaboradorApi["categoria"],
  sobre: Partial<DocumentoColaboradorApi> = {},
): DocumentoColaboradorApi => ({
  id,
  categoria,
  nome: null,
  estado: "aprovado",
  formato: "pdf",
  tamanhoBytes: 2048,
  versao: 1,
  enviadoEm: "2026-11-28T12:00:00.000Z",
  verificadoEm: "2026-11-28T12:00:01.000Z",
  ...sobre,
});

const aguardando = {
  situacao: "aguardando_revisao" as const,
  motivo: null,
  revisadoEm: null,
};

const linhaDe = (nome: string) =>
  screen.getByText(nome, { selector: ".documentos__nome" }).closest("li")!;

const abrirMenu = (botao: HTMLElement) =>
  fireEvent.pointerDown(botao, {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });

function montar(
  props: Partial<Parameters<typeof ArquivosDoColaborador>[0]> = {},
) {
  return render(
    <ArquivosDoColaborador colaboradorId={COLABORADOR} podeOperar {...props} />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperados).mockResolvedValue(CLT);
  vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([]);
  vi.mocked(listarTiposDeDocumento).mockResolvedValue([]);
});

describe("ArquivosDoColaborador (T217) — lista do vínculo", () => {
  it("mostra o vínculo e os três grupos na ordem, cada um com seu título", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(screen.getByText("CLT", { selector: "strong" })).toBeInTheDocument();
    const grupos = screen
      .getAllByRole("heading", { level: 4 })
      .map((h) => h.textContent);
    expect(grupos).toEqual([
      "Exigidos por lei",
      "Pedidos pela empresa",
      "Se a pessoa tiver",
    ]);
    expect(
      within(screen.getByRole("list", { name: "Exigidos por lei" }))
        .getAllByRole("listitem")
        .map((li) => li.querySelector(".documentos__nome")?.textContent),
    ).toEqual([
      "RG",
      "CPF",
      "Carteira de Trabalho",
      "Certificado de reservista",
    ]);
  });

  it("exigência por item: Obrigatório em selo; Opcional e Se aplicar em texto", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(
      within(linhaDe("RG")).getByText("Obrigatório").closest(".evolli-badge"),
    ).toBeInTheDocument();
    expect(linhaDe("Título de eleitor")).toHaveTextContent("Opcional");
    expect(linhaDe("Certificado de reservista")).toHaveTextContent(
      "Se aplicar",
    );
    expect(linhaDe("Certidão de casamento")).toHaveTextContent("Se aplicar");
  });

  it("norma e dica do item aparecem na linha", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(linhaDe("RG")).toHaveTextContent("eSocial");
    expect(linhaDe("RG")).toHaveTextContent("RG ou CNH, frente e verso.");
    expect(linhaDe("Carteira de Trabalho")).toHaveTextContent("CLT, art. 29");
  });

  it("obrigatório sem arquivo fica Pendente; opcional sem arquivo, não", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(linhaDe("CPF")).toHaveTextContent("Pendente");
    expect(linhaDe("Título de eleitor")).not.toHaveTextContent("Pendente");
    expect(linhaDe("Título de eleitor")).toHaveTextContent("Sem arquivo");
  });

  it("PJ: a lista do vínculo não tem Carteira de Trabalho", async () => {
    vi.mocked(listarDocumentosEsperados).mockResolvedValue(PJ);
    montar();
    await screen.findByText("Cartão CNPJ");
    expect(screen.getByText("PJ", { selector: "strong" })).toBeInTheDocument();
    expect(screen.queryByText("Carteira de Trabalho")).toBeNull();
    expect(screen.queryByText("Exigidos por lei")).toBeNull();
  });

  it("PJ (R2-05): os necessários em 'Necessários para o contrato'; o resto em 'Pedidos pela empresa'", async () => {
    vi.mocked(listarDocumentosEsperados).mockResolvedValue(PJ);
    montar();
    const contrato = await screen.findByRole("list", {
      name: "Necessários para o contrato",
    });
    expect(within(contrato).getByText("Cartão CNPJ")).toBeInTheDocument();
    expect(within(contrato).getByText("Contrato social")).toBeInTheDocument();
    expect(
      within(
        screen.getByRole("list", { name: "Pedidos pela empresa" }),
      ).getByText("Certidões negativas"),
    ).toBeInTheDocument();
  });

  it("documento que o vínculo não pede vai para Outros documentos", async () => {
    vi.mocked(listarDocumentosEsperados).mockResolvedValue(PJ);
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-ct", "carteira_trabalho"),
    ]);
    montar();
    await screen.findByText("Cartão CNPJ");
    expect(
      within(screen.getByRole("list", { name: "Outros documentos" })).getByText(
        "Carteira de Trabalho",
      ),
    ).toBeInTheDocument();
  });

  it("contagem e pendência: só os obrigatórios aceitos contam", async () => {
    const onPendencias = vi.fn();
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-rg", "rg"),
      doc("d-cpf", "cpf", { estado: "reprovado" }),
      doc("d-nr", "personalizado", {
        tipoPersonalizadoId: "t1",
        nome: "Certificado de NR-35",
      }),
    ]);
    montar({ onPendencias });
    expect(
      await screen.findByText("2 de 5 obrigatórios enviados."),
    ).toBeInTheDocument();
    await waitFor(() => expect(onPendencias).toHaveBeenLastCalledWith(3));
  });

  it("enviar num item pendente do tipo próprio: sobe com a categoria e o tipo", async () => {
    vi.mocked(enviarDocumentoDoColaborador).mockResolvedValue(
      doc("d-nr", "personalizado", {
        tipoPersonalizadoId: "t1",
        nome: "Certificado de NR-35",
      }),
    );
    montar();
    await screen.findByText("Vínculo:");
    fireEvent.click(
      screen.getByRole("button", {
        name: "Enviar arquivo de Certificado de NR-35",
      }),
    );
    fireEvent.change(screen.getByLabelText("Arquivo do documento"), {
      target: {
        files: [
          new File(["%PDF-1.4"], "nr35.pdf", { type: "application/pdf" }),
        ],
      },
    });
    await waitFor(() =>
      expect(enviarDocumentoDoColaborador).toHaveBeenCalledWith(
        COLABORADOR,
        expect.objectContaining({
          categoria: "personalizado",
          tipoPersonalizadoId: "t1",
        }),
      ),
    );
  });

  it("sem permissão de operar: sem Enviar vários, Tipos da empresa nem Adicionar tipo", async () => {
    montar({ podeOperar: false });
    await screen.findByText("Vínculo:");
    expect(screen.queryByRole("button", { name: /Enviar vários/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Tipos da empresa" }),
    ).toBeNull();
    expect(screen.queryByRole("button", { name: /Adicionar tipo/ })).toBeNull();
  });

  it("Adicionar tipo no fim do grupo abre o formulário de tipo novo", async () => {
    montar();
    await screen.findByText("Vínculo:");
    fireEvent.click(
      screen.getByRole("button", {
        name: "Adicionar tipo em pedidos pela empresa",
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Novo tipo de documento" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Grupo")).toHaveValue("empresa");
  });

  it("Enviar vários abre o painel de envio", async () => {
    montar();
    await screen.findByText("Vínculo:");
    fireEvent.click(screen.getByRole("button", { name: /Enviar vários/ }));
    expect(
      await screen.findByRole("heading", { name: "Enviar vários documentos" }),
    ).toBeInTheDocument();
  });
});

describe("ArquivosDoColaborador (T217) — revisão", () => {
  beforeEach(() => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-rg", "rg", { origem: "portal", revisao: aguardando }),
      doc("d-cpf", "cpf", {
        origem: "portal",
        revisao: {
          situacao: "correcao_pedida",
          motivo: "Falta o verso.",
          revisadoEm: "2026-11-28T13:00:00.000Z",
        },
      }),
      doc("d-ct", "carteira_trabalho", {
        estado: "em_verificacao",
        origem: "portal",
        revisao: aguardando,
      }),
    ]);
    vi.mocked(revisarDocumentoDoColaborador).mockResolvedValue(
      doc("d-rg", "rg"),
    );
  });

  const itensDoMenu = async (nome: string) => {
    abrirMenu(
      within(linhaDe(nome)).getByRole("button", {
        name: `Mais ações: ${nome}`,
      }),
    );
    return (await screen.findAllByRole("menuitem")).map((i) => i.textContent);
  };

  it("aguardando revisão: selo próprio e Aprovar, Reprovar e Pedir correção no menu", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(linhaDe("RG")).toHaveTextContent("Aguardando revisão");
    expect(await itensDoMenu("RG")).toEqual([
      "Aprovar",
      "Reprovar",
      "Pedir correção",
      "Trocar arquivo",
      "Remover",
    ]);
  });

  it("sem antivírus aprovado não há Aprovar (só Reprovar e Pedir correção)", async () => {
    montar();
    await screen.findByText("Vínculo:");
    const itens = await itensDoMenu("Carteira de Trabalho");
    expect(itens).not.toContain("Aprovar");
    expect(itens.slice(0, 2)).toEqual(["Reprovar", "Pedir correção"]);
  });

  it("correção pedida: selo e o motivo na linha; nada a revisar no menu", async () => {
    montar();
    await screen.findByText("Vínculo:");
    expect(linhaDe("CPF")).toHaveTextContent("Correção pedida");
    expect(linhaDe("CPF")).toHaveTextContent("Motivo: Falta o verso.");
    const itens = await itensDoMenu("CPF");
    expect(itens).not.toContain("Aprovar");
    expect(itens).not.toContain("Reprovar");
  });

  it("Aprovar chama a revisão sem motivo e recarrega", async () => {
    montar();
    await screen.findByText("Vínculo:");
    await itensDoMenu("RG");
    fireEvent.click(screen.getByRole("menuitem", { name: "Aprovar" }));
    await waitFor(() =>
      expect(revisarDocumentoDoColaborador).toHaveBeenCalledWith(
        COLABORADOR,
        "d-rg",
        "aprovar",
      ),
    );
    await waitFor(() =>
      expect(listarDocumentosDoColaborador).toHaveBeenCalledTimes(2),
    );
    expect(await screen.findByText("RG: aprovado.")).toBeInTheDocument();
  });

  it("Reprovar exige motivo: sem ele, erro e nada sai; com ele, envia o motivo", async () => {
    montar();
    await screen.findByText("Vínculo:");
    await itensDoMenu("RG");
    fireEvent.click(screen.getByRole("menuitem", { name: "Reprovar" }));
    const janela = await screen.findByRole("dialog", {
      name: "Reprovar documento?",
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Reprovar" }));
    expect(within(janela).getByRole("alert")).toHaveTextContent(/motivo/);
    expect(revisarDocumentoDoColaborador).not.toHaveBeenCalled();
    fireEvent.change(within(janela).getByLabelText("Motivo"), {
      target: { value: "  Imagem ilegível. " },
    });
    fireEvent.click(within(janela).getByRole("button", { name: "Reprovar" }));
    await waitFor(() =>
      expect(revisarDocumentoDoColaborador).toHaveBeenCalledWith(
        COLABORADOR,
        "d-rg",
        "reprovar",
        "Imagem ilegível.",
      ),
    );
  });

  it("Pedir correção envia a decisão certa com o motivo", async () => {
    montar();
    await screen.findByText("Vínculo:");
    await itensDoMenu("RG");
    fireEvent.click(screen.getByRole("menuitem", { name: "Pedir correção" }));
    const janela = await screen.findByRole("dialog", {
      name: "Pedir correção?",
    });
    fireEvent.change(within(janela).getByLabelText("Motivo"), {
      target: { value: "Envie frente e verso." },
    });
    fireEvent.click(
      within(janela).getByRole("button", { name: "Pedir correção" }),
    );
    await waitFor(() =>
      expect(revisarDocumentoDoColaborador).toHaveBeenCalledWith(
        COLABORADOR,
        "d-rg",
        "pedir_correcao",
        "Envie frente e verso.",
      ),
    );
  });

  it("documento do RH (sem revisão pendente): o menu não oferece revisão", async () => {
    vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
      doc("d-rg", "rg", {
        origem: "rh",
        revisao: { situacao: "aprovado", motivo: null, revisadoEm: null },
      }),
    ]);
    montar();
    await screen.findByText("Vínculo:");
    expect(await itensDoMenu("RG")).toEqual(["Trocar arquivo", "Remover"]);
  });
});
