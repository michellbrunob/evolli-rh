/**
 * T247 (AJ-08) — lápis e lixeira do seletor de referência na Nova admissão,
 * como na referência: renomear (só o nome) ou inativar um departamento, uma
 * unidade ou um centro de custo da empresa ativa. Só o RH chega aqui.
 *
 * Inativar não apaga: a referência sai das listas e pode ser reativada na
 * Estrutura organizacional. O servidor recusa (409, sem detalhe de propósito)
 * quando ainda há áreas, equipes ou colaboradores ligados a ela.
 */
import { useEffect, useRef, useState } from "react";
import { Button, FormActions, FormField, Modal } from "../../components";
import {
  atualizarArea,
  atualizarCentroCusto,
  atualizarDepartamento,
  atualizarUnidade,
  inativarArea,
  inativarCentroCusto,
  inativarDepartamento,
  inativarUnidade,
} from "../../api/organizacaoClient";
import {
  falhaPorSessaoExpirada,
  falhaPorTokenDesatualizado,
} from "../../api/csrfClient";
import { useEdicaoEmAndamento } from "../../app/edicoesPendentes";
import type { ReferenciaEscolhida } from "./SeletorDeReferencia";

export type TipoReferenciaGerida =
  "departamento" | "unidade" | "centroCusto" | "area";

export interface PedidoDeGestao {
  readonly tipo: TipoReferenciaGerida;
  readonly acao: "editar" | "inativar";
  readonly referencia: ReferenciaEscolhida;
}

const NOME_MAXIMO = 160;
const ID_FORM = "gestao-referencia-form";
const ID_NOME = "gestao-referencia-nome";

const TIPOS: Record<
  TipoReferenciaGerida,
  {
    readonly singular: string;
    readonly feminino: boolean;
    readonly renomear: (id: string, nome: string) => Promise<unknown>;
    readonly inativar: (id: string) => Promise<unknown>;
  }
> = {
  departamento: {
    singular: "departamento",
    feminino: false,
    renomear: (id, nome) => atualizarDepartamento(id, { nome }),
    inativar: (id) => inativarDepartamento(id),
  },
  unidade: {
    singular: "unidade",
    feminino: true,
    renomear: (id, nome) => atualizarUnidade(id, { nome }),
    inativar: (id) => inativarUnidade(id),
  },
  area: {
    singular: "área",
    feminino: true,
    renomear: (id, nome) => atualizarArea(id, { nome }),
    inativar: (id) => inativarArea(id),
  },
  centroCusto: {
    singular: "centro de custo",
    feminino: false,
    renomear: (id, nome) => atualizarCentroCusto(id, { nome }),
    inativar: (id) => inativarCentroCusto(id),
  },
};

function statusDe(erro: unknown): number | null {
  return typeof erro === "object" &&
    erro !== null &&
    typeof (erro as { status?: unknown }).status === "number"
    ? (erro as { status: number }).status
    : null;
}

/** A recusa em português; nada muda quando o servidor recusa. */
export function mensagemDaGestao(
  erro: unknown,
  pedido: PedidoDeGestao,
): string {
  if (falhaPorTokenDesatualizado(erro)) {
    return "Esta página ficou desatualizada. Tente de novo.";
  }
  if (falhaPorSessaoExpirada(erro)) {
    return "Sua sessão expirou. Entre de novo para continuar; os dados digitados foram mantidos nesta página.";
  }
  const { singular, feminino } = TIPOS[pedido.tipo];
  const status = statusDe(erro);
  if (status === null || status >= 500) {
    return pedido.acao === "editar"
      ? "Não foi possível confirmar se o nome foi alterado. Confira a lista antes de tentar de novo."
      : "Não foi possível confirmar se a inativação foi feita. Confira a lista antes de tentar de novo.";
  }
  if (status === 409) {
    if (pedido.acao === "editar") {
      return `Já existe ${feminino ? "uma" : "um"} ${singular} com este nome. Use outro nome.`;
    }
    return `Não foi possível inativar: ainda há colaboradores, áreas ou equipes ligados a ${feminino ? "esta" : "este"} ${singular}. Nada mudou.`;
  }
  if (status === 403) {
    return `Você não tem permissão para alterar ${feminino ? "esta" : "este"} ${singular}.`;
  }
  if (status === 404) {
    return `${feminino ? "Esta" : "Este"} ${singular} não existe mais na empresa ativa. Feche e confira a lista.`;
  }
  return pedido.acao === "editar"
    ? "O servidor recusou o nome. Revise e tente de novo."
    : "O servidor recusou a inativação. Nada mudou.";
}

