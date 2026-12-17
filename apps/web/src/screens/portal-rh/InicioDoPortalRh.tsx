/**
 * T224 — página inicial do Portal no painel do RH: a data e a saudação, o
 * cartão "Primeiros passos" (quem pode receber o convite agora, quem precisa
 * de e-mail e quem já entrou), as aprovações que chegam pelo Portal
 * (alterações de dados e pedidos, com contador) e, ao lado, o cartão
 * "Convites do Portal" e os aniversariantes.
 *
 * T225 — o Mural do Portal (compositor, filtros e publicações) abaixo das
 * aprovações; na coluna, "Fixar uma imagem" e "Próximos eventos".
 */
import { useEffect, useMemo, useState } from "react";
import { clienteDoMural } from "../../api/muralClient";
import { MuralDoPortal } from "../mural/MuralDoPortal";
import {
  ImagemFixadaDoMural,
  ProximosEventosDoMural,
} from "../mural/LateralDoMural";
import {
  listarAlteracoes,
  listarPedidosDoPortal,
  type ResumoDosConvites,
} from "../../api/portalClient";
import { Button } from "../../components";
import { diaCivilDeHoje, diaPorExtensoComSemana } from "../../format/data";
import { plural } from "../../format/plural";
import { ROTA_DO_CONVIDAR_O_TIME } from "../../app/rotasDoShell";
import {
  IconeCadeado,
  IconeCalendario,
  IconeEmail,
  IconeEnviar,
} from "../../ui/icones";
import { AlteracoesDoPortal } from "./AlteracoesDoPortal";
import { AniversariantesDoPortal } from "./AniversariantesDoPortal";
import { PedidosDoPortal } from "./PedidosDoPortal";
import {
  cargoEDepartamento,
  classeDoAvatar,
  comDiaDaSemanaCompleto,
  loteDaGaveta,
  loteDosProntos,
  pessoasDaGaveta,
  tomDoAvatar,
} from "./regrasDoPortalRh";
import { iniciaisDe } from "./situacaoNoPortal";
import { PORTAL_RH_TITULO_ID } from "./tituloDoPortalRh";

/** Onde fica, neste navegador, o "Lembrar depois" dos primeiros passos. */
export const CHAVE_PRIMEIROS_PASSOS = "evolli.portalRh.primeirosPassos";

function lerOculto(): boolean {
  try {
    return window.localStorage.getItem(CHAVE_PRIMEIROS_PASSOS) === "oculto";
  } catch {
    return false;
  }
}

function gravarOculto(oculto: boolean): void {
  try {
    if (oculto) window.localStorage.setItem(CHAVE_PRIMEIROS_PASSOS, "oculto");
    else window.localStorage.removeItem(CHAVE_PRIMEIROS_PASSOS);
  } catch {
    // Sem armazenamento (janela privada): vale só nesta visita.
  }
}

type Aprovacao = "alteracoes" | "pedidos";

