/**
 * T234 (R-10 a R-12, R-14) — a janela completa do evento: título, tipo
 * (Reunião, Evento, Tarefa; "Ausência" abre o registro de ausência), quando,
 * repetir, local ou link, participantes (ou pessoas relacionadas, na
 * tarefa), quem vê, prioridade (tarefa) e anotação. Serve para criar, editar
 * e duplicar. Editar um evento que se repete pergunta onde aplicar (R-12).
 */
import { useEffect, useId, useState } from "react";
import type {
  EventoDoCalendarioApi,
  MuralNoCalendarioApi,
  PessoaDoSeletorApi,
  PrioridadeDaTarefa,
} from "../../api/calendarioClient";
import { FormField } from "../../components";
import { Button, Dialog } from "../../ui";
import { CampoDeRepeticao } from "./CampoDeRepeticao";
import {
  CampoLocal,
  CampoQuemVe,
  CampoTipo,
  CampoTitulo,
  CamposDoQuando,
  ErroDoCampo,
  LimiteDoMural,
} from "./CamposDoEvento";
import { EscolhaDaSerie } from "./EscolhaDaSerie";
import {
  comTipo,
  opcaoDoMural,
  rascunhoAlterado,
  type PedidoDoCalendario,
  type RascunhoDoEvento,
} from "./regrasDoEvento";
import { SeletorDePessoas } from "./SeletorDePessoas";
import { useEnvioDoEvento } from "./useEnvioDoEvento";

export type ModoDaJanela = "novo" | "editar" | "duplicar";

const TITULO: Readonly<Record<ModoDaJanela, string>> = {
  novo: "Novo evento",
  editar: "Editar evento",
  duplicar: "Duplicar evento",
};

const PRIORIDADES: readonly { valor: PrioridadeDaTarefa; rotulo: string }[] = [
  { valor: "baixa", rotulo: "Baixa" },
  { valor: "media", rotulo: "Média" },
  { valor: "alta", rotulo: "Alta" },
];

const TRAVA_DO_MURAL =
  "Eventos do Mural ficam para toda a empresa. Para tirar do Mural, exclua o evento.";

export interface JanelaDoEventoProps {
  readonly modo: ModoDaJanela;
  /** O evento editado (só em "editar"). */
  readonly evento: EventoDoCalendarioApi | null;
  readonly rascunhoInicial: RascunhoDoEvento;
  readonly mural: MuralNoCalendarioApi;
  readonly carregarPessoas: () => Promise<readonly PessoaDoSeletorApi[]>;
  readonly onGravar: (pedido: PedidoDoCalendario) => Promise<void>;
  readonly onExcluirDoMural: (publicacaoId: string) => Promise<void>;
  readonly onRegistrarAusencia: () => void;
  readonly onFechar: () => void;
}

