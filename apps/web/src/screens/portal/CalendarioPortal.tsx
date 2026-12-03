/**
 * T224 — Calendário do Portal (D5): feriados, aniversários dos colegas (nome
 * e dia) e as próprias férias e ausências, no mês. Grade mensal ou lista; no
 * celular, a lista vem primeiro. Hoje fica marcado.
 *
 * P-20..P-23 — "Próximos" em cima e a grade na largura toda; a lista ("A
 * partir de hoje") segue pelo mês seguinte, agrupada por "Sexta 25", com
 * "Dia todo" em coluna e o ícone do tipo (bolo, bandeira, avião).
 */
import { useMemo, useState } from "react";
import {
  obterCalendario,
  type CalendarioDoPortal,
} from "../../api/portalClient";
import {
  diaCivilDeHoje,
  diaPorExtensoComSemana,
  formatarCompetenciaPorExtenso,
  formatarIntervaloDeDias,
  numeroDoDia,
  diaCurtoComSemana as diaCurtoComSemanaCentral,
} from "../../format/data";
import { plural } from "../../format/plural";
import {
  IconeAvancar,
  IconeAviao,
  IconeBolo,
  IconeCalendario,
  IconeVoltar,
} from "../../ui/icones";
import { horaDe } from "../mural/regrasDoMural";
import { ROTULO_DO_TIPO } from "../pessoas/ferias/tiposAusencia";
import {
  CabecalhoDaTela,
  Carregando,
  Cartao,
  FalhaAoCarregar,
  useCarga,
} from "./componentesDoPortal";
import { usePortal } from "./contextoDoPortal";
import "./CalendarioPortal.css";

export type TipoDoEvento = "feriado" | "aniversario" | "ausencia" | "evento";

export interface EventoDoDia {
  readonly tipo: TipoDoEvento;
  readonly dia: string;
  readonly titulo: string;
  readonly detalhe: string;
  /** T225 — o horário do evento do mural (sem ele, "Dia todo"). */
  readonly quando?: string;
}

const ROTULO_DO_EVENTO: Readonly<Record<TipoDoEvento, string>> = {
  feriado: "Feriado",
  aniversario: "Aniversário",
  ausencia: "Minhas férias e ausências",
  evento: "Evento da empresa",
};

const dois = (n: number) => String(n).padStart(2, "0");

