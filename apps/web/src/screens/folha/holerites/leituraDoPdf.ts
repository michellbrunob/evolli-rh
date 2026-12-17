/**
 * T258 (entrega 7, P-48 e P-49) — de quem é cada página do PDF da
 * contabilidade. Ordem: CPF, matrícula e nome. A página em que não dá para
 * ter certeza fica sem dono, para o RH ligar; nada é adivinhado.
 *
 * Regras puras: recebem o texto já extraído pelo navegador e o cadastro.
 * Página escaneada (sem texto) também fica sem dono: o Evolli não lê imagem.
 */
import type {
  AvisoDaLeitura,
  CadastroParaLeitura,
  LeituraDoHolerite,
  MotivoSemDono,
  TipoDeHolerite,
} from "../../../api/holeritesClient";
import {
  type CpfNaPagina,
  type ItemDeTexto,
  type Linha,
  cnpjsNasLinhas,
  competenciaDasLinhas,
  cpfsNasLinhas,
  linhasDe,
  liquidosNasLinhas,
  mascararCpf,
  palavras,
  semAcento,
  totaisDasLinhas,
  valorEm,
} from "./linhasDaPagina";

export interface PaginaDoPdf {
  /** Número na ordem do arquivo, a partir de 1. */
  readonly numero: number;
  readonly largura: number;
  readonly altura: number;
  readonly itens: readonly ItemDeTexto[];
  /** Tem imagem (página sem texto e sem imagem é folha em branco). */
  readonly temImagem: boolean;
}

/** Área da página, a partir do canto de cima à esquerda. */
export interface Recorte {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface ParteDoHolerite {
  /** O arquivo do envio (índice na lista). */
  readonly arquivo: number;
  readonly pagina: number;
  readonly recorte: Recorte | null;
}

/** Um holerite (ou uma página sem dono) pronto para virar um PDF. */
export interface HoleriteLido {
  readonly colaboradorId: string | null;
  readonly partes: readonly ParteDoHolerite[];
  readonly leitura: LeituraDoHolerite;
}

type Pessoa = CadastroParaLeitura["pessoas"][number];

// --------------------------------------------------------------- cadastro

interface Indice {
  readonly cadastro: CadastroParaLeitura;
  readonly porId: ReadonlyMap<string, Pessoa>;
  readonly porCpf: ReadonlyMap<string, readonly Pessoa[]>;
  readonly porMatricula: ReadonlyMap<string, readonly Pessoa[]>;
  readonly cpfs: ReadonlySet<string>;
  /** Nome em palavras, só os que não se repetem no cadastro. */
  readonly nomes: readonly { readonly pessoa: Pessoa; readonly nome: string }[];
}

/** "000123-4" e "123-4" são a mesma matrícula. */
const matriculaLimpa = (m: string): string =>
  semAcento(m)
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^0+(?=.)/, "");

const PARTICULAS = new Set(["DA", "DE", "DO", "DAS", "DOS", "E"]);
const nomeLimpo = (n: string): string =>
  palavras(n)
    .split(" ")
    .filter((p) => !PARTICULAS.has(p))
    .join(" ");

export function indiceDoCadastro(cadastro: CadastroParaLeitura): Indice {
  const juntar = (
    mapa: Map<string, Pessoa[]>,
    chave: string | null,
    p: Pessoa,
  ) => {
    if (!chave) return;
    const lista = mapa.get(chave) ?? [];
    if (!lista.includes(p)) mapa.set(chave, [...lista, p]);
  };
  const porCpf = new Map<string, Pessoa[]>();
  const porMatricula = new Map<string, Pessoa[]>();
  const porNome = new Map<string, Pessoa[]>();
  for (const p of cadastro.pessoas) {
    juntar(porCpf, p.cpf ? p.cpf.replace(/\D/g, "") : null, p);
    for (const m of p.matriculas) juntar(porMatricula, matriculaLimpa(m), p);
    const nome = nomeLimpo(p.nome);
    // Um nome só ("ANA") aparece em qualquer lugar: não serve.
    if (nome.includes(" ")) juntar(porNome, nome, p);
  }
  return {
    cadastro,
    porId: new Map(cadastro.pessoas.map((p) => [p.colaboradorId, p])),
    porCpf,
    porMatricula,
    cpfs: new Set(porCpf.keys()),
    nomes: [...porNome]
      .filter(([, l]) => l.length === 1)
      .map(([nome, l]) => ({ nome, pessoa: l[0]! })),
  };
}

