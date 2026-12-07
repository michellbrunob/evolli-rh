/**
 * T234 (R-10, R-14) — os campos do evento, os mesmos na criação rápida e na
 * janela completa: título, tipo (com "Ausência", que abre o registro de
 * ausência), quando (data ou prazo, início, fim, dia inteiro), local ou link,
 * quem vê (com as travas do Mural) e o bloco do limite de 20 eventos do Mural.
 */
import { useState, type ReactNode } from "react";
import type {
  MuralNoCalendarioApi,
  TipoDoEvento,
  VisibilidadeDoEvento,
} from "../../api/calendarioClient";
import { FormField } from "../../components";
import { formatarDiaCivil } from "../../format/data";
import { plural } from "../../format/plural";
import { Button } from "../../ui";
import { IconeAviso } from "../../ui/icones";
import {
  ROTULO_DE_QUEM_VE,
  ROTULO_DO_TIPO_DE_EVENTO,
} from "./regrasDoCalendario";
import {
  comData,
  comDiaInteiro,
  comInicio,
  LIMITES_DO_EVENTO,
  type ErrosDoEvento,
  type RascunhoDoEvento,
} from "./regrasDoEvento";
import { SEM_REPETICAO } from "./repeticaoDoCalendario";

const TIPOS: readonly TipoDoEvento[] = ["reuniao", "evento", "tarefa"];
const QUEM_VE: readonly VisibilidadeDoEvento[] = [
  "privado",
  "equipe",
  "empresa",
];

/** Um grupo de opções em pílulas (rádios nativos, com o rótulo à vista). */
function Pilulas<T extends string>({
  legenda,
  nome,
  opcoes,
  valor,
  onMudar,
  extra,
  ajuda,
  erro,
}: {
  readonly legenda: string;
  readonly nome: string;
  readonly opcoes: readonly {
    readonly valor: T;
    readonly rotulo: string;
    readonly desabilitada?: boolean;
  }[];
  readonly valor: T;
  readonly onMudar: (valor: T) => void;
  readonly extra?: ReactNode;
  readonly ajuda?: string | null;
  readonly erro?: string | undefined;
}) {
  const idAjuda = `${nome}-ajuda`;
  const idErro = `${nome}-erro`;
  const descrito = [ajuda ? idAjuda : "", erro ? idErro : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <fieldset
      className="calendario-campo calendario-pilulas"
      {...(descrito ? { "aria-describedby": descrito } : {})}
    >
      <legend className="calendario-campo__rotulo">{legenda}</legend>
      <div className="calendario-pilulas__opcoes">
        {opcoes.map((o) => (
          <label
            key={o.valor}
            className={`calendario-pilula${o.desabilitada ? " calendario-pilula--desabilitada" : ""}`}
          >
            <input
              type="radio"
              className="calendario-oculto"
              name={nome}
              value={o.valor}
              checked={valor === o.valor}
              disabled={o.desabilitada}
              onChange={() => onMudar(o.valor)}
            />
            {o.rotulo}
          </label>
        ))}
        {extra}
      </div>
      {ajuda ? (
        <p id={idAjuda} className="calendario__suave">
          {ajuda}
        </p>
      ) : null}
      {erro ? <ErroDoCampo id={idErro} mensagem={erro} /> : null}
    </fieldset>
  );
}

export function ErroDoCampo({
  id,
  mensagem,
}: {
  readonly id: string;
  readonly mensagem: string;
}) {
  return (
    <p id={id} className="evolli-field__error" role="alert">
      <span className="evolli-field__error-icon" aria-hidden="true">
        !
      </span>
      <span>{mensagem}</span>
    </p>
  );
}

export function CampoTitulo({
  idBase,
  rascunho,
  onMudar,
  erro,
  focoInicial = false,
}: {
  readonly idBase: string;
  readonly rascunho: RascunhoDoEvento;
  readonly onMudar: (r: RascunhoDoEvento) => void;
  readonly erro: string | undefined;
  readonly focoInicial?: boolean;
}) {
  const limite =
    rascunho.visibilidade === "empresa"
      ? LIMITES_DO_EVENTO.tituloNoMural
      : LIMITES_DO_EVENTO.titulo;
  return (
    <FormField
      id={`${idBase}-titulo`}
      label="Título"
      required
      help={`Até ${limite} caracteres.`}
      {...(erro ? { error: erro } : {})}
    >
      {(control) => (
        <input
          {...control}
          type="text"
          autoComplete="off"
          value={rascunho.titulo}
          {...(focoInicial ? { "data-foco-inicial": "" } : {})}
          onChange={(e) => onMudar({ ...rascunho, titulo: e.target.value })}
        />
      )}
    </FormField>
  );
}

