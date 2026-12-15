/**
 * T258 — a lista do ano da Folha (paridade P-01 a P-07, P-09): anos com
 * folha, três números (folha do mês, fechado no ano e média), filtros, os 12
 * meses de dezembro a janeiro, e por mês: ver, criar (pela base, quando há
 * uma folha anterior), exportar e excluir (só a não fechada). O prazo legal
 * do pagamento (5º dia útil do mês seguinte, CLT, art. 459) vira alerta.
 */
import { useCallback, useEffect, useState } from "react";
import type {
  ClienteDaFolha,
  ConfiguracaoDaFolha,
  FolhaDaCompetencia,
  MesDoAno,
} from "../../api/folhaClient";
import { Button, Modal, StatusBadge } from "../../components";
import {
  formatarCompetenciaPorExtenso,
  formatarDiaCivil,
} from "../../format/data";
import { formatarCentavos } from "../../format/moeda";
import { plural } from "../../format/plural";
import {
  IconeAviso,
  IconeConfiguracoes,
  IconeFolha,
  IconeInformacao,
  IconePlanilha,
  IconeRemover,
} from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import {
  exportarPlanilhaDaFolha,
  exportarPlanilhaDoAno,
} from "./comunsDaFolha";
import {
  FOLHA_TITULO_ID,
  RESPONSAVEL_DA_FOLHA,
  SITUACAO_DA_FOLHA,
  mensagemDoErro,
} from "./textosDaFolha";

type Filtro = "todas" | "fechadas" | "em_aberto" | "nao_criadas";

const FILTROS: readonly { valor: Filtro; rotulo: string }[] = [
  { valor: "todas", rotulo: "Todas" },
  { valor: "fechadas", rotulo: "Fechadas" },
  { valor: "em_aberto", rotulo: "Em aberto" },
  { valor: "nao_criadas", rotulo: "Não criadas" },
];

function noFiltro(m: MesDoAno, f: Filtro): boolean {
  if (f === "fechadas") return m.situacao === "fechada";
  if (f === "em_aberto")
    return m.situacao === "aberta" || m.situacao === "em_conferencia";
  if (f === "nao_criadas") return m.folhaId === null;
  return true;
}

