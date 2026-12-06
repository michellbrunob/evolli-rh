/**
 * T232 — R-15: o roteiro de entrevista com perguntas próprias do RH (sem
 * IA). Os blocos da entrevista, a conferência da pergunta antes de enviar,
 * o texto para copiar e os PDFs gerados no navegador (roteiro e ficha
 * completa). Datas pelos formatadores do sistema.
 */
import { A4, DocumentoPdf, type PaginaPdf } from "../../arquivos/pdfSimples";
import type {
  AnotacaoDoTalento,
  BlocoDoRoteiro,
  DadosDaPergunta,
  FichaDoCandidato,
  PerguntaDoRoteiro,
} from "../../api/recrutamentoClient";
import { formatarDiaDoInstante, formatarInstante } from "../../format/data";
import { quebrarEmLinhas } from "./arquivosDoRecrutamento";
import {
  cpfLegivel,
  NOME_DA_ETAPA,
  nomeCompleto,
  telefoneLegivel,
} from "./regrasDoRecrutamento";

/** Os blocos, na ordem da entrevista (minutos de uma conversa de 45). */
export const BLOCOS_DO_ROTEIRO: readonly {
  chave: BlocoDoRoteiro;
  titulo: string;
  tempo: string;
  dica: string;
}[] = [
  {
    chave: "experiencia",
    titulo: "Experiência",
    tempo: "5–20 min",
    dica: "O que a pessoa já fez e faz bem",
  },
  {
    chave: "pontos",
    titulo: "Pontos a confirmar",
    tempo: "20–35 min",
    dica: "O que o currículo deixou em aberto",
  },
  {
    chave: "fit",
    titulo: "Fit com a vaga",
    tempo: "35–40 min",
    dica: "Autonomia e jeito de trabalhar",
  },
];

export const TITULO_DO_BLOCO: Readonly<Record<BlocoDoRoteiro, string>> = {
  experiencia: "Experiência",
  pontos: "Pontos a confirmar",
  fit: "Fit com a vaga",
};

export const LIMITES_DA_PERGUNTA = {
  perguntaMin: 3,
  pergunta: 500,
  verifica: 80,
  sinal: 120,
  sinais: 5,
  anotacao: 4000,
} as const;

const tamanho = (t: string) => [...t].length;

/** Os erros da pergunta antes de enviar (o servidor confere de novo). */
export function errosDaPergunta(
  d: DadosDaPergunta,
): Partial<Record<"pergunta" | "verifica" | "sinais", string>> {
  const erros: Partial<Record<"pergunta" | "verifica" | "sinais", string>> = {};
  const p = d.pergunta.trim();
  if (tamanho(p) < LIMITES_DA_PERGUNTA.perguntaMin)
    erros.pergunta = "Escreva a pergunta.";
  else if (tamanho(p) > LIMITES_DA_PERGUNTA.pergunta)
    erros.pergunta = "A pergunta passa de 500 caracteres.";
  if (tamanho(d.verifica.trim()) > LIMITES_DA_PERGUNTA.verifica)
    erros.verifica = "Use até 80 caracteres.";
  const sinais = [...d.bomSinal, ...d.alerta];
  if (sinais.some((s) => tamanho(s.trim()) > LIMITES_DA_PERGUNTA.sinal))
    erros.sinais = "Cada sinal tem até 120 caracteres.";
  return erros;
}

/** Sinais sem as linhas vazias. */
export function sinaisLimpos(itens: readonly string[]): string[] {
  return itens.map((s) => s.trim()).filter(Boolean);
}

/** As perguntas na ordem da entrevista (bloco, depois a criação). */
export function perguntasEmOrdem(
  perguntas: readonly PerguntaDoRoteiro[],
): PerguntaDoRoteiro[] {
  const ordem = (b: BlocoDoRoteiro) =>
    BLOCOS_DO_ROTEIRO.findIndex((x) => x.chave === b);
  return [...perguntas].sort(
    (a, b) =>
      ordem(a.bloco) - ordem(b.bloco) || a.criadoEm.localeCompare(b.criadoEm),
  );
}