export function JanelaDoEvento({
  modo,
  evento,
  rascunhoInicial,
  mural,
  carregarPessoas,
  onGravar,
  onExcluirDoMural,
  onRegistrarAusencia,
  onFechar,
}: JanelaDoEventoProps) {
  const idBase = useId();
  const idDoFormulario = `${idBase}-formulario`;
  const [rascunho, setRascunho] = useState(rascunhoInicial);
  const [pessoas, setPessoas] = useState<readonly PessoaDoSeletorApi[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [falhou, setFalhou] = useState(false);
  const envio = useEnvioDoEvento({
    evento: modo === "editar" ? evento : null,
    original: rascunhoInicial,
    mural,
    onGravar,
  });

  useEffect(() => {
    let vivo = true;
    carregarPessoas()
      .then((lista) => {
        if (vivo) setPessoas(lista);
      })
      .catch(() => {
        if (vivo) setFalhou(true);
      })
      .finally(() => {
        if (vivo) setCarregando(false);
      });
    return () => {
      vivo = false;
    };
  }, [carregarPessoas]);

  const doMural = modo === "editar" && evento?.origem === "mural";
  const noMural = rascunho.visibilidade === "empresa";
  const tarefa = rascunho.tipo === "tarefa";
  const erros = envio.erros;
  const alterado =
    modo !== "editar" || rascunhoAlterado(rascunhoInicial, rascunho);

  return (
    <>
      <Dialog
        aberto
        titulo={TITULO[modo]}
        onFechar={onFechar}
        bloqueado={envio.enviando}
        alterado={rascunhoAlterado(rascunhoInicial, rascunho)}
        className="calendario-janela-evento"
        rodape={
          <>
            <Button
              data-acao-segura=""
              onClick={onFechar}
              disabled={envio.enviando}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              type="submit"
              form={idDoFormulario}
              disabled={envio.enviando || !alterado}
              aria-busy={envio.enviando}
            >
              {envio.enviando ? "Salvando…" : "Salvar"}
            </Button>
          </>
        }
      >
        <form
          id={idDoFormulario}
          className="calendario-formulario"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            envio.enviar(rascunho);
          }}
        >
          <CampoTitulo
            idBase={idBase}
            rascunho={rascunho}
            onMudar={setRascunho}
            erro={erros.titulo}
          />
          <CampoTipo
            idBase={idBase}
            rascunho={rascunho}
            onTipo={(t) => setRascunho((r) => comTipo(r, t))}
            onAusencia={modo === "novo" ? onRegistrarAusencia : undefined}
          />
          <CamposDoQuando
            idBase={idBase}
            rascunho={rascunho}
            onMudar={setRascunho}
            erros={erros}
          />
          {doMural ? null : (
            <CampoDeRepeticao
              idBase={idBase}
              data={rascunho.data}
              recorrencia={rascunho.recorrencia}
              onMudar={(recorrencia) =>
                setRascunho((r) => ({ ...r, recorrencia }))
              }
              erro={erros.recorrencia}
              desabilitado={
                noMural ? "No Mural, o evento não se repete." : null
              }
            />
          )}
          <CampoLocal
            idBase={idBase}
            rascunho={rascunho}
            onMudar={setRascunho}
            erro={erros.local}
          />
          {noMural ? null : (
            <SeletorDePessoas
              rotulo={tarefa ? "Pessoas relacionadas" : "Participantes"}
              pessoas={pessoas}
              carregando={carregando}
              falhou={falhou}
              escolhidas={rascunho.participantes}
              soColaboradores={tarefa}
              onMudar={(participantes) =>
                setRascunho((r) => ({ ...r, participantes }))
              }
              erro={erros.participantes}
            />
          )}
          <CampoQuemVe
            idBase={idBase}
            rascunho={rascunho}
            onMudar={setRascunho}
            mural={opcaoDoMural(rascunho.tipo, mural)}
            travado={doMural ? TRAVA_DO_MURAL : null}
            erro={erros.visibilidade}
          />
          {tarefa ? (
            <fieldset className="calendario-campo calendario-pilulas">
              <legend className="calendario-campo__rotulo">Prioridade</legend>
              <div className="calendario-pilulas__opcoes">
                {PRIORIDADES.map((p) => (
                  <label key={p.valor} className="calendario-pilula">
                    <input
                      type="radio"
                      className="calendario-oculto"
                      name={`${idBase}-prioridade`}
                      checked={rascunho.prioridade === p.valor}
                      onChange={() =>
                        setRascunho((r) => ({ ...r, prioridade: p.valor }))
                      }
                    />
                    {p.rotulo}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <FormField
            id={`${idBase}-anotacao`}
            label={noMural ? "Texto no Mural" : "Anotação"}
            help="Até 2.000 caracteres."
            {...(erros.anotacao ? { error: erros.anotacao } : {})}
          >
            {(control) => (
              <textarea
                {...control}
                rows={4}
                value={rascunho.anotacao}
                onChange={(e) =>
                  setRascunho((r) => ({ ...r, anotacao: e.target.value }))
                }
              />
            )}
          </FormField>

          {envio.noLimite(rascunho) ? (
            <LimiteDoMural
              mural={mural}
              enviando={envio.enviando}
              onExcluir={async (id) => {
                await onExcluirDoMural(id);
                envio.limparLimite();
              }}
              onSalvarParaEquipe={() => {
                const r = { ...rascunho, visibilidade: "equipe" as const };
                setRascunho(r);
                envio.enviar(r);
              }}
            />
          ) : null}
          {envio.erroGeral ? (
            <ErroDoCampo
              id={`${idBase}-erro-geral`}
              mensagem={envio.erroGeral}
            />
          ) : null}
        </form>
      </Dialog>

      <EscolhaDaSerie
        aberta={envio.escolhendo}
        modo="editar"
        titulo="Salvar a mudança"
        opcoes={envio.opcoesDaSerie}
        enviando={envio.enviando}
        onEscolher={envio.escolher}
        onCancelar={envio.cancelarEscolha}
      />
    </>
  );
}
