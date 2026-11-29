import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../ui";
import {
  FormActions,
  StatusBadge,
  type StatusVariant,
} from "../../../components";
import {
  IconeMaisAcoes,
  IconeModeloDoDocumento,
  IconePlanilha,
  IconeRemover,
  IconeTextoCurto,
} from "../../../ui/icones";
import {
  ROTULO_DO_ESTADO,
  falhaDaAcao,
  type EstadoNaTela,
} from "./documentosDoColaborador";
import { ROTULO_DA_EXIGENCIA } from "./documentosEsperados";
import {
  obterModeloDoTipo,
  type ExigenciaDocumento,
} from "../../../api/colaboradoresClient";
import { baixarArquivo } from "../../dashboard/exportacao";
import "./documentos.css";

/**
 * T213 — peças comuns da etapa 4 e da ficha: o selo do estado (T216: o
 * status padrão, com o texto; a cor nunca fala sozinha) e a linha do documento (nome à esquerda,
 * estado ao centro, ações à direita; empilha em telas estreitas).
 */

const VARIANTE_DO_ESTADO: Readonly<Record<EstadoNaTela, StatusVariant>> = {
  pendente: "warning",
  em_verificacao: "info",
  aprovado: "success",
  reprovado: "danger",
  nao_enviado: "danger",
};

export function EstadoDoDocumento({
  estado,
  rotulo,
}: {
  readonly estado: EstadoNaTela;
  /** Texto no lugar do rótulo padrão (ex.: "Enviando…"). */
  readonly rotulo?: string;
}) {
  return (
    <StatusBadge variant={VARIANTE_DO_ESTADO[estado]}>
      {rotulo ?? ROTULO_DO_ESTADO[estado]}
    </StatusBadge>
  );
}

/**
 * T213 — para onde o foco vai depois de uma ação que troca os botões da
 * linha (escolher, trocar ou remover arquivo): "ver" quando há arquivo,
 * "menu" (o "⋯") quando há arquivo mas ele não pode ser visto, "enviar"
 * quando não há arquivo.
 */
export type AlvoDoFoco = "ver" | "menu" | "enviar";

/** O primeiro alvo que existir na linha, na ordem pedida. */
export function naLinha(
  linha: string,
  ...alvos: readonly AlvoDoFoco[]
): () => HTMLElement | null {
  return () => {
    // Ids de `useId` e UUIDs: só aspas e barra precisam de escape no seletor.
    const elemento = document.querySelector(
      `[data-linha="${linha.replace(/["\\]/g, "\\$&")}"]`,
    );
    if (!elemento) return null;
    for (const alvo of alvos) {
      const botao = elemento.querySelector<HTMLElement>(
        `[data-foco="${alvo}"]`,
      );
      if (botao) return botao;
    }
    return null;
  };
}

/** Onde a pessoa já está interagindo: um menu ou diálogo aberto. */
const INTERACAO_ABERTA = '[role="menu"], [role="dialog"], [role="alertdialog"]';

/**
 * T217 (R5-03) — o foco está num menu ou diálogo AINDA aberto. O que está
 * saindo da tela (`data-state="closed"`, durante a animação de saída) não
 * conta: depois de confirmar a remoção, a janela fecha animando e o foco
 * ficaria preso nela até ela sumir, caindo no corpo da página.
 */
function emInteracaoAberta(elemento: Element): boolean {
  const interacao = elemento.closest(INTERACAO_ABERTA);
  return (
    interacao !== null && interacao.getAttribute("data-state") !== "closed"
  );
}

/**
 * Pede o foco para depois do próximo desenho: os botões novos da linha já
 * existem e o menu ("⋯") já devolveu o foco ao gatilho dele — que pode ter
 * sumido. O pedido vale uma vez, e é descartado se, nesse meio-tempo, a
 * pessoa já abriu um menu ou diálogo (o foco adiado nunca o fecha).
 */
export function useFocoDepois(): (achar: () => HTMLElement | null) => void {
  const pedido = useRef<(() => HTMLElement | null) | null>(null);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (!pedido.current) return undefined;
    const achar = pedido.current;
    const relogio = window.setTimeout(() => {
      if (pedido.current !== achar) return;
      pedido.current = null;
      const ativo = document.activeElement;
      if (ativo instanceof HTMLElement && emInteracaoAberta(ativo)) {
        return;
      }
      achar()?.focus();
    }, 0);
    return () => window.clearTimeout(relogio);
  }, [vez]);
  return useCallback((achar) => {
    pedido.current = achar;
    setVez((v) => v + 1);
  }, []);
}

