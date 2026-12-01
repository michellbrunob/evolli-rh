/**
 * T222 — o PDF do PDI e da 1:1 (decisão da usuária na revisão: D6 passa a
 * valer). Gerado no servidor, com o gerador simples do projeto e o nome da
 * empresa no topo. NUNCA leva a nota privada: as funções recebem só os
 * campos que podem sair (os tipos de entrada não têm `notaPrivada`).
 */
import { RelatorioPdf, textoDoHtml } from "../common/pdf/relatorio-pdf";

const ESTADO: Readonly<Record<string, string>> = {
  rascunho: "Rascunho",
  em_andamento: "Em andamento",
  pausado: "Pausado",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

const ENTREGAVEL: Readonly<Record<string, string>> = {
  pendente: "pendente",
  para_conferir: "para conferir",
  concluido: "concluído",
  nao_entregue: "não entregue",
};

const ANDAMENTO: Readonly<Record<string, string>> = {
  sem_andamento: "Sem andamento",
  no_ritmo: "No ritmo",
  atencao: "Atenção",
  em_risco: "Em risco",
  travado: "Travado",
};

/** `AAAA-MM-DD` → `DD/MM/AAAA`. */
const data = (d: string | null | undefined): string =>
  d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—";

export interface PdiParaPdf {
  titulo: string | null;
  estado: string;
  colaborador: { nome: string };
  gestorResponsavel: { nome: string } | null;
  inicio: string | null;
  fim: string | null;
  progresso: number;
  descricao: string | null;
  categorias: {
    nome: string;
    pontos: {
      numero: number;
      titulo: string;
      prazo: string | null;
      progresso: number;
      entregaveis: { titulo: string; peso: number; estado: string }[];
    }[];
  }[];
  conversas: {
    numero: number;
    situacao: string;
    data: string | null;
    andamento: string | null;
    texto: string | null;
  }[];
}

export function pdfDosPdis(empresa: string, pdis: readonly PdiParaPdf[]) {
  const r = new RelatorioPdf(
    empresa,
    pdis.length === 1 ? "PDI" : "PDIs selecionados",
  );
  pdis.forEach((p, i) => {
    if (i > 0) r.novaPagina();
    r.titulo(p.titulo?.trim() || "PDI sem título");
    r.campo("Colaborador", p.colaborador.nome);
    r.campo("Gestor responsável", p.gestorResponsavel?.nome ?? "Sem gestor");
    r.campo("Situação", ESTADO[p.estado] ?? p.estado);
    r.campo("Período", `${data(p.inicio)} a ${data(p.fim)}`);
    r.campo("Progresso", `${p.progresso}%`);
    if (p.descricao?.trim()) {
      r.secao("Descrição");
      r.paragrafo(p.descricao.trim());
    }
    r.secao("Plano");
    for (const c of p.categorias) {
      if (c.pontos.length === 0) continue;
      r.paragrafo(c.nome, 0, { suave: true });
      for (const ponto of c.pontos) {
        r.item(
          `${ponto.numero}. ${ponto.titulo} — prazo ${data(ponto.prazo)} · ${ponto.progresso}%`,
        );
        for (const e of ponto.entregaveis) {
          r.item(
            `${e.titulo} (${e.peso}%, ${ENTREGAVEL[e.estado] ?? e.estado})`,
            1,
          );
        }
      }
    }
    const realizadas = p.conversas.filter((c) => c.situacao === "realizada");
    if (realizadas.length > 0) {
      r.secao("Conversas registradas");
      for (const c of realizadas) {
        r.paragrafo(
          `Conversa ${c.numero} · ${data(c.data)}${c.andamento ? ` · ${ANDAMENTO[c.andamento] ?? c.andamento}` : ""}`,
          0,
          { suave: true },
        );
        if (c.texto?.trim()) r.paragrafo(c.texto.trim(), 12);
      }
    }
  });
  return r.bytes();
}

export interface ReuniaoParaPdf {
  colaborador: { nome: string; cargo: { nome: string } | null };
  gestor: { nome: string } | null;
  data: string;
  horario: string | null;
  comentarios: string | null;
  registradaPor: { nome: string | null };
  entregaveis: {
    titulo: string;
    responsavel: string;
    prazo: string | null;
    concluidoEm: string | null;
    comentarios: { texto: string; autor: { nome: string | null } }[];
  }[];
}

export function pdfDaReuniao(empresa: string, r: ReuniaoParaPdf) {
  const doc = new RelatorioPdf(empresa, "Reunião 1:1");
  doc.titulo(`Reunião 1:1 de ${data(r.data)}`);
  doc.campo("Colaborador", r.colaborador.nome);
  if (r.colaborador.cargo) doc.campo("Cargo", r.colaborador.cargo.nome);
  doc.campo("Conduzida por", r.gestor?.nome ?? "RH");
  if (r.horario) doc.campo("Horário", r.horario);
  doc.campo("Registrada por", r.registradaPor.nome ?? "—");
  doc.secao("Conversa");
  doc.paragrafo(textoDoHtml(r.comentarios) || "Nenhum comentário registrado.");
  doc.secao(`Entregáveis (${r.entregaveis.length})`);
  if (r.entregaveis.length === 0) doc.paragrafo("Nenhum entregável combinado.");
  for (const e of r.entregaveis) {
    doc.item(
      `${e.titulo} — ${e.responsavel === "gestor" ? "gestor" : "colaborador"}, prazo ${data(e.prazo)}, ${e.concluidoEm ? "feito" : "aberto"}`,
    );
    for (const c of e.comentarios) {
      doc.item(`${c.autor.nome ?? "—"}: ${c.texto}`, 1);
    }
  }
  return doc.bytes();
}

/** O nome do arquivo, sem acento nem espaço. */
export function nomeDoArquivo(base: string): string {
  return `${base
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)}.pdf`;
}
