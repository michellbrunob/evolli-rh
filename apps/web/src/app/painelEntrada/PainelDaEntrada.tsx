/**
 * T248 — painel da entrada, compartilhado pela entrada do painel, pela
 * redefinição de senha (e convite de conta) e pelas telas públicas do Portal
 * (ativação e primeiro acesso). Desenho e movimento próprios do Evolli.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  IconeAdicionarPessoa,
  IconeCalendario,
  IconePausar,
  IconeRelogio,
  IconeRetomar,
} from "../../ui/icones";
import { MarcaEvolli } from "../marca/MarcaEvolli";
import {
  useConsultaDeMidia,
  usePrefereMovimentoReduzido,
} from "../useConsultaDeMidia";
import "./PainelDaEntrada.css";

/** Abaixo disto o painel sai e fica só o formulário (igual ao CSS). */
const CONSULTA_DESKTOP = "(min-width: 900px)";

/**
 * T248 — o painel da entrada ganha vida: a grade de um mês, inclinada, com
 * os dias acendendo em ondas na diagonal, como a escala da equipe ganhando
 * forma. Desenho e movimento próprios do Evolli, só com CSS (`opacity` na
 * luz de cada dia, `transform` na inclinação) — sem imagem, vídeo,
 * biblioteca ou recurso externo. Substitui o fundo abstrato da T160.
 *
 * Um mês que começa numa quarta: duas casas antes do dia 1 e duas depois do
 * 31. O atraso de cada dia cresce com linha + coluna — é isso que faz a
 * onda — e é negativo, para a grade já abrir em movimento, sem espera.
 */
const DIAS_ANTES_DO_PRIMEIRO = 2;
const DIAS_NO_MES = 31;
const SEMANAS = 5;
const PASSO_DA_ONDA_S = 0.4;
const DIAS_FIXOS = new Set([5, 12, 18, 19, 26]);

const CASAS_DO_MES = Array.from({ length: SEMANAS * 7 }, (_, indice) => {
  const linha = Math.floor(indice / 7);
  const coluna = indice % 7;
  const dia = indice - DIAS_ANTES_DO_PRIMEIRO + 1;
  const noMes = dia >= 1 && dia <= DIAS_NO_MES;
  const diagonal = linha + coluna;
  const classes = ["painel-entrada__dia"];
  if (!noMes) classes.push("painel-entrada__dia--fora");
  if (coluna >= 5) classes.push("painel-entrada__dia--fim-de-semana");
  if (noMes && diagonal % 4 === 0) classes.push("painel-entrada__dia--acao");
  if (DIAS_FIXOS.has(dia)) classes.push("painel-entrada__dia--fixo");
  return {
    chave: indice,
    dia: noMes ? dia : null,
    classe: classes.join(" "),
    atraso: `${(diagonal * PASSO_DA_ONDA_S - 5).toFixed(2)}s`,
  };
});

function GradeDoMes() {
  return (
    <div className="painel-entrada__mes" aria-hidden="true">
      {CASAS_DO_MES.map(({ chave, dia, classe, atraso }) => (
        <span
          key={chave}
          className={classe}
          style={{ "--atraso": atraso } as CSSProperties}
        >
          {dia !== null && (
            <span className="painel-entrada__dia-numero">{dia}</span>
          )}
        </span>
      ))}
    </div>
  );
}

/**
 * Frases em destaque do painel (T248): três, do Evolli, uma por vez. Trocam
 * sozinhas a cada 6 segundos, sem anunciar ao leitor de tela; quando a
 * pessoa escolhe pelos pontinhos, a frase é anunciada (`polite`).
 */
const FRASES = [
  {
    texto: "A escala da equipe, clara de ponta a ponta.",
    Icone: IconeCalendario,
  },
  {
    texto: "Da admissão ao último dia, cada etapa no lugar.",
    Icone: IconeAdicionarPessoa,
  },
  {
    texto: "Férias, ausências e feriados num só calendário.",
    Icone: IconeRelogio,
  },
] as const;

const INTERVALO_DAS_FRASES_MS = 6000;

/**
 * Painel institucional, à direita no desktop. É apresentação: nenhum título,
 * nada que o leitor de tela precise para entrar — o símbolo e a grade são
 * decorativos, porque a marca com nome já abre a área do formulário. O
 * laço da grade tem pausa (WCAG 2.2.2), e com movimento reduzido nada se
 * move nem troca sozinho: alguns dias ficam acesos, parados.
 */
function PainelAnimado() {
  const reduzirMovimento = usePrefereMovimentoReduzido();
  const [atual, setAtual] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [anunciar, setAnunciar] = useState(false);

  useEffect(() => {
    if (reduzirMovimento || pausado) return;
    const espera = window.setTimeout(() => {
      setAnunciar(false);
      setAtual((indice) => (indice + 1) % FRASES.length);
    }, INTERVALO_DAS_FRASES_MS);
    return () => window.clearTimeout(espera);
  }, [reduzirMovimento, pausado, atual]);

  const { texto, Icone } = FRASES[atual]!;
  const classes = ["painel-entrada"];
  if (pausado) classes.push("painel-entrada--pausado");

  return (
    <div className={classes.join(" ")}>
      <GradeDoMes />
      <span className="painel-entrada__simbolo">
        <MarcaEvolli variante="simbolo" tom="branco" altura={36} decorativa />
      </span>
      <div className="painel-entrada__destaque">
        <span className="painel-entrada__destaque-icone">
          <Icone tamanho={22} />
        </span>
        <p
          className="painel-entrada__frase"
          aria-live={anunciar ? "polite" : "off"}
        >
          <span key={atual} className="painel-entrada__frase-texto">
            {texto}
          </span>
        </p>
        <div className="painel-entrada__controles">
          <div
            role="group"
            aria-label="Frases em destaque"
            className="painel-entrada__pontos"
          >
            {FRASES.map((frase, indice) => (
              <button
                key={frase.texto}
                type="button"
                className="painel-entrada__ponto"
                aria-label={`Frase ${indice + 1} de ${FRASES.length}`}
                aria-current={indice === atual ? "true" : "false"}
                onClick={() => {
                  setAnunciar(true);
                  setAtual(indice);
                }}
              >
                <span aria-hidden="true" />
              </button>
            ))}
          </div>
          {!reduzirMovimento && (
            <button
              type="button"
              className="painel-entrada__pausa"
              aria-label={pausado ? "Retomar animação" : "Pausar animação"}
              onClick={() => setPausado((valor) => !valor)}
            >
              {pausado ? (
                <IconeRetomar tamanho={18} />
              ) : (
                <IconePausar tamanho={18} />
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * O painel, à direita no desktop. Abaixo de 900px ele nem é desenhado:
 * nada se move fora da tela, e no celular quem abre quer só o formulário.
 */
export function PainelDaEntrada() {
  const desktop = useConsultaDeMidia(CONSULTA_DESKTOP, true);
  return desktop ? <PainelAnimado /> : null;
}

/**
 * Tela + painel lado a lado, para as telas que não têm grade própria (as do
 * Portal). A tela vem primeiro, na leitura e no foco.
 */
export function EntradaComPainel({
  children,
}: {
  readonly children: ReactNode;
}) {
  return (
    <div className="entrada-com-painel">
      {children}
      <PainelDaEntrada />
    </div>
  );
}
