/**
 * T234 (R-07) — a visão Lista: os 30 dias a partir do dia escolhido, numa
 * tabela (Horário · Item · Quem vê · Onde · Pessoas), um bloco por dia com o
 * resumo ("2 eventos · 3 fora · 1 prazo"). Fora, Prazos e Aniversários são
 * grupos que abrem e fecham; DP, datas e feriados abrem o dia; a linha
 * "Agora" marca o momento no dia de hoje e o que já passou fica esmaecido.
 *
 * No celular (até 767 px) é a única visão, compacta: horário e item, sem
 * cabeçalho de colunas, e o bloco de hoje sempre aparece (mesmo vazio).
 */
import { Fragment, useState } from "react";
import type {
  CamadaDoCalendario,
  EventoDoCalendarioApi,
} from "../../api/calendarioClient";
import { EmptyState } from "../../components";
import { diaPorExtensoComSemana } from "../../format/data";
import { plural } from "../../format/plural";
import { Button } from "../../ui";
import { IconeAbrir, IconeMais } from "../../ui/icones";
import {
  blocosDaLista,
  eventoPassado,
  horarioDoEvento,
  posicaoDoAgora,
  ROTULO_DE_QUEM_VE,
  ROTULO_DO_TIPO_DE_EVENTO,
  rotuloDoTipoDeAusencia,
  SEM_DEPARTAMENTO,
  TODAS_AS_CAMADAS,
  type BlocoDaLista,
  type DadosVisiveis,
} from "./regrasDoCalendario";
import type { SecaoDoDia } from "./JanelaDoDia";

export interface VisaoListaProps {
  readonly de: string;
  readonly hoje: string;
  readonly agora: string;
  readonly dados: DadosVisiveis;
  readonly camadas: readonly CamadaDoCalendario[];
  readonly compacta: boolean;
  readonly podeEditar: boolean;
  readonly onAbrirDia: (dia: string, secao?: SecaoDoDia) => void;
  readonly onAbrirEvento: (
    evento: EventoDoCalendarioApi,
    origem: HTMLElement | null,
  ) => void;
  readonly onNovoEvento: (dia: string) => void;
  readonly onLigarTodasAsCamadas: () => void;
}

type GrupoDaLista = "fora" | "prazos" | "aniversarios";

function pessoasDoEvento(e: EventoDoCalendarioApi): string {
  const nomes = e.participantes.map((p) => p.nome);
  if (nomes.length === 0) return "—";
  if (nomes.length <= 2) return nomes.join(", ");
  return `${nomes.slice(0, 2).join(", ")} e mais ${nomes.length - 2}`;
}

export function VisaoLista({
  de,
  hoje,
  agora,
  dados,
  camadas,
  compacta,
  podeEditar,
  onAbrirDia,
  onAbrirEvento,
  onNovoEvento,
  onLigarTodasAsCamadas,
}: VisaoListaProps) {
  const blocos = blocosDaLista(dados, de, hoje, { sempreHoje: compacta });
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  const colunas = compacta ? 2 : 5;

  if (blocos.length === 0) {
    const todasLigadas = camadas.length === TODAS_AS_CAMADAS.length;
    return (
      <EmptyState
        headingLevel={3}
        title="Nada nos próximos 30 dias"
        description={
          todasLigadas
            ? "Nenhum evento, ausência, prazo ou data neste período."
            : "Ligue outras camadas para ver mais itens, ou crie um evento."
        }
        action={
          <div className="calendario__acoes-do-vazio">
            {todasLigadas ? null : (
              <Button onClick={onLigarTodasAsCamadas}>
                Ligar todas as camadas
              </Button>
            )}
            {podeEditar ? (
              <Button variant="primary" onClick={() => onNovoEvento(de)}>
                <IconeMais tamanho={16} />
                Novo evento
              </Button>
            ) : null}
          </div>
        }
      />
    );
  }

  const alternar = (chave: string) =>
    setAbertos((atual) => {
      const novo = new Set(atual);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });

  return (
    <table
      className={`calendario-lista${compacta ? " calendario-lista--compacta" : ""}`}
    >
      <caption className="calendario-oculto">
        Próximos 30 dias, um bloco por dia
      </caption>
      {compacta ? null : (
        <thead>
          <tr>
            <th scope="col">Horário</th>
            <th scope="col">Item</th>
            <th scope="col">Quem vê</th>
            <th scope="col">Onde</th>
            <th scope="col">Pessoas</th>
          </tr>
        </thead>
      )}
      {blocos.map((bloco) => (
        <BlocoDoDia
          key={bloco.dados.dia}
          bloco={bloco}
          hoje={hoje}
          agora={agora}
          colunas={colunas}
          compacta={compacta}
          abertos={abertos}
          onAlternar={alternar}
          onAbrirDia={onAbrirDia}
          onAbrirEvento={onAbrirEvento}
        />
      ))}
    </table>
  );
}

