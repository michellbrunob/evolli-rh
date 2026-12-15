/**
 * T258 — peças comuns da Folha: números da competência, voltar, janela de
 * justificativa e a exportação registrada na trilha.
 */
import { type ReactNode, useId, useState } from "react";
import type {
  ClienteDaFolha,
  PreviaDaPessoa,
  Totais,
} from "../../api/folhaClient";
import {
  MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
  registrarExportacao,
} from "../../api/exportacoesClient";
import { Button, FormField, Modal } from "../../components";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { IconeVoltar } from "../../ui/icones";
import { baixarArquivo } from "../dashboard/exportacao";
import { TIPO_MIME_XLSX } from "../pessoas/importacao/planilhaXlsx";
import {
  nomeDaPlanilhaDaFolha,
  nomeDaPlanilhaDoAno,
  type FolhaParaExportar,
  nomeDaPreviaDaPessoa,
  planilhaDaFolha,
  planilhaDaPrevia,
  planilhaDoAno,
} from "./exportarFolha";
import { LIMITES_DA_FOLHA, mensagemDoCampo } from "./textosDaFolha";

export function Voltar({
  rotulo,
  onClick,
}: {
  readonly rotulo: string;
  readonly onClick: () => void;
}) {
  return (
    <button type="button" className="folha__voltar" onClick={onClick}>
      <IconeVoltar tamanho={14} />
      {rotulo}
    </button>
  );
}

export function NumerosDaFolha({
  totais,
  pessoas,
  rotuloPessoas = "Pessoas",
}: {
  readonly totais: Totais;
  readonly pessoas?: number;
  readonly rotuloPessoas?: string;
}) {
  return (
    <dl className="folha__numeros">
      {pessoas !== undefined ? (
        <div className="folha__numero">
          <dt>{rotuloPessoas}</dt>
          <dd>{pessoas}</dd>
        </div>
      ) : null}
      <div className="folha__numero">
        <dt>Proventos</dt>
        <dd>{formatarCentavos(totais.proventos)}</dd>
      </div>
      <div className="folha__numero">
        <dt>Descontos</dt>
        <dd>{formatarCentavos(totais.descontos)}</dd>
      </div>
      <div className="folha__numero folha__numero--destaque">
        <dt>Líquido</dt>
        <dd className={totais.liquido < 0 ? "folha__negativo" : undefined}>
          {formatarCentavos(totais.liquido)}
        </dd>
      </div>
      <div className="folha__numero">
        <dt>Informativos (não somam)</dt>
        <dd>{formatarCentavos(totais.informativos)}</dd>
      </div>
    </dl>
  );
}

/** Texto de quantidade de pessoas, com plural. */
export const pessoasNoTexto = (n: number) => plural(n, "pessoa", "pessoas");

/**
 * Janela com justificativa (reabrir, devolver, ajustar valor automático).
 * `obrigatoria`: 10 a 500 caracteres; senão, vazia ou 10 a 500.
 */
