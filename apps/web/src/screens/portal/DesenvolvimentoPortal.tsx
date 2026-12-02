/**
 * T224 — Meu desenvolvimento no Portal (D5, D7): o PDI e as reuniões 1:1 da
 * própria pessoa, só leitura. Sem IA. A nota privada da 1:1 e da conversa do
 * PDI nunca chega aqui (o servidor não a manda).
 */
import { useEffect, useState } from "react";
import {
  obterDesenvolvimento,
  type DesenvolvimentoDoPortal,
} from "../../api/portalClient";
import { StatusBadge, type StatusVariant } from "../../components";
import { formatarDiaCivil, formatarInstante } from "../../format/data";
import { plural } from "../../format/plural";
import { IconeMediaGeral } from "../../ui/icones";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { abaDaRota, rotaDaTela } from "./telasDoPortal";
import "./DesenvolvimentoPortal.css";

type Pdi = DesenvolvimentoDoPortal["pdis"][number];
type Reuniao = DesenvolvimentoDoPortal["reunioes"][number];

const ESTADO_DO_PDI: Readonly<
  Record<Pdi["estado"], { rotulo: string; variante: StatusVariant }>
> = {
  em_andamento: { rotulo: "Em andamento", variante: "success" },
  pausado: { rotulo: "Pausado", variante: "warning" },
  concluido: { rotulo: "Concluído", variante: "neutral" },
};

const FOCO: Readonly<Record<string, string>> = {
  crescer_no_cargo: "Crescer no cargo",
  preparar_outro_cargo: "Preparar para outro cargo",
  novo_no_cargo: "Novo no cargo",
  sucessao: "Sucessão",
};

const ESTADO_DO_ENTREGAVEL: Readonly<
  Record<string, { rotulo: string; variante: StatusVariant }>
> = {
  pendente: { rotulo: "Pendente", variante: "neutral" },
  para_conferir: { rotulo: "Para conferir", variante: "info" },
  concluido: { rotulo: "Concluído", variante: "success" },
  nao_entregue: { rotulo: "Não entregue", variante: "danger" },
};

const RESULTADO: Readonly<Record<string, string>> = {
  atingido: "Atingido",
  parcial: "Parcial",
  nao_atingido: "Não atingido",
};

const ANDAMENTO: Readonly<Record<string, string>> = {
  sem_andamento: "Sem andamento",
  no_ritmo: "No ritmo",
  atencao: "Atenção",
  em_risco: "Em risco",
  travado: "Travado",
};

/**
 * Os comentários da 1:1 chegam como HTML limpo pelo servidor (lista
 * branca). Aqui viram só texto, por parágrafo: nada de HTML é injetado.
 */