// --------------------------------------------------------- pistas da página

interface Achado {
  readonly pessoa: Pessoa;
  readonly linha: number;
}

const ROTULO_DE_MATRICULA =
  /\b(?:MATRICULA|MATR|MAT|CHAPA|CRACHA|REGISTRO|REG|(?:COD(?:IGO)?\.?|ID)\s*(?:DO\s+|DA\s+)?(?:FUNC(?:IONARIO)?|EMPREGADO|COLABORADOR|TRABALHADOR))\b[\s:.\-ºN°]*([A-Z0-9][A-Z0-9./-]*)/g;

const pareceData = (t: string) => /^\d{1,2}\/\d{1,4}(\/\d{2,4})?$/.test(t);

const igual = (a: string, b: string) => matriculaLimpa(a) === matriculaLimpa(b);

/** As pessoas pela matrícula: com rótulo, ou colada ao nome na linha. */
function porMatriculaNasLinhas(
  linhas: readonly Linha[],
  indice: Indice,
): Achado[] {
  const achados = new Map<string, Achado>();
  linhas.forEach((linha, n) => {
    const t = semAcento(linha.texto);
    for (const m of t.matchAll(ROTULO_DE_MATRICULA)) {
      const valor = m[1]!;
      if (pareceData(valor) || !/\d/.test(valor)) continue;
      const donos = indice.porMatricula.get(matriculaLimpa(valor));
      if (donos?.length === 1 && !achados.has(donos[0]!.colaboradorId))
        achados.set(donos[0]!.colaboradorId, { pessoa: donos[0]!, linha: n });
    }
    // "15  ANA TESTE DA SILVA  411010": o número logo antes do nome.
    const nome = ` ${nomeLimpo(linha.texto)} `;
    for (const { pessoa, nome: n2 } of indice.nomes) {
      if (achados.has(pessoa.colaboradorId)) continue;
      const i = nome.indexOf(` ${n2} `);
      if (i < 0) continue;
      const antes = nome.slice(0, i).trim().split(" ");
      const depois = nome
        .slice(i + n2.length + 1)
        .trim()
        .split(" ");
      // "FIL-A-0202" vira três palavras: compara o mesmo tanto delas.
      const colada = (m: string) => {
        const tam = nomeLimpo(m).split(" ").length;
        return [antes.slice(-tam), depois.slice(0, tam)].some(
          (v) => v.join("") !== "" && igual(v.join(""), m),
        );
      };
      if (pessoa.matriculas.some(colada))
        achados.set(pessoa.colaboradorId, { pessoa, linha: n });
    }
  });
  return [...achados.values()];
}

/** As pessoas pelo nome inteiro; o nome dentro de outro maior não conta. */
function porNomeNasLinhas(linhas: readonly Linha[], indice: Indice): Achado[] {
  const textos = linhas.map((l) => ` ${nomeLimpo(l.texto)} `);
  const achados: (Achado & { nome: string })[] = [];
  for (const { pessoa, nome } of indice.nomes) {
    const linha = textos.findIndex((t) => t.includes(` ${nome} `));
    if (linha >= 0) achados.push({ pessoa, linha, nome });
  }
  return achados.filter(
    (a) =>
      !achados.some((b) => b !== a && ` ${b.nome} `.includes(` ${a.nome} `)),
  );
}

// ------------------------------------------------------------------- tipo

const cabecalho = (linhas: readonly Linha[]) =>
  linhas
    .filter((l) => valorEm(l.texto) === null)
    .slice(0, 14)
    .map((l) => semAcento(l.texto))
    .join(" | ");

