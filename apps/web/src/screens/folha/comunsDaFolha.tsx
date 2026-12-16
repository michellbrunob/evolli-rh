/**
 * T258 — peças comuns da Folha: números da competência, voltar, janela de
 * justificativa e a exportação registrada na trilha.
 */
import {
  Fragment,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type {
  ClienteDaFolha,
  MotivoForaDaFolha,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../ui/DropdownMenu";
import { IconeVisto, IconeVoltar } from "../../ui/icones";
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
import { iniciais } from "./regrasDaPessoa";
import {
  LIMITES_DA_FOLHA,
  MOTIVO_FORA_DA_FOLHA,
  mensagemDoCampo,
} from "./textosDaFolha";

/** O aviso flutuante do módulo (tom, uma linha de apoio e uma ação). */
export type Avisar = (
  titulo: string,
  tom?: "sucesso" | "erro",
  texto?: string,
  acao?: { readonly rotulo: string; readonly onClick: () => void },
) => void;

/** Sair no meio de um salvamento espera ele terminar, sem perguntar nada. */
export function useSairDepoisDeSalvar(
  salvando: boolean,
): (acao: () => void) => void {
  const espera = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (salvando || espera.current === null) return;
    const acao = espera.current;
    espera.current = null;
    acao();
  }, [salvando]);
  return (acao) => {
    if (salvando) espera.current = acao;
    else acao();
  };
}

/**
 * Sair por conta de uma ação que acabou de ser gravada (excluir, remover,
 * salvar). Na mesma volta do salvamento a guarda de saída ainda o vê em
 * andamento e seguraria a tela; aqui a saída roda no efeito seguinte, quando
 * `ocupado` caiu e a janela da ação já se fechou.
 */
export function useSairAposGravar(
  ocupado: boolean,
): (sair: () => void) => void {
  const [saida, setSaida] = useState<{ readonly sair: () => void } | null>(
    null,
  );
  useEffect(() => {
    if (ocupado || saida === null) return;
    setSaida(null);
    saida.sair();
  }, [ocupado, saida]);
  return (sair) => setSaida({ sair });
}

/** Voltar: botão quadrado ao lado do título (o rótulo é o nome dele). */
export function Voltar({
  rotulo,
  onClick,
}: {
  readonly rotulo: string;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="folha__voltar"
      aria-label={rotulo}
      title={rotulo}
      onClick={onClick}
    >
      <IconeVoltar tamanho={18} />
    </button>
  );
}

export interface ItemDoMenu {
  readonly id: string;
  readonly rotulo: string;
  readonly descricao?: string;
  readonly icone?: ReactNode;
  /** Ação destrutiva: em vermelho, depois de um separador. */
  readonly perigo?: boolean;
  readonly desabilitado?: boolean;
  readonly marcado?: boolean;
  readonly aoEscolher: () => void;
}

/** Menu de ações da Folha: ícone, rótulo e uma linha de apoio por item. */
export function MenuDaFolha({
  nome,
  classe,
  itens,
  alinhar = "end",
  desabilitado = false,
  children,
}: {
  /** O nome do botão e do menu. */
  readonly nome: string;
  readonly classe: string;
  readonly itens: readonly ItemDoMenu[];
  readonly alinhar?: "start" | "end";
  readonly desabilitado?: boolean;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={classe}
        aria-label={nome}
        disabled={desabilitado}
      >
        {children}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={alinhar} className="folha__menu">
        {itens.map((i, n) => (
          <Fragment key={i.id}>
            {i.perigo && n > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem
              icone={i.icone}
              aria-label={i.rotulo}
              aria-describedby={i.descricao ? `${id}-${i.id}` : undefined}
              aria-current={i.marcado ? "true" : undefined}
              disabled={i.desabilitado ?? false}
              className={i.perigo ? "folha__menu-perigo" : undefined}
              onSelect={i.aoEscolher}
            >
              <span className="folha__menu-texto">
                <span>{i.rotulo}</span>
                {i.descricao ? (
                  <span id={`${id}-${i.id}`} className="folha__suave">
                    {i.descricao}
                  </span>
                ) : null}
              </span>
              {i.marcado ? (
                <span className="folha__menu-visto">
                  <IconeVisto tamanho={16} />
                </span>
              ) : null}
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Avatares (iniciais) de até `maximo` pessoas e "+N". */
export function Avatares({
  nomes,
  maximo,
}: {
  readonly nomes: readonly string[];
  readonly maximo: number;
}) {
  if (nomes.length === 0) return null;
  return (
    <span className="folha__avatares" aria-hidden="true">
      {nomes.slice(0, maximo).map((n, i) => (
        <span key={`${n}-${i}`} className="folha__avatar folha__avatar--p">
          {iniciais(n)}
        </span>
      ))}
      {nomes.length > maximo ? (
        <span className="folha__avatar folha__avatar--p folha__avatar--mais">
          {`+${nomes.length - maximo}`}
        </span>
      ) : null}
    </span>
  );
}

/** "A, B e C"; acima de três, "A, B, C e mais N". */
export function listaDeNomes(nomes: readonly string[]): string {
  if (nomes.length > 3)
    return `${nomes.slice(0, 3).join(", ")} e mais ${nomes.length - 3}`;
  if (nomes.length < 2) return nomes[0] ?? "";
  return `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

/**
 * Quem fica de fora e por quê (primeira folha e êxito). Quem saiu da empresa
 * antes do mês não conta; a promessa de incluir vale só para quem pode.
 */
export function foraDoMes<
  T extends { readonly nome: string; readonly motivo: MotivoForaDaFolha },
>(fora: readonly T[]): readonly T[] {
  return fora.filter((p) => p.motivo !== "desligado_antes");
}

export function textoDeQuemFicaFora(
  fora: readonly {
    readonly nome: string;
    readonly motivo: MotivoForaDaFolha;
  }[],
): string {
  const nomes = listaDeNomes(
    fora.map(
      (p) => `${p.nome} (${MOTIVO_FORA_DA_FOLHA[p.motivo].toLowerCase()})`,
    ),
  );
  const semAdmissao = fora.filter((p) => p.motivo === "sem_admissao").length;
  const podem = fora.length - semAdmissao;
  return [
    nomes,
    podem > 0
      ? semAdmissao > 0
        ? "Na planilha, dá para incluir quem tem data de admissão"
        : "Dá para incluir depois, na planilha"
      : "Preencha a data de admissão na ficha para incluir",
  ].join(". ");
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
        <dt>Ganhos</dt>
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
