import { fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listarDocumentosDoColaborador,
  listarDocumentosEsperados,
  listarTiposDeDocumento,
  removerDocumentoDoColaborador,
  type DocumentoColaboradorApi,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import { IconeModeloDoDocumento } from "../../../ui/icones";
import { ArquivosDoColaborador } from "./ArquivosDoColaborador";

/**
 * T217 — 5ª revisão lado a lado da edição › Documentos (e da etapa 4, que
 * usa a mesma grade): as colunas medidas para o contêiner real de 773 px a
 * 1366 px (R5-01), o dia do envio no fuso de negócio (R5-02), o foco depois
 * de remover (R5-03), o modelo ao lado do nome sem aumentar a linha (R5-04)
 * e o campo de "Outros" com a altura do "Adicionar" (R5-05).
 */
vi.mock("../../../api/colaboradoresClient");
vi.mock("../../dashboard/exportacao", () => ({ baixarArquivo: vi.fn() }));

const COLABORADOR = "66666666-6666-6666-6666-666666666666";

const LISTA: ListaEsperadaApi = {
  tipoVinculo: "clt",
  itens: [
    {
      chave: "rg",
      categoria: "rg",
      tipoPersonalizadoId: null,
      rotulo: "RG",
      grupo: "lei",
      exigencia: "obrigatorio",
      dica: null,
      norma: null,
    },
  ],
};

const doc = (
  id: string,
  sobre: Partial<DocumentoColaboradorApi> = {},
): DocumentoColaboradorApi => ({
  id,
  categoria: "rg",
  nome: null,
  nomeArquivo: "rg.pdf",
  estado: "aprovado",
  formato: "pdf",
  tamanhoBytes: 2048,
  versao: 1,
  enviadoEm: "2026-11-28T12:00:00.000Z",
  verificadoEm: "2026-11-28T12:00:01.000Z",
  ...sobre,
});

const css = () =>
  readFileSync(
    "src/screens/pessoas/documentos/documentos.css",
    "utf-8",
  ).replace(/\r\n/g, "\n");

/** O corpo da regra CSS com exatamente este seletor (no começo da linha). */
const regra = (seletor: string) => {
  const texto = css();
  const inicio = texto.indexOf(`\n${seletor} {`);
  if (inicio === -1) return "";
  return texto.slice(inicio, texto.indexOf("}", inicio));
};

const rem = (nome: string) => {
  const achado = regra(".documentos").match(
    new RegExp(`--documentos-${nome}: ([\\d.]+)rem;`),
  );
  return achado ? Number(achado[1]) * 16 : Number.NaN;
};

/** Medidas da página real a 1366 px (contêiner da edição e textos). */
const CONTEINER = 773;
const MARGEM_DA_LINHA = 2 * 17;
/** O vão entre as colunas, lido do CSS (8 px com --space-xs; 12 px antes). */
const vaoDaGrade = () =>
  /\n {2}gap: var\(--space-xs\);/.test(regra(".documentos__linha")) ? 8 : 12;
const VAO = 8;
const NOME_MAIS_LONGO = 289; // "Certidão de casamento ou união estável"
/** "Certificado de reservista" (175) + vão (8) + selo "Lei 4.375/1964" (108). */
const NOME_COM_SELO_MAIS_LONGO = 175 + 8 + 108;
const DATA_DO_ENVIO = 149; // "Enviado em 28/11/2026"
const ICONE_DO_ARQUIVO = 18;
const SELO_MAIS_LARGO = 115; // "Sem arquivo"
/** O estado ≥ 11rem na edição a 1366 px (pedido da revisão). */
const ESTADO_NA_EDICAO = 11 * 16;
/** O mínimo da trilha: 7.5rem (a etapa 4 continua em colunas). */
const ESTADO_MINIMO = 7.5 * 16;
/** Linha da etapa 4 da Nova admissão a 1366 px (726 − 2 de borda). */
const CONTEINER_DA_ETAPA = 724;

const estadoEm = (conteiner: number) =>
  conteiner -
  MARGEM_DA_LINHA -
  rem("rotulo") -
  rem("acoes") -
  rem("exigencia") -
  3 * vaoDaGrade();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperados).mockResolvedValue(LISTA);
  vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([]);
  vi.mocked(listarTiposDeDocumento).mockResolvedValue([]);
});

const montar = () =>
  render(<ArquivosDoColaborador colaboradorId={COLABORADOR} podeOperar />);

