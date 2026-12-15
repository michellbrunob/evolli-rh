/**
 * T224 — Férias e ausências (D5): saldo, regras, os pedidos da pessoa e o
 * pedido novo. O pedido é conferido AO VIVO (a mesma simulação do servidor:
 * CLT e política da empresa) e de novo no envio; o que bloqueia aparece em
 * frases claras. O pedido fica aguardando o RH; a pessoa cancela só o que
 * ela pediu e ainda aguarda.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button, StatusBadge } from "../../components";
import { Sheet } from "../../ui";
import {
  cancelarPedido,
  enviarPedido,
  ErroDoPortal,
  obterFerias,
  responderSugestao,
  simularPedido,
  type AusenciaDoPortal,
  type FeriasDoPortal,
  type SimulacaoDoPedido,
  type TipoDoPortal,
} from "../../api/portalClient";
import {
  diaCivilDeHoje,
  diaPorExtensoComSemana,
  formatarDiaCivil,
} from "../../format/data";
import { plural } from "../../format/plural";
import type { ComponentType } from "react";
import {
  IconeAviao,
  IconeBolo,
  IconeCalendario,
  IconeCasa,
  IconeEnviar,
  IconeFaltaJustificada,
  IconeHospital,
  IconeInformacao,
  IconeModeloMotivacao,
  IconeSaude,
  IconeTempo,
} from "../../ui/icones";
import { dataDigitadaParaIso } from "../../format/dataDigitada";
import { CampoDeData } from "./CampoDeData";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { usePortal } from "./contextoDoPortal";
import {
  EM_ABERTO,
  mensagemDoBloqueio,
  ROTULO_DO_STATUS,
  rotuloDoTipo,
  VARIANTE_DO_STATUS,
} from "./textosDoPortal";
import { IntervaloNoCalendario } from "./IntervaloNoCalendario";
import { GarantirAvisos, useAvisar } from "../../ui/avisos";
import "./FeriasPortal.css";

type Filtro = "todos" | "abertos" | "concluidos";

/** Os rótulos do Portal (os nomes novos antes da lista comum). */
function nomeDoTipo(tipo: string): string {
  if (tipo === "day_off") return "Day off de aniversário";
  if (tipo === "folga_compensatoria") return "Folga compensatória";
  return rotuloDoTipo(tipo);
}

type OpcaoDoTipo = {
  tipo: TipoDoPortal;
  rotulo: string;
  icone: ComponentType<{ tamanho?: number }>;
};
/** P-03 — os tipos em cartões com ícone (grade 2×2 no computador). */
const PRINCIPAIS: readonly OpcaoDoTipo[] = [
  { tipo: "ferias", rotulo: "Férias", icone: IconeAviao },
  { tipo: "day_off", rotulo: "Day off de aniversário", icone: IconeBolo },
  { tipo: "licenca_medica", rotulo: "Licença médica", icone: IconeHospital },
  {
    tipo: "falta_justificada",
    rotulo: "Falta justificada",
    icone: IconeFaltaJustificada,
  },
];
const OUTROS: readonly OpcaoDoTipo[] = [
  { tipo: "home_office", rotulo: "Home office", icone: IconeCasa },
  {
    tipo: "licenca_maternidade",
    rotulo: "Licença maternidade",
    icone: IconeSaude,
  },
  {
    tipo: "licenca_paternidade",
    rotulo: "Licença paternidade",
    icone: IconeSaude,
  },
  {
    tipo: "folga_compensatoria",
    rotulo: "Folga compensatória",
    icone: IconeTempo,
  },
];

const LIMITE_DO_RECADO = 500;
const dias = (n: number) => plural(n, "dia", "dias");

export function FeriasPortal() {
  // T247 (AJ-24): a tela montada sozinha (testes) ganha o próprio provedor.
  return (
    <GarantirAvisos>
      <FeriasPortalInterno />
    </GarantirAvisos>
  );
}

