import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PessoaDoOrganogramaApi } from "../../../api/organogramaClient";
import { FormActions } from "../../../components";
import { Button, Dialog, Input } from "../../../ui";
import { FotoDoColaborador } from "../FotoDoColaborador";
import {
  correspondeABusca,
  iniciaisDoNome,
  subordinadosDe,
} from "./regrasDoOrganograma";

/** O valor da opção "Sem gestor" no grupo de opções. */
const SEM_GESTOR = "";

/**
 * T230 — "Selecionar gestor para: Nome": busca por nome ou cargo, a opção
 * "Sem gestor" (topo da hierarquia) e as pessoas do organograma, menos a
 * própria e os subordinados dela (diretos e indiretos), que fechariam um
 * ciclo. Salvar só grava quando a escolha mudou.
 */
export function SeletorDeGestor({
  pessoa,
  pessoas,
  salvando,
  onSalvar,
  onFechar,
}: {
  /** `null` = fechado. */
  readonly pessoa: PessoaDoOrganogramaApi | null;
  readonly pessoas: readonly PessoaDoOrganogramaApi[];
  readonly salvando: boolean;
  readonly onSalvar: (gestorId: string | null) => void;
  readonly onFechar: () => void;
}) {
  const prefixo = useId();
  const buscaRef = useRef<HTMLInputElement | null>(null);
  const [busca, setBusca] = useState("");
  const [escolha, setEscolha] = useState(SEM_GESTOR);

  useEffect(() => {
    setBusca("");
    setEscolha(pessoa?.gestorId ?? SEM_GESTOR);
  }, [pessoa]);

  const { candidatos, temSubordinados } = useMemo(() => {
    if (!pessoa) return { candidatos: [], temSubordinados: false };
    const fora = subordinadosDe(pessoas, pessoa.id);
    return {
      candidatos: pessoas.filter(
        (p) =>
          p.id !== pessoa.id && !fora.has(p.id) && correspondeABusca(p, busca),
      ),
      temSubordinados: fora.size > 0,
    };
  }, [pessoa, pessoas, busca]);

  const atual = pessoa?.gestorId ?? SEM_GESTOR;
  const mudou = escolha !== atual;

  return (
    <Dialog
      aberto={pessoa !== null}
      titulo={
        pessoa ? `Selecionar gestor para: ${pessoa.nome}` : "Selecionar gestor"
      }
      bloqueado={salvando}
      focoInicialRef={buscaRef}
      onFechar={onFechar}
      className="organograma-seletor"
      rodape={
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            onClick={onFechar}
            disabled={salvando}
            data-acao-segura
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!mudou || salvando}
            onClick={() => onSalvar(escolha === SEM_GESTOR ? null : escolha)}
          >
            {salvando ? "Salvando..." : "Salvar"}
          </Button>
        </FormActions>
      }
    >
      <label
        className="organograma-seletor__rotulo"
        htmlFor={`${prefixo}-busca`}
      >
        Buscar
      </label>
      <Input
        ref={buscaRef}
        id={`${prefixo}-busca`}
        type="search"
        value={busca}
        placeholder="Buscar por nome ou cargo..."
        autoComplete="off"
        onChange={(e) => setBusca(e.target.value)}
      />
      {temSubordinados ? (
        <p className="organograma-seletor__aviso">
          Subordinados diretos e indiretos não aparecem na lista.
        </p>
      ) : null}
      <div
        className="organograma-seletor__lista"
        role="radiogroup"
        aria-label="Gestor direto"
      >
        <label className="organograma-seletor__opcao">
          <input
            type="radio"
            name={`${prefixo}-gestor`}
            value={SEM_GESTOR}
            checked={escolha === SEM_GESTOR}
            onChange={() => setEscolha(SEM_GESTOR)}
          />
          <span className="organograma-seletor__opcao-texto">
            <span className="organograma-seletor__opcao-nome">Sem gestor</span>
            <span className="organograma-seletor__opcao-detalhe">
              Nível mais alto da hierarquia
            </span>
          </span>
        </label>
        {candidatos.map((c) => (
          <label key={c.id} className="organograma-seletor__opcao">
            <input
              type="radio"
              name={`${prefixo}-gestor`}
              value={c.id}
              checked={escolha === c.id}
              onChange={() => setEscolha(c.id)}
            />
            <FotoDoColaborador
              colaboradorId={c.id}
              foto={c.foto}
              tamanho={96}
              className="organograma-seletor__avatar"
            >
              {iniciaisDoNome(c.nome)}
            </FotoDoColaborador>
            <span className="organograma-seletor__opcao-texto">
              <span className="organograma-seletor__opcao-nome">{c.nome}</span>
              {c.cargo ? (
                <span className="organograma-seletor__opcao-detalhe">
                  {c.cargo}
                </span>
              ) : null}
            </span>
          </label>
        ))}
        {candidatos.length === 0 ? (
          <p className="organograma-seletor__vazio">
            Nenhum colaborador encontrado
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
