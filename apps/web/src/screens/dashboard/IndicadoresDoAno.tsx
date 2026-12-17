/**
 * T247 (AJ-22) — os blocos do Dashboard que vêm dos indicadores do ano
 * (`GET /dashboard/indicadores`): os mesmos números do relatório em PDF.
 *
 * Regras de leitura (iguais em todos os blocos):
 * - sem dado é "—" com o motivo, nunca zero;
 * - grupos com menos de 3 pessoas já chegam juntos (ou escondidos) do
 *   servidor: aqui nada é recalculado nem desagrupado;
 * - as barras são decorativas: o número de cada linha está escrito ao lado.
 */
import { useId, useRef, useState, type ReactNode } from "react";
import type {
  ComplementosDoDashboardApi,
  DadoQueFaltaApi,
  DistribuicaoApi,
  IndicadorApi,
  IndicadoresDoAnoApi,
  ResumoDaPesquisaApi,
} from "../../api/indicadoresDoDashboardClient";
import {
  TabelaDoTime,
  acoesDoBloco,
  porcentagem,
  type LinhaDoTime,
} from "./BlocosDoTime";
import {
  InfoComoCalculamos,
  type VistaDoBloco,
} from "./componentesDoDashboard";
import { caminhoSuave } from "./GraficoMensal";
import { formatarDecimal, formatarInteiro } from "../../format/moeda";
import { mesAbreviado, nomeDoMes, plural } from "./dashboardDados";
import { MenuDeAcoes } from "./MenuDeAcoes";
import { VerQuemFalta } from "./QuemFalta";

// ---------------------------------------------------------------------------
// Formatação

export const decimal = (v: number, casas = 1) => formatarDecimal(v, casas);

/** "4" / "1,5": uma casa, sem o ",0" do número inteiro. */
export function numeroCurto(v: number): string {
  const arredondado = Math.round(v * 10) / 10;
  return Number.isInteger(arredondado)
    ? String(arredondado)
    : decimal(arredondado);
}

/** "73%" (inteiro), para destaques lado a lado. */
export function porcentoInteiro(v: number): string {
  return `${String(Math.round(v))}%`;
}

/**
 * O assunto do "Como calculamos" lido pelo leitor de tela: só a primeira
 * letra em minúscula, e as siglas (eNPS, NR-1) como estão.
 */
export function assuntoDoTitulo(titulo: string): string {
  const [primeira = "", segunda = ""] = titulo;
  return segunda !== segunda.toLowerCase()
    ? titulo
    : primeira.toLowerCase() + titulo.slice(1);
}

/** "4,2%" (uma casa). */
export function porcento(v: number): string {
  return `${decimal(v)}%`;
}

/** "−0,8 p.p." / "+1,2 p.p." / "0,0 p.p.". */
export function pontosPercentuais(delta: number): string {
  const arredondado = Math.round(delta * 10) / 10;
  if (arredondado > 0) return `+${decimal(arredondado)} p.p.`;
  if (arredondado < 0) return `−${decimal(Math.abs(arredondado))} p.p.`;
  return `${decimal(0)} p.p.`;
}

/** "1 ano", "2 anos", "2,3 anos" (inteiro sem vírgula). */
export function emAnos(v: number): string {
  // Menos de 1 ano: em meses ("11 meses"), nunca "0,9 anos".
  if (v < 0.95) {
    const meses = Math.max(0, Math.round(v * 12));
    return plural(meses, "mês", "meses");
  }
  const arredondado = Math.round(v * 10) / 10;
  const texto = Number.isInteger(arredondado)
    ? String(arredondado)
    : decimal(arredondado);
  return `${texto} ${arredondado === 1 ? "ano" : "anos"}`;
}

/** "R$ 1.621" (sem centavos). */
export function emReais(v: number): string {
  return `R$ ${formatarInteiro(v)}`;
}

export const pessoas = (n: number) => plural(n, "pessoa", "pessoas");

// ---------------------------------------------------------------------------
// Peças

export interface Kpi {
  readonly rotulo: string;
  /** O número já escrito; `null` = "—" com `nota` como motivo. */
  readonly valor: string | null;
  readonly nota: string;
  /** Variação (texto) num selo; a cor só reforça. */
  readonly variacao?: {
    readonly texto: string;
    readonly sentido: "alta" | "baixa" | "neutra";
  };
}

/** Um indicador (o mesmo card do Resumo do time). */
export function ItemKpi({ kpi: k }: { readonly kpi: Kpi }) {
  const id = useId();
  return (
    <li>
      <article
        className={`dashboard__indicador${
          k.valor === null ? " dashboard__indicador--sem-dado" : ""
        }`}
        aria-labelledby={id}
      >
        <h3 id={id} className="dashboard__indicador-rotulo">
          {k.rotulo}
        </h3>
        <p className="dashboard__indicador-valor">{k.valor ?? "—"}</p>
        <p
          className={`dashboard__indicador-nota${
            k.valor === null ? " dashboard__indicador-nota--motivo" : ""
          }`}
        >
          {k.variacao ? (
            <>
              <span
                className={`dashboard__variacao dashboard__variacao--${k.variacao.sentido}`}
              >
                {k.variacao.texto}
              </span>{" "}
            </>
          ) : null}
          {k.nota}
        </p>
      </article>
    </li>
  );
}

/** Uma linha de indicadores (a mesma aparência do card principal). */
export function LinhaDeKpis({
  itens,
  rotulo,
}: {
  readonly itens: readonly Kpi[];
  readonly rotulo: string;
}) {
  return (
    <ul className="dashboard__indicadores" aria-label={rotulo}>
      {itens.map((k) => (
        <ItemKpi key={k.rotulo} kpi={k} />
      ))}
    </ul>
  );
}

/** T264 — o que o menu de reticências de um bloco precisa. */
export interface MenuDoBloco {
  /** Nome da empresa ativa (arquivo do CSV e cabeçalho da impressão). */
  readonly empresa: string;
  /** "em 2026, até hoje" ou "em 2025", para o cabeçalho da impressão. */
  readonly quando: string;
  readonly vista: VistaDoBloco;
  readonly onTrocarVista: (vista: VistaDoBloco) => void;
  readonly onAnunciar: (texto: string) => void;
}

/** T264 — a tabela do bloco: a vista "tabela" e o CSV, os mesmos números. */
interface TabelaDoBloco {
  readonly legenda: string;
  readonly primeiraColuna: string;
  readonly linhas: readonly LinhaDoTime[];
  readonly total: number;
}

/** O cabeçalho de um bloco: título, "Como calculamos" e subtítulo. */
export function Bloco({
  titulo,
  subtitulo,
  regra,
  children,
  largo = false,
  menu,
  tabela,
}: {
  readonly titulo: string;
  readonly subtitulo: string;
  readonly regra?: ReactNode;
  readonly children: ReactNode;
  readonly largo?: boolean;
  /** T264 — com a tabela, o menu: ver como tabela, CSV e PDF. */
  readonly menu?: MenuDoBloco | undefined;
  readonly tabela?: TabelaDoBloco | null;
}) {
  const id = useId();
  const blocoRef = useRef<HTMLElement | null>(null);
  const acoes =
    menu && tabela
      ? acoesDoBloco({
          titulo,
          empresa: menu.empresa,
          vista: menu.vista,
          onTrocarVista: menu.onTrocarVista,
          onAnunciar: menu.onAnunciar,
          colunas: [tabela.primeiraColuna, "Pessoas", "Percentual"],
          linhas: tabela.linhas.map((l) => [
            l.nome,
            l.pessoas,
            l.percentual === undefined
              ? porcentagem(l.pessoas, tabela.total)
              : `${String(l.percentual)}%`,
          ]),
          blocoRef,
        })
      : null;
  const topo = (
    <div className="dashboard__bloco-topo">
      <div
        className={`dashboard__titulo-com-info${acoes ? "" : " dashboard__ancora-info"}`}
      >
        <h2 id={id} className="dashboard__subtitulo">
          {titulo}
        </h2>
        {regra ? (
          <InfoComoCalculamos assunto={assuntoDoTitulo(titulo)}>
            {regra}
          </InfoComoCalculamos>
        ) : null}
      </div>
      <p className="dashboard__explicacao">{subtitulo}</p>
    </div>
  );
  return (
    <section
      ref={blocoRef}
      className={`dashboard__bloco${largo ? " dashboard__bloco--largo" : ""}`}
      aria-labelledby={id}
    >
      {menu && acoes ? (
        <>
          <p className="dashboard__so-impressao">
            {menu.empresa} · {titulo} · pessoas ativas {menu.quando}
          </p>
          <div className="dashboard__bloco-cabeca">
            {topo}
            <MenuDeAcoes assunto={titulo} acoes={acoes} />
          </div>
        </>
      ) : (
        topo
      )}
      {children}
    </section>
  );
}

/** Sem número a mostrar: o estado em texto, e o porquê. */
export function Vazio({
  titulo,
  children,
  acao,
}: {
  titulo: string;
  children: ReactNode;
  /** O próximo passo, como na referência: um link para o módulo. */
  acao?: { readonly rotulo: string; readonly href: string };
}) {
  return (
    <div className="dashboard__vazio-quadro">
      <p className="dashboard__vazio-titulo">{titulo}</p>
      <p className="dashboard__vazio-texto">{children}</p>
      {acao ? (
        <a className="dashboard__vazio-acao" href={acao.href}>
          {acao.rotulo}
          <span aria-hidden="true"> →</span>
        </a>
      ) : null}
    </div>
  );
}

