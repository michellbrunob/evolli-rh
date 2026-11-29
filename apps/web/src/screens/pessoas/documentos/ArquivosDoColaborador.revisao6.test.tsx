import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listarDocumentosDoColaborador,
  listarDocumentosEsperados,
  listarTiposDeDocumento,
  type DocumentoColaboradorApi,
  type ListaEsperadaApi,
} from "../../../api/colaboradoresClient";
import { ArquivosDoColaborador } from "./ArquivosDoColaborador";
import { ArquivoDaLinha } from "./PecasDosDocumentos";

/**
 * T217 — 6ª revisão lado a lado da edição › Documentos (e da etapa 4, que
 * usa a mesma grade): o nome longo do arquivo quebra em até duas linhas
 * antes das reticências (R6-01) e, na forma estreita, o selo do arquivo e
 * as ações dividem a mesma linha (R6-02).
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

const NOME_LONGO =
  "comprovante-de-residencia-atualizado-novembro-2026-frente-e-verso.pdf";

const doc = (
  id: string,
  sobre: Partial<DocumentoColaboradorApi> = {},
): DocumentoColaboradorApi => ({
  id,
  categoria: "rg",
  nome: null,
  nomeArquivo: NOME_LONGO,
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
const regra = (seletor: string, texto = css(), recuo = "") => {
  const inicio = texto.indexOf(`\n${recuo}${seletor} {`);
  if (inicio === -1) return "";
  return texto.slice(inicio, texto.indexOf("}", inicio));
};

/**
 * O primeiro bloco da forma estreita (a grade das linhas), com os seletores
 * que o Prettier quebra em várias linhas juntados numa só.
 */
const estreito = () => {
  const texto = css();
  const inicio = texto.indexOf("@container documentos (max-width: 44.75rem) {");
  return texto
    .slice(inicio, texto.indexOf("\n}\n", inicio))
    .replace(/\n {4}(?=[>.:])/g, " ");
};

const COM_SELO = ".documentos__linha:has(.documentos__arquivo > :nth-child(3))";
const noEstreito = (resto: string) => regra(resto, estreito(), "  ");

