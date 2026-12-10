/**
 * T234 (R-09) — a janela do Dia (painel lateral): a data (e "Hoje"), os
 * feriados, três números (Eventos · Fora "de N" · Prazos e DP) e as seções
 * Agenda (com a linha "Agora" e "Novo evento"), Quem está fora (por
 * departamento, com barra e "Acima do limite"), Prazos, Aniversários e tempo
 * de casa, Obrigações do DP (cada uma abre a explicação) e Datas. Rodapé:
 * Ver na Lista e Novo evento neste dia.
 *
 * "Ver as N pessoas" troca, na mesma janela (altura estável), para a subtela
 * Fora: busca por pessoa ou departamento, fichas por tipo com a contagem,
 * grupos por departamento (20 por vez, "Mostrar mais") e Exportar lista
 * (CSV com BOM, separado por ponto e vírgula).
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type {
  DepartamentoDoQuadroApi,
  EventoDoCalendarioApi,
  GrupoDaAusencia,
  SituacaoDoPrazo,
} from "../../api/calendarioClient";
import { StatusBadge, type StatusVariant } from "../../components";
import { diaPorExtensoComSemana, formatarDiaCivil } from "../../format/data";
import { plural } from "../../format/plural";
import { Button, Sheet } from "../../ui";
import {
  IconeBaixarArquivo,
  IconeBuscar,
  IconeMais,
  IconeVoltar,
} from "../../ui/icones";
import {
  MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
  registrarExportacao,
} from "../../api/exportacoesClient";
import { baixarArquivo } from "../dashboard/exportacao";
import { iniciaisDe } from "../pessoas/iniciais";
import {
  contagemPorGrupo,
  csvDoFora,
  eventoPassado,
  filtrarFora,
  GRUPOS_DE_AUSENCIA,
  gruposDeFora,
  horarioDoEvento,
  nomeDoCsvDoFora,
  PESSOAS_POR_VEZ,
  pessoasForaNoDia,
  posicaoDoAgora,
  ROTULO_DE_QUEM_VE,
  ROTULO_DO_GRUPO,
  ROTULO_DO_TIPO_DE_EVENTO,
  rotuloDoTipoDeAusencia,
  type DadosDoDia,
} from "./regrasDoCalendario";

export type SecaoDoDia =
  "agenda" | "fora" | "prazos" | "aniversarios" | "dp" | "datas";

export interface JanelaDoDiaProps {
  /** `null`: fechada. */
  readonly dia: DadosDoDia | null;
  readonly secao: SecaoDoDia | null;
  readonly hoje: string;
  /** `HH:MM` de agora (a linha "Agora" e o que já passou). */
  readonly agora: string;
  readonly departamentos: readonly DepartamentoDoQuadroApi[];
  /** Ativos considerados no "Fora de N" (respeita o filtro). */
  readonly ativos: number;
  readonly limitePct: number;
  readonly podeEditar: boolean;
  readonly onFechar: () => void;
  readonly onAbrirEvento: (
    evento: EventoDoCalendarioApi,
    origem: HTMLElement | null,
  ) => void;
  readonly onNovoEvento: (dia: string) => void;
  readonly onVerNaLista: (dia: string) => void;
  /** T242 (R-227) — a exportação não pôde ser registrada: nada saiu. */
  readonly onFalhaAoExportar: (mensagem: string) => void;
}

const SITUACAO_DO_PRAZO: Readonly<
  Record<
    SituacaoDoPrazo,
    { readonly rotulo: string; readonly variante: StatusVariant }
  >
> = {
  aberta: { rotulo: "Aberto", variante: "info" },
  vencida: { rotulo: "Vencido", variante: "danger" },
  adiada: { rotulo: "Adiado", variante: "warning" },
  resolvida: { rotulo: "Resolvido", variante: "success" },
};

