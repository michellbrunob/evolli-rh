/**
 * T234 (R-13) — o detalhe do evento, ancorado onde se clicou: tipo e origem,
 * Editar, Duplicar e Excluir (quem pode mudar), data e horário, repetição,
 * participantes, local (link clicável), quem vê, "Criado por" (de outra
 * pessoa), concluir tarefa, as respostas de presença do Mural (com a barra)
 * e Ver no Mural. Quem não pode mudar vê o motivo.
 */
import { useState } from "react";
import type { EventoDoCalendarioApi } from "../../api/calendarioClient";
import { diaPorExtensoComSemana } from "../../format/data";
import { plural } from "../../format/plural";
import { Button } from "../../ui";
import {
  IconeCopiar,
  IconeEditar,
  IconeNovaAba,
  IconeRemover,
} from "../../ui/icones";
import { JanelaAncorada, type OrigemDaJanela } from "./JanelaAncorada";
import {
  horarioDoEvento,
  ROTULO_DE_QUEM_VE,
  ROTULO_DO_TIPO_DE_EVENTO,
} from "./regrasDoCalendario";
import {
  ehLink,
  ehSerie,
  motivoDeSoLeitura,
  podeMudarEvento,
  presencasDoEvento,
} from "./regrasDoEvento";
import { descricaoDaRepeticao } from "./repeticaoDoCalendario";

const PRIORIDADE = { baixa: "baixa", media: "média", alta: "alta" } as const;

