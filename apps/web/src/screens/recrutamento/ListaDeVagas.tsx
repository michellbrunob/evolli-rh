/**
 * T229 — R-02/R-03: a lista de vagas. Resumo (abertas, para triar, tempo
 * até contratar), abas Abertas, Rascunhos e Encerradas com contador e a aba
 * na URL, busca sem acento, filtros, ordenação e o menu de ações por vaga.
 * Sem vaga nenhuma: o convite para abrir a primeira.
 *
 * T231 — R-105 (colunas por aba), R-111 (ordem padrão "mais candidatos
 * novos"; datas da aba), R-112 (gaveta "Filtrar vagas" com vários valores,
 * "Ver N vagas" e chips removíveis) e R-113 (subtextos do resumo, dicas por
 * aba e "Ver página pública" no menu).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, StatusBadge } from "../../components";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  ListaDeEscolha,
  Sheet,
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeBuscar,
  IconeCopiar,
  IconeEditar,
  IconeFiltrar,
  IconeMais,
  IconeMaisAcoes,
  IconeNovaAba,
  IconeRecrutamento,
  IconeRemover,
  IconeRepetir,
  IconeVer,
} from "../../ui/icones";
import type {
  ClienteDoRecrutamento,
  ItemDaListaDeVagas,
  ListaDeVagas as Lista,
} from "../../api/recrutamentoClient";
import { plural } from "../../format/plural";
import {
  AREAS,
  candidatos,
  dataCurta,
  dias,
  diasAteContratar,
  diasDesde,
  editadoHa,
  ETAPAS,
  FILTROS_VAZIOS,
  filtrarVagas,
  MODELOS,
  NIVEIS,
  NOME_DA_ETAPA,
  progressoDoRascunho,
  quantosFiltros,
  REGIMES,
  vagas as qtdVagas,
  type FiltrosDasVagas,
  type GrupoDoFiltroDeVagas,
  type OrdemDasVagas,
} from "./regrasDoRecrutamento";
import type { AbaDaLista, RotaDeRecrutamento } from "./rotasDeRecrutamento";
import {
  JanelaDeDuplicar,
  JanelaDeEncerrar,
  JanelaDeExcluirVaga,
} from "./JanelasDaVaga";
import { enderecoDaVaga, linkCompleto } from "./rotasDeRecrutamento";
import { useAvisar } from "../pesquisas/avisos";
import { RECRUTAMENTO_TITULO_ID } from "./rotasDeRecrutamento";
import "./RecrutamentoVagas.css";

const SITUACAO_DA_ABA: Readonly<
  Record<AbaDaLista, ItemDaListaDeVagas["situacao"]>
> = {
  abertas: "publicada",
  rascunhos: "rascunho",
  encerradas: "encerrada",
};

const ROTULO_DA_ABA: Readonly<Record<AbaDaLista, string>> = {
  abertas: "Abertas",
  rascunhos: "Rascunhos",
  encerradas: "Encerradas",
};

/** R-111 — as opções de ordem; a data de cada aba muda o rótulo. */
function ordensDaAba(
  aba: AbaDaLista,
): readonly { valor: OrdemDasVagas; rotulo: string }[] {
  const antigas =
    aba === "abertas"
      ? "Abertas há mais tempo"
      : aba === "rascunhos"
        ? "Editadas há mais tempo"
        : "Encerradas há mais tempo";
  return [
    { valor: "novos", rotulo: "Mais candidatos novos" },
    { valor: "candidatos", rotulo: "Mais candidatos" },
    { valor: "recentes", rotulo: "Mais recentes" },
    { valor: "antigas", rotulo: antigas },
    { valor: "titulo", rotulo: "Título (A–Z)" },
  ];
}

