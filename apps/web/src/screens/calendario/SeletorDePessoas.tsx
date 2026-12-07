/**
 * T234 (R-10) — Participantes (Equipe de RH e colaboradores ativos) ou, na
 * tarefa, Pessoas relacionadas (só colaboradores): fichas removíveis e uma
 * busca sem acento sobre a lista de `GET /calendario/pessoas`, até 50.
 */
import { useEffect, useId, useState } from "react";
import type { PessoaDoSeletorApi } from "../../api/calendarioClient";
import { plural } from "../../format/plural";
import { IconeFechar } from "../../ui/icones";
import { ErroDoCampo } from "./CamposDoEvento";
import {
  chaveDaPessoa,
  filtrarPessoas,
  LIMITES_DO_EVENTO,
  type PessoaEscolhida,
} from "./regrasDoEvento";

/** Quantas sugestões aparecem por vez. */
const SUGESTOES = 8;

export function SeletorDePessoas({
  rotulo,
  pessoas,
  carregando,
  falhou,
  escolhidas,
  soColaboradores,
  onMudar,
  erro,
}: {
  readonly rotulo: string;
  readonly pessoas: readonly PessoaDoSeletorApi[];
  readonly carregando: boolean;
  readonly falhou: boolean;
  readonly escolhidas: readonly PessoaEscolhida[];
  readonly soColaboradores: boolean;
  readonly onMudar: (pessoas: readonly PessoaEscolhida[]) => void;
  readonly erro: string | undefined;
}) {
  const id = useId();
  const [termo, setTermo] = useState("");
  const [aberta, setAberta] = useState(false);
  const [ativa, setAtiva] = useState(0);
  const cheio = escolhidas.length >= LIMITES_DO_EVENTO.participantes;
  const sugestoes = filtrarPessoas(pessoas, termo, {
    soColaboradores,
    escolhidos: escolhidas.map(chaveDaPessoa),
  }).slice(0, SUGESTOES);
  useEffect(() => setAtiva(0), [termo]);

  const escolher = (p: PessoaDoSeletorApi) => {
    if (cheio) return;
    onMudar([...escolhidas, { tipo: p.tipo, id: p.id, nome: p.nome }]);
    setTermo("");
  };
  const idLista = `${id}-lista`;
  const idContagem = `${id}-contagem`;
  const mostrar = aberta && !cheio && sugestoes.length > 0;

  return (
    <div className="calendario-campo calendario-pessoas">
      <label htmlFor={`${id}-busca`} className="calendario-campo__rotulo">
        {rotulo}
      </label>
      {escolhidas.length > 0 ? (
        <ul
          className="calendario-pessoas__fichas"
          aria-label={`${rotulo} escolhidas`}
        >
          {escolhidas.map((p) => (
            <li key={chaveDaPessoa(p)}>
              <button
                type="button"
                className="calendario-ficha"
                aria-label={`Remover ${p.nome}`}
                onClick={() =>
                  onMudar(
                    escolhidas.filter(
                      (x) => chaveDaPessoa(x) !== chaveDaPessoa(p),
                    ),
                  )
                }
              >
                {p.nome}
                <IconeFechar tamanho={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="calendario-pessoas__busca">
        <input
          id={`${id}-busca`}
          type="search"
          role="combobox"
          autoComplete="off"
          aria-expanded={mostrar}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-describedby={idContagem}
          {...(mostrar
            ? { "aria-activedescendant": `${id}-opcao-${ativa}` }
            : {})}
          placeholder={
            soColaboradores
              ? "Buscar colaborador"
              : "Buscar na equipe ou entre os colaboradores"
          }
          disabled={cheio}
          value={termo}
          onChange={(e) => {
            setTermo(e.target.value);
            setAberta(true);
          }}
          onFocus={() => setAberta(true)}
          onBlur={() => setAberta(false)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setAberta(true);
              setAtiva((a) => Math.min(a + 1, sugestoes.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setAtiva((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && mostrar) {
              e.preventDefault();
              const p = sugestoes[ativa];
              if (p) escolher(p);
            } else if (e.key === "Escape" && mostrar) {
              e.preventDefault();
              e.stopPropagation();
              setAberta(false);
            }
          }}
        />
        {mostrar ? (
          <ul id={idLista} role="listbox" className="calendario-pessoas__lista">
            {sugestoes.map((p, i) => (
              <li
                key={chaveDaPessoa(p)}
                id={`${id}-opcao-${i}`}
                role="option"
                aria-selected={i === ativa}
                className="calendario-pessoas__opcao"
                // Escolhe antes do blur fechar a lista.
                onMouseDown={(e) => {
                  e.preventDefault();
                  escolher(p);
                }}
              >
                <span>{p.nome}</span>
                <span className="calendario__suave">
                  {p.tipo === "usuario" ? "Equipe de RH" : "Colaborador"}
                  {p.detalhe ? ` · ${p.detalhe}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p id={idContagem} className="calendario__suave">
        {carregando
          ? "Carregando as pessoas…"
          : falhou
            ? "Não foi possível carregar a lista de pessoas."
            : `${plural(escolhidas.length, "pessoa escolhida", "pessoas escolhidas")} de até ${LIMITES_DO_EVENTO.participantes}.`}
      </p>
      {erro ? <ErroDoCampo id={`${id}-erro`} mensagem={erro} /> : null}
    </div>
  );
}