/** `AAAA-MM` somado de `n` meses. */
export function somarMes(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}`;
}

/** Os dias civis do mês (`AAAA-MM-DD`). */
export function diasDoMes(mes: string): string[] {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: total }, (_, i) => `${mes}-${dois(i + 1)}`);
}

/** Dia da semana (0 = domingo) do primeiro dia do mês. */
function semanaDoPrimeiro(mes: string): number {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1, 1)).getUTCDay();
}

/** Os eventos do mês, dia a dia (ausências viram um evento por dia). */
export function eventosDoMes(
  c: CalendarioDoPortal,
): Map<string, EventoDoDia[]> {
  const dias = diasDoMes(c.mes);
  const mapa = new Map<string, EventoDoDia[]>();
  const incluir = (e: EventoDoDia) => {
    const lista = mapa.get(e.dia) ?? [];
    lista.push(e);
    mapa.set(e.dia, lista);
  };
  for (const f of c.feriados) {
    incluir({
      tipo: "feriado",
      dia: f.dia,
      titulo: f.nome,
      detalhe: "Feriado",
    });
  }
  for (const a of c.aniversarios) {
    incluir({
      tipo: "aniversario",
      dia: a.dia,
      // P-21 — o nome é o título; "Aniversário" fica no detalhe.
      titulo: a.voce ? `Seu aniversário` : a.nome,
      detalhe: "Aniversário",
    });
  }
  // T225 — R-18: os eventos publicados no mural.
  for (const e of c.eventos ?? []) {
    incluir({
      tipo: "evento",
      dia: e.dia,
      titulo: e.titulo,
      detalhe: e.local
        ? e.formato === "online"
          ? `Online · ${e.local}`
          : e.local
        : e.formato === "online"
          ? "Online"
          : "Evento da empresa",
      quando: e.fim
        ? `${horaDe(e.inicio)} – ${horaDe(e.fim)}`
        : horaDe(e.inicio),
    });
  }
  for (const a of c.ausencias) {
    const fim = a.fim ?? dias[dias.length - 1]!;
    for (const d of dias) {
      if (d >= a.inicio && d <= fim) {
        incluir({
          tipo: "ausencia",
          dia: d,
          titulo: nomeDaAusencia(a.tipo),
          detalhe: formatarIntervaloDeDias(a.inicio, a.fim),
        });
      }
    }
  }
  return mapa;
}

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
const SEMANA_POR_EXTENSO = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
] as const;

function semanaDoDia(dia: string): number {
  return new Date(`${dia}T00:00:00Z`).getUTCDay();
}

/** P-21 — "Qui, 10/12" (formatador central). */
export const diaCurtoComSemana = diaCurtoComSemanaCentral;

/** P-23 — "Sexta 25": o grupo da lista (o mês vem à parte, quando muda). */
export function diaDaSemanaENumero(dia: string): string {
  return `${SEMANA_POR_EXTENSO[semanaDoDia(dia)]} ${numeroDoDia(dia)}`;
}

/** Bandeira (feriado) — desenho próprio, no traço dos ícones do sistema. */
function IconeBandeira({ tamanho = 18 }: { readonly tamanho?: number }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={tamanho}
      height={tamanho}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 17.5V3" />
      <path d="M5 3.5h9.5l-2 3.25 2 3.25H5" />
    </svg>
  );
}

/** O nome de um tipo de ausência (o código só se não houver rótulo). */
function nomeDaAusencia(tipo: string): string {
  if (tipo === "folga_compensatoria") return "Folga compensatória";
  return (
    (ROTULO_DO_TIPO as Readonly<Record<string, string>>)[tipo] ?? "Ausência"
  );
}

/** O ícone do evento, num quadrado com a cor do tipo. */
function IconeDoEvento({ tipo }: { readonly tipo: TipoDoEvento }) {
  const Icone =
    tipo === "aniversario"
      ? IconeBolo
      : tipo === "ausencia"
        ? IconeAviao
        : tipo === "evento"
          ? IconeCalendario
          : IconeBandeira;
  return (
    <span
      className={`portal-calendario__icone portal-calendario__icone--${tipo}`}
      aria-hidden="true"
    >
      <Icone tamanho={18} />
    </span>
  );
}

/** `AAAA-MM-DD` somado de `n` dias. */
export function somarDiasAoDia(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** O domingo da semana do dia. */
export function inicioDaSemana(dia: string): string {
  const semana = new Date(`${dia}T00:00:00Z`).getUTCDay();
  return somarDiasAoDia(dia, -semana);
}

function maiuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function CalendarioPortal() {
  const { celular, perfil } = usePortal();
  const hoje = diaCivilDeHoje();
  const mesDeHoje = hoje.slice(0, 7);
  const [mes, setMes] = useState(mesDeHoje);
  const [vista, setVista] = useState<"mes" | "lista">(
    celular ? "lista" : "mes",
  );
  const { dados, estado, recarregar } = useCarga(
    () => obterCalendario(mes),
    mes,
  );
  const atual = dados && dados.mes === mes ? dados : null;
  // P-23 — na lista (computador), o mês seguinte também entra.
  const listaLonga = !celular && vista === "lista";
  const mesSeguinte = somarMes(mes, 1);
  const seguinteCarga = useCarga<CalendarioDoPortal | null>(
    () => (listaLonga ? obterCalendario(mesSeguinte) : Promise.resolve(null)),
    listaLonga ? mesSeguinte : "",
  );
  const seguinte =
    listaLonga && seguinteCarga.dados?.mes === mesSeguinte
      ? seguinteCarga.dados
      : null;
  const eventos = useMemo(
    () => (atual ? eventosDoMes(atual) : new Map<string, EventoDoDia[]>()),
    [atual],
  );
  const eventosDaLista = useMemo(() => {
    if (!seguinte) return eventos;
    const junto = new Map(eventos);
    for (const [d, l] of eventosDoMes(seguinte)) junto.set(d, l);
    return junto;
  }, [eventos, seguinte]);
  const nomeDoMes = maiuscula(formatarCompetenciaPorExtenso(mes));
  const diasComEvento = [...eventosDaLista.keys()]
    .filter((d) => mes !== mesDeHoje || d >= hoje)
    .sort();
  const tituloDoQuadro =
    vista === "lista" && mes === mesDeHoje ? "A partir de hoje" : nomeDoMes;
  // Próximos: do servidor (até 4, a partir de hoje, atravessando o mês).
  const proximos: EventoDoDia[] = (dados?.proximos ?? [])
    .slice(0, 4)
    .map((p) => ({
      tipo: p.tipo,
      dia: p.dia,
      titulo:
        p.tipo === "aniversario"
          ? p.voce
            ? "Seu aniversário"
            : p.nome
          : p.tipo === "ausencia"
            ? nomeDaAusencia(p.nome)
            : p.nome,
      detalhe: ROTULO_DO_EVENTO[p.tipo],
    }));
  const [semana, setSemana] = useState(() => inicioDaSemana(hoje));
  const moverSemana = (n: number) => {
    const nova = somarDiasAoDia(semana, n * 7);
    setSemana(nova);
    // A lista acompanha o mês da semana (o do meio dela).
    setMes(somarDiasAoDia(nova, 3).slice(0, 7));
  };

  return (
    <div className="portal-calendario">
      <CabecalhoDaTela
        tela="calendario"
        subtitulo={`Eventos da ${perfil.empresa.nome}, feriados, aniversários e as suas férias e ausências.`}
      />
      <div className="portal-calendario__corpo">
        {/* Próximos: o título fica fora do cartão, que é estreito. */}
        <section
          className="portal-calendario__proximos"
          aria-labelledby="portal-calendario-proximos"
        >
          <h2
            className="portal-calendario__proximos-titulo"
            id="portal-calendario-proximos"
          >
            Próximos
          </h2>
          <Cartao>
            {!dados ? null : proximos.length === 0 ? (
              <p className="portal-calendario__vazio">
                Nada marcado nos próximos meses.
              </p>
            ) : (
              <ul className="portal-lista">
                {proximos.map((e) => (
                  <li
                    key={`${e.dia}-${e.tipo}-${e.titulo}`}
                    className="portal-lista__item portal-calendario__proximo"
                  >
                    <span
                      className={`portal-calendario__ponto portal-calendario__ponto--${e.tipo}`}
                      aria-hidden="true"
                    />
                    <span className="portal-lista__texto">
                      <p className="portal-lista__titulo">{e.titulo}</p>
                      <p className="portal-lista__sub">
                        {ROTULO_DO_EVENTO[e.tipo]} · {diaCurtoComSemana(e.dia)}
                      </p>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        </section>

        {celular ? (
          <Cartao className="portal-calendario__quadro">
            <FaixaDaSemana
              semana={semana}
              hoje={hoje}
              eventos={eventos}
              onMover={moverSemana}
            />
            {estado === "falha" && !atual ? (
              <FalhaAoCarregar onTentar={recarregar} />
            ) : !atual ? (
              <Carregando />
            ) : (
              <ListaDoMes
                dias={Array.from({ length: 7 }, (_, i) =>
                  somarDiasAoDia(semana, i),
                ).filter((d) => (eventos.get(d) ?? []).length > 0)}
                eventos={eventos}
                titulo="Nesta semana"
                mesDoTitulo={somarDiasAoDia(semana, 3).slice(0, 7)}
              />
            )}
          </Cartao>
        ) : (
          <Cartao className="portal-calendario__quadro">
            <div className="portal-calendario__barra">
              <h2
                className="portal-cartao__titulo"
                id="portal-calendario-mes"
                aria-live="polite"
              >
                {tituloDoQuadro}
              </h2>
              <div className="portal-calendario__acoes">
                <div
                  className="portal-calendario__navegacao"
                  role="group"
                  aria-label="Navegar entre meses"
                >
                  <button
                    type="button"
                    className="portal-calendario__seta"
                    aria-label="Mês anterior"
                    onClick={() => setMes((m) => somarMes(m, -1))}
                  >
                    <IconeVoltar tamanho={18} />
                  </button>
                  <button
                    type="button"
                    className="portal-calendario__hoje"
                    onClick={() => setMes(mesDeHoje)}
                  >
                    Hoje
                  </button>
                  <button
                    type="button"
                    className="portal-calendario__seta"
                    aria-label="Próximo mês"
                    onClick={() => setMes((m) => somarMes(m, 1))}
                  >
                    <IconeAvancar tamanho={18} />
                  </button>
                </div>
                <div
                  className="portal-segmentado portal-calendario__vistas"
                  role="group"
                  aria-label="Forma de ver"
                >
                  <button
                    type="button"
                    className="portal-segmentado__opcao"
                    aria-pressed={vista === "mes"}
                    onClick={() => setVista("mes")}
                  >
                    Mês
                  </button>
                  <button
                    type="button"
                    className="portal-segmentado__opcao"
                    aria-pressed={vista === "lista"}
                    onClick={() => setVista("lista")}
                  >
                    Lista
                  </button>
                </div>
              </div>
            </div>
            <ul className="portal-calendario__legenda" aria-label="Legenda">
              {(["evento", "feriado", "aniversario", "ausencia"] as const).map(
                (t) => (
                  <li key={t}>
                    <span
                      className={`portal-calendario__ponto portal-calendario__ponto--${t}`}
                      aria-hidden="true"
                    />
                    {t === "feriado"
                      ? "Feriados"
                      : t === "aniversario"
                        ? "Aniversários"
                        : t === "evento"
                          ? "Eventos da empresa"
                          : ROTULO_DO_EVENTO.ausencia}
                  </li>
                ),
              )}
            </ul>
            {estado === "falha" && !atual ? (
              <FalhaAoCarregar onTentar={recarregar} />
            ) : !atual ? (
              <Carregando />
            ) : vista === "mes" ? (
              <GradeDoMes mes={mes} hoje={hoje} eventos={eventos} />
            ) : (
              <ListaDoMes
                dias={diasComEvento}
                eventos={eventosDaLista}
                mesDoTitulo={mes}
              />
            )}
          </Cartao>
        )}
      </div>
    </div>
  );
}

/** Celular: os 7 dias da semana, com setas para a anterior e a próxima. */
function FaixaDaSemana({
  semana,
  hoje,
  eventos,
  onMover,
}: {
  readonly semana: string;
  readonly hoje: string;
  readonly eventos: Map<string, EventoDoDia[]>;
  readonly onMover: (n: number) => void;
}) {
  const dias = Array.from({ length: 7 }, (_, i) => somarDiasAoDia(semana, i));
  const rotulo = `Semana de ${diaPorExtensoComSemana(dias[0]!)} a ${diaPorExtensoComSemana(dias[6]!)}`;
  return (
    <div className="portal-calendario__faixa-semana">
      <button
        type="button"
        className="portal-calendario__seta"
        aria-label="Semana anterior"
        onClick={() => onMover(-1)}
      >
        <IconeVoltar tamanho={18} />
      </button>
      <div
        className="portal-calendario__semana-dias"
        role="group"
        aria-label={rotulo}
      >
        {dias.map((d) => {
          const temEvento = (eventos.get(d) ?? []).length > 0;
          return (
            <button
              key={d}
              type="button"
              className={
                d === hoje
                  ? "portal-calendario__dia-semana portal-calendario__dia-semana--hoje"
                  : "portal-calendario__dia-semana"
              }
              aria-current={d === hoje ? "date" : undefined}
              aria-label={`${diaPorExtensoComSemana(d)}${temEvento ? ", com eventos" : ""}`}
              onClick={() =>
                document
                  .getElementById(`portal-calendario-dia-${d}`)
                  ?.scrollIntoView({ block: "nearest" })
              }
            >
              <span aria-hidden="true">
                {SEMANA[new Date(`${d}T00:00:00Z`).getUTCDay()]}
              </span>
              <span
                className="portal-calendario__dia-numero"
                aria-hidden="true"
              >
                {numeroDoDia(d)}
              </span>
              {temEvento ? (
                <span
                  className="portal-calendario__dia-ponto"
                  aria-hidden="true"
                />
              ) : null}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="portal-calendario__seta"
        aria-label="Próxima semana"
        onClick={() => onMover(1)}
      >
        <IconeAvancar tamanho={18} />
      </button>
    </div>
  );
}

function GradeDoMes({
  mes,
  hoje,
  eventos,
}: {
  readonly mes: string;
  readonly hoje: string;
  readonly eventos: Map<string, EventoDoDia[]>;
}) {
  const dias = diasDoMes(mes);
  const vazios = semanaDoPrimeiro(mes);
  return (
    <div className="portal-calendario__grade">
      <div className="portal-calendario__semana" aria-hidden="true">
        {SEMANA.map((s) => (
          <span key={s} className="portal-calendario__cabeca">
            {s}
          </span>
        ))}
      </div>
      <ol
        className="portal-calendario__dias"
        aria-labelledby="portal-calendario-mes"
      >
        {Array.from({ length: vazios }, (_, i) => {
          const d = somarDiasAoDia(`${mes}-01`, i - vazios);
          return (
            <li
              key={`a${d}`}
              aria-hidden="true"
              className="portal-calendario__celula portal-calendario__celula--fora"
            >
              {numeroDoDia(d)}
            </li>
          );
        })}
        {dias.map((d) => {
          const doDia = eventos.get(d) ?? [];
          const ehHoje = d === hoje;
          const feriado = doDia.find((e) => e.tipo === "feriado");
          const marcas = doDia.filter((e) => e.tipo !== "feriado");
          return (
            <li
              key={d}
              aria-current={ehHoje ? "date" : undefined}
              aria-label={`${diaPorExtensoComSemana(d)}${
                doDia.length > 0
                  ? `: ${doDia.map((e) => e.titulo).join(", ")}`
                  : ""
              }`}
              className={[
                "portal-calendario__celula",
                feriado ? "portal-calendario__celula--feriado" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <span
                className="portal-calendario__celula-topo"
                aria-hidden="true"
              >
                <span
                  className={
                    ehHoje
                      ? "portal-calendario__numero portal-calendario__numero--hoje"
                      : "portal-calendario__numero"
                  }
                >
                  {numeroDoDia(d)}
                </span>
                {feriado ? (
                  <span className="portal-calendario__feriado-nome">
                    {feriado.titulo}
                  </span>
                ) : null}
              </span>
              <ul className="portal-calendario__marcas" aria-hidden="true">
                {marcas.slice(0, 3).map((e, i) => (
                  <li
                    key={i}
                    className={`portal-calendario__marca portal-calendario__marca--${e.tipo}`}
                  >
                    <span
                      className={`portal-calendario__ponto portal-calendario__ponto--${e.tipo}`}
                    />
                    <span className="portal-calendario__marca-texto">
                      {e.titulo}
                    </span>
                  </li>
                ))}
                {marcas.length > 3 ? (
                  <li className="portal-calendario__marca">
                    +{marcas.length - 3}
                  </li>
                ) : null}
              </ul>
            </li>
          );
        })}
        {Array.from(
          { length: (7 - ((vazios + dias.length) % 7)) % 7 },
          (_, i) => (
            <li
              key={`d${i}`}
              aria-hidden="true"
              className="portal-calendario__celula portal-calendario__celula--fora"
            >
              {i + 1}
            </li>
          ),
        )}
      </ol>
    </div>
  );
}

function ListaDoMes({
  dias,
  eventos,
  titulo,
  mesDoTitulo,
}: {
  readonly dias: readonly string[];
  readonly eventos: Map<string, EventoDoDia[]>;
  /** Título próprio da lista (celular); no computador, o do cartão. */
  readonly titulo?: string;
  /** O mês do título: o nome do mês aparece só quando a lista muda de mês. */
  readonly mesDoTitulo: string;
}) {
  if (dias.length === 0) {
    return (
      <div className="portal-vazio">
        <p className="portal-vazio__titulo">Nada marcado</p>
        <p>Feriados, aniversários e as suas ausências aparecem aqui.</p>
      </div>
    );
  }
  const total = dias.reduce((n, d) => n + eventos.get(d)!.length, 0);
  let mesAnterior = mesDoTitulo;
  return (
    <div className="portal-calendario__lista">
      {titulo ? (
        <h3 className="portal-calendario__lista-titulo">
          {titulo}
          <span className="portal-calendario__lista-total">
            {plural(total, "item", "itens")}
          </span>
        </h3>
      ) : null}
      <ul className="portal-lista">
        {dias.map((d) => {
          const mesDoDia = d.slice(0, 7);
          const mudouDeMes = mesDoDia !== mesAnterior;
          mesAnterior = mesDoDia;
          return (
            <li
              key={d}
              className="portal-calendario__grupo"
              id={`portal-calendario-dia-${d}`}
            >
              {mudouDeMes ? (
                <p className="portal-calendario__grupo-mes">
                  {maiuscula(formatarCompetenciaPorExtenso(mesDoDia))}
                </p>
              ) : null}
              <p className="portal-calendario__grupo-dia">
                <span aria-hidden="true">{diaDaSemanaENumero(d)}</span>
                <span className="portal-so-leitor">
                  {diaPorExtensoComSemana(d)}
                </span>
              </p>
              <ul className="portal-lista">
                {eventos.get(d)!.map((e, i) => (
                  <li
                    key={i}
                    className="portal-lista__item portal-calendario__item"
                  >
                    <span className="portal-calendario__quando">
                      {e.quando ?? "Dia todo"}
                    </span>
                    <IconeDoEvento tipo={e.tipo} />
                    <span className="portal-lista__texto">
                      <p className="portal-lista__titulo">{e.titulo}</p>
                      <p className="portal-lista__sub">
                        {e.tipo === "ausencia" || e.tipo === "evento"
                          ? e.detalhe
                          : ROTULO_DO_EVENTO[e.tipo]}
                      </p>
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