export function CampoTipo({
  idBase,
  rascunho,
  onTipo,
  onAusencia,
}: {
  readonly idBase: string;
  readonly rascunho: RascunhoDoEvento;
  readonly onTipo: (tipo: TipoDoEvento) => void;
  /** "Ausência" abre o registro de ausência de Férias e ausências (R-19). */
  readonly onAusencia?: (() => void) | undefined;
}) {
  return (
    <Pilulas
      legenda="Tipo"
      nome={`${idBase}-tipo`}
      opcoes={TIPOS.map((t) => ({
        valor: t,
        rotulo: ROTULO_DO_TIPO_DE_EVENTO[t],
      }))}
      valor={rascunho.tipo}
      onMudar={onTipo}
      extra={
        onAusencia ? (
          <button
            type="button"
            className="calendario-pilula calendario-pilula--acao"
            onClick={onAusencia}
          >
            Ausência
          </button>
        ) : null
      }
    />
  );
}

export function CamposDoQuando({
  idBase,
  rascunho,
  onMudar,
  erros,
}: {
  readonly idBase: string;
  readonly rascunho: RascunhoDoEvento;
  readonly onMudar: (r: RascunhoDoEvento) => void;
  readonly erros: ErrosDoEvento;
}) {
  const tarefa = rascunho.tipo === "tarefa";
  return (
    <div className="calendario-campos-do-quando">
      <FormField
        id={`${idBase}-data`}
        label={tarefa ? "Prazo" : "Data"}
        required
        {...(erros.data ? { error: erros.data } : {})}
      >
        {(control) => (
          <input
            {...control}
            type="date"
            value={rascunho.data}
            onChange={(e) => onMudar(comData(rascunho, e.target.value))}
          />
        )}
      </FormField>
      {tarefa ? null : (
        <>
          <label className="calendario-campo__marcar">
            <input
              type="checkbox"
              checked={rascunho.diaInteiro}
              onChange={(e) =>
                onMudar(comDiaInteiro(rascunho, e.target.checked))
              }
            />
            Dia inteiro
          </label>
          {rascunho.diaInteiro ? (
            erros.inicio ? (
              <ErroDoCampo
                id={`${idBase}-inicio-erro`}
                mensagem={erros.inicio}
              />
            ) : null
          ) : (
            <div className="calendario-campos-do-quando__horas">
              <FormField
                id={`${idBase}-inicio`}
                label="Início"
                required
                {...(erros.inicio ? { error: erros.inicio } : {})}
              >
                {(control) => (
                  <input
                    {...control}
                    type="time"
                    value={rascunho.inicio}
                    onChange={(e) =>
                      onMudar(comInicio(rascunho, e.target.value))
                    }
                  />
                )}
              </FormField>
              <FormField
                id={`${idBase}-fim`}
                label="Fim"
                {...(erros.fim ? { error: erros.fim } : {})}
              >
                {(control) => (
                  <input
                    {...control}
                    type="time"
                    value={rascunho.fim}
                    onChange={(e) =>
                      onMudar({ ...rascunho, fim: e.target.value })
                    }
                  />
                )}
              </FormField>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function CampoLocal({
  idBase,
  rascunho,
  onMudar,
  erro,
}: {
  readonly idBase: string;
  readonly rascunho: RascunhoDoEvento;
  readonly onMudar: (r: RascunhoDoEvento) => void;
  readonly erro: string | undefined;
}) {
  if (rascunho.tipo === "tarefa") return null;
  const limite =
    rascunho.visibilidade === "empresa"
      ? LIMITES_DO_EVENTO.localNoMural
      : LIMITES_DO_EVENTO.local;
  return (
    <FormField
      id={`${idBase}-local`}
      label="Local ou link"
      help={`Uma sala, um endereço ou o link da chamada. Até ${limite} caracteres.`}
      {...(erro ? { error: erro } : {})}
    >
      {(control) => (
        <input
          {...control}
          type="text"
          autoComplete="off"
          value={rascunho.local}
          onChange={(e) => onMudar({ ...rascunho, local: e.target.value })}
        />
      )}
    </FormField>
  );
}

export function CampoQuemVe({
  idBase,
  rascunho,
  onMudar,
  mural,
  travado,
  erro,
}: {
  readonly idBase: string;
  readonly rascunho: RascunhoDoEvento;
  readonly onMudar: (r: RascunhoDoEvento) => void;
  /** A opção "Toda a empresa" e o motivo quando não está disponível. */
  readonly mural: {
    readonly disponivel: boolean;
    readonly motivo: string | null;
  };
  /** Evento do Mural: fica para toda a empresa (motivo à vista). */
  readonly travado?: string | null;
  readonly erro?: string | undefined;
}) {
  const opcoes = QUEM_VE.map((v) => ({
    valor: v,
    rotulo: ROTULO_DE_QUEM_VE[v],
    desabilitada: travado
      ? v !== "empresa"
      : v === "empresa" && !mural.disponivel,
  }));
  const ajuda =
    travado ??
    (rascunho.visibilidade === "empresa"
      ? "Vai para o Mural do Portal, e as pessoas respondem Vou, Talvez ou Não vou."
      : mural.disponivel
        ? null
        : mural.motivo);
  return (
    <Pilulas
      legenda="Quem vê"
      nome={`${idBase}-quem-ve`}
      opcoes={opcoes}
      valor={rascunho.visibilidade}
      onMudar={(visibilidade) =>
        onMudar(
          visibilidade === "empresa"
            ? {
                // No Mural: com horário e sem repetição (R-14).
                ...comDiaInteiro(rascunho, false),
                visibilidade,
                recorrencia: SEM_REPETICAO,
              }
            : { ...rascunho, visibilidade },
        )
      }
      ajuda={ajuda}
      erro={erro}
    />
  );
}

/**
 * R-14 — o Mural já tem 20 eventos futuros: a janela lista os próximos 3
 * (com Excluir) e oferece salvar para a Equipe de RH.
 */
export function LimiteDoMural({
  mural,
  enviando,
  onExcluir,
  onSalvarParaEquipe,
}: {
  readonly mural: MuralNoCalendarioApi;
  readonly enviando: boolean;
  readonly onExcluir: (publicacaoId: string) => Promise<void>;
  readonly onSalvarParaEquipe: () => void;
}) {
  const [confirmando, setConfirmando] = useState<string | null>(null);
  return (
    <section
      className="calendario-limite-mural"
      aria-labelledby="calendario-limite-mural-titulo"
    >
      <h3 id="calendario-limite-mural-titulo">
        <IconeAviso tamanho={16} />O Mural já tem{" "}
        {plural(mural.eventosFuturos, "evento futuro", "eventos futuros")}
      </h3>
      <p className="calendario__suave">
        Cabem até {LIMITES_DO_EVENTO.eventosFuturosNoMural}. Exclua um dos
        próximos ou salve este evento só para a Equipe de RH.
      </p>
      <ul className="calendario-limite-mural__lista">
        {mural.proximos.map((p) => (
          <li key={p.publicacaoId}>
            <span className="calendario-limite-mural__textos">
              <span className="calendario-limite-mural__titulo">
                {p.titulo}
              </span>
              <span className="calendario__suave">
                {formatarDiaCivil(p.data)} ·{" "}
                {plural(p.vou, "pessoa vai", "pessoas vão")}
              </span>
            </span>
            {confirmando === p.publicacaoId ? (
              <span className="calendario-limite-mural__confirmar">
                <Button
                  variant="danger"
                  disabled={enviando}
                  aria-label={`Confirmar a exclusão de ${p.titulo}`}
                  onClick={() =>
                    void onExcluir(p.publicacaoId).then(() =>
                      setConfirmando(null),
                    )
                  }
                >
                  Excluir do Mural
                </Button>
                <Button
                  variant="subtle"
                  disabled={enviando}
                  onClick={() => setConfirmando(null)}
                >
                  Manter
                </Button>
              </span>
            ) : (
              <Button
                variant="subtle"
                disabled={enviando}
                aria-label={`Excluir ${p.titulo}`}
                onClick={() => setConfirmando(p.publicacaoId)}
              >
                Excluir
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button disabled={enviando} onClick={onSalvarParaEquipe}>
        Salvar para a Equipe de RH
      </Button>
    </section>
  );
}