export function InicioDoPortalRh({
  dados,
  primeiroNome,
  enviando,
  onConvidar,
  onAbrirGaveta,
  onComoFunciona,
}: {
  readonly dados: ResumoDosConvites;
  readonly primeiroNome: string | null;
  readonly enviando: boolean;
  readonly onConvidar: (ids: string[]) => void;
  readonly onAbrirGaveta: () => void;
  readonly onComoFunciona: () => void;
}) {
  const [oculto, setOculto] = useState(lerOculto);
  const mural = useMemo(() => clienteDoMural("rh"), []);
  const [vezDosEventos, setVezDosEventos] = useState(0);
  const [aba, setAba] = useState<Aprovacao>("alteracoes");
  const [pendentes, setPendentes] = useState<Record<Aprovacao, number>>({
    alteracoes: 0,
    pedidos: 0,
  });

  // Os dois contadores, já na abertura (cada aba atualiza o seu depois).
  useEffect(() => {
    let vivo = true;
    void listarAlteracoes("pendente").then(
      (d) => vivo && setPendentes((p) => ({ ...p, alteracoes: d.pendentes })),
      () => undefined,
    );
    void listarPedidosDoPortal("pendente").then(
      (d) => vivo && setPendentes((p) => ({ ...p, pedidos: d.pendentes })),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, []);

  const r = dados.resumo;
  const prontos = loteDosProntos(dados.pessoas);
  const lote = loteDaGaveta(dados.pessoas);
  const naLateral = pessoasDaGaveta(dados.pessoas)
    .filter((p) => p.situacao !== "sem_email")
    .slice(0, 3);
  const hoje = comDiaDaSemanaCompleto(diaPorExtensoComSemana(diaCivilDeHoje()));

  return (
    <div className="portal-rh portal-rh-inicio">
      <header className="portal-rh__cabecalho">
        <p className="portal-rh-inicio__data">{hoje}</p>
        <h1 id={PORTAL_RH_TITULO_ID} className="portal-rh__titulo">
          {primeiroNome
            ? `Boas-vindas ao mural, ${primeiroNome}!`
            : "Boas-vindas ao mural!"}
        </h1>
        {oculto ? (
          <button
            type="button"
            className="portal-rh__link"
            onClick={() => {
              gravarOculto(false);
              setOculto(false);
            }}
          >
            Mostrar os primeiros passos
          </button>
        ) : null}
      </header>

      {oculto ? null : (
        <section
          className="portal-rh-passos"
          aria-labelledby="portal-rh-passos-titulo"
        >
          <div className="portal-rh-passos__texto">
            <p className="portal-rh-passos__sobre">
              <span className="portal-rh-passos__ponto" aria-hidden="true" />
              Primeiros passos
            </p>
            <h2
              id="portal-rh-passos-titulo"
              className="portal-rh-passos__titulo"
            >
              Seu mural está pronto.
              <br />
              Agora, chame o time.
            </h2>
            <p className="portal-rh-passos__descricao">
              Cada pessoa recebe um e-mail, cria a própria senha e passa a ver
              as publicações, os benefícios e as pesquisas da empresa.
            </p>
            <ul
              className="portal-rh-passos__numeros"
              aria-label="Situação do time"
            >
              <Numero
                tom="sucesso"
                numero={r.comEmail}
                rotulo="com e-mail"
                nota={
                  r.comEmail === 1
                    ? "recebe o convite agora"
                    : "recebem o convite agora"
                }
              />
              <Numero
                tom="atencao"
                numero={r.semEmail}
                rotulo="sem e-mail"
                nota="complete o cadastro"
              />
              <Numero
                tom="neutra"
                numero={r.noPortal}
                rotulo="no Portal"
                nota={
                  r.noPortal === 1 ? "pessoa já entrou" : "pessoas já entraram"
                }
              />
            </ul>
            <div className="portal-rh-passos__acoes">
              <Button
                type="button"
                disabled={prontos.length === 0 || enviando}
                onClick={() => onConvidar(prontos)}
              >
                <IconeEnviar tamanho={16} />
                {`Convidar ${plural(prontos.length, "colaborador", "colaboradores")}`}
              </Button>
              {/* F-11 — link de verdade (abre em outra aba também). */}
              <a
                className="evolli-button evolli-button--secondary"
                href={ROTA_DO_CONVIDAR_O_TIME}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) {
                    return;
                  }
                  e.preventDefault();
                  onComoFunciona();
                }}
              >
                Como funciona
              </a>
              <button
                type="button"
                className="portal-rh__link portal-rh__link--discreto"
                onClick={() => {
                  gravarOculto(true);
                  setOculto(true);
                }}
              >
                Lembrar depois
              </button>
            </div>
          </div>
          <Ilustracao numero={prontos.length} dados={dados} />
        </section>
      )}

      <div className="portal-rh-inicio__grade">
        <div className="portal-rh-inicio__coluna">
          <div className="portal-rh-inicio__mural">
            <MuralDoPortal
              lado="rh"
              cliente={mural}
              onMudou={() => setVezDosEventos((v) => v + 1)}
            />
          </div>
          <section
            className="portal-rh__cartao portal-rh-inicio__principal"
            aria-labelledby="portal-rh-aprovacoes"
          >
            <h2 id="portal-rh-aprovacoes" className="portal-rh__cartao-titulo">
              Pedidos que chegam pelo Portal
            </h2>
            <div
              className="portal-rh__abas"
              role="tablist"
              aria-label="Pedidos que chegam pelo Portal"
            >
              {(
                [
                  ["alteracoes", "Alterações de dados"],
                  ["pedidos", "Pedidos do Portal"],
                ] as const
              ).map(([id, rotulo]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`portal-rh-aba-${id}`}
                  aria-selected={aba === id}
                  aria-controls="portal-rh-painel"
                  className="evolli-aba"
                  onClick={() => setAba(id)}
                >
                  {rotulo}
                  {pendentes[id] > 0 ? (
                    <span
                      className="portal-rh__contador"
                      aria-label={plural(
                        pendentes[id],
                        "pendente",
                        "pendentes",
                      )}
                    >
                      {pendentes[id]}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
            <div
              id="portal-rh-painel"
              role="tabpanel"
              aria-labelledby={`portal-rh-aba-${aba}`}
            >
              {aba === "alteracoes" ? (
                <AlteracoesDoPortal
                  onPendentes={(n) =>
                    setPendentes((p) => ({ ...p, alteracoes: n }))
                  }
                />
              ) : (
                <PedidosDoPortal
                  onPendentes={(n) =>
                    setPendentes((p) => ({ ...p, pedidos: n }))
                  }
                />
              )}
            </div>
          </section>
        </div>

        <aside className="portal-rh-inicio__lateral" aria-label="Convites">
          <ImagemFixadaDoMural
            cliente={mural}
            embrulho={(c) => (
              <section
                className="portal-rh__cartao"
                aria-label="Imagem fixada no mural"
              >
                {c}
              </section>
            )}
          />
          <section
            className="portal-rh__cartao"
            aria-labelledby="portal-rh-eventos-titulo"
          >
            <h2
              id="portal-rh-eventos-titulo"
              className="portal-rh__cartao-titulo"
            >
              <span className="portal-rh__icone-quadro" aria-hidden="true">
                <IconeCalendario tamanho={16} />
              </span>
              Próximos eventos
            </h2>
            <ProximosEventosDoMural cliente={mural} vez={vezDosEventos} />
          </section>
          <AniversariantesDoPortal />
          <section
            className="portal-rh__cartao"
            aria-labelledby="portal-rh-convites-titulo"
          >
            <div className="portal-rh-lateral__topo">
              <h2
                id="portal-rh-convites-titulo"
                className="portal-rh__cartao-titulo"
              >
                <span className="portal-rh__icone-quadro" aria-hidden="true">
                  <IconeEnviar tamanho={16} />
                </span>
                Convites do Portal
              </h2>
              <button
                type="button"
                className="portal-rh__link"
                onClick={onAbrirGaveta}
              >
                Ver todos
              </button>
            </div>
            {naLateral.length === 0 ? (
              <p className="portal-rh__vazio">
                Ninguém com e-mail esperando o convite.
              </p>
            ) : (
              <ul className="portal-rh-lateral__pessoas">
                {naLateral.map((p) => (
                  <li
                    key={p.colaboradorId}
                    className="portal-rh-lateral__pessoa"
                  >
                    <span
                      className={classeDoAvatar(p.colaboradorId)}
                      aria-hidden="true"
                    >
                      {iniciaisDe(p.nome)}
                    </span>
                    <span className="portal-rh-gaveta__texto">
                      <span className="portal-rh-gaveta__nome">{p.nome}</span>
                      <span className="portal-rh-gaveta__sub">
                        {cargoEDepartamento(p)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="portal-rh-lateral__nota">
              Essas pessoas ainda não estão no Portal. Cada uma recebe um link
              por e-mail, válido por 7 dias.
            </p>
            <Button
              type="button"
              className="portal-rh-lateral__enviar"
              disabled={lote.length === 0 || enviando}
              onClick={() => onConvidar(lote)}
            >
              <IconeEnviar tamanho={16} />
              {`Convidar ${plural(lote.length, "pessoa", "pessoas")}`}
            </Button>
          </section>
        </aside>
      </div>
    </div>
  );
}

/** Um número da faixa (F-08): bolinha, número grande, rótulo e nota. */
function Numero({
  tom,
  numero,
  rotulo,
  nota,
}: {
  readonly tom: "sucesso" | "atencao" | "neutra";
  readonly numero: number;
  readonly rotulo: string;
  readonly nota: string;
}) {
  return (
    <li>
      <span
        className={`portal-rh__bolinha portal-rh__bolinha--${tom}`}
        aria-hidden="true"
      />
      <span className="portal-rh-passos__numero">{numero}</span>
      <span className="portal-rh-passos__rotulo">{rotulo}</span>
      <span className="portal-rh-passos__nota">{nota}</span>
    </li>
  );
}

/** Onde fica cada um dos 4 rostos, e o ponto do envelope a que se liga. */
const ROSTOS = [
  { x: 64, y: 64, ate: "M 84 70 C 130 70, 150 104, 186 112" },
  { x: 76, y: 196, ate: "M 96 190 C 140 186, 156 160, 186 150" },
  { x: 416, y: 84, ate: "M 396 90 C 350 92, 330 112, 296 118" },
  { x: 404, y: 204, ate: "M 384 198 C 340 196, 322 168, 296 152" },
] as const;

/**
 * F-06 — a ilustração dos primeiros passos (desenho próprio, só tokens): o
 * envelope grande com o número de quem recebe agora, o avião em contorno, 4
 * rostos ligados por linhas tracejadas (com visto em quem já entrou) e, F-07,
 * o fluxo em 3 pílulas com ícone.
 */
function Ilustracao({
  numero,
  dados,
}: {
  readonly numero: number;
  readonly dados: ResumoDosConvites;
}) {
  // Quem já entrou primeiro (o visto aparece), depois quem tem e-mail.
  const candidatos = dados.pessoas.filter(
    (p) => p.situacao !== "sem_email" && p.situacao !== "outra_conta",
  );
  const rostos = [
    ...candidatos.filter((p) => p.situacao === "no_portal"),
    ...candidatos.filter((p) => p.situacao !== "no_portal"),
  ].slice(0, 4);
  return (
    <div className="portal-rh-passos__ilustracao" aria-hidden="true">
      <svg
        className="portal-rh-arte"
        viewBox="0 0 480 260"
        role="presentation"
        focusable="false"
      >
        {ROSTOS.map((pos, i) => (
          <path
            key={`linha-${i}`}
            className="portal-rh-arte__linha"
            d={pos.ate}
          />
        ))}
        {/* O avião de papel, em contorno, voando acima. */}
        <g className="portal-rh-arte__aviao" transform="translate(318 22)">
          <path d="M 0 22 L 52 0 L 36 46 L 24 30 Z" />
          <path d="M 52 0 L 24 30" />
          <path
            className="portal-rh-arte__rastro"
            d="M -8 34 C -30 44, -46 40, -60 52"
          />
        </g>
        {/* O envelope grande, no centro. */}
        <g
          className="portal-rh-arte__envelope-grupo"
          transform="translate(186 92)"
        >
          <rect
            className="portal-rh-arte__sombra"
            x="4"
            y="8"
            width="110"
            height="80"
            rx="12"
          />
          <rect
            className="portal-rh-arte__envelope"
            width="110"
            height="80"
            rx="12"
          />
          <path className="portal-rh-arte__aba" d="M 8 12 L 55 46 L 102 12" />
          <circle className="portal-rh-arte__contador" cx="108" cy="2" r="17" />
          <text
            className="portal-rh-arte__numero"
            x="108"
            y="7"
            textAnchor="middle"
          >
            {numero}
          </text>
        </g>
        {ROSTOS.map((pos, i) => {
          const p = rostos[i];
          const t = p ? tomDoAvatar(p.colaboradorId) : 0;
          return (
            <g
              key={`rosto-${i}`}
              className={`portal-rh-arte__rosto portal-rh-arte__rosto--tom-${t}`}
              transform={`translate(${pos.x} ${pos.y})`}
            >
              <circle r="20" />
              <text y="5" textAnchor="middle">
                {p ? iniciaisDe(p.nome) : ""}
              </text>
              {p?.situacao === "no_portal" ? (
                <g
                  className="portal-rh-arte__visto"
                  transform="translate(14 -14)"
                >
                  <circle r="8" />
                  <path d="M -4 0 L -1 3 L 4 -3" />
                </g>
              ) : null}
            </g>
          );
        })}
      </svg>
      <ol className="portal-rh-passos__fluxo">
        <li className="portal-rh-passos__etapa portal-rh-passos__etapa--atual">
          <IconeEnviar tamanho={14} />
          Você envia
        </li>
        <li className="portal-rh-passos__etapa">
          <IconeEmail tamanho={14} />
          Recebem o e-mail
        </li>
        <li className="portal-rh-passos__etapa">
          <IconeCadeado tamanho={14} />
          Criam a senha
        </li>
      </ol>
    </div>
  );
}
