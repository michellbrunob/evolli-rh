/**
 * T234 (R-05) — a visão Mês: semanas completas, até 5 linhas por dia
 * (eventos com hora e "+N eventos", Fora, prazos, aniversários, DP e datas),
 * fim de semana com fundo diferente, feriado listrado com o nome ao lado do
 * número, hoje em destaque e os dias de fora do mês apagados.
 *
 * Clicar na célula cria (quem edita) ou abre o dia (quem só lê); o número
 * abre o dia; cada linha abre o evento ou o dia na camada dela.
 */
import type { MouseEvent } from "react";
import type { EventoDoCalendarioApi } from "../../api/calendarioClient";
import { diaPorExtensoComSemana, numeroDoDia } from "../../format/data";
import {
  dadosDoDia,
  ehFimDeSemana,
  linhasDaCelula,
  mesDe,
  nomeDosFeriados,
  nomesDosDias,
  semanasDoMes,
  type DadosVisiveis,
  type LinhaDaCelula,
} from "./regrasDoCalendario";
import type { SecaoDoDia } from "./JanelaDoDia";

export interface VisaoMesProps {
  readonly mes: string;
  readonly hoje: string;
  readonly inicioSemana: 0 | 1;
  readonly dados: DadosVisiveis;
  readonly podeEditar: boolean;
  readonly onAbrirDia: (dia: string, secao?: SecaoDoDia) => void;
  readonly onAbrirEvento: (
    evento: EventoDoCalendarioApi,
    origem: HTMLElement | null,
  ) => void;
  /** Clique na célula de quem edita: a criação rápida ancorada (R-10). */
  readonly onCriarNoDia: (dia: string, origem: HTMLElement) => void;
}

const CAMADA_DA_LINHA: Readonly<Record<LinhaDaCelula["tipo"], string>> = {
  evento: "agenda",
  "mais-eventos": "agenda",
  fora: "ausencias",
  prazos: "prazos",
  aniversarios: "aniversarios",
  dp: "dp",
  datas: "datas",
  mais: "neutra",
};

export function VisaoMes({
  mes,
  hoje,
  inicioSemana,
  dados,
  podeEditar,
  onAbrirDia,
  onAbrirEvento,
  onCriarNoDia,
}: VisaoMesProps) {
  const semanas = semanasDoMes(mes, inicioSemana);
  const nomes = nomesDosDias(inicioSemana);

  const abrirLinha = (
    dia: string,
    linha: LinhaDaCelula,
    origem: HTMLElement,
  ) => {
    if (linha.tipo === "evento") onAbrirEvento(linha.evento, origem);
    else if (linha.tipo === "mais-eventos") onAbrirDia(dia, "agenda");
    else if (linha.tipo === "mais") onAbrirDia(dia);
    else onAbrirDia(dia, linha.tipo);
  };

  return (
    <table className="calendario-mes">
      <caption className="calendario-oculto">
        Calendário do mês, uma semana por linha
      </caption>
      <thead>
        <tr>
          {nomes.map((n) => (
            <th key={n.curto} scope="col">
              <abbr title={n.longo}>{n.curto}</abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {semanas.map((semana) => (
          <tr key={semana[0]}>
            {semana.map((dia) => {
              const doDia = dadosDoDia(dados, dia);
              const linhas = linhasDaCelula(doDia);
              const feriado = nomeDosFeriados(doDia);
              const classes = [
                "calendario-mes__dia",
                mesDe(dia) !== mes ? "calendario-mes__dia--fora-do-mes" : "",
                ehFimDeSemana(dia) ? "calendario-mes__dia--fim-de-semana" : "",
                feriado ? "calendario-mes__dia--feriado" : "",
                dia === hoje ? "calendario-mes__dia--hoje" : "",
                podeEditar ? "calendario-mes__dia--cria" : "",
              ]
                .filter(Boolean)
                .join(" ");
              const extenso = diaPorExtensoComSemana(dia);
              return (
                <td
                  key={dia}
                  className={classes}
                  data-dia={dia}
                  onClick={(e) =>
                    podeEditar
                      ? onCriarNoDia(dia, e.currentTarget)
                      : onAbrirDia(dia)
                  }
                >
                  <div className="calendario-mes__topo">
                    <button
                      type="button"
                      className="calendario-mes__numero"
                      aria-label={`Abrir o dia: ${extenso}${dia === hoje ? " (hoje)" : ""}${feriado ? `, ${feriado}` : ""}`}
                      aria-current={dia === hoje ? "date" : undefined}
                      onClick={(e: MouseEvent) => {
                        e.stopPropagation();
                        onAbrirDia(dia);
                      }}
                    >
                      {numeroDoDia(dia)}
                    </button>
                    {feriado ? (
                      <span className="calendario-mes__feriado" title={feriado}>
                        {feriado}
                      </span>
                    ) : null}
                  </div>
                  {linhas.length > 0 ? (
                    <ul className="calendario-mes__linhas">
                      {linhas.map((linha, i) => (
                        <li key={`${linha.tipo}-${i}`}>
                          <button
                            type="button"
                            className={`calendario-linha calendario-linha--${CAMADA_DA_LINHA[linha.tipo]}${
                              linha.tipo === "evento" && linha.evento.concluida
                                ? " calendario-linha--concluida"
                                : ""
                            }`}
                            title={linha.texto}
                            onClick={(e) => {
                              e.stopPropagation();
                              abrirLinha(dia, linha, e.currentTarget);
                            }}
                          >
                            {linha.tipo === "evento" && linha.hora ? (
                              <span className="calendario-linha__hora">
                                {linha.hora}
                              </span>
                            ) : null}
                            <span className="calendario-linha__texto">
                              {linha.texto}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
