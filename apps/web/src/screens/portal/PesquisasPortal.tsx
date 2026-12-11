/**
 * T224 — Pesquisas no Portal (D5): as que a empresa enviou para a pessoa,
 * para responder, e as já respondidas. Responder abre a mesma tela do link
 * público, em tela cheia, já identificada pela sessão (o servidor devolve o
 * passe): sem pedir CPF e nascimento de novo. Na anônima, só o link.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  abrirPesquisa,
  listarPesquisas,
  type PesquisasDoPortal,
} from "../../api/portalClient";
import { Button } from "../../components";
import { formatarDiaCivil, formatarInstante } from "../../format/data";
import {
  IconeAvancar,
  IconeCalendario,
  IconePesquisas,
  IconeRelogio,
  IconeVer,
  IconeVoltar,
} from "../../ui/icones";
import { ResponderPesquisa } from "../publico/ResponderPesquisa";
import { ROTULO_DO_MODELO } from "../pesquisas/textosDasPesquisas";
import { minutosDaPesquisa } from "../pesquisas/tempoEstimado";
import type { ModeloPesquisa } from "../../api/pesquisasClient";
import {
  VazioDoPortal,
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { usePortal } from "./contextoDoPortal";
import "./PesquisasPortal.css";

type Identificacao =
  PesquisasDoPortal["paraResponder"][number]["identificacao"];

const MODO: Readonly<Record<Identificacao, string>> = {
  identificada: "Identificada",
  confidencial: "Confidencial",
  anonima: "Anônima",
};

const PRIVACIDADE: Readonly<Record<Identificacao, string>> = {
  identificada: "O RH vê suas respostas com o seu nome.",
  confidencial:
    "O RH vê só os resultados agrupados, nunca a sua resposta sozinha.",
  anonima: "Ninguém consegue ligar a resposta a você.",
};

function nomeDoModelo(modelo: string): string {
  return ROTULO_DO_MODELO[modelo as ModeloPesquisa] ?? "Pesquisa";
}

/**
 * P-30 — o tempo curto do cartão ("~2 min"): o mesmo cálculo da introdução
 * da resposta (minutos do modelo ou a regra por pergunta).
 */
export function tempoCurto(modelo: string, perguntas: number): string {
  return `~${Math.max(1, Math.round(minutosDaPesquisa(modelo, perguntas)))} min`;
}

function diaDoInstante(valor: string | null): string {
  return formatarInstante(valor).split(" às ")[0] ?? "—";
}

interface Abertura {
  readonly token: string;
  readonly passe: string | null;
  readonly primeiroNome: string | null;
}

