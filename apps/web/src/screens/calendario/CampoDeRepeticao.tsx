/**
 * T234 (R-11) — Repetir: as predefinições (não se repete, todo dia útil,
 * toda semana no dia, a cada 15 dias, todo mês no dia, todo ano na data) e o
 * Personalizar (a cada 1–12 dias, semanas, meses ou anos; os dias da semana
 * na semanal, ao menos um; termina nunca, numa data ou depois de 1–500
 * vezes), com o resumo das datas logo abaixo.
 */
import { useState } from "react";
import type { RecorrenciaApi } from "../../api/calendarioClient";
import { ListaDeEscolha } from "../../ui";
import { ErroDoCampo } from "./CamposDoEvento";
import {
  errosDaRepeticao,
  LIMITES_DA_REPETICAO,
  NOME_DO_DIA_DA_SEMANA,
  opcoesDeRepeticao,
  personalizadaDe,
  predefinicaoDe,
  recorrenciaDaPredefinicao,
  recorrenciaDe,
  resumoDasDatas,
  type FrequenciaPersonalizada,
  type PredefinicaoDaRepeticao,
  type RepeticaoPersonalizada,
} from "./repeticaoDoCalendario";

const UNIDADES: readonly {
  readonly valor: FrequenciaPersonalizada;
  readonly um: string;
  readonly varios: string;
}[] = [
  { valor: "diaria", um: "dia", varios: "dias" },
  { valor: "semanal", um: "semana", varios: "semanas" },
  { valor: "mensal", um: "mês", varios: "meses" },
  { valor: "anual", um: "ano", varios: "anos" },
];

/** Segunda primeiro, como se lê a semana de trabalho. */
const ORDEM_DOS_DIAS = [1, 2, 3, 4, 5, 6, 0] as const;