export function LinhaDoDocumento({
  id,
  nome,
  detalhe,
  estado,
  acoes,
  erro,
  categoria,
  marcador,
  exigencia,
}: {
  readonly id: string;
  readonly nome: string;
  /** T217 — selo ao lado do nome (ex.: a norma que exige o documento). */
  readonly marcador?: ReactNode;
  /** T217 — a coluna da exigência (Obrigatório, Opcional, Se aplicar). */
  readonly exigencia?: ReactNode;
  /** Linha fina abaixo do nome (arquivo escolhido, data, tamanho). */
  readonly detalhe?: ReactNode;
  readonly estado: ReactNode;
  readonly acoes?: ReactNode;
  readonly erro?: string | null;
  /** A categoria da linha (para achar a próxima da mesma categoria). */
  readonly categoria?: string;
}) {
  return (
    <li
      className={
        exigencia === undefined
          ? "documentos__linha"
          : "documentos__linha documentos__linha--com-exigencia"
      }
      data-linha={id}
      {...(categoria ? { "data-categoria": categoria } : {})}
    >
      <div className="documentos__identificacao">
        <span className="documentos__nome-linha">
          <span className="documentos__nome" id={`${id}-nome`}>
            {nome}
          </span>
          {marcador}
        </span>
        {detalhe ? (
          // R3-01 — a dica ocupa o rótulo e o arquivo (não quebra em 4 linhas).
          <span className="documentos__detalhe documentos__detalhe-da-linha">
            {detalhe}
          </span>
        ) : null}
      </div>
      <div className="documentos__estado-celula">{estado}</div>
      <div className="documentos__acoes">{acoes}</div>
      {exigencia === undefined ? null : (
        <div className="documentos__exigencia">{exigencia}</div>
      )}
      {erro ? (
        <p className="documentos__erro" role="alert">
          {erro}
        </p>
      ) : null}
    </li>
  );
}

/**
 * O arquivo na linha: ícone, nome (cortado com reticências, completo no
 * título) e o tamanho, e o selo do estado quando já está no servidor —
 * R3-01: o selo sempre embaixo, no começo da coluna.
 */
export function ArquivoDaLinha({
  nome,
  tamanho,
  estado,
  emTexto = false,
}: {
  readonly nome: string;
  readonly tamanho: string;
  readonly estado?: ReactNode;
  /** T217 (R2-06) — resposta em texto: ícone próprio, não o de arquivo. */
  readonly emTexto?: boolean;
}) {
  return (
    <span className="documentos__arquivo">
      <span
        className="documentos__arquivo-icone"
        aria-hidden="true"
        data-icone={emTexto ? "texto" : "arquivo"}
      >
        {emTexto ? (
          <IconeTextoCurto tamanho={18} />
        ) : (
          <IconePlanilha tamanho={18} />
        )}
      </span>
      <span className="documentos__arquivo-texto">
        <span className="documentos__arquivo-nome" title={nome}>
          {nome}
        </span>
        {/* R5-01 — cortada com reticências, a data fica inteira no título. */}
        <span className="documentos__arquivo-tamanho" title={tamanho}>
          {tamanho}
        </span>
      </span>
      {estado}
    </span>
  );
}

export interface AcaoDoMenu {
  readonly id: string;
  readonly rotulo: string;
  readonly aoEscolher: () => void;
  /** T217 — ação destrutiva (Remover): cor de perigo e ícone. */
  readonly perigo?: boolean;
  readonly icone?: ReactNode;
  /** T217 (R1-09) — separador antes desta ação (outro grupo de ações). */
  readonly separarAntes?: boolean;
}