/** O roteiro em texto, para colar no e-mail ou na agenda. */
export function textoDoRoteiro(
  nome: string,
  vaga: string,
  perguntas: readonly PerguntaDoRoteiro[],
): string {
  const linhas = [`Roteiro de entrevista · ${nome} · ${vaga}`, ""];
  let n = 1;
  for (const b of BLOCOS_DO_ROTEIRO) {
    const doBloco = perguntasEmOrdem(perguntas).filter(
      (p) => p.bloco === b.chave,
    );
    if (doBloco.length === 0) continue;
    linhas.push(`${b.titulo} (${b.tempo})`);
    for (const p of doBloco) {
      linhas.push(
        `${n++}. ${p.pergunta}${p.verifica ? ` [Verifica: ${p.verifica}]` : ""}`,
      );
      if (p.bomSinal.length)
        linhas.push(`   Bom sinal: ${p.bomSinal.join("; ")}`);
      if (p.alerta.length) linhas.push(`   Alerta: ${p.alerta.join("; ")}`);
    }
    linhas.push("");
  }
  return linhas.join("\n").trim();
}

// ----------------------------------------------------------------- PDF

const MARGEM = 48;
const LARGURA = A4.largura - MARGEM * 2;
const CINZA: readonly [number, number, number] = [107, 114, 128];

/** Escreve linha a linha, abrindo página nova quando acaba o espaço. */
class Escrita {
  private p: PaginaPdf;
  y = 64;
  constructor(private readonly doc: DocumentoPdf) {
    this.p = doc.novaPagina();
  }
  private espaco(altura: number) {
    if (this.y + altura > A4.altura - MARGEM) {
      this.p = this.doc.novaPagina();
      this.y = 64;
    }
  }
  texto(
    t: string,
    opcoes: {
      tamanho?: number;
      negrito?: boolean;
      cinza?: boolean;
      recuo?: number;
    } = {},
  ) {
    const tamanho = opcoes.tamanho ?? 10;
    const recuo = opcoes.recuo ?? 0;
    for (const l of quebrarEmLinhas(
      t,
      LARGURA - recuo,
      tamanho,
      opcoes.negrito,
    )) {
      this.espaco(tamanho + 6);
      this.p.texto(MARGEM + recuo, this.y, l, {
        tamanho,
        negrito: opcoes.negrito ?? false,
        ...(opcoes.cinza ? { cor: CINZA } : {}),
      });
      this.y += tamanho + 5;
    }
  }
  pular(n = 8) {
    this.y += n;
  }
  linhaDivisoria() {
    this.espaco(16);
    this.p.linha(MARGEM, this.y, MARGEM + LARGURA, this.y, [229, 231, 235]);
    this.y += 14;
  }
  campo(rotulo: string, valor: string) {
    this.texto(`${rotulo}: ${valor || "Não informado"}`);
  }
}

function escreverRoteiro(
  e: Escrita,
  perguntas: readonly PerguntaDoRoteiro[],
  espacoParaAnotar: boolean,
) {
  if (perguntas.length === 0) {
    e.texto("Nenhuma pergunta no roteiro.", { cinza: true });
    return;
  }
  let n = 1;
  for (const b of BLOCOS_DO_ROTEIRO) {
    const doBloco = perguntasEmOrdem(perguntas).filter(
      (p) => p.bloco === b.chave,
    );
    if (doBloco.length === 0) continue;
    e.pular(6);
    e.texto(`${b.titulo} · ${b.tempo}`, { tamanho: 12, negrito: true });
    e.pular(2);
    for (const p of doBloco) {
      e.texto(`${n++}. ${p.pergunta}`, { negrito: true });
      if (p.verifica)
        e.texto(`Verifica: ${p.verifica}`, { cinza: true, recuo: 14 });
      if (p.bomSinal.length)
        e.texto(`Bom sinal: ${p.bomSinal.join("; ")}`, { recuo: 14 });
      if (p.alerta.length)
        e.texto(`Alerta: ${p.alerta.join("; ")}`, { recuo: 14 });
      if (p.anotacao) e.texto(`Anotação: ${p.anotacao}`, { recuo: 14 });
      else if (espacoParaAnotar) {
        e.pular(4);
        e.texto("Anotações: ______________________________________________", {
          cinza: true,
          recuo: 14,
        });
        e.pular(10);
      }
      e.pular(6);
    }
  }
}

