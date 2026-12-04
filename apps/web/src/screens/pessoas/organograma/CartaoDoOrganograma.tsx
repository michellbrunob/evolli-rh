import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import type { PessoaDoOrganogramaApi } from "../../../api/organogramaClient";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../../ui";
import { IconeMaisAcoes } from "../../../ui/icones";
import { FotoDoColaborador } from "../FotoDoColaborador";
import {
  corDoDepartamento,
  iniciaisDoNome,
  type NivelDoCartao,
  TAMANHO_DO_CARTAO,
} from "./regrasDoOrganograma";

/** O que o quadro passa a cada cartão. */
export type DadosDoCartao = {
  readonly pessoa: PessoaDoOrganogramaApi;
  readonly nivel: NivelDoCartao;
  readonly temSubordinados: boolean;
  readonly editando: boolean;
  readonly podeEditar: boolean;
  readonly onSelecionarGestor: (pessoa: PessoaDoOrganogramaApi) => void;
  readonly onSeloGestor: (
    pessoa: PessoaDoOrganogramaApi,
    ocultar: boolean,
  ) => void;
};

export type NoDoCartao = Node<DadosDoCartao, "cartao">;

const SELO: Readonly<Record<NivelDoCartao, string | null>> = {
  topo: "Liderança máxima",
  gestor: "Gestor",
  membro: null,
};

/**
 * T230 — o cartão de uma pessoa no organograma: foto (ou iniciais), selo do
 * tipo, nome, cargo e a etiqueta do departamento. Em edição, a bolinha de
 * baixo liga a um subordinado, a de cima recebe o gestor e o duplo clique
 * abre o seletor de gestor. "Mais ações" troca o selo de gestor (de quem tem
 * subordinados, abaixo do topo) e, em edição, abre o seletor pelo teclado.
 */
export function CartaoDoOrganograma({ data }: NodeProps<NoDoCartao>) {
  const { pessoa, nivel, temSubordinados, editando, podeEditar } = data;
  const tamanho = TAMANHO_DO_CARTAO[nivel];
  const cor = corDoDepartamento(pessoa.departamento);
  const selo = SELO[nivel];
  // O selo só existe abaixo do topo: a "Liderança máxima" não se tira.
  const trocaSelo = temSubordinados && nivel !== "topo";
  const mostrarMenu = podeEditar && (editando || trocaSelo);
  return (
    <div
      className={`organograma-cartao organograma-cartao--${nivel}`}
      data-cor={cor}
      style={{ width: tamanho.largura, minHeight: tamanho.altura }}
      onDoubleClick={() => {
        if (editando) data.onSelecionarGestor(pessoa);
      }}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="organograma-cartao__bolinha"
      />
      <FotoDoColaborador
        colaboradorId={pessoa.id}
        foto={pessoa.foto}
        tamanho={96}
        className="organograma-cartao__avatar"
      >
        {iniciaisDoNome(pessoa.nome)}
      </FotoDoColaborador>
      <div className="organograma-cartao__texto">
        {selo ? <span className="organograma-cartao__selo">{selo}</span> : null}
        <span className="organograma-cartao__nome" title={pessoa.nome}>
          {pessoa.nome}
        </span>
        {pessoa.cargo ? (
          <span className="organograma-cartao__cargo" title={pessoa.cargo}>
            {pessoa.cargo}
          </span>
        ) : null}
        {pessoa.departamento ? (
          <span className="organograma-cartao__departamento">
            {pessoa.departamento}
          </span>
        ) : null}
      </div>
      {mostrarMenu ? (
        <div className="organograma-cartao__menu nodrag nopan">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="organograma-cartao__mais"
              aria-label={`Mais ações para ${pessoa.nome}`}
            >
              <IconeMaisAcoes tamanho={18} />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {editando ? (
                <DropdownMenuItem
                  onSelect={() => data.onSelecionarGestor(pessoa)}
                >
                  Selecionar gestor
                </DropdownMenuItem>
              ) : null}
              {trocaSelo && pessoa.ocultarSeloGestor ? (
                <DropdownMenuItem
                  onSelect={() => data.onSeloGestor(pessoa, false)}
                >
                  Marcar como gestor
                </DropdownMenuItem>
              ) : trocaSelo ? (
                <DropdownMenuItem
                  onSelect={() => data.onSeloGestor(pessoa, true)}
                >
                  Remover tag de gestor
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
      <Handle
        type="source"
        position={Position.Bottom}
        className="organograma-cartao__bolinha"
      />
    </div>
  );
}
