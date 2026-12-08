/**
 * T234 (R-06) — a visão Semana: coluna de horas de 06h às 22h ("GMT-3"),
 * linha "Dia inteiro" com as pílulas de cada camada, os eventos posicionados
 * pelo horário (até 3 lado a lado), arrastar na coluna para criar (passos
 * de 30 min; clique sem arrastar = 1 h) abrindo a criação rápida ancorada,
 * a linha de "agora" no dia de hoje (atualiza a cada minuto) e a rolagem
 * inicial às 08h. O fim de semana segue a preferência: automático (estreito
 * sem nada com horário; abre ao clicar), sempre ou esconder.
 */
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import type {
  EventoDoCalendarioApi,
  FimDeSemanaDaVisao,
} from "../../api/calendarioClient";
import { diaPorExtensoComSemana, numeroDoDia } from "../../format/data";
import type { SecaoDoDia } from "./JanelaDoDia";
import {
  colunasDaSemana,
  faixaDoArraste,
  horasDaGrade,
  intervaloDoArraste,
  minutoDoPonto,
  posicaoDoAgoraNaGrade,
  posicionarEventos,
  ROLAGEM_INICIAL,
} from "./regrasDaSemana";
import {
  dadosDoDia,
  inicioDaSemana,
  linhasDaCelula,
  nomeDosFeriados,
  nomesDosDias,
  somarDias,
  type DadosVisiveis,
  type LinhaDaCelula,
} from "./regrasDoCalendario";

/** Pílulas por dia na linha "Dia inteiro". */
const PILULAS_POR_DIA = 3;

const CAMADA_DA_PILULA: Readonly<Record<LinhaDaCelula["tipo"], string>> = {
  evento: "agenda",
  "mais-eventos": "agenda",
  fora: "ausencias",
  prazos: "prazos",
  aniversarios: "aniversarios",
  dp: "dp",
  datas: "datas",
  mais: "neutra",
};

export interface VisaoSemanaProps {
  readonly ancora: string;
  readonly hoje: string;
  /** O relógio `HH:MM` (lido de novo a cada minuto para a linha de agora). */
  readonly relogio: () => string;
  readonly inicioSemana: 0 | 1;
  readonly fimDeSemana: FimDeSemanaDaVisao;
  readonly dados: DadosVisiveis;
  readonly podeEditar: boolean;
  readonly onAbrirDia: (dia: string, secao?: SecaoDoDia) => void;
  readonly onAbrirEvento: (
    evento: EventoDoCalendarioApi,
    origem: HTMLElement | null,
  ) => void;
  /** Arrastar (ou clicar) na coluna: a criação rápida no horário. */
  readonly onCriarNoHorario: (
    dia: string,
    horario: { readonly inicio: string; readonly fim: string },
    origem: HTMLElement,
  ) => void;
}

interface Arraste {
  readonly dia: string;
  readonly inicio: number;
  readonly atual: number;
  readonly coluna: HTMLElement;
}

function useRelogioPorMinuto(relogio: () => string): string {
  const [agora, setAgora] = useState(relogio);
  useEffect(() => {
    setAgora(relogio());
    const id = window.setInterval(() => setAgora(relogio()), 60_000);
    return () => window.clearInterval(id);
  }, [relogio]);
  return agora;
}

const pct = (fracao: number) => `${(fracao * 100).toFixed(4)}%`;