const linhaDe = (nome: string) =>
  screen.getByText(nome, { selector: ".documentos__nome" }).closest("li")!;

describe("ArquivosDoColaborador (T217) — 5ª revisão", () => {
  describe("R5-01: a grade para o contêiner real de 773 px", () => {
    it("o rótulo é fixo e cabe o nome mais longo da lista (289 px) numa linha", () => {
      expect(regra(".documentos")).toMatch(/--documentos-rotulo: 18\.25rem;/);
      expect(rem("rotulo")).toBeGreaterThanOrEqual(NOME_MAIS_LONGO);
      expect(rem("rotulo")).toBeLessThan(NOME_MAIS_LONGO + 8);
    });

    it("o rótulo cabe também o nome mais longo com o selo da norma (291 px)", () => {
      expect(rem("rotulo")).toBeGreaterThanOrEqual(NOME_COM_SELO_MAIS_LONGO);
    });

    it("o estado tem mínimo de 7.5rem e fica com o resto (1fr)", () => {
      expect(regra(".documentos")).toMatch(
        /--documentos-estado: minmax\(7\.5rem, 1fr\);/,
      );
    });

    it("as ações têm a largura de Ver, Baixar e ⋯ (3 × 44 px + 2 vãos)", () => {
      expect(regra(".documentos")).toMatch(/--documentos-acoes: 9\.25rem;/);
      expect(rem("acoes")).toBe(3 * 44 + 2 * 8);
      expect(rem("botao")).toBe(164);
    });

    it("o vão entre as colunas é o de 8 px", () => {
      expect(regra(".documentos__linha")).toMatch(/gap: var\(--space-xs\);/);
      expect(regra(".documentos__novo")).toMatch(/gap: var\(--space-xs\);/);
    });

    it("o vão é um só (linhas e colunas), sem os 12 px de antes nas colunas", () => {
      expect(regra(".documentos__linha")).not.toMatch(
        /gap: var\(--space-xs\) var/,
      );
      expect(vaoDaGrade()).toBe(8);
    });

    it("a 773 px o estado tem 179 px: ≥ 11rem e a data do envio inteira ao lado do ícone", () => {
      expect(estadoEm(CONTEINER)).toBe(179);
      expect(estadoEm(CONTEINER)).toBeGreaterThanOrEqual(ESTADO_NA_EDICAO);
      expect(
        estadoEm(CONTEINER) - ICONE_DO_ARQUIVO - VAO,
      ).toBeGreaterThanOrEqual(DATA_DO_ENVIO);
      expect(regra(".documentos__arquivo")).toMatch(
        /gap: var\(--space-xxs\) var\(--space-xs\);/,
      );
    });

    it("sem arquivo, o 'Enviar arquivo' (164 px) ocupa estado e ações, alinhado à direita", () => {
      const regraDaLinha = regra(
        ".documentos__linha:not(:has(.documentos__arquivo)) > .documentos__acoes",
      );
      expect(regraDaLinha).toMatch(/grid-column: 2 \/ 4;/);
    });

    it("sem arquivo, o botão fica à direita (borda direita das ações)", () => {
      expect(
        regra(
          ".documentos__linha:not(:has(.documentos__arquivo)) > .documentos__acoes",
        ),
      ).toMatch(/justify-self: end;/);
    });

    it("sem arquivo, o selo mais largo e o botão não se tocam (773 px na edição, 724 px na etapa 4)", () => {
      // Medido: "Sem arquivo" (115 px) + "Enviar arquivo" (164 px).
      const folga = (linha: number) =>
        estadoEm(linha) + VAO + rem("acoes") - SELO_MAIS_LARGO - rem("botao");
      expect(folga(CONTEINER)).toBeGreaterThanOrEqual(VAO);
      expect(folga(CONTEINER_DA_ETAPA)).toBeGreaterThan(4);
      // Sem a regra, o botão (164 px) não caberia na coluna das ações.
      expect(rem("botao")).toBeGreaterThan(rem("acoes"));
    });

    it("a regra da linha sem arquivo vem antes da forma estreita (que a substitui)", () => {
      const seletor =
        "\n.documentos__linha:not(:has(.documentos__arquivo)) > .documentos__acoes {";
      const posicao = css().indexOf(seletor);
      expect(posicao).toBeGreaterThan(-1);
      expect(posicao).toBeLessThan(
        css().indexOf("@container documentos (max-width: 44.75rem) {"),
      );
    });

    it("a etapa 4 (724 px de linha) continua em colunas, com 130 px de estado", () => {
      expect(estadoEm(CONTEINER_DA_ETAPA)).toBe(130);
      expect(estadoEm(CONTEINER_DA_ETAPA)).toBeGreaterThanOrEqual(
        ESTADO_MINIMO,
      );
      expect(CONTEINER_DA_ETAPA + 2).toBeGreaterThan(44.75 * 16);
    });

    it("a forma estreita começa onde os mínimos já não cabem (44.75rem = 716 px)", () => {
      expect(css()).toContain("@container documentos (max-width: 44.75rem) {");
      expect(css()).not.toContain("@container documentos (max-width: 44rem)");
      const minimo =
        rem("rotulo") +
        ESTADO_MINIMO +
        rem("acoes") +
        rem("exigencia") +
        3 * VAO +
        MARGEM_DA_LINHA +
        2;
      expect(minimo).toBe(44.75 * 16);
      // A 1366 px o contêiner tem 775 px (773 + bordas): a grade de colunas.
      expect(CONTEINER + 2).toBeGreaterThan(44.75 * 16);
    });

    it("o nome e a data cortam com reticências dentro da coluna", () => {
      expect(regra(".documentos__arquivo-nome")).toMatch(
        /text-overflow: ellipsis;/,
      );
      expect(regra(".documentos__arquivo-tamanho")).toMatch(
        /text-overflow: ellipsis;/,
      );
    });

    it("a data esconde o que passa da coluna (não encosta no 'Ver')", () => {
      const data = regra(".documentos__arquivo-tamanho");
      expect(data).toMatch(/overflow: hidden;/);
      expect(data).toMatch(/white-space: nowrap;/);
    });

    it("a data corta do mesmo jeito que o nome do arquivo", () => {
      const nome = regra(".documentos__arquivo-nome");
      const data = regra(".documentos__arquivo-tamanho");
      for (const declaracao of [
        "overflow: hidden;",
        "text-overflow: ellipsis;",
        "white-space: nowrap;",
      ]) {
        expect(nome).toContain(declaracao);
        expect(data).toContain(declaracao);
      }
    });

    it("a data cortada continua inteira no título (passar o mouse)", async () => {
      vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([doc("d1")]);
      montar();
      const data = await screen.findByText(/^Enviado em /);
      expect(data).toHaveAttribute("title", data.textContent);
    });
  });

  describe("R5-02: o dia do envio no fuso de negócio", () => {
    it("envio às 21:43 de Brasília (00:43Z) mostra o dia de Brasília", async () => {
      vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
        doc("d1", { enviadoEm: "2026-11-29T00:43:00.000Z" }),
      ]);
      montar();
      expect(
        await screen.findByText("Enviado em 28/11/2026"),
      ).toBeInTheDocument();
      expect(screen.queryByText(/29\/11\/2026/)).toBeNull();
    });

    it("envio às 02:59Z (23:59 de Brasília) também fica no dia anterior", async () => {
      vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
        doc("d1", { enviadoEm: "2026-11-01T02:59:00.000Z" }),
      ]);
      montar();
      expect(
        await screen.findByText("Enviado em 31/10/2026"),
      ).toBeInTheDocument();
    });

    it("sem nome original, o dia ao lado do formato também é o de Brasília", async () => {
      vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([
        doc("d1", {
          nomeArquivo: null,
          enviadoEm: "2026-11-29T00:43:00.000Z",
        }),
      ]);
      montar();
      expect(await screen.findByText(/· 28\/11\/2026$/)).toBeInTheDocument();
      expect(screen.queryByText(/29\/11\/2026/)).toBeNull();
    });

    it("nenhum instante do módulo vira dia com slice(0, 10)", () => {
      const fonte = readFileSync(
        "src/screens/pessoas/documentos/ArquivosDoColaborador.tsx",
        "utf-8",
      );
      expect(fonte).not.toMatch(/enviadoEm\.slice\(0, 10\)/);
      expect(fonte).not.toMatch(/iso\.slice\(0, 10\)/);
    });
  });

  describe("R5-03: o foco depois de remover", () => {
    it("o título da lista pode receber o foco (último destino)", async () => {
      montar();
      const titulo = await screen.findByRole("heading", {
        name: "Documentos do vínculo",
      });
      expect(titulo).toHaveAttribute("tabindex", "-1");
    });

    it("removido o RG, o foco vai ao 'Enviar arquivo' da mesma linha (não ao corpo)", async () => {
      vi.mocked(listarDocumentosDoColaborador)
        .mockResolvedValueOnce([doc("d1")])
        .mockResolvedValue([]);
      vi.mocked(removerDocumentoDoColaborador).mockResolvedValue();
      montar();
      await screen.findByText("rg.pdf");
      fireEvent.pointerDown(
        within(linhaDe("RG")).getByRole("button", { name: "Mais ações: RG" }),
        { button: 0, ctrlKey: false, pointerType: "mouse" },
      );
      fireEvent.click(await screen.findByRole("menuitem", { name: "Remover" }));
      fireEvent.click(
        within(
          await screen.findByRole("alertdialog", {
            name: "Remover documento?",
          }),
        ).getByRole("button", { name: "Remover" }),
      );
      const enviar = await screen.findByRole("button", {
        name: "Enviar arquivo de RG",
      });
      await vi.waitFor(() => expect(enviar).toHaveFocus());
      expect(document.activeElement).not.toBe(document.body);
    });
  });

  describe("R5-04 e R5-05: alturas da linha", () => {
    it("R5-04: o modelo tem a altura do texto e a área de toque de 44 px num pseudo-elemento", () => {
      const botao = regra(".documentos__botao-modelo.documentos__botao-modelo");
      expect(botao).toMatch(/position: relative;/);
      expect(botao).toMatch(/\n {2}height: 1\.25rem;/);
      const area = regra(".documentos__botao-modelo::before");
      expect(area).toMatch(/content: "";/);
      expect(area).toMatch(/position: absolute;/);
      expect(area).toMatch(
        /inset: calc\(\(1\.25rem - var\(--touch-target\)\) \/ 2\)\s+calc\(\(1\.5rem - var\(--touch-target\)\) \/ 2\);/,
      );
    });

    it("R5-04: o mínimo do modelo também é a altura do texto (vence os 44 px do botão de ícone)", () => {
      expect(
        regra(".documentos__botao-modelo.documentos__botao-modelo"),
      ).toMatch(/min-height: 1\.25rem;/);
    });

    it("R5-04: a altura do modelo (20 px) não passa a da linha do nome (21 px)", () => {
      const altura = regra(
        ".documentos__botao-modelo.documentos__botao-modelo",
      ).match(/\n {2}height: ([\d.]+)rem;/);
      expect(altura).not.toBeNull();
      expect(Number(altura![1]) * 16).toBeLessThanOrEqual(21);
    });

    it("R5-04: na edição, o modelo da linha sem arquivo usa o ícone próprio", async () => {
      vi.mocked(listarDocumentosEsperados).mockResolvedValue({
        tipoVinculo: "clt",
        itens: [
          {
            chave: "personalizado:t1",
            categoria: "personalizado",
            tipoPersonalizadoId: "t1",
            rotulo: "Termo de sigilo",
            grupo: "empresa",
            exigencia: "opcional",
            dica: null,
            norma: null,
            temModelo: true,
          },
        ],
      });
      montar();
      const modelo = await screen.findByRole("button", {
        name: "Baixar modelo de Termo de sigilo",
      });
      const proprio = render(<IconeModeloDoDocumento tamanho={16} />).container;
      expect(modelo.querySelector("svg")!.outerHTML).toBe(
        proprio.querySelector("svg")!.outerHTML,
      );
    });

    it("R5-05: o campo de 'Outros' tem a altura do botão 'Adicionar'", () => {
      expect(regra(".documentos__novo-campo input")).toMatch(
        /\n {2}height: var\(--altura-botao\);/,
      );
    });

    it("R5-05: o mínimo do campo também é o do botão (vence os 44 px do controle)", () => {
      expect(regra(".documentos__novo-campo input")).toMatch(
        /min-height: var\(--altura-botao\);/,
      );
    });

    it("R5-05: --altura-botao é a altura do botão de texto do sistema", () => {
      const botao = readFileSync("src/ui/Button.tsx", "utf-8");
      expect(botao).toMatch(/min-h-\[var\(--altura-botao\)\]/);
      expect(regra(".documentos__novo-campo input")).toContain(
        "var(--altura-botao)",
      );
    });
  });
});
