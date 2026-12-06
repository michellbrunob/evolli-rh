/**
 * T231 — os arquivos que o Recrutamento gera no navegador: o PNG do QR
 * Code e o cartaz A4 da vaga (D-40), as planilhas de candidatos e do banco
 * (D-28) e a planilha e o PDF dos indicadores. Nada passa por servidor de
 * terceiros; datas e números pelos formatadores do sistema.
 */
import {
  A4,
  cortarTexto,
  DocumentoPdf,
  larguraDoTexto,
  type Cor,
  type PaginaPdf,
} from "../../arquivos/pdfSimples";
import { faixasEscuras, type MatrizQr } from "../../arquivos/qrCode";
import { formatarDiaDoInstante } from "../../format/data";
import { plural } from "../../format/plural";
import type {
  CandidatoParaExportar,
  IndicadoresDaVaga,
  TalentoParaExportar,
} from "../../api/recrutamentoClient";
import { montarXlsx, type AbaXlsx } from "../pessoas/importacao/planilhaXlsx";
import {
  EXPERIENCIAS,
  NOME_DA_ETAPA,
  ORIGEM_DO_TALENTO,
  SITUACAO_DO_TALENTO,
} from "./regrasDoRecrutamento";

// ------------------------------------------------------------ QR Code

/** O PNG do QR Code (módulos de `escala` px e margem de 4 módulos). */
export function pngDoQr(m: MatrizQr, escala = 12): Promise<Blob> {
  const lado = (m.length + 8) * escala;
  const canvas = document.createElement("canvas");
  canvas.width = lado;
  canvas.height = lado;
  const g = canvas.getContext("2d");
  if (!g) return Promise.reject(new Error("Sem canvas."));
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, lado, lado);
  g.fillStyle = "#000000";
  for (const f of faixasEscuras(m)) {
    g.fillRect(
      (f.x + 4) * escala,
      (f.y + 4) * escala,
      f.largura * escala,
      escala,
    );
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Sem imagem."))),
      "image/png",
    ),
  );
}

/** Quebra o texto em linhas que cabem na largura. */
export function quebrarEmLinhas(
  texto: string,
  largura: number,
  tamanho: number,
  negrito = false,
): string[] {
  const linhas: string[] = [];
  let atual = "";
  for (const palavra of texto.split(/\s+/).filter(Boolean)) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (larguraDoTexto(tentativa, tamanho, negrito) <= largura || !atual) {
      atual = tentativa;
    } else {
      linhas.push(atual);
      atual = palavra;
    }
  }
  if (atual) linhas.push(atual);
  return linhas.map((l) => cortarTexto(l, largura, tamanho, negrito));
}