export function VisaoSemana({
  ancora,
  hoje,
  relogio,
  inicioSemana,
  fimDeSemana,
  dados,
  podeEditar,
  onAbrirDia,
  onAbrirEvento,
  onCriarNoHorario,
}: VisaoSemanaProps) {
  const agora = useRelogioPorMinuto(relogio);
  const primeiro = inicioDaSemana(ancora, inicioSemana);
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(primeiro, i));
  const nomes = nomesDosDias(inicioSemana);
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  const [arraste, setArraste] = useState<Arraste | null>(null);
  const rolagemRef = useRef<HTMLDivElement | null>(null);

  const doDia = new Map(dias.map((d) => [d, dadosDoDia(dados, d)]));
  const colunas = colunasDaSemana(
    dias,
    fimDeSemana,
    (d) => doDia.get(d)!.eventos.some((e) => e.inicio !== null),
    abertos,
  );
  const nomeDe = (dia: string) => nomes[dias.indexOf(dia)]!;
  const abrirColuna = (dia: string) => setAbertos((a) => new Set([...a, dia]));

  // Abre rolada até as 08h.
  useEffect(() => {
    const el = rolagemRef.current;
    if (el) el.scrollTop = ROLAGEM_INICIAL * el.scrollHeight;
  }, []);

  // O arraste segue o ponteiro até soltar (mesmo fora da coluna).
  useEffect(() => {
    if (arraste === null) return;
    const mover = (e: globalThis.MouseEvent) => {
      const r = arraste.coluna.getBoundingClientRect();
      const atual = minutoDoPonto(e.clientY - r.top, r.height);
      setArraste((a) => (a && a.atual !== atual ? { ...a, atual } : a));
    };
    const soltar = () => {
      const fim = intervaloDoArraste(arraste.inicio, arraste.atual);
      const coluna = arraste.coluna;
      const dia = arraste.dia;
      setArraste(null);
      onCriarNoHorario(dia, fim, coluna);
    };
    window.addEventListener("mousemove", mover);
    window.addEventListener("mouseup", soltar);
    return () => {
      window.removeEventListener("mousemove", mover);
      window.removeEventListener("mouseup", soltar);
    };
  }, [arraste, onCriarNoHorario]);

  const comecarArraste = (dia: string, e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    const coluna = e.currentTarget;
    const r = coluna.getBoundingClientRect();
    if (r.height <= 0) return;
    e.preventDefault();
    const m = minutoDoPonto(e.clientY - r.top, r.height);
    setArraste({ dia, inicio: m, atual: m, coluna });
  };

  const linhaDoAgora = dias.includes(hoje)
    ? posicaoDoAgoraNaGrade(agora)
    : null;
  const larguras = colunas
    .map((c) => (c.estreita ? "2.75rem" : "minmax(0, 1fr)"))
    .join(" ");
  const grade: CSSProperties = {
    gridTemplateColumns: `3.5rem ${larguras}`,
  };

  return (
    <div className="calendario-semana">
      <div className="calendario-semana__cabecalho" style={grade}>
        <span className="calendario-semana__fuso" title="Horário de Brasília">
          GMT-3
        </span>
        {colunas.map(({ dia, estreita }) => {
          const nome = nomeDe(dia);
          const feriado = nomeDosFeriados(doDia.get(dia)!);
          const extenso = diaPorExtensoComSemana(dia);
          return (
            <div
              key={dia}
              className={`calendario-semana__dia${dia === hoje ? " calendario-semana__dia--hoje" : ""}`}
            >
              <button
                type="button"
                className="calendario-semana__numero"
                aria-current={dia === hoje ? "date" : undefined}
                aria-label={
                  estreita
                    ? `Mostrar ${extenso}`
                    : `Abrir o dia: ${extenso}${dia === hoje ? " (hoje)" : ""}${feriado ? `, ${feriado}` : ""}`
                }
                onClick={() => (estreita ? abrirColuna(dia) : onAbrirDia(dia))}
              >
                <abbr title={nome.longo}>{nome.curto}</abbr>
                <span className="calendario-semana__numero-dia">
                  {numeroDoDia(dia)}
                </span>
              </button>
              {feriado && !estreita ? (
                <span className="calendario-semana__feriado" title={feriado}>
                  {feriado}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="calendario-semana__dia-inteiro" style={grade}>
        <span className="calendario-semana__rotulo-linha">Dia inteiro</span>
        {colunas.map(({ dia, estreita }) => {
          const base = doDia.get(dia)!;
          const linhas = estreita
            ? []
            : linhasDaCelula(
                {
                  ...base,
                  eventos: base.eventos.filter((e) => e.inicio === null),
                },
                PILULAS_POR_DIA,
              );
          return (
            <ul
              key={dia}
              className="calendario-semana__pilulas"
              aria-label={`Dia inteiro, ${diaPorExtensoComSemana(dia)}`}
            >
              {linhas.map((linha, i) => (
                <li key={`${linha.tipo}-${i}`}>
                  <button
                    type="button"
                    className={`calendario-linha calendario-linha--${CAMADA_DA_PILULA[linha.tipo]}`}
                    title={linha.texto}
                    onClick={(e) => {
                      if (linha.tipo === "evento") {
                        onAbrirEvento(linha.evento, e.currentTarget);
                      } else if (linha.tipo === "mais-eventos") {
                        onAbrirDia(dia, "agenda");
                      } else if (linha.tipo === "mais") {
                        onAbrirDia(dia);
                      } else {
                        onAbrirDia(dia, linha.tipo);
                      }
                    }}
                  >
                    <span className="calendario-linha__texto">
                      {linha.texto}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          );
        })}
      </div>

      <div className="calendario-semana__rolagem" ref={rolagemRef}>
        <div className="calendario-semana__grade" style={grade}>
          <ol className="calendario-semana__horas" aria-hidden="true">
            {horasDaGrade().map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ol>
          {colunas.map(({ dia, estreita }) => {
            const posicionados = estreita
              ? []
              : posicionarEventos(doDia.get(dia)!.eventos);
            const previa =
              arraste?.dia === dia
                ? {
                    ...intervaloDoArraste(arraste.inicio, arraste.atual),
                    ...faixaDoArraste(arraste.inicio, arraste.atual),
                  }
                : null;
            return (
              <div
                key={dia}
                data-dia={dia}
                className={[
                  "calendario-semana__coluna",
                  estreita ? "calendario-semana__coluna--estreita" : "",
                  podeEditar && !estreita
                    ? "calendario-semana__coluna--cria"
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-label={`Horários de ${diaPorExtensoComSemana(dia)}`}
                onMouseDown={(e) => {
                  if (estreita) {
                    if (e.target === e.currentTarget) abrirColuna(dia);
                    return;
                  }
                  if (podeEditar) comecarArraste(dia, e);
                }}
              >
                {posicionados.map((p) => (
                  <button
                    key={p.evento.chave}
                    type="button"
                    className={`calendario-semana__evento calendario-semana__evento--${p.evento.visibilidade}${
                      p.evento.concluida
                        ? " calendario-semana__evento--concluido"
                        : ""
                    }`}
                    style={{
                      top: pct(p.topo),
                      height: pct(p.altura),
                      left: pct(p.nivel / p.niveis),
                      width: pct(1 / p.niveis),
                    }}
                    title={`${p.evento.inicio}${p.evento.fim ? ` – ${p.evento.fim}` : ""} · ${p.evento.titulo}`}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => onAbrirEvento(p.evento, e.currentTarget)}
                  >
                    <span className="calendario-semana__evento-hora">
                      {p.evento.inicio}
                    </span>
                    <span className="calendario-semana__evento-titulo">
                      {p.evento.titulo}
                    </span>
                  </button>
                ))}
                {previa ? (
                  <div
                    className="calendario-semana__previa"
                    aria-hidden="true"
                    style={{
                      top: pct(previa.topo),
                      height: pct(previa.altura),
                    }}
                  >
                    {previa.inicio} – {previa.fim}
                  </div>
                ) : null}
                {dia === hoje && linhaDoAgora !== null ? (
                  <div
                    className="calendario-semana__agora"
                    role="img"
                    aria-label={`Agora, ${agora}`}
                    style={{ top: pct(linhaDoAgora) }}
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