function BlocoDoDia({
  bloco,
  hoje,
  agora,
  colunas,
  compacta,
  abertos,
  onAlternar,
  onAbrirDia,
  onAbrirEvento,
}: {
  readonly bloco: BlocoDaLista;
  readonly hoje: string;
  readonly agora: string;
  readonly colunas: number;
  readonly compacta: boolean;
  readonly abertos: ReadonlySet<string>;
  readonly onAlternar: (chave: string) => void;
  readonly onAbrirDia: (dia: string, secao?: SecaoDoDia) => void;
  readonly onAbrirEvento: (
    evento: EventoDoCalendarioApi,
    origem: HTMLElement | null,
  ) => void;
}) {
  const { dados, ehHoje, passado } = bloco;
  const dia = dados.dia;
  const agoraEm = ehHoje ? posicaoDoAgora(dados.eventos, agora) : -1;
  const linhaDoAgora = (
    <tr className="calendario-lista__agora">
      <td colSpan={colunas}>
        <span className="calendario-agora">
          <span className="calendario-agora__rotulo">Agora · {agora}</span>
        </span>
      </td>
    </tr>
  );

  const grupo = (
    tipo: GrupoDaLista,
    quantidade: number,
    rotulo: string,
    linhas: readonly {
      chave: string;
      horario: string;
      texto: string;
      detalhe: string;
    }[],
  ) => {
    if (quantidade === 0) return null;
    const chave = `${dia}|${tipo}`;
    const aberto = abertos.has(chave);
    return (
      <Fragment key={tipo}>
        <tr
          className={`calendario-lista__grupo calendario-lista__grupo--${tipo}`}
        >
          <td>
            <span className="calendario-lista__marca" aria-hidden="true" />
          </td>
          <td colSpan={colunas - 1}>
            <button
              type="button"
              className="calendario-lista__alternar"
              aria-expanded={aberto}
              onClick={() => onAlternar(chave)}
            >
              <IconeAbrir tamanho={14} />
              {rotulo}
            </button>
          </td>
        </tr>
        {aberto
          ? linhas.map((l) => (
              <tr key={l.chave} className="calendario-lista__pessoa">
                <td className="calendario-lista__horario">{l.horario}</td>
                <td colSpan={colunas - 1}>
                  <span className="calendario-lista__texto">{l.texto}</span>
                  {l.detalhe ? (
                    <span className="calendario__suave"> · {l.detalhe}</span>
                  ) : null}
                </td>
              </tr>
            ))
          : null}
      </Fragment>
    );
  };

  const pessoasFora = new Set(dados.fora.map((f) => f.colaboradorId)).size;

  return (
    <tbody
      className={`calendario-lista__bloco${passado ? " calendario-lista__bloco--passado" : ""}`}
    >
      <tr className="calendario-lista__dia">
        <th scope="rowgroup" colSpan={colunas}>
          <button
            type="button"
            className="calendario-lista__data"
            onClick={() => onAbrirDia(dia)}
          >
            {diaPorExtensoComSemana(dia)}
            {ehHoje ? (
              <span className="calendario-lista__hoje">Hoje</span>
            ) : null}
          </button>
          {dados.feriados.length > 0 ? (
            <span className="calendario-lista__feriado">
              {dados.feriados.map((f) => f.nome).join(" · ")}
            </span>
          ) : null}
          {bloco.resumo ? (
            <span className="calendario-lista__resumo">{bloco.resumo}</span>
          ) : null}
        </th>
      </tr>

      {dados.eventos.map((e, i) => (
        <Fragment key={e.chave}>
          {i === agoraEm ? linhaDoAgora : null}
          <tr
            className={`calendario-lista__evento${
              eventoPassado(e, hoje, agora)
                ? " calendario-lista__evento--passado"
                : ""
            }`}
          >
            <td className="calendario-lista__horario">{horarioDoEvento(e)}</td>
            <td>
              <button
                type="button"
                className={`calendario-lista__item${e.concluida ? " calendario-linha--concluida" : ""}`}
                onClick={(ev) => onAbrirEvento(e, ev.currentTarget)}
              >
                <span className="calendario-lista__marca" aria-hidden="true" />
                <span className="calendario-lista__texto">{e.titulo}</span>
                <span className="calendario__suave">
                  {ROTULO_DO_TIPO_DE_EVENTO[e.tipo]}
                </span>
              </button>
            </td>
            {compacta ? null : (
              <>
                <td>{ROTULO_DE_QUEM_VE[e.visibilidade]}</td>
                <td className="calendario-lista__onde">{e.local ?? "—"}</td>
                <td>{pessoasDoEvento(e)}</td>
              </>
            )}
          </tr>
        </Fragment>
      ))}
      {agoraEm !== -1 && agoraEm === dados.eventos.length ? linhaDoAgora : null}
      {ehHoje && bloco.resumo === "" ? (
        <tr className="calendario-lista__vazio">
          <td colSpan={colunas} className="calendario__suave">
            Nada marcado para hoje.
          </td>
        </tr>
      ) : null}

      {grupo(
        "fora",
        pessoasFora,
        `${pessoasFora} fora`,
        dados.fora.map((f) => ({
          chave: f.ausenciaId,
          horario: "Dia inteiro",
          texto: f.nome,
          detalhe: [
            rotuloDoTipoDeAusencia(f.tipo),
            f.departamento ?? SEM_DEPARTAMENTO,
          ].join(" · "),
        })),
      )}
      {grupo(
        "prazos",
        dados.prazos.length,
        plural(dados.prazos.length, "prazo", "prazos"),
        dados.prazos.map((p) => ({
          chave: p.chave,
          horario: "Dia inteiro",
          texto: p.titulo,
          detalhe: [p.nome, p.departamento].filter(Boolean).join(" · "),
        })),
      )}
      {grupo(
        "aniversarios",
        dados.aniversarios.length,
        plural(dados.aniversarios.length, "aniversário", "aniversários"),
        dados.aniversarios.map((a) => ({
          chave: `${a.tipo}-${a.colaboradorId}`,
          horario: "Dia inteiro",
          texto: a.nome,
          detalhe: [a.detalhe, a.departamento].filter(Boolean).join(" · "),
        })),
      )}

      {dados.dp.map((o) => (
        <tr
          key={o.id}
          className="calendario-lista__grupo calendario-lista__grupo--dp"
        >
          <td className="calendario-lista__horario">Dia inteiro</td>
          <td colSpan={colunas - 1}>
            <button
              type="button"
              className="calendario-lista__item"
              onClick={() => onAbrirDia(dia, "dp")}
            >
              <span className="calendario-lista__marca" aria-hidden="true" />
              <span className="calendario-lista__texto">{o.titulo}</span>
              {compacta ? null : (
                <span className="calendario__suave">{o.descricao}</span>
              )}
            </button>
          </td>
        </tr>
      ))}
      {dados.datas.map((d) => (
        <tr
          key={d.id}
          className="calendario-lista__grupo calendario-lista__grupo--datas"
        >
          <td className="calendario-lista__horario">Dia inteiro</td>
          <td colSpan={colunas - 1}>
            <button
              type="button"
              className="calendario-lista__item"
              onClick={() => onAbrirDia(dia, "datas")}
            >
              <span className="calendario-lista__marca" aria-hidden="true" />
              <span className="calendario-lista__texto">{d.titulo}</span>
            </button>
          </td>
        </tr>
      ))}
    </tbody>
  );
}
