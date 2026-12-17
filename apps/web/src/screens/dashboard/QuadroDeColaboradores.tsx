/**
 * T207 — Quadro de colaboradores (Visão Geral).
 *
 * Entradas e saídas são as movimentações efetivadas de admissão e de
 * desligamento de cada mês (as mesmas da T205), e o saldo é a diferença
 * delas. "Ativos no fim" e "Turnover" ainda não têm fonte nem regra
 * aprovada: aparecem como "—" (lidos como "indisponível"), nunca como zero,
 * no gráfico, na tabela e no CSV.
 *
 * Gráfico e tabela mostram os mesmos números; o menu de reticências troca a
 * vista, baixa o CSV e abre a impressão só deste quadro (salvar como PDF).
 */
import { formatarDecimal } from "../../format/moeda";
import { useRef, type ReactNode } from "react";
import {
  InfoComoCalculamos,
  type VistaDoBloco,
} from "./componentesDoDashboard";
import {
  mesAbreviado,
  nomeDoMes,
  type PeriodoDoDashboard,
} from "./dashboardDados";
import {
  baixarArquivo,
  imprimirSomente,
  montarCsv,
  nomeDoArquivo,
} from "./exportacao";
import { GraficoMensal } from "./GraficoMensal";
import {
  MENSAGEM_EXPORTACAO_NAO_REGISTRADA,
  registrarExportacao,
} from "../../api/exportacoesClient";
import { MenuDeAcoes, type AcaoDoMenu } from "./MenuDeAcoes";

export const TITULO_DO_QUADRO = "Quadro de colaboradores";
export const SUBTITULO_DO_QUADRO =
  "Pessoas ativas no fim de cada mês e quem entrou e saiu";
/** As colunas do quadro, na tabela e no CSV. */
export const COLUNAS_DO_QUADRO = [
  "Mês",
  "Ativos no fim",
  "Entradas",
  "Saídas",
  "Turnover",
] as const;

export interface DadosDoQuadro {
  /** Entradas (admissões efetivadas) por mês, do primeiro ao último. */
  readonly entradas: readonly number[];
  /** Saídas (desligamentos efetivados) por mês. */
  readonly saidas: readonly number[];
}

/**
 * T247 (AJ-22) — o histórico do ano (indicadores do servidor): pessoas
 * ativas no fim de cada mês e o turnover do mês. Ausente, "—".
 */
export interface HistoricoDoQuadro {
  readonly ativosNoInicio: number;
  readonly ativosNoFim: readonly number[];
  /** Turnover do mês (%); `null` = sem pessoas ativas no mês. */
  readonly turnover: readonly (number | null)[];
  /** Variação (%) dos ativos desde 1º de janeiro; `null` sem base. */
  readonly crescimento: number | null;
}

const umaCasa = (v: number) => formatarDecimal(v, 1);

/** As linhas do quadro: o mesmo conteúdo da tabela e do CSV. */
export function linhasDoQuadro(
  periodo: PeriodoDoDashboard,
  dados: DadosDoQuadro,
  historico: HistoricoDoQuadro | null = null,
) {
  return Array.from({ length: periodo.meses }, (_, i) => ({
    mes: i,
    ativosNoFim: historico ? (historico.ativosNoFim[i] ?? null) : null,
    entradas: dados.entradas[i] ?? 0,
    saidas: dados.saidas[i] ?? 0,
    turnover: historico ? (historico.turnover[i] ?? null) : null,
  }));
}

/** O CSV do quadro: um mês por linha, "—" no que não tem fonte. */
export function csvDoQuadro(
  periodo: PeriodoDoDashboard,
  dados: DadosDoQuadro,
  historico: HistoricoDoQuadro | null = null,
): string {
  return montarCsv(
    COLUNAS_DO_QUADRO,
    linhasDoQuadro(periodo, dados, historico).map((l) => [
      `${nomeDoMes(l.mes)} de ${String(periodo.ano)}`,
      l.ativosNoFim,
      l.entradas,
      l.saidas,
      l.turnover,
    ]),
  );
}

function sinal(n: number): string {
  if (n > 0) return `+${String(n)}`;
  if (n < 0) return `−${String(Math.abs(n))}`;
  return "0";
}