export interface ModalGestaoReferenciaProps {
  readonly pedido: PedidoDeGestao | null;
  readonly onFechar: () => void;
  /** O servidor confirmou o novo nome. */
  readonly onEditada: (
    tipo: TipoReferenciaGerida,
    referencia: ReferenciaEscolhida,
  ) => void;
  /** O servidor confirmou a inativação. */
  readonly onInativada: (
    tipo: TipoReferenciaGerida,
    referencia: ReferenciaEscolhida,
  ) => void;
}

export function ModalGestaoReferencia({
  pedido,
  onFechar,
  onEditada,
  onInativada,
}: ModalGestaoReferenciaProps) {
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [erroDoNome, setErroDoNome] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);

  const editando = pedido?.acao === "editar";
  useEdicaoEmAndamento("Renomear referência", {
    pendente: editando && nome.trim() !== pedido.referencia.nome,
    salvando: pedido !== null && enviando,
  });

  useEffect(() => {
    setNome(pedido?.acao === "editar" ? pedido.referencia.nome : "");
    setErro(null);
    setErroDoNome(null);
    if (pedido?.acao === "editar") {
      document.getElementById(ID_NOME)?.focus();
    }
  }, [pedido]);

  function fechar() {
    if (enviandoRef.current) return;
    onFechar();
  }

  async function confirmar(evento?: React.FormEvent) {
    evento?.preventDefault();
    if (!pedido || enviandoRef.current) return;
    const definicao = TIPOS[pedido.tipo];
    const nomeLimpo = nome.trim().replace(/\s+/g, " ");
    if (pedido.acao === "editar") {
      if (!nomeLimpo) {
        setErroDoNome("Nome é obrigatório.");
        document.getElementById(ID_NOME)?.focus();
        return;
      }
      if (nomeLimpo === pedido.referencia.nome) {
        onFechar();
        return;
      }
    }
    enviandoRef.current = true;
    setEnviando(true);
    setErro(null);
    setErroDoNome(null);
    try {
      if (pedido.acao === "editar") {
        await definicao.renomear(pedido.referencia.id, nomeLimpo);
        onEditada(pedido.tipo, { ...pedido.referencia, nome: nomeLimpo });
      } else {
        await definicao.inativar(pedido.referencia.id);
        onInativada(pedido.tipo, pedido.referencia);
      }
    } catch (falha: unknown) {
      const mensagem = mensagemDaGestao(falha, pedido);
      if (pedido.acao === "editar" && statusDe(falha) === 409) {
        setErroDoNome(mensagem);
        document.getElementById(ID_NOME)?.focus();
      } else {
        setErro(mensagem);
      }
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  }

  const definicao = pedido ? TIPOS[pedido.tipo] : null;
  const titulo = !pedido
    ? ""
    : pedido.acao === "editar"
      ? `Renomear ${definicao!.singular}`
      : `Inativar ${definicao!.singular}?`;

  return (
    <Modal
      aberto={pedido !== null}
      titulo={titulo}
      descricao={
        !pedido
          ? ""
          : pedido.acao === "editar"
            ? "O novo nome vale para todos os colaboradores ligados a ele. A admissão em edição continua como está."
            : `«${pedido.referencia.nome}» sai das listas e pode ser reativad${definicao!.feminino ? "a" : "o"} na Estrutura organizacional. Nada é apagado.`
      }
      onFechar={fechar}
      bloqueado={enviando}
      rodape={
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            onClick={fechar}
            disabled={enviando}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form={ID_FORM}
            variant="primary"
            aria-disabled={enviando}
            aria-busy={enviando}
          >
            {pedido?.acao === "inativar"
              ? enviando
                ? "Inativando…"
                : "Inativar"
              : enviando
                ? "Salvando…"
                : "Salvar"}
          </Button>
        </FormActions>
      }
    >
      <form
        id={ID_FORM}
        className="nova-admissao__referencia-form"
        noValidate
        onSubmit={(e) => void confirmar(e)}
      >
        {editando ? (
          <FormField
            id={ID_NOME}
            label="Nome"
            required
            help="Até 160 caracteres."
            {...(erroDoNome ? { error: erroDoNome } : {})}
          >
            {(control) => (
              <input
                type="text"
                maxLength={NOME_MAXIMO}
                autoComplete="off"
                value={nome}
                onChange={(e) => {
                  setNome(e.target.value);
                  setErroDoNome(null);
                }}
                {...control}
              />
            )}
          </FormField>
        ) : null}
        {erro ? (
          <p className="nova-admissao__erro-geral" role="alert">
            {erro}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