function FeriasPortalInterno() {
  const { celular, recarregarPerfil } = usePortal();
  const carga = useCarga(obterFerias);
  const [pedindo, setPedindo] = useState(false);
  const avisar = useAvisar();

  const aoEnviar = () => {
    setPedindo(false);
    // T247 (AJ-24): êxito no aviso flutuante.
    avisar("Pedido enviado.", {
      texto: "Ele aparece em Seus pedidos e o RH responde por aqui.",
    });
    carga.recarregar();
    recarregarPerfil();
  };

  return (
    <>
      <CabecalhoDaTela
        tela="ferias"
        titulo={celular ? "Férias" : "Férias e ausências"}
        subtitulo="Peça férias ou registre uma ausência. O RH recebe o pedido e responde por aqui."
        acoes={
          celular ? null : (
            <Button type="button" onClick={() => setPedindo(true)}>
              <IconeCalendario tamanho={16} />
              Solicitar férias ou ausência
            </Button>
          )
        }
      />
      {carga.estado === "falha" ? (
        <FalhaAoCarregar onTentar={carga.recarregar} />
      ) : !carga.dados ? (
        <Carregando />
      ) : (
        <div className="ferias-portal__corpo">
          {celular ? (
            <Saldo ferias={carga.dados} simples />
          ) : (
            // Topo: o saldo largo e, ao lado, "Planeje com antecedência".
            <div className="ferias-portal__topo">
              <Saldo ferias={carga.dados} />
              <Planeje />
            </div>
          )}
          <Pedidos
            ferias={carga.dados}
            onMudou={carga.recarregar}
            compacto={celular}
          />
        </div>
      )}
      {celular ? (
        <button
          type="button"
          className="ferias-portal__flutuante"
          onClick={() => setPedindo(true)}
        >
          <IconeAviao tamanho={20} />
          Pedir férias
        </button>
      ) : null}
      <GavetaDoPedido
        aberto={pedindo}
        onFechar={() => setPedindo(false)}
        onEnviado={aoEnviar}
      />
    </>
  );
}

/** P-27/P-28 — as regras do balão de "Entenda as regras". */
export const REGRAS_DAS_FERIAS: readonly string[] = [
  "A cada 12 meses de trabalho, você ganha 30 dias de férias.",
  "Depois disso, a empresa tem até 12 meses para conceder as férias.",
  "Dá para dividir em até 3 períodos: um com 14 dias ou mais e os outros com pelo menos 5 dias.",
  "As férias não começam nos 2 dias antes de um feriado ou do descanso semanal.",
  // Regra real do Evolli: o pedido aceita vender dias (abono, CLT art. 143).
  "Você pode vender até 1/3 das férias (no máximo 10 dias).",
];