/** Onde criar cada pesquisa (o modelo pronto da galeria). */
export const CRIAR_PESQUISA = {
  enps: "#/pesquisas/nova/enps",
  clima: "#/pesquisas/nova/clima",
  saude_financeira: "#/pesquisas/nova/isfb",
  nr1: "#/pesquisas/nova/copsoq",
} as const;

/** Onde abrir uma vaga. */
export const ABRIR_VAGA = "#/recrutamento/nova-vaga";

/** Onde completar o cadastro: a listagem de Colaboradores. */
export const COLABORADORES = "#/pessoas/colaboradores";

/** T264 — onde abrir e fechar a folha do mês. */
export const FOLHA = "#/folha";

export interface LinhaDeBarra {
  readonly rotulo: string;
  readonly valor: number;
  /** O que vai escrito à direita (ex.: "3 pessoas · 43%"). */
  readonly texto: string;
  /** T247 (AJ-28) — o percentual da parte, quando houver. */
  readonly percentual?: number;
  /** T247 (AJ-29) — uma linha de apoio embaixo da barra (ex.: "3 vazios"). */
  readonly detalhe?: string;
}

/** Posição em % (uma casa) de um valor numa escala de 0 a `topo`. */
function posicao(valor: number, topo: number): string {
  const p = Math.min(100, Math.max(0, (valor / topo) * 100));
  return `${String(Math.round(p * 10) / 10)}%`;
}

