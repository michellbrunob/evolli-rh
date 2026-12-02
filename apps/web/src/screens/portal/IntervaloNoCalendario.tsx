/**
 * T224 — calendário embutido do pedido de férias e ausências: escolher o
 * intervalo clicando no primeiro e no último dia. Fica em sincronia com os
 * campos Início e Fim (os dois caminhos valem). Teclado: setas mudam o dia
 * em foco (um dia ou uma semana), Enter ou espaço escolhem.
 */
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { IconeAvancar, IconeVoltar } from "../../ui/icones";
import "./IntervaloNoCalendario.css";

const SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"] as const;
const NOMES_DA_SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
] as const;

const dois = (n: number) => String(n).padStart(2, "0");

function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** P-29 — "Dezembro de 2026" (o mês com inicial maiúscula). */
export function tituloDoMes(mes: string): string {
  const t = formatarCompetenciaPorExtenso(mes);
  return t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);
}

/** Sábado ou domingo (dia civil, sem fuso). */
function fimDeSemana(dia: string): boolean {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  const semana = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return semana === 0 || semana === 6;
}

function somarMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}`;
}

/** O que um clique faz no intervalo: começa, termina ou recomeça. */
export function escolherNoIntervalo(
  inicio: string,
  fim: string,
  dia: string,
): { inicio: string; fim: string } {
  if (!inicio || (inicio && fim)) return { inicio: dia, fim: "" };
  if (dia < inicio) return { inicio: dia, fim: "" };
  return { inicio, fim: dia };
}

function rotuloDoDia(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  const mes = formatarCompetenciaPorExtenso(`${a}-${dois(m)}`)
    .replace(/ de \d{4}$/, "")
    .toLowerCase();
  const semana = NOMES_DA_SEMANA[new Date(`${dia}T00:00:00Z`).getUTCDay()];
  return `${d} de ${mes} de ${a}, ${semana}`;
}

export function IntervaloNoCalendario({
  inicio,
  fim,
  minimo,
  onEscolher,
}: {
  readonly inicio: string;
  readonly fim: string;
  /** Primeiro dia que dá para escolher (opcional). */
  readonly minimo?: string;
  readonly onEscolher: (intervalo: { inicio: string; fim: string }) => void;
}) {
  const hoje = new Date().toISOString().slice(0, 10);
  const [mes, setMes] = useState(() => (inicio || minimo || hoje).slice(0, 7));
  const [foco, setFoco] = useState<string | null>(null);
  const grade = useRef<HTMLDivElement | null>(null);

  // O mês acompanha o início digitado no campo.
  useEffect(() => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(inicio)) setMes(inicio.slice(0, 7));
  }, [inicio]);

  useEffect(() => {
    if (foco) {
      grade.current
        ?.querySelector<HTMLButtonElement>(`[data-dia="${foco}"]`)
        ?.focus();
    }
  }, [foco, mes]);

  const [a, m] = mes.split("-").map(Number) as [number, number];
  const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const vazios = new Date(Date.UTC(a, m - 1, 1)).getUTCDay();
  const dias = Array.from({ length: total }, (_, i) => `${mes}-${dois(i + 1)}`);
  const fimEfetivo = fim || inicio;

  const mover = (dia: string, n: number) => {
    const novo = somarDias(dia, n);
    if (novo.slice(0, 7) !== mes) setMes(novo.slice(0, 7));
    setFoco(novo);
  };
  const aoTeclar = (e: KeyboardEvent<HTMLButtonElement>, dia: string) => {
    const passos: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    const n = passos[e.key];
    if (n !== undefined) {
      e.preventDefault();
      mover(dia, n);
    }
  };

  return (
    <div
      className="intervalo-calendario"
      role="group"
      aria-label="Escolha as datas no calendário: clique no primeiro e no último dia"
    >
      <div className="intervalo-calendario__topo">
        <button
          type="button"
          className="intervalo-calendario__seta"
          aria-label="Mês anterior"
          onClick={() => setMes((x) => somarMes(x, -1))}
        >
          <IconeVoltar tamanho={16} />
        </button>
        <p className="intervalo-calendario__mes" aria-live="polite">
          {tituloDoMes(mes)}
        </p>
        <button
          type="button"
          className="intervalo-calendario__seta"
          aria-label="Próximo mês"
          onClick={() => setMes((x) => somarMes(x, 1))}
        >
          <IconeAvancar tamanho={16} />
        </button>
      </div>
      <div className="intervalo-calendario__semana" aria-hidden="true">
        {SEMANA.map((s, i) => (
          <span key={i}>{s}</span>
        ))}
      </div>
      <div className="intervalo-calendario__dias" ref={grade}>
        {Array.from({ length: vazios }, (_, i) => (
          <span key={`v${i}`} aria-hidden="true" />
        ))}
        {dias.map((d) => {
          const bloqueado = minimo !== undefined && d < minimo;
          const ponta = d === inicio || d === fimEfetivo;
          const dentro = inicio !== "" && d >= inicio && d <= fimEfetivo;
          const tabAlvo =
            foco ?? (inicio && inicio.startsWith(mes) ? inicio : dias[0]);
          return (
            <button
              key={d}
              type="button"
              data-dia={d}
              data-no-intervalo={dentro ? "true" : undefined}
              tabIndex={d === tabAlvo ? 0 : -1}
              disabled={bloqueado}
              aria-pressed={ponta}
              aria-label={rotuloDoDia(d)}
              className={[
                "intervalo-calendario__dia",
                dentro ? "intervalo-calendario__dia--dentro" : "",
                ponta ? "intervalo-calendario__dia--ponta" : "",
                d === hoje ? "intervalo-calendario__dia--hoje" : "",
                fimDeSemana(d)
                  ? "intervalo-calendario__dia--fim-de-semana"
                  : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onKeyDown={(e) => aoTeclar(e, d)}
              onClick={() => {
                setFoco(d);
                onEscolher(escolherNoIntervalo(inicio, fim, d));
              }}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