/** R-112 — os grupos da gaveta, na ordem da tela. */
const GRUPOS: readonly {
  grupo: GrupoDoFiltroDeVagas;
  rotulo: string;
  opcoes: Readonly<Record<string, string>>;
}[] = [
  { grupo: "area", rotulo: "Área", opcoes: AREAS },
  { grupo: "modelo", rotulo: "Modelo de trabalho", opcoes: MODELOS },
  { grupo: "regime", rotulo: "Contrato", opcoes: REGIMES },
  { grupo: "nivel", rotulo: "Nível", opcoes: NIVEIS },
];

const modeloDe = (v: ItemDaListaDeVagas) =>
  v.modeloTrabalho === "outro" && v.modeloTrabalhoOutro
    ? v.modeloTrabalhoOutro
    : (MODELOS[v.modeloTrabalho] ?? v.modeloTrabalho);
const contratoDe = (v: ItemDaListaDeVagas) =>
  v.regime === "outro" && v.regimeOutro
    ? v.regimeOutro
    : (REGIMES[v.regime] ?? v.regime);

export function ListaDeVagas({
  cliente,
  aba,
  onNavegar,
}: {
  readonly cliente: ClienteDoRecrutamento;
  readonly aba: AbaDaLista;
  readonly onNavegar: (rota: RotaDeRecrutamento) => void;
}) {
  const avisar = useAvisar();
  const onAviso = (titulo: string, tom?: "erro") =>
    avisar(titulo, tom ? { tom } : undefined);
  const [dados, setDados] = useState<Lista | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [filtros, setFiltros] = useState<FiltrosDasVagas>(FILTROS_VAZIOS);
  const [ordem, setOrdem] = useState<OrdemDasVagas>("novos");
  const [gaveta, setGaveta] = useState(false);
  const [encerrar, setEncerrar] = useState<ItemDaListaDeVagas | null>(null);
  const [duplicar, setDuplicar] = useState<ItemDaListaDeVagas | null>(null);
  const [excluir, setExcluir] = useState<ItemDaListaDeVagas | null>(null);

  const carregar = useCallback(() => {
    setFalhou(false);
    cliente
      .listarVagas()
      .then(setDados)
      .catch(() => setFalhou(true));
  }, [cliente]);
  useEffect(carregar, [carregar]);

  const daAbaSemFiltro = useMemo(
    () =>
      (dados?.vagas ?? []).filter((v) => v.situacao === SITUACAO_DA_ABA[aba]),
    [dados, aba],
  );
  const daAba = useMemo(
    () => filtrarVagas(daAbaSemFiltro, filtros, ordem),
    [daAbaSemFiltro, filtros, ordem],
  );
  const contagem = (a: AbaDaLista) =>
    (dados?.vagas ?? []).filter((v) => v.situacao === SITUACAO_DA_ABA[a])
      .length;
  const nFiltros = quantosFiltros(filtros);
  const comFiltro = nFiltros > 0 || filtros.busca.trim() !== "";

  const linkDa = (v: ItemDaListaDeVagas) =>
    dados?.carreiras && v.codigo && v.slug
      ? linkCompleto(enderecoDaVaga(dados.carreiras.slug, v.codigo, v.slug))
      : null;

  async function reabrir(v: ItemDaListaDeVagas) {
    try {
      await cliente.reabrir(v.id);
      onAviso(`${v.titulo} reaberta e aceitando candidaturas de novo.`);
      carregar();
    } catch {
      onAviso("Não foi possível reabrir a vaga. Tente de novo.", "erro");
    }
  }

  async function copiarLink(v: ItemDaListaDeVagas) {
    const link = linkDa(v);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      onAviso("Link da vaga copiado.");
    } catch {
      onAviso(
        "O link não foi copiado. Abra a página pública e copie o endereço do navegador.",
        "erro",
      );
    }
  }

  function removerFiltro(grupo: GrupoDoFiltroDeVagas, valor: string) {
    setFiltros((f) => ({ ...f, [grupo]: f[grupo].filter((x) => x !== valor) }));
  }

  const titulo = (
    <div className="recrut__cabecalho">
      <div>
        <h1 id={RECRUTAMENTO_TITULO_ID} tabIndex={-1}>
          Vagas
        </h1>
        <p className="recrut__subtitulo">
          Abra vagas, divulgue o link e acompanhe cada candidato.
        </p>
      </div>
      <div className="recrut__acoes">
        <Button
          onClick={() => onNavegar({ tela: "banco" })}
          variant="secondary"
        >
          Banco de talentos
        </Button>
        <Button
          onClick={() => onNavegar({ tela: "carreiras" })}
          variant="secondary"
        >
          Página de carreiras
        </Button>
        <Button onClick={() => onNavegar({ tela: "novaVaga" })}>
          <IconeMais tamanho={16} />
          Nova vaga
        </Button>
      </div>
    </div>
  );

  if (falhou) {
    return (
      <div className="recrut">
        {titulo}
        <EmptyState
          title="Não foi possível carregar as vagas"
          description="Confira a conexão e tente de novo."
          action={<Button onClick={carregar}>Tentar de novo</Button>}
        />
      </div>
    );
  }
  if (!dados) {
    return (
      <div className="recrut" aria-busy="true">
        {titulo}
        <p className="recrut__mudo">Carregando vagas…</p>
      </div>
    );
  }
  if (dados.vagas.length === 0) {
    return (
      <div className="recrut">
        {titulo}
        <EmptyState
          icon={<IconeRecrutamento tamanho={32} />}
          title="Abra a sua primeira vaga"
          description="Em poucos minutos a vaga fica no ar, com um link para divulgar onde quiser."
          action={
            <div>
              <Button onClick={() => onNavegar({ tela: "novaVaga" })}>
                Começar do zero
              </Button>
              <ol className="recrut__vazio-passos">
                <li>
                  <strong>1. Publique</strong>
                  Descreva a vaga em 5 etapas e publique.
                </li>
                <li>
                  <strong>2. Receba currículos</strong>
                  As pessoas se candidatam pelo link, sem criar conta.
                </li>
                <li>
                  <strong>3. Contrate</strong>
                  Conduza o funil e contrate pela Nova admissão.
                </li>
              </ol>
            </div>
          }
        />
      </div>
    );
  }

  const { resumo } = dados;
  const ano = new Date().getFullYear();
  const rascunhos = contagem("rascunhos");
  const encerradasNoAno = dados.vagas.filter(
    (v) =>
      v.situacao === "encerrada" &&
      v.encerradaEm &&
      new Date(v.encerradaEm).getFullYear() === ano,
  ).length;
  const chips = GRUPOS.flatMap(({ grupo, rotulo, opcoes }) =>
    filtros[grupo].map((valor) => ({
      grupo,
      valor,
      texto: `${rotulo}: ${opcoes[valor] ?? valor}`,
    })),
  );
  const abrir = (v: ItemDaListaDeVagas) =>
    v.situacao === "rascunho"
      ? onNavegar({
          tela: "editar",
          vagaId: v.id,
          secao: Math.min(5, v.etapaAlcancada),
        })
      : onNavegar({
          tela: "vaga",
          vagaId: v.id,
          aba: "candidatos",
          vista: "quadro",
        });

  return (
    <div className="recrut">
      {titulo}
      <section className="recrut__resumo" aria-label="Resumo das vagas">
        <div className="recrut__indicador">
          <span className="recrut__indicador-valor">{resumo.abertas}</span>
          <span className="recrut__indicador-rotulo">
            {resumo.abertas === 1 ? "vaga aberta" : "vagas abertas"}
          </span>
          <span className="recrut-vagas__indicador-extra">
            de {qtdVagas(dados.vagas.length)} ·{" "}
            {plural(rascunhos, "rascunho", "rascunhos")} ·{" "}
            {encerradasNoAno === 1
              ? `1 encerrada em ${ano}`
              : `${encerradasNoAno} encerradas em ${ano}`}
          </span>
        </div>
        <div className="recrut__indicador">
          <span className="recrut__indicador-valor">{resumo.paraTriar}</span>
          <span className="recrut__indicador-rotulo">
            {resumo.paraTriar === 1
              ? "candidato para triar"
              : "candidatos para triar"}
          </span>
          <span className="recrut-vagas__indicador-extra">
            {resumo.paraTriar === 0
              ? "Nenhum inscrito aguardando triagem"
              : "Inscritos aguardando triagem nas vagas abertas"}
          </span>
          {resumo.paraTriarAntigos > 0 ? (
            <p className="recrut__alerta" style={{ margin: 0 }}>
              {resumo.paraTriarAntigos === 1
                ? "1 está em Inscritos há mais de 5 dias"
                : `${resumo.paraTriarAntigos} estão em Inscritos há mais de 5 dias`}
            </p>
          ) : null}
        </div>
        <div className="recrut__indicador">
          <span className="recrut__indicador-valor">
            {resumo.diasAteContratar === null
              ? "—"
              : dias(resumo.diasAteContratar)}
          </span>
          <span className="recrut__indicador-rotulo">
            tempo médio até contratar
          </span>
          <span className="recrut-vagas__indicador-extra">
            {resumo.diasAteContratar === null
              ? `Aparece quando uma vaga tiver contratação em ${ano}`
              : `Média das vagas com contratação em ${ano}`}
          </span>
        </div>
      </section>

      <TabsList label="Situação das vagas" className="recrut__abas">
        {(Object.keys(ROTULO_DA_ABA) as AbaDaLista[]).map((a) => (
          <TabsTrigger
            key={a}
            id={`vagas-aba-${a}`}
            selected={a === aba}
            controls="vagas-painel"
            onClick={() => onNavegar({ tela: "lista", aba: a })}
          >
            {ROTULO_DA_ABA[a]} ({contagem(a)})
          </TabsTrigger>
        ))}
      </TabsList>

      <div
        id="vagas-painel"
        role="tabpanel"
        aria-labelledby={`vagas-aba-${aba}`}
        className="recrut"
      >
        <div className="recrut__filtros">
          <label className="recrut__busca">
            <span className="recrut__so-leitor">Buscar vagas</span>
            <IconeBuscar tamanho={16} />
            <input
              type="search"
              placeholder="Título, área ou cidade da vaga"
              value={filtros.busca}
              onChange={(e) =>
                setFiltros({ ...filtros, busca: e.target.value })
              }
            />
          </label>
          <Button
            variant="secondary"
            aria-haspopup="dialog"
            {...(nFiltros > 0
              ? {
                  "aria-label": `Filtrar, ${nFiltros === 1 ? "1 filtro ativo" : `${nFiltros} filtros ativos`}`,
                }
              : {})}
            onClick={() => setGaveta(true)}
          >
            <IconeFiltrar tamanho={16} />
            Filtrar
            {nFiltros > 0 ? (
              <span className="recrut-vagas__total" aria-hidden="true">
                {nFiltros}
              </span>
            ) : null}
          </Button>
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Ordenar"
            opcoes={ordensDaAba(aba)}
            valor={ordem}
            onMudar={(o) => setOrdem(o as OrdemDasVagas)}
          />
          {comFiltro ? (
            <Button variant="subtle" onClick={() => setFiltros(FILTROS_VAZIOS)}>
              Limpar filtros
            </Button>
          ) : null}
        </div>
        {chips.length > 0 ? (
          <div
            className="recrut-vagas__ativos"
            role="group"
            aria-label="Filtros ativos"
          >
            {chips.map((c) => (
              <Button
                key={`${c.grupo}-${c.valor}`}
                variant="secondary"
                aria-label={`Remover filtro ${c.texto}`}
                onClick={() => removerFiltro(c.grupo, c.valor)}
              >
                {c.texto} <span aria-hidden="true">×</span>
              </Button>
            ))}
          </div>
        ) : null}
        <p className="recrut__mudo" role="status" style={{ margin: 0 }}>
          {qtdVagas(daAba.length)}
        </p>

        {daAba.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title={
              comFiltro
                ? "Nenhuma vaga com esses filtros"
                : aba === "abertas"
                  ? "Nenhuma vaga aberta"
                  : aba === "rascunhos"
                    ? "Nenhum rascunho"
                    : "Nenhuma vaga encerrada"
            }
            {...(comFiltro
              ? {
                  description:
                    nFiltros === 0
                      ? `Nenhuma vaga encontrada para “${filtros.busca.trim()}”. Tente o título, a área ou a cidade.`
                      : "Mude a busca ou limpe os filtros.",
                }
              : {})}
          />
        ) : (
          <div className="recrut__cartao recrut__rolagem">
            <table className="recrut__tabela">
              <thead>
                <tr>
                  <th scope="col">Vaga</th>
                  {aba === "abertas" ? (
                    <>
                      <th scope="col">Modelo e contrato</th>
                      <th scope="col">Candidatos</th>
                      <th scope="col">Para triar</th>
                      <th scope="col">Aberta há</th>
                    </>
                  ) : aba === "rascunhos" ? (
                    <>
                      <th scope="col">Progresso</th>
                      <th scope="col">Última edição</th>
                    </>
                  ) : (
                    <>
                      <th scope="col">Candidatos</th>
                      <th scope="col">Encerrada em</th>
                    </>
                  )}
                  <th scope="col">
                    <span className="recrut__so-leitor">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {daAba.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <button
                        type="button"
                        className="recrut__link"
                        onClick={() => abrir(v)}
                      >
                        {v.titulo}
                      </button>
                      <div className="recrut__mudo">
                        {[AREAS[v.area ?? ""], NIVEIS[v.nivel ?? ""]]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </div>
                    </td>
                    {aba === "abertas" ? (
                      <ColunasDaAberta v={v} />
                    ) : aba === "rascunhos" ? (
                      <>
                        <td>{progressoDoRascunho(v.etapaAlcancada)}</td>
                        <td>
                          {editadoHa(v.atualizadoEm, v.atualizadoPorNome)}
                        </td>
                      </>
                    ) : (
                      <ColunasDaEncerrada v={v} />
                    )}
                    <td style={{ textAlign: "right" }}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <IconButton
                            label={`Ações da vaga ${v.titulo}`}
                            icon={<IconeMaisAcoes tamanho={16} />}
                            variant="subtle"
                          />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {v.situacao !== "rascunho" ? (
                            <DropdownMenuItem
                              icone={<IconeVer tamanho={16} />}
                              onSelect={() => abrir(v)}
                            >
                              Abrir vaga
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem
                            icone={<IconeEditar tamanho={16} />}
                            onSelect={() =>
                              v.situacao === "rascunho"
                                ? abrir(v)
                                : onNavegar({
                                    tela: "editar",
                                    vagaId: v.id,
                                    secao: 1,
                                  })
                            }
                          >
                            {v.situacao === "rascunho"
                              ? "Continuar editando"
                              : "Editar"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            icone={<IconeRepetir tamanho={16} />}
                            onSelect={() => setDuplicar(v)}
                          >
                            Duplicar
                          </DropdownMenuItem>
                          {v.situacao === "publicada" && linkDa(v) ? (
                            <>
                              <DropdownMenuItem
                                icone={<IconeCopiar tamanho={16} />}
                                onSelect={() => void copiarLink(v)}
                              >
                                Copiar link da vaga
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                icone={<IconeNovaAba tamanho={16} />}
                                onSelect={() =>
                                  window.open(
                                    linkDa(v)!,
                                    "_blank",
                                    "noopener,noreferrer",
                                  )
                                }
                              >
                                Ver página pública
                              </DropdownMenuItem>
                            </>
                          ) : null}
                          {v.situacao === "publicada" ? (
                            <DropdownMenuItem onSelect={() => setEncerrar(v)}>
                              Encerrar vaga
                            </DropdownMenuItem>
                          ) : null}
                          {v.situacao === "encerrada" ? (
                            <DropdownMenuItem onSelect={() => void reabrir(v)}>
                              Reabrir vaga
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            icone={<IconeRemover tamanho={16} />}
                            onSelect={() => setExcluir(v)}
                          >
                            {v.situacao === "rascunho"
                              ? "Excluir rascunho"
                              : "Excluir vaga"}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {aba === "abertas" && daAba.length > 0 ? (
          <p className="recrut-vagas__dica">
            “Para triar” conta quem está em Inscritos. Clique na vaga para ver
            os candidatos; Editar, Duplicar, Copiar link e Encerrar ficam no
            menu de ações.
          </p>
        ) : null}
        {aba === "encerradas" && daAba.length > 0 ? (
          <p className="recrut-vagas__dica">
            Vagas encerradas guardam candidatos, indicadores e histórico. Pelo
            menu de ações dá para duplicar ou reabrir.
          </p>
        ) : null}
      </div>

      <GavetaDeFiltrosDeVagas
        aberta={gaveta}
        filtros={filtros}
        daAba={daAbaSemFiltro}
        ordem={ordem}
        onFechar={() => setGaveta(false)}
        onAplicar={(f) => {
          setFiltros(f);
          setGaveta(false);
        }}
      />
      <JanelaDeEncerrar
        cliente={cliente}
        vaga={encerrar}
        onFechar={() => setEncerrar(null)}
        onFeito={(avisados) => {
          setEncerrar(null);
          onAviso(
            avisados > 0
              ? `Vaga encerrada. ${candidatos(avisados)} ${avisados === 1 ? "será avisado" : "serão avisados"} por e-mail.`
              : "Vaga encerrada.",
          );
          carregar();
        }}
      />
      <JanelaDeDuplicar
        cliente={cliente}
        vaga={duplicar}
        onFechar={() => setDuplicar(null)}
        onFeito={(id) => {
          setDuplicar(null);
          onAviso("Cópia criada como rascunho.");
          onNavegar({ tela: "editar", vagaId: id, secao: 1 });
        }}
      />
      <JanelaDeExcluirVaga
        cliente={cliente}
        vaga={excluir}
        onFechar={() => setExcluir(null)}
        onEncerrarEmVez={() => {
          setEncerrar(excluir);
          setExcluir(null);
        }}
        onFeito={() => {
          setExcluir(null);
          onAviso("Vaga excluída.");
          carregar();
        }}
      />
    </div>
  );
}

/** R-105 — Abertas: modelo e contrato, candidatos por etapa, para triar, aberta há. */
function ColunasDaAberta({ v }: { readonly v: ItemDaListaDeVagas }) {
  const { total, novos, etapas } = v.candidatos;
  const inscritos = etapas.inscritos ?? 0;
  const antigos = v.candidatos.paraTriarAntigos ?? 0;
  const publicada = v.publicadaEm ?? v.criadoEm;
  return (
    <>
      <td>
        {modeloDe(v)} · {contratoDe(v)}
        <div className="recrut__mudo">
          {[v.cidade, v.uf].filter(Boolean).join(" – ") || "—"}
        </div>
      </td>
      <td>
        {total === 0 ? (
          <span className="recrut__mudo">Nenhum candidato ainda</span>
        ) : (
          <>
            <span className="recrut-vagas__numero">{candidatos(total)}</span>
            {novos > 0 ? (
              <>
                {" "}
                <StatusBadge variant="info">
                  {novos === 1 ? "1 novo" : `${novos} novos`}
                </StatusBadge>
              </>
            ) : null}
            <div
              className="recrut-vagas__barra"
              role="img"
              aria-label={`Candidatos por etapa: ${ETAPAS.filter(
                (e) => (etapas[e] ?? 0) > 0,
              )
                .map((e) => `${NOME_DA_ETAPA[e]} ${etapas[e]}`)
                .join(", ")}`}
            >
              {ETAPAS.map((e) =>
                (etapas[e] ?? 0) > 0 ? (
                  <span
                    key={e}
                    data-etapa={e}
                    style={{ width: `${((etapas[e] ?? 0) / total) * 100}%` }}
                  />
                ) : null,
              )}
            </div>
          </>
        )}
      </td>
      <td>
        <span className="recrut-vagas__numero">{inscritos}</span>
        {antigos > 0 ? (
          <div className="recrut__alerta">
            {antigos === 1
              ? "1 há mais de 5 dias"
              : `${antigos} há mais de 5 dias`}
          </div>
        ) : null}
      </td>
      <td>
        Aberta há {dias(diasDesde(publicada))}
        <div className="recrut__mudo">{dataCurta(publicada).slice(0, 5)}</div>
      </td>
    </>
  );
}

/** R-105 — Encerradas: candidatos e aprovados; encerrada em e dias até contratar. */
function ColunasDaEncerrada({ v }: { readonly v: ItemDaListaDeVagas }) {
  const aprovados = v.candidatos.etapas.aprovados ?? 0;
  const ate = diasAteContratar(v);
  return (
    <>
      <td>
        {candidatos(v.candidatos.total)} ·{" "}
        {aprovados === 1 ? "1 aprovado" : `${aprovados} aprovados`}
      </td>
      <td>
        encerrada em {dataCurta(v.encerradaEm)}
        {ate !== null ? ` · ${dias(ate)} até contratar` : ""}
      </td>
    </>
  );
}

/**
 * R-112 — a gaveta "Filtrar vagas": caixas por grupo (vários valores), o que
 * se marca é rascunho e só vale em "Ver N vagas"; "Limpar" zera o rascunho.
 */
function GavetaDeFiltrosDeVagas({
  aberta,
  filtros,
  daAba,
  ordem,
  onFechar,
  onAplicar,
}: {
  readonly aberta: boolean;
  readonly filtros: FiltrosDasVagas;
  readonly daAba: readonly ItemDaListaDeVagas[];
  readonly ordem: OrdemDasVagas;
  readonly onFechar: () => void;
  readonly onAplicar: (f: FiltrosDasVagas) => void;
}) {
  const [rascunho, setRascunho] = useState<FiltrosDasVagas>(filtros);
  useEffect(() => {
    if (aberta) setRascunho(filtros);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta]);
  const n = filtrarVagas(daAba, rascunho, ordem).length;
  const alternar = (grupo: GrupoDoFiltroDeVagas, valor: string) =>
    setRascunho((r) => ({
      ...r,
      [grupo]: r[grupo].includes(valor)
        ? r[grupo].filter((x) => x !== valor)
        : [...r[grupo], valor],
    }));
  return (
    <Sheet
      aberto={aberta}
      titulo="Filtrar vagas"
      descricao="Escolha um ou mais filtros."
      onFechar={onFechar}
      rodape={
        <>
          <Button
            variant="subtle"
            onClick={() =>
              setRascunho({ ...FILTROS_VAZIOS, busca: rascunho.busca })
            }
          >
            Limpar
          </Button>
          <Button
            variant="primary"
            onClick={() => onAplicar(rascunho)}
            disabled={daAba.length === 0}
          >
            {n === 1 ? "Ver 1 vaga" : `Ver ${n} vagas`}
          </Button>
        </>
      }
    >
      {daAba.length === 0 ? (
        <p className="recrut__mudo">Esta aba ainda não tem vagas.</p>
      ) : (
        <div className="recrut-vagas__gaveta">
          {GRUPOS.map(({ grupo, rotulo, opcoes }) => (
            <fieldset key={grupo} className="recrut-vagas__grupo">
              <legend>{rotulo}</legend>
              <ul className="recrut-vagas__opcoes">
                {Object.entries(opcoes).map(([valor, nome]) => (
                  <li key={valor}>
                    <label>
                      <input
                        type="checkbox"
                        checked={rascunho[grupo].includes(valor)}
                        onChange={() => alternar(grupo, valor)}
                      />
                      {nome}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
        </div>
      )}
    </Sheet>
  );
}