export function proximaCompetencia(c: string): string {
  const [a = 0, m = 1] = c.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

export function competenciaAnterior(c: string): string {
  const [a = 0, m = 1] = c.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

const nomeDoMes = (c: string) => {
  const t = formatarCompetenciaPorExtenso(c);
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Variação em % (uma casa), ou `null` sem base. */
function variacao(atual: number, base: number): number | null {
  if (base === 0) return null;
  return Math.round(((atual - base) / Math.abs(base)) * 1000) / 10;
}

function textoDaVariacao(v: number, referencia: string): string {
  if (v === 0) return `Igual a ${referencia}`;
  const n = Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return `${n}% ${v > 0 ? "acima" : "abaixo"} de ${referencia}`;
}

export function AnoDaFolhaTela({
  cliente,
  ano,
  hoje,
  onAno,
  onAbrir,
  onConfigurar,
  onPrimeiraFolha,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly ano: number;
  readonly hoje: string;
  readonly onAno: (ano: number) => void;
  readonly onAbrir: (folhaId: string) => void;
  readonly onConfigurar: () => void;
  readonly onPrimeiraFolha: () => void;
  readonly onAviso: (titulo: string, tom?: "sucesso" | "erro") => void;
}) {
  const [meses, setMeses] = useState<readonly MesDoAno[] | null>(null);
  const [config, setConfig] = useState<ConfiguracaoDaFolha | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [excluindo, setExcluindo] = useState<MesDoAno | null>(null);

  const carregar = useCallback(async () => {
    setFalhou(null);
    try {
      const [m, c] = await Promise.all([
        cliente.ano(ano),
        cliente.configuracao(),
      ]);
      setMeses(m);
      setConfig(c);
    } catch (e) {
      setFalhou(mensagemDoErro(e, "Não foi possível carregar a folha."));
    }
  }, [cliente, ano]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const limite = proximaCompetencia(hoje);
  const editar = config?.permissoes.editar ?? false;
  const semNenhumaFolha = config !== null && config.anosComFolha.length === 0;
  const anos = [
    ...new Set([
      ...(config?.anosComFolha ?? []),
      Number(hoje.slice(0, 4)),
      ano,
    ]),
  ].sort((a, b) => b - a);

  async function criar(m: MesDoAno) {
    if (ocupado) return;
    if (semNenhumaFolha) {
      onPrimeiraFolha();
      return;
    }
    setOcupado(m.competencia);
    try {
      const r = await cliente.abrir(m.competencia, m.baseFolhaId ?? undefined);
      if (r.criada) {
        const base = meses?.find((x) => x.folhaId === m.baseFolhaId);
        onAviso(
          base
            ? `Folha de ${formatarCompetenciaPorExtenso(m.competencia)} criada a partir de ${formatarCompetenciaPorExtenso(base.competencia)}`
            : `Folha de ${formatarCompetenciaPorExtenso(m.competencia)} criada`,
        );
      }
      onAbrir(r.folhaId);
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível criar a folha."), "erro");
      setOcupado(null);
    }
  }

  async function exportarMes(m: MesDoAno) {
    if (!m.folhaId || ocupado) return;
    setOcupado(m.competencia);
    try {
      const folha = await cliente.folha(m.folhaId);
      const erro = await exportarPlanilhaDaFolha(folha);
      if (erro) onAviso(erro, "erro");
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível exportar."), "erro");
    } finally {
      setOcupado(null);
    }
  }

  async function exportarAno() {
    if (!meses || ocupado) return;
    setOcupado("ano");
    try {
      const folhas: FolhaDaCompetencia[] = [];
      for (const m of meses) {
        if (m.folhaId) folhas.push(await cliente.folha(m.folhaId));
      }
      const erro = await exportarPlanilhaDoAno(ano, folhas);
      if (erro) onAviso(erro, "erro");
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível exportar o ano."), "erro");
    } finally {
      setOcupado(null);
    }
  }

  async function excluir(m: MesDoAno) {
    if (!m.folhaId) return;
    setOcupado(m.competencia);
    try {
      const folha = await cliente.folha(m.folhaId);
      await cliente.excluir(m.folhaId, folha.versao);
      onAviso(
        `Folha de ${formatarCompetenciaPorExtenso(m.competencia)} excluída`,
      );
      setExcluindo(null);
      await carregar();
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível excluir a folha."), "erro");
    } finally {
      setOcupado(null);
    }
  }

  // ---- os números do ano
  const criadas = (meses ?? []).filter((m) => m.folhaId !== null);
  const fechadas = criadas.filter((m) => m.situacao === "fechada");
  const fechadoNoAno = fechadas.reduce(
    (s, m) => s + (m.totais?.liquido ?? 0),
    0,
  );
  const media =
    fechadas.length > 0 ? Math.round(fechadoNoAno / fechadas.length) : null;
  const competenciaDoCartao =
    ano === Number(hoje.slice(0, 4))
      ? hoje
      : (criadas.at(-1)?.competencia ?? `${ano}-12`);
  const doMes = meses?.find((m) => m.competencia === competenciaDoCartao);
  const anteriorDoMes = meses?.find(
    (m) => m.competencia === competenciaAnterior(competenciaDoCartao),
  );
  const variacaoDoMes =
    doMes?.totais && anteriorDoMes?.totais
      ? variacao(doMes.totais.liquido, anteriorDoMes.totais.liquido)
      : null;
  const variacaoDaMedia =
    doMes?.totais && media !== null
      ? variacao(doMes.totais.liquido, media)
      : null;

  const contagem = (f: Filtro) =>
    (meses ?? []).filter((m) => noFiltro(m, f)).length;
  const visiveis = (meses ?? [])
    .filter((m) => noFiltro(m, filtro))
    .slice()
    .reverse();

  return (
    <div className="folha">
      <header className="folha__cabecalho">
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Folha de Pagamento
          </h1>
          <p className="folha__subtitulo">
            Prepare e confira a folha de cada mês com os salários do cadastro,
            os valores de Benefícios e os lançamentos da equipe.
          </p>
        </div>
        <div className="folha__acoes">
          <Button
            variant="secondary"
            onClick={() => void exportarAno()}
            disabled={criadas.length === 0 || ocupado !== null}
            aria-busy={ocupado === "ano" || undefined}
          >
            <IconePlanilha tamanho={16} />
            Exportar o ano
          </Button>
          {editar ? (
            <Button variant="secondary" onClick={onConfigurar}>
              <IconeConfiguracoes tamanho={16} />
              Configurar
            </Button>
          ) : null}
        </div>
      </header>

      <p className="folha__nota">
        <IconeInformacao tamanho={16} />
        <span>
          Os valores daqui servem para preparar e conferir a folha. O Evolli
          calcula INSS e IRRF só para conferência: o valor oficial é o da
          contabilidade. Não calcula FGTS, não gera a folha oficial e não envia
          nada ao governo, ao banco ou às pessoas.
        </span>
      </p>

      <div className="folha__pilulas" role="group" aria-label="Ano">
        {anos
          .filter((a) => a <= Number(limite.slice(0, 4)))
          .map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={a === ano}
              onClick={() => onAno(a)}
            >
              {a}
            </button>
          ))}
      </div>

      {falhou ? (
        <div className="folha__erro" role="alert">
          <span>{falhou}</span>
          <Button variant="secondary" onClick={() => void carregar()}>
            Tentar novamente
          </Button>
        </div>
      ) : !meses || !config ? (
        <Esqueleto rotulo="Carregando as competências…" linhas={6} />
      ) : semNenhumaFolha ? (
        <div className="folha__vazio">
          <strong>Nenhuma folha criada ainda</strong>
          <ol className="folha__passos">
            <li>Diga quem faz a folha e os dias de fechamento e pagamento.</li>
            <li>Confira quem entra e o total dos salários do cadastro.</li>
            <li>
              Crie a folha; os meses seguintes partem da anterior, com um
              clique.
            </li>
          </ol>
          {editar ? (
            <Button onClick={onPrimeiraFolha}>
              <IconeFolha tamanho={16} />
              Criar a primeira folha
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          {config.responsavel ? (
            <p className="folha__suave">
              {`Quem faz a folha: ${RESPONSAVEL_DA_FOLHA[config.responsavel].rotulo}${config.responsavelNome ? ` (${config.responsavelNome})` : ""}.`}
            </p>
          ) : null}

          <section className="folha__cartoes" aria-label={`Números de ${ano}`}>
            <article className="folha__cartao">
              <h2>{`Folha de ${formatarCompetenciaPorExtenso(competenciaDoCartao)}`}</h2>
              {doMes?.situacao ? (
                <StatusBadge variant={SITUACAO_DA_FOLHA[doMes.situacao].tom}>
                  {SITUACAO_DA_FOLHA[doMes.situacao].rotulo}
                </StatusBadge>
              ) : (
                <span className="folha__suave">Não criada</span>
              )}
              <strong className="folha__cartao-valor">
                {doMes?.totais ? formatarCentavos(doMes.totais.liquido) : "—"}
              </strong>
              {variacaoDoMes !== null && anteriorDoMes ? (
                <span className="folha__suave">
                  {textoDaVariacao(
                    variacaoDoMes,
                    formatarCompetenciaPorExtenso(anteriorDoMes.competencia),
                  )}
                </span>
              ) : null}
              {doMes ? (
                <span className="folha__suave">
                  {`Fecha em ${formatarDiaCivil(doMes.dataFechamento)} · paga em ${formatarDiaCivil(doMes.dataPagamento)}`}
                </span>
              ) : null}
              {doMes?.pagamentoForaDoPrazo ? (
                <span className="folha__alerta-curto">
                  <IconeAviso tamanho={14} />
                  Pagamento depois do 5º dia útil do mês seguinte
                </span>
              ) : null}
              {doMes?.folhaId ? (
                <Button
                  variant="secondary"
                  onClick={() => onAbrir(doMes.folhaId!)}
                >
                  Abrir a folha
                </Button>
              ) : doMes && editar && doMes.competencia <= limite ? (
                <Button
                  variant="secondary"
                  onClick={() => void criar(doMes)}
                  disabled={ocupado !== null}
                  aria-busy={ocupado === doMes.competencia || undefined}
                >
                  Criar a folha
                </Button>
              ) : null}
            </article>
            <article className="folha__cartao">
              <h2>Fechado no ano</h2>
              <strong className="folha__cartao-valor">
                {formatarCentavos(fechadoNoAno)}
              </strong>
              <span className="folha__suave">
                {`${plural(fechadas.length, "folha fechada", "folhas fechadas")} de ${plural(criadas.length, "criada", "criadas")}`}
              </span>
              {criadas.length > fechadas.length ? (
                <span className="folha__alerta-curto">
                  <IconeAviso tamanho={14} />
                  {plural(
                    criadas.length - fechadas.length,
                    "folha ainda em aberto",
                    "folhas ainda em aberto",
                  )}
                </span>
              ) : null}
            </article>
            <article className="folha__cartao">
              <h2>Média por mês</h2>
              <strong className="folha__cartao-valor">
                {media === null ? "—" : formatarCentavos(media)}
              </strong>
              <span className="folha__suave">
                {media === null
                  ? "Aparece com a primeira folha fechada."
                  : variacaoDaMedia !== null
                    ? `${formatarCompetenciaPorExtenso(competenciaDoCartao)}: ${textoDaVariacao(variacaoDaMedia, "a média")}`
                    : "Média das folhas fechadas."}
              </span>
            </article>
          </section>

          <div
            className="folha__pilulas"
            role="group"
            aria-label="Filtrar os meses"
          >
            {FILTROS.map((f) => (
              <button
                key={f.valor}
                type="button"
                aria-pressed={filtro === f.valor}
                onClick={() => setFiltro(f.valor)}
              >
                {`${f.rotulo} (${contagem(f.valor)})`}
              </button>
            ))}
          </div>

          <div className="folha__tabela-caixa">
            <table
              className="folha__tabela folha__tabela--ano"
              aria-label={`Competências de ${ano}`}
            >
              <thead>
                <tr>
                  <th scope="col">Competência</th>
                  <th scope="col">Situação</th>
                  <th scope="col" className="folha__valor">
                    Pessoas
                  </th>
                  <th scope="col" className="folha__valor folha__so-tela-larga">
                    Proventos
                  </th>
                  <th scope="col" className="folha__valor folha__so-tela-larga">
                    Descontos
                  </th>
                  <th scope="col" className="folha__valor">
                    Líquido
                  </th>
                  <th scope="col" className="folha__so-tela-larga">
                    Fecha em
                  </th>
                  <th scope="col">Paga em</th>
                  <th scope="col">
                    <span className="folha__suave">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visiveis.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="folha__suave">
                      Nenhum mês neste filtro.
                    </td>
                  </tr>
                ) : null}
                {visiveis.map((m) => {
                  const mes = formatarCompetenciaPorExtenso(m.competencia);
                  const futura = m.competencia > limite;
                  const base = meses.find((x) => x.folhaId === m.baseFolhaId);
                  return (
                    <tr
                      key={m.competencia}
                      className={
                        m.folhaId ? "folha__linha-clicavel" : undefined
                      }
                      onClick={(e) => {
                        if (!m.folhaId) return;
                        if ((e.target as HTMLElement).closest("button")) return;
                        onAbrir(m.folhaId);
                      }}
                    >
                      <th scope="row" style={{ fontWeight: 500 }}>
                        {m.folhaId ? (
                          <button
                            type="button"
                            className="folha__link"
                            onClick={() => onAbrir(m.folhaId!)}
                          >
                            {nomeDoMes(m.competencia)}
                          </button>
                        ) : (
                          nomeDoMes(m.competencia)
                        )}
                      </th>
                      <td>
                        {m.situacao ? (
                          <StatusBadge
                            variant={SITUACAO_DA_FOLHA[m.situacao].tom}
                          >
                            {SITUACAO_DA_FOLHA[m.situacao].rotulo}
                          </StatusBadge>
                        ) : (
                          <span className="folha__suave">Não criada</span>
                        )}
                      </td>
                      <td className="folha__valor">
                        {m.folhaId ? m.pessoas : "—"}
                      </td>
                      <td className="folha__valor folha__so-tela-larga">
                        {m.totais ? formatarCentavos(m.totais.proventos) : "—"}
                      </td>
                      <td className="folha__valor folha__so-tela-larga">
                        {m.totais ? formatarCentavos(m.totais.descontos) : "—"}
                      </td>
                      <td className="folha__valor">
                        {m.totais ? formatarCentavos(m.totais.liquido) : "—"}
                      </td>
                      <td className="folha__so-tela-larga">
                        {formatarDiaCivil(m.dataFechamento)}
                      </td>
                      <td>
                        {formatarDiaCivil(m.dataPagamento)}
                        {m.pagamentoForaDoPrazo ? (
                          <span className="folha__alerta-curto">
                            <IconeAviso tamanho={14} />
                            Depois do 5º dia útil
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <div className="folha__acoes-da-linha">
                          {m.folhaId ? (
                            <>
                              <Button
                                variant="secondary"
                                aria-label={`Ver a folha de ${mes}`}
                                onClick={() => onAbrir(m.folhaId!)}
                              >
                                Ver
                              </Button>
                              <Button
                                variant="subtle"
                                aria-label={`Exportar a folha de ${mes}`}
                                title="Exportar o mês"
                                disabled={ocupado !== null}
                                onClick={() => void exportarMes(m)}
                              >
                                <IconePlanilha tamanho={16} />
                              </Button>
                              {editar && m.situacao !== "fechada" ? (
                                <Button
                                  variant="subtle"
                                  aria-label={`Excluir a folha de ${mes}`}
                                  title="Excluir"
                                  disabled={ocupado !== null}
                                  onClick={() => setExcluindo(m)}
                                >
                                  <IconeRemover tamanho={16} />
                                </Button>
                              ) : null}
                            </>
                          ) : futura || !editar ? null : (
                            <Button
                              variant="secondary"
                              aria-label={
                                base
                                  ? `Criar a folha de ${mes} a partir de ${formatarCompetenciaPorExtenso(base.competencia)}`
                                  : `Criar a folha de ${mes}`
                              }
                              aria-busy={ocupado === m.competencia || undefined}
                              disabled={ocupado !== null}
                              onClick={() => void criar(m)}
                            >
                              <IconeFolha tamanho={16} />
                              Criar
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={5} className="folha__so-tela-larga">
                    Fechado no ano
                  </th>
                  <th scope="row" colSpan={2} className="folha__so-celular">
                    Fechado no ano
                  </th>
                  <td className="folha__valor">
                    {formatarCentavos(fechadoNoAno)}
                  </td>
                  <td colSpan={3} className="folha__suave">
                    {media === null
                      ? null
                      : `média de ${formatarCentavos(media)} por mês`}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      {excluindo ? (
        <Modal
          aberto
          titulo={`Excluir a folha de ${formatarCompetenciaPorExtenso(excluindo.competencia)}?`}
          descricao="A competência volta a “não criada”. Os lançamentos digitados nesta folha deixam de valer e a ação não pode ser desfeita. A exclusão fica registrada na trilha."
          onFechar={() => setExcluindo(null)}
          bloqueado={ocupado !== null}
          rodape={
            <>
              <Button
                variant="secondary"
                onClick={() => setExcluindo(null)}
                disabled={ocupado !== null}
              >
                Cancelar
              </Button>
              <Button
                aria-busy={ocupado !== null || undefined}
                disabled={ocupado !== null}
                onClick={() => void excluir(excluindo)}
              >
                Excluir a folha
              </Button>
            </>
          }
        >
          <p className="folha__suave">
            {`${plural(excluindo.pessoas, "pessoa", "pessoas")} nesta folha.`}
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