export function CampoDeRepeticao({
  idBase,
  data,
  recorrencia,
  onMudar,
  erro,
  desabilitado = null,
}: {
  readonly idBase: string;
  /** A data do evento (a primeira da série). */
  readonly data: string;
  readonly recorrencia: RecorrenciaApi;
  readonly onMudar: (recorrencia: RecorrenciaApi) => void;
  readonly erro: string | undefined;
  /** Motivo de não repetir (ex.: Mural), à vista. */
  readonly desabilitado?: string | null;
}) {
  const predefinida = data ? predefinicaoDe(recorrencia, data) : "nenhuma";
  const [personalizando, setPersonalizando] = useState(
    predefinida === "personalizada",
  );
  const valor: PredefinicaoDaRepeticao = personalizando
    ? "personalizada"
    : predefinida;
  const p = personalizadaDe(recorrencia, data || "2000-01-02");
  const mudarP = (mudanca: Partial<RepeticaoPersonalizada>) =>
    onMudar(recorrenciaDe({ ...p, ...mudanca }));
  const erros = data ? errosDaRepeticao(recorrencia, data) : {};
  const resumo = data ? resumoDasDatas(data, recorrencia) : "";
  const idRotulo = `${idBase}-repetir-rotulo`;
  const idResumo = `${idBase}-repetir-resumo`;

  return (
    <div className="calendario-campo calendario-repeticao">
      <span id={idRotulo} className="calendario-campo__rotulo">
        Repetir
      </span>
      <ListaDeEscolha
        id={`${idBase}-repetir`}
        aria-labelledby={idRotulo}
        {...(resumo ? { "aria-describedby": idResumo } : {})}
        disabled={desabilitado !== null || !data}
        opcoes={opcoesDeRepeticao(data || "2000-01-02").map((o) => ({
          valor: o.valor,
          rotulo: o.rotulo,
        }))}
        valor={valor}
        onMudar={(v) => {
          const escolhida = v as PredefinicaoDaRepeticao;
          if (escolhida === "personalizada") {
            setPersonalizando(true);
            onMudar(recorrenciaDe(personalizadaDe(recorrencia, data)));
            return;
          }
          setPersonalizando(false);
          onMudar(recorrenciaDaPredefinicao(escolhida, data));
        }}
      />
      {desabilitado ? (
        <p className="calendario__suave">{desabilitado}</p>
      ) : null}

      {personalizando && desabilitado === null ? (
        <fieldset className="calendario-repeticao__personalizar">
          <legend className="calendario-oculto">
            Personalizar a repetição
          </legend>
          <div className="calendario-repeticao__linha">
            <label htmlFor={`${idBase}-intervalo`}>A cada</label>
            <input
              id={`${idBase}-intervalo`}
              className="calendario-repeticao__numero"
              type="number"
              inputMode="numeric"
              min={1}
              max={LIMITES_DA_REPETICAO.intervaloMaximo}
              value={Number.isFinite(p.intervalo) ? p.intervalo : ""}
              aria-invalid={erros.intervalo ? true : undefined}
              onChange={(e) =>
                mudarP({ intervalo: Math.trunc(Number(e.target.value)) })
              }
            />
            <ListaDeEscolha
              aria-label="Unidade da repetição"
              opcoes={UNIDADES.map((u) => ({
                valor: u.valor,
                rotulo: p.intervalo === 1 ? u.um : u.varios,
              }))}
              valor={p.frequencia}
              onMudar={(f) =>
                mudarP({ frequencia: f as FrequenciaPersonalizada })
              }
            />
          </div>
          {erros.intervalo ? (
            <ErroDoCampo
              id={`${idBase}-intervalo-erro`}
              mensagem={erros.intervalo}
            />
          ) : null}

          {p.frequencia === "semanal" ? (
            <div
              className="calendario-repeticao__dias"
              role="group"
              aria-label="Dias da semana"
            >
              {ORDEM_DOS_DIAS.map((d) => {
                const marcado = p.dias.includes(d);
                const nome = NOME_DO_DIA_DA_SEMANA[d]!;
                return (
                  <button
                    key={d}
                    type="button"
                    className="calendario-repeticao__dia"
                    aria-pressed={marcado}
                    aria-label={nome}
                    onClick={() =>
                      mudarP({
                        dias: marcado
                          ? p.dias.filter((x) => x !== d)
                          : [...p.dias, d],
                      })
                    }
                  >
                    {nome.charAt(0).toUpperCase()}
                  </button>
                );
              })}
            </div>
          ) : null}
          {erros.dias ? (
            <ErroDoCampo id={`${idBase}-dias-erro`} mensagem={erros.dias} />
          ) : null}

          <fieldset className="calendario-repeticao__fim">
            <legend className="calendario-campo__rotulo">Termina</legend>
            <label className="calendario-campo__marcar">
              <input
                type="radio"
                name={`${idBase}-fim`}
                checked={p.fim === "nunca"}
                onChange={() => mudarP({ fim: "nunca" })}
              />
              Nunca (a série vai por 2 anos)
            </label>
            <div className="calendario-repeticao__linha">
              <label className="calendario-campo__marcar">
                <input
                  type="radio"
                  name={`${idBase}-fim`}
                  checked={p.fim === "data"}
                  onChange={() => mudarP({ fim: "data" })}
                />
                Em
              </label>
              <input
                type="date"
                className="calendario-repeticao__data"
                aria-label="Data final da repetição"
                value={p.ate}
                disabled={p.fim !== "data"}
                aria-invalid={erros.ate ? true : undefined}
                onChange={(e) => mudarP({ fim: "data", ate: e.target.value })}
              />
            </div>
            <div className="calendario-repeticao__linha">
              <label className="calendario-campo__marcar">
                <input
                  type="radio"
                  name={`${idBase}-fim`}
                  checked={p.fim === "vezes"}
                  onChange={() => mudarP({ fim: "vezes" })}
                />
                Depois de
              </label>
              <input
                type="number"
                inputMode="numeric"
                className="calendario-repeticao__numero"
                aria-label="Número de vezes"
                min={1}
                max={LIMITES_DA_REPETICAO.maxVezes}
                value={Number.isFinite(p.vezes) ? p.vezes : ""}
                disabled={p.fim !== "vezes"}
                aria-invalid={erros.vezes ? true : undefined}
                onChange={(e) =>
                  mudarP({
                    fim: "vezes",
                    vezes: Math.trunc(Number(e.target.value)),
                  })
                }
              />
              <span>{p.vezes === 1 ? "vez" : "vezes"}</span>
            </div>
          </fieldset>
          {erros.ate ? (
            <ErroDoCampo id={`${idBase}-ate-erro`} mensagem={erros.ate} />
          ) : null}
          {erros.vezes ? (
            <ErroDoCampo id={`${idBase}-vezes-erro`} mensagem={erros.vezes} />
          ) : null}
        </fieldset>
      ) : null}

      {resumo ? (
        <p
          id={idResumo}
          className="calendario-repeticao__resumo"
          aria-live="polite"
        >
          {resumo}
        </p>
      ) : null}
      {erro && Object.keys(erros).length === 0 ? (
        <ErroDoCampo id={`${idBase}-repetir-erro`} mensagem={erro} />
      ) : null}
    </div>
  );
}