export function JanelaDoDia(props: JanelaDoDiaProps) {
  const { dia, onFechar } = props;

  /** T242 (R-227) — registra na trilha antes de o CSV sair. */
  async function exportarFora(d: DadosDoDia) {
    try {
      await registrarExportacao("calendario");
    } catch {
      props.onFalhaAoExportar(MENSAGEM_EXPORTACAO_NAO_REGISTRADA);
      return;
    }
    baixarArquivo(csvDoFora(d.fora), nomeDoCsvDoFora(d.dia));
  }
  const [subtela, setSubtela] = useState<"dia" | "fora">("dia");
  // Cada dia aberto começa no resumo (a camada pedida fica à vista).
  const diaAberto = dia?.dia ?? null;
  useEffect(() => {
    setSubtela("dia");
  }, [diaAberto]);

  const titulo =
    dia === null
      ? "Dia"
      : subtela === "fora"
        ? `Quem está fora · ${diaPorExtensoComSemana(dia.dia)}`
        : diaPorExtensoComSemana(dia.dia);
  const subtitulo =
    dia === null
      ? undefined
      : [
          dia.dia === props.hoje ? "Hoje" : null,
          ...dia.feriados.map((f) => f.nome),
        ]
          .filter(Boolean)
          .join(" · ") || undefined;

  return (
    <Sheet
      aberto={dia !== null}
      titulo={titulo}
      {...(subtitulo ? { subtitulo } : {})}
      onFechar={onFechar}
      className="calendario-janela-do-dia"
      rodape={
        dia === null ? undefined : subtela === "fora" ? (
          <Button onClick={() => void exportarFora(dia)}>
            <IconeBaixarArquivo tamanho={16} />
            Exportar lista
          </Button>
        ) : (
          <>
            <Button onClick={() => props.onVerNaLista(dia.dia)}>
              Ver na Lista
            </Button>
            {props.podeEditar ? (
              <Button
                variant="primary"
                onClick={() => props.onNovoEvento(dia.dia)}
              >
                <IconeMais tamanho={16} />
                Novo evento neste dia
              </Button>
            ) : null}
          </>
        )
      }
    >
      {dia === null ? null : subtela === "fora" ? (
        <SubtelaFora
          dia={dia}
          departamentos={props.departamentos}
          limitePct={props.limitePct}
          onVoltar={() => setSubtela("dia")}
        />
      ) : (
        <ResumoDoDia
          {...props}
          dia={dia}
          onVerFora={() => setSubtela("fora")}
        />
      )}
    </Sheet>
  );
}

