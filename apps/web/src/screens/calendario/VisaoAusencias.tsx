/**
 * T234 (R-08) — a visão Ausências: o mapa do mês com a linha "Fora no dia",
 * um grupo por departamento (abre e fecha) com o total, o limite e a
 * contagem por dia (em destaque acima do limite, com o título explicando),
 * uma linha por pessoa com as barras nas quatro cores e a barra única das
 * ausências iguais. Feriado, fim de semana e hoje marcados nas colunas;
 * legenda, "X de Y pessoas com ausência no mês", Registrar ausência e o
 * limite (10–50%), trocado só por quem edita.
 */
import { useId, useState } from "react";
import type {
  DepartamentoDoQuadroApi,
  FeriadoApi,
  ForaApi,
} from "../../api/calendarioClient";
import { EmptyState } from "../../components";
import {
  diaPorExtensoComSemana,
  numeroDoDia,
  periodoDaAusencia,
} from "../../format/data";
import { plural } from "../../format/plural";
import { Button, ListaDeEscolha } from "../../ui";
import {
  IconeAbrir,
  IconeAvancar,
  IconeRegistrarAusencia,
} from "../../ui/icones";
import {
  mapaDasAusencias,
  tituloDaContagem,
  type BarraDaAusencia,
} from "./regrasDasAusencias";
import {
  diaDaSemana,
  ehFeriadoQueFecha,
  ehFimDeSemana,
  GRUPOS_DE_AUSENCIA,
  nomesDosDias,
  ROTULO_DO_GRUPO,
  rotuloDoTipoDeAusencia,
} from "./regrasDoCalendario";

/** Os limites que quem edita pode escolher (D14). */
export const OPCOES_DO_LIMITE = [10, 20, 30, 40, 50] as const;

export interface VisaoAusenciasProps {
  readonly mes: string;
  readonly hoje: string;
  readonly fora: readonly ForaApi[];
  readonly feriados: readonly FeriadoApi[];
  readonly departamentos: readonly DepartamentoDoQuadroApi[];
  readonly limitePct: number;
  readonly podeEditar: boolean;
  readonly salvandoLimite: boolean;
  readonly onLimite: (pct: number) => void;
  readonly onRegistrarAusencia: () => void;
  readonly onAbrirAusencia: (
    barra: BarraDaAusencia,
    origem: HTMLElement,
  ) => void;
}

const LETRA_DO_DIA = nomesDosDias(0).map((n) => n.curto.charAt(0));

function rotuloDaBarra(b: BarraDaAusencia, nome: string): string {
  const f = b.ausencias[0]!;
  const tipo =
    b.ausencias.length > 1
      ? ROTULO_DO_GRUPO[b.grupo]
      : rotuloDoTipoDeAusencia(f.tipo);
  return `${tipo} · ${nome} · ${periodoDaAusencia(f.inicio, f.fim)}`;
}

