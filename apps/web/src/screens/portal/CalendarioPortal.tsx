/**
 * T224 — Calendário do Portal (D5): feriados, aniversários dos colegas (nome
 * e dia) e as próprias férias e ausências, no mês. Grade mensal ou lista; no
 * celular, a lista vem primeiro. Hoje fica marcado.
 */
import { useMemo, useState } from "react";
import {
  obterCalendario,
  type CalendarioDoPortal,
} from "../../api/portalClient";
import { Button } from "../../components";
import {
  diaCivilDeHoje,
  diaPorExtensoComSemana,
  formatarCompetenciaPorExtenso,
  formatarIntervaloDeDias,
  numeroDoDia,
} from "../../format/data";
import { plural } from "../../format/plural";
import { IconeAvancar, IconeVoltar } from "../../ui/icones";
import { ROTULO_DO_TIPO } from "../pessoas/ferias/tiposAusencia";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { usePortal } from "./contextoDoPortal";
import "./CalendarioPortal.css";

export type TipoDoEvento = "feriado" | "aniversario" | "ausencia";

export interface EventoDoDia {
  readonly tipo: TipoDoEvento;
  readonly dia: string;
  readonly titulo: string;
  readonly detalhe: string;
}

const ROTULO_DO_EVENTO: Readonly<Record<TipoDoEvento, string>> = {
  feriado: "Feriado",
  aniversario: "Aniversário",
  ausencia: "Minhas férias e ausências",
};

const dois = (n: number) => String(n).padStart(2, "0");