/** Barras horizontais: a barra é decorativa; o texto diz o número. */
export function Barras({
  linhas,
  maximo,
  referencia,
  variante,
}: {
  readonly linhas: readonly LinhaDeBarra[];
  readonly maximo?: number;
  /** T247 (AJ-29) — um valor de referência (ex.: a média), tracejado. */
  readonly referencia?: number | null;
  /** "pilha": nome e número em cima, a barra embaixo (linhas largas). */
  readonly variante?: "pilha";
}) {
  const topo = maximo ?? Math.max(1, ...linhas.map((l) => l.valor));
  const pilha = variante === "pilha";
  return (
    <ul
      className={`dashboard__barras-h${pilha ? " dashboard__barras-h--pilha" : ""}`}
    >
      {linhas.map((l) => (
        <li
          key={l.rotulo}
          className={`dashboard__barra-h${pilha ? " dashboard__barra-h--pilha" : ""}`}
        >
          <span className="dashboard__barra-h-rotulo">{l.rotulo}</span>
          <span className="dashboard__barra-h-trilho" aria-hidden="true">
            <span
              className="dashboard__barra-h-valor"
              style={{
                width: `${String(Math.min(100, (l.valor / topo) * 100))}%`,
              }}
            />
            {referencia !== undefined && referencia !== null ? (
              <span
                className="dashboard__barra-h-referencia"
                style={{ left: posicao(referencia, topo) }}
              />
            ) : null}
          </span>
          <span className="dashboard__barra-h-texto">{l.texto}</span>
          {l.detalhe ? (
            <span className="dashboard__barra-h-detalhe">{l.detalhe}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * T264 — "29 anos", "10 meses": o número no tamanho do destaque e a unidade
 * no texto de apoio, como nos outros cards ("4 pessoas ativas hoje").
 */
export function ComUnidade({ texto }: { readonly texto: string }) {
  const partes = /^([\d.,]+) ([^\d]+)$/.exec(texto);
  return partes ? (
    <>
      {partes[1]}
      <span className="dashboard__unidade"> {partes[2]}</span>
    </>
  ) : (
    <>{texto}</>
  );
}

/** Um destaque: rótulo, valor e, se houver, a mini barra (0 a 100). */
export interface ItemDeNumero {
  readonly rotulo: string;
  /** T264 — complemento do rótulo: a faixa, ou o motivo do "—". */
  readonly nota?: string | null;
  readonly valor: string;
  /** 0 a 100; `null` ou ausente = sem mini barra (nada a medir). */
  readonly percentual?: number | null;
  readonly tom?: "saida";
}

/**
 * Números lado a lado (rótulo embaixo). T247 (AJ-29): no estilo dos
 * destaques, com a mini barra quando o item traz o percentual.
 */
export function Numeros({
  itens,
}: {
  readonly itens: readonly ItemDeNumero[];
}) {
  return (
    <dl className="dashboard__numeros dashboard__numeros--com-barra">
      {itens.map((n) => (
        <div key={n.rotulo} className="dashboard__numero">
          <dt>
            {n.rotulo}
            {n.nota ? ` · ${n.nota}` : null}
          </dt>
          <dd>
            <ComUnidade texto={n.valor} />
          </dd>
          {typeof n.percentual === "number" ? (
            <span className="dashboard__numero-trilho" aria-hidden="true">
              <span
                className={`dashboard__numero-barra${n.tom ? ` dashboard__numero-barra--${n.tom}` : ""}`}
                style={{
                  width: `${String(Math.round(Math.min(100, Math.max(0, n.percentual))))}%`,
                }}
              />
            </span>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/** Parte de um total em % (0 quando o total é zero). */
export function parteDe(n: number, total: number): number {
  return total > 0 ? (n / total) * 100 : 0;
}

/**
 * O rodapé "com X de Y pessoas" e, no canto, o atalho: com dado em branco,
 * quem falta (T264: a lista, com o caminho para completar); sem nada
 * faltando, os colaboradores.
 */
export function BaseDoCalculo({
  texto,
  parte,
  total,
  complemento = null,
  falta = parte < total,
  campos = [],
}: {
  readonly texto: string;
  readonly parte: number;
  readonly total: number;
  /** Texto depois de "pessoas" (ex.: a base do gênero). */
  readonly complemento?: ReactNode;
  /** Há dado em branco no cadastro (padrão: a base não cobre todo mundo). */
  readonly falta?: boolean;
  /** Os dados que a lista de quem falta confere; vazio = a listagem. */
  readonly campos?: readonly DadoQueFaltaApi[];
}) {
  return (
    <p className="dashboard__base-calculo">
      <span>
        {texto}{" "}
        <strong>
          {String(parte)} de {String(total)}
        </strong>{" "}
        {total === 1 ? "pessoa" : "pessoas"}
        {complemento}
      </span>
      {falta && campos.length > 0 ? (
        <VerQuemFalta campos={campos} />
      ) : (
        <a className="dashboard__ver-quem-falta" href={COLABORADORES}>
          {falta ? "Ver quem falta" : "Ver colaboradores"}
          <span aria-hidden="true"> →</span>
        </a>
      )}
    </p>
  );
}

/** O que está em branco no cadastro de alguém do time: o título do painel. */
function camposQueFaltam(
  r: IndicadoresDoAnoApi["retrato"],
): readonly DadoQueFaltaApi[] {
  const total = Math.max(r.sexo.total, r.comNascimento);
  return [
    ...(r.comNascimento < total ? (["nascimento"] as const) : []),
    ...((r.sexo.semDado?.pessoas ?? 0) > 0 ? (["sexo"] as const) : []),
  ];
}

/** As partes de uma distribuição (com o grupo junto e o "sem dado"). */
export function linhasDaDistribuicao(d: DistribuicaoApi): LinhaDeBarra[] {
  const partes = [
    ...d.itens,
    ...(d.agrupados ? [d.agrupados] : []),
    ...(d.semDado ? [d.semDado] : []),
  ];
  return partes.map((p) => ({
    rotulo:
      d.agrupados && p === d.agrupados ? "Grupos com menos de 3" : p.rotulo,
    valor: p.pessoas,
    texto: `${pessoas(p.pessoas)} · ${String(p.percentual)}%`,
    percentual: p.percentual,
  }));
}

/** Tom de cada parte nos gráficos de partes (pontos e mosaico). */
export type TomDaParte = "0" | "1" | "2" | "3" | "outros" | "sem";

export interface ParteColorida extends LinhaDeBarra {
  readonly tom: TomDaParte;
}

/** As partes de uma distribuição, cada uma com o seu tom. */
export function partesColoridas(d: DistribuicaoApi): ParteColorida[] {
  const linhas = linhasDaDistribuicao(d);
  const tons: TomDaParte[] = ["0", "1", "2", "3"];
  return linhas.map((l, n) => ({
    ...l,
    tom:
      n < d.itens.length
        ? (tons[n % tons.length] ?? "0")
        : d.agrupados && n === d.itens.length
          ? "outros"
          : "sem",
  }));
}

/** Legenda das partes: a cor, o nome e o número escrito. */
export function LegendaDasPartes({
  partes,
}: {
  readonly partes: readonly ParteColorida[];
}) {
  return (
    <ul className="dashboard__legenda-partes">
      {partes.map((p) => (
        <li key={p.rotulo} className="dashboard__legenda-parte">
          <span
            className={`dashboard__amostra dashboard__amostra--${p.tom}`}
            aria-hidden="true"
          />
          <span className="dashboard__legenda-rotulo">{p.rotulo}</span>
          <span className="dashboard__legenda-texto">{p.texto}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * T247 (AJ-28) — uma barra só, em partes do tamanho de cada grupo, e a
 * lista com pessoas e percentual. A barra é decorativa; a lista diz tudo.
 * No "sem dado", o atalho para completar o cadastro.
 */
export function PartesEmBarra({
  partes,
  unidade = pessoas,
}: {
  readonly partes: readonly ParteColorida[];
  /** Como escrever a quantidade (padrão: "N pessoas"). */
  readonly unidade?: (n: number) => string;
}) {
  // Tudo em zero (ex.: nenhum dia de ausência): só a lista, sem barra.
  const comValor = partes.some((p) => p.valor > 0);
  return (
    <>
      {comValor ? (
        <div className="dashboard__barra-partes" aria-hidden="true">
          {partes.map((p) => (
            <span
              key={p.rotulo}
              className={`dashboard__barra-partes-peca dashboard__amostra--${p.tom}`}
              style={{ flexGrow: p.valor }}
            />
          ))}
        </div>
      ) : null}
      <ul className="dashboard__lista-partes">
        {partes.map((p) => (
          <li key={p.rotulo} className="dashboard__lista-parte">
            <span
              className={`dashboard__amostra dashboard__amostra--${p.tom}`}
              aria-hidden="true"
            />
            <span className="dashboard__lista-parte-rotulo">
              {p.rotulo}
              {p.tom === "sem" ? (
                <a className="dashboard__completar" href={COLABORADORES}>
                  Completar<span aria-hidden="true"> →</span>
                </a>
              ) : null}
            </span>
            <span className="dashboard__lista-parte-pessoas">
              {unidade(p.valor)}
            </span>
            <span className="dashboard__lista-parte-percentual">
              {String(p.percentual ?? 0)}%
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Um ponto por pessoa. T264 — cada parte tem cor E forma (círculo,
 * quadrado, losango; vazado em quem não informou), e a legenda ao lado traz
 * o percentual em destaque, as pessoas e o nome do grupo.
 */
export function Pontos({
  distribuicao: d,
}: {
  readonly distribuicao: DistribuicaoApi;
}) {
  const partes = partesColoridas(d);
  const descricao = `Cada ponto é uma pessoa ativa: ${partes
    .map((p) => `${p.rotulo} ${String(p.valor)}`)
    .join(", ")}`;
  return (
    <div className="dashboard__pontos-quadro">
      <div
        className={`dashboard__pontos${d.total > 240 ? " dashboard__pontos--minimo" : ""}`}
        role="img"
        aria-label={descricao}
      >
        {partes.flatMap((p) =>
          Array.from({ length: p.valor }, (_, n) => (
            <span
              key={`${p.rotulo}-${String(n)}`}
              className={`dashboard__ponto dashboard__ponto--${p.tom}`}
            />
          )),
        )}
      </div>
      <ul className="dashboard__retrato-partes">
        {partes.map((p) => (
          <li key={p.rotulo} className="dashboard__retrato-parte">
            <span
              className={`dashboard__ponto dashboard__ponto--${p.tom}`}
              aria-hidden="true"
            />
            <span className="dashboard__retrato-percentual">
              {String(p.percentual ?? 0)}%
            </span>
            <span className="dashboard__retrato-pessoas">
              {pessoas(p.valor)}
            </span>
            <span className="dashboard__retrato-nome">{p.rotulo}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Colunas verticais: o número em cima, a coluna e o rótulo embaixo. */
export function Colunas({
  itens,
}: {
  readonly itens: readonly {
    readonly rotulo: string;
    readonly valor: number;
  }[];
}) {
  const topo = Math.max(1, ...itens.map((c) => c.valor));
  // T247 (AJ-29): a maior coluna em destaque (a primeira, se empatar).
  const maior = itens.findIndex((c) => c.valor > 0 && c.valor === topo);
  return (
    <ul className="dashboard__colunas-v">
      {itens.map((c, n) => (
        <li
          key={c.rotulo}
          className={`dashboard__coluna-v${n === maior ? " dashboard__coluna-v--maior" : ""}`}
        >
          <span className="dashboard__coluna-v-rotulo">{c.rotulo}</span>
          <span className="dashboard__coluna-v-trilho">
            <span className="dashboard__coluna-v-valor">{String(c.valor)}</span>
            {c.valor > 0 ? (
              <span
                className="dashboard__coluna-v-barra"
                aria-hidden="true"
                style={{ height: `${String((c.valor / topo) * 100)}%` }}
              />
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Mosaico: cada parte ocupa a largura do seu tamanho. */
export function Mosaico({
  distribuicao: d,
}: {
  readonly distribuicao: DistribuicaoApi;
}) {
  return (
    <ul className="dashboard__mosaico">
      {partesColoridas(d).map((p) => (
        <li
          key={p.rotulo}
          className={`dashboard__mosaico-peca dashboard__amostra--${p.tom}`}
          style={{ flexGrow: p.valor }}
        >
          <span className="dashboard__mosaico-rotulo">{p.rotulo}</span>
          <span className="dashboard__mosaico-texto">{p.texto}</span>
        </li>
      ))}
    </ul>
  );
}

export const valorOuNulo = (i: IndicadorApi, f: (v: number) => string) =>
  i.valor === null ? null : f(i.valor);

// ---------------------------------------------------------------------------
// Visão geral

export type DimensaoDaDistribuicao =
  "departamento" | "centroDeCusto" | "area" | "unidade";

const ROTULO_DA_DIMENSAO: Readonly<Record<DimensaoDaDistribuicao, string>> = {
  departamento: "Departamento",
  centroDeCusto: "Centro de custo",
  area: "Área",
  unidade: "Unidade",
};

const SEM_DIMENSAO: Readonly<Record<DimensaoDaDistribuicao, string>> = {
  departamento: "departamento",
  centroDeCusto: "centro de custo",
  area: "área",
  unidade: "unidade",
};

/** Distribuição do time por departamento, centro de custo, área ou unidade. */
export function DistribuicaoPorDimensao({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const [dimensao, setDimensao] =
    useState<DimensaoDaDistribuicao>("departamento");
  const d = indicadores.distribuicoes[dimensao];
  const comDado = d.total - (d.semDado?.pessoas ?? 0);
  const dimensoes = Object.keys(ROTULO_DA_DIMENSAO) as DimensaoDaDistribuicao[];
  return (
    <Bloco
      titulo="Distribuição do time"
      subtitulo={`Pessoas ativas por ${SEM_DIMENSAO[dimensao]}`}
      regra={
        <p>
          Pessoas ativas no fim do período, pela lotação vigente. Grupos com
          menos de 3 pessoas ficam juntos, sem o nome, para não expor ninguém.
        </p>
      }
    >
      <div
        className="dashboard__dimensoes"
        role="group"
        aria-label="Distribuir por"
      >
        {dimensoes.map((k) => (
          <button
            key={k}
            type="button"
            className="dashboard__dimensao"
            aria-pressed={k === dimensao}
            onClick={() => setDimensao(k)}
          >
            {ROTULO_DA_DIMENSAO[k]}
            <span className="dashboard__dimensao-total">
              {String(
                indicadores.distribuicoes[k].itens.length +
                  (indicadores.distribuicoes[k].agrupados?.grupos ?? 0),
              )}
            </span>
          </button>
        ))}
      </div>
      {d.total === 0 ? (
        <Vazio titulo="Ninguém ativo no período">
          A distribuição aparece quando houver pessoas ativas.
        </Vazio>
      ) : (
        <>
          <p className="dashboard__destaque">
            <span className="dashboard__destaque-valor">{String(comDado)}</span>{" "}
            de {pessoas(d.total)} com {SEM_DIMENSAO[dimensao]}
          </p>
          <PartesEmBarra partes={partesColoridas(d)} />
          {d.agrupados ? (
            <p className="dashboard__nota">
              Grupos com menos de 3 pessoas ficam juntos para não expor ninguém.
            </p>
          ) : null}
        </>
      )}
    </Bloco>
  );
}

/** O resumo de uma pesquisa (eNPS, clima, saúde financeira). */
function textoDaPesquisa(p: ResumoDaPesquisaApi, nome: string): string {
  if (p.estado === "nao_aplicada") return `Nenhuma pesquisa de ${nome} no ano.`;
  if (p.estado === "sem_respostas_suficientes") {
    return `${plural(p.respostas, "resposta", "respostas")} até agora. O resultado aparece a partir de 3 respostas.`;
  }
  return `${plural(p.pesquisas, "pesquisa", "pesquisas")} · ${plural(p.respostas, "resposta", "respostas")}`;
}

export function EnpsBloco({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const p = indicadores.pesquisas.enps;
  return (
    <Bloco
      titulo="eNPS"
      subtitulo="Quanto o time recomendaria a empresa como lugar para trabalhar"
      regra={
        <p>
          Promotores (notas 9 e 10) menos detratores (0 a 6), em pontos de −100
          a 100, na pesquisa de eNPS mais recente do ano. Com menos de 3
          respostas, não há nota.
        </p>
      }
    >
      {p.resultado.valor === null ? (
        <Vazio
          titulo={
            p.estado === "nao_aplicada"
              ? "Ainda não há pesquisa de eNPS"
              : "Ainda não há respostas suficientes"
          }
          acao={
            p.estado === "nao_aplicada"
              ? { rotulo: "Criar pesquisa de eNPS", href: CRIAR_PESQUISA.enps }
              : { rotulo: "Ver pesquisas", href: "#/pesquisas" }
          }
        >
          {textoDaPesquisa(p, "eNPS")} Crie a pesquisa em Pesquisas e a nota
          aparece aqui.
        </Vazio>
      ) : (
        <>
          <p className="dashboard__destaque">
            <span className="dashboard__destaque-valor">
              {String(Math.round(p.resultado.valor))}
            </span>{" "}
            pontos de eNPS
          </p>
          <p className="dashboard__nota">{textoDaPesquisa(p, "eNPS")}</p>
        </>
      )}
    </Bloco>
  );
}

/** T264 — os anos de nascimento de cada geração (os da API). */
const ANOS_DA_GERACAO: Readonly<Record<string, string>> = {
  "Baby boomers": "até 1964",
  "Geração X": "1965–1980",
  Millennials: "1981–1996",
  "Geração Z": "1997–2012",
  "Geração Alfa": "desde 2013",
};

/** "Millennials (1981–1996)". */
function geracaoComAnos(nome: string): string {
  const anos = ANOS_DA_GERACAO[nome];
  return anos ? `${nome} (${anos})` : nome;
}

/** A geração com mais gente (a API manda na ordem dos anos). */
function geracaoMaisPresente(
  d: DistribuicaoApi,
): DistribuicaoApi["itens"][number] | null {
  let maior: DistribuicaoApi["itens"][number] | null = null;
  for (const g of d.itens) {
    if (maior === null || g.pessoas > maior.pessoas) maior = g;
  }
  return maior;
}

/** T264 — "de 24 a 36", e onde a média cai nessa faixa (a mini barra). */
function idadeNaFaixa(r: IndicadoresDoAnoApi["retrato"]): {
  readonly nota: string | null;
  readonly percentual: number | null;
} {
  const media = r.idadeMedia.valor;
  const menor = r.idadeMinima ?? null;
  const maior = r.idadeMaxima ?? null;
  if (media === null) return { nota: r.idadeMedia.motivo, percentual: null };
  if (menor === null || maior === null) return { nota: null, percentual: null };
  if (menor === maior)
    return { nota: `todos com ${String(menor)}`, percentual: 100 };
  return {
    nota: `de ${String(menor)} a ${String(maior)}`,
    percentual: parteDe(media - menor, maior - menor),
  };
}

/** Quem é o time: gênero, idade, gerações e gestão (com o mesmo sigilo). */
export function QuemEOTime({
  indicadores,
  completo = false,
  menu,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
  /** Na aba Pessoas: com escolaridade e pessoas por gestor. */
  readonly completo?: boolean;
  readonly menu?: MenuDoBloco;
}) {
  const r = indicadores.retrato;
  const g = indicadores.gestao;
  const total = r.sexo.total;
  const semGenero = r.sexo.semDado?.pessoas ?? 0;
  const idade = idadeNaFaixa(r);
  const geracao = geracaoMaisPresente(r.geracoes);
  // Entre quem tem data de nascimento: a base escrita no rodapé.
  const parteDaGeracao = geracao
    ? parteDe(geracao.pessoas, r.comNascimento)
    : null;
  const tabela: TabelaDoBloco = {
    legenda: "Pessoas ativas por gênero",
    primeiraColuna: "Gênero",
    linhas: linhasDaDistribuicao(r.sexo).map((l) => ({
      chave: l.rotulo,
      nome: l.rotulo,
      pessoas: l.valor,
      percentual: l.percentual ?? 0,
    })),
    total,
  };
  return (
    <Bloco
      titulo="Quem é o time"
      subtitulo="Cada ponto é uma pessoa ativa no fim do período"
      menu={menu}
      tabela={total > 0 ? tabela : null}
      regra={
        <p>
          Gênero, o da ficha; idade e gerações pela data de nascimento. Grupos
          com menos de 3 pessoas ficam juntos, e indicadores com menos de 3
          dados aparecem como “—”.
        </p>
      }
    >
      {total === 0 ? (
        <Vazio titulo="Ninguém ativo no período">
          O retrato aparece quando houver pessoas ativas.
        </Vazio>
      ) : (
        <>
          {menu?.vista === "tabela" ? (
            <TabelaDoTime {...tabela} />
          ) : (
            <Pontos distribuicao={r.sexo} />
          )}
          <Numeros
            itens={[
              {
                rotulo: "Idade média",
                ...idade,
                valor:
                  valorOuNulo(r.idadeMedia, (v) =>
                    plural(Math.round(v), "ano", "anos"),
                  ) ?? "—",
              },
              {
                rotulo: "Mulheres na gestão",
                nota: g.mulheresNaGestao.motivo,
                valor: valorOuNulo(g.mulheresNaGestao, porcento) ?? "—",
                percentual: g.mulheresNaGestao.valor,
              },
              {
                rotulo: geracao
                  ? geracaoComAnos(geracao.rotulo)
                  : "Geração mais presente",
                nota: geracao
                  ? null
                  : r.comNascimento < 3
                    ? "menos de 3 com data de nascimento"
                    : "menos de 3 em cada uma",
                valor:
                  parteDaGeracao === null
                    ? "—"
                    : porcentoInteiro(parteDaGeracao),
                percentual: parteDaGeracao,
              },
              ...(completo
                ? [
                    {
                      rotulo: "Com ensino superior",
                      valor: valorOuNulo(r.comEnsinoSuperior, porcento) ?? "—",
                      percentual: r.comEnsinoSuperior.valor,
                    },
                    {
                      rotulo: "Por gestor, em média",
                      valor: valorOuNulo(g.mediaPorGestor, numeroCurto) ?? "—",
                      percentual:
                        g.mediaPorGestor.valor !== null &&
                        g.maiorTime.valor !== null
                          ? parteDe(g.mediaPorGestor.valor, g.maiorTime.valor)
                          : null,
                    },
                  ]
                : []),
            ]}
          />
          <BaseDoCalculo
            texto="Idade e gerações calculadas com"
            parte={r.comNascimento}
            total={total}
            complemento={
              semGenero > 0 ? (
                <>
                  {" "}
                  · gênero com{" "}
                  <strong>
                    {String(total - semGenero)} de {String(total)}
                  </strong>
                </>
              ) : null
            }
            falta={r.comNascimento < total || semGenero > 0}
            campos={camposQueFaltam(r)}
          />
        </>
      )}
    </Bloco>
  );
}

/** T247 (AJ-28) — os rótulos das seis faixas, por extenso. */
const FAIXAS_DO_TEMPO_DE_CASA = [
  "Até 6 meses",
  "6 a 12 meses",
  "1 a 2 anos",
  "2 a 5 anos",
  "5 a 10 anos",
  "Mais de 10 anos",
] as const;

/** Destaques lado a lado, cada um com a mini barra do percentual. */
export function NumerosComBarra({
  itens,
}: {
  readonly itens: readonly {
    readonly rotulo: string;
    readonly valor: string;
    /** 0 a 100; `null` = sem barra. */
    readonly percentual: number | null;
    readonly tom?: "saida";
  }[];
}) {
  return (
    <dl className="dashboard__numeros dashboard__numeros--com-barra">
      {itens.map((n) => (
        <div key={n.rotulo} className="dashboard__numero">
          <dt>{n.rotulo}</dt>
          <dd>
            <ComUnidade texto={n.valor} />
          </dd>
          {n.percentual !== null ? (
            <span className="dashboard__numero-trilho" aria-hidden="true">
              <span
                className={`dashboard__numero-barra${n.tom ? ` dashboard__numero-barra--${n.tom}` : ""}`}
                style={{
                  width: `${String(Math.round(Math.min(100, Math.max(0, n.percentual))))}%`,
                }}
              />
            </span>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/** Tempo de casa: média, mediana, as seis faixas e os destaques. */
export function TempoDeCasaDoAno({
  indicadores,
  menu,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
  readonly menu?: MenuDoBloco;
}) {
  const t = indicadores.tempoDeCasa;
  const total = t.faixas.reduce((s, f) => s + f.pessoas, 0);
  const primeiroAno = t.faixas.slice(0, 2).reduce((s, f) => s + f.pessoas, 0);
  const cincoOuMais = t.faixas.slice(4).reduce((s, f) => s + f.pessoas, 0);
  const ativos = Math.max(total, indicadores.quadro.ativosNoFim);
  const maior = Math.max(0, ...t.faixas.map((f) => f.pessoas));
  const indiceDoMaior =
    maior > 0 ? t.faixas.findIndex((f) => f.pessoas === maior) : -1;
  const rotulo = (i: number, f: { readonly rotulo: string }) =>
    t.faixas.length === FAIXAS_DO_TEMPO_DE_CASA.length
      ? FAIXAS_DO_TEMPO_DE_CASA[i]!
      : f.rotulo;
  const percentualDe = (n: number) => (total === 0 ? 0 : (n / total) * 100);
  const saidas90 = indicadores.movimentacao.saidasAntesDe90Dias.valor;
  const tabela: TabelaDoBloco = {
    legenda: "Pessoas ativas por tempo de casa",
    primeiraColuna: "Faixa de tempo de casa",
    linhas: t.faixas.map((f, i) => ({
      chave: f.rotulo,
      nome: rotulo(i, f),
      pessoas: f.pessoas,
    })),
    total,
  };
  return (
    <Bloco
      titulo="Tempo de casa"
      menu={menu}
      tabela={total > 0 ? tabela : null}
      subtitulo="Há quanto tempo as pessoas ativas estão na empresa"
      regra={
        <p>
          Da admissão até o fim do período, em meses completos. Média e mediana
          só com 3 pessoas ou mais.
        </p>
      }
    >
      {total === 0 ? (
        <Vazio titulo="Ninguém ativo no período">
          O tempo de casa aparece quando houver pessoas ativas.
        </Vazio>
      ) : (
        <>
          <p className="dashboard__destaque">
            <span className="dashboard__destaque-valor">
              <ComUnidade texto={valorOuNulo(t.mediaAnos, emAnos) ?? "—"} />
            </span>{" "}
            em média
            {t.medianaAnos.valor !== null
              ? ` · ${emAnos(t.medianaAnos.valor)} na mediana`
              : ""}
          </p>
          {menu?.vista === "tabela" ? (
            <TabelaDoTime {...tabela} />
          ) : (
            <div
              className="dashboard__tempo"
              role="img"
              aria-label={`Tempo de casa das pessoas ativas: ${t.faixas
                .map((f, i) => `${rotulo(i, f)} ${pessoas(f.pessoas)}`)
                .join(", ")}`}
            >
              <p
                className="dashboard__tempo-chave"
                style={{ ["--faixas" as string]: String(t.faixas.length) }}
                aria-hidden="true"
              >
                {porcentoInteiro(percentualDe(primeiroAno))} no 1º ano
              </p>
              <ol className="dashboard__tempo-colunas" aria-hidden="true">
                {t.faixas.map((f, i) => (
                  <li
                    key={f.rotulo}
                    className={`dashboard__tempo-coluna${i === indiceDoMaior ? " dashboard__tempo-coluna--maior" : ""}`}
                  >
                    <span className="dashboard__tempo-coluna-trilho">
                      <span className="dashboard__tempo-coluna-valor">
                        {String(f.pessoas)}
                      </span>
                      {f.pessoas > 0 ? (
                        <span
                          className="dashboard__tempo-coluna-barra"
                          style={{
                            height: `${String((f.pessoas / Math.max(1, maior)) * 100)}%`,
                          }}
                        />
                      ) : null}
                    </span>
                    <span className="dashboard__tempo-coluna-rotulo">
                      {rotulo(i, f)}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <NumerosComBarra
            itens={[
              {
                rotulo: "Saíram antes de 90 dias",
                valor:
                  valorOuNulo(
                    indicadores.movimentacao.saidasAntesDe90Dias,
                    porcentoInteiro,
                  ) ?? "—",
                percentual: saidas90,
                tom: "saida",
              },
              {
                rotulo: "Há mais de 2 anos",
                valor: valorOuNulo(t.maisDeDoisAnos, porcentoInteiro) ?? "—",
                percentual: t.maisDeDoisAnos.valor,
              },
              {
                rotulo: "Com 5 anos ou mais",
                valor: porcentoInteiro(percentualDe(cincoOuMais)),
                percentual: percentualDe(cincoOuMais),
              },
            ]}
          />
          <BaseDoCalculo texto="Calculado com" parte={total} total={ativos} />
        </>
      )}
    </Bloco>
  );
}

// ---------------------------------------------------------------------------
// Pessoas

export function kpisDePessoas(i: IndicadoresDoAnoApi): Kpi[] {
  const vazios = i.cadastro.vazios;
  return [
    {
      rotulo: "Idade média",
      valor: valorOuNulo(i.retrato.idadeMedia, (v) =>
        plural(Math.round(v), "ano", "anos"),
      ),
      nota:
        i.retrato.idadeMedia.valor === null
          ? (i.retrato.idadeMedia.motivo ?? "sem dado")
          : `com ${String(i.retrato.comNascimento)} datas de nascimento`,
    },
    {
      rotulo: "Tempo de casa médio",
      valor: valorOuNulo(i.tempoDeCasa.mediaAnos, emAnos),
      nota:
        i.tempoDeCasa.medianaAnos.valor === null
          ? (i.tempoDeCasa.mediaAnos.motivo ?? "sem dado")
          : `mediana ${emAnos(i.tempoDeCasa.medianaAnos.valor)}`,
    },
    {
      rotulo: "Mulheres na gestão",
      valor: valorOuNulo(i.gestao.mulheresNaGestao, porcento),
      nota:
        i.gestao.mulheresNaGestao.motivo ??
        plural(i.gestao.gestores, "gestor com time", "gestores com time"),
    },
    {
      rotulo: "Cadastros completos",
      valor: valorOuNulo(
        i.cadastro.percentual,
        (v) => `${String(Math.round(v))}%`,
      ),
      nota:
        i.cadastro.percentual.motivo ??
        (vazios === 0
          ? "nenhum campo vazio"
          : plural(vazios, "campo vazio", "campos vazios")),
    },
  ];
}

export function IdadeEGenero({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const r = indicadores.retrato;
  const maior = Math.max(
    1,
    ...r.piramide.flatMap((f) => [f.feminino ?? 0, f.masculino ?? 0]),
  );
  const celula = (n: number | null) => (n === null ? "1 ou 2" : String(n));
  // Ninguém com gênero feminino ou masculino: a pirâmide ficaria toda em zero.
  const semGeneroDefinido =
    r.comNascimento > 0 && r.piramideOutros >= r.comNascimento;
  // 1 ou 2 pessoas: uma barra curta tracejada, sem o tamanho exato.
  const barra = (n: number | null) =>
    n === 0 ? null : (
      <span
        className={`dashboard__piramide-barra${n === null ? " dashboard__piramide-barra--pouco" : ""}`}
        aria-hidden="true"
        style={{
          width: `${String(Math.min(100, ((n ?? 1.5) / maior) * 100))}%`,
        }}
      />
    );
  return (
    <Bloco
      titulo="Idade e gênero"
      subtitulo="Pessoas em cada faixa de idade"
      regra={
        <p>
          Faixas pela data de nascimento e gênero da ficha. Uma célula com 1 ou
          2 pessoas não mostra o número, para não identificar ninguém.
        </p>
      }
    >
      {r.comNascimento === 0 ? (
        <Vazio
          titulo="Sem data de nascimento no cadastro"
          acao={{ rotulo: "Completar cadastro", href: COLABORADORES }}
        >
          A pirâmide aparece quando as datas de nascimento forem preenchidas.
        </Vazio>
      ) : semGeneroDefinido ? (
        <Vazio
          titulo="Sem gênero informado no cadastro"
          acao={{ rotulo: "Completar cadastro", href: COLABORADORES }}
        >
          A pirâmide aparece quando o gênero for preenchido na ficha de cada
          pessoa.
        </Vazio>
      ) : (
        <>
          <table className="dashboard__piramide">
            <caption className="dashboard__so-leitor">
              Pessoas por faixa de idade e gênero
            </caption>
            <thead>
              <tr>
                <th scope="col">Mulheres</th>
                <th scope="col">Faixa</th>
                <th scope="col">Homens</th>
              </tr>
            </thead>
            <tbody>
              {[...r.piramide].reverse().map((f) => (
                <tr key={f.rotulo}>
                  <td>
                    <div className="dashboard__piramide-lado dashboard__piramide-lado--f">
                      <span className="dashboard__piramide-numero">
                        {celula(f.feminino)}
                      </span>
                      {barra(f.feminino)}
                    </div>
                  </td>
                  <th scope="row">{f.rotulo}</th>
                  <td>
                    <div className="dashboard__piramide-lado">
                      {barra(f.masculino)}
                      <span className="dashboard__piramide-numero">
                        {celula(f.masculino)}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.piramideOutros > 0 ? (
            <p className="dashboard__nota">
              {pessoas(r.piramideOutros)} com outra opção ou sem gênero
              informado {r.piramideOutros === 1 ? "fica" : "ficam"} fora da
              pirâmide.
            </p>
          ) : null}
          <BaseDoCalculo
            texto="Calculado com"
            parte={Math.max(0, r.comNascimento - r.piramideOutros)}
            total={Math.max(r.sexo.total, r.comNascimento)}
            falta={
              r.comNascimento < r.sexo.total ||
              (r.sexo.semDado?.pessoas ?? 0) > 0
            }
            campos={camposQueFaltam(r)}
          />
        </>
      )}
    </Bloco>
  );
}

export function MulheresPorNivel({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const g = indicadores.gestao;
  return (
    <Bloco
      titulo="Mulheres em cada nível"
      subtitulo="Parte das pessoas de cada nível profissional"
      regra={
        <p>
          Mulheres ÷ pessoas com gênero informado em cada nível profissional. Só
          níveis com 3 pessoas ou mais aparecem.
        </p>
      }
    >
      {g.mulheresPorNivel.length === 0 ? (
        <Vazio titulo="Todos os níveis têm menos de 3 pessoas">
          Grupos pequenos ficam escondidos para não expor ninguém.
        </Vazio>
      ) : (
        <Barras
          maximo={100}
          linhas={g.mulheresPorNivel.map((n) => ({
            rotulo: n.rotulo,
            valor: n.mulheres.valor ?? 0,
            texto: `${valorOuNulo(n.mulheres, porcento) ?? "—"} · ${pessoas(n.pessoas)}`,
          }))}
        />
      )}
      {g.niveisAgrupados > 0 ? (
        <p className="dashboard__nota">
          {plural(g.niveisAgrupados, "nível com", "níveis com")} menos de 3
          pessoas não {g.niveisAgrupados === 1 ? "aparece" : "aparecem"}.
        </p>
      ) : null}
    </Bloco>
  );
}

export function PessoasPorGestor({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const g = indicadores.gestao;
  const ativos = indicadores.quadro.ativosNoFim;
  return (
    <Bloco
      titulo="Pessoas por gestor"
      subtitulo="Gestores diretos e o tamanho dos times"
      regra={
        <p>
          Pelo gestor direto do contrato de cada pessoa ativa. A média divide as
          pessoas com gestor pelo número de gestores com time.
        </p>
      }
    >
      <p className="dashboard__destaque">
        <span className="dashboard__destaque-valor">
          {valorOuNulo(g.mediaPorGestor, numeroCurto) ?? "—"}
        </span>{" "}
        {g.mediaPorGestor.valor === 1 ? "pessoa" : "pessoas"} por gestor, em
        média
      </p>
      <Numeros
        itens={[
          {
            rotulo: "Gestores com time",
            valor: String(g.gestores),
            percentual: parteDe(g.gestores, ativos),
          },
          {
            rotulo: "Maior time",
            valor: valorOuNulo(g.maiorTime, (v) => String(v)) ?? "—",
            percentual:
              g.maiorTime.valor === null
                ? null
                : parteDe(g.maiorTime.valor, ativos),
          },
          {
            rotulo: "Sem gestor",
            valor: String(g.semGestor),
            percentual: parteDe(g.semGestor, ativos),
            tom: "saida",
          },
        ]}
      />
    </Bloco>
  );
}

export function OndeTrabalham({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const d = indicadores.distribuicoes.unidade;
  return (
    <Bloco
      titulo="Onde trabalham"
      subtitulo="Pessoas ativas por unidade"
      regra={
        <p>
          Pela unidade da lotação vigente. Unidades com menos de 3 pessoas ficam
          juntas, sem o nome.
        </p>
      }
    >
      {d.total === 0 ? (
        <Vazio titulo="Ninguém ativo no período">
          A distribuição aparece quando houver pessoas ativas.
        </Vazio>
      ) : (
        <>
          <p className="dashboard__destaque">
            <span className="dashboard__destaque-valor">
              {String(d.total - (d.semDado?.pessoas ?? 0))}
            </span>{" "}
            de {pessoas(d.total)} com unidade
          </p>
          <PartesEmBarra partes={partesColoridas(d)} />
          {d.agrupados ? (
            <p className="dashboard__nota">
              Unidades com menos de 3 pessoas ficam juntas para não expor
              ninguém.
            </p>
          ) : null}
        </>
      )}
    </Bloco>
  );
}

export function QualidadeDoCadastro({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const c = indicadores.cadastro;
  const incompletos = c.campos
    .filter((k) => k.preenchidos < k.total)
    .sort((a, b) => a.preenchidos / a.total - b.preenchidos / b.total);
  const completos = c.campos.filter(
    (k) => k.total > 0 && k.preenchidos === k.total,
  );
  return (
    <Bloco
      titulo="Qualidade do cadastro"
      subtitulo="Campos vazios deixam pessoas de fora das análises"
      regra={
        <p>
          Campos preenchidos ÷ campos esperados, nas pessoas ativas no fim do
          período.
        </p>
      }
    >
      <p className="dashboard__destaque">
        <span className="dashboard__destaque-valor">
          {valorOuNulo(c.percentual, (v) => `${String(Math.round(v))}%`) ?? "—"}
        </span>{" "}
        dos campos preenchidos
      </p>
      <Barras
        maximo={1}
        variante="pilha"
        linhas={incompletos.map((k) => ({
          rotulo: k.rotulo,
          valor: k.total > 0 ? k.preenchidos / k.total : 0,
          texto: `${String(k.preenchidos)} / ${String(k.total)}`,
          detalhe: plural(k.total - k.preenchidos, "vazio", "vazios"),
        }))}
      />
      <p className="dashboard__base-calculo">
        <span>
          {completos.length > 0
            ? `Completos: ${completos.map((k) => k.rotulo.toLowerCase()).join(", ")}.`
            : null}
        </span>
        {incompletos.length > 0 ? (
          <a className="dashboard__ver-quem-falta" href={COLABORADORES}>
            Completar cadastro<span aria-hidden="true"> →</span>
          </a>
        ) : null}
      </p>
    </Bloco>
  );
}

// ---------------------------------------------------------------------------
// Movimentação

export function kpisDeMovimentacao(
  i: IndicadoresDoAnoApi,
  c: ComplementosDoDashboardApi,
): Kpi[] {
  const q = i.quadro;
  return [
    {
      rotulo: "Admissões",
      valor: String(q.entradas),
      nota: "no período",
    },
    {
      rotulo: "Desligamentos",
      valor: String(q.saidas),
      nota: "no período",
    },
    {
      rotulo: "Turnover no ano",
      valor: valorOuNulo(i.movimentacao.turnoverAnual, porcento),
      nota:
        i.movimentacao.turnoverAnual.motivo ??
        (q.saidas === 0
          ? "nenhuma saída"
          : plural(q.saidas, "saída", "saídas")),
    },
    {
      rotulo: "Tempo até contratar",
      valor: valorOuNulo(c.recrutamento.tempoAteContratar, (v) =>
        plural(Math.round(v), "dia", "dias"),
      ),
      nota:
        c.recrutamento.tempoAteContratar.motivo ??
        `mediana de ${plural(c.recrutamento.vagasFechadas, "vaga fechada", "vagas fechadas")}`,
    },
  ];
}

export function TurnoverMesAMes({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const q = indicadores.quadro;
  const comValor = q.porMes.filter((m) => m.turnover.valor !== null);
  const media =
    comValor.length > 0
      ? comValor.reduce((s, m) => s + m.turnover.valor!, 0) / comValor.length
      : null;
  const acima = comValor.filter(
    (m) => media !== null && m.turnover.valor! > media,
  );
  const pior = comValor.reduce<(typeof comValor)[number] | null>(
    (p, m) => (p === null || m.turnover.valor! > p.turnover.valor! ? m : p),
    null,
  );
  return (
    <Bloco
      largo
      titulo="Turnover mês a mês"
      subtitulo="Desligamentos do mês ÷ média de pessoas ativas no mês"
      regra={
        <>
          <p>
            <strong>Turnover do mês</strong>: saídas ÷ média das pessoas ativas
            no início e no fim do mês.
          </p>
          <p>
            <strong>No período</strong>: saídas do período ÷ média das pessoas
            ativas mês a mês.
          </p>
        </>
      }
    >
      <div className="dashboard__topo-destaque">
        <p className="dashboard__destaque">
          <span className="dashboard__destaque-valor">
            {valorOuNulo(indicadores.movimentacao.turnoverAnual, porcento) ??
              "—"}
          </span>{" "}
          no período
          {q.mediaDeAtivos.valor !== null
            ? ` · ${plural(q.saidas, "desligamento", "desligamentos")} ÷ ${decimal(
                q.mediaDeAtivos.valor,
              )} pessoas ativas em média`
            : ""}
        </p>
        <Numeros
          itens={[
            {
              rotulo: "Acima da média",
              valor: `${String(acima.length)} de ${plural(q.porMes.length, "mês", "meses")}`,
            },
            {
              rotulo: "Pior mês",
              valor:
                pior && pior.turnover.valor! > 0 ? nomeDoMes(pior.mes) : "—",
            },
            {
              rotulo: "Média mensal",
              valor: media === null ? "—" : porcento(media),
            },
          ]}
        />
      </div>
      <GraficoDoTurnover
        porMes={q.porMes}
        media={media}
        pior={pior && pior.turnover.valor! > 0 ? pior.mes : null}
      />
      {q.saidas === 0 ? (
        <p className="dashboard__nota">Nenhum desligamento no período.</p>
      ) : null}
    </Bloco>
  );
}

/**
 * T247 (AJ-29) — o turnover de cada mês numa área com linha suave, a média
 * mensal tracejada e os meses acima dela marcados. O desenho é decorativo:
 * a lista dos meses (com o valor de cada um) é o que o leitor de tela lê.
 */
function GraficoDoTurnover({
  porMes,
  media,
  pior,
}: {
  readonly porMes: IndicadoresDoAnoApi["quadro"]["porMes"];
  readonly media: number | null;
  readonly pior: number | null;
}) {
  const gradiente = useId();
  const valores = porMes.map((m) => m.turnover.valor);
  const maior = Math.max(media ?? 0, ...valores.map((v) => v ?? 0));
  const topo = Math.max(1, Math.ceil(maior * 1.25));
  const n = porMes.length;
  const xDe = (i: number) => ((i + 0.5) / n) * 100;
  const pontos = valores.flatMap((v, i) =>
    v === null ? [] : [[xDe(i), 100 - (v / topo) * 100] as const],
  );
  const linha = caminhoSuave(pontos);
  const area =
    pontos.length > 0
      ? `${linha} L${String(pontos.at(-1)![0])},100 L${String(pontos[0]![0])},100 Z`
      : "";
  const indicePior =
    pior === null ? -1 : porMes.findIndex((m) => m.mes === pior);
  const valorPior = indicePior >= 0 ? valores[indicePior] : null;
  return (
    <div className="dashboard__turnover-grafico">
      <div className="dashboard__turnover-area">
        <ol className="dashboard__turnover-eixo" aria-hidden="true">
          {[topo, topo / 2, 0].map((v) => (
            <li key={v}>{`${numeroCurto(v)}%`}</li>
          ))}
        </ol>
        <div className="dashboard__turnover-camada" aria-hidden="true">
          <svg
            className="dashboard__turnover-linha"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <defs>
              <linearGradient id={gradiente} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0"
                  className="dashboard__linha-ativos-degrade-topo"
                />
                <stop
                  offset="0.85"
                  className="dashboard__linha-ativos-degrade-meio"
                />
                <stop
                  offset="1"
                  className="dashboard__linha-ativos-degrade-base"
                />
              </linearGradient>
            </defs>
            <path
              className="dashboard__linha-ativos-area"
              d={area}
              fill={`url(#${gradiente})`}
            />
            <path
              className="dashboard__linha-ativos-traco"
              d={linha}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {media !== null ? (
            <span
              className="dashboard__turnover-media"
              style={{ top: posicao(topo - media, topo) }}
            />
          ) : null}
          {valores.map((v, i) =>
            v === null ? null : (
              <span
                key={porMes[i]!.mes}
                className={`dashboard__turnover-ponto${
                  media !== null && v > media
                    ? " dashboard__turnover-ponto--acima"
                    : ""
                }`}
                style={{
                  left: `${String(xDe(i))}%`,
                  top: posicao(topo - v, topo),
                }}
              />
            ),
          )}
          {valorPior !== null && valorPior !== undefined ? (
            <span
              className="dashboard__turnover-pico"
              style={{
                left: `${String(xDe(indicePior))}%`,
                top: posicao(topo - valorPior, topo),
              }}
            >
              {porcento(valorPior)}
            </span>
          ) : null}
        </div>
      </div>
      <ol
        className="dashboard__turnover-meses"
        aria-label="Turnover de cada mês"
      >
        {porMes.map((m) => (
          <li key={m.mes} className="dashboard__turnover-mes">
            <span className="dashboard__so-leitor">
              {valorOuNulo(m.turnover, porcento) ?? "—"}
            </span>
            <span className="dashboard__turnover-mes-rotulo">
              <abbr title={nomeDoMes(m.mes)}>{mesAbreviado(m.mes)}</abbr>
            </span>
          </li>
        ))}
      </ol>
      <ul className="dashboard__turnover-legenda">
        {(
          [
            ["linha", "Turnover do mês"],
            ["media", "Média mensal"],
            ["acima", "Mês acima da média"],
            ["dentro", "Mês dentro da média"],
          ] as const
        ).map(([chave, rotulo]) => (
          <li key={chave}>
            <span
              className={`dashboard__turnover-chave dashboard__turnover-chave--${chave}`}
              aria-hidden="true"
            />
            {rotulo}
          </li>
        ))}
      </ul>
    </div>
  );
}

const MESES_DO_TRIMESTRE = [
  "jan a mar",
  "abr a jun",
  "jul a set",
  "out a dez",
] as const;

export function QuemEntrouEFicou({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const m = indicadores.movimentacao;
  return (
    <Bloco
      titulo="Quem entrou e ficou"
      subtitulo="Parte das pessoas admitidas em cada trimestre que seguem na empresa"
      regra={
        <p>
          Admitidas no trimestre que continuam ativas no fim do período. A
          retenção de 90 dias conta só quem já completou 90 dias de casa.
        </p>
      }
    >
      <table className="dashboard__tabela">
        <caption className="dashboard__so-leitor">
          Retenção por trimestre de admissão
        </caption>
        <thead>
          <tr>
            <th scope="col">Trimestre</th>
            <th scope="col">Entraram</th>
            <th scope="col">Seguem</th>
            <th scope="col">Retenção</th>
          </tr>
        </thead>
        <tbody>
          {m.retencao.map((t) => (
            <tr key={t.trimestre}>
              <th scope="row">{`${String(t.trimestre)}º trimestre (${MESES_DO_TRIMESTRE[t.trimestre - 1] ?? ""})`}</th>
              <td>{t.admitidos}</td>
              <td>{t.ficaram}</td>
              <td>
                {valorOuNulo(t.taxa, porcento) ?? "—"}
                <span className="dashboard__celula-barra" aria-hidden="true">
                  <span
                    className="dashboard__celula-barra-valor"
                    style={{
                      width: `${String(Math.round(t.taxa.valor ?? 0))}%`,
                    }}
                  />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Numeros
        itens={[
          {
            rotulo: "Passam de 90 dias",
            valor: valorOuNulo(m.retencao90, porcento) ?? "—",
            percentual: m.retencao90.valor,
          },
          {
            rotulo: "Saíram antes de 90 dias",
            valor: valorOuNulo(m.saidasAntesDe90Dias, porcento) ?? "—",
            percentual: m.saidasAntesDe90Dias.valor,
            tom: "saida",
          },
        ]}
      />
    </Bloco>
  );
}

// ---------------------------------------------------------------------------
// Remuneração

export function kpisDeRemuneracao(i: IndicadoresDoAnoApi): Kpi[] {
  const r = i.remuneracao;
  return [
    {
      rotulo: "Custo de pessoas",
      valor: null,
      nota: "sem folha fechada no Evolli",
    },
    {
      rotulo: "Custo por pessoa",
      valor: null,
      nota: "sem folha fechada no Evolli",
    },
    {
      rotulo: "Salário mediano",
      valor: valorOuNulo(r.mediana, emReais),
      nota: r.mediana.motivo ?? "metade ganha menos",
    },
    {
      rotulo: "Horas extras",
      valor: null,
      nota: "sem folha fechada no Evolli",
    },
  ];
}

export function FaixasSalariais({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const r = indicadores.remuneracao;
  return (
    <Bloco
      titulo="Faixas salariais"
      subtitulo="Salário bruto do cadastro das pessoas ativas"
      regra={
        <p>
          Salário bruto vigente no fim do período (histórico salarial ou
          contrato). Faixas com menos de 3 pessoas ficam juntas.
        </p>
      }
    >
      {r.comSalario === 0 ? (
        <Vazio titulo="Sem salário no cadastro">
          As faixas aparecem quando os salários forem preenchidos.
        </Vazio>
      ) : (
        <Barras
          linhas={linhasDaDistribuicao(r.faixas)}
          maximo={r.faixas.total}
        />
      )}
      {r.semSalario > 0 ? (
        <p className="dashboard__nota">
          {pessoas(r.semSalario)} sem salário no cadastro.
        </p>
      ) : null}
    </Bloco>
  );
}

export function BeneficiosDoAno({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const b = indicadores.remuneracao.beneficios;
  const ativos = indicadores.quadro.ativosNoFim;
  return (
    <Bloco
      titulo="Benefícios"
      subtitulo="Quantas pessoas usam cada benefício"
      regra={
        <p>
          Pessoas inscritas em cada benefício no fim do período, no módulo
          Benefícios. Benefício com 1 ou 2 pessoas não mostra o número.
        </p>
      }
    >
      {b.length === 0 ? (
        <Vazio titulo="Nenhum benefício cadastrado">
          Cadastre os benefícios em Benefícios e a adesão aparece aqui.
        </Vazio>
      ) : (
        <Barras
          maximo={Math.max(1, ativos)}
          variante="pilha"
          linhas={b.map((x) => ({
            rotulo: x.nome,
            valor: x.pessoas ?? 0,
            texto:
              x.pessoas === null
                ? "1 ou 2 pessoas"
                : `${String(x.pessoas)} / ${pessoas(ativos)}`,
          }))}
        />
      )}
    </Bloco>
  );
}

export function PromocoesDoAno({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const m = indicadores.movimentacao;
  const maiorMovimento = Math.max(1, m.mudancasDeCargo, m.transferencias);
  return (
    <Bloco
      titulo="Promoções"
      subtitulo="Mudanças de cargo efetivadas no período"
      regra={
        <p>
          Mudanças de cargo efetivadas com o motivo promoção; transferências
          contam à parte.
        </p>
      }
    >
      <p className="dashboard__destaque">
        <span className="dashboard__destaque-valor">{String(m.promocoes)}</span>{" "}
        {m.promocoes === 1 ? "promoção" : "promoções"} no período
      </p>
      <Numeros
        itens={[
          {
            rotulo: "Mudanças de cargo",
            valor: String(m.mudancasDeCargo),
            percentual: parteDe(m.mudancasDeCargo, maiorMovimento),
          },
          {
            rotulo: "Transferências",
            valor: String(m.transferencias),
            percentual: parteDe(m.transferencias, maiorMovimento),
          },
        ]}
      />
    </Bloco>
  );
}

// ---------------------------------------------------------------------------
// Clima e saúde

/** Absenteísmo do último mês e a variação contra o mês anterior. */
export function absenteismoComVariacao(i: IndicadoresDoAnoApi): Kpi {
  const porMes = i.ausencias.absenteismoPorMes;
  const ultimo = porMes.length - 1;
  const atual = porMes[ultimo];
  const anterior = ultimo > 0 ? porMes[ultimo - 1] : undefined;
  if (!atual || atual.valor === null) {
    return {
      rotulo: "Absenteísmo",
      valor: null,
      nota: atual?.motivo ?? "sem dia útil no período",
    };
  }
  const base: Kpi = {
    rotulo: "Absenteísmo",
    valor: porcento(atual.valor),
    nota:
      anterior && anterior.valor !== null
        ? `${mesAbreviado(ultimo)} vs ${mesAbreviado(ultimo - 1)}`
        : `em ${nomeDoMes(ultimo).toLowerCase()}`,
  };
  if (!anterior || anterior.valor === null) return base;
  const delta = atual.valor - anterior.valor;
  return {
    ...base,
    variacao: {
      texto: pontosPercentuais(delta),
      // Menos ausência é bom: a queda vai em verde.
      sentido: delta < 0 ? "alta" : delta > 0 ? "baixa" : "neutra",
    },
  };
}

export function kpisDeClima(i: IndicadoresDoAnoApi): Kpi[] {
  const p = i.pesquisas;
  const adesoes = [p.clima, p.enps, p.nr1, p.saudeFinanceira]
    .map((x) => x.adesao.valor)
    .filter((v): v is number => v !== null);
  return [
    {
      rotulo: "eNPS",
      valor: valorOuNulo(p.enps.resultado, (v) => String(Math.round(v))),
      nota:
        p.enps.estado === "nao_aplicada"
          ? "sem pesquisa"
          : p.enps.resultado.valor === null
            ? "menos de 3 respostas"
            : plural(p.enps.respostas, "resposta", "respostas"),
    },
    {
      rotulo: "Adesão às pesquisas",
      valor:
        adesoes.length > 0
          ? porcento(adesoes.reduce((s, v) => s + v, 0) / adesoes.length)
          : null,
      nota: adesoes.length > 0 ? "média das pesquisas do ano" : "sem pesquisa",
    },
    absenteismoComVariacao(i),
    {
      rotulo: "Férias vencidas",
      valor: String(i.ferias.vencidas),
      nota:
        i.ferias.vencidas === 0
          ? "ninguém com férias vencidas"
          : plural(i.ferias.vencidas, "pessoa", "pessoas"),
    },
  ];
}

/** A situação de quem tem direito, numa barra só (maior parte primeiro). */
function ComposicaoDasFerias({
  ferias: f,
}: {
  readonly ferias: IndicadoresDoAnoApi["ferias"];
}) {
  const todas = [
    { rotulo: "Vencidas", valor: f.vencidas, tom: "vencidas" },
    { rotulo: "A vencer", valor: f.aVencer, tom: "a-vencer" },
    { rotulo: "Em férias agora", valor: f.emFerias, tom: "em-ferias" },
    { rotulo: "Em dia", valor: f.emDia, tom: "em-dia" },
    {
      rotulo: "No 1º ano (sem direito)",
      valor: f.primeiroAno,
      tom: "primeiro-ano",
    },
  ];
  const partes = todas
    .filter((p) => p.valor > 0)
    .sort((a, b) => b.valor - a.valor);
  return (
    <>
      {partes.length > 0 ? (
        <div
          className="dashboard__composicao"
          role="img"
          aria-label={`Situação das férias: ${partes
            .map((p) => `${p.rotulo} ${String(p.valor)}`)
            .join(", ")}`}
        >
          {partes.map((p) => (
            <span
              key={p.tom}
              className={`dashboard__composicao-parte dashboard__composicao-parte--${p.tom}`}
              style={{ flexGrow: p.valor }}
            />
          ))}
        </div>
      ) : null}
      {/* T247 (AJ-29): as cinco situações, sempre, com o número de cada. */}
      <ul className="dashboard__legenda-composicao">
        {todas.map((p) => (
          <li key={p.tom}>
            <span
              className={`dashboard__amostra dashboard__composicao-parte--${p.tom}`}
              aria-hidden="true"
            />
            <span className="dashboard__legenda-composicao-rotulo">
              {p.rotulo}
            </span>
            <strong>{String(p.valor)}</strong>
          </li>
        ))}
      </ul>
    </>
  );
}

export function FeriasDoAno({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const f = indicadores.ferias;
  return (
    <Bloco
      largo
      titulo="Férias"
      subtitulo={`Situação das ${pessoas(f.elegiveis)} em CLT ou estágio e quem sai nos próximos meses`}
      regra={
        <p>
          Períodos aquisitivos de 12 meses desde a admissão (ou do último
          reinício), com mais 12 meses para tirar. Vencida = o prazo passou com
          dias não aprovados. Só CLT e Estágio têm férias.
        </p>
      }
    >
      <div className="dashboard__duas-colunas">
        <div className="dashboard__coluna-do-bloco">
          <p className="dashboard__destaque">
            <span className="dashboard__destaque-valor">
              {String(f.vencidas)}
            </span>{" "}
            {f.vencidas === 1
              ? "pessoa com férias vencidas"
              : "pessoas com férias vencidas"}
          </p>
          <ComposicaoDasFerias ferias={f} />
          {f.outrosTipos > 0 ? (
            <p className="dashboard__nota">
              {pessoas(f.outrosTipos)} com outro tipo de contrato não{" "}
              {f.outrosTipos === 1 ? "entra" : "entram"}.
            </p>
          ) : null}
        </div>
        {f.saidasProgramadas ? (
          <div className="dashboard__coluna-do-bloco">
            <h3 className="dashboard__subtitulo-menor">Saídas programadas</h3>
            <p className="dashboard__explicacao">
              Pessoas que começam férias em cada mês
            </p>
            <Colunas
              itens={f.saidasProgramadas.map((s) => ({
                rotulo: mesAbreviado(Number(s.mes.slice(5, 7)) - 1),
                valor: s.pessoas,
              }))}
            />
            {f.saidasProgramadas.every((s) => s.pessoas === 0) ? (
              <p className="dashboard__nota">
                Nenhum período de férias aprovado para os próximos 6 meses.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Bloco>
  );
}

const TONS_DAS_PARTES = ["0", "1", "2", "3"] as const;

const ROTULO_DA_AUSENCIA: Readonly<Record<string, string>> = {
  licenca_medica: "Licença médica",
  falta_justificada: "Falta justificada",
  falta_sem_justificativa: "Falta sem justificativa",
  afastamento: "Afastamento",
};

export function AbsenteismoDoAno({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const a = indicadores.ausencias;
  return (
    <Bloco
      largo
      titulo="Ausências"
      subtitulo="Faltas, licenças médicas e afastamentos no período. Férias e folgas não contam"
      regra={
        <p>
          Dias úteis de licença médica, falta e afastamento aprovados ÷ dias
          úteis possíveis (pessoas ativas em cada dia útil). Férias não contam.
        </p>
      }
    >
      <p className="dashboard__destaque">
        <span className="dashboard__destaque-valor">
          {valorOuNulo(a.absenteismo, porcento) ?? "—"}
        </span>{" "}
        no período · {plural(a.diasPerdidos, "dia perdido", "dias perdidos")} de{" "}
        {plural(a.diasPossiveis, "dia possível", "dias possíveis")}
      </p>
      <div className="dashboard__duas-colunas dashboard__duas-colunas--2-1">
        {a.porMes.length > 0 ? (
          <div className="dashboard__coluna-do-bloco">
            <h3 className="dashboard__subtitulo-menor">
              Dias perdidos mês a mês
            </h3>
            <Colunas
              itens={a.porMes.map((dias, mes) => ({
                rotulo: mesAbreviado(mes),
                valor: dias,
              }))}
            />
            <p className="dashboard__nota">
              {a.mesDePico === null
                ? "Nenhum dia perdido no período."
                : `${nomeDoMes(a.mesDePico)} foi o mês com mais dias perdidos.`}
            </p>
          </div>
        ) : null}
        <div className="dashboard__coluna-do-bloco dashboard__ausencias-tipos">
          <h3 className="dashboard__subtitulo-menor">Por tipo</h3>
          <PartesEmBarra
            unidade={(n) => plural(n, "dia", "dias")}
            partes={a.porTipo.map((t, n) => ({
              rotulo: ROTULO_DA_AUSENCIA[t.tipo] ?? t.tipo,
              valor: t.dias,
              texto: plural(t.dias, "dia", "dias"),
              percentual: Math.round(parteDe(t.dias, a.diasPerdidos)),
              tom: TONS_DAS_PARTES[n % TONS_DAS_PARTES.length] ?? "0",
            }))}
          />
        </div>
      </div>
    </Bloco>
  );
}

const NOME_DA_PESQUISA: Readonly<
  Record<ResumoDaPesquisaApi["familia"], string>
> = {
  clima: "clima",
  enps: "eNPS",
  nr1: "riscos psicossociais (NR-1)",
  saude_financeira: "saúde financeira",
};

/** Clima, riscos psicossociais e saúde financeira: o resultado geral. */
export function PesquisasDoAno({
  indicadores,
}: {
  readonly indicadores: IndicadoresDoAnoApi;
}) {
  const p = indicadores.pesquisas;
  const lista = [p.clima, p.nr1, p.saudeFinanceira];
  return (
    <Bloco
      largo
      titulo="Pesquisas do ano"
      subtitulo="Resultado geral de cada pesquisa respondida"
      regra={
        <p>
          Média geral das respostas (0 a 10) na pesquisa mais recente de cada
          tipo. Com menos de 3 respostas, o resultado não aparece.
        </p>
      }
    >
      <ul className="dashboard__pesquisas">
        {lista.map((x) => (
          <li key={x.familia} className="dashboard__pesquisa">
            <p className="dashboard__pesquisa-nome">
              {NOME_DA_PESQUISA[x.familia].replace(/^./, (c) =>
                c.toUpperCase(),
              )}
            </p>
            <p className="dashboard__pesquisa-valor">
              {valorOuNulo(x.resultado, (v) => decimal(v)) ?? "—"}
            </p>
            <p className="dashboard__nota">
              {textoDaPesquisa(x, NOME_DA_PESQUISA[x.familia])}
            </p>
          </li>
        ))}
      </ul>
      {p.aFazer > 0 ? (
        <p className="dashboard__nota">
          {plural(p.aFazer, "pesquisa essencial", "pesquisas essenciais")}{" "}
          (clima, eNPS e NR-1) ainda sem aplicação no ano.
        </p>
      ) : null}
    </Bloco>
  );
}

/** Um bloco envolvendo outros numa grade (duas colunas na tela larga). */
export function Grade({
  children,
  larguras,
}: {
  readonly children: ReactNode;
  /** "2-1": a primeira coluna com o dobro da segunda (tela larga). */
  readonly larguras?: "2-1";
}) {
  return (
    <div
      className={`dashboard__grade${larguras ? ` dashboard__grade--${larguras}` : ""}`}
    >
      {children}
    </div>
  );
}