export function JanelaDeJustificativa({
  aberto,
  titulo,
  descricao,
  rotulo = "Justificativa",
  confirmar,
  obrigatoria,
  erroDoServidor,
  enviando,
  onConfirmar,
  onFechar,
  children,
}: {
  readonly aberto: boolean;
  readonly titulo: string;
  readonly descricao?: string;
  readonly rotulo?: string;
  readonly confirmar: string;
  readonly obrigatoria: boolean;
  readonly erroDoServidor?: string | null;
  readonly enviando: boolean;
  readonly onConfirmar: (justificativa: string) => void;
  readonly onFechar: () => void;
  readonly children?: ReactNode;
}) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [tentou, setTentou] = useState(false);
  const t = texto.trim();
  const curta = t.length > 0 && t.length < LIMITES_DA_FOLHA.justificativaMinima;
  const faltando = obrigatoria && t.length === 0;
  const erro =
    tentou && (faltando || curta)
      ? faltando
        ? mensagemDoCampo("obrigatorio")!
        : `Escreva pelo menos ${LIMITES_DA_FOLHA.justificativaMinima} caracteres.`
      : (erroDoServidor ?? undefined);
  return (
    <Modal
      aberto={aberto}
      titulo={titulo}
      {...(descricao ? { descricao } : {})}
      onFechar={() => {
        setTexto("");
        setTentou(false);
        onFechar();
      }}
      bloqueado={enviando}
      alterado={texto.length > 0}
      rodape={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              setTexto("");
              setTentou(false);
              onFechar();
            }}
            disabled={enviando}
          >
            Cancelar
          </Button>
          <Button
            aria-busy={enviando || undefined}
            disabled={enviando}
            onClick={() => {
              setTentou(true);
              if (faltando || curta) return;
              onConfirmar(t);
            }}
          >
            {confirmar}
          </Button>
        </>
      }
    >
      <div className="folha__formulario">
        {children}
        <FormField
          id={`${id}-justificativa`}
          label={rotulo}
          required={obrigatoria}
          help={
            obrigatoria
              ? "Fica no histórico da folha. De 10 a 500 caracteres."
              : "Opcional. Fica no histórico da folha."
          }
          {...(erro ? { error: erro } : {})}
        >
          {(control) => (
            <textarea
              {...control}
              rows={4}
              maxLength={LIMITES_DA_FOLHA.justificativaMaxima}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          )}
        </FormField>
        <span className="folha__contador">
          {texto.length}/{LIMITES_DA_FOLHA.justificativaMaxima}
        </span>
      </div>
    </Modal>
  );
}

const paraExportar = async (
  cliente: ClienteDaFolha,
  folhaId: string,
): Promise<FolhaParaExportar> => {
  const [folha, planilha] = await Promise.all([
    cliente.folha(folhaId),
    cliente.planilha(folhaId),
  ]);
  return { folha, planilha };
};

/**
 * Exporta a planilha do mês, registrando antes na trilha (R-227). Devolve a
 * mensagem de erro do registro, ou `null`; falha ao buscar os dados sobe.
 */
export async function exportarPlanilhaDaFolha(
  cliente: ClienteDaFolha,
  folhaId: string,
): Promise<string | null> {
  const dados = await paraExportar(cliente, folhaId);
  try {
    await registrarExportacao("folha_de_pagamento", folhaId);
  } catch {
    return MENSAGEM_EXPORTACAO_NAO_REGISTRADA;
  }
  baixarArquivo(
    planilhaDaFolha(dados),
    nomeDaPlanilhaDaFolha(dados.folha.competencia),
    TIPO_MIME_XLSX,
  );
  return null;
}

/** Exporta o ano (uma aba por mês), registrando antes na trilha (R-227). */
export async function exportarPlanilhaDoAno(
  cliente: ClienteDaFolha,
  ano: number,
): Promise<string | null> {
  const folhas: FolhaParaExportar[] = [];
  // Um mês por vez: o ano inteiro de uma vez pesaria no servidor.
  for (const m of await cliente.ano(ano))
    if (m.folhaId) folhas.push(await paraExportar(cliente, m.folhaId));
  try {
    await registrarExportacao("folha_de_pagamento");
  } catch {
    return MENSAGEM_EXPORTACAO_NAO_REGISTRADA;
  }
  baixarArquivo(
    planilhaDoAno(ano, folhas),
    nomeDaPlanilhaDoAno(ano),
    TIPO_MIME_XLSX,
  );
  return null;
}

/** T258 (entrega 5) — a prévia de uma pessoa em Excel, na trilha antes. */
export async function exportarPreviaDaPessoa(
  previa: PreviaDaPessoa,
): Promise<string | null> {
  try {
    await registrarExportacao("folha_de_pagamento", previa.folhaId);
  } catch {
    return MENSAGEM_EXPORTACAO_NAO_REGISTRADA;
  }
  baixarArquivo(
    planilhaDaPrevia(previa),
    nomeDaPreviaDaPessoa(previa),
    TIPO_MIME_XLSX,
  );
  return null;
}