/** "Roteiro de entrevista em PDF": perguntas com espaço para anotar. */
export function pdfDoRoteiro(
  nome: string,
  vaga: string,
  perguntas: readonly PerguntaDoRoteiro[],
  agora: Date = new Date(),
): Uint8Array {
  const doc = new DocumentoPdf(`Roteiro de entrevista: ${nome}`);
  const e = new Escrita(doc);
  e.texto("Roteiro de entrevista", { tamanho: 18, negrito: true });
  e.texto(`${nome} · ${vaga}`, { tamanho: 11 });
  e.texto(`Gerado em ${formatarDiaDoInstante(agora.toISOString())}`, {
    cinza: true,
  });
  e.linhaDivisoria();
  escreverRoteiro(e, perguntas, true);
  e.pular(10);
  e.texto(
    "Evite perguntas sobre idade, estado civil, filhos, gravidez, religião ou saúde (Lei 9.029/95).",
    { tamanho: 9, cinza: true },
  );
  return doc.bytes();
}

/** "Ficha completa em PDF": dados, situação, roteiro e anotações. */
export function pdfDaFicha(
  f: FichaDoCandidato,
  perguntas: readonly PerguntaDoRoteiro[],
  anotacoes: readonly AnotacaoDoTalento[],
  agora: Date = new Date(),
): Uint8Array {
  const c = f.candidatura;
  const nome = nomeCompleto(c);
  const doc = new DocumentoPdf(`Ficha do candidato: ${nome}`);
  const e = new Escrita(doc);
  e.texto(nome, { tamanho: 18, negrito: true });
  e.texto(`${c.vaga.titulo} · ${NOME_DA_ETAPA[c.etapa]}`, { tamanho: 11 });
  e.texto(`Gerado em ${formatarDiaDoInstante(agora.toISOString())}`, {
    cinza: true,
  });
  e.linhaDivisoria();
  e.texto("Dados pessoais", { tamanho: 12, negrito: true });
  e.campo("E-mail", c.email);
  e.campo("Telefone", c.telefone ? telefoneLegivel(c.telefone) : "");
  e.campo("CPF", c.cpf ? cpfLegivel(c.cpf) : "");
  e.campo("Cidade", [c.cidade, c.uf].filter(Boolean).join(", "));
  e.campo("Inscrição em", formatarDiaDoInstante(c.criadoEm));
  if (c.etapa === "reprovados") {
    e.pular(8);
    e.texto("Reprovação", { tamanho: 12, negrito: true });
    e.campo("Motivo", c.motivoNome ?? "");
    e.campo("Comentário interno", c.comentarioReprovacao ?? "");
  }
  e.pular(8);
  e.texto("Roteiro de entrevista", { tamanho: 12, negrito: true });
  escreverRoteiro(e, perguntas, false);
  e.pular(8);
  e.texto("Anotações", { tamanho: 12, negrito: true });
  if (anotacoes.length === 0) e.texto("Nenhuma anotação.", { cinza: true });
  for (const a of anotacoes) {
    e.texto(`${a.autorNome ?? "RH"} · ${formatarInstante(a.criadoEm)}`, {
      cinza: true,
    });
    e.texto(a.texto, { recuo: 14 });
    e.pular(4);
  }
  e.pular(8);
  e.texto("Histórico na vaga", { tamanho: 12, negrito: true });
  for (const ev of f.historico) {
    e.texto(
      `${formatarInstante(ev.criadoEm)} · ${ev.tipo === "mudanca_etapa" && ev.etapaDe && ev.etapaPara ? `${NOME_DA_ETAPA[ev.etapaDe]} → ${NOME_DA_ETAPA[ev.etapaPara]}` : rotuloDoEvento(ev.tipo)}${ev.autorNome ? ` · ${ev.autorNome}` : ""}`,
    );
  }
  e.pular(10);
  e.texto(
    "Documento interno do RH. O candidato não vê anotações nem o motivo da reprovação.",
    {
      tamanho: 9,
      cinza: true,
    },
  );
  return doc.bytes();
}

function rotuloDoEvento(tipo: FichaDoCandidato["historico"][number]["tipo"]) {
  switch (tipo) {
    case "inscricao":
      return "Inscrição";
    case "mudanca_etapa":
      return "Mudança de etapa";
    case "reprovacao":
      return "Reprovação registrada";
    case "reprovacao_desfeita":
      return "Reprovação desfeita";
    case "contratacao":
      return "Contratação";
    case "dados_corrigidos":
      return "Dados corrigidos";
    case "curriculo_trocado":
      return "Currículo trocado";
    case "pesquisa_enviada":
      return "Pesquisa enviada";
    case "pesquisa_respondida":
      return "Pesquisa respondida";
  }
}
