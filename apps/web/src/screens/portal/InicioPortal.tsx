/**
 * T224 — Início do Portal (D5): a data por extenso, as boas-vindas, o bloco
 * "Para você" com as pendências da própria pessoa (cada uma leva à tela que
 * a resolve) e, ao lado, os próximos eventos da empresa (feriados ficam no
 * Calendário) e os aniversariantes.
 * T225 — o Mural do Portal entra abaixo do "Para você"; ao lado, a imagem
 * fixada pela empresa e os próximos eventos do mural. Abrir o Início zera o
 * contador de novidades do menu.
 */
import { useEffect, useMemo } from "react";
import { obterInicio, type InicioDoPortal } from "../../api/portalClient";
import { clienteDoMural } from "../../api/muralClient";
import { MuralDoPortal } from "../mural/MuralDoPortal";
import {
  ImagemFixadaDoMural,
  ProximosEventosDoMural,
} from "../mural/LateralDoMural";
import { Button } from "../../components";
import {
  diaCivilDeHoje,
  diaEMesAbreviado,
  diaPorExtensoComSemana,
} from "../../format/data";
import { plural } from "../../format/plural";
import {
  IconeAviao,
  IconeAvancar,
  IconeBolo,
  IconeCalendario,
  IconeFolha,
  IconePerfil,
  IconePesquisas,
  IconeSucesso,
} from "../../ui/icones";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { iniciais, primeiroNome, usePortal } from "./contextoDoPortal";
import type { TelaDoPortal } from "./telasDoPortal";
import "./InicioPortal.css";

interface Pendencia {
  readonly chave: string;
  readonly titulo: string;
  readonly texto: string;
  readonly acao: string;
  readonly tela: TelaDoPortal;
  readonly icone: typeof IconePesquisas;
}

/** As pendências da pessoa, na ordem em que pedem ação. */
export function pendenciasDoInicio(
  p: InicioDoPortal["pendencias"],
): Pendencia[] {
  const lista: Pendencia[] = [];
  if (p.pesquisas > 0) {
    lista.push({
      chave: "pesquisas",
      titulo: plural(p.pesquisas, "pesquisa aberta", "pesquisas abertas"),
      texto: "Sua opinião ajuda a empresa",
      acao: "Responder",
      tela: "pesquisas",
      icone: IconePesquisas,
    });
  }
  const aConfirmar = p.holeritesAConfirmar ?? 0;
  if (aConfirmar > 0) {
    lista.push({
      chave: "holerites",
      titulo: plural(
        aConfirmar,
        "holerite para confirmar",
        "holerites para confirmar",
      ),
      texto: "O RH pediu que você confirme o recebimento.",
      acao: "Confirmar",
      tela: "holerite",
      icone: IconeFolha,
    });
  }
  if (p.pedidosEmAberto > 0) {
    lista.push({
      chave: "pedidos",
      titulo: plural(
        p.pedidosEmAberto,
        "pedido aguardando resposta",
        "pedidos aguardando resposta",
      ),
      texto: "O RH responde por Férias e ausências.",
      acao: "Acompanhar",
      tela: "ferias",
      icone: IconeAviao,
    });
  }
  if (p.alteracaoPendente) {
    lista.push({
      chave: "dados",
      titulo: "Alteração de dados em análise",
      texto: "O RH vai conferir o que você pediu para mudar.",
      acao: "Ver",
      tela: "dados",
      icone: IconePerfil,
    });
  }
  return lista;
}

/** "Quarta-feira, 2 de dezembro": o dia da semana completo no cabeçalho. */
export function dataDoCabecalho(dia: string): string {
  return diaPorExtensoComSemana(dia).replace(
    /^(Segunda|Terça|Quarta|Quinta|Sexta)(?=,)/,
    "$1-feira",
  );
}

/** "10 dez": o dia do aniversário, sem zero à esquerda. */
export function diaDoAniversario(dia: string): string {
  const d = diaEMesAbreviado(dia);
  return d ? `${Number(d.dia)} ${d.mes}` : "—";
}

/**
 * P-32 — o Início mostra só eventos da empresa; feriados ficam no
 * Calendário. (Eventos da empresa chegam com o mural, na fatia 2.)
 */
export function eventosDaEmpresa<T extends { tipo: string }>(
  eventos: readonly T[],
): T[] {
  return eventos.filter((e) => e.tipo !== "feriado");
}

