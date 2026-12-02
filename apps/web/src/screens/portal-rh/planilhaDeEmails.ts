/**
 * T224 — D-20: "Atualizar e-mails" do Portal. O modelo `.xlsx` com as
 * pessoas ativas (Nome e Matrícula para conferir, a coluna E-mail para
 * completar e o ID técnico que liga a linha à pessoa) e a leitura da planilha
 * devolvida. Sem CPF: o ID basta para achar a pessoa. A conferência (formato,
 * e-mail de outra pessoa, repetidos) é do servidor.
 */
import type {
  LinhaDaPlanilhaDeEmails,
  MotivoDaLinhaDeEmail,
  PessoaDaPlanilhaDeEmails,
  PreviaDosEmails,
} from "../../api/portalClient";
import { plural } from "../../format/plural";
import {
  lerAbasXlsx,
  montarXlsx,
  pareceXlsx,
} from "../pessoas/importacao/planilhaXlsx";

export const ABA_DE_EMAILS = "E-mails";
export const NOME_DO_MODELO_DE_EMAILS = "emails-do-time.xlsx";
export const LIMITE_DE_BYTES = 5 * 1024 * 1024;
export const LIMITE_DE_LINHAS = 1000;

const COLUNA_NOME = "Nome";
const COLUNA_MATRICULA = "Matrícula";
const COLUNA_EMAIL = "E-mail";
const COLUNA_ID = "ID (não altere)";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O modelo, já com o e-mail atual de quem tem. */
export function montarModeloDeEmails(
  pessoas: readonly PessoaDaPlanilhaDeEmails[],
): Uint8Array {
  return montarXlsx([
    {
      nome: ABA_DE_EMAILS,
      cabecalho: true,
      colunasTexto: true,
      larguras: [36, 14, 36, 40],
      linhas: [
        [COLUNA_NOME, COLUNA_MATRICULA, COLUNA_EMAIL, COLUNA_ID],
        ...pessoas.map((p) => [
          p.nome,
          p.matricula ?? "",
          p.email ?? "",
          p.colaboradorId,
        ]),
      ],
    },
  ]);
}

const limpo = (v: string | undefined) => (v ?? "").trim();

/** As linhas da tabela lida (pelo cabeçalho), ou o motivo da recusa. */
export function linhasDaTabela(
  tabela: readonly (readonly string[])[],
): { linhas: LinhaDaPlanilhaDeEmails[] } | { erro: string } {
  const cabecalho = (tabela[0] ?? []).map((c) => limpo(c));
  const iEmail = cabecalho.indexOf(COLUNA_EMAIL);
  const iId = cabecalho.indexOf(COLUNA_ID);
  if (iEmail < 0 || iId < 0) {
    return {
      erro: `A planilha precisa das colunas ${COLUNA_EMAIL} e ${COLUNA_ID}. Use o modelo.`,
    };
  }
  const linhas: LinhaDaPlanilhaDeEmails[] = [];
  for (let i = 1; i < tabela.length; i += 1) {
    const linha = tabela[i] ?? [];
    if (linha.every((c) => limpo(c) === "")) continue;
    const id = limpo(linha[iId]);
    if (!UUID.test(id)) {
      return {
        erro: `A linha ${i + 1} está com o ID alterado. Baixe o modelo de novo.`,
      };
    }
    const email = limpo(linha[iEmail]);
    linhas.push({ linha: i + 1, colaboradorId: id, email: email || null });
  }
  if (linhas.length === 0) {
    return { erro: "A planilha não tem nenhuma linha preenchida." };
  }
  if (linhas.length > LIMITE_DE_LINHAS) {
    return {
      erro: `A planilha passa de ${LIMITE_DE_LINHAS} linhas. Divida em partes.`,
    };
  }
  return { linhas };
}

function lerBytes(arquivo: File): Promise<Uint8Array> {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () =>
      resolver(new Uint8Array(leitor.result as ArrayBuffer));
    leitor.onerror = () => rejeitar(leitor.error);
    leitor.readAsArrayBuffer(arquivo);
  });
}

/** Lê o arquivo escolhido (`.xlsx`, até 5 MB). */
export async function lerPlanilhaDeEmails(
  arquivo: File,
): Promise<{ linhas: LinhaDaPlanilhaDeEmails[] } | { erro: string }> {
  if (arquivo.size > LIMITE_DE_BYTES) {
    return { erro: "O arquivo passa de 5 MB. Envie uma planilha menor." };
  }
  const bytes = await lerBytes(arquivo);
  if (!/\.xlsx$/i.test(arquivo.name) || !pareceXlsx(arquivo.name, bytes)) {
    return { erro: "Envie o modelo preenchido, em .xlsx." };
  }
  try {
    const abas = await lerAbasXlsx(bytes);
    return linhasDaTabela(abas[ABA_DE_EMAILS] ?? Object.values(abas)[0] ?? []);
  } catch {
    return { erro: "Não foi possível ler a planilha. Confira o arquivo." };
  }
}

/** "1 e-mail novo, 2 alterados, 0 com erro". */
export function textoDaPrevia(p: PreviaDosEmails): string {
  return [
    `${plural(p.novos, "e-mail novo", "e-mails novos")}`,
    `${plural(p.alterados, "alterado", "alterados")}`,
    `${p.erros.length} com erro`,
  ].join(", ");
}

const MOTIVOS: Record<MotivoDaLinhaDeEmail, string> = {
  formato: "o e-mail não está num formato válido",
  pessoa_nao_encontrada: "a pessoa não está ativa nesta empresa",
  em_uso: "já é o e-mail de outra pessoa da empresa",
  repetido_na_planilha: "o mesmo e-mail aparece em outra linha",
  pessoa_repetida: "a mesma pessoa aparece em mais de uma linha",
};

export function textoDoMotivo(m: MotivoDaLinhaDeEmail): string {
  return MOTIVOS[m];
}
