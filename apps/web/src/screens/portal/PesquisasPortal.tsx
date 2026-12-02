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
import { plural } from "../../format/plural";
import { IconeAvancar, IconePesquisas, IconeVoltar } from "../../ui/icones";
import { ResponderPesquisa } from "../publico/ResponderPesquisa";
import { ROTULO_DO_MODELO } from "../pesquisas/textosDasPesquisas";
import { tempoParaResponder } from "../pesquisas/tempoEstimado";
import type { ModeloPesquisa } from "../../api/pesquisasClient";
import {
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
  const [aba, setAba] = useState<"abertas" | "respondidas">("abertas");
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
        subtitulo="Cada pesquisa diz se é identificada, confidencial ou anônima antes de você responder."
      />
      {carga.estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={carga.recarregar} />
      ) : !dados ? (
        <Carregando />
      ) : (
        <>
          <div className="portal-pilulas" role="tablist" aria-label="Pesquisas">
            <button
              type="button"
              role="tab"
              id="pesquisas-aba-abertas"
              aria-selected={aba === "abertas"}
              aria-controls="pesquisas-painel"
              className="portal-pilula"
              onClick={() => setAba("abertas")}
            >
              Para responder · {abertas.length}
            </button>
            <button
              type="button"
              role="tab"
              id="pesquisas-aba-respondidas"
              aria-selected={aba === "respondidas"}
              aria-controls="pesquisas-painel"
              className="portal-pilula"
              onClick={() => setAba("respondidas")}
            >
              Respondidas · {respondidas.length}
            </button>
          </div>
          {erro ? (
            <p className="portal-pesquisas__erro" role="alert">
              {erro}
            </p>
          ) : null}
          <div
            id="pesquisas-painel"
            role="tabpanel"
            aria-labelledby={
              aba === "abertas"
                ? "pesquisas-aba-abertas"
                : "pesquisas-aba-respondidas"
            }
          >
            {aba === "abertas" ? (
              abertas.length === 0 ? (
                <Cartao>
                  <div className="portal-vazio">
                    <IconePesquisas tamanho={32} />
                    <p className="portal-vazio__titulo">
                      Nenhuma pesquisa para responder
                    </p>
                    <p>
                      Quando a empresa enviar uma pesquisa para você, ela
                      aparece aqui.
                    </p>
                  </div>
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
                          <span className="portal-icone-quadro">
                            <IconePesquisas tamanho={20} />
                          </span>
                          <div className="portal-pesquisas__texto">
                            <h2
                              id={`pesquisa-${p.id}`}
                              className="portal-pesquisas__nome"
                            >
                              {p.nome}
                            </h2>
                            <span className="portal-pesquisas__selo">
                              {nomeDoModelo(p.modelo)}
                            </span>
                          </div>
                        </div>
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
                            {plural(p.perguntas, "pergunta", "perguntas")}
                          </li>
                          <li>{tempoParaResponder(p.modelo, p.perguntas)}</li>
                          <li>{MODO[p.identificacao]}</li>
                          {p.enviadaEm ? (
                            <li>Enviada em {diaDoInstante(p.enviadaEm)}</li>
                          ) : null}
                          {p.encerraEm ? (
                            <li>Até {diaDoInstante(p.encerraEm)}</li>
                          ) : null}
                        </ul>
                        <p className="portal-pesquisas__privacidade">
                          {PRIVACIDADE[p.identificacao]}
                        </p>
                        <div className="portal-pesquisas__acao">
                          <Button
                            type="button"
                            disabled={abrindo !== null}
                            onClick={() => void responder(p.id)}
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
              )
            ) : respondidas.length === 0 ? (
              <Cartao>
                <div className="portal-vazio">
                  <p className="portal-vazio__titulo">
                    Você ainda não respondeu pesquisas
                  </p>
                  <p>As pesquisas que você responder ficam registradas aqui.</p>
                </div>
              </Cartao>
            ) : (
              <Cartao>
                <ul className="portal-lista">
                  {respondidas.map((p) => (
                    <li key={p.id} className="portal-lista__item">
                      <span className="portal-icone-quadro">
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
            )}
          </div>
        </>
      )}
    </>
  );
}