/** Que holerite é, pelo título (as primeiras linhas sem valor). */
export function tipoDasLinhas(linhas: readonly Linha[]): TipoDeHolerite | null {
  const t = cabecalho(linhas);
  if (/\bRESCIS(AO|ORIO)\b|\bTRCT\b|TERMO DE QUITACAO/.test(t)) return null;
  const decimo =
    /\b(13[Oº°.]?|DECIMO TERCEIRO)\s*(O\s+)?SALARIO\b|\b13[Oº°]?\s+SAL\b/;
  if (decimo.test(t))
    return /\b(1[Aªº]?\s*PARCELA|PRIMEIRA PARCELA|ADIANTAMENTO)\b/.test(t)
      ? "decimo_primeira"
      : "decimo_segunda";
  if (/\b(RECIBO|AVISO|PAGAMENTO)\s+DE\s+FERIAS\b/.test(t)) return "ferias";
  if (
    /\b(ADIANTAMENTO\s+(SALARIAL|DE\s+SALARIO|QUINZENAL)|VALE\s+SALARIAL|QUINZENA)\b/.test(
      t,
    )
  )
    return "adiantamento";
  if (/\bPLR\b|PARTICIPACAO NOS (LUCROS|RESULTADOS)/.test(t)) return "plr";
  if (
    /\b(RECIBO\s+DE\s+PAGAMENTO|DEMONSTRATIVO\s+DE\s+PAGAMENTO|HOLERITE|CONTRA[\s-]?CHEQUE|FOLHA\s+MENSAL|MENSALISTA)\b/.test(
      t,
    )
  )
    return "mensal";
  return null;
}

// ------------------------------------------------- várias pessoas na página

const MINIMO_DE_LINHAS = 6;
const MAXIMO_POR_PAGINA = 6;

/**
 * Duas ou mais pessoas na mesma página: onde cortar, ou `null` quando não há
 * corte seguro. Primeiro em colunas (lado a lado), depois em faixas.
 */
export function recortesDaPagina(
  pagina: PaginaDoPdf,
  linhas: readonly Linha[],
  ancoras: readonly { readonly linha: number; readonly x: number }[],
): Recorte[] | null {
  const n = ancoras.length;
  if (n < 2 || n > MAXIMO_POR_PAGINA) return null;
  const inteira: Recorte = {
    x0: 0,
    y0: 0,
    x1: pagina.largura,
    y1: pagina.altura,
  };
  const ys = ancoras.map((a) => linhas[a.linha]!.y).sort((a, b) => a - b);
  const ladoALado = ys.at(-1)! - ys[0]! < 3 * linhas[0]!.altura;
  if (ladoALado && n <= 3) {
    const xs = ancoras.map((a) => a.x).sort((a, b) => a - b);
    const cortes: number[] = [];
    for (let i = 0; i + 1 < n; i += 1) {
      const c = vaoVertical(pagina, xs[i]!, xs[i + 1]!);
      if (c === null) return null;
      cortes.push(c);
    }
    const beiras = [0, ...cortes, pagina.largura];
    return cortes.length === n - 1
      ? beiras
          .slice(0, -1)
          .map((x0, i) => ({ ...inteira, x0, x1: beiras[i + 1]! }))
      : null;
  }
  // Os recibos seguem o mesmo modelo: a primeira linha que se repete uma vez
  // por pessoa (a empresa, o título, os rótulos) é onde cada um começa.
  const comecos = comecosDosRecibos(linhas, ys);
  if (!comecos) return null;
  const cortes = comecos.slice(1).map((k, i) => {
    const desde = ys[i]!;
    let inicio = k;
    // Até 5 linhas soltas acima (nº do recibo, filial) são deste recibo, se
    // houver um respiro antes delas.
    for (let volta = 0; volta <= 5; volta += 1) {
      const n2 = k - volta;
      const l = linhas[n2]!;
      const antes = linhas[n2 - 1];
      if (!antes || antes.y <= desde) break;
      if (l.y - l.altura - antes.y >= l.altura * 1.2) {
        inicio = n2;
        break;
      }
    }
    const l = linhas[inicio]!;
    return (linhas[inicio - 1]!.y + l.y - l.altura) / 2;
  });
  const beiras = [0, ...cortes, pagina.altura];
  const faixas = beiras
    .slice(0, -1)
    .map((y0, i) => ({ ...inteira, y0, y1: beiras[i + 1]! }));
  return faixas.every(
    (f) =>
      linhas.filter((l) => l.y > f.y0 && l.y <= f.y1).length >=
      MINIMO_DE_LINHAS,
  )
    ? faixas
    : null;
}

