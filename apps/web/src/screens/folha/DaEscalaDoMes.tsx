/**
 * T258 (P-41) — "Da escala do mês": o que a escala publicada sugere para a
 * folha (dias, feriado, noturno, DSR do noturno e sobreaviso). Nada entra
 * sozinho: "Usar" grava na coluna; sem coluna para receber, "Copiar".
 */
import { useEffect, useState } from "react";
import type {
  ClienteDaFolha,
  EscalaDaPessoa,
  PreviaDaPessoa,
  RubricaDaFolha,
  SugestaoDaEscala,
} from "../../api/folhaClient";
import { Button } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaDoInstante,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";

/** Livre, já lançada com o valor sugerido ou com outro valor. */
export function estadoDaSugestao(
  s: SugestaoDaEscala,
  celulas: PreviaDaPessoa["celulas"],
): "livre" | "lancada" | "ajustada" {
  const atual = s.coluna ? (celulas[s.coluna.rubricaId]?.centavos ?? 0) : 0;
  return atual === 0 ? "livre" : atual === s.centavos ? "lancada" : "ajustada";
}

export function DaEscalaDoMes({
  cliente,
  previa,
  editar,
  ocupado,
  onUsar,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly previa: PreviaDaPessoa;
  readonly editar: boolean;
  readonly ocupado: boolean;
  readonly onUsar: (c: RubricaDaFolha, s: SugestaoDaEscala) => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const { folhaId, versao } = previa;
  const { folhaPessoaId } = previa.pessoa;
  const [escala, setEscala] = useState<EscalaDaPessoa | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  // A versão muda a cada valor gravado: a sugestão acompanha.
  useEffect(() => {
    let vivo = true;
    cliente
      .escalaDaPessoa(folhaId, folhaPessoaId)
      .then((r) => {
        if (!vivo) return;
        setEscala(r.escala);
        setFalhou(false);
      })
      .catch(() => vivo && setFalhou(true));
    return () => {
      vivo = false;
    };
  }, [cliente, folhaId, folhaPessoaId, versao, tentativa]);

  const mes = formatarCompetenciaPorExtenso(previa.competencia);

  async function copiar(valor: string) {
    try {
      await navigator.clipboard.writeText(valor);
      onAviso(`Copiado: ${valor}`);
    } catch {
      onAviso(
        "Não foi possível copiar. Selecione o número e copie à mão.",
        "erro",
      );
    }
  }

  if (falhou)
    return (
      <section
        className="folha__lateral-cartao"
        aria-labelledby="pessoa-escala"
      >
        <div className="folha__secao-titulo">
          <h2 id="pessoa-escala">{`Da escala de ${mes}`}</h2>
        </div>
        <p className="folha__suave">Não foi possível ler a escala publicada.</p>
        <div>
          <Button
            variant="secondary"
            onClick={() => setTentativa((n) => n + 1)}
          >
            Tentar de novo
          </Button>
        </div>
      </section>
    );
  // Sem escala publicada no mês, não há o que sugerir.
  if (!escala) return null;

  return (
    <section className="folha__lateral-cartao" aria-labelledby="pessoa-escala">
      <div>
        <div className="folha__secao-titulo">
          <h2 id="pessoa-escala">{`Da escala de ${mes}`}</h2>
        </div>
        <p className="folha__suave">
          {`Publicada em ${formatarDiaDoInstante(escala.publicadaEm)} · são sugestões`}
        </p>
      </div>
      <ul className="folha__sugestoes">
        {escala.sugestoes.map((s) => {
          const coluna = s.coluna
            ? previa.colunas.find((c) => c.id === s.coluna!.rubricaId)
            : undefined;
          const estado = estadoDaSugestao(s, previa.celulas);
          const valor =
            s.centavos === null ? null : formatarCentavos(s.centavos);
          return (
            <li key={s.id}>
              <span className="folha__item">
                <span className="folha__sugestao-topo">
                  {s.rotulo} <strong>{s.quantidade}</strong>
                </span>
                {valor ? (
                  <strong className="folha__sugestao-valor">{valor}</strong>
                ) : null}
                <span className="folha__suave">{s.detalhe}</span>
              </span>
              {!editar || !valor || !s.centavos ? null : coluna ? (
                estado === "livre" ? (
                  <Button
                    variant="secondary"
                    disabled={ocupado}
                    aria-label={`Usar ${valor} em ${coluna.nome}`}
                    onClick={() => onUsar(coluna, s)}
                  >
                    Usar
                  </Button>
                ) : (
                  <span
                    className={
                      estado === "lancada"
                        ? "folha__sugestao-lancada"
                        : "folha__suave"
                    }
                    title={
                      estado === "ajustada"
                        ? `${coluna.nome} já tem outro valor`
                        : undefined
                    }
                  >
                    {estado === "lancada" ? "Lançado" : "Já tem outro valor"}
                  </span>
                )
              ) : (
                <Button
                  variant="secondary"
                  aria-label={`Copiar ${valor}: ${s.rotulo}`}
                  // Só o número, para colar em outra planilha.
                  onClick={() => void copiar(valor.replace(/^R\$\s*/, ""))}
                >
                  Copiar
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="folha__suave">
        A escala é o planejado. Confira com as horas reais antes de usar.
        {editar && escala.sugestoes.some((s) => s.centavos && !s.coluna)
          ? " “Copiar” aparece quando a folha não tem uma coluna visível para o valor."
          : ""}
      </p>
      {editar ? (
        <a className="folha__link" href="#/pessoas/escala">
          Abrir a escala de trabalho
        </a>
      ) : null}
    </section>
  );
}