function corDoHex(hex: string | null): Cor {
  const m = /^#([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return [17, 24, 39];
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function desenharQr(
  p: PaginaPdf,
  m: MatrizQr,
  x: number,
  y: number,
  lado: number,
): void {
  const modulo = lado / m.length;
  for (const f of faixasEscuras(m)) {
    p.retangulo(
      x + f.x * modulo,
      y + f.y * modulo,
      f.largura * modulo + 0.2,
      modulo + 0.2,
      {
        preenchimento: [0, 0, 0],
      },
    );
  }
}

export interface DadosDoCartaz {
  readonly empresa: string;
  readonly titulo: string;
  /** Área, modelo, regime e local, já em texto. */
  readonly detalhes: string;
  readonly link: string;
  readonly qr: MatrizQr;
  readonly cor: string | null;
}

/** D-40 — o cartaz A4 da vaga: título, empresa, QR Code e o link. */
export function cartazDaVaga(d: DadosDoCartaz): Uint8Array {
  const doc = new DocumentoPdf(`Vaga: ${d.titulo}`);
  const p = doc.novaPagina();
  const margem = 56;
  const largura = A4.largura - margem * 2;
  const cor = corDoHex(d.cor);
  p.retangulo(0, 0, A4.largura, 12, { preenchimento: cor });
  let y = 96;
  p.texto(margem, y, cortarTexto(d.empresa, largura, 14, true), {
    tamanho: 14,
    negrito: true,
    cor: [75, 85, 99],
  });
  y += 30;
  p.texto(margem, y, "Estamos contratando", { tamanho: 16, cor });
  y += 40;
  for (const linha of quebrarEmLinhas(d.titulo, largura, 30, true).slice(
    0,
    3,
  )) {
    p.texto(margem, y, linha, { tamanho: 30, negrito: true });
    y += 38;
  }
  for (const linha of quebrarEmLinhas(d.detalhes, largura, 13).slice(0, 2)) {
    p.texto(margem, y, linha, { tamanho: 13, cor: [75, 85, 99] });
    y += 20;
  }
  const lado = 260;
  const qx = (A4.largura - lado) / 2;
  const qy = Math.max(y + 24, 330);
  desenharQr(p, d.qr, qx, qy, lado);
  let ty = qy + lado + 40;
  const chamada = "Aponte a câmera do celular para ver a vaga e se candidatar";
  for (const linha of quebrarEmLinhas(chamada, largura, 14, true)) {
    p.texto((A4.largura - larguraDoTexto(linha, 14, true)) / 2, ty, linha, {
      tamanho: 14,
      negrito: true,
    });
    ty += 20;
  }
  ty += 8;
  const link = cortarTexto(d.link, largura, 9);
  p.texto((A4.largura - larguraDoTexto(link, 9)) / 2, ty, link, {
    tamanho: 9,
    cor: [75, 85, 99],
  });
  return doc.bytes();
}

// ----------------------------------------------------------- planilhas

const sim = (b: boolean) => (b ? "Sim" : "Não");
const data = (iso: string | null) => (iso ? formatarDiaDoInstante(iso) : "");
const nome = (p: { nome: string; sobrenome: string | null }) =>
  [p.nome, p.sobrenome ?? ""].join(" ").trim();
const ORIGEM_DA_CANDIDATURA: Readonly<Record<string, string>> = {
  formulario: "Página da vaga",
  banco_de_talentos: "Banco de talentos",
  importacao: "Importação",
};

/** D-28 — a planilha de candidatos da vaga (sem CPF, CEP ou bairro). */
export function planilhaDeCandidatos(
  titulo: string,
  candidatos: readonly CandidatoParaExportar[],
  agora: Date = new Date(),
): Uint8Array {
  const dias = (de: string) =>
    Math.max(
      0,
      Math.floor((agora.getTime() - new Date(de).getTime()) / 86_400_000),
    );
  return montarXlsx([
    {
      nome: "Candidatos",
      cabecalho: true,
      colunasTexto: true,
      larguras: [32, 32, 16, 22, 6, 14, 14, 16, 14, 18, 18, 28, 14, 12],
      linhas: [
        [
          "Nome",
          "E-mail",
          "Telefone",
          "Cidade",
          "UF",
          "Etapa",
          "Dias na etapa",
          "Dias no processo",
          "Inscrição",
          "Origem",
          "Experiência",
          "Motivo da reprovação",
          "Reprovado em",
          "Contratado",
        ],
        ...candidatos.map((c) => [
          nome(c),
          c.email,
          c.telefone ?? "",
          c.cidade ?? "",
          c.uf ?? "",
          NOME_DA_ETAPA[c.etapa],
          dias(c.etapaDesde),
          dias(c.criadoEm),
          data(c.criadoEm),
          ORIGEM_DA_CANDIDATURA[c.origem] ?? c.origem,
          c.experiencia ? EXPERIENCIAS[c.experiencia] : "",
          c.motivo ?? "",
          data(c.reprovadaEm),
          sim(c.contratado),
        ]),
      ],
    },
    {
      nome: "Sobre",
      linhas: [
        [`Vaga: ${titulo}`],
        [`Gerada em ${formatarDiaDoInstante(agora.toISOString())}`],
        [plural(candidatos.length, "candidato", "candidatos")],
        ["Uso interno do processo seletivo. Não compartilhe fora da empresa."],
      ],
      larguras: [80],
    },
  ]);
}

const SITUACAO_DA_VAGA_NA_PLANILHA: Readonly<Record<string, string>> = {
  rascunho: "Rascunho",
  publicada: "Aberta",
  encerrada: "Encerrada",
};

const DIA_MS = 24 * 60 * 60 * 1000;

/** Dias inteiros entre dois instantes (nunca negativo). */
export function diasEntre(de: string, ate: Date): number {
  return Math.max(0, Math.floor((ate.getTime() - Date.parse(de)) / DIA_MS));
}

type CandidaturaParaExportar = NonNullable<
  TalentoParaExportar["candidaturas"]
>[number];

/** O resultado da candidatura na planilha. */
export function resultadoNaPlanilha(c: CandidaturaParaExportar): string {
  if (c.contratado) return "Contratado";
  if (c.etapa === "reprovados") return "Reprovado";
  if (c.vagaSituacao === "encerrada") return "Vaga encerrada";
  return "Em andamento";
}

/**
 * D-28 e T232 (R-24) — a planilha do banco de talentos (sem CPF, CEP ou
 * bairro): uma linha por candidatura e uma linha para quem ainda não
 * participou de vaga; a aba "Resumo" traz os totais por etapa.
 */
export function planilhaDoBanco(
  talentos: readonly TalentoParaExportar[],
  agora: Date = new Date(),
): Uint8Array {
  const linhas: (string | number)[][] = [];
  const porEtapa = new Map<string, number>();
  let candidaturas = 0;
  for (const t of talentos) {
    const pessoa = [
      nome(t),
      t.email,
      t.telefone ?? "",
      t.cidade ?? "",
      t.uf ?? "",
      t.cargoDesejado ?? "",
      t.experiencia ? EXPERIENCIAS[t.experiencia] : "",
      ORIGEM_DO_TALENTO[t.origem],
      SITUACAO_DO_TALENTO[t.situacao],
    ];
    const lista = t.candidaturas ?? [];
    if (lista.length === 0) {
      linhas.push([
        ...pessoa,
        "Banco de talentos",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        data(t.criadoEm),
      ]);
      continue;
    }
    for (const c of lista) {
      candidaturas++;
      const etapa = NOME_DA_ETAPA[c.etapa];
      porEtapa.set(etapa, (porEtapa.get(etapa) ?? 0) + 1);
      const fim = c.reprovadaEm ? new Date(c.reprovadaEm) : agora;
      linhas.push([
        ...pessoa,
        c.vaga,
        [c.vagaCidade, c.vagaUf].filter(Boolean).join(", "),
        SITUACAO_DA_VAGA_NA_PLANILHA[c.vagaSituacao] ?? "",
        data(c.criadoEm),
        etapa,
        diasEntre(c.etapaDesde, fim),
        diasEntre(c.criadoEm, fim),
        resultadoNaPlanilha(c),
        c.motivo ?? "",
        data(c.reprovadaEm),
        data(t.criadoEm),
      ]);
    }
  }
  return montarXlsx([
    {
      nome: "Banco de talentos",
      cabecalho: true,
      colunasTexto: true,
      larguras: [
        32, 32, 16, 22, 6, 26, 18, 20, 18, 30, 22, 14, 14, 16, 10, 12, 16, 28,
        14, 14,
      ],
      linhas: [
        [
          "Nome",
          "E-mail",
          "Telefone",
          "Cidade",
          "UF",
          "Cargo desejado",
          "Experiência",
          "Origem do cadastro",
          "Situação no banco",
          "Vaga",
          "Local da vaga",
          "Situação da vaga",
          "Data da candidatura",
          "Etapa atual",
          "Dias na etapa",
          "Dias no processo",
          "Resultado",
          "Motivo da reprovação",
          "Data da reprovação",
          "No banco desde",
        ],
        ...linhas,
      ],
    },
    {
      nome: "Resumo",
      larguras: [40, 14],
      linhas: [
        [`Gerada em ${formatarDiaDoInstante(agora.toISOString())}`, ""],
        ["Talentos únicos", talentos.length],
        ["Total de candidaturas", candidaturas],
        ...[...porEtapa.entries()].map(([e, n]) => [`Etapa: ${e}`, n]),
        ["Uso interno. Não compartilhe fora da empresa.", ""],
      ],
    },
  ]);
}

// --------------------------------------------------------- indicadores

const pct = (n: number | null) => (n === null ? "—" : `${n}%`);
const diasOuTraco = (n: number | null) =>
  n === null ? "—" : plural(n, "dia", "dias");

/** As linhas de resumo dos indicadores (planilha e PDF usam as mesmas). */
export function resumoDosIndicadores(i: IndicadoresDaVaga): [string, string][] {
  return [
    ["Candidatos no período", String(i.total)],
    ["Nos últimos 7 dias", String(i.ultimos7)],
    ["Em andamento", String(i.emAndamento)],
    ["Ainda sem triagem", String(i.semTriagem)],
    ["Taxa de aprovação", pct(i.taxaAprovacao)],
    ["Tempo médio até decidir", diasOuTraco(i.tempoAteDecidir)],
    [
      "Etapa mais lenta",
      i.gargalo
        ? `${NOME_DA_ETAPA[i.gargalo.etapa]} (${diasOuTraco(i.gargalo.dias)})`
        : "—",
    ],
    ["Dias sem candidatura no período", String(i.diasSemCandidatura)],
    ["Vaga aberta há", diasOuTraco(i.tempoAberta.dias)],
    [
      "Média da empresa para contratar",
      diasOuTraco(i.tempoAberta.mediaEmpresa),
    ],
    ["Reprovações", String(i.reprovacoes.total)],
    ["Reprovações com retorno por e-mail", pct(i.reprovacoes.retornoPorEmail)],
  ];
}

const NOME_DO_PERIODO = {
  tudo: "Desde a abertura",
  "30": "Últimos 30 dias",
  "7": "Últimos 7 dias",
} as const;

/** A planilha dos indicadores (sem nomes de pessoas). */
export function planilhaDosIndicadores(
  titulo: string,
  i: IndicadoresDaVaga,
): Uint8Array {
  const abas: AbaXlsx[] = [
    {
      nome: "Resumo",
      cabecalho: true,
      larguras: [40, 30],
      linhas: [
        ["Indicador", "Valor"],
        ["Vaga", titulo],
        ["Período", NOME_DO_PERIODO[i.periodo]],
        ...resumoDosIndicadores(i),
      ],
    },
    {
      nome: "Funil",
      cabecalho: true,
      larguras: [18, 12, 22, 20],
      linhas: [
        ["Etapa", "Chegaram", "Seguiram (%)", "Dias médios na etapa"],
        ...i.funil.map((f) => [
          NOME_DA_ETAPA[f.etapa],
          f.chegaram,
          f.seguiram === null ? "—" : f.seguiram,
          f.diasMedios === null ? "—" : f.diasMedios,
        ]),
      ],
    },
    {
      nome: "Reprovações",
      cabecalho: true,
      larguras: [40, 12],
      linhas: [
        ["Motivo", "Quantidade"],
        ...i.reprovacoes.porMotivo.map((m) => [m.nome, m.total]),
      ],
    },
  ];
  return montarXlsx(abas);
}

/** O PDF dos indicadores (uma página, sem nomes de pessoas). */
export function pdfDosIndicadores(
  empresa: string,
  titulo: string,
  i: IndicadoresDaVaga,
  agora: Date = new Date(),
): Uint8Array {
  const doc = new DocumentoPdf(`Indicadores: ${titulo}`);
  const p = doc.novaPagina();
  const margem = 48;
  const largura = A4.largura - margem * 2;
  let y = 64;
  p.texto(margem, y, cortarTexto(empresa, largura, 11, true), {
    tamanho: 11,
    negrito: true,
    cor: [75, 85, 99],
  });
  y += 26;
  p.texto(
    margem,
    y,
    cortarTexto(`Indicadores da vaga ${titulo}`, largura, 18, true),
    {
      tamanho: 18,
      negrito: true,
    },
  );
  y += 20;
  p.texto(
    margem,
    y,
    `${NOME_DO_PERIODO[i.periodo]} · gerado em ${formatarDiaDoInstante(agora.toISOString())}`,
    { tamanho: 10, cor: [107, 114, 128] },
  );
  y += 28;
  const linha = (a: string, b: string, negrito = false) => {
    p.texto(margem, y, cortarTexto(a, largura * 0.65, 10, negrito), {
      tamanho: 10,
      negrito,
    });
    p.textoADireita(margem + largura, y, b, { tamanho: 10, negrito });
    y += 8;
    p.linha(margem, y, margem + largura, y, [229, 231, 235]);
    y += 14;
  };
  for (const [a, b] of resumoDosIndicadores(i)) linha(a, b);
  y += 12;
  p.texto(margem, y, "Funil", { tamanho: 13, negrito: true });
  y += 20;
  for (const f of i.funil) {
    linha(
      NOME_DA_ETAPA[f.etapa],
      `${plural(f.chegaram, "pessoa", "pessoas")}${f.seguiram === null ? "" : ` · ${f.seguiram}% seguiram`}`,
    );
  }
  if (i.reprovacoes.porMotivo.length > 0) {
    y += 12;
    p.texto(margem, y, "Motivos de reprovação", { tamanho: 13, negrito: true });
    y += 20;
    for (const m of i.reprovacoes.porMotivo.slice(0, 8)) {
      linha(m.nome, String(m.total));
    }
  }
  return doc.bytes();
}