/** A linha em que cada recibo começa, uma por pessoa, ou `null`. */
function comecosDosRecibos(
  linhas: readonly Linha[],
  ys: readonly number[],
): number[] | null {
  const vezes = new Map<string, number[]>();
  linhas.forEach((l, k) => {
    const t = palavras(l.texto);
    if (t.length < 4) return;
    vezes.set(t, [...(vezes.get(t) ?? []), k]);
  });
  for (const onde of vezes.values()) {
    const separam =
      onde.length === ys.length &&
      onde.every(
        (k, i) =>
          linhas[k]!.y <= ys[i]! && (i === 0 || linhas[k]!.y > ys[i - 1]!),
      );
    if (separam) return onde;
  }
  return null;
}

/** Faixa em branco de cima a baixo entre duas colunas. */
function vaoVertical(p: PaginaDoPdf, de: number, ate: number): number | null {
  const ocupado = p.itens
    .filter((i) => i.texto.trim() !== "")
    .map((i) => [i.x, i.x + i.largura] as const)
    .sort((a, b) => a[0] - b[0]);
  let fim = de;
  let melhor: { corte: number; vao: number } | null = null;
  for (const [x0, x1] of ocupado) {
    if (x0 > ate) break;
    if (x0 > fim && x0 - fim > (melhor?.vao ?? 0))
      melhor = { corte: (fim + x0) / 2, vao: x0 - fim };
    fim = Math.max(fim, x1);
  }
  return melhor && melhor.vao >= 8 ? melhor.corte : null;
}

// --------------------------------------------------------- página a página

interface Pedaco {
  readonly arquivo: number;
  readonly pagina: number;
  readonly recorte: Recorte | null;
  readonly linhas: readonly Linha[];
  readonly pessoa: Pessoa | null;
  readonly via: "cpf" | "matricula" | "nome" | null;
  readonly motivo: MotivoSemDono | null;
  readonly avisos: readonly AvisoDaLeitura[];
  readonly cpf: string | null;
  readonly sugestoes: readonly string[];
}

interface Decisao {
  readonly pessoa: Pessoa | null;
  readonly via: Pedaco["via"];
  readonly motivo: MotivoSemDono | null;
  readonly avisos: readonly AvisoDaLeitura[];
  readonly cpf: string | null;
  readonly sugestoes: readonly string[];
}

const ids = (l: readonly Achado[]) =>
  [...new Set(l.map((a) => a.pessoa.colaboradorId))].slice(0, 5);

/** De quem é este texto (uma página ou um recorte). */
function donoDasLinhas(
  linhas: readonly Linha[],
  cpfs: readonly CpfNaPagina[],
  indice: Indice,
): Decisao {
  const nomes = porNomeNasLinhas(linhas, indice);
  const matriculas = porMatriculaNasLinhas(linhas, indice);
  const semDono = (
    motivo: MotivoSemDono,
    sugestoes: readonly string[],
    cpf: string | null = null,
  ): Decisao => ({
    pessoa: null,
    via: null,
    motivo,
    avisos: [],
    cpf,
    sugestoes,
  });
  const conhecidos = cpfs.filter((c) => indice.cpfs.has(c.cpf));
  if (conhecidos.length === 1) {
    const cpf = conhecidos[0]!.cpf;
    const donos = indice.porCpf.get(cpf)!;
    const ok = (pessoa: Pessoa): Decisao => ({
      pessoa,
      via: "cpf",
      motivo: null,
      avisos: [],
      cpf,
      sugestoes: [],
    });
    if (donos.length === 1) return ok(donos[0]!);
    // O mesmo CPF em dois cadastros: só o nome ou a matrícula desempatam.
    const certo = donos.filter((p) =>
      [...nomes, ...matriculas].some(
        (a) => a.pessoa.colaboradorId === p.colaboradorId,
      ),
    );
    if (certo.length === 1) return ok(certo[0]!);
    return semDono(
      "cpf_repetido_no_cadastro",
      donos.map((p) => p.colaboradorId).slice(0, 5),
      cpf,
    );
  }
  if (conhecidos.length > 1) return semDono("varias_pessoas_na_pagina", []);
  // CPF de quem não está no cadastro: matrícula e nome só sugerem.
  if (cpfs[0])
    return semDono(
      "cpf_fora_da_empresa",
      ids([...matriculas, ...nomes]),
      cpfs[0].cpf,
    );
  if (matriculas.length === 1) {
    const pessoa = matriculas[0]!.pessoa;
    const nomeBate = nomes.some(
      (n) => n.pessoa.colaboradorId === pessoa.colaboradorId,
    );
    const outroNome = nomes.length > 0 && !nomeBate;
    if (outroNome)
      return semDono("matricula_em_conflito", ids([...matriculas, ...nomes]));
    return {
      pessoa,
      via: "matricula",
      motivo: null,
      avisos: nomeBate ? [] : ["identificado_pela_matricula"],
      cpf: null,
      sugestoes: [],
    };
  }
  if (matriculas.length > 1)
    return semDono("matricula_em_conflito", ids(matriculas));
  if (nomes.length === 1)
    return {
      pessoa: nomes[0]!.pessoa,
      via: "nome",
      motivo: null,
      avisos: ["identificado_pelo_nome"],
      cpf: null,
      sugestoes: [],
    };
  return semDono("sem_cpf", ids(nomes));
}

