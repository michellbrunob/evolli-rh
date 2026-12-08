/**
 * T234 (R-08) — o resumo da ausência, ancorado na barra: o tipo, o período,
 * os dias corridos, o dia da volta (próximo dia útil, pulando fim de semana
 * e feriado, com a observação do feriado), o pico do departamento no
 * período, **Abrir na ficha** e **Editar** (o registro de ausência em
 * edição). Na barra única das iguais, a lista de quem está nela.
 */
import type {
  DepartamentoDoQuadroApi,
  FeriadoApi,
  ForaApi,
} from "../../api/calendarioClient";
import { diaPorExtensoComSemana, formatarDiaCivil } from "../../format/data";
import { plural } from "../../format/plural";
import { Button } from "../../ui";
import { IconeEditar, IconePerfil } from "../../ui/icones";
import { JanelaAncorada, type OrigemDaJanela } from "./JanelaAncorada";
import { resumoDaAusencia, type BarraDaAusencia } from "./regrasDasAusencias";
import {
  ROTULO_DO_GRUPO,
  rotuloDoTipoDeAusencia,
  SEM_DEPARTAMENTO,
} from "./regrasDoCalendario";

export interface ResumoDaAusenciaProps {
  readonly barra: BarraDaAusencia;
  readonly origem: OrigemDaJanela;
  /** Todas as ausências do período (para o pico do departamento). */
  readonly todas: readonly ForaApi[];
  readonly departamentos: readonly DepartamentoDoQuadroApi[];
  readonly limitePct: number;
  readonly feriados: readonly FeriadoApi[];
  readonly podeEditar: boolean;
  readonly onAbrirFicha: ((colaboradorId: string) => void) | undefined;
  readonly onEditar: (ausencia: ForaApi) => void;
  readonly onFechar: () => void;
}

export function ResumoDaAusenciaAncorado({
  barra,
  origem,
  todas,
  departamentos,
  limitePct,
  feriados,
  podeEditar,
  onAbrirFicha,
  onEditar,
  onFechar,
}: ResumoDaAusenciaProps) {
  const f = barra.ausencias[0]!;
  const varias = barra.ausencias.length > 1;
  const r = resumoDaAusencia(f, todas, departamentos, limitePct, feriados);
  const titulo = varias
    ? `${plural(barra.ausencias.length, "pessoa", "pessoas")} · ${ROTULO_DO_GRUPO[barra.grupo]}`
    : f.nome;

  return (
    <JanelaAncorada
      origem={origem}
      titulo={titulo}
      onFechar={onFechar}
      className="calendario-resumo-ausencia"
      {...(!varias && (onAbrirFicha || podeEditar)
        ? {
            rodape: (
              <>
                {onAbrirFicha ? (
                  <Button onClick={() => onAbrirFicha(f.colaboradorId)}>
                    <IconePerfil tamanho={16} />
                    Abrir na ficha
                  </Button>
                ) : null}
                {podeEditar ? (
                  <Button variant="primary" onClick={() => onEditar(f)}>
                    <IconeEditar tamanho={16} />
                    Editar
                  </Button>
                ) : null}
              </>
            ),
          }
        : {})}
    >
      <p className="calendario-detalhe__origem">
        <span
          className={`calendario-ausencias__cor calendario-ausencias__cor--${barra.grupo}`}
          aria-hidden="true"
        />
        {varias ? ROTULO_DO_GRUPO[barra.grupo] : rotuloDoTipoDeAusencia(f.tipo)}{" "}
        · {f.departamento ?? SEM_DEPARTAMENTO}
      </p>
      <dl className="calendario-detalhe__dados">
        <div>
          <dt>Período</dt>
          <dd>{r.periodo}</dd>
        </div>
        {r.diasCorridos !== null ? (
          <div>
            <dt>Dias corridos</dt>
            <dd>{plural(r.diasCorridos, "dia", "dias")}</dd>
          </div>
        ) : null}
        {r.volta !== null ? (
          <div>
            <dt>Volta</dt>
            <dd>
              {diaPorExtensoComSemana(r.volta)} ({formatarDiaCivil(r.volta)})
              {r.observacaoDaVolta ? (
                <span className="calendario-resumo-ausencia__nota">
                  {r.observacaoDaVolta}
                </span>
              ) : null}
            </dd>
          </div>
        ) : null}
        {r.pico !== null ? (
          <div>
            <dt>Pico do departamento</dt>
            <dd>
              {r.pico.ativos !== null
                ? `${r.pico.pessoas} de ${plural(r.pico.ativos, "pessoa", "pessoas")}`
                : plural(r.pico.pessoas, "pessoa", "pessoas")}{" "}
              fora em {formatarDiaCivil(r.pico.dia)}
              {r.pico.acima ? (
                <span className="calendario-resumo-ausencia__acima">
                  Acima do limite de {limitePct}%
                </span>
              ) : null}
            </dd>
          </div>
        ) : null}
        {varias ? (
          <div>
            <dt>Quem está</dt>
            <dd>
              <ul className="calendario-detalhe__pessoas">
                {barra.ausencias.map((a) => (
                  <li key={a.ausenciaId}>{a.nome}</li>
                ))}
              </ul>
            </dd>
          </div>
        ) : null}
      </dl>
    </JanelaAncorada>
  );
}
