/**
 * T222 — R-26/R-27: o histórico de 1:1 de uma pessoa. Situação, cargo e
 * gestor; cartões (última, total e desde quando, entregáveis abertos e PDI,
 * só informativo — D4); a linha do tempo da mais recente para a mais
 * antiga. Vazio: a chamada para registrar. Atalho ao cadastro da pessoa.
 */
import { useEffect, useState } from "react";
import { EmptyState, StatusBadge } from "../../../components";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../../ui";
import {
  IconeComentario,
  IconeMaisAcoes,
  IconePerfil,
} from "../../../ui/icones";
import { plural } from "../../../format/plural";
import type { HistoricoDe1a1 } from "../../../api/reunioes1a1Client";
import {
  dataCurta,
  diaDaSemana,
  ROTULO_DA_SITUACAO,
  textoHaDias,
  TOM_DA_SITUACAO,
} from "./regrasDas1a1";
import type { ServicoDas1a1 } from "./servicoDas1a1";
import "../pdi/Pdi.css";
import "./Reunioes.css";

export function HistoricoDa1a1({
  servico,
  tituloId,
  colaboradorId,
  onAbrir,
  onRegistrar,
  onAbrirFicha,
}: {
  readonly servico: ServicoDas1a1;
  readonly tituloId: string;
  readonly colaboradorId: string;
  readonly onAbrir: (reuniaoId: string) => void;
  readonly onRegistrar: (colaboradorId: string) => void;
  readonly onAbrirFicha: (colaboradorId: string) => void;
}) {
  const [h, setH] = useState<HistoricoDe1a1 | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vivo = true;
    servico
      .historico(colaboradorId)
      .then((d) => vivo && setH(d))
      .catch(() => vivo && setFalhou(true));
    return () => {
      vivo = false;
    };
  }, [servico, colaboradorId]);

  if (falhou) {
    return (
      <div className="desenvolvimento">
        <h1 id={tituloId} className="desenvolvimento__titulo" tabIndex={-1}>
          Reuniões 1:1
        </h1>
        <p className="desenvolvimento__nota" role="status">
          Não foi possível carregar o histórico desta pessoa.
        </p>
      </div>
    );
  }
  if (!h) {
    return (
      <div
        className="desenvolvimento"
        role="status"
        aria-label="Carregando o histórico…"
      >
        <span className="desenvolvimento__esqueleto-linha" />
      </div>
    );
  }
  const nome = h.colaborador.nome;
  return (
    <div className="desenvolvimento">
      <header className="desenvolvimento__cabecalho">
        <div className="desenvolvimento__titulos">
          <h1 id={tituloId} className="desenvolvimento__titulo" tabIndex={-1}>
            {nome}
          </h1>
          <p className="reunioes__dados">
            <StatusBadge variant={TOM_DA_SITUACAO[h.situacao]}>
              {ROTULO_DA_SITUACAO[h.situacao]}
            </StatusBadge>
            <span>{h.colaborador.cargo?.nome ?? "Sem cargo"}</span>
            <span>
              {h.gestor ? `Gestor: ${h.gestor.nome}` : "Sem gestor no cadastro"}
            </span>
          </p>
        </div>
        <div className="desenvolvimento__acoes-topo">
          {/* Revisão T222 (menus, item 7): as ações da pessoa num ⋯. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button aria-label="Mais ações">
                <IconeMaisAcoes tamanho={16} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="desenvolvimento__menu">
              {h.podeRegistrar ? (
                <DropdownMenuItem
                  icone={<IconeComentario tamanho={16} />}
                  onSelect={() => onRegistrar(h.colaborador.id)}
                >
                  Registrar 1:1
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                icone={<IconePerfil tamanho={16} />}
                onSelect={() => onAbrirFicha(h.colaborador.id)}
              >
                Abrir cadastro
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <section className="reunioes__cartoes" aria-label="Resumo">
        <div className="pdi-cartao">
          <p className="pdi-cartao__apoio">Última 1:1</p>
          <p className="pdi-cartao__titulo">
            {h.ultima
              ? `${dataCurta(h.ultima)} (${textoHaDias(h.diasDesde)})`
              : "Nenhuma ainda"}
          </p>
        </div>
        <div className="pdi-cartao">
          <p className="pdi-cartao__apoio">1:1 feitas</p>
          <p className="pdi-cartao__titulo">
            {h.total === 0 ? "0" : `${h.total} desde ${dataCurta(h.primeira)}`}
          </p>
        </div>
        <div className="pdi-cartao">
          <p className="pdi-cartao__apoio">Entregáveis abertos</p>
          <p className="pdi-cartao__titulo">
            {h.entregaveisAbertos === 0 ? "Nenhum" : h.entregaveisAbertos}
          </p>
        </div>
        <div className="pdi-cartao">
          <p className="pdi-cartao__apoio">PDI</p>
          <p className="pdi-cartao__titulo">
            {h.pdi
              ? h.pdi.titulo?.trim() || "PDI em andamento"
              : "Sem PDI em andamento"}
          </p>
        </div>
      </section>

      <section className="pdi-cartao" aria-labelledby="historico-1a1">
        <h2 id="historico-1a1" className="pdi-cartao__titulo">
          {`1:1 com ${nome}`}
        </h2>
        {h.reunioes.length === 0 ? (
          <EmptyState
            headingLevel={3}
            icon={<IconeComentario tamanho={20} />}
            title={`Nenhuma 1:1 com ${nome} ainda`}
            description="Registre a primeira conversa para acompanhar o que foi falado e os entregáveis combinados."
            action={
              h.podeRegistrar ? (
                <Button onClick={() => onRegistrar(h.colaborador.id)}>
                  Registrar 1:1
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <p className="pdi-ajuda">Da mais recente para a mais antiga.</p>
            <ol className="reunioes__linha-do-tempo">
              {h.reunioes.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="reunioes__pessoa"
                    onClick={() => onAbrir(r.id)}
                  >
                    <span className="pdi-entregavel__textos">
                      <span className="pdi-entregavel__titulo">
                        {`${dataCurta(r.data)} · ${diaDaSemana(r.data)}${r.horario ? `, ${r.horario}` : ""}`}
                      </span>
                      <span className="pdi-entregavel__estado">
                        {`Com ${r.gestor?.nome ?? "RH"} · ${plural(r.entregaveis, "entregável", "entregáveis")}${
                          r.abertos > 0
                            ? ` (${plural(r.abertos, "aberto", "abertos")})`
                            : ""
                        }`}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}