const dentro = (r: Recorte, i: ItemDeTexto) => {
  const x = i.x + i.largura / 2;
  const y = i.y - i.altura / 2;
  return x >= r.x0 && x < r.x1 && y >= r.y0 && y < r.y1;
};

function pedacosDaPagina(
  arquivo: number,
  pagina: PaginaDoPdf,
  ignorados: ReadonlySet<string>,
  indice: Indice,
): Pedaco[] {
  const base = { arquivo, pagina: pagina.numero, recorte: null } as const;
  const letras = pagina.itens.reduce((s, i) => s + i.texto.trim().length, 0);
  if (letras < 15) {
    if (!pagina.temImagem && letras === 0) return []; // folha em branco
    return [
      {
        ...base,
        linhas: [],
        pessoa: null,
        via: null,
        motivo: "sem_texto",
        avisos: [],
        cpf: null,
        sugestoes: [],
      },
    ];
  }
  const linhas = linhasDe(pagina.itens);
  const cpfs = cpfsNasLinhas(linhas, indice.cpfs).filter(
    (c) => !ignorados.has(c.cpf),
  );
  // Quem está na página, pela pista mais forte que apareceu.
  const conhecidos = cpfs.filter((c) => indice.cpfs.has(c.cpf));
  let ancoras: { linha: number; x: number; quem: string }[] = conhecidos.map(
    (c) => ({ linha: c.linha, x: c.x, quem: c.cpf }),
  );
  if (ancoras.length < 2 && conhecidos.length === 0) {
    const soltos = [
      porMatriculaNasLinhas(linhas, indice),
      porNomeNasLinhas(linhas, indice),
    ].sort((a, b) => b.length - a.length)[0]!;
    ancoras = soltos.map((a) => ({
      linha: a.linha,
      x: xDoNome(linhas[a.linha]!, a.pessoa.nome),
      quem: a.pessoa.colaboradorId,
    }));
  }
  if (ancoras.length >= 2) {
    const recortes = recortesDaPagina(pagina, linhas, ancoras);
    if (recortes) {
      const partes = recortes.map((recorte): Pedaco => {
        const l = linhasDe(pagina.itens.filter((i) => dentro(recorte, i)));
        const d = donoDasLinhas(
          l,
          cpfsNasLinhas(l, indice.cpfs).filter((c) => !ignorados.has(c.cpf)),
          indice,
        );
        return {
          ...base,
          recorte,
          linhas: l,
          ...d,
          avisos: [...d.avisos, "recorte_da_pagina"],
        };
      });
      // Corte que não separou uma pessoa por pedaço não vale; pedaço com
      // dois líquidos ainda tem o recibo de mais alguém dentro.
      const donos = partes.map((p) => p.pessoa?.colaboradorId);
      if (
        donos.every((d) => d !== undefined) &&
        partes.every((p) => valoresLiquidos(p.linhas).size < 2) &&
        new Set(donos).size === donos.length
      )
        return partes;
    }
    return [
      {
        ...base,
        linhas,
        pessoa: null,
        via: null,
        // Poucas linhas por pessoa é o resumo da folha, não um holerite.
        motivo:
          linhas.length < ancoras.length * 8
            ? "listagem"
            : "varias_pessoas_na_pagina",
        avisos: [],
        cpf: null,
        sugestoes: [],
      },
    ];
  }
  const dono = donoDasLinhas(linhas, cpfs, indice);
  return (
    doisRecibos(pagina, base, linhas, cpfs, dono, ignorados, indice) ?? [
      { ...base, linhas, ...dono },
    ]
  );
}

