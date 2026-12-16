/**
 * T258 — a lista do ano da Folha (paridade P-01 a P-07, P-09), na hierarquia
 * da referência: sem nenhuma folha, o começo em três passos; com folhas, os
 * três cartões, o ano e os filtros, os 12 meses de dezembro a janeiro (a
 * linha abre a planilha; o menu exporta, usa como base e exclui) e o total.
 * A folha de destaque vale para qualquer ano. Trocar de ano não pisca: o ano
 * anterior fica à vista até o novo chegar. O prazo legal do pagamento (5º dia
 * útil do mês seguinte, CLT, art. 459) vira alerta.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClienteDaFolha,
  ConfiguracaoDaFolha,
  FolhaAtual,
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
  IconeMaisAcoes,
  IconePlanilha,
} from "../../ui/icones";
import { Esqueleto } from "../../ui/movimento";
import {
  type ItemDoMenu,
  MenuDaFolha,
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
  competenciaAnterior,
  mesNoTexto,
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

/** O que a tela mostra, sempre do mesmo ano. */
interface Dados {
  readonly ano: number;
  readonly meses: readonly MesDoAno[];
  readonly config: ConfiguracaoDaFolha;
  readonly atual: FolhaAtual | null;
}

/** Enquanto carrega: os três cartões e a tabela, no mesmo lugar. */
function EsqueletoDoAno() {
  return (
    <>
      <div className="folha__cartoes" role="status" aria-busy="true">
        <span className="folha__so-leitor">Carregando as competências…</span>
        {[5, 4, 3].map((linhas) => (
          <div key={linhas} className="folha__cartao folha__cartao--espera">
            <Esqueleto rotulo="" linhas={linhas} compacto decorativo />
          </div>
        ))}
      </div>
      <div className="folha__carregando">
        <Esqueleto rotulo="" linhas={7} compacto decorativo />
      </div>
    </>
  );
}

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
  const [dados, setDados] = useState<Dados | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [excluindo, setExcluindo] = useState<MesDoAno | null>(null);
  // Só a última busca vale (trocar de ano rápido não mistura os anos).
  const busca = useRef(0);

  const carregar = useCallback(async () => {
    const minha = ++busca.current;
    setFalhou(null);
    try {
      const [meses, config, { atual }] = await Promise.all([
        cliente.ano(ano),
        cliente.configuracao(),
        cliente.atual(),
      ]);
      if (minha === busca.current) setDados({ ano, meses, config, atual });
    } catch (e) {
      if (minha === busca.current)
        setFalhou(mensagemDoErro(e, "Não foi possível carregar a folha."));
    }
  }, [cliente, ano]);

  useEffect(() => {
    void carregar();
    return () => {
      busca.current += 1;
    };
  }, [carregar]);

  const meses = dados?.meses ?? [];
  const config = dados?.config ?? null;
  const anoDosDados = dados?.ano ?? ano;
  const trocando = dados !== null && dados.ano !== ano;
  // Dá para criar até o mês que vem.
  const limite = proximaCompetencia(hoje);
  const editar = config?.permissoes.editar ?? false;
  const semNenhumaFolha = config !== null && config.anosComFolha.length === 0;
  const anos = [
    ...new Set([
      ...(config?.anosComFolha ?? []),
      Number(hoje.slice(0, 4)),
      ...(editar ? [Number(limite.slice(0, 4))] : []),
      ano,
    ]),
  ].sort((a, b) => b - a);

  async function criar(
    competencia: string,
    base: { folhaId: string; competencia: string | null } | null,
  ) {
    if (ocupado) return;
    if (semNenhumaFolha) {
      onPrimeiraFolha();
      return;
    }
    const mes = formatarCompetenciaPorExtenso(competencia);
    setOcupado(competencia);
    try {
      const r = await cliente.abrir(competencia, base?.folhaId);
      onAviso(
        !r.criada
          ? `A folha de ${mes} já existia`
          : base?.competencia
            ? `Folha de ${mes} criada a partir de ${formatarCompetenciaPorExtenso(base.competencia)}`
            : `Folha de ${mes} criada`,
      );
      onAbrir(r.folhaId);
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível criar a folha."), "erro");
      setOcupado(null);
    }
  }

  const baseDoMes = (m: MesDoAno) => {
    if (m.baseFolhaId === null) return null;
    const competencia =
      meses.find((x) => x.folhaId === m.baseFolhaId)?.competencia ??
      (dados?.atual?.mes.folhaId === m.baseFolhaId
        ? dados.atual.mes.competencia
        : null);
    return competencia ? { folhaId: m.baseFolhaId, competencia } : null;
  };
  /** A base pode ser de um ano que não está na tela: cria do mesmo jeito. */
  const criarMes = (m: MesDoAno) =>
    criar(
      m.competencia,
      baseDoMes(m) ??
        (m.baseFolhaId ? { folhaId: m.baseFolhaId, competencia: null } : null),
    );
  const seguinteDe = (m: MesDoAno) => {
    const seguinte = proximaCompetencia(m.competencia);
    return editar && m.folhaId && m.seguinteLivre && seguinte <= limite
      ? seguinte
      : null;
  };
  const criarSeguinte = (m: MesDoAno) =>
    criar(proximaCompetencia(m.competencia), {
      folhaId: m.folhaId!,
      competencia: m.competencia,
    });

  async function exportarMes(m: MesDoAno) {
    if (!m.folhaId || ocupado) return;
    setOcupado(m.competencia);
    try {
      const erro = await exportarPlanilhaDaFolha(cliente, m.folhaId);
      onAviso(
        erro ??
          `Planilha de ${formatarCompetenciaPorExtenso(m.competencia)} baixada`,
        erro ? "erro" : "sucesso",
      );
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível exportar."), "erro");
    } finally {
      setOcupado(null);
    }
  }

  async function exportarAno() {
    if (ocupado) return;
    setOcupado("ano");
    try {
      const erro = await exportarPlanilhaDoAno(cliente, anoDosDados);
      onAviso(
        erro ?? `Planilha de ${anoDosDados} baixada`,
        erro ? "erro" : "sucesso",
      );
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível exportar o ano."), "erro");
    } finally {
      setOcupado(null);
    }
  }

  async function excluir(m: MesDoAno) {
    if (!m.folhaId || m.versao === null) return;
    setOcupado(m.competencia);
    try {
      // A versão da lista: se a folha mudou depois, a exclusão é recusada.
      await cliente.excluir(m.folhaId, m.versao);
      onAviso(
        `Folha de ${formatarCompetenciaPorExtenso(m.competencia)} excluída`,
      );
    } catch (e) {
      onAviso(mensagemDoErro(e, "Não foi possível excluir a folha."), "erro");
    } finally {
      setExcluindo(null);
      await carregar();
      setOcupado(null);
    }
  }

  const numeros = numerosDoAno(meses);
  const destaque = dados?.atual?.mes ?? null;
  const podeCriar = (m: MesDoAno) =>
    editar && m.folhaId === null && m.competencia <= limite;

  const contagem = (f: Filtro) => meses.filter((m) => noFiltro(m, f)).length;
  const visiveis = meses
    .filter((m) => noFiltro(m, filtro))
    .slice()
    .reverse();

  function acoesDoMes(m: MesDoAno): ItemDoMenu[] {
    const folhaId = m.folhaId!;
    const seguinte = seguinteDe(m);
    return [
      {
        id: "abrir",
        rotulo: "Abrir a planilha",
        descricao: "Valores de cada pessoa",
        aoEscolher: () => onAbrir(folhaId),
      },
      ...(seguinte
        ? [
            {
              id: "base",
              rotulo: `Usar como base para ${mesNoTexto(seguinte, m.competencia.slice(0, 4))}`,
              descricao: "Copia pessoas, datas e quem faz",
              aoEscolher: () => void criarSeguinte(m),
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
              perigo: true,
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
        {semNenhumaFolha || !dados ? null : (
          <div className="folha__acoes">
            <Button
              variant="secondary"
              onClick={() => void exportarAno()}
              disabled={
                numeros.criadas.length === 0 || ocupado !== null || trocando
              }
              aria-busy={ocupado === "ano" || undefined}
            >
              <IconePlanilha tamanho={16} />
              {ocupado === "ano" ? "Exportando…" : "Exportar o ano"}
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
      ) : null}
      {!dados ? (
        falhou ? null : (
          <EsqueletoDoAno />
        )
      ) : semNenhumaFolha ? (
        <ComecoDaFolha editar={editar} onComecar={onPrimeiraFolha} />
      ) : (
        <>
          <section
            className="folha__cartoes"
            aria-label={`Números de ${anoDosDados}`}
          >
            {destaque ? (
              <CartaoDaFolhaAtual
                mes={destaque}
                anterior={dados.atual?.anterior ?? null}
                dia={dia}
                seguinte={
                  destaque.situacao === "fechada" ? seguinteDe(destaque) : null
                }
                ocupado={ocupado !== null}
                criando={ocupado === proximaCompetencia(destaque.competencia)}
                onAbrir={onAbrir}
                onCriarSeguinte={() => void criarSeguinte(destaque)}
              />
            ) : null}
            <CartaoDoFechado
              key={`fechado-${anoDosDados}`}
              ano={anoDosDados}
              numeros={numeros}
            />
            <CartaoDaMedia
              key={`media-${anoDosDados}`}
              ano={anoDosDados}
              numeros={numeros}
              atual={destaque}
            />
          </section>

          <div className="folha__barra-do-ano">
            <div
              className="folha__anos"
              role="group"
              aria-label="Ano das folhas"
            >
              {anos.map((a) => {
                const n = config?.folhasPorAno[String(a)] ?? 0;
                return (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={a === ano}
                    aria-label={`${a}, ${plural(n, "folha", "folhas")}`}
                    onClick={() => onAno(a)}
                  >
                    {a}
                    <span className="folha__pilula-numero" aria-hidden="true">
                      {n}
                    </span>
                  </button>
                );
              })}
            </div>
            <div
              className="folha__pilulas"
              role="group"
              aria-label="Filtrar os meses"
            >
              {FILTROS.map((f) => {
                const n = contagem(f.valor);
                return (
                  <button
                    key={f.valor}
                    type="button"
                    className={
                      f.valor === "em_aberto" && n > 0
                        ? "folha__pilula--alerta"
                        : undefined
                    }
                    aria-pressed={filtro === f.valor}
                    onClick={() => setFiltro(f.valor)}
                  >
                    {`${f.rotulo} (${n})`}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            key={anoDosDados}
            className={`folha__tabela-caixa folha__tabela-caixa--ano${trocando ? " folha__tabela-caixa--trocando" : ""}`}
            aria-busy={trocando || undefined}
          >
            <table
              className="folha__tabela folha__tabela--ano"
              aria-label={`Competências de ${anoDosDados}`}
            >
              <thead>
                <tr>
                  <th scope="col">Competência</th>
                  <th scope="col">Situação</th>
                  <th scope="col" className="folha__valor folha__so-tela-larga">
                    Pessoas
                  </th>
                  <th scope="col" className="folha__valor folha__so-tela-larga">
                    Ganhos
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
                      {`Nenhuma folha neste filtro em ${anoDosDados}.`}
                    </td>
                  </tr>
                ) : null}
                {visiveis.map((m) => {
                  const mes = formatarCompetenciaPorExtenso(m.competencia);
                  const base = baseDoMes(m);
                  // Folha só com zeros: traço, para não parecer um valor.
                  const vazia =
                    (m.totais?.proventos ?? 0) === 0 &&
                    (m.totais?.liquido ?? 0) === 0;
                  const valor = (v: number | undefined) =>
                    v === undefined || vazia ? "—" : formatarCentavos(v);
                  const eAtual =
                    m.folhaId !== null && m.folhaId === destaque?.folhaId;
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
                              eAtual ? "folha__mes-icone--atual" : "",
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
                                : editar && m.competencia > limite
                                  ? `Pode ser criada a partir de ${mesNoTexto(competenciaAnterior(m.competencia), anoDosDados)}`
                                  : "Folha não criada"}
                            </span>
                            {m.folhaId && m.pagamentoForaDoPrazo ? (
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
                          <MenuDaFolha
                            nome={`Ações da folha de ${mes}`}
                            classe="folha__botao-linha"
                            itens={acoesDoMes(m)}
                            desabilitado={ocupado !== null}
                          >
                            <IconeMaisAcoes tamanho={18} />
                          </MenuDaFolha>
                        ) : podeCriar(m) ? (
                          <Button
                            variant="secondary"
                            aria-label={
                              base
                                ? `Criar a folha de ${mes} a partir de ${formatarCompetenciaPorExtenso(base.competencia)}`
                                : `Criar a folha de ${mes}`
                            }
                            aria-busy={ocupado === m.competencia || undefined}
                            disabled={ocupado !== null || trocando}
                            onClick={() => void criarMes(m)}
                          >
                            {ocupado === m.competencia
                              ? "Criando…"
                              : "Criar folha"}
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
                <strong>{`Total fechado em ${anoDosDados}`}</strong>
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
                className="folha__botao-perigo"
                aria-busy={ocupado !== null || undefined}
                disabled={ocupado !== null}
                onClick={() => void excluir(excluindo)}
              >
                {ocupado !== null ? "Excluindo…" : "Excluir a folha"}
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
