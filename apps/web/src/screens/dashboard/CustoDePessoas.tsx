/**
 * T266 — o custo de pessoas no Dashboard, pela folha FECHADA da empresa
 * ativa (`GET /dashboard/indicadores`, campo `custo`).
 *
 * - só o mês fechado tem número; reabrir a folha tira o mês daqui;
 * - mês com 1 ou 2 pessoas chega sem valor: traço e o motivo;
 * - o que fica fora do custo (INSS patronal, FGTS não lançado) está escrito
 *   no card: nada é estimado;
 * - sem folha fechada no ano, o estado de espera e o botão da Folha.
 */
import type { ReactNode } from "react";
import type {
  CustoDaFolhaApi,
  CustoDoDepartamentoApi,
  MesDoCustoApi,
  ParteDoCustoApi,
} from "../../api/indicadoresDoDashboardClient";
import { formatarDecimal, formatarInteiro } from "../../format/moeda";
import type { TrechoDaFrase } from "./BlocosDasAbas";
import { mesAbreviado, nomeDoMes } from "./dashboardDados";
import { posicaoDoPainel } from "./GraficoMensal";
import {
  Barras,
  Bloco,
  emReais,
  FOLHA,
  Numeros,
  PartesEmBarra,
  pessoas,
  Vazio,
  type Kpi,
  type TomDaParte,
} from "./IndicadoresDoAno";
import { usePainelDoMes } from "./usePainelDoMes";

// ---------------------------------------------------------------------------
// Números e textos

/** "950", "12,6 mil", "1,3 mi": para o eixo, onde o valor cheio não cabe. */
export function emReaisCurto(v: number): string {
  const curto = (n: number) =>
    formatarDecimal(n, Number.isInteger(Math.round(n * 10) / 10) ? 0 : 1);
  if (Math.round(v / 100) >= 10_000) return `${curto(v / 1_000_000)} mi`;
  if (Math.round(v) >= 1_000) return `${curto(v / 1_000)} mil`;
  return formatarInteiro(v);
}

/** O topo do eixo: 1, 2, 4, 6 ou 8 vezes a potência de 10 (metade redonda). */
export function topoEmReais(maximo: number): number {
  if (maximo <= 0) return 1;
  const base = 10 ** Math.floor(Math.log10(maximo));
  const passo = [1, 2, 4, 6, 8, 10].find((p) => p * base >= maximo) ?? 10;
  return passo * base;
}