const soma = (valores: readonly number[]) => valores.reduce((a, b) => a + b, 0);
const totalDe = soma;

/** Célula sem fonte: "—" à vista, "indisponível" para o leitor de tela. */
export function CelulaIndisponivel() {
  return (
    <td className="dashboard__celula-indisponivel">
      <span aria-hidden="true">—</span>
      <span className="dashboard__so-leitor">indisponível</span>
    </td>
  );
}

export interface QuadroDeColaboradoresProps {
  readonly idTitulo: string;
  readonly empresa: string;
  readonly periodo: PeriodoDoDashboard;
  /** "em 2026, até hoje" / "em 2025". */
  readonly quando: string;
  /** Pessoas ativas hoje (contadores), ou `null` se não lidas. */
  readonly ativosHoje: number | null;
  /** Os números do ano exibido, ou `null` (carregando, falha ou teto). */
  readonly dados: DadosDoQuadro | null;
  /** O que mostrar sem números: carregando, falha ou teto. */
  readonly semDados: ReactNode;
  readonly vista: VistaDoBloco;
  readonly onTrocarVista: (vista: VistaDoBloco) => void;
  /** Um anúncio no status da tela (sem mexer na hora da leitura). */
  readonly onAnunciar: (texto: string) => void;
  /** T247 (AJ-22) — ativos no fim e turnover de cada mês. */
  readonly historico?: HistoricoDoQuadro | null;
}

