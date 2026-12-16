/**
 * T258 — "Descontar na folha?": a falta sem justificativa entra na folha do
 * mês com o descanso da semana (DSR). Aqui só os dias: o valor depende do
 * salário e aparece na folha, para quem pode ver.
 */
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../../format/data";
import { plural } from "../../../format/plural";
import type { SimulacaoDeAusencia } from "./tiposAusencia";

type Desconto = NonNullable<SimulacaoDeAusencia["descontoDaFalta"]>;

/** "A, B e C". */
const emLista = (itens: readonly string[]) =>
  itens.length < 2
    ? (itens[0] ?? "")
    : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;

/** Quantos dias de descanso se perdem (o domingo e os feriados da semana). */
export function diasDeDescanso(d: Desconto): number {
  return d.descansos.reduce((n, s) => n + 1 + s.feriados.length, 0);
}

export function PerguntaDoDesconto({
  base,
  desconto,
  descontar,
  dsr,
  onDescontar,
  onDsr,
}: {
  readonly base: string;
  readonly desconto: Desconto;
  readonly descontar: boolean;
  readonly dsr: boolean;
  readonly onDescontar: (v: boolean) => void;
  readonly onDsr: (v: boolean) => void;
}) {
  if (desconto.dias.length === 0)
    return (
      <p className="ausencias-gaveta__ajuda" role="note">
        Não há dia de trabalho nesse período: nada a descontar na folha.
      </p>
    );
  const dias = plural(desconto.dias.length, "dia de falta", "dias de falta");
  const descansos = diasDeDescanso(desconto);
  const total = desconto.dias.length + (dsr ? descansos : 0);
  const feriados = desconto.descansos.flatMap((s) => s.feriados);
  return (
    <div className="ausencias-gaveta__venda">
      <div className="ausencias-gaveta__venda-cabeca">
        <span className="ausencias-gaveta__venda-texto">
          <span
            className="ausencias-gaveta__escolha-titulo"
            id={`${base}-desconto`}
          >
            Descontar na folha?
          </span>
          <span className="ausencias-gaveta__ajuda">
            {!descontar
              ? "A falta fica registrada, sem desconto no salário."
              : `Entra na folha do mês: ${dias}${dsr && descansos > 0 ? ` e ${plural(descansos, "dia de descanso", "dias de descanso")}` : ""}, ${total === 1 ? "a" : "cada dia a"} 1/30 do salário.`}
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={descontar}
          aria-labelledby={`${base}-desconto`}
          className="ausencias-gaveta__interruptor"
          onClick={() => onDescontar(!descontar)}
        >
          <span aria-hidden="true" />
        </button>
      </div>
      {descontar ? (
        <>
          <label className="ausencias-gaveta__dsr">
            <input
              type="checkbox"
              checked={dsr}
              onChange={(e) => onDsr(e.target.checked)}
            />
            <span>
              <span>Descontar também o descanso da semana (DSR)</span>
              <span className="ausencias-gaveta__ajuda">
                {`Quem falta sem justificativa perde o descanso da semana${
                  feriados.length > 0
                    ? `, com ${feriados.length === 1 ? "o feriado" : "os feriados"} de ${emLista(feriados.map((f) => formatarDiaCivil(f).slice(0, 5)))}`
                    : ""
                }. Mais de uma falta na mesma semana perde um descanso só.`}
              </span>
            </span>
          </label>
          {desconto.folhasFechadas.length > 0 ? (
            <p className="ausencias-gaveta__ajuda" role="note">
              {`A folha de ${emLista(desconto.folhasFechadas.map((c) => formatarCompetenciaPorExtenso(c)))} já está fechada e não muda. Combine o desconto com a contabilidade.`}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