export function DetalheDoEvento({
  evento: e,
  origem,
  podeEditar,
  onEditar,
  onDuplicar,
  onExcluir,
  onConcluir,
  onVerNoMural,
  onFechar,
}: {
  readonly evento: EventoDoCalendarioApi;
  readonly origem: OrigemDaJanela;
  readonly podeEditar: boolean;
  readonly onEditar: () => void;
  readonly onDuplicar: () => void;
  readonly onExcluir: () => void;
  readonly onConcluir: (concluida: boolean) => Promise<void>;
  readonly onVerNoMural?: (() => void) | undefined;
  readonly onFechar: () => void;
}) {
  const [concluindo, setConcluindo] = useState(false);
  const pode = podeMudarEvento(e, podeEditar);
  const soLeitura = motivoDeSoLeitura(e, podeEditar);
  const doMural = e.origem === "mural";
  const tarefa = e.tipo === "tarefa";
  const origemTexto = doMural
    ? "Mural do Portal"
    : ROTULO_DE_QUEM_VE[e.visibilidade];
  const presencas = e.presencas ? presencasDoEvento(e.presencas) : null;

  return (
    <JanelaAncorada
      origem={origem}
      titulo={e.titulo}
      onFechar={onFechar}
      className="calendario-detalhe"
    >
      <p className="calendario-detalhe__origem">
        <span
          className={`calendario-detalhe__marca calendario-detalhe__marca--${e.visibilidade}`}
          aria-hidden="true"
        />
        {ROTULO_DO_TIPO_DE_EVENTO[e.tipo]} · {origemTexto}
      </p>

      {pode || podeEditar ? (
        <div className="calendario-detalhe__acoes">
          {pode ? (
            <Button variant="subtle" onClick={onEditar}>
              <IconeEditar tamanho={16} />
              Editar
            </Button>
          ) : null}
          {podeEditar ? (
            <Button variant="subtle" onClick={onDuplicar}>
              <IconeCopiar tamanho={16} />
              Duplicar
            </Button>
          ) : null}
          {pode ? (
            <Button variant="subtle" onClick={onExcluir}>
              <IconeRemover tamanho={16} />
              Excluir
            </Button>
          ) : null}
        </div>
      ) : null}

      <dl className="calendario-detalhe__dados">
        <div>
          <dt>{tarefa ? "Prazo" : "Quando"}</dt>
          <dd>
            {diaPorExtensoComSemana(e.data)}
            {tarefa ? "" : ` · ${horarioDoEvento(e)}`}
          </dd>
        </div>
        {ehSerie(e) ? (
          <div>
            <dt>Repetição</dt>
            <dd>
              {descricaoDaRepeticao(e.recorrencia, e.dataSerie)}
              {e.alteradaSoNesta ? (
                <span className="calendario__suave">
                  {" "}
                  · alterado só nesta data
                </span>
              ) : null}
            </dd>
          </div>
        ) : null}
        {tarefa && e.prioridade ? (
          <div>
            <dt>Prioridade</dt>
            <dd>{PRIORIDADE[e.prioridade]}</dd>
          </div>
        ) : null}
        {e.participantes.length > 0 ? (
          <div>
            <dt>{tarefa ? "Pessoas relacionadas" : "Participantes"}</dt>
            <dd>
              <ul className="calendario-detalhe__pessoas">
                {e.participantes.map((p) => (
                  <li key={`${p.tipo}:${p.id}`}>{p.nome}</li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
        {e.local ? (
          <div>
            <dt>{ehLink(e.local) ? "Link" : "Local"}</dt>
            <dd>
              {ehLink(e.local) ? (
                <a href={e.local} target="_blank" rel="noopener noreferrer">
                  {e.local}
                  <IconeNovaAba tamanho={14} />
                  <span className="calendario-oculto">
                    {" "}
                    (abre em outra aba)
                  </span>
                </a>
              ) : (
                e.local
              )}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Quem vê</dt>
          <dd>{ROTULO_DE_QUEM_VE[e.visibilidade]}</dd>
        </div>
        {!e.ehMeu && e.autor ? (
          <div>
            <dt>Criado por</dt>
            <dd>{e.autor.nome}</dd>
          </div>
        ) : null}
        {e.anotacao ? (
          <div>
            <dt>{doMural ? "Texto" : "Anotação"}</dt>
            <dd className="calendario-detalhe__anotacao">{e.anotacao}</dd>
          </div>
        ) : null}
      </dl>

      {tarefa ? (
        <label className="calendario-campo__marcar calendario-detalhe__concluir">
          <input
            type="checkbox"
            checked={e.concluida}
            disabled={!pode || concluindo}
            onChange={(ev) => {
              setConcluindo(true);
              void onConcluir(ev.target.checked).finally(() =>
                setConcluindo(false),
              );
            }}
          />
          {ehSerie(e) ? "Concluída nesta data" : "Concluída"}
        </label>
      ) : null}

      {presencas ? (
        <section
          className="calendario-detalhe__presencas"
          aria-label="Confirmações de presença"
        >
          <h3>Confirmações de presença</h3>
          {presencas.total > 0 ? (
            <div className="calendario-presencas__barra" aria-hidden="true">
              {presencas.partes.map((p) =>
                p.quantidade > 0 ? (
                  <span
                    key={p.tipo}
                    className={`calendario-presencas__parte calendario-presencas__parte--${p.tipo}`}
                    style={{ flexGrow: p.quantidade }}
                  />
                ) : null,
              )}
            </div>
          ) : null}
          <ul className="calendario-presencas__contagens">
            {presencas.partes.map((p) => (
              <li key={p.tipo}>
                <span
                  className={`calendario-presencas__ponto calendario-presencas__parte--${p.tipo}`}
                  aria-hidden="true"
                />
                {p.rotulo}: {p.quantidade}
              </li>
            ))}
          </ul>
          {presencas.total === 0 ? (
            <p className="calendario__suave">Ninguém respondeu ainda.</p>
          ) : (
            <p className="calendario__suave">
              {plural(presencas.total, "resposta", "respostas")} no Mural.
            </p>
          )}
        </section>
      ) : null}

      {doMural && onVerNoMural ? (
        <Button onClick={onVerNoMural}>Ver no Mural</Button>
      ) : null}

      {soLeitura ? (
        <p className="calendario-detalhe__so-leitura" role="note">
          {soLeitura}
        </p>
      ) : null}
    </JanelaAncorada>
  );
}
