/**
 * T258 (entrega 5, P-42) — o PDF da prévia de uma pessoa: conferência
 * interna, nunca holerite nem folha oficial. Leva as colunas visíveis por
 * grupo (com o mês anterior), o resultado, como o INSS e o IRRF foram
 * calculados, a memória e a observação para a contabilidade. Sem CPF.
 */
import { RelatorioPdf } from "../common/pdf/relatorio-pdf";
import { GRUPOS } from "./colunas-folha";
import type { PreviaDaPessoaApi } from "./folha.service";

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export const GRUPO: Readonly<Record<string, string>> = {
  ganhos: "Ganhos",
  adicionais: "Adicionais",
  descontos: "Descontos",
  empresa: "Custo da empresa (não muda o líquido)",
};

export const VINCULO: Readonly<Record<string, string>> = {
  clt: "CLT",
  aprendiz: "Aprendiz",
  estagio: "Estágio",
  pj: "PJ",
  temporario: "Temporário",
  part_time: "Part-time",
  trainee: "Trainee",
  intermitente: "Intermitente",
};

/** `AAAA-MM` → "junho de 2026". */
export function mesPorExtenso(competencia: string): string {
  const m = Number(competencia.slice(5, 7));
  return `${MESES[m - 1] ?? competencia} de ${competencia.slice(0, 4)}`;
}

/** Centavos → "R$ 1.234,56" (hífen no negativo: o PDF é WinAnsi). */
export function reais(centavos: number): string {
  const v = Math.abs(Math.round(centavos));
  const inteiro = Math.floor(v / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${centavos < 0 ? "-" : ""}R$ ${inteiro},${String(v % 100).padStart(2, "0")}`;
}

/** O sinal de menos tipográfico não existe no WinAnsi: vira hífen. */
export const textoNoPdf = (t: string): string => t.replace(/\u2212/g, "-");

export const data = (d: string | null): string =>
  d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—";

export const quantidade = (centesimos: number): string =>
  (centesimos / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");

export function pdfDaPrevia(
  empresa: string,
  previa: PreviaDaPessoaApi,
): Uint8Array {
  const p = previa.pessoa;
  const mes = mesPorExtenso(previa.competencia);
  const pdf = new RelatorioPdf(empresa, `Prévia da folha de ${mes}`);
  pdf.titulo(`Prévia da folha de ${mes}`);
  pdf.paragrafo(
    previa.situacao === "fechada"
      ? "Folha fechada no Evolli. Conferência interna: não é holerite nem a folha oficial, que é emitida por quem processa a folha."
      : "Prévia para conferência: os valores podem mudar até o fechamento. Não é holerite nem a folha oficial.",
    0,
    { suave: true },
  );

  pdf.secao("Pessoa");
  pdf.campo("Nome", p.nome);
  if (p.matricula) pdf.campo("Matrícula", p.matricula);
  pdf.campo("Contrato", VINCULO[p.tipoVinculo] ?? p.tipoVinculo);
  if (p.cargo) pdf.campo("Cargo", p.cargo);
  if (p.departamento) pdf.campo("Departamento", p.departamento);
  pdf.campo("Admissão", data(p.dataAdmissao));
  if (p.dataDesligamento) pdf.campo("Desligamento", data(p.dataDesligamento));
  if (previa.dataPagamento) pdf.campo("Pagamento", data(previa.dataPagamento));

  const antes = previa.comparacao;
  for (const g of GRUPOS) {
    const colunas = previa.colunas.filter(
      (c) => c.grupo === g && (previa.celulas[c.id]?.quantos ?? 0) > 0,
    );
    if (colunas.length === 0) continue;
    pdf.secao(GRUPO[g] ?? g);
    let total = 0;
    for (const c of colunas) {
      const v = previa.celulas[c.id]!.centavos;
      const ehQuantidade = c.formato === "quantidade";
      if (!ehQuantidade) total += v;
      const anterior = antes?.valores[c.id];
      const texto = ehQuantidade ? quantidade(v) : reais(v);
      pdf.campo(
        c.nome,
        anterior !== undefined && !ehQuantidade
          ? `${texto} (em ${mesPorExtenso(antes!.competencia)}: ${reais(anterior)})`
          : texto,
      );
    }
    pdf.campo("Total", reais(total));
  }

  pdf.secao("Resultado");
  pdf.campo("Proventos", reais(p.totais.proventos));
  pdf.campo("Descontos", reais(p.totais.descontos));
  pdf.campo("Líquido", reais(p.totais.liquido));
  if (antes)
    pdf.campo(
      `Líquido de ${mesPorExtenso(antes.competencia)}`,
      reais(antes.liquido),
    );

  if (previa.observacao) {
    pdf.secao("Observação para a contabilidade");
    pdf.paragrafo(textoNoPdf(previa.observacao));
  }

  const itens = [
    ["INSS", p.calculo.inss],
    ["IRRF", p.calculo.irrf],
  ] as const;
  if (itens.some(([, i]) => i !== null)) {
    pdf.secao("Como o INSS e o IRRF foram calculados");
    for (const [nome, i] of itens) {
      if (!i) continue;
      pdf.paragrafo(nome);
      for (const linha of i.memoria) pdf.item(textoNoPdf(linha));
    }
  }

  pdf.secao("Memória de cálculo");
  for (const linha of previa.memoria) pdf.item(textoNoPdf(linha));
  return pdf.bytes();
}
