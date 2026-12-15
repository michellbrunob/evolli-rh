/**
 * T234 (R-10) — criação rápida, ancorada na célula do dia: título, tipo
 * (Ausência abre o registro de ausência), quando, local, quem vê, **Mais
 * opções** (a janela completa, com o que já foi preenchido) e **Salvar**
 * (também com Enter).
 */
import { useId, useState } from "react";
import type { MuralNoCalendarioApi } from "../../api/calendarioClient";
import { Button } from "../../ui";
import {
  CampoLocal,
  CampoQuemVe,
  CampoTipo,
  CampoTitulo,
  CamposDoQuando,
  ErroDoCampo,
  LimiteDoMural,
} from "./CamposDoEvento";
import { JanelaAncorada, type OrigemDaJanela } from "./JanelaAncorada";
import {
  comTipo,
  opcaoDoMural,
  type PedidoDoCalendario,
  type RascunhoDoEvento,
} from "./regrasDoEvento";
import { useEnvioDoEvento } from "./useEnvioDoEvento";

export function CriacaoRapida({
  origem,
  rascunhoInicial,
  mural,
  onGravar,
  onExcluirDoMural,
  onMaisOpcoes,
  onRegistrarAusencia,
  onFechar,
}: {
  readonly origem: OrigemDaJanela;
  readonly rascunhoInicial: RascunhoDoEvento;
  readonly mural: MuralNoCalendarioApi;
  readonly onGravar: (pedido: PedidoDoCalendario) => Promise<void>;
  readonly onExcluirDoMural: (publicacaoId: string) => Promise<void>;
  readonly onMaisOpcoes: (rascunho: RascunhoDoEvento) => void;
  readonly onRegistrarAusencia: () => void;
  readonly onFechar: () => void;
}) {
  const idBase = useId();
  const idDoFormulario = `${idBase}-rapida`;
  const [rascunho, setRascunho] = useState(rascunhoInicial);
  const envio = useEnvioDoEvento({
    evento: null,
    original: rascunhoInicial,
    mural,
    onGravar,
  });

  return (
    <JanelaAncorada
      origem={origem}
      titulo="Novo evento"
      onFechar={onFechar}
      className="calendario-rapida"
      rodape={
        <>
          <Button
            variant="subtle"
            disabled={envio.enviando}
            onClick={() => onMaisOpcoes(rascunho)}
          >
            Mais opções
          </Button>
          <Button
            variant="primary"
            type="submit"
            form={idDoFormulario}
            disabled={envio.enviando}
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
          erro={envio.erros.titulo}
          focoInicial
        />
        <CampoTipo
          idBase={idBase}
          rascunho={rascunho}
          onTipo={(t) => setRascunho((r) => comTipo(r, t))}
          onAusencia={onRegistrarAusencia}
        />
        <CamposDoQuando
          idBase={idBase}
          rascunho={rascunho}
          onMudar={setRascunho}
          erros={envio.erros}
        />
        <CampoLocal
          idBase={idBase}
          rascunho={rascunho}
          onMudar={setRascunho}
          erro={envio.erros.local}
        />
        <CampoQuemVe
          idBase={idBase}
          rascunho={rascunho}
          onMudar={setRascunho}
          mural={opcaoDoMural(rascunho.tipo, mural)}
          erro={envio.erros.visibilidade}
        />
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
          <ErroDoCampo id={`${idBase}-erro-geral`} mensagem={envio.erroGeral} />
        ) : null}
      </form>
    </JanelaAncorada>
  );
}