function ResumoDoDia({
  dia,
  secao,
  hoje,
  agora,
  departamentos,
  ativos,
  limitePct,
  podeEditar,
  onAbrirEvento,
  onNovoEvento,
  onVerFora,
}: JanelaDoDiaProps & {
  readonly dia: DadosDoDia;
  readonly onVerFora: () => void;
}) {
  const id = useId();
  const raizRef = useRef<HTMLDivElement | null>(null);
  const fora = pessoasForaNoDia(dia);
  const grupos = useMemo(
    () => gruposDeFora(dia.fora, departamentos, limitePct),
    [dia.fora, departamentos, limitePct],
  );
  const [dpAberta, setDpAberta] = useState<string | null>(null);

  // A camada que abriu o dia: a seção dela fica à vista.
  useEffect(() => {
    if (!secao) return;
    raizRef.current
      ?.querySelector(`[data-secao="${secao}"]`)
      ?.scrollIntoView({ block: "start" });
  }, [secao, dia.dia]);

  const ehHoje = dia.dia === hoje;
  const agoraEm = ehHoje ? posicaoDoAgora(dia.eventos, agora) : -1;

  return (
    <div className="calendario-dia" ref={raizRef}>
      <dl className="calendario-dia__numeros">
        <div>
          <dt>Eventos</dt>
          <dd>{dia.eventos.length}</dd>
        </div>
        <div>
          <dt>Fora</dt>
          <dd>
            {fora}
            <span className="calendario__suave"> de {ativos}</span>
          </dd>
        </div>
        <div>
          <dt>Prazos e DP</dt>
          <dd>{dia.prazos.length + dia.dp.length}</dd>
        </div>
      </dl>

      <section
        className="calendario-dia__secao"
        data-secao="agenda"
        aria-labelledby={`${id}-agenda`}
      >
        <div className="calendario-dia__secao-topo">
          <h3 id={`${id}-agenda`}>Agenda</h3>
          {podeEditar ? (
            <Button variant="subtle" onClick={() => onNovoEvento(dia.dia)}>
              <IconeMais tamanho={16} />
              Novo evento
            </Button>
          ) : null}
        </div>
        {dia.eventos.length === 0 ? (
          <p className="calendario__suave">Nenhum evento neste dia.</p>
        ) : (
          <ul className="calendario-dia__lista">
            {dia.eventos.map((e, i) => (
              <li key={e.chave}>
                {i === agoraEm ? <LinhaDoAgora agora={agora} /> : null}
                <button
                  type="button"
                  className={`calendario-dia__evento${
                    eventoPassado(e, hoje, agora)
                      ? " calendario-dia__evento--passado"
                      : ""
                  }${e.concluida ? " calendario-linha--concluida" : ""}`}
                  onClick={(ev) => onAbrirEvento(e, ev.currentTarget)}
                >
                  <span className="calendario-dia__hora">
                    {horarioDoEvento(e)}
                  </span>
                  <span className="calendario-dia__evento-textos">
                    <span className="calendario-dia__evento-titulo">
                      {e.titulo}
                    </span>
                    <span className="calendario__suave">
                      {[
                        ROTULO_DO_TIPO_DE_EVENTO[e.tipo],
                        ROTULO_DE_QUEM_VE[e.visibilidade],
                        e.local,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </button>
              </li>
            ))}
            {agoraEm === dia.eventos.length ? (
              <li>
                <LinhaDoAgora agora={agora} />
              </li>
            ) : null}
          </ul>
        )}
      </section>

      {dia.fora.length > 0 ? (
        <section
          className="calendario-dia__secao"
          data-secao="fora"
          aria-labelledby={`${id}-fora`}
        >
          <div className="calendario-dia__secao-topo">
            <h3 id={`${id}-fora`}>Quem está fora</h3>
            <Button variant="subtle" onClick={onVerFora}>
              {`Ver ${fora === 1 ? "a pessoa" : `as ${fora} pessoas`}`}
            </Button>
          </div>
          <ul className="calendario-dia__departamentos">
            {grupos.map((g) => (
              <li key={g.departamento} className="calendario-dia__departamento">
                <div className="calendario-dia__departamento-topo">
                  <span className="calendario-dia__departamento-nome">
                    {g.departamento}
                  </span>
                  <span className="calendario__suave">
                    {g.ativos === null
                      ? plural(g.quantidade, "pessoa", "pessoas")
                      : `${g.quantidade} de ${g.ativos}`}
                  </span>
                  {g.acima ? (
                    <StatusBadge variant="danger">Acima do limite</StatusBadge>
                  ) : null}
                </div>
                {g.ativos !== null && g.ativos > 0 ? (
                  <span
                    className={`calendario-dia__barra${g.acima ? " calendario-dia__barra--acima" : ""}`}
                    aria-hidden="true"
                  >
                    <span
                      style={{
                        width: `${Math.min(100, (g.quantidade * 100) / g.ativos)}%`,
                      }}
                    />
                  </span>
                ) : null}
                <p className="calendario-dia__nomes">
                  {g.pessoas
                    .slice(0, 3)
                    .map((p) => p.nome)
                    .join(", ")}
                  {g.pessoas.length > 3
                    ? ` e mais ${g.pessoas.length - 3}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {dia.prazos.length > 0 ? (
        <section
          className="calendario-dia__secao"
          data-secao="prazos"
          aria-labelledby={`${id}-prazos`}
        >
          <h3 id={`${id}-prazos`}>Prazos</h3>
          <ul className="calendario-dia__lista">
            {dia.prazos.map((p) => (
              <li
                key={p.chave}
                className="calendario-dia__item calendario-dia__item--prazos"
              >
                <span className="calendario-dia__item-textos">
                  <span className="calendario-dia__item-titulo">
                    {p.titulo}
                  </span>
                  <span className="calendario__suave">
                    {[p.nome, p.departamento].filter(Boolean).join(" · ") ||
                      p.descricao}
                  </span>
                </span>
                <StatusBadge variant={SITUACAO_DO_PRAZO[p.situacao].variante}>
                  {p.situacao === "adiada" && p.adiadoPara
                    ? `Adiado para ${formatarDiaCivil(p.adiadoPara)}`
                    : SITUACAO_DO_PRAZO[p.situacao].rotulo}
                </StatusBadge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {dia.aniversarios.length > 0 ? (
        <section
          className="calendario-dia__secao"
          data-secao="aniversarios"
          aria-labelledby={`${id}-aniversarios`}
        >
          <h3 id={`${id}-aniversarios`}>Aniversários e tempo de casa</h3>
          <ul className="calendario-dia__lista">
            {dia.aniversarios.map((a) => (
              <li
                key={`${a.tipo}-${a.colaboradorId}`}
                className="calendario-dia__item calendario-dia__item--aniversarios"
              >
                <span className="calendario-avatar" aria-hidden="true">
                  {iniciaisDe(a.nome)}
                </span>
                <span className="calendario-dia__item-textos">
                  <span className="calendario-dia__item-titulo">{a.nome}</span>
                  <span className="calendario__suave">
                    {[a.detalhe, a.departamento].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {dia.dp.length > 0 ? (
        <section
          className="calendario-dia__secao"
          data-secao="dp"
          aria-labelledby={`${id}-dp`}
        >
          <h3 id={`${id}-dp`}>Obrigações do DP</h3>
          <ul className="calendario-dia__lista">
            {dia.dp.map((o) => {
              const aberta = dpAberta === o.id;
              return (
                <li
                  key={o.id}
                  className="calendario-dia__item calendario-dia__item--dp"
                >
                  <button
                    type="button"
                    className="calendario-dia__explicar"
                    aria-expanded={aberta}
                    aria-controls={`${id}-dp-${o.id}`}
                    onClick={() => setDpAberta(aberta ? null : o.id)}
                  >
                    <span className="calendario-dia__item-titulo">
                      {o.titulo}
                    </span>
                    <span className="calendario__suave">{o.descricao}</span>
                  </button>
                  <div
                    id={`${id}-dp-${o.id}`}
                    hidden={!aberta}
                    className="calendario-dia__explicacao"
                  >
                    {o.detalhes.map((d, i) => (
                      <p key={i}>{d}</p>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {dia.datas.length > 0 ? (
        <section
          className="calendario-dia__secao"
          data-secao="datas"
          aria-labelledby={`${id}-datas`}
        >
          <h3 id={`${id}-datas`}>Datas</h3>
          <ul className="calendario-dia__lista">
            {dia.datas.map((d) => (
              <li
                key={d.id}
                className="calendario-dia__item calendario-dia__item--datas"
              >
                <span className="calendario-dia__item-textos">
                  <span className="calendario-dia__item-titulo">
                    {d.titulo}
                  </span>
                  <span className="calendario__suave">{d.descricao}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function LinhaDoAgora({ agora }: { readonly agora: string }) {
  return (
    <span className="calendario-agora">
      <span className="calendario-agora__rotulo">Agora · {agora}</span>
    </span>
  );
}

function SubtelaFora({
  dia,
  departamentos,
  limitePct,
  onVoltar,
}: {
  readonly dia: DadosDoDia;
  readonly departamentos: readonly DepartamentoDoQuadroApi[];
  readonly limitePct: number;
  readonly onVoltar: () => void;
}) {
  const id = useId();
  const [busca, setBusca] = useState("");
  const [grupo, setGrupo] = useState<GrupoDaAusencia | null>(null);
  const [mostrando, setMostrando] = useState<Readonly<Record<string, number>>>(
    {},
  );
  const contagem = contagemPorGrupo(dia.fora);
  const filtradas = filtrarFora(dia.fora, busca, grupo);
  const grupos = gruposDeFora(filtradas, departamentos, limitePct);

  return (
    <div className="calendario-fora">
      <Button
        variant="subtle"
        onClick={onVoltar}
        className="calendario-fora__voltar"
      >
        <IconeVoltar tamanho={16} />
        Voltar ao dia
      </Button>
      <label className="calendario-barra__busca calendario-fora__busca">
        <IconeBuscar tamanho={16} />
        <span className="calendario-oculto">Buscar pessoa ou departamento</span>
        <input
          type="search"
          placeholder="Buscar pessoa ou departamento"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </label>
      <div
        className="calendario-fora__tipos"
        role="group"
        aria-label="Tipo de ausência"
      >
        <button
          type="button"
          className="calendario-ficha"
          aria-pressed={grupo === null}
          onClick={() => setGrupo(null)}
        >
          Todos{" "}
          <span className="calendario-ficha__numero">{dia.fora.length}</span>
        </button>
        {GRUPOS_DE_AUSENCIA.filter((g) => contagem[g] > 0).map((g) => (
          <button
            key={g}
            type="button"
            className={`calendario-ficha calendario-ficha--${g}`}
            aria-pressed={grupo === g}
            onClick={() => setGrupo(grupo === g ? null : g)}
          >
            <span className="calendario-ficha__cor" aria-hidden="true" />
            {ROTULO_DO_GRUPO[g]}{" "}
            <span className="calendario-ficha__numero">{contagem[g]}</span>
          </button>
        ))}
      </div>
      <p className="calendario__suave" aria-live="polite">
        {plural(filtradas.length, "pessoa encontrada", "pessoas encontradas")}
      </p>
      {grupos.map((g) => {
        const limite = mostrando[g.departamento] ?? PESSOAS_POR_VEZ;
        return (
          <section
            key={g.departamento}
            className="calendario-fora__grupo"
            aria-labelledby={`${id}-${g.departamento}`}
          >
            <h3
              id={`${id}-${g.departamento}`}
              className="calendario-fora__titulo"
            >
              {g.departamento}{" "}
              <span className="calendario__suave">
                {g.ativos === null
                  ? plural(g.quantidade, "pessoa", "pessoas")
                  : `${g.quantidade} de ${g.ativos}`}
              </span>
              {g.acima ? (
                <StatusBadge variant="danger">Acima do limite</StatusBadge>
              ) : null}
            </h3>
            <ul className="calendario-dia__lista">
              {g.pessoas.slice(0, limite).map((p) => (
                <li
                  key={p.ausenciaId}
                  className={`calendario-dia__item calendario-fora__pessoa calendario-fora__pessoa--${p.grupo}`}
                >
                  <span className="calendario-avatar" aria-hidden="true">
                    {iniciaisDe(p.nome)}
                  </span>
                  <span className="calendario-dia__item-textos">
                    <span className="calendario-dia__item-titulo">
                      {p.nome}
                    </span>
                    <span className="calendario__suave">
                      {[
                        rotuloDoTipoDeAusencia(p.tipo),
                        p.fim === null
                          ? `desde ${formatarDiaCivil(p.inicio)}, sem data de volta`
                          : `até ${formatarDiaCivil(p.fim)}`,
                        p.cargo,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
            {g.pessoas.length > limite ? (
              <Button
                variant="subtle"
                onClick={() =>
                  setMostrando((m) => ({
                    ...m,
                    [g.departamento]: limite + PESSOAS_POR_VEZ,
                  }))
                }
              >
                {`Mostrar mais (${g.pessoas.length - limite})`}
              </Button>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