export function InicioPortal() {
  const { perfil, navegar, celular, recarregarPerfil } = usePortal();
  const { dados, estado, recarregar } = useCarga(obterInicio);
  const hoje = diaCivilDeHoje();
  const mural = useMemo(() => clienteDoMural("colaborador"), []);
  const novas = perfil.pendencias.muralNovas ?? 0;

  // R-19 — abrir o Início é ver o mural: zera o contador do menu.
  useEffect(() => {
    if (novas === 0) return;
    void mural.marcarVisita().then(recarregarPerfil, () => undefined);
  }, [mural, novas, recarregarPerfil]);

  return (
    <div className="portal-inicio">
      <CabecalhoDaTela
        tela="inicio"
        antes={dataDoCabecalho(hoje)}
        titulo={`Boas-vindas ao portal, ${primeiroNome(perfil.nome)}!`}
      />
      {estado === "carregando" && !dados ? <Carregando /> : null}
      {estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={recarregar} />
      ) : null}
      {dados ? (
        <div className="portal-grade">
          <div>
            <ParaVoce
              pendencias={pendenciasDoInicio(dados.pendencias)}
              onIr={navegar}
              compacto={celular}
            />
            <MuralDoPortal lado="colaborador" cliente={mural} />
          </div>
          <div className="portal-grade__lateral">
            <ImagemFixadaDoMural
              cliente={mural}
              embrulho={(c) => (
                <Cartao className="portal-cartao--suave">{c}</Cartao>
              )}
            />
            <Cartao
              titulo={
                <span className="portal-inicio__titulo-com-icone">
                  <IconeCalendario tamanho={18} />
                  Próximos eventos
                </span>
              }
              rotuloId="portal-inicio-eventos"
              className="portal-cartao--acao-na-linha portal-cartao--suave"
              acao={
                <button
                  type="button"
                  className="portal-inicio__link"
                  onClick={() => navegar("calendario")}
                >
                  Ver calendário
                </button>
              }
            >
              <ProximosEventosDoMural cliente={mural} />
            </Cartao>
            <Cartao
              titulo={
                <span className="portal-inicio__titulo-com-icone">
                  <IconeBolo tamanho={18} />
                  Aniversariantes
                </span>
              }
              rotuloId="portal-inicio-aniversarios"
              className="portal-cartao--suave"
            >
              <p className="portal-inicio__subtitulo">Próximos</p>
              {dados.aniversarios.length === 0 ? (
                <p className="portal-inicio__vazio">
                  Ninguém faz aniversário nos próximos 30 dias.
                </p>
              ) : (
                <ul className="portal-lista">
                  {dados.aniversarios.map((a) => (
                    <li
                      key={`${a.dia}-${a.nome}`}
                      className="portal-lista__item"
                    >
                      <span className="portal-avatar" aria-hidden="true">
                        {iniciais(a.nome)}
                      </span>
                      <span className="portal-lista__texto">
                        <p className="portal-lista__titulo portal-inicio__nome">
                          {a.nome}
                        </p>
                      </span>
                      <span className="portal-inicio__dia">
                        {diaDoAniversario(a.dia)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Cartao>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ParaVoce({
  pendencias,
  onIr,
  compacto,
}: {
  readonly pendencias: readonly Pendencia[];
  readonly onIr: (tela: TelaDoPortal) => void;
  readonly compacto: boolean;
}) {
  // Celular: sem o título "Para você"; cada pendência é uma linha inteira
  // que leva à tela dela (contador e seta à direita).
  if (compacto && pendencias.length > 0) {
    return (
      <section aria-label="Pendências" className="portal-inicio__linhas">
        {pendencias.map((p) => {
          const Icone = p.icone;
          return (
            <button
              key={p.chave}
              type="button"
              className="portal-inicio__linha"
              onClick={() => onIr(p.tela)}
            >
              <span className="portal-icone-quadro" aria-hidden="true">
                <Icone tamanho={20} />
              </span>
              <span className="portal-lista__texto">
                <span className="portal-lista__titulo">{p.titulo}</span>
                <span className="portal-lista__sub">{p.texto}</span>
              </span>
              <IconeAvancar tamanho={20} />
            </button>
          );
        })}
      </section>
    );
  }
  return (
    <Cartao
      rotuloId="portal-inicio-para-voce"
      className="portal-cartao--suave portal-inicio__para-voce"
      titulo={
        <>
          Para você
          {pendencias.length > 0 ? (
            <span className="portal-inicio__contador">
              <span aria-hidden="true">{pendencias.length}</span>
              <span className="portal-so-leitor">
                {plural(pendencias.length, "pendência", "pendências")}
              </span>
            </span>
          ) : null}
        </>
      }
      acao={
        pendencias.length > 0 && !compacto ? (
          <span className="portal-inicio__nota">Some quando você resolver</span>
        ) : undefined
      }
    >
      {pendencias.length === 0 ? (
        <div className="portal-vazio">
          <IconeSucesso tamanho={32} />
          <p className="portal-vazio__titulo">Tudo em dia</p>
          <p>Nada esperando por você agora.</p>
        </div>
      ) : (
        <ul className="portal-lista">
          {pendencias.map((p) => {
            const Icone = p.icone;
            return (
              <li key={p.chave} className="portal-lista__item">
                <span className="portal-icone-quadro" aria-hidden="true">
                  <Icone tamanho={20} />
                </span>
                <span className="portal-lista__texto">
                  <p className="portal-lista__titulo">{p.titulo}</p>
                  <p className="portal-lista__sub">{p.texto}</p>
                </span>
                {compacto ? (
                  <button
                    type="button"
                    className="portal-inicio__seta"
                    aria-label={`${p.acao}: ${p.titulo}`}
                    onClick={() => onIr(p.tela)}
                  >
                    <IconeAvancar tamanho={20} />
                  </button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    className="portal-botao-neutro"
                    onClick={() => onIr(p.tela)}
                    aria-label={`${p.acao}: ${p.titulo}`}
                  >
                    {p.acao}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Cartao>
  );
}