/**
 * Só uma pessoa foi reconhecida, mas a página tem mais de um recibo: o outro
 * pode ser de alguém sem CPF no cadastro ou de fora da empresa. Duas vias do
 * mesmo recibo continuam juntas; recibo diferente nunca vai no PDF alheio.
 * `null`: é mesmo uma pessoa só.
 */
function doisRecibos(
  pagina: PaginaDoPdf,
  base: { readonly arquivo: number; readonly pagina: number },
  linhas: readonly Linha[],
  cpfs: readonly CpfNaPagina[],
  dono: Decisao,
  ignorados: ReadonlySet<string>,
  indice: Indice,
): Pedaco[] | null {
  const liquidos = liquidosNasLinhas(linhas);
  if (liquidos.length < 2) return null;
  const id = dono.pessoa?.colaboradorId;
  const outras = ids([
    ...porMatriculaNasLinhas(linhas, indice),
    ...porNomeNasLinhas(linhas, indice),
  ]).filter((x) => x !== id);
  const deFora = cpfs.some((c) => c.cpf !== dono.cpf && c.pontos >= 70);
  if (outras.length === 0 && !deFora && valoresLiquidos(linhas).size < 2)
    return null;
  const recortes = recortesDaPagina(pagina, linhas, liquidos);
  if (recortes) {
    const partes = recortes.map((recorte): Pedaco => {
      const l = linhasDe(pagina.itens.filter((i) => dentro(recorte, i)));
      const d = donoDasLinhas(
        l,
        cpfsNasLinhas(l, indice.cpfs).filter((c) => !ignorados.has(c.cpf)),
        indice,
      );
      return {
        ...base,
        recorte,
        linhas: l,
        ...d,
        avisos: [...d.avisos, "recorte_da_pagina"],
      };
    });
    const donos = partes.map((p) => p.pessoa?.colaboradorId);
    if (donos.every((d) => d !== undefined && d === donos[0])) return null;
    const conhecidos = donos.filter((d) => d !== undefined);
    if (new Set(conhecidos).size === conhecidos.length) return partes;
  } else if (outras.length === 0 && !deFora && comecaUmaVez(linhas)) {
    // Dois líquidos num recibo só ("líquido do 13º", por exemplo).
    return null;
  }
  return [
    {
      ...base,
      recorte: null,
      linhas,
      pessoa: null,
      via: null,
      motivo: "varias_pessoas_na_pagina",
      avisos: [],
      cpf: null,
      sugestoes: [...(id ? [id] : []), ...outras].slice(0, 5),
    },
  ];
}

const valoresLiquidos = (linhas: readonly Linha[]) =>
  new Set(liquidosNasLinhas(linhas).map((l) => l.valor));

/** O título ou o rótulo do nome aparece no máximo uma vez. */
const comecaUmaVez = (linhas: readonly Linha[]): boolean => {
  const vezes = (forma: RegExp) =>
    linhas.filter((l) => forma.test(semAcento(l.texto))).length;
  return (
    vezes(
      /\b(RECIBO|DEMONSTRATIVO)\s+DE\s+PAGAMENTO\b|\bHOLERITE\b|\bCONTRA[\s-]?CHEQUE\b/,
    ) < 2 &&
    vezes(
      /\bNOME\s+(DO|DA)\s+(FUNCIONARI[OA]|EMPREGAD[OA]|COLABORADOR|TRABALHADOR)\b/,
    ) < 2
  );
};

function xDoNome(linha: Linha, nome: string): number {
  const alvo = nomeLimpo(nome);
  return (
    linha.trechos.find((t) => nomeLimpo(t.texto).includes(alvo))?.x0 ??
    linha.trechos[0]?.x0 ??
    0
  );
}

// ------------------------------------------------------------- agrupamento

const CONTINUA =
  /\b(CONTINUA(CAO)?|(PAGINA|PAG|FOLHA|FL)\.?\s*[2-9]\d?\b|[2-9]\s*(\/|DE)\s*[2-9]\b)/;

const textoDe = (linhas: readonly Linha[]) =>
  linhas.map((l) => palavras(l.texto)).join("\n");

interface Grupo {
  pessoa: Pessoa | null;
  pedacos: Pedaco[];
  avisos: Set<AvisoDaLeitura>;
}

