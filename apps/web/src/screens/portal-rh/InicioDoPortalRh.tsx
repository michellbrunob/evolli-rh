/**
 * T224 — página inicial do Portal no painel do RH: a data e a saudação, o
 * cartão "Primeiros passos" (quem pode receber o convite agora, quem precisa
 * de e-mail e quem já entrou), as aprovações que chegam pelo Portal
 * (alterações de dados e pedidos, com contador) e, ao lado, o cartão
 * "Convites do Portal" e os aniversariantes.
 */
import { useEffect, useState } from "react";
import {
  listarAlteracoes,
  listarPedidosDoPortal,
  type ResumoDosConvites,
} from "../../api/portalClient";
import { Button } from "../../components";
import { diaCivilDeHoje, diaPorExtensoComSemana } from "../../format/data";
import { plural } from "../../format/plural";
import { IconeEnviar } from "../../ui/icones";
import { AlteracoesDoPortal } from "./AlteracoesDoPortal";
import { AniversariantesDoPortal } from "./AniversariantesDoPortal";
import { PedidosDoPortal } from "./PedidosDoPortal";
import {
  cargoEDepartamento,
  comDiaDaSemanaCompleto,
  loteDaGaveta,
  loteDosProntos,
  pessoasDaGaveta,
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
            ? `Olá, ${primeiroNome}! Este é o Portal do colaborador.`
            : "Olá! Este é o Portal do colaborador."}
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
              O Portal já está pronto.
              <br />
              Falta trazer o time.
            </h2>
            <p className="portal-rh-passos__descricao">
              Cada pessoa recebe um e-mail, cria a própria senha e passa a ver
              os próprios dados, os benefícios e as pesquisas da empresa.
            </p>
            <ul
              className="portal-rh-passos__numeros"
              aria-label="Situação do time"
            >
              <li>
                <span
                  className="portal-rh__bolinha portal-rh__bolinha--sucesso"
                  aria-hidden="true"
                />
                <strong>{`${r.comEmail} com e-mail`}</strong>
                <span>recebem o convite agora</span>
              </li>
              <li>
                <span
                  className="portal-rh__bolinha portal-rh__bolinha--atencao"
                  aria-hidden="true"
                />
                <strong>{`${r.semEmail} sem e-mail`}</strong>
                <span>complete o cadastro</span>
              </li>
              <li>
                <span
                  className="portal-rh__bolinha portal-rh__bolinha--neutra"
                  aria-hidden="true"
                />
                <strong>{`${r.noPortal} no Portal`}</strong>
                <span>
                  {r.noPortal === 1
                    ? "pessoa já entrou"
                    : "pessoas já entraram"}
                </span>
              </li>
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
              <Button
                type="button"
                variant="secondary"
                onClick={onComoFunciona}
              >
                Como funciona
              </Button>
              <button
                type="button"
                className="portal-rh__link"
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
                    aria-label={plural(pendentes[id], "pendente", "pendentes")}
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
                onPendentes={(n) => setPendentes((p) => ({ ...p, pedidos: n }))}
              />
            )}
          </div>
        </section>

        <aside className="portal-rh-inicio__lateral" aria-label="Convites">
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
                    <span className="portal-rh__avatar" aria-hidden="true">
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
          <AniversariantesDoPortal />
        </aside>
      </div>
    </div>
  );
}

/** Envelope com o número, avatares de quem já entrou e o fluxo em 3 passos. */
function Ilustracao({
  numero,
  dados,
}: {
  readonly numero: number;
  readonly dados: ResumoDosConvites;
}) {
  const rostos = dados.pessoas
    .filter((p) => p.situacao !== "sem_email" && p.situacao !== "outra_conta")
    .slice(0, 4);
  return (
    <div className="portal-rh-passos__ilustracao" aria-hidden="true">
      <div className="portal-rh-passos__envelope">
        <IconeEnviar tamanho={32} />
        <span className="portal-rh-passos__contagem">{numero}</span>
      </div>
      <div className="portal-rh-passos__rostos">
        {rostos.map((p) => (
          <span
            key={p.colaboradorId}
            className={
              p.situacao === "no_portal"
                ? "portal-rh__avatar portal-rh__avatar--entrou"
                : "portal-rh__avatar"
            }
          >
            {iniciaisDe(p.nome)}
          </span>
        ))}
      </div>
      <ol className="portal-rh-passos__fluxo">
        <li className="portal-rh-passos__etapa portal-rh-passos__etapa--atual">
          Você envia
        </li>
        <li className="portal-rh-passos__etapa">Recebem o e-mail</li>
        <li className="portal-rh-passos__etapa">Criam a senha</li>
      </ol>
    </div>
  );
}
