/**
 * T227 — o aviso de versão nova, dentro da sessão autenticada (shell do RH e
 * Portal do colaborador).
 *
 * - **Atualizar agora:** passa pela guarda de saída da T200. Com edição,
 *   importação ou upload pendente (ou salvamento em andamento), NÃO recarrega
 *   e explica onde está a pendência; o aviso continua. Sem nada pendente,
 *   recarrega.
 * - **Depois:** esconde o aviso; uma linha discreta "Nova versão disponível"
 *   o traz de volta até a pessoa atualizar.
 * - **Ver novidades:** leva a Configurações › Novidades (só no shell do RH).
 *
 * Nunca recarrega sozinho. Uma release só abre o aviso uma vez por sessão da
 * página; nas montagens seguintes (sair e entrar de novo) aparece já
 * escondido, na linha discreta.
 *
 * Fica no fluxo da página, acima do shell: não cobre rodapé fixo nem botão
 * de salvar, e funciona em 375 px. A chegada é anunciada por uma região de
 * status que existe desde a montagem; o foco não é roubado.
 */
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../ui";
import { IconeTentarDeNovo } from "../ui/icones";
import { useGuardaDeSaida } from "../app/guardaDeSaida";
import { useResumoDasEdicoes } from "../app/edicoesPendentes";
import type { BuscarRelease } from "./conferenciaDeVersao";
import { marcarComoAvisada, useReleaseNova } from "./conferenciaDeVersao";
import {
  RELEASE_DO_BUNDLE,
  rotuloDaVersao,
  type ReleaseDoBundle,
} from "./release";
import "./AvisoDeVersaoNova.css";

export const ROTA_DAS_NOVIDADES = "#/configuracoes/novidades";

export interface AvisoDeVersaoNovaProps {
  /** "Ver novidades" só onde a tela existe (o shell do RH). */
  readonly mostrarNovidades: boolean;
  readonly releaseDoBundle?: ReleaseDoBundle;
  readonly buscar?: BuscarRelease;
  /** A recarga da página (substituível nos testes). */
  readonly recarregar?: () => void;
}

const LISTA = new Intl.ListFormat("pt-BR", {
  style: "long",
  type: "conjunction",
});

/** A recarga de verdade (num objeto, para os testes da sessão a observarem). */
export const PAGINA = {
  recarregar(): void {
    window.location.reload();
  },
};

function recarregarPagina() {
  PAGINA.recarregar();
}

export function AvisoDeVersaoNova({
  mostrarNovidades,
  releaseDoBundle = RELEASE_DO_BUNDLE,
  buscar,
  recarregar = recarregarPagina,
}: AvisoDeVersaoNovaProps) {
  const nova = useReleaseNova(releaseDoBundle.releaseId, buscar);
  const guarda = useGuardaDeSaida();
  const resumo = useResumoDasEdicoes();
  const [aberto, setAberto] = useState(false);
  const [explicacao, setExplicacao] = useState("");
  const [anuncio, setAnuncio] = useState("");
  const tituloId = useId();
  const textoId = useId();
  const tituloRef = useRef<HTMLHeadingElement | null>(null);
  const reabrirRef = useRef<HTMLButtonElement | null>(null);
  /** Para onde o foco vai depois da próxima troca entre aberto e escondido. */
  const focoRef = useRef<"titulo" | "reabrir" | null>(null);

  const releaseId = nova?.releaseId ?? null;
  const rotuloNovo = nova?.versao ? rotuloDaVersao(nova.versao) : null;
  // T261 — publicação sem troca de número (homologação): é uma atualização
  // da versão que a pessoa já usa, não uma versão nova.
  const mesmaVersao = nova !== null && nova.versao === releaseDoBundle.versao;
  const titulo = mesmaVersao
    ? "Atualização do Evolli disponível"
    : "Nova versão do Evolli disponível";

  // Release nova: abre o aviso só na primeira vez desta sessão.
  useEffect(() => {
    if (releaseId === null) {
      setAberto(false);
      setExplicacao("");
      return;
    }
    if (marcarComoAvisada(releaseId)) {
      setAberto(true);
      setAnuncio(rotuloNovo ? `${titulo}: ${rotuloNovo}.` : `${titulo}.`);
    }
  }, [releaseId, rotuloNovo, titulo]);

  // A pendência acabou: a explicação deixa de valer.
  const semPendencia =
    resumo.pendentes.length === 0 && resumo.salvando.length === 0;
  useEffect(() => {
    if (semPendencia) setExplicacao("");
  }, [semPendencia]);

  useEffect(() => {
    const alvo = focoRef.current;
    focoRef.current = null;
    if (alvo === "titulo") tituloRef.current?.focus();
    if (alvo === "reabrir") reabrirRef.current?.focus();
  }, [aberto]);

  function atualizarAgora() {
    if (guarda.ocupada()) return;
    if (guarda.exigeConfirmacao()) {
      setExplicacao(
        resumo.salvando.length > 0
          ? `Há um salvamento em andamento em ${LISTA.format(resumo.salvando)}. Atualize quando ele terminar.`
          : `Há alterações não salvas em ${LISTA.format(resumo.pendentes)}. Salve ou descarte antes de atualizar. Nada foi recarregado.`,
      );
      return;
    }
    guarda.solicitarSaida({ executar: recarregar });
  }

  function depois() {
    focoRef.current = "reabrir";
    setExplicacao("");
    setAberto(false);
  }

  function reabrir() {
    focoRef.current = "titulo";
    setAberto(true);
  }

  return (
    <>
      {/* Existe desde a montagem: só assim o leitor de tela anuncia a chegada. */}
      <div className="aviso-versao__anuncio" role="status" aria-live="polite">
        {anuncio}
      </div>
      {nova === null ? null : aberto ? (
        <section
          className="aviso-versao"
          aria-labelledby={tituloId}
          aria-describedby={textoId}
        >
          <span className="aviso-versao__icone" aria-hidden="true">
            <IconeTentarDeNovo tamanho={20} />
          </span>
          <div className="aviso-versao__textos">
            <h2
              className="aviso-versao__titulo"
              id={tituloId}
              tabIndex={-1}
              ref={tituloRef}
            >
              {titulo}
            </h2>
            <p className="aviso-versao__texto" id={textoId}>
              {rotuloNovo === null
                ? "Uma versão nova foi publicada. "
                : mesmaVersao
                  ? `Saiu uma atualização da ${rotuloNovo}. `
                  : `A versão ${rotuloNovo} foi publicada. `}
              Atualize quando for um bom momento: nada é recarregado sem você
              pedir.
            </p>
            <p
              className="aviso-versao__explicacao"
              role="status"
              aria-live="polite"
            >
              {explicacao}
            </p>
          </div>
          <div className="aviso-versao__acoes">
            <Button type="button" variant="primary" onClick={atualizarAgora}>
              Atualizar agora
            </Button>
            {mostrarNovidades ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  window.location.hash = ROTA_DAS_NOVIDADES;
                }}
              >
                Ver novidades
              </Button>
            ) : null}
            <Button type="button" variant="subtle" onClick={depois}>
              Depois
            </Button>
          </div>
        </section>
      ) : (
        <div className="aviso-versao aviso-versao--escondido">
          <Button
            type="button"
            variant="subtle"
            className="aviso-versao__reabrir"
            ref={reabrirRef}
            onClick={reabrir}
          >
            {mesmaVersao ? "Atualização disponível" : "Nova versão disponível"}
          </Button>
        </div>
      )}
    </>
  );
}