/** CPF presente em quase todas as páginas é do escritório, não de alguém. */
function cpfsDoEscritorio(
  paginas: readonly PaginaDoPdf[],
  indice: Indice,
): Set<string> {
  if (paginas.length < 4) return new Set();
  const vezes = new Map<string, number>();
  for (const p of paginas)
    for (const c of cpfsNasLinhas(linhasDe(p.itens), indice.cpfs))
      vezes.set(c.cpf, (vezes.get(c.cpf) ?? 0) + 1);
  // Um arquivo grande de uma pessoa só: o CPF é dela mesmo.
  if (vezes.size < 2) return new Set();
  return new Set(
    [...vezes].filter(([, n]) => n >= paginas.length * 0.8).map(([cpf]) => cpf),
  );
}

/** Junta as páginas seguidas da mesma pessoa, dentro de um arquivo. */
function gruposDoArquivo(
  arquivo: number,
  paginas: readonly PaginaDoPdf[],
  indice: Indice,
): Grupo[] {
  const ignorados = cpfsDoEscritorio(paginas, indice);
  const pedacos = paginas.flatMap((p) =>
    pedacosDaPagina(arquivo, p, ignorados, indice),
  );
  const grupos: Grupo[] = [];
  pedacos.forEach((p, i) => {
    const anterior = grupos.at(-1);
    const novo = () =>
      grupos.push({
        pessoa: p.pessoa,
        pedacos: [p],
        avisos: new Set(p.avisos),
      });
    if (!anterior?.pessoa || p.recorte || anterior.pedacos.at(-1)!.recorte)
      return void novo();
    if (p.pessoa?.colaboradorId === anterior.pessoa.colaboradorId) {
      const tipo = (l: readonly Linha[]) => tipoDasLinhas(l);
      const t0 = tipo(anterior.pedacos[0]!.linhas);
      const t1 = tipo(p.linhas);
      if (t0 && t1 && t0 !== t1) return void novo();
      anterior.pedacos.push(p);
      return;
    }
    if (p.pessoa === null && p.motivo === "sem_cpf") {
      const proximo = pedacos[i + 1];
      const total = (l: readonly Linha[]) => totaisDasLinhas(l).liquido;
      const continua =
        p.sugestoes.length === 0 &&
        (proximo?.pessoa?.colaboradorId === anterior.pessoa.colaboradorId ||
          CONTINUA.test(semAcento(p.linhas.map((l) => l.texto).join(" | "))) ||
          (anterior.pedacos.every((x) => total(x.linhas) === null) &&
            total(p.linhas) !== null));
      if (continua) {
        anterior.pedacos.push(p);
        anterior.avisos.add("continuacao_provavel");
        return;
      }
    }
    novo();
  });
  // Quando é o normal do arquivo (todo holerite tem 2 páginas), não avisa.
  const comAviso = grupos.filter((g) => g.avisos.has("continuacao_provavel"));
  if (comAviso.length >= 3 && comAviso.length >= grupos.length * 0.5)
    for (const g of comAviso) g.avisos.delete("continuacao_provavel");
  return grupos;
}

/**
 * A leitura do envio inteiro. A mesma pessoa em dois lugares vira um PDF só,
 * com aviso; página idêntica a outra dela (2ª via) não se repete.
 */
export function separarHolerites(
  arquivos: readonly (readonly PaginaDoPdf[])[],
  cadastro: CadastroParaLeitura,
  tipo: TipoDeHolerite,
): { readonly holerites: HoleriteLido[]; readonly repetidas: number } {
  const indice = indiceDoCadastro(cadastro);
  const grupos = arquivos.flatMap((p, i) => gruposDoArquivo(i, p, indice));
  const finais: Grupo[] = [];
  const daPessoa = new Map<string, Grupo>();
  let repetidas = 0;
  for (const g of grupos) {
    const id = g.pessoa?.colaboradorId;
    const ja = id ? daPessoa.get(id) : undefined;
    const vistos = new Set((ja?.pedacos ?? []).map((p) => textoDe(p.linhas)));
    const novos: Pedaco[] = [];
    for (const p of g.pedacos) {
      const t = textoDe(p.linhas);
      if (g.pessoa && t !== "" && vistos.has(t)) repetidas += 1;
      else novos.push(p);
      vistos.add(t);
    }
    if (novos.length === 0) continue;
    if (ja) {
      ja.pedacos.push(...novos);
      ja.avisos.add("pessoa_em_dois_grupos");
      for (const a of g.avisos) ja.avisos.add(a);
      continue;
    }
    const grupo = { ...g, pedacos: novos };
    finais.push(grupo);
    if (id) daPessoa.set(id, grupo);
  }
  return {
    holerites: finais.map((g) => holeriteDoGrupo(g, cadastro, tipo)),
    repetidas,
  };
}