/** As declarações de uma regra, como mapa propriedade → valor. */
const declaracoes = (corpo: string) =>
  Object.fromEntries(
    corpo
      .slice(corpo.indexOf("{") + 1)
      .split(";")
      .map((d) => d.replace(/\/\*[\s\S]*?\*\//g, "").trim())
      .filter((d) => d.includes(":"))
      .map((d) => [
        d.slice(0, d.indexOf(":")).trim(),
        d.slice(d.indexOf(":") + 1).trim(),
      ]),
  ) as Record<string, string>;

/** Onde cada peça da linha com selo fica na forma estreita (R6-02). */
const posicoes = () => {
  const de = (resto: string) => declaracoes(noEstreito(`${COM_SELO}${resto}`));
  const trilhas = de("")["grid-template-columns"]!.split(/ (?![^(]*\))/);
  const ultima = trilhas.length + 1;
  const coluna = (valor = "") => {
    const [ini, fim] = valor.split("/").map((v) => Number(v.trim()));
    const final = fim === undefined ? ini! + 1 : fim;
    return { ini: ini!, fim: final === -1 ? ultima : final };
  };
  const peca = (resto: string) => {
    const d = de(resto);
    return {
      linha: Number(d["grid-row"]),
      ...coluna(d["grid-column"]),
      justify: d["justify-self"],
    };
  };
  const bloco = estreito();
  return {
    trilhas,
    desfeitos: declaracoes(
      bloco.slice(bloco.indexOf(`  ${COM_SELO} > .documentos__estado-celula,`)),
    ).display,
    nome: peca(" > .documentos__identificacao > .documentos__nome-linha"),
    exigencia: coluna(de(" > .documentos__exigencia")["grid-column"]),
    icone: peca(" .documentos__arquivo-icone"),
    texto: peca(" .documentos__arquivo-texto"),
    selo: peca(" .documentos__arquivo > :nth-child(3)"),
    acoes: peca(" > .documentos__acoes"),
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listarDocumentosEsperados).mockResolvedValue(LISTA);
  vi.mocked(listarDocumentosDoColaborador).mockResolvedValue([doc("d1")]);
  vi.mocked(listarTiposDeDocumento).mockResolvedValue([]);
});

const montar = () =>
  render(<ArquivosDoColaborador colaboradorId={COLABORADOR} podeOperar />);

describe("ArquivosDoColaborador (T217) — 6ª revisão", () => {
  describe("R6-01: o nome longo quebra em até duas linhas", () => {
    const NA_LINHA = ".documentos__arquivo .documentos__arquivo-nome";

    it("na linha, o nome quebra em qualquer ponto (nomes sem espaço)", () => {
      const nome = regra(NA_LINHA);
      expect(nome).toMatch(/overflow-wrap: anywhere;/);
      expect(nome).toMatch(/white-space: normal;/);
    });

    it("no máximo duas linhas antes das reticências", () => {
      const nome = regra(NA_LINHA);
      expect(nome).toMatch(/display: -webkit-box;/);
      expect(nome).toMatch(/-webkit-box-orient: vertical;/);
      expect(nome).toMatch(/-webkit-line-clamp: 2;/);
      expect(nome).toMatch(/\n {2}line-clamp: 2;/);
    });

    it("o que passa da segunda linha fica escondido (nunca três linhas)", () => {
      const nome = regra(NA_LINHA);
      expect(nome).not.toMatch(/line-clamp: [13-9]/);
      // A regra base continua escondendo o excesso e pondo as reticências.
      const base = regra(".documentos__arquivo-nome");
      expect(base).toMatch(/overflow: hidden;/);
      expect(base).toMatch(/text-overflow: ellipsis;/);
    });

    it("a grade não muda: rótulo 292, ações 148 e exigência 96", () => {
      const raiz = regra(".documentos");
      expect(raiz).toMatch(/--documentos-rotulo: 18\.25rem;/);
      expect(raiz).toMatch(/--documentos-acoes: 9\.25rem;/);
      expect(raiz).toMatch(/--documentos-exigencia: 6rem;/);
    });

    it("nome curto: uma linha só (sem altura mínima nem altura fixa)", () => {
      const nome = regra(NA_LINHA);
      expect(nome).not.toMatch(/min-height|height:|line-height/);
      expect(regra(".documentos__arquivo-nome")).not.toMatch(
        /min-height|height:/,
      );
    });

    it("o nome inteiro continua no título (edição)", async () => {
      montar();
      const nome = await screen.findByText(NOME_LONGO, {
        selector: ".documentos__arquivo-nome",
      });
      expect(nome).toHaveAttribute("title", NOME_LONGO);
      expect(nome.closest(".documentos__arquivo")).not.toBeNull();
    });

    it("o nome inteiro continua no título (etapa 4: arquivo sem selo)", () => {
      render(<ArquivoDaLinha nome={NOME_LONGO} tamanho="2 KB" />);
      const nome = screen.getByText(NOME_LONGO);
      expect(nome).toHaveClass("documentos__arquivo-nome");
      expect(nome).toHaveAttribute("title", NOME_LONGO);
      expect(nome.closest(".documentos__arquivo")).not.toBeNull();
    });

    it("a data continua numa linha só, com reticências", () => {
      const data = regra(".documentos__arquivo-tamanho");
      expect(data).toMatch(/white-space: nowrap;/);
      expect(data).toMatch(/text-overflow: ellipsis;/);
      expect(css()).not.toMatch(
        /\.documentos__arquivo \.documentos__arquivo-tamanho \{/,
      );
    });
    it("o corte em duas linhas tem o conjunto completo de declarações", () => {
      expect(
        declaracoes(regra(".documentos__arquivo .documentos__arquivo-nome")),
      ).toEqual({
        display: "-webkit-box",
        "-webkit-box-orient": "vertical",
        "-webkit-line-clamp": "2",
        "line-clamp": "2",
        "overflow-wrap": "anywhere",
        "white-space": "normal",
      });
    });

    it("sem qualquer uma das peças, o nome não quebra ou não para em duas linhas", () => {
      const d = declaracoes(
        regra(".documentos__arquivo .documentos__arquivo-nome"),
      );
      // O clamp só vale com a caixa vertical; sem "normal" o nome não quebra;
      // sem "anywhere" o nome sem espaço não quebra.
      const quebra =
        d["white-space"] === "normal" && d["overflow-wrap"] === "anywhere";
      const limita =
        d.display === "-webkit-box" &&
        d["-webkit-box-orient"] === "vertical" &&
        d["-webkit-line-clamp"] === "2" &&
        d["line-clamp"] === "2";
      expect({ quebra, limita }).toEqual({ quebra: true, limita: true });
    });
  });

  describe("R6-02: estreito, o selo e as ações na mesma linha", () => {
    it("a linha com selo ganha uma trilha para o ícone do arquivo", () => {
      expect(noEstreito(COM_SELO)).toMatch(
        /grid-template-columns: auto minmax\(0, 1fr\) auto auto;/,
      );
    });

    it("a célula do estado e o arquivo se desfazem na grade da linha", () => {
      const desfeitos = estreito();
      expect(desfeitos).toContain(
        `  ${COM_SELO} > .documentos__estado-celula,\n  ${COM_SELO} .documentos__arquivo {\n    display: contents;`,
      );
    });

    it("o ícone e o nome com a data ficam na linha 3, com a largura toda", () => {
      expect(noEstreito(`${COM_SELO} .documentos__arquivo-icone`)).toMatch(
        /grid-row: 3;\s*grid-column: 1;/,
      );
      expect(noEstreito(`${COM_SELO} .documentos__arquivo-texto`)).toMatch(
        /grid-row: 3;\s*grid-column: 2 \/ -1;/,
      );
    });

    it("o selo fica na linha 4, à esquerda", () => {
      const selo = noEstreito(
        `${COM_SELO} .documentos__arquivo > :nth-child(3)`,
      );
      expect(selo).toMatch(/grid-row: 4;/);
      expect(selo).toMatch(/grid-column: 1 \/ 3;/);
      expect(selo).toMatch(/justify-self: start;/);
    });

    it("as ações ficam na MESMA linha 4, à direita", () => {
      const acoes = noEstreito(`${COM_SELO} > .documentos__acoes`);
      expect(acoes).toMatch(/grid-row: 4;/);
      expect(acoes).toMatch(/grid-column: 3 \/ -1;/);
      // A base estreita já alinha as ações à direita.
      expect(noEstreito(".documentos__linha > .documentos__acoes")).toMatch(
        /justify-content: flex-end;/,
      );
    });

    it("o rótulo e a exigência continuam em cima (com a trilha a mais)", () => {
      expect(
        noEstreito(
          `${COM_SELO} > .documentos__identificacao > .documentos__nome-linha`,
        ),
      ).toMatch(/grid-column: 1 \/ 4;/);
      expect(noEstreito(`${COM_SELO} > .documentos__exigencia`)).toMatch(
        /grid-column: 4;/,
      );
    });

    it("sem rolagem horizontal: só trilhas que encolhem ou do tamanho do conteúdo", () => {
      const colunas = noEstreito(COM_SELO).match(
        /grid-template-columns: ([^;]+);/,
      )![1];
      expect(colunas).not.toMatch(/\d+(px|rem)/);
      expect(colunas).toContain("minmax(0, 1fr)");
    });

    it("arquivo sem selo (etapa 4) não muda: ações na linha de baixo", () => {
      expect(
        noEstreito(".documentos__linha > .documentos__estado-celula"),
      ).toMatch(/grid-row: 3;\s*grid-column: 1 \/ -1;/);
      expect(noEstreito(".documentos__linha > .documentos__acoes")).toMatch(
        /grid-row: 4;\s*grid-column: 1 \/ -1;/,
      );
      const { container } = render(
        <ArquivoDaLinha nome="rg.pdf" tamanho="2 KB" />,
      );
      expect(
        container.querySelector(".documentos__arquivo > :nth-child(3)"),
      ).toBeNull();
    });

    it("na edição, o selo é o 3º filho do arquivo (o seletor da forma estreita)", async () => {
      montar();
      const nome = await screen.findByText(NOME_LONGO, {
        selector: ".documentos__arquivo-nome",
      });
      const arquivo = nome.closest(".documentos__arquivo")!;
      const selo = arquivo.querySelector(":scope > :nth-child(3)");
      expect(selo).toHaveTextContent("Aprovado");
      // O jsdom não entende :has(); o mesmo teste, por dentro da linha.
      const linha = nome.closest("li")!;
      expect(linha).toHaveClass("documentos__linha");
      expect(linha.querySelector(".documentos__arquivo > :nth-child(3)")).toBe(
        selo,
      );
    });
    it("a conta da grade: selo e ações na mesma linha, sem se cobrir", () => {
      const p = posicoes();
      expect(p.trilhas).toEqual(["auto", "minmax(0, 1fr)", "auto", "auto"]);
      expect(p.desfeitos).toBe("contents");
      expect(p.selo.linha).toBe(p.acoes.linha);
      expect(p.selo.fim).toBeLessThanOrEqual(p.acoes.ini);
      expect(p.selo.justify).toBe("start");
      expect(p.acoes.fim).toBe(p.trilhas.length + 1);
    });

    it("a conta da grade: ícone e nome na linha de cima, nome até a borda", () => {
      const p = posicoes();
      expect(p.icone.linha).toBe(p.texto.linha);
      expect(p.icone.linha).toBeLessThan(p.selo.linha);
      expect([p.icone.ini, p.icone.fim]).toEqual([1, 2]);
      expect([p.texto.ini, p.texto.fim]).toEqual([2, p.trilhas.length + 1]);
      expect(p.nome.fim).toBe(p.exigencia.ini);
      expect(p.exigencia.fim).toBe(p.trilhas.length + 1);
    });

    it("o bloco da linha com selo, inteiro", () => {
      const bloco = estreito();
      const inicio = bloco.indexOf(`  ${COM_SELO} {`);
      const fim = bloco.indexOf("  /* O campo com a largura toda");
      expect(
        bloco
          .slice(inicio, fim)
          .replace(/\s+/g, " ")
          .split(COM_SELO)
          .join("&")
          .trim(),
      ).toBe(
        [
          "& { grid-template-columns: auto minmax(0, 1fr) auto auto; }",
          "& > .documentos__identificacao > .documentos__nome-linha { grid-column: 1 / 4; }",
          "& > .documentos__exigencia { grid-column: 4; }",
          "& > .documentos__estado-celula, & .documentos__arquivo { display: contents; }",
          "& .documentos__arquivo-icone { grid-row: 3; grid-column: 1; }",
          "& .documentos__arquivo-texto { grid-row: 3; grid-column: 2 / -1; }",
          "& .documentos__arquivo > :nth-child(3) { grid-row: 4; grid-column: 1 / 3; justify-self: start; }",
          "& > .documentos__acoes { grid-row: 4; grid-column: 3 / -1; }",
        ].join(" "),
      );
    });
  });
});