export function VisaoAusencias({
  mes,
  hoje,
  fora,
  feriados,
  departamentos,
  limitePct,
  podeEditar,
  salvandoLimite,
  onLimite,
  onRegistrarAusencia,
  onAbrirAusencia,
}: VisaoAusenciasProps) {
  const idLimite = useId();
  const [fechados, setFechados] = useState<ReadonlySet<string>>(new Set());
  const mapa = mapaDasAusencias(fora, departamentos, mes, limitePct);
  const feriadoDe = new Map<string, string>();
  for (const f of feriados) {
    if (!ehFeriadoQueFecha(f)) continue;
    feriadoDe.set(
      f.data,
      [feriadoDe.get(f.data), f.nome].filter(Boolean).join(" · "),
    );
  }
  const n = mapa.dias.length;
  const alternar = (d: string) =>
    setFechados((s) => {
      const novo = new Set(s);
      if (novo.has(d)) novo.delete(d);
      else novo.add(d);
      return novo;
    });

  const classeDoDia = (dia: string) =>
    [
      "calendario-ausencias__dia",
      ehFimDeSemana(dia) ? "calendario-ausencias__dia--fim-de-semana" : "",
      feriadoDe.has(dia) ? "calendario-ausencias__dia--feriado" : "",
      dia === hoje ? "calendario-ausencias__dia--hoje" : "",
    ]
      .filter(Boolean)
      .join(" ");

  const topo = (
    <div className="calendario-ausencias__topo">
      <ul className="calendario-ausencias__legenda" aria-label="Legenda">
        {GRUPOS_DE_AUSENCIA.map((g) => (
          <li key={g}>
            <span
              className={`calendario-ausencias__cor calendario-ausencias__cor--${g}`}
              aria-hidden="true"
            />
            {ROTULO_DO_GRUPO[g]}
          </li>
        ))}
      </ul>
      <p className="calendario-ausencias__total">
        {mapa.pessoasComAusencia} de{" "}
        {plural(mapa.totalDePessoas, "pessoa", "pessoas")} com ausência no mês
      </p>
      <div className="calendario-ausencias__acoes">
        {podeEditar ? (
          <div className="calendario-ausencias__limite">
            <span id={idLimite}>Limite de fora por departamento</span>
            <ListaDeEscolha
              aria-labelledby={idLimite}
              disabled={salvandoLimite}
              opcoes={OPCOES_DO_LIMITE.map((p) => ({
                valor: String(p),
                rotulo: `${p}%`,
              }))}
              valor={String(limitePct)}
              onMudar={(v) => {
                if (Number(v) !== limitePct) onLimite(Number(v));
              }}
            />
          </div>
        ) : (
          <p className="calendario-ausencias__limite">
            Limite de fora: {limitePct}% por departamento
          </p>
        )}
        {podeEditar ? (
          <Button onClick={onRegistrarAusencia}>
            <IconeRegistrarAusencia tamanho={16} />
            Registrar ausência
          </Button>
        ) : null}
      </div>
    </div>
  );

  if (mapa.grupos.length === 0) {
    return (
      <div className="calendario-ausencias">
        {topo}
        <EmptyState
          headingLevel={3}
          title="Ninguém fora neste mês"
          description="As ausências aprovadas em Férias e ausências aparecem aqui, por departamento."
        />
      </div>
    );
  }

  const estiloDaBarra = (b: BarraDaAusencia) => ({
    left: `${((b.colunaInicial / n) * 100).toFixed(4)}%`,
    width: `${((b.colunas / n) * 100).toFixed(4)}%`,
  });

  return (
    <div className="calendario-ausencias">
      {topo}
      <div className="calendario-ausencias__rolagem">
        <table
          className="calendario-ausencias__mapa"
          style={{ ["--dias-do-mes" as string]: n }}
        >
          <caption className="calendario-oculto">
            Ausências do mês por departamento e pessoa
          </caption>
          <thead>
            <tr>
              <th scope="col" className="calendario-ausencias__nome">
                Departamento e pessoa
              </th>
              {mapa.dias.map((dia) => (
                <th
                  key={dia}
                  scope="col"
                  className={classeDoDia(dia)}
                  title={`${diaPorExtensoComSemana(dia)}${feriadoDe.has(dia) ? ` · ${feriadoDe.get(dia)}` : ""}`}
                  aria-current={dia === hoje ? "date" : undefined}
                >
                  <span aria-hidden="true">
                    {LETRA_DO_DIA[diaDaSemana(dia)]}
                  </span>
                  <span>{numeroDoDia(dia)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="calendario-ausencias__fora-no-dia">
              <th scope="row" className="calendario-ausencias__nome">
                Fora no dia
              </th>
              {mapa.foraNoDia.map((q, i) => (
                <td
                  key={mapa.dias[i]}
                  className={classeDoDia(mapa.dias[i]!)}
                  title={plural(q, "pessoa fora", "pessoas fora")}
                >
                  {q > 0 ? q : ""}
                </td>
              ))}
            </tr>
          </tbody>
          {mapa.grupos.map((g) => {
            const aberto = !fechados.has(g.departamento);
            return (
              <tbody
                key={g.departamento}
                className="calendario-ausencias__grupo"
              >
                <tr className="calendario-ausencias__cabeca-do-grupo">
                  <th scope="rowgroup" className="calendario-ausencias__nome">
                    <button
                      type="button"
                      className="calendario-ausencias__alternar"
                      aria-expanded={aberto}
                      onClick={() => alternar(g.departamento)}
                    >
                      {aberto ? (
                        <IconeAbrir tamanho={14} />
                      ) : (
                        <IconeAvancar tamanho={14} />
                      )}
                      <span className="calendario-ausencias__departamento">
                        {g.departamento}
                      </span>
                    </button>
                    <span className="calendario-ausencias__resumo-do-grupo">
                      {plural(g.pessoas, "pessoa fora", "pessoas fora")}
                      {g.ativos !== null
                        ? ` de ${g.ativos} · limite ${plural(g.limite!, "pessoa", "pessoas")}`
                        : ""}
                    </span>
                  </th>
                  {g.porDia.map((q, i) => (
                    <td
                      key={mapa.dias[i]}
                      className={`${classeDoDia(mapa.dias[i]!)}${g.acimaNoDia[i] ? " calendario-ausencias__dia--acima" : ""}`}
                      title={
                        q > 0
                          ? tituloDaContagem(q, g.ativos, g.limite, limitePct)
                          : undefined
                      }
                    >
                      {q > 0 ? q : ""}
                    </td>
                  ))}
                </tr>
                {aberto
                  ? g.linhas.map((linha) => (
                      <tr
                        key={linha.chave}
                        className="calendario-ausencias__pessoa"
                      >
                        <th scope="row" className="calendario-ausencias__nome">
                          <span className="calendario-ausencias__rotulo">
                            {linha.rotulo}
                          </span>
                          {linha.detalhe ? (
                            <span className="calendario-ausencias__detalhe">
                              {linha.detalhe}
                            </span>
                          ) : null}
                        </th>
                        <td colSpan={n} className="calendario-ausencias__faixa">
                          {linha.barras.map((b) => (
                            <button
                              key={b.chave}
                              type="button"
                              className={[
                                "calendario-ausencias__barra",
                                `calendario-ausencias__barra--${b.grupo}`,
                                b.continuaAntes
                                  ? "calendario-ausencias__barra--antes"
                                  : "",
                                b.continuaDepois
                                  ? "calendario-ausencias__barra--depois"
                                  : "",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              style={estiloDaBarra(b)}
                              aria-label={rotuloDaBarra(b, linha.rotulo)}
                              title={rotuloDaBarra(b, linha.rotulo)}
                              onClick={(e) =>
                                onAbrirAusencia(b, e.currentTarget)
                              }
                            >
                              {linha.tipo === "coletiva" ? (
                                <span className="calendario-ausencias__texto-da-barra">
                                  {linha.rotulo}
                                </span>
                              ) : null}
                            </button>
                          ))}
                        </td>
                      </tr>
                    ))
                  : null}
              </tbody>
            );
          })}
        </table>
      </div>
    </div>
  );
}
