/**
 * T258 — as janelas da planilha da folha: filtros, remover pessoas e
 * aplicar o mesmo valor numa coluna para quem está marcado.
 */
import { useId, useState } from "react";
import type { LinhaDaPlanilha, RubricaDaFolha } from "../../api/folhaClient";
import { Button, FormField, Modal } from "../../components";
import { formatarCompetenciaPorExtenso } from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import { rotuloDoVinculo } from "../portal/textosDoPortal";
import { pessoasNoTexto } from "./comunsDaFolha";
import {
  type Filtros,
  SEM_CENTRO,
  SEM_DEPARTAMENTO,
  SEM_FILTROS,
  type SituacaoNaFolha,
  erroDaCelula,
  formatarQuantidade,
  lerValorDaCelula,
  quantosFiltros,
} from "./regrasDaPlanilha";

const SITUACOES: readonly {
  readonly valor: SituacaoNaFolha;
  readonly rotulo: string;
}[] = [
  { valor: "zerado", rotulo: "Com líquido zerado" },
  { valor: "admitido", rotulo: "Admitidos no mês" },
];

const alternar = <T,>(lista: readonly T[], v: T): readonly T[] =>
  lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v];

export function GavetaDeFiltros({
  linhas,
  filtros,
  quantos,
  onAplicar,
  onFechar,
}: {
  readonly linhas: readonly LinhaDaPlanilha[];
  readonly filtros: Filtros;
  /** Quantas pessoas sobram com este rascunho. */
  readonly quantos: (f: Filtros) => number;
  readonly onAplicar: (f: Filtros) => void;
  readonly onFechar: () => void;
}) {
  const [f, setF] = useState(filtros);
  const departamentos = [
    ...new Set(linhas.map((l) => l.departamento ?? SEM_DEPARTAMENTO)),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const centros = [
    ...new Set(linhas.map((l) => l.centroDeCusto ?? SEM_CENTRO)),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const tipos = [...new Set(linhas.map((l) => l.tipoVinculo))].sort();
  const n = quantos(f);
  return (
    <Modal
      aberto
      posicao="lateral"
      titulo="Filtros"
      descricao="Mostra só uma parte das pessoas. Os totais continuam somando a folha inteira."
      onFechar={onFechar}
      rodape={
        <>
          <Button
            variant="secondary"
            disabled={quantosFiltros(f) === 0}
            onClick={() => setF(SEM_FILTROS)}
          >
            Limpar filtros
          </Button>
          <Button onClick={() => onAplicar(f)}>
            {`Mostrar ${pessoasNoTexto(n)}`}
          </Button>
        </>
      }
    >
      <div className="folha__painel">
        <fieldset className="folha__filtro">
          <legend>Departamento</legend>
          {departamentos.map((d) => (
            <label key={d}>
              <input
                type="checkbox"
                checked={f.departamentos.includes(d)}
                onChange={() =>
                  setF({ ...f, departamentos: alternar(f.departamentos, d) })
                }
              />
              {d}
            </label>
          ))}
        </fieldset>
        {centros.length > 1 ? (
          <fieldset className="folha__filtro">
            <legend>Centro de custo</legend>
            {centros.map((c) => (
              <label key={c}>
                <input
                  type="checkbox"
                  checked={f.centros.includes(c)}
                  onChange={() =>
                    setF({ ...f, centros: alternar(f.centros, c) })
                  }
                />
                {c}
              </label>
            ))}
          </fieldset>
        ) : null}
        <div
          className="folha__filtro"
          role="group"
          aria-label="Tipo de contratação"
        >
          <strong>Tipo de contratação</strong>
          <div className="folha__pilulas">
            {tipos.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={f.tipos.includes(t)}
                onClick={() => setF({ ...f, tipos: alternar(f.tipos, t) })}
              >
                {rotuloDoVinculo(t)}
              </button>
            ))}
          </div>
        </div>
        <div
          className="folha__filtro"
          role="group"
          aria-label="Situação na folha"
        >
          <strong>Situação na folha</strong>
          <div className="folha__pilulas">
            {SITUACOES.map((s) => (
              <button
                key={s.valor}
                type="button"
                aria-pressed={f.situacoes.includes(s.valor)}
                onClick={() =>
                  setF({ ...f, situacoes: alternar(f.situacoes, s.valor) })
                }
              >
                {s.rotulo}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function JanelaDeRemover({
  competencia,
  linhas,
  ocupado,
  onFechar,
  onRemover,
}: {
  readonly competencia: string;
  readonly linhas: readonly LinhaDaPlanilha[];
  readonly ocupado: boolean;
  readonly onFechar: () => void;
  readonly onRemover: () => void;
}) {
  return (
    <Modal
      aberto
      titulo={
        linhas.length === 1
          ? `Remover ${linhas[0]!.nome} desta folha?`
          : `Remover ${linhas.length} pessoas desta folha?`
      }
      descricao={`Sai só da folha de ${formatarCompetenciaPorExtenso(competencia)}. O cadastro e as outras folhas não mudam, e dá para incluir de novo.`}
      onFechar={onFechar}
      bloqueado={ocupado}
      rodape={
        <>
          <Button variant="secondary" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </Button>
          <Button
            className="folha__botao-perigo"
            aria-busy={ocupado || undefined}
            disabled={ocupado}
            onClick={onRemover}
          >
            Remover da folha
          </Button>
        </>
      }
    >
      <ul className="folha__lista" aria-label="Quem sai da folha">
        {linhas.map((l) => (
          <li key={l.folhaPessoaId}>
            <span className="folha__item">
              <strong>{l.nome}</strong>
              <span className="folha__suave">{l.cargo ?? "Sem cargo"}</span>
            </span>
            <span>{formatarCentavos(l.totais.liquido)}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

export function JanelaDeAplicar({
  colunas,
  linhas,
  onFechar,
  onAplicar,
}: {
  /** As colunas que se digitam. */
  readonly colunas: readonly RubricaDaFolha[];
  readonly linhas: readonly LinhaDaPlanilha[];
  readonly onFechar: () => void;
  readonly onAplicar: (rubricaId: string, centavos: number) => void;
}) {
  const id = useId();
  const [rubricaId, setRubricaId] = useState("");
  const [texto, setTexto] = useState("");
  const [tentou, setTentou] = useState(false);
  const coluna = colunas.find((c) => c.id === rubricaId);
  const valor = lerValorDaCelula(texto);
  const limite = texto.trim() === "" ? null : erroDaCelula(texto);
  const invalido = texto.trim() === "" || valor === null || limite !== null;
  const mudam = coluna
    ? linhas.filter((l) => l.celulas[coluna.id]?.editavel).length
    : 0;
  const ficam = linhas.length - mudam;
  return (
    <Modal
      aberto
      titulo="Aplicar valor numa coluna"
      descricao={`O mesmo valor para ${plural(linhas.length, "pessoa marcada", "pessoas marcadas")}. Troca o que já estiver na célula.`}
      onFechar={onFechar}
      alterado={texto !== ""}
      rodape={
        <>
          <Button variant="secondary" onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            onClick={() => {
              setTentou(true);
              if (!coluna || invalido || mudam === 0) return;
              onAplicar(coluna.id, valor);
            }}
          >
            Aplicar
          </Button>
        </>
      }
    >
      <div className="folha__painel">
        <FormField
          id={`${id}-coluna`}
          label="Coluna"
          required
          {...(tentou && !coluna ? { error: "Escolha a coluna." } : {})}
        >
          {(control) => (
            <select
              {...control}
              value={rubricaId}
              onChange={(e) => setRubricaId(e.target.value)}
            >
              <option value="">Escolha</option>
              {colunas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          )}
        </FormField>
        <FormField
          id={`${id}-valor`}
          label={coluna?.formato === "quantidade" ? "Quantidade" : "Valor"}
          required
          {...(tentou && invalido
            ? { error: limite ?? "Informe um valor. Para zerar, digite 0." }
            : {})}
        >
          {(control) => (
            <input
              {...control}
              inputMode="decimal"
              placeholder="0,00"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          )}
        </FormField>
        {coluna && !invalido ? (
          <p className="folha__nota">
            <span>
              {mudam === 0
                ? "Ninguém marcado aceita valor nesta coluna."
                : `${coluna.nome} passa a ${coluna.formato === "quantidade" ? formatarQuantidade(valor) : formatarCentavos(valor)} para ${pessoasNoTexto(mudam)}.${ficam > 0 ? ` ${pessoasNoTexto(ficam)} com mais de um lançamento ou valor do cadastro não ${ficam === 1 ? "muda" : "mudam"}.` : ""}`}
            </span>
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