/** P-27 — "Planeje com antecedência": cartão cinza, lâmpada e o balão. */
function Planeje() {
  const [aberto, setAberto] = useState(false);
  const idDoBalao = useId();
  const ancora = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => {
      if (!ancora.current?.contains(e.target as Node)) setAberto(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAberto(false);
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);
  return (
    <section
      className="ferias-portal__planeje"
      aria-labelledby="ferias-planeje"
    >
      <span className="ferias-portal__icone ferias-portal__icone--ideia">
        <IconeModeloMotivacao tamanho={20} />
      </span>
      <div className="ferias-portal__planeje-texto">
        <h2 id="ferias-planeje" className="ferias-portal__planeje-titulo">
          Planeje com antecedência
        </h2>
        <p className="ferias-portal__texto">
          Peça suas férias com pelo menos 30 dias de antecedência. Você pode
          dividir em até 3 períodos, e um deles precisa ter 14 dias ou mais.
        </p>
        <div className="ferias-portal__ancora" ref={ancora}>
          <button
            type="button"
            className="ferias-portal__link-regras"
            aria-expanded={aberto}
            aria-controls={idDoBalao}
            onClick={() => setAberto((a) => !a)}
          >
            Entenda as regras <span aria-hidden="true">›</span>
          </button>
          {aberto ? (
            <div
              id={idDoBalao}
              className="ferias-portal__balao"
              role="region"
              aria-label="Regras das férias (CLT)"
            >
              <ul className="ferias-portal__regras">
                {REGRAS_DAS_FERIAS.map((regra) => (
                  <li key={regra}>{regra}</li>
                ))}
              </ul>
              <p className="ferias-portal__balao-nota">
                O RH confirma as datas com você.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** O título do cartão do saldo, com o ícone em quadro. */
const TITULO_DO_SALDO = (
  <span className="ferias-portal__titulo-com-icone">
    <span className="ferias-portal__icone">
      <IconeAviao tamanho={18} />
    </span>
    Saldo de férias
  </span>
);

/**
 * O saldo. `simples` (celular): só o número e a frase, num cartão acima dos
 * pedidos, sem a lista dos períodos.
 */
function Saldo({
  ferias,
  simples = false,
}: {
  readonly ferias: FeriasDoPortal;
  readonly simples?: boolean;
}) {
  if (ferias.regraDeFerias === "sem_ferias") {
    return (
      <Cartao titulo={TITULO_DO_SALDO} rotuloId="ferias-saldo">
        <p className="ferias-portal__texto">
          Seu tipo de contrato não tem férias. Você pode pedir as outras
          ausências por aqui.
        </p>
      </Cartao>
    );
  }
  const disponiveis = ferias.periodos.filter(
    (p) => p.situacao !== "em_aquisicao",
  );
  const saldo = disponiveis.reduce((s, p) => s + p.disponiveis, 0);
  const emAquisicao = ferias.periodos.find(
    (p) => p.situacao === "em_aquisicao",
  );
  return (
    <Cartao
      titulo={TITULO_DO_SALDO}
      rotuloId="ferias-saldo"
      {...(disponiveis.length === 0
        ? { subtitulo: "Período aquisitivo em andamento" }
        : {})}
    >
      {disponiveis.length > 0 ? (
        <>
          <p className="ferias-portal__saldo">{dias(saldo)}</p>
          <p className="ferias-portal__texto">disponíveis para pedir</p>
          {simples ? null : (
            <ul className="portal-lista ferias-portal__periodos">
              {disponiveis.map((p) => (
                <li key={p.inicio} className="portal-lista__item">
                  <div className="portal-lista__texto">
                    <p className="portal-lista__titulo">
                      {formatarDiaCivil(p.inicio)} a {formatarDiaCivil(p.fim)}
                    </p>
                    <p className="portal-lista__sub">
                      {dias(p.disponiveis)} · tirar até{" "}
                      {formatarDiaCivil(p.prazoGozo)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <p className="ferias-portal__texto ferias-portal__texto--destaque">
          {emAquisicao
            ? `Seus primeiros 30 dias de férias chegam em ${formatarDiaCivil(proximoDia(emAquisicao.fim))}, depois de 12 meses de casa. `
            : ""}
          Até lá, você já pode pedir outras ausências.
        </p>
      )}
    </Cartao>
  );
}

/** "01/07/2025 a 15/07/2025" (ou o dia só, quando é um dia). */
function periodo(a: AusenciaDoPortal): string {
  return a.fim && a.fim !== a.inicio
    ? `${formatarDiaCivil(a.inicio)} a ${formatarDiaCivil(a.fim)}`
    : formatarDiaCivil(a.inicio);
}

function proximoDia(dia: string): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function Pedidos({
  ferias,
  onMudou,
  compacto = false,
}: {
  readonly ferias: FeriasDoPortal;
  readonly onMudou: () => void;
  /** Celular: cartões compactos, sem o quadro do ícone. */
  readonly compacto?: boolean;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [cancelando, setCancelando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const lista = ferias.historico.filter((a) =>
    filtro === "todos"
      ? true
      : filtro === "abertos"
        ? EM_ABERTO.includes(a.status)
        : !EM_ABERTO.includes(a.status),
  );
  const anos = useMemo(() => {
    const m = new Map<string, AusenciaDoPortal[]>();
    for (const a of lista) {
      const ano = a.inicio.slice(0, 4);
      m.set(ano, [...(m.get(ano) ?? []), a]);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [lista]);

  // T224 — resposta à sugestão de outras datas (aceitar ou recusar).
  const [respondendo, setRespondendo] = useState<string | null>(null);
  async function responder(id: string, resposta: "aceitar" | "recusar") {
    setRespondendo(id);
    setErro(null);
    try {
      await responderSugestao(id, resposta);
      onMudou();
    } catch {
      setErro(
        "Não foi possível responder à sugestão. Ela pode já ter mudado; atualize a tela.",
      );
    } finally {
      setRespondendo(null);
    }
  }

  async function cancelar(id: string) {
    setCancelando(id);
    setErro(null);
    try {
      await cancelarPedido(id);
      onMudou();
    } catch {
      setErro(
        "Não foi possível cancelar. O RH pode já ter respondido; atualize a tela.",
      );
    } finally {
      setCancelando(null);
    }
  }

  const total = ferias.historico.length;
  const contagem = (
    <span className="ferias-portal__contagem">
      {plural(total, "registro", "registros")} · férias, licenças, faltas e day
      offs
    </span>
  );
  const filtros = (
    <div
      className="portal-segmentado ferias-portal__filtros"
      role="group"
      aria-label="Filtrar pedidos"
    >
      {(
        [
          ["todos", "Todos"],
          ["abertos", "Em aberto"],
          ["concluidos", "Concluídos"],
        ] as const
      ).map(([valor, rotulo]) => (
        <button
          key={valor}
          type="button"
          className="portal-segmentado__opcao"
          aria-pressed={filtro === valor}
          onClick={() => setFiltro(valor)}
        >
          {rotulo}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <Cartao
        titulo="Seus pedidos"
        rotuloId="ferias-pedidos"
        className="ferias-portal__pedidos"
        // No computador, os filtros ficam à direita do título; no celular, a
        // contagem fica ao lado e os filtros descem para a linha de baixo.
        acao={compacto ? contagem : filtros}
      >
        {compacto ? filtros : contagem}
        {erro ? (
          <p className="ferias-portal__erro" role="alert">
            {erro}
          </p>
        ) : null}
        {total === 0 ? (
          <div className="portal-vazio">
            <p className="portal-vazio__titulo">Nenhum pedido ainda</p>
            <p>
              Quando você pedir férias ou registrar uma ausência, ela aparece
              aqui.
            </p>
          </div>
        ) : lista.length === 0 ? (
          <div className="portal-vazio">
            <p>Nada por aqui nesse filtro.</p>
          </div>
        ) : (
          anos.map(([ano, itens]) => (
            <section
              key={ano}
              className="ferias-portal__ano"
              aria-label={`Pedidos de ${ano}`}
            >
              <h3 className="ferias-portal__ano-titulo">
                {ano}{" "}
                <span>· {plural(itens.length, "registro", "registros")}</span>
              </h3>
              <ul className="portal-lista">
                {itens.map((a) => (
                  <li
                    key={a.id}
                    className={
                      compacto
                        ? "portal-lista__item ferias-portal__pedido ferias-portal__pedido--compacto"
                        : "portal-lista__item ferias-portal__pedido"
                    }
                  >
                    {compacto ? null : (
                      <span className="portal-icone-quadro" aria-hidden="true">
                        <IconeAviao tamanho={20} />
                      </span>
                    )}
                    <div className="portal-lista__texto">
                      <p className="portal-lista__titulo">
                        {nomeDoTipo(a.tipo)}
                      </p>
                      <p className="portal-lista__sub">
                        {compacto ? `${periodo(a)} · ` : ""}
                        {a.dias ? `${dias(a.dias)} · ` : ""}
                        {a.pedidoPorVoce
                          ? "Pedido por você"
                          : "Lançado pelo RH"}
                      </p>
                    </div>
                    {compacto ? null : (
                      // A data numa coluna própria (computador).
                      <span className="ferias-portal__data">{periodo(a)}</span>
                    )}
                    <div className="ferias-portal__lado">
                      <StatusBadge variant={VARIANTE_DO_STATUS[a.status]}>
                        {ROTULO_DO_STATUS[a.status]}
                      </StatusBadge>
                      {a.pedidoPorVoce &&
                      (a.status === "aguardando_rh" ||
                        a.status === "aguardando_gestor") ? (
                        <Button
                          type="button"
                          variant="subtle"
                          disabled={cancelando === a.id}
                          aria-label={`Cancelar o pedido de ${nomeDoTipo(a.tipo).toLowerCase()} de ${formatarDiaCivil(a.inicio)}`}
                          onClick={() => void cancelar(a.id)}
                          aria-busy={cancelando === a.id}
                        >
                          {cancelando === a.id
                            ? "Cancelando…"
                            : "Cancelar pedido"}
                        </Button>
                      ) : null}
                    </div>
                    {a.pedidoPorVoce &&
                    a.status === "ajuste_sugerido" &&
                    a.sugestao ? (
                      <div
                        className="ferias-portal__sugestao"
                        role="group"
                        aria-label="Outras datas sugeridas"
                      >
                        <p className="ferias-portal__sugestao-texto">
                          <IconeInformacao tamanho={16} />
                          <span>
                            Sugeriram outras datas para este pedido:{" "}
                            <strong>
                              {periodo({
                                ...a,
                                inicio: a.sugestao.inicio,
                                fim: a.sugestao.fim,
                              })}
                            </strong>
                            . Aceitando, o pedido volta ao RH com as novas
                            datas; recusando, ele é cancelado.
                          </span>
                        </p>
                        <div className="ferias-portal__sugestao-acoes">
                          <Button
                            type="button"
                            disabled={respondendo === a.id}
                            onClick={() => void responder(a.id, "aceitar")}
                          >
                            Aceitar as novas datas
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={respondendo === a.id}
                            onClick={() => void responder(a.id, "recusar")}
                          >
                            Recusar e cancelar o pedido
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </Cartao>
      <p className="portal-faixa ferias-portal__nota">
        <IconeInformacao tamanho={16} />
        Registros lançados pelo RH aparecem aqui só para consulta. Se algo
        estiver diferente, fale com o RH.
      </p>
    </>
  );
}

// ---------------------------------------------------------------- gaveta

export function GavetaDoPedido({
  aberto,
  onFechar,
  onEnviado,
}: {
  readonly aberto: boolean;
  readonly onFechar: () => void;
  readonly onEnviado: () => void;
}) {
  const base = useId();
  const [tipo, setTipo] = useState<TipoDoPortal>("ferias");
  const [outros, setOutros] = useState(false);
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  // P-02 — o que a pessoa digita (dd/mm/aaaa); `inicio`/`fim` são o ISO.
  const [textoInicio, setTextoInicio] = useState("");
  const [textoFim, setTextoFim] = useState("");
  const [vender, setVender] = useState(false);
  const [vendidos, setVendidos] = useState(0);
  const [recado, setRecado] = useState("");
  const [simulacao, setSimulacao] = useState<SimulacaoDoPedido | null>(null);
  const [simulando, setSimulando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroDoEnvio, setErroDoEnvio] = useState<string[]>([]);
  const vez = useRef(0);

  useEffect(() => {
    if (!aberto) {
      setTipo("ferias");
      setOutros(false);
      setInicio("");
      setFim("");
      setTextoInicio("");
      setTextoFim("");
      setVender(false);
      setVendidos(0);
      setRecado("");
      setSimulacao(null);
      setErroDoEnvio([]);
    }
  }, [aberto]);

  const datasValidas =
    /^\d{4}-\d{2}-\d{2}$/.test(inicio) && /^\d{4}-\d{2}-\d{2}$/.test(fim);
  const fimAntes = datasValidas && fim < inicio;
  const ehFerias = tipo === "ferias";
  const diasVendidos = ehFerias && vender ? vendidos : 0;

  // Simulação ao vivo, com pausa curta depois da digitação.
  useEffect(() => {
    setErroDoEnvio([]);
    if (!aberto || !datasValidas || fimAntes) {
      setSimulacao(null);
      return;
    }
    const minha = ++vez.current;
    setSimulando(true);
    const t = window.setTimeout(() => {
      simularPedido({
        tipo,
        inicio,
        fim,
        ...(diasVendidos ? { diasVendidos } : {}),
      }).then(
        (s) => {
          if (minha !== vez.current) return;
          setSimulacao(s);
          setSimulando(false);
        },
        () => {
          if (minha !== vez.current) return;
          setSimulacao(null);
          setSimulando(false);
        },
      );
    }, 350);
    return () => window.clearTimeout(t);
    // O recado não entra na simulação: o limite é conferido aqui e no envio.
  }, [aberto, tipo, inicio, fim, diasVendidos, datasValidas, fimAntes]);

  const bloqueios = simulacao?.bloqueios ?? [];
  const mensagens = [
    ...(fimAntes
      ? ["O fim precisa ser no mesmo dia do início ou depois."]
      : []),
    ...(recado.length > LIMITE_DO_RECADO
      ? [`O recado pode ter até ${LIMITE_DO_RECADO} caracteres.`]
      : []),
    ...bloqueios.map(mensagemDoBloqueio),
  ];
  const saldoNegativo =
    ehFerias &&
    simulacao?.saldoDepois !== null &&
    simulacao?.saldoDepois !== undefined &&
    simulacao.saldoDepois < 0;
  const podeEnviar =
    datasValidas &&
    !fimAntes &&
    !simulando &&
    simulacao !== null &&
    bloqueios.length === 0 &&
    !saldoNegativo &&
    recado.length <= LIMITE_DO_RECADO &&
    !enviando;

  async function enviar() {
    if (!podeEnviar) return;
    setEnviando(true);
    setErroDoEnvio([]);
    try {
      await enviarPedido({
        tipo,
        inicio,
        fim,
        ...(diasVendidos ? { diasVendidos } : {}),
        ...(recado.trim() ? { observacao: recado.trim() } : {}),
      });
      onEnviado();
    } catch (e) {
      if (e instanceof ErroDoPortal) {
        if (e.codigo === "pedido_bloqueado") {
          setErroDoEnvio(e.bloqueios.map(mensagemDoBloqueio));
        } else if (e.erros.some((x) => x.motivo === "sobreposicao")) {
          setErroDoEnvio(["Você já tem uma ausência nessas datas."]);
        } else if (e.erros.some((x) => x.motivo === "saldo_insuficiente")) {
          setErroDoEnvio(["O pedido passa do seu saldo de férias."]);
        } else if (e.erros.some((x) => x.motivo === "venda_acima_do_limite")) {
          setErroDoEnvio(["A venda passa do limite deste período."]);
        } else if (e.erros.length > 0) {
          setErroDoEnvio([
            "Confira as datas: elas precisam caber no seu contrato.",
          ]);
        } else {
          setErroDoEnvio(["Não foi possível enviar agora. Tente de novo."]);
        }
      } else {
        setErroDoEnvio(["Não foi possível enviar agora. Tente de novo."]);
      }
    } finally {
      setEnviando(false);
    }
  }

  const alterado = inicio !== "" || fim !== "" || recado !== "";
  const maxVendaveis = simulacao?.maxVendaveis ?? 0;

  return (
    <Sheet
      aberto={aberto}
      titulo="Solicitar férias ou ausência"
      subtitulo="O pedido fica pendente até o RH responder."
      icone={<IconeAviao tamanho={20} />}
      onFechar={onFechar}
      bloqueado={enviando}
      alterado={alterado}
      rodape={
        <div className="ferias-portal__rodape">
          <Button
            type="button"
            variant="secondary"
            onClick={onFechar}
            disabled={enviando}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void enviar()}
            disabled={!podeEnviar}
            aria-busy={enviando}
          >
            <IconeEnviar tamanho={16} />
            {enviando ? "Enviando…" : "Enviar pedido"}
          </Button>
        </div>
      }
    >
      <fieldset className="ferias-portal__grupo">
        <legend className="ferias-portal__legenda">
          O que você quer pedir?
        </legend>
        <div className="ferias-portal__tipos">
          {[...PRINCIPAIS, ...(outros ? OUTROS : [])].map((o) => {
            const Icone = o.icone;
            return (
              <button
                key={o.tipo}
                type="button"
                className="ferias-portal__tipo"
                aria-pressed={tipo === o.tipo}
                onClick={() => setTipo(o.tipo)}
              >
                <Icone tamanho={18} />
                <span>{o.rotulo}</span>
              </button>
            );
          })}
        </div>
        {outros ? null : (
          <button
            type="button"
            className="ferias-portal__link"
            onClick={() => setOutros(true)}
          >
            Outros tipos (home office, folga, licenças)
          </button>
        )}
      </fieldset>

      <div className="ferias-portal__datas">
        <CampoDeData
          id={`${base}-inicio`}
          rotulo="Início"
          valor={textoInicio}
          {...(ehFerias ? { min: diaCivilDeHoje() } : {})}
          onMudar={(v) => {
            setTextoInicio(v);
            const iso = dataDigitadaParaIso(v) ?? "";
            setInicio(iso);
            if (iso && (!fim || iso > fim)) {
              setFim(iso);
              setTextoFim(v);
            }
          }}
        />
        <CampoDeData
          id={`${base}-fim`}
          rotulo="Fim"
          valor={textoFim}
          {...(inicio ? { min: inicio } : {})}
          onMudar={(v) => {
            setTextoFim(v);
            setFim(dataDigitadaParaIso(v) ?? "");
          }}
        />
      </div>

      <IntervaloNoCalendario
        inicio={inicio}
        fim={fim}
        {...(ehFerias ? { minimo: diaCivilDeHoje() } : {})}
        onEscolher={(i) => {
          setInicio(i.inicio);
          setFim(i.fim);
          setTextoInicio(formatarDiaCivil(i.inicio));
          setTextoFim(formatarDiaCivil(i.fim));
        }}
      />

      {simulacao && datasValidas && !fimAntes ? (
        <div className="ferias-portal__resumo" role="status">
          <p>
            {simulacao.dias !== null
              ? plural(simulacao.dias, "dia corrido", "dias corridos")
              : ""}
            {simulacao.diasUteis !== null
              ? ` · ${plural(simulacao.diasUteis, "dia útil", "dias úteis")}`
              : ""}
          </p>
          {ehFerias && simulacao.volta ? (
            <p>Volta ao trabalho: {diaPorExtensoComSemana(simulacao.volta)}.</p>
          ) : null}
          {ehFerias && simulacao.saldoDepois !== null ? (
            <p>
              {simulacao.saldoDepois >= 0
                ? `Saldo depois: ${dias(simulacao.saldoDepois)}.`
                : "O pedido passa do seu saldo de férias."}
            </p>
          ) : null}
        </div>
      ) : simulando ? (
        <p className="ferias-portal__resumo" role="status">
          Conferindo as regras…
        </p>
      ) : null}

      {ehFerias && maxVendaveis > 0 ? (
        <div className="ferias-portal__venda">
          <label className="ferias-portal__caixa">
            <input
              type="checkbox"
              checked={vender}
              onChange={(e) => {
                setVender(e.target.checked);
                if (e.target.checked && vendidos === 0)
                  setVendidos(Math.min(10, maxVendaveis));
              }}
            />
            Quero vender dias destas férias
          </label>
          {vender ? (
            <label className="ferias-portal__campo" htmlFor={`${base}-vender`}>
              <span>Dias para vender (até {maxVendaveis})</span>
              <input
                id={`${base}-vender`}
                type="number"
                min={1}
                max={maxVendaveis}
                value={vendidos}
                onChange={(e) =>
                  setVendidos(
                    Math.max(
                      0,
                      Math.min(maxVendaveis, Number(e.target.value) || 0),
                    ),
                  )
                }
              />
            </label>
          ) : null}
        </div>
      ) : null}

      <label
        className="ferias-portal__campo ferias-portal__campo--recado"
        htmlFor={`${base}-recado`}
      >
        <span>Recado para o RH (opcional)</span>
        <textarea
          id={`${base}-recado`}
          rows={3}
          placeholder="Ex.: viagem em família já marcada"
          value={recado}
          aria-describedby={`${base}-contador`}
          onChange={(e) => setRecado(e.target.value)}
        />
        <span
          id={`${base}-contador`}
          className={
            recado.length > LIMITE_DO_RECADO
              ? "ferias-portal__contador ferias-portal__contador--erro"
              : "ferias-portal__contador"
          }
        >
          {recado.length}/{LIMITE_DO_RECADO}
        </span>
      </label>

      {mensagens.length > 0 || erroDoEnvio.length > 0 ? (
        <div className="ferias-portal__bloqueios" role="alert">
          <p className="ferias-portal__bloqueios-titulo">
            Antes de enviar, ajuste o pedido:
          </p>
          <ul>
            {[...new Set([...mensagens, ...erroDoEnvio])].map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </Sheet>
  );
}