/** O "⋯" da linha: as ações do arquivo num menu acessível. */
export function MenuDoArquivo({
  nome,
  acoes,
}: {
  readonly nome: string;
  readonly acoes: readonly AcaoDoMenu[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="documentos__botao-icone"
        aria-label={`Mais ações: ${nome}`}
        data-foco="menu"
      >
        <IconeMaisAcoes />
      </DropdownMenuTrigger>
      <DropdownMenuContent aria-label={`Mais ações: ${nome}`}>
        {acoes.flatMap((acao, posicao) => [
          ...(acao.separarAntes && posicao > 0
            ? [<DropdownMenuSeparator key={`${acao.id}-separador`} />]
            : []),
          <DropdownMenuItem
            key={acao.id}
            onSelect={acao.aoEscolher}
            // R2-10 — o ícone no espaço padrão do menu: com ou sem ícone,
            // os rótulos ficam alinhados.
            {...(acao.icone ? { icone: acao.icone } : {})}
            className={
              acao.perigo
                ? "documentos__item documentos__item-perigo"
                : "documentos__item"
            }
          >
            {acao.rotulo}
          </DropdownMenuItem>,
        ])}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * T217 (R1-06, R2-08) — baixa o arquivo-modelo de um tipo próprio, com o nome
 * original que o servidor guardou; a falha vira texto (nunca o conteúdo).
 */
export async function baixarModeloDoTipo(
  tipoId: string,
  aoFalhar: (texto: string) => void,
): Promise<void> {
  try {
    const { blob, nome } = await obterModeloDoTipo(tipoId);
    baixarArquivo(blob, nome, blob.type || "application/octet-stream");
  } catch (erro: unknown) {
    aoFalhar(
      falhaDaAcao(
        erro,
        "Não foi possível baixar o modelo agora. Tente de novo.",
      ).texto,
    );
  }
}

/**
 * T217 (R2-04, R2-09, R4-01) — o botão "Baixar modelo" da linha ainda sem
 * arquivo, ao lado do nome (com arquivo, o modelo fica no "⋯", longe do
 * Baixar do arquivo).
 */
export function BotaoDoModelo({
  item,
  aoFalhar,
}: {
  readonly item: {
    readonly rotulo: string;
    readonly temModelo?: boolean;
    readonly tipoPersonalizadoId: string | null;
  };
  readonly aoFalhar: (texto: string) => void;
}) {
  const tipoId = item.tipoPersonalizadoId;
  if (!item.temModelo || !tipoId) return null;
  return (
    <button
      type="button"
      // R4-01 — fica ao lado do nome (onde fica o selo da norma). R5-04 — a
      // altura do texto (a linha não cresce), o toque de 44 px no CSS e um
      // ícone próprio (não o de Baixar).
      className="documentos__botao-icone documentos__botao-modelo"
      aria-label={`Baixar modelo de ${item.rotulo}`}
      title="Baixar modelo"
      onClick={() => void baixarModeloDoTipo(tipoId, aoFalhar)}
    >
      <IconeModeloDoDocumento tamanho={16} />
    </button>
  );
}

/** T217 — o selo da norma que exige o documento (ex.: "NR-7"). */
export function Norma({ texto }: { readonly texto: string }) {
  return <span className="documentos__norma">{texto}</span>;
}

/** T217 — a exigência do item: "Obrigatório" em selo; os demais em texto. */
export function Exigencia({
  item,
}: {
  readonly item: { readonly exigencia: ExigenciaDocumento };
}) {
  return item.exigencia === "obrigatorio" ? (
    <StatusBadge variant="warning">
      {ROTULO_DA_EXIGENCIA.obrigatorio}
    </StatusBadge>
  ) : (
    <span>{ROTULO_DA_EXIGENCIA[item.exigencia]}</span>
  );
}

/**
 * T217 (R4-06) — o aviso depois de remover, o MESMO na ficha e na edição:
 * cita o documento (tipo, com o lado) e não fala em "ficha".
 */
export function avisoDeRemocao(documento: string): string {
  return `${documento} saiu da lista de documentos.`;
}

/**
 * T217 (R1-10) — a confirmação de remover, a MESMA na ficha e na edição:
 * cita o tipo e o arquivo e diz que nada é apagado (remoção lógica).
 */
export function JanelaDeRemover({
  alvo,
  onCancelar,
  onConfirmar,
}: {
  /** O documento a remover (tipo e nome do arquivo), ou `null` (fechada). */
  readonly alvo: { readonly tipo: string; readonly arquivo: string } | null;
  readonly onCancelar: () => void;
  readonly onConfirmar: () => void;
}) {
  return (
    <Dialog
      aberto={alvo !== null}
      titulo="Remover documento?"
      // R2-15 — confirmação destrutiva: o foco abre em Cancelar.
      destrutiva
      // 4ª revisão — confirmação que pede atenção: papel `alertdialog`.
      papel="alertdialog"
      className="documentos__janela-perigo"
      icone={<IconeRemover tamanho={20} />}
      descricao={
        alvo
          ? `${alvo.tipo} (${alvo.arquivo}) sai da lista de documentos desta pessoa. Nada é apagado: o arquivo fica guardado com segurança.`
          : ""
      }
      onFechar={onCancelar}
      rodape={
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            data-acao-segura
            onClick={onCancelar}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="danger"
            className="documentos__perigo"
            onClick={onConfirmar}
          >
            Remover
          </Button>
        </FormActions>
      }
    >
      {null}
    </Dialog>
  );
}