/** `AAAA-MM` somado de `n` meses. */
export function somarMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}`;
}

/** Os dias civis do mês (`AAAA-MM-DD`). */
export function diasDoMes(mes: string): string[] {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: total }, (_, i) => `${mes}-${dois(i + 1)}`);
}

/** Dia da semana (0 = domingo) do primeiro dia do mês. */
function semanaDoPrimeiro(mes: string): number {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1, 1)).getUTCDay();
}

/** Os eventos do mês, dia a dia (ausências viram um evento por dia). */
export function eventosDoMes(
  c: CalendarioDoPortal,
): Map<string, EventoDoDia[]> {
  const dias = diasDoMes(c.mes);
  const mapa = new Map<string, EventoDoDia[]>();
  const incluir = (e: EventoDoDia) => {
    const lista = mapa.get(e.dia) ?? [];
    lista.push(e);
    mapa.set(e.dia, lista);
  };
  for (const f of c.feriados) {
    incluir({
      tipo: "feriado",
      dia: f.dia,
      titulo: f.nome,
      detalhe: "Feriado",
    });
  }
  for (const a of c.aniversarios) {
    incluir({
      tipo: "aniversario",
      dia: a.dia,
      titulo: a.voce ? `Seu aniversário` : `Aniversário · ${a.nome}`,
      detalhe: "Aniversário",
    });
  }
  for (const a of c.ausencias) {
    const fim = a.fim ?? dias[dias.length - 1]!;
    for (const d of dias) {
      if (d >= a.inicio && d <= fim) {
        incluir({
          tipo: "ausencia",
          dia: d,
          titulo: ROTULO_DO_TIPO[a.tipo],
          detalhe: formatarIntervaloDeDias(a.inicio, a.fim),
        });
      }
    }
  }
  return mapa;
}

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

function maiuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function CalendarioPortal() {
  const { celular } = usePortal();
  const hoje = diaCivilDeHoje();
  const mesDeHoje = hoje.slice(0, 7);
  const [mes, setMes] = useState(mesDeHoje);
  const [vista, setVista] = useState<"mes" | "lista">(
    celular ? "lista" : "mes",
  );
  const { dados, estado, recarregar } = useCarga(
    () => obterCalendario(mes),
    mes,
  );
  const atual = dados && dados.mes === mes ? dados : null;
  const eventos = useMemo(
    () => (atual ? eventosDoMes(atual) : new Map<string, EventoDoDia[]>()),
    [atual],
  );
  const nomeDoMes = maiuscula(formatarCompetenciaPorExtenso(mes));
  const diasComEvento = [...eventos.keys()]
    .filter((d) => mes !== mesDeHoje || d >= hoje)
    .sort();
  const proximos = diasComEvento
    .flatMap((d) =>
      eventos
        .get(d)!
        .filter(
          (e, i, todos) =>
            e.tipo !== "ausencia" ||
            todos.findIndex((x) => x.tipo === "ausencia") === i,
        ),
    )
    .slice(0, 4);

  return (
    <div className="portal-calendario">
      <CabecalhoDaTela
        tela="calendario"
        subtitulo="Feriados, aniversários do time e as suas férias e ausências."
      />
      <Cartao titulo="Próximos" rotuloId="portal-calendario-proximos">
        {proximos.length === 0 ? (
          <p className="portal-calendario__vazio">
            Nada marcado {mes === mesDeHoje ? "até o fim do mês" : "neste mês"}.
          </p>
        ) : (
          <ul className="portal-lista">
            {proximos.map((e) => (
              <li
                key={`${e.dia}-${e.tipo}-${e.titulo}`}
                className="portal-lista__item"
              >
                <span
                  className={`portal-calendario__ponto portal-calendario__ponto--${e.tipo}`}
                  aria-hidden="true"
                />
                <span className="portal-lista__texto">
                  <p className="portal-lista__titulo">{e.titulo}</p>
                  <p className="portal-lista__sub">
                    {ROTULO_DO_EVENTO[e.tipo]} · {diaPorExtensoComSemana(e.dia)}
                  </p>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <Cartao className="portal-calendario__quadro">
        <div className="portal-calendario__barra">
          <h2
            className="portal-cartao__titulo"
            id="portal-calendario-mes"
            aria-live="polite"
          >
            {nomeDoMes}
          </h2>
          <div className="portal-calendario__navegacao">
            <button
              type="button"
              className="portal-calendario__seta"
              aria-label="Mês anterior"
              onClick={() => setMes((m) => somarMes(m, -1))}
            >
              <IconeVoltar tamanho={18} />
            </button>
            <Button
              type="button"
              variant="secondary"
              disabled={mes === mesDeHoje}
              onClick={() => setMes(mesDeHoje)}
            >
              Hoje
            </Button>
            <button
              type="button"
              className="portal-calendario__seta"
              aria-label="Próximo mês"
              onClick={() => setMes((m) => somarMes(m, 1))}
            >
              <IconeAvancar tamanho={18} />
            </button>
          </div>
          <div
            className="portal-pilulas portal-calendario__vistas"
            role="group"
            aria-label="Forma de ver"
          >
            <button
              type="button"
              className="portal-pilula"
              aria-pressed={vista === "mes"}
              onClick={() => setVista("mes")}
            >
              Mês
            </button>
            <button
              type="button"
              className="portal-pilula"
              aria-pressed={vista === "lista"}
              onClick={() => setVista("lista")}
            >
              Lista
            </button>
          </div>
        </div>
        <ul className="portal-calendario__legenda" aria-label="Legenda">
          {(["feriado", "aniversario", "ausencia"] as const).map((t) => (
            <li key={t}>
              <span
                className={`portal-calendario__ponto portal-calendario__ponto--${t}`}
                aria-hidden="true"
              />
              {t === "feriado"
                ? "Feriados"
                : t === "aniversario"
                  ? "Aniversários"
                  : ROTULO_DO_EVENTO.ausencia}
            </li>
          ))}
        </ul>
        {estado === "falha" && !atual ? (
          <FalhaAoCarregar onTentar={recarregar} />
        ) : !atual ? (
          <Carregando />
        ) : vista === "mes" ? (
          <GradeDoMes mes={mes} hoje={hoje} eventos={eventos} />
        ) : (
          <ListaDoMes
            dias={diasComEvento}
            eventos={eventos}
            titulo={mes === mesDeHoje ? "A partir de hoje" : nomeDoMes}
          />
        )}
      </Cartao>
    </div>
  );
}

function GradeDoMes({
  mes,
  hoje,
  eventos,
}: {
  readonly mes: string;
  readonly hoje: string;
  readonly eventos: Map<string, EventoDoDia[]>;
}) {
  const dias = diasDoMes(mes);
  const vazios = semanaDoPrimeiro(mes);
  return (
    <div className="portal-calendario__grade">
      <div className="portal-calendario__semana" aria-hidden="true">
        {SEMANA.map((s) => (
          <span key={s} className="portal-calendario__cabeca">
            {s}
          </span>
        ))}
      </div>
      <ol
        className="portal-calendario__dias"
        aria-labelledby="portal-calendario-mes"
      >
        {Array.from({ length: vazios }, (_, i) => (
          <li
            key={`v${i}`}
            aria-hidden="true"
            className="portal-calendario__celula portal-calendario__celula--fora"
          />
        ))}
        {dias.map((d) => {
          const doDia = eventos.get(d) ?? [];
          const ehHoje = d === hoje;
          const feriado = doDia.some((e) => e.tipo === "feriado");
          return (
            <li
              key={d}
              aria-current={ehHoje ? "date" : undefined}
              aria-label={`${diaPorExtensoComSemana(d)}${
                doDia.length > 0
                  ? `: ${doDia.map((e) => e.titulo).join(", ")}`
                  : ""
              }`}
              className={[
                "portal-calendario__celula",
                feriado ? "portal-calendario__celula--feriado" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span
                className={
                  ehHoje
                    ? "portal-calendario__numero portal-calendario__numero--hoje"
                    : "portal-calendario__numero"
                }
                aria-hidden="true"
              >
                {numeroDoDia(d)}
              </span>
              <ul className="portal-calendario__marcas" aria-hidden="true">
                {doDia.slice(0, 3).map((e, i) => (
                  <li
                    key={i}
                    className={`portal-calendario__marca portal-calendario__marca--${e.tipo}`}
                  >
                    <span
                      className={`portal-calendario__ponto portal-calendario__ponto--${e.tipo}`}
                    />
                    <span className="portal-calendario__marca-texto">
                      {e.titulo}
                    </span>
                  </li>
                ))}
                {doDia.length > 3 ? (
                  <li className="portal-calendario__marca">
                    +{doDia.length - 3}
                  </li>
                ) : null}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ListaDoMes({
  dias,
  eventos,
  titulo,
}: {
  readonly dias: readonly string[];
  readonly eventos: Map<string, EventoDoDia[]>;
  readonly titulo: string;
}) {
  if (dias.length === 0) {
    return (
      <div className="portal-vazio">
        <p className="portal-vazio__titulo">Nada marcado</p>
        <p>Feriados, aniversários e as suas ausências aparecem aqui.</p>
      </div>
    );
  }
  const total = dias.reduce((n, d) => n + eventos.get(d)!.length, 0);
  return (
    <div className="portal-calendario__lista">
      <h3 className="portal-calendario__lista-titulo">
        {titulo}
        <span className="portal-calendario__lista-total">
          {plural(total, "item", "itens")}
        </span>
      </h3>
      <ul className="portal-lista">
        {dias.map((d) => (
          <li key={d} className="portal-calendario__grupo">
            <p className="portal-calendario__grupo-dia">
              {diaPorExtensoComSemana(d)}
            </p>
            <ul className="portal-lista">
              {eventos.get(d)!.map((e, i) => (
                <li key={i} className="portal-lista__item">
                  <span
                    className={`portal-calendario__ponto portal-calendario__ponto--${e.tipo}`}
                    aria-hidden="true"
                  />
                  <span className="portal-lista__texto">
                    <p className="portal-lista__titulo">{e.titulo}</p>
                    <p className="portal-lista__sub">
                      Dia todo ·{" "}
                      {e.tipo === "ausencia"
                        ? e.detalhe
                        : ROTULO_DO_EVENTO[e.tipo]}
                    </p>
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
