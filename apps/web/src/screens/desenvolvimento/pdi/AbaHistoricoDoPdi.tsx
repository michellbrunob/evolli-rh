/**
 * T218 — página do PDI › aba Histórico: a linha do tempo, do mais novo para o
 * mais antigo, agrupada por dia (de São Paulo), com os filtros Tudo, PDI,
 * Entregáveis, Arquivos, Conversas e Comentários. Transições aparecem como
 * "de → para"; comentários e motivos, citados. A nota privada nunca entra.
 */
import { useEffect, useState } from "react";
import type { EventoDoPdi, GrupoDeEvento } from "../../../api/pdiClient";
import { Button } from "../../../components/Button";
import {
  IconeComentario,
  IconeDocumento,
  IconeEstrela,
  IconeTempo,
  IconeVisto,
} from "../../../ui/icones";
import { Esqueleto } from "../../../ui/movimento";
import {
  dataCompleta,
  horaDoInstante,
  ROTULO_DO_ANDAMENTO,
  ROTULO_DO_ENTREGAVEL,
  ROTULO_DO_ESTADO,
} from "./regrasDoPdi";
import type { ServicoDoPdi } from "./servicoDoPdi";

type Filtro = GrupoDeEvento | "tudo";

const FILTROS: readonly { valor: Filtro; rotulo: string }[] = [
  { valor: "tudo", rotulo: "Tudo" },
  { valor: "pdi", rotulo: "PDI" },
  { valor: "entregaveis", rotulo: "Entregáveis" },
  { valor: "arquivos", rotulo: "Arquivos" },
  { valor: "conversas", rotulo: "Conversas" },
  { valor: "comentarios", rotulo: "Comentários" },
];

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export const diaPorExtenso = (dia: string) =>
  `${Number(dia.slice(8, 10))} de ${MESES[Number(dia.slice(5, 7)) - 1]} de ${dia.slice(0, 4)}`;

const VERBO: Readonly<Record<string, string>> = {
  pdi_criado: "criou o PDI",
  pdi_duplicado: "duplicou o PDI",
  estado_alterado: "mudou o estado do PDI",
  arquivado: "arquivou o PDI",
  desarquivado: "desarquivou o PDI",
  dados_alterados: "alterou os dados do PDI",
  gestor_trocado: "trocou o gestor responsável",
  periodo_alterado: "alterou o período",
  ponto_adicionado: "adicionou o ponto",
  ponto_removido: "removeu o ponto",
  entregavel_adicionado: "adicionou o entregável",
  entregavel_removido: "removeu o entregável",
  entregavel_estado: "mudou o entregável",
  comentario: "comentou em",
  ajuste_pedido: "pediu ajuste em",
  anexo_adicionado: "anexou",
  anexo_removido: "removeu o anexo",
  conversa_registrada: "registrou a conversa",
  conversa_agendada: "agendou uma conversa",
  conversa_alterada: "alterou a conversa",
  conversa_removida: "removeu a conversa",
  proximo_pdi_criado: "criou o próximo PDI",
};

/**
 * P1-15 — o verbo próprio do evento: a mudança de estado diz o que foi feito
 * (ativou, pausou, retomou, concluiu, cancelou; concluiu ou reabriu o
 * entregável) em vez de um "mudou" genérico.
 */
export function verboDoEvento(e: {
  readonly tipo: string;
  readonly de?: string | null;
  readonly para?: string | null;
}): string {
  if (e.tipo === "estado_alterado") {
    if (e.para === "em_andamento")
      return e.de === "pausado" ? "retomou o PDI" : "ativou o PDI";
    if (e.para === "pausado") return "pausou o PDI";
    if (e.para === "concluido") return "concluiu o PDI";
    if (e.para === "cancelado") return "cancelou o PDI";
  }
  if (e.tipo === "entregavel_estado") {
    if (e.para === "concluido") return "concluiu o entregável";
    if (e.de === "concluido") return "reabriu o entregável";
    if (e.para === "para_conferir") return "marcou como entregue";
    if (e.para === "nao_entregue") return "encerrou sem entrega";
  }
  return VERBO[e.tipo] ?? "atualizou o PDI";
}

/**
 * O rótulo de um valor de transição (estado, entregável, andamento, dia).
 * P2-10: um código cru ("concluido", "rascunho") nunca aparece: vira o
 * rótulo do estado em qualquer evento, e o desconhecido some.
 */
export function rotuloDoValor(
  tipo: string,
  valor: string | null,
): string | null {
  if (valor === null || valor === "") return null;
  if (tipo === "entregavel_estado" && valor in ROTULO_DO_ENTREGAVEL)
    return ROTULO_DO_ENTREGAVEL[valor as keyof typeof ROTULO_DO_ENTREGAVEL];
  if (tipo === "conversa_registrada" && valor in ROTULO_DO_ANDAMENTO)
    return ROTULO_DO_ANDAMENTO[valor as keyof typeof ROTULO_DO_ANDAMENTO];
  if (valor in ROTULO_DO_ESTADO)
    return ROTULO_DO_ESTADO[valor as keyof typeof ROTULO_DO_ESTADO];
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return dataCompleta(valor);
  if (/^[a-z]+(_[a-z]+)*$/.test(valor)) return null;
  return valor;
}