function holeriteDoGrupo(
  g: Grupo,
  cadastro: CadastroParaLeitura,
  tipo: TipoDeHolerite,
): HoleriteLido {
  const linhas = g.pedacos.flatMap((p) => p.linhas);
  const primeiro = g.pedacos[0]!;
  const avisos = new Set(g.avisos);
  const competencia = competenciaDasLinhas(linhas);
  const tipoLido = tipoDasLinhas(primeiro.linhas);
  const totais = totaisDasLinhas(linhas);
  if (competencia && competencia !== cadastro.competencia)
    avisos.add("outra_competencia");
  if (tipoLido && tipoLido !== tipo) avisos.add("outro_tipo");
  const daEmpresa = cadastro.cnpj?.replace(/\D/g, "") ?? null;
  const cnpjs = cnpjsNasLinhas(linhas);
  if (daEmpresa && cnpjs.size > 0 && !cnpjs.has(daEmpresa))
    avisos.add(
      [...cnpjs].some((c) => c.slice(0, 8) === daEmpresa.slice(0, 8))
        ? "outra_filial"
        : "outro_cnpj",
    );
  if (g.pessoa && tipo === "mensal" && totais.liquido === null)
    avisos.add("totais_ilegiveis");
  return {
    colaboradorId: g.pessoa?.colaboradorId ?? null,
    partes: g.pedacos.map(({ arquivo, pagina, recorte }) => ({
      arquivo,
      pagina,
      recorte,
    })),
    leitura: {
      via: primeiro.via,
      motivoSemDono: primeiro.motivo,
      avisos: [...avisos],
      competencia,
      tipoLido,
      ...totais,
      cpfMascarado: primeiro.cpf ? mascararCpf(primeiro.cpf) : null,
      sugestoes: primeiro.sugestoes,
    },
  };
}

// ------------------------------------------------------- antes de separar

export interface Desencontro {
  readonly competencia: string | null;
  readonly outroCnpj: boolean;
  readonly tipo: TipoDeHolerite | null;
}

const maisComum = <T>(lista: readonly T[]): { valor: T; n: number } | null => {
  const vezes = new Map<T, number>();
  for (const v of lista) vezes.set(v, (vezes.get(v) ?? 0) + 1);
  const ordem = [...vezes].sort((a, b) => b[1] - a[1])[0];
  return ordem ? { valor: ordem[0], n: ordem[1] } : null;
};

/**
 * O envio parece de outro mês, de outra empresa (mais da metade) ou de outro
 * tipo (quase todos)? A tela pergunta antes de enviar.
 */
export function desencontroDoEnvio(
  holerites: readonly HoleriteLido[],
): Desencontro {
  const total = holerites.length;
  const outroMes = maisComum(
    holerites
      .filter((h) => h.leitura.avisos.includes("outra_competencia"))
      .map((h) => h.leitura.competencia!),
  );
  const cnpjs = holerites.filter((h) =>
    h.leitura.avisos.includes("outro_cnpj"),
  ).length;
  const lidos = holerites.filter((h) => h.leitura.tipoLido !== null);
  const outroTipo = maisComum(
    lidos
      .filter((h) => h.leitura.avisos.includes("outro_tipo"))
      .map((h) => h.leitura.tipoLido!),
  );
  return {
    competencia: outroMes && outroMes.n > total / 2 ? outroMes.valor : null,
    outroCnpj: cnpjs > total / 2,
    tipo:
      outroTipo && outroTipo.n >= lidos.length * 0.9 ? outroTipo.valor : null,
  };
}

/** A leitura refeita para outro tipo (o RH aceitou o tipo lido). */
export function comOutroTipo(
  h: HoleriteLido,
  tipo: TipoDeHolerite,
): HoleriteLido {
  const { leitura } = h;
  const avisos = leitura.avisos.filter(
    (a) =>
      !(a === "outro_tipo" && leitura.tipoLido === tipo) &&
      !(a === "totais_ilegiveis" && tipo !== "mensal"),
  );
  return { ...h, leitura: { ...leitura, avisos } };
}