const minusculo = (mes: number) => nomeDoMes(mes).toLowerCase();
const frase = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1)}`;

/** "outubro", "outubro e novembro", "agosto, outubro e novembro". */
function listaDeMeses(meses: readonly MesDoCustoApi[]): string {
  const nomes = meses.map((m) => minusculo(m.mes));
  const ultimo = nomes.pop() ?? "";
  return nomes.length > 0 ? `${nomes.join(", ")} e ${ultimo}` : ultimo;
}

const ultimoMes = (c: CustoDaFolhaApi): MesDoCustoApi | null =>
  c.meses.at(-1) ?? null;

/** Os três indicadores de custo, do último mês fechado do ano. */
export function kpisDoCusto(c: CustoDaFolhaApi): {
  readonly custo: Kpi;
  readonly porPessoa: Kpi;
  readonly horasExtras: Kpi;
} {
  const m = ultimoMes(c);
  const kpi = (
    rotulo: string,
    campo: "total" | "porPessoa" | "horasExtras",
  ): Kpi => {
    const valor = m?.[campo].valor ?? null;
    return {
      rotulo,
      valor: valor === null ? null : emReais(valor),
      nota: !m
        ? "sem folha fechada no ano"
        : (m[campo].motivo ?? `folha de ${minusculo(m.mes)}`),
    };
  };
  return {
    custo: kpi("Custo de pessoas", "total"),
    porPessoa: kpi("Custo por pessoa", "porPessoa"),
    horasExtras: kpi("Horas extras", "horasExtras"),
  };
}

/** O começo da frase do resumo de Remuneração. */
export function fraseDoCusto(c: CustoDaFolhaApi, ano: number): TrechoDaFrase[] {
  const m = ultimoMes(c);
  if (!m) {
    return [
      {
        texto: `Ainda não há folha fechada em ${String(ano)}: custo de pessoas e horas extras aparecem depois do primeiro fechamento.`,
      },
    ];
  }
  if (m.total.valor === null || m.porPessoa.valor === null) {
    return [
      {
        texto: `A folha de ${minusculo(m.mes)} tem menos de 3 pessoas, então o custo não aparece.`,
      },
    ];
  }
  return [
    { texto: `Em ${minusculo(m.mes)}, o custo de pessoas foi de ` },
    { texto: emReais(m.total.valor), destaque: true },
    { texto: ": " },
    { texto: emReais(m.porPessoa.valor), destaque: true },
    { texto: " por pessoa." },
  ];
}

// ---------------------------------------------------------------------------
// Estados e regra

/** Os blocos que dependem da folha, até a primeira fechada no ano. */
function AguardandoFolha({
  ano,
  titulo,
  subtitulo,
  largo = false,
  texto,
  comAtalho = false,
}: {
  readonly ano: number;
  readonly titulo: string;
  readonly subtitulo: string;
  readonly largo?: boolean;
  readonly texto: string;
  /** T264 — o botão para a Folha (no card principal do custo, não em todos). */
  readonly comAtalho?: boolean;
}) {
  return (
    <Bloco titulo={titulo} subtitulo={subtitulo} largo={largo}>
      <Vazio
        titulo={`Aguardando a primeira folha fechada de ${String(ano)}`}
        {...(comAtalho
          ? { acao: { rotulo: "Abrir folha de pagamento", href: FOLHA } }
          : {})}
      >
        {texto}
      </Vazio>
    </Bloco>
  );
}

const REGRA_DO_CUSTO = (
  <>
    <p>
      Vem da folha fechada de cada mês: salários, ganhos e adicionais, menos
      faltas e DSR; benefícios pagos em folha e a parte da empresa nos demais,
      gravada no fechamento; e o que foi lançado em Custo da empresa, como o
      FGTS.
    </p>
    <p>
      INSS, IRRF e os outros descontos já estão no salário bruto. Custo por
      pessoa é o custo do mês dividido pelas pessoas na folha daquele mês. Folha
      com menos de 3 pessoas não mostra valores.
    </p>
  </>
);

/** O que falta no custo, escrito: nunca parece completo sem estar. */
function Avisos({ custo }: { readonly custo: CustoDaFolhaApi }) {
  const semFgts = custo.meses.filter((m) => m.semFgts);
  const semBeneficios = custo.meses.filter((m) => m.semBeneficiosDaEmpresa);
  const varias = semBeneficios.length > 1;
  return (
    <ul className="dashboard__custo-avisos">
      <li>
        INSS patronal, RAT e terceiros não são calculados pelo Evolli: só entram
        se forem lançados na folha.
      </li>
      {semFgts.length > 0 ? (
        <li>FGTS não lançado para todos em {listaDeMeses(semFgts)}.</li>
      ) : null}
      {semBeneficios.length > 0 ? (
        <li>
          Benefícios da empresa fora de {listaDeMeses(semBeneficios)}: reabra{" "}
          {varias ? "as folhas e feche" : "a folha e feche"} de novo para
          incluir.
        </li>
      ) : null}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Gráfico por mês

const TOM: Readonly<Record<ParteDoCustoApi["id"], TomDaParte>> = {
  salarios: "0",
  beneficios: "1",
  encargos: "2",
  juntas: "outros",
};

interface ColunaDoMes {
  readonly mes: number;
  readonly valor: number | null;
  /** Por que não há valor. */
  readonly motivo: string | null;
  readonly partes: readonly {
    readonly tom: TomDaParte;
    readonly valor: number;
  }[];
  /** As linhas do painel do mês. */
  readonly linhas: readonly {
    readonly rotulo: string;
    readonly texto: string;
    readonly tom?: TomDaParte;
  }[];
}

/**
 * Uma coluna por mês do período, em partes empilhadas, com o eixo em reais.
 * O valor de cada mês está no nome do botão e no painel; a cor só reforça.
 */
function ColunasPorMes({
  ano,
  meses,
  rotulo,
  colunas,
  linhasDoPainel,
}: {
  readonly ano: number;
  readonly meses: number;
  readonly rotulo: string;
  /** Só os meses com folha fechada. */
  readonly colunas: readonly ColunaDoMes[];
  /** A altura reservada ao painel, em linhas de texto. */
  readonly linhasDoPainel: number;
}) {
  const { idPainel, aberto, largura, areaRef, aoSair, propsDoMes } =
    usePainelDoMes(meses);
  const topo = topoEmReais(Math.max(0, ...colunas.map((c) => c.valor ?? 0)));
  const doMes = (i: number) => colunas.find((c) => c.mes === i);
  const lado = aberto === null ? null : posicaoDoPainel(aberto, meses, largura);
  const mesAberto = aberto === null ? undefined : doMes(aberto);
  return (
    <div className="dashboard__custo-grafico" onMouseLeave={aoSair}>
      <div ref={areaRef} className="dashboard__custo-area">
        <ol className="dashboard__custo-eixo" aria-hidden="true">
          {[topo, topo / 2, 0].map((v) => (
            <li key={v}>{emReaisCurto(v)}</li>
          ))}
        </ol>
        <div
          className="dashboard__colunas dashboard__custo-colunas"
          role="group"
          aria-label={rotulo}
        >
          {Array.from({ length: meses }, (_, i) => {
            const c = doMes(i);
            return (
              <button key={i} {...propsDoMes(i)}>
                <span className="dashboard__custo-trilho" aria-hidden="true">
                  {c && c.valor !== null ? (
                    <span
                      className="dashboard__custo-pilha"
                      style={{ height: `${String((c.valor / topo) * 100)}%` }}
                    >
                      {c.partes.map((p) => (
                        <span
                          key={p.tom}
                          className={`dashboard__custo-parte dashboard__amostra--${p.tom}`}
                          style={{ flexGrow: Math.max(0, p.valor) }}
                        />
                      ))}
                    </span>
                  ) : c ? (
                    <span className="dashboard__custo-sem">—</span>
                  ) : null}
                </span>
                <span className="dashboard__mes" aria-hidden="true">
                  {mesAbreviado(i)}
                </span>
                <span className="dashboard__so-leitor">
                  {`${nomeDoMes(i)} de ${String(ano)}: ${
                    !c
                      ? "folha não fechada"
                      : c.valor === null
                        ? (c.motivo ?? "sem dado")
                        : emReais(c.valor)
                  }`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div
        className="dashboard__vaga-do-painel"
        style={{ ["--linhas-do-painel" as string]: String(linhasDoPainel) }}
      >
        {aberto !== null && lado ? (
          <div
            id={idPainel}
            role="tooltip"
            className={`dashboard__dica-mes dashboard__dica-mes--${lado.lado}`}
            style={{
              ["--coluna" as string]: String(aberto),
              ["--colunas" as string]: String(meses),
              ["--espaco" as string]: String(lado.espaco),
            }}
          >
            <p className="dashboard__dica-mes-titulo">
              {nomeDoMes(aberto)} de {ano}
            </p>
            {mesAberto && mesAberto.valor !== null ? (
              <dl className="dashboard__dica-mes-lista">
                {mesAberto.linhas.map((l) => (
                  <div key={l.rotulo}>
                    <dt>
                      {l.tom ? (
                        <span
                          className={`dashboard__amostra dashboard__amostra--${l.tom}`}
                          aria-hidden="true"
                        />
                      ) : null}
                      {l.rotulo}
                    </dt>
                    <dd>{l.texto}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="dashboard__custo-motivo">
                {mesAberto
                  ? `${frase(mesAberto.motivo ?? "sem dado")}.`
                  : "A folha deste mês não está fechada."}
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Blocos

export function CustoDePessoas({
  custo,
  ano,
  meses,
  titulo,
  subtitulo,
  largo = false,
  comNumeros = false,
}: {
  readonly custo: CustoDaFolhaApi;
  readonly ano: number;
  /** Meses do período (o gráfico vai até o mês de hoje, no ano corrente). */
  readonly meses: number;
  readonly titulo: string;
  readonly subtitulo: string;
  readonly largo?: boolean;
  /** Os números do último mês em cima (onde a aba não os traz no resumo). */
  readonly comNumeros?: boolean;
}) {
  const m = ultimoMes(custo);
  if (!m) {
    return (
      <AguardandoFolha
        comAtalho
        ano={ano}
        titulo={titulo}
        subtitulo={subtitulo}
        largo={largo}
        texto="Feche a folha do mês e o custo aparece aqui: salários, benefícios e custo por pessoa, mês a mês."
      />
    );
  }
  const nota = m.total.motivo ?? minusculo(m.mes);
  /** A legenda: cada parte que aparece em algum mês, uma vez. */
  const legenda = [
    ...new Map(
      custo.meses.flatMap((x) =>
        x.partes.map((p) => [
          TOM[p.id],
          p.id === "juntas" ? "Partes de poucas pessoas" : p.rotulo,
        ]),
      ) as [TomDaParte, string][],
    ),
  ];
  return (
    <Bloco
      titulo={titulo}
      subtitulo={subtitulo}
      largo={largo}
      regra={REGRA_DO_CUSTO}
    >
      {comNumeros ? (
        <Numeros
          itens={[
            {
              rotulo: "Custo do mês",
              nota,
              valor: m.total.valor === null ? "—" : emReais(m.total.valor),
            },
            {
              rotulo: "Custo por pessoa",
              nota,
              valor:
                m.porPessoa.valor === null ? "—" : emReais(m.porPessoa.valor),
            },
            {
              rotulo: "Pessoas na folha",
              nota,
              valor: m.total.valor === null ? "—" : pessoas(m.pessoas),
            },
          ]}
        />
      ) : null}
      {legenda.length > 0 ? (
        <ul className="dashboard__legenda-partes dashboard__custo-legenda">
          {legenda.map(([tom, nome]) => (
            <li key={tom} className="dashboard__legenda-parte">
              <span
                className={`dashboard__amostra dashboard__amostra--${tom}`}
                aria-hidden="true"
              />
              <span className="dashboard__legenda-rotulo">{nome}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <ColunasPorMes
        ano={ano}
        meses={meses}
        rotulo={`Custo de pessoas em ${String(ano)}, por mês`}
        linhasDoPainel={7}
        colunas={custo.meses.map((x) => ({
          mes: x.mes,
          valor: x.total.valor,
          motivo: x.total.motivo,
          partes: x.partes.map((p) => ({ tom: TOM[p.id], valor: p.valor })),
          linhas: [
            ...x.partes.map((p) => ({
              rotulo: p.rotulo,
              texto: emReais(p.valor),
              tom: TOM[p.id],
            })),
            { rotulo: "Total", texto: emReais(x.total.valor ?? 0) },
            { rotulo: "Por pessoa", texto: emReais(x.porPessoa.valor ?? 0) },
            { rotulo: "Na folha", texto: pessoas(x.pessoas) },
          ],
        }))}
      />
      <Avisos custo={custo} />
    </Bloco>
  );
}

/** Folha de 1 ou 2 pessoas: o bloco diz por que não há número. */
function MesPequeno({ mes }: { readonly mes: number }): ReactNode {
  return (
    <Vazio titulo="Sem valores neste mês">
      A folha de {minusculo(mes)} tem menos de 3 pessoas: os valores ficam
      escondidos para não expor salários.
    </Vazio>
  );
}

interface PropsDoBloco {
  readonly custo: CustoDaFolhaApi;
  readonly ano: number;
}

export function ParaOndeVai({ custo, ano }: PropsDoBloco) {
  const m = ultimoMes(custo);
  if (!m) {
    return (
      <AguardandoFolha
        ano={ano}
        titulo="Para onde vai"
        subtitulo="Composição do custo no último mês fechado"
        texto="A divisão entre salários, benefícios e encargos vem da folha fechada."
      />
    );
  }
  return (
    <Bloco
      titulo="Para onde vai"
      subtitulo={`Composição do custo em ${minusculo(m.mes)}`}
      regra={
        <p>
          As partes do custo do último mês com folha fechada. Uma parte de 1 ou
          2 pessoas vai somada a outra, para não expor salários.
        </p>
      }
    >
      {m.partes.length === 0 ? (
        <MesPequeno mes={m.mes} />
      ) : (
        <PartesEmBarra
          unidade={emReais}
          partes={m.partes.map((p) => ({
            rotulo: p.rotulo,
            valor: p.valor,
            texto: emReais(p.valor),
            percentual: p.percentual,
            tom: TOM[p.id],
          }))}
        />
      )}
    </Bloco>
  );
}

export function CustoPorDepartamento({ custo, ano }: PropsDoBloco) {
  const m = ultimoMes(custo);
  const d = custo.porDepartamento;
  if (!m || !d) {
    return (
      <AguardandoFolha
        ano={ano}
        titulo="Custo por departamento"
        subtitulo="O custo do mês em cada departamento"
        texto="O custo de cada departamento vem da folha fechada."
      />
    );
  }
  const linha = (x: CustoDoDepartamentoApi, rotulo = x.rotulo) => ({
    rotulo,
    valor: Math.max(0, x.valor),
    texto: `${emReais(x.valor)} · ${String(x.percentual)}%`,
    detalhe: `${pessoas(x.pessoas)} · ${emReais(x.porPessoa)} por pessoa`,
  });
  const linhas = [
    ...d.itens.map((x) => linha(x)),
    ...(d.agrupados ? [linha(d.agrupados, "Grupos com menos de 3")] : []),
  ];
  return (
    <Bloco
      titulo="Custo por departamento"
      subtitulo={`O custo de ${minusculo(m.mes)} em cada departamento`}
      regra={
        <p>
          O custo da folha fechada de cada pessoa, no departamento dela na
          folha. Departamentos com menos de 3 pessoas ficam juntos.
        </p>
      }
    >
      {linhas.length === 0 ? (
        <MesPequeno mes={m.mes} />
      ) : (
        <Barras variante="pilha" linhas={linhas} />
      )}
    </Bloco>
  );
}

export function HorasExtrasDoAno({
  custo,
  ano,
  meses,
}: PropsDoBloco & { readonly meses: number }) {
  if (custo.meses.length === 0) {
    return (
      <AguardandoFolha
        ano={ano}
        titulo="Horas extras"
        subtitulo="Valor pago em horas extras a cada mês"
        texto="As horas extras de cada mês vêm da folha fechada."
      />
    );
  }
  const nenhuma = custo.meses.every((m) => m.horasExtras.valor === 0);
  return (
    <Bloco
      titulo="Horas extras"
      subtitulo={`Valor pago nas folhas fechadas de ${String(ano)}`}
      regra={
        <p>
          O que foi lançado como hora extra em cada folha fechada. Já está
          dentro dos salários no custo de pessoas. Mês em que só 1 ou 2 pessoas
          receberam não mostra o valor.
        </p>
      }
    >
      {nenhuma ? (
        <Vazio titulo="Nenhuma hora extra nas folhas fechadas">
          Quando uma folha fechada tiver horas extras, o valor do mês aparece
          aqui.
        </Vazio>
      ) : (
        <ColunasPorMes
          ano={ano}
          meses={meses}
          rotulo={`Horas extras em ${String(ano)}, por mês`}
          linhasDoPainel={2}
          colunas={custo.meses.map((m) => ({
            mes: m.mes,
            valor: m.horasExtras.valor,
            motivo: m.horasExtras.motivo,
            partes: [{ tom: "0", valor: 1 }],
            linhas: [
              {
                rotulo: "Horas extras",
                texto: emReais(m.horasExtras.valor ?? 0),
              },
            ],
          }))}
        />
      )}
    </Bloco>
  );
}