function IconeDoGrupo({ grupo }: { readonly grupo: GrupoDeEvento }) {
  switch (grupo) {
    case "entregaveis":
      return <IconeVisto tamanho={14} />;
    case "arquivos":
      return <IconeDocumento tamanho={14} />;
    case "conversas":
      return <IconeTempo tamanho={14} />;
    case "comentarios":
      return <IconeComentario tamanho={14} />;
    default:
      return <IconeEstrela tamanho={14} />;
  }
}

export function AbaHistoricoDoPdi({
  pdiId,
  servico,
  versao,
}: {
  readonly pdiId: string;
  readonly servico: ServicoDoPdi;
  /** Muda a cada alteração do PDI: a linha do tempo recarrega. */
  readonly versao: number;
}) {
  const [filtro, setFiltro] = useState<Filtro>("tudo");
  const [eventos, setEventos] = useState<EventoDoPdi[] | null>(null);
  const [falha, setFalha] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let vivo = true;
    setFalha(false);
    servico
      .eventosDoPdi(pdiId, filtro)
      .then((e) => vivo && setEventos(e))
      .catch(() => vivo && setFalha(true));
    return () => {
      vivo = false;
    };
  }, [pdiId, servico, filtro, versao, tentativa]);

  const dias: { dia: string; itens: EventoDoPdi[] }[] = [];
  for (const e of eventos ?? []) {
    const ultimo = dias[dias.length - 1];
    if (ultimo?.dia === e.dia) ultimo.itens.push(e);
    else dias.push({ dia: e.dia, itens: [e] });
  }

  return (
    <section
      className="pdi-linha-do-tempo"
      aria-labelledby="pdi-historico-titulo"
    >
      <header className="pdi-plano-pagina__cabeca">
        <span>
          <h2 id="pdi-historico-titulo" className="pdi-secao-titulo">
            Histórico
          </h2>
          <span className="pdi-secao-apoio">
            Tudo o que mudou no PDI, do mais novo para o mais antigo
          </span>
        </span>
        <div
          className="pdi-segmentos pdi-segmentos--compacto"
          role="group"
          aria-label="Filtrar o histórico"
        >
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              type="button"
              className={
                filtro === f.valor
                  ? "pdi-segmento pdi-segmento--marcado"
                  : "pdi-segmento"
              }
              aria-pressed={filtro === f.valor}
              onClick={() => setFiltro(f.valor)}
            >
              {f.rotulo}
            </button>
          ))}
        </div>
      </header>
      {falha ? (
        <div className="pdi-falha" role="alert">
          <p>Não foi possível carregar o histórico.</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setTentativa((t) => t + 1)}
          >
            Tentar de novo
          </Button>
        </div>
      ) : eventos === null ? (
        <Esqueleto rotulo="Carregando o histórico…" linhas={4} />
      ) : eventos.length === 0 ? (
        <p className="pdi-vazio">Nada por aqui neste filtro.</p>
      ) : (
        <div className="pdi-cartao pdi-linha-do-tempo__lista">
          {dias.map((d) => (
            <section key={d.dia} aria-label={diaPorExtenso(d.dia)}>
              <h3 className="pdi-linha-do-tempo__dia">
                {diaPorExtenso(d.dia)}
              </h3>
              <ol className="pdi-linha-do-tempo__eventos">
                {d.itens.map((e) => {
                  const de = rotuloDoValor(e.tipo, e.de);
                  const para = rotuloDoValor(e.tipo, e.para);
                  const citado =
                    e.tipo === "comentario" ||
                    e.tipo === "ajuste_pedido" ||
                    e.tipo === "estado_alterado";
                  return (
                    <li key={e.id} className="pdi-evento">
                      <span className="pdi-evento__hora">
                        {horaDoInstante(e.criadoEm)}
                      </span>
                      <span className="pdi-evento__icone" aria-hidden="true">
                        <IconeDoGrupo grupo={e.grupo} />
                      </span>
                      <span className="pdi-evento__corpo">
                        <span className="pdi-evento__frase">
                          <strong>{e.autor ?? "Sistema"}</strong>{" "}
                          {verboDoEvento(e)}
                          {e.alvoTitulo ? (
                            <>
                              {" "}
                              <strong>{e.alvoTitulo}</strong>
                            </>
                          ) : null}
                        </span>
                        {de || para ? (
                          <span className="pdi-evento__transicao">
                            {de ? <s>{de}</s> : null}
                            {de && para ? (
                              <span aria-label="para"> › </span>
                            ) : null}
                            {para ? <span>{para}</span> : null}
                          </span>
                        ) : null}
                        {e.texto && citado ? (
                          <span className="pdi-evento__citacao">
                            “{e.texto}”
                          </span>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