export function textoDoHtml(html: string | null): string[] {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(
    html.replace(/<\/(p|li|div)>|<br\s*\/?>/gi, "\n"),
    "text/html",
  );
  return (doc.body.textContent ?? "")
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function periodo(inicio: string | null, fim: string | null): string | null {
  if (!inicio && !fim) return null;
  return `${formatarDiaCivil(inicio)} a ${formatarDiaCivil(fim)}`;
}

function CartaoDoPdi({ pdi }: { readonly pdi: Pdi }) {
  const estado = ESTADO_DO_PDI[pdi.estado];
  const tituloId = `pdi-${pdi.id}`;
  const intervalo = periodo(pdi.inicio, pdi.fim);
  return (
    <Cartao
      rotuloId={tituloId}
      titulo={pdi.titulo ?? "Plano de desenvolvimento"}
      acao={
        <StatusBadge variant={estado.variante}>{estado.rotulo}</StatusBadge>
      }
    >
      <dl className="portal-pares portal-pdi__resumo">
        {pdi.foco ? (
          <div>
            <dt>Foco</dt>
            <dd>{FOCO[pdi.foco] ?? pdi.foco}</dd>
          </div>
        ) : null}
        {intervalo ? (
          <div>
            <dt>Período</dt>
            <dd>{intervalo}</dd>
          </div>
        ) : null}
        <div>
          <dt>Gestor responsável</dt>
          <dd>{pdi.gestor ?? "—"}</dd>
        </div>
        {pdi.concluidoEm ? (
          <div>
            <dt>Concluído em</dt>
            <dd>{formatarInstante(pdi.concluidoEm).split(" às ")[0]}</dd>
          </div>
        ) : null}
      </dl>
      {pdi.descricao ? (
        <p className="portal-pdi__descricao">{pdi.descricao}</p>
      ) : null}

      {pdi.categorias.map((c) => (
        <section key={c.id} className="portal-pdi__categoria">
          <h3 className="portal-pdi__categoria-nome">{c.nome}</h3>
          <ul className="portal-pdi__pontos">
            {c.pontos.map((p) => (
              <li key={p.id} className="portal-pdi__ponto">
                <p className="portal-pdi__ponto-titulo">{p.titulo}</p>
                <p className="portal-lista__sub">
                  {p.prazo
                    ? `Prazo: ${formatarDiaCivil(p.prazo)}`
                    : "Sem prazo"}
                  {p.resultado
                    ? ` · Resultado: ${RESULTADO[p.resultado] ?? p.resultado}`
                    : ""}
                </p>
                {p.descricao ? (
                  <p className="portal-pdi__ponto-descricao">{p.descricao}</p>
                ) : null}
                {p.entregaveis.length > 0 ? (
                  <ul
                    className="portal-pdi__entregaveis"
                    aria-label={`Entregáveis de ${p.titulo}`}
                  >
                    {p.entregaveis.map((e) => {
                      const st = ESTADO_DO_ENTREGAVEL[e.estado] ?? {
                        rotulo: e.estado,
                        variante: "neutral" as const,
                      };
                      return (
                        <li key={e.id} className="portal-pdi__entregavel">
                          <span className="portal-pdi__entregavel-titulo">
                            {e.titulo}
                          </span>
                          <StatusBadge variant={st.variante}>
                            {st.rotulo}
                          </StatusBadge>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {pdi.conversas.length > 0 ? (
        <section className="portal-pdi__categoria">
          <h3 className="portal-pdi__categoria-nome">
            Conversas de acompanhamento
          </h3>
          <ul className="portal-lista">
            {pdi.conversas.map((c) => (
              <li
                key={c.id}
                className="portal-lista__item portal-pdi__conversa"
              >
                <div className="portal-lista__texto">
                  <p className="portal-lista__titulo">
                    {c.realizadaEm
                      ? `Realizada em ${formatarDiaCivil(c.realizadaEm)}`
                      : c.dataPrevista
                        ? `Prevista para ${formatarDiaCivil(c.dataPrevista)}`
                        : "Conversa"}
                    {c.andamento
                      ? ` · ${ANDAMENTO[c.andamento] ?? c.andamento}`
                      : ""}
                  </p>
                  {c.texto ? (
                    <p className="portal-pdi__texto">{c.texto}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Cartao>
  );
}

function CartaoDaReuniao({ r }: { readonly r: Reuniao }) {
  const tituloId = `reuniao-${r.id}`;
  const paragrafos = textoDoHtml(r.comentarios);
  return (
    <Cartao
      rotuloId={tituloId}
      titulo={`1:1 de ${formatarDiaCivil(r.data)}${r.horario ? ` às ${r.horario}` : ""}`}
    >
      <p className="portal-lista__sub">Com {r.gestor ?? "o RH"}</p>
      {paragrafos.length > 0 ? (
        <div className="portal-pdi__comentarios">
          {paragrafos.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </div>
      ) : (
        <p className="portal-lista__sub">Sem comentários registrados.</p>
      )}
      {r.entregaveis.length > 0 ? (
        <ul
          className="portal-pdi__entregaveis"
          aria-label="Entregáveis combinados"
        >
          {r.entregaveis.map((e) => (
            <li key={e.id} className="portal-pdi__entregavel">
              <span className="portal-pdi__entregavel-titulo">
                {e.titulo}
                <span className="portal-lista__sub">
                  {" "}
                  · {e.responsavel === "gestor" ? "Gestor" : "Você"}
                  {e.prazo ? ` · até ${formatarDiaCivil(e.prazo)}` : ""}
                </span>
              </span>
              <StatusBadge variant={e.concluido ? "success" : "neutral"}>
                {e.concluido ? "Concluído" : "Em aberto"}
              </StatusBadge>
            </li>
          ))}
        </ul>
      ) : null}
    </Cartao>
  );
}

/** A aba 1:1 no endereço: `#/portal/desenvolvimento?aba=reunioes`. */
const ABA_DA_1A1 = "reunioes";

function abaDoEndereco(): "pdi" | "1a1" {
  return abaDaRota(window.location.hash) === ABA_DA_1A1 ? "1a1" : "pdi";
}

export function DesenvolvimentoPortal() {
  const carga = useCarga(obterDesenvolvimento);
  const [aba, setAbaLocal] = useState<"pdi" | "1a1">(abaDoEndereco);
  // O endereço manda na aba: Voltar/Avançar e link com `?aba=reunioes`.
  useEffect(() => {
    const aoMudar = () => setAbaLocal(abaDoEndereco());
    window.addEventListener("popstate", aoMudar);
    window.addEventListener("hashchange", aoMudar);
    return () => {
      window.removeEventListener("popstate", aoMudar);
      window.removeEventListener("hashchange", aoMudar);
    };
  }, []);
  const setAba = (nova: "pdi" | "1a1") => {
    if (nova === aba) return;
    setAbaLocal(nova);
    window.history.pushState(
      window.history.state,
      "",
      `${rotaDaTela("desenvolvimento")}${nova === "1a1" ? `?aba=${ABA_DA_1A1}` : ""}`,
    );
  };
  const dados = carga.dados;
  return (
    <>
      <CabecalhoDaTela
        tela="desenvolvimento"
        subtitulo="Seu plano de desenvolvimento e o registro das reuniões 1:1, como o gestor e o RH registraram."
      />
      {carga.estado === "falha" && !dados ? (
        <FalhaAoCarregar onTentar={carga.recarregar} />
      ) : !dados ? (
        <Carregando />
      ) : (
        <>
          <div
            className="portal-abas"
            role="tablist"
            aria-label="Meu desenvolvimento"
          >
            <button
              type="button"
              role="tab"
              id="desenvolvimento-aba-pdi"
              aria-selected={aba === "pdi"}
              aria-controls="desenvolvimento-painel"
              className="evolli-aba"
              onClick={() => setAba("pdi")}
            >
              PDI
            </button>
            <button
              type="button"
              role="tab"
              id="desenvolvimento-aba-1a1"
              aria-selected={aba === "1a1"}
              aria-controls="desenvolvimento-painel"
              className="evolli-aba"
              onClick={() => setAba("1a1")}
            >
              Reuniões 1:1
            </button>
          </div>
          <div
            id="desenvolvimento-painel"
            role="tabpanel"
            aria-labelledby={
              aba === "pdi"
                ? "desenvolvimento-aba-pdi"
                : "desenvolvimento-aba-1a1"
            }
          >
            {aba === "pdi" ? (
              dados.pdis.length === 0 ? (
                <Cartao>
                  <div className="portal-vazio">
                    <IconeMediaGeral tamanho={32} />
                    <p className="portal-vazio__titulo">
                      Você ainda não tem um PDI
                    </p>
                    <p>
                      Quando o seu gestor ou o RH criar o seu plano de
                      desenvolvimento, ele aparece aqui.
                    </p>
                  </div>
                </Cartao>
              ) : (
                dados.pdis.map((p) => <CartaoDoPdi key={p.id} pdi={p} />)
              )
            ) : dados.reunioes.length === 0 ? (
              <Cartao>
                <div className="portal-vazio">
                  <p className="portal-vazio__titulo">
                    Nenhuma reunião 1:1 ainda
                  </p>
                  <p>
                    Quando o gestor ou o RH registrar uma 1:1 com você, o que
                    foi conversado e os entregáveis aparecem aqui.
                  </p>
                </div>
              </Cartao>
            ) : (
              <>
                <p className="portal-lista__sub portal-pdi__contagem">
                  {plural(
                    dados.reunioes.length,
                    "reunião registrada",
                    "reuniões registradas",
                  )}
                </p>
                {dados.reunioes.map((r) => (
                  <CartaoDaReuniao key={r.id} r={r} />
                ))}
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