export function QuadroDeColaboradores({
  idTitulo,
  empresa,
  periodo,
  quando,
  ativosHoje,
  dados,
  semDados,
  vista,
  onTrocarVista,
  onAnunciar,
  historico = null,
}: QuadroDeColaboradoresProps) {
  const blocoRef = useRef<HTMLElement | null>(null);

  const acoes: AcaoDoMenu[] = dados
    ? [
        vista === "grafico"
          ? {
              id: "vista",
              rotulo: "Ver como tabela",
              descricao: "Mês a mês, em linhas e colunas",
              aoEscolher: () => {
                onTrocarVista("tabela");
                onAnunciar("Quadro de colaboradores em tabela.");
              },
            }
          : {
              id: "vista",
              rotulo: "Ver como gráfico",
              descricao: "Barras de entradas e saídas por mês",
              aoEscolher: () => {
                onTrocarVista("grafico");
                onAnunciar("Quadro de colaboradores em gráfico.");
              },
            },
        {
          id: "csv",
          rotulo: "Baixar CSV",
          descricao: "Planilha com os números do quadro",
          aoEscolher: () => {
            void (async () => {
              // T242 (R-227): registrado na trilha antes de o arquivo sair.
              try {
                await registrarExportacao("quadro_de_colaboradores");
              } catch {
                onAnunciar(MENSAGEM_EXPORTACAO_NAO_REGISTRADA);
                return;
              }
              const nome = nomeDoArquivo(
                [TITULO_DO_QUADRO, empresa, periodo.ano],
                "csv",
              );
              baixarArquivo(csvDoQuadro(periodo, dados, historico), nome);
              onAnunciar(`Arquivo ${nome} baixado.`);
            })();
          },
        },
        {
          id: "pdf",
          rotulo: "Exportar PDF",
          descricao:
            "Abre a impressão do navegador; no destino, escolha Salvar como PDF",
          aoEscolher: () => {
            void (async () => {
              try {
                await registrarExportacao("quadro_de_colaboradores");
              } catch {
                onAnunciar(MENSAGEM_EXPORTACAO_NAO_REGISTRADA);
                return;
              }
              onAnunciar(
                "Impressão aberta só com o Quadro de colaboradores. No destino, escolha Salvar como PDF.",
              );
              // Depois do desenho: o menu já fechou e o foco já voltou.
              window.setTimeout(() => {
                if (blocoRef.current) imprimirSomente(blocoRef.current);
              }, 0);
            })();
          },
        },
      ]
    : [];

  let conteudo: ReactNode = semDados;
  if (dados) {
    const linhas = linhasDoQuadro(periodo, dados, historico);
    const celula = (v: number | null, texto: (n: number) => string) =>
      v === null ? <CelulaIndisponivel /> : <td>{texto(v)}</td>;
    const movimentos = totalDe(dados.entradas) + totalDe(dados.saidas);
    const totalEntradas = soma(linhas.map((l) => l.entradas));
    const totalSaidas = soma(linhas.map((l) => l.saidas));
    const saldo = totalEntradas - totalSaidas;
    conteudo = (
      <>
        <div className="dashboard__quadro-topo">
          <p className="dashboard__destaque">
            {ativosHoje !== null ? (
              <>
                <span className="dashboard__destaque-valor">
                  {String(ativosHoje)}
                </span>{" "}
                {ativosHoje === 1 ? "pessoa ativa hoje" : "pessoas ativas hoje"}
              </>
            ) : null}
            {historico && historico.crescimento !== null ? (
              <span className="dashboard__destaque-nota">
                <span
                  className={`dashboard__variacao dashboard__variacao--${
                    historico.crescimento > 0
                      ? "alta"
                      : historico.crescimento < 0
                        ? "baixa"
                        : "neutra"
                  }`}
                >
                  {historico.crescimento > 0
                    ? "+"
                    : historico.crescimento < 0
                      ? "−"
                      : ""}
                  {umaCasa(Math.abs(historico.crescimento))}%
                </span>{" "}
                eram {String(historico.ativosNoInicio)} em{" "}
                {nomeDoMes(0).slice(0, 3)}/{String(periodo.ano)}
              </span>
            ) : null}
          </p>
          <div className="dashboard__totais-bloco">
            <p className="dashboard__totais-periodo">
              {String(periodo.ano)} · {mesAbreviado(0).toLowerCase()} a{" "}
              {mesAbreviado(periodo.meses - 1).toLowerCase()}
              {periodo.ateHoje ? " (até hoje)" : ""}
            </p>
            <ul className="dashboard__totais">
              <li className="dashboard__total">
                <span
                  className="dashboard__marca dashboard__marca--admissao"
                  aria-hidden="true"
                />
                <span className="dashboard__total-rotulo">Entradas</span>
                <span className="dashboard__total-valor">
                  {String(totalEntradas)}
                </span>
              </li>
              <li className="dashboard__total">
                <span
                  className="dashboard__marca dashboard__marca--desligamento"
                  aria-hidden="true"
                />
                <span className="dashboard__total-rotulo">Saídas</span>
                <span className="dashboard__total-valor">
                  {String(totalSaidas)}
                </span>
              </li>
              <li className="dashboard__total">
                <span className="dashboard__total-rotulo">Saldo</span>
                <span
                  className={`dashboard__total-valor dashboard__saldo dashboard__saldo--${
                    saldo > 0 ? "alta" : saldo < 0 ? "baixa" : "neutra"
                  }`}
                >
                  {sinal(saldo)}
                  {saldo !== 0 ? (
                    <span className="dashboard__saldo-seta" aria-hidden="true">
                      {saldo > 0 ? "↑" : "↓"}
                    </span>
                  ) : null}
                </span>
              </li>
            </ul>
            {movimentos > 0 ? (
              <>
                <div className="dashboard__proporcao" aria-hidden="true">
                  <span
                    className="dashboard__proporcao-parte dashboard__proporcao-parte--admissao"
                    style={{ flexGrow: totalEntradas }}
                  />
                  <span
                    className="dashboard__proporcao-parte dashboard__proporcao-parte--desligamento"
                    style={{ flexGrow: totalSaidas }}
                  />
                </div>
                <p className="dashboard__nota">
                  {String(
                    Math.round((totalDe(dados.entradas) / movimentos) * 100),
                  )}
                  % das movimentações foram entradas
                </p>
              </>
            ) : null}
          </div>
        </div>
        {vista === "tabela" ? (
          <div className="dashboard__quadro">
            <table className="dashboard__tabela dashboard__tabela--quadro">
              <caption>Quadro de colaboradores por mês, {quando}</caption>
              <thead>
                <tr>
                  {COLUNAS_DO_QUADRO.map((c) => (
                    <th key={c} scope="col">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.mes}>
                    <th scope="row">{nomeDoMes(l.mes)}</th>
                    {celula(l.ativosNoFim, String)}
                    <td>{l.entradas}</td>
                    <td>{l.saidas}</td>
                    {celula(l.turnover, (v) => `${umaCasa(v)}%`)}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  {historico ? (
                    <td>{historico.ativosNoFim.at(-1) ?? "—"}</td>
                  ) : (
                    <CelulaIndisponivel />
                  )}
                  <td>{totalEntradas}</td>
                  <td>{totalSaidas}</td>
                  <CelulaIndisponivel />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : totalEntradas + totalSaidas === 0 && !historico ? (
          <p className="dashboard__vazio">
            Nenhuma entrada ou saída efetivada {quando}.
          </p>
        ) : (
          <GraficoMensal
            ano={periodo.ano}
            meses={periodo.meses}
            tipos={["admissao", "desligamento"]}
            porTipo={{
              admissao: dados.entradas,
              desligamento: dados.saidas,
              transferencia_organizacional: [],
              mudanca_cargo: [],
            }}
            rotulos={{ admissao: "Entradas", desligamento: "Saídas" }}
            rotuloDoSaldo="Saldo"
            indisponiveis={historico ? [] : ["Ativos no fim", "Turnover"]}
            divergente
            ativos={historico ? historico.ativosNoFim : null}
            extras={
              historico
                ? [
                    {
                      rotulo: "Ativos no fim do mês",
                      valores: linhas.map((l) =>
                        l.ativosNoFim === null ? null : String(l.ativosNoFim),
                      ),
                    },
                    {
                      rotulo: "Turnover do mês",
                      valores: linhas.map((l) =>
                        l.turnover === null ? null : `${umaCasa(l.turnover)}%`,
                      ),
                    },
                  ]
                : []
            }
            rotulo="Entradas e saídas por mês — use as setas para percorrer os meses"
          />
        )}
      </>
    );
  }

  return (
    <section
      ref={blocoRef}
      className="dashboard__bloco dashboard__bloco--quadro"
      aria-labelledby={idTitulo}
    >
      {dados ? (
        <p className="dashboard__so-impressao">
          {empresa} · {TITULO_DO_QUADRO} ·{" "}
          {periodo.meses > 1
            ? `${nomeDoMes(0)} a ${nomeDoMes(periodo.meses - 1)}`
            : nomeDoMes(0)}{" "}
          de {String(periodo.ano)}
        </p>
      ) : null}
      <div className="dashboard__bloco-cabeca">
        <div className="dashboard__bloco-topo">
          <div className="dashboard__titulo-com-info">
            <h2 id={idTitulo} tabIndex={-1} className="dashboard__subtitulo">
              {TITULO_DO_QUADRO}
            </h2>
            <InfoComoCalculamos assunto="quadro de colaboradores">
              <p>
                <strong>Entradas</strong>: admissões efetivadas com vigência no
                mês (no ano corrente, até hoje). <strong>Saídas</strong>:
                desligamentos efetivados, pela mesma regra.{" "}
                <strong>Saldo</strong>: entradas menos saídas. A contagem é em
                vínculos: uma pessoa readmitida conta de novo.
              </p>
              <p>
                Programadas, solicitadas, canceladas e retificadas não contam; a
                retificação conta pela movimentação nova, quando efetivada. Cada
                tipo é lido até 2.000 movimentações no ano; acima disso, o total
                não é exibido.
              </p>
              <p>
                <strong>Ativos no fim</strong>: admitidas até o fim do mês e sem
                desligamento até ele; férias e afastados contam.{" "}
                <strong>Turnover do mês</strong>: saídas ÷ média das pessoas
                ativas no início e no fim do mês.
              </p>
            </InfoComoCalculamos>
          </div>
          <p className="dashboard__explicacao">{SUBTITULO_DO_QUADRO}</p>
        </div>
        {dados ? (
          <MenuDeAcoes assunto={TITULO_DO_QUADRO} acoes={acoes} />
        ) : null}
      </div>
      {conteudo}
      {historico ? null : (
        <p className="dashboard__nota dashboard__nota--discreta">
          Ativos no fim e turnover aparecem como “—” enquanto os indicadores do
          ano não são lidos. Entradas e saídas são movimentações efetivadas,
          contadas em vínculos.
        </p>
      )}
    </section>
  );
}
