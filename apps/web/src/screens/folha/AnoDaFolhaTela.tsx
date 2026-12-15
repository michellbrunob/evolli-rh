/**
 * T258 — a lista do ano da Folha (paridade P-01 a P-07, P-09), na hierarquia
 * da referência: sem nenhuma folha, o começo em três passos; com folhas, os
 * três cartões, o ano e os filtros, os 12 meses de dezembro a janeiro (a
 * linha abre a planilha; o menu exporta, usa como base e exclui) e o total.
 * O prazo legal do pagamento (5º dia útil do mês seguinte, CLT, art. 459)
 * vira alerta.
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
  IconeMais,
  IconePlanilha,
} from "../../ui/icones";
import { type AcaoDoMenu, MenuDeAcoes } from "../dashboard/MenuDeAcoes";
import { Esqueleto } from "../../ui/movimento";
import {
  exportarPlanilhaDaFolha,
  exportarPlanilhaDoAno,
} from "./comunsDaFolha";
import {
  CartaoDaFolhaAtual,
  CartaoDaMedia,
  CartaoDoFechado,
  ComecoDaFolha,
} from "./PartesDoAno";
import {
  FILTROS,
  type Filtro,
  folhaAtual,
  noFiltro,
  nomeDoMes,
  numerosDoAno,
  proximaCompetencia,
} from "./regrasDoAno";
import {
  FOLHA_TITULO_ID,
  SITUACAO_DA_FOLHA,
  mensagemDoErro,
} from "./textosDaFolha";

export function AnoDaFolhaTela({
  cliente,
  ano,
  hoje,
  dia,
  onAno,
  onAbrir,
  onConfigurar,
  onPrimeiraFolha,
  onAviso,
}: {
  readonly cliente: ClienteDaFolha;
  readonly ano: number;
  /** A competência (AAAA-MM) e o dia (AAAA-MM-DD) de hoje. */
  readonly hoje: string;
  readonly dia: string;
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

  async function criar(m: MesDoAno, baseId = m.baseFolhaId) {
    if (ocupado) return;
    if (semNenhumaFolha) {
      onPrimeiraFolha();
      return;
    }
    setOcupado(m.competencia);
    try {
      const r = await cliente.abrir(m.competencia, baseId ?? undefined);
      if (r.criada) {
        const base = meses?.find((x) => x.folhaId === baseId);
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

  const numeros = numerosDoAno(meses ?? []);
  const destaque = meses ? folhaAtual(meses, hoje) : null;
  const anteriorDoDestaque = destaque
    ? numeros.criadas.filter((m) => m.competencia < destaque.competencia).at(-1)
    : undefined;
  const podeCriar = (m: MesDoAno) =>
    editar && m.folhaId === null && m.competencia <= limite;

  const contagem = (f: Filtro) =>
    (meses ?? []).filter((m) => noFiltro(m, f)).length;
  const visiveis = (meses ?? [])
    .filter((m) => noFiltro(m, filtro))
    .slice()
    .reverse();

  function acoesDoMes(m: MesDoAno): AcaoDoMenu[] {
    const folhaId = m.folhaId!;
    const seguinte = meses?.find(
      (x) => x.competencia === proximaCompetencia(m.competencia),
    );
    return [
      {
        id: "abrir",
        rotulo: "Abrir a planilha",
        descricao: "Valores de cada pessoa",
        aoEscolher: () => onAbrir(folhaId),
      },
      ...(seguinte && podeCriar(seguinte)
        ? [
            {
              id: "base",
              rotulo: `Usar como base para ${formatarCompetenciaPorExtenso(seguinte.competencia).split(" ")[0]}`,
              descricao: "Copia pessoas, datas e quem faz",
              aoEscolher: () => void criar(seguinte, folhaId),
            },
          ]
        : []),
      {
        id: "exportar",
        rotulo: "Exportar o mês",
        descricao: "Planilha .xlsx",
        aoEscolher: () => void exportarMes(m),
      },
      ...(editar && m.situacao !== "fechada"
        ? [
            {
              id: "excluir",
              rotulo: "Excluir a folha",
              descricao: "O mês volta a não criada",
              aoEscolher: () => setExcluindo(m),
            },
          ]
        : []),
    ];
  }

  return (
    <div className="folha">
      <header className="folha__cabecalho">
        <div className="folha__titulos">
          <h1 id={FOLHA_TITULO_ID} className="folha__titulo" tabIndex={-1}>
            Folha de Pagamento
          </h1>
          <p className="folha__subtitulo">
            Cada mês tem a sua folha. Clique num mês para abrir a planilha; se
            ela ainda não existir, crie na hora.
          </p>
        </div>
        {semNenhumaFolha || falhou ? null : (
          <div className="folha__acoes">
            <Button
              variant="secondary"
              onClick={() => void exportarAno()}
              disabled={numeros.criadas.length === 0 || ocupado !== null}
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
        )}
      </header>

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
        <ComecoDaFolha editar={editar} onComecar={onPrimeiraFolha} />
      ) : (
        <>
          <section className="folha__cartoes" aria-label={`Números de ${ano}`}>
            {destaque ? (
              <CartaoDaFolhaAtual
                mes={destaque}
                anterior={anteriorDoDestaque}
                dia={dia}
                podeCriar={podeCriar(destaque)}
                ocupado={ocupado !== null}
                criando={ocupado === destaque.competencia}
                onAbrir={onAbrir}
                onCriar={() => void criar(destaque)}
              />
            ) : null}
            <CartaoDoFechado ano={ano} numeros={numeros} />
            <CartaoDaMedia ano={ano} numeros={numeros} atual={destaque} />
          </section>

          <div className="folha__barra-do-ano">
            <div
              className="folha__anos"
              role="group"
              aria-label="Ano das folhas"
            >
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
          </div>

          <div className="folha__tabela-caixa folha__tabela-caixa--ano">
            <table
              className="folha__tabela folha__tabela--ano"
              aria-label={`Competências de ${ano}`}
            >
              <thead>
                <tr>
                  <th scope="col">Competência</th>
                  <th scope="col">Situação</th>
                  <th scope="col" className="folha__valor folha__so-tela-larga">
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
                  <th scope="col">
                    <span className="folha__so-leitor">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visiveis.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="folha__suave">
                      Nenhuma folha neste filtro.
                    </td>
                  </tr>
                ) : null}
                {visiveis.map((m) => {
                  const mes = formatarCompetenciaPorExtenso(m.competencia);
                  const base = meses.find((x) => x.folhaId === m.baseFolhaId);
                  const valor = (v: number | undefined) =>
                    v === undefined ? "—" : formatarCentavos(v);
                  return (
                    <tr
                      key={m.competencia}
                      className={
                        m.folhaId ? "folha__linha-clicavel" : undefined
                      }
                      onClick={(e) => {
                        if (!m.folhaId) return;
                        if (
                          (e.target as HTMLElement).closest(
                            'button, [role="menu"]',
                          )
                        )
                          return;
                        onAbrir(m.folhaId);
                      }}
                    >
                      <th scope="row">
                        <span className="folha__mes">
                          <span
                            className={[
                              "folha__mes-icone",
                              m.folhaId ? "" : "folha__mes-icone--vazio",
                              m === destaque && m.folhaId
                                ? "folha__mes-icone--atual"
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            aria-hidden="true"
                          >
                            {m.folhaId ? (
                              <IconeFolha tamanho={18} />
                            ) : (
                              <IconeMais tamanho={16} />
                            )}
                          </span>
                          <span className="folha__mes-texto">
                            {m.folhaId ? (
                              <button
                                type="button"
                                className="folha__link"
                                onClick={() => onAbrir(m.folhaId!)}
                              >
                                {nomeDoMes(m.competencia)}
                              </button>
                            ) : (
                              <span>{nomeDoMes(m.competencia)}</span>
                            )}
                            <span className="folha__suave">
                              {m.folhaId
                                ? m.dataPagamento
                                  ? `Pagamento em ${formatarDiaCivil(m.dataPagamento)}`
                                  : "Sem data de pagamento"
                                : "Folha não criada"}
                            </span>
                            {m.pagamentoForaDoPrazo ? (
                              <span className="folha__alerta-curto">
                                <IconeAviso tamanho={14} />
                                Depois do 5º dia útil
                              </span>
                            ) : null}
                          </span>
                        </span>
                      </th>
                      <td>
                        {m.situacao ? (
                          <StatusBadge
                            variant={SITUACAO_DA_FOLHA[m.situacao].tom}
                          >
                            {SITUACAO_DA_FOLHA[m.situacao].rotulo}
                          </StatusBadge>
                        ) : (
                          <StatusBadge variant="neutral">
                            Não criada
                          </StatusBadge>
                        )}
                      </td>
                      <td className="folha__valor folha__so-tela-larga">
                        {m.folhaId ? m.pessoas : "—"}
                      </td>
                      <td className="folha__valor folha__so-tela-larga">
                        {valor(m.totais?.proventos)}
                      </td>
                      <td className="folha__valor folha__so-tela-larga">
                        {valor(m.totais?.descontos)}
                      </td>
                      <td className="folha__valor">
                        <strong>{valor(m.totais?.liquido)}</strong>
                      </td>
                      <td className="folha__mes-acoes">
                        {m.folhaId ? (
                          <MenuDeAcoes
                            assunto={nomeDoMes(m.competencia)}
                            nome={`Ações da folha de ${mes}`}
                            acoes={acoesDoMes(m)}
                          />
                        ) : podeCriar(m) ? (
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
                            Criar folha
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="folha__total-do-ano">
              <div>
                <strong>{`Total fechado em ${ano}`}</strong>
                <span className="folha__suave">
                  {numeros.media === null
                    ? "Nenhuma folha fechada"
                    : `${plural(numeros.fechadas.length, "folha fechada", "folhas fechadas")} · média de ${formatarCentavos(numeros.media)} por mês`}
                </span>
              </div>
              <strong className="folha__total-valor">
                {formatarCentavos(numeros.fechado)}
              </strong>
            </div>
          </div>

          <p className="folha__rodape">
            <IconeInformacao tamanho={16} />
            <span>
              “Criar folha” copia pessoas, datas e quem faz da folha anterior e
              já abre a planilha. Os valores são para conferência: o Evolli
              calcula INSS e IRRF, mas a folha oficial é a da contabilidade e
              nada é enviado ao governo, ao banco ou às pessoas.
            </span>
          </p>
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