export function PesquisasPortal() {
  const { recarregarPerfil } = usePortal();
  const carga = useCarga(listarPesquisas);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberta, setAberta] = useState<Abertura | null>(null);
  const voltarRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (aberta) voltarRef.current?.focus();
  }, [aberta]);

  async function responder(id: string) {
    setErro(null);
    setAbrindo(id);
    try {
      setAberta(await abrirPesquisa(id));
    } catch {
      setErro(
        "Esta pesquisa não está disponível agora. Ela pode ter sido encerrada ou já respondida.",
      );
      carga.recarregar();
    } finally {
      setAbrindo(null);
    }
  }

  function fechar() {
    setAberta(null);
    carga.recarregar();
    recarregarPerfil();
  }

  if (aberta) {
    // Tela cheia por cima do Portal (fora do menu e do cabeçalho).
    return createPortal(
      <div
        className="portal-pesquisa-cheia"
        role="dialog"
        aria-modal="true"
        aria-label="Responder pesquisa"
      >
        <div className="portal-pesquisa-cheia__topo">
          <button
            ref={voltarRef}
            type="button"
            className="evolli-button evolli-button--subtle"
            onClick={fechar}
          >
            <IconeVoltar tamanho={16} />
            Voltar para pesquisas
          </button>
        </div>
        <div className="portal-pesquisa-cheia__corpo">
          <ResponderPesquisa
            token={aberta.token}
            noPortal
            {...(aberta.passe
              ? {
                  passeInicial: {
                    passe: aberta.passe,
                    primeiroNome: aberta.primeiroNome ?? "",
                  },
                }
              : {})}
          />
        </div>
      </div>,
      document.body,
    );
  }

  const dados = carga.dados;
  const abertas = dados?.paraResponder ?? [];
  const respondidas = dados?.respondidas ?? [];

  return (
    <>
      <CabecalhoDaTela
        tela="pesquisas"
        subtitulo="Sua opinião ajuda a empresa a melhorar. Cada pesquisa mostra se é anônima, confidencial ou identificada."
      />
      {carga.estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={carga.recarregar} />
      ) : !dados ? (
        <Carregando />
      ) : (
        <>
          {erro ? (
            <p className="portal-pesquisas__erro" role="alert">
              {erro}
            </p>
          ) : null}
          {/* P-30 — seção "Para responder" com contador (sem pílulas). */}
          <section
            className="portal-pesquisas__secao"
            aria-labelledby="pesquisas-para-responder"
          >
            <h2
              id="pesquisas-para-responder"
              className="portal-pesquisas__secao-titulo"
            >
              Para responder
              <span className="portal-pesquisas__contador">
                {abertas.length}
              </span>
            </h2>
            {abertas.length === 0 ? (
              <Cartao>
                <VazioDoPortal
                  icone={<IconePesquisas tamanho={24} />}
                  titulo="Nenhuma pesquisa para responder"
                  texto="Quando a empresa enviar uma pesquisa para você, ela aparece aqui."
                />
              </Cartao>
            ) : (
              <ul className="portal-pesquisas">
                {abertas.map((p) => (
                  <li key={p.id} className="portal-pesquisas__item">
                    <article
                      className="portal-cartao portal-pesquisas__cartao"
                      aria-labelledby={`pesquisa-${p.id}`}
                    >
                      <div className="portal-pesquisas__topo">
                        <span
                          className="portal-icone-quadro"
                          aria-hidden="true"
                        >
                          <IconePesquisas tamanho={20} />
                        </span>
                        <span className="portal-pesquisas__selo">
                          {nomeDoModelo(p.modelo)}
                        </span>
                      </div>
                      <h3
                        id={`pesquisa-${p.id}`}
                        className="portal-pesquisas__nome"
                      >
                        {p.nome}
                      </h3>
                      {p.descricao ? (
                        <p className="portal-pesquisas__descricao">
                          {p.descricao}
                        </p>
                      ) : null}
                      <ul
                        className="portal-pesquisas__meta"
                        aria-label="Sobre esta pesquisa"
                      >
                        <li>
                          <IconeRelogio tamanho={14} />
                          {tempoCurto(p.modelo, p.perguntas)}
                        </li>
                        <li>
                          <IconeVer tamanho={14} />
                          {MODO[p.identificacao]}
                        </li>
                        {p.enviadaEm ? (
                          <li>
                            <IconeCalendario tamanho={14} />
                            Enviada em {diaDoInstante(p.enviadaEm)}
                          </li>
                        ) : null}
                        {p.encerraEm ? (
                          <li>
                            <IconeCalendario tamanho={14} />
                            Até {diaDoInstante(p.encerraEm)}
                          </li>
                        ) : null}
                      </ul>
                      <div className="portal-pesquisas__rodape">
                        <p className="portal-pesquisas__privacidade">
                          {PRIVACIDADE[p.identificacao]}
                        </p>
                        <Button
                          type="button"
                          disabled={abrindo !== null}
                          onClick={() => void responder(p.id)}
                          aria-busy={abrindo === p.id}
                        >
                          {abrindo === p.id ? "Abrindo…" : "Responder agora"}
                          {abrindo === p.id ? null : (
                            <IconeAvancar tamanho={16} />
                          )}
                        </Button>
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {respondidas.length > 0 ? (
            <section
              className="portal-pesquisas__secao"
              aria-labelledby="pesquisas-respondidas"
            >
              <h2
                id="pesquisas-respondidas"
                className="portal-pesquisas__secao-titulo"
              >
                Respondidas
                <span className="portal-pesquisas__contador">
                  {respondidas.length}
                </span>
              </h2>
              <Cartao>
                <ul className="portal-lista">
                  {respondidas.map((p) => (
                    <li key={p.id} className="portal-lista__item">
                      <span className="portal-icone-quadro" aria-hidden="true">
                        <IconePesquisas tamanho={20} />
                      </span>
                      <div className="portal-lista__texto">
                        <p className="portal-lista__titulo">{p.nome}</p>
                        <p className="portal-lista__sub">
                          {nomeDoModelo(p.modelo)} · {MODO[p.identificacao]}
                          {p.respondidaEm
                            ? ` · Respondida em ${formatarDiaCivil(p.respondidaEm)}`
                            : ""}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Cartao>
            </section>
          ) : null}
        </>
      )}
    </>
  );
}
