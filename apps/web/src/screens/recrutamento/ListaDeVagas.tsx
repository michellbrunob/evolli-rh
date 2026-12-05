/**
 * T229 — R-02/R-03: a lista de vagas. Resumo (abertas, para triar, tempo
 * até contratar), abas Abertas, Rascunhos e Encerradas com contador e a aba
 * na URL, busca sem acento, filtros em pílula, ordenação e o menu de ações
 * por vaga. Sem vaga nenhuma: o convite para abrir a primeira.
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
  TabsList,
  TabsTrigger,
} from "../../ui";
import {
  IconeBuscar,
  IconeCopiar,
  IconeEditar,
  IconeMais,
  IconeMaisAcoes,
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
import {
  AREAS,
  candidatos,
  dataCurta,
  dias,
  diasDesde,
  FILTROS_VAZIOS,
  filtrarVagas,
  local,
  MODELOS,
  NIVEIS,
  REGIMES,
  vagas as qtdVagas,
  type FiltrosDasVagas,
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

const ORDENS: readonly { valor: OrdemDasVagas; rotulo: string }[] = [
  { valor: "recentes", rotulo: "Mais recentes" },
  { valor: "antigas", rotulo: "Mais antigas" },
  { valor: "titulo", rotulo: "Título (A–Z)" },
  { valor: "candidatos", rotulo: "Mais candidatos" },
];

function opcoes(mapa: Readonly<Record<string, string>>, todas: string) {
  return [
    { valor: "", rotulo: todas },
    ...Object.entries(mapa).map(([valor, rotulo]) => ({ valor, rotulo })),
  ];
}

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
  const [ordem, setOrdem] = useState<OrdemDasVagas>("recentes");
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

  const daAba = useMemo(
    () =>
      filtrarVagas(
        (dados?.vagas ?? []).filter((v) => v.situacao === SITUACAO_DA_ABA[aba]),
        filtros,
        ordem,
      ),
    [dados, aba, filtros, ordem],
  );
  const contagem = (a: AbaDaLista) =>
    (dados?.vagas ?? []).filter((v) => v.situacao === SITUACAO_DA_ABA[a])
      .length;
  const comFiltro = Object.values(filtros).some((v) => v !== "");

  async function reabrir(v: ItemDaListaDeVagas) {
    try {
      await cliente.reabrir(v.id);
      onAviso("Vaga reaberta.");
      carregar();
    } catch {
      onAviso("Não foi possível reabrir a vaga. Tente de novo.", "erro");
    }
  }

  async function copiarLink(v: ItemDaListaDeVagas) {
    if (!dados?.carreiras || !v.codigo || !v.slug) return;
    const link = linkCompleto(
      enderecoDaVaga(dados.carreiras.slug, v.codigo, v.slug),
    );
    try {
      await navigator.clipboard.writeText(link);
      onAviso("Link da vaga copiado.");
    } catch {
      onAviso(
        "Não foi possível copiar. Abra a vaga e copie o link por lá.",
        "erro",
      );
    }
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
  return (
    <div className="recrut">
      {titulo}
      <section className="recrut__resumo" aria-label="Resumo das vagas">
        <div className="recrut__indicador">
          <span className="recrut__indicador-valor">{resumo.abertas}</span>
          <span className="recrut__indicador-rotulo">
            {resumo.abertas === 1 ? "vaga aberta" : "vagas abertas"}
          </span>
        </div>
        <div className="recrut__indicador">
          <span className="recrut__indicador-valor">{resumo.paraTriar}</span>
          <span className="recrut__indicador-rotulo">
            {resumo.paraTriar === 1
              ? "candidato para triar"
              : "candidatos para triar"}
          </span>
          {resumo.paraTriarAntigos > 0 ? (
            <p className="recrut__alerta" style={{ margin: 0 }}>
              {candidatos(resumo.paraTriarAntigos)} em Inscritos há mais de 5
              dias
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
            tempo médio até contratar, no ano
          </span>
        </div>
      </section>

      <TabsList label="Situação das vagas">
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
              placeholder="Buscar por título, área, cidade ou nível"
              value={filtros.busca}
              onChange={(e) =>
                setFiltros({ ...filtros, busca: e.target.value })
              }
            />
          </label>
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Área"
            opcoes={opcoes(AREAS, "Área: Todas")}
            valor={filtros.area}
            onMudar={(area) => setFiltros({ ...filtros, area })}
          />
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Modelo de trabalho"
            opcoes={opcoes(MODELOS, "Modelo: Todos")}
            valor={filtros.modelo}
            onMudar={(modelo) => setFiltros({ ...filtros, modelo })}
          />
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Tipo de contrato"
            opcoes={opcoes(REGIMES, "Contrato: Todos")}
            valor={filtros.regime}
            onMudar={(regime) => setFiltros({ ...filtros, regime })}
          />
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Nível"
            opcoes={opcoes(NIVEIS, "Nível: Todos")}
            valor={filtros.nivel}
            onMudar={(nivel) => setFiltros({ ...filtros, nivel })}
          />
          <ListaDeEscolha
            className="recrut__filtro"
            aria-label="Ordenar"
            opcoes={ORDENS}
            valor={ordem}
            onMudar={(o) => setOrdem(o as OrdemDasVagas)}
          />
          {comFiltro ? (
            <Button variant="subtle" onClick={() => setFiltros(FILTROS_VAZIOS)}>
              Limpar filtros
            </Button>
          ) : null}
        </div>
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
              ? { description: "Mude a busca ou limpe os filtros." }
              : {})}
          />
        ) : (
          <div className="recrut__cartao recrut__rolagem">
            <table className="recrut__tabela">
              <thead>
                <tr>
                  <th scope="col">Vaga</th>
                  <th scope="col">Local</th>
                  {aba !== "rascunhos" ? <th scope="col">Candidatos</th> : null}
                  <th scope="col">
                    {aba === "abertas"
                      ? "Aberta há"
                      : aba === "rascunhos"
                        ? "Atualizado em"
                        : "Encerrada em"}
                  </th>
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
                        onClick={() =>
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
                              })
                        }
                      >
                        {v.titulo}
                      </button>
                      <div className="recrut__mudo">
                        {[AREAS[v.area ?? ""], NIVEIS[v.nivel ?? ""]]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </div>
                    </td>
                    <td>{local(v)}</td>
                    {aba !== "rascunhos" ? (
                      <td>
                        {candidatos(v.candidatos.total)}
                        {v.candidatos.novos > 0 ? (
                          <>
                            {" "}
                            <StatusBadge variant="info">
                              {v.candidatos.novos === 1
                                ? "1 novo"
                                : `${v.candidatos.novos} novos`}
                            </StatusBadge>
                          </>
                        ) : null}
                      </td>
                    ) : null}
                    <td>
                      {aba === "abertas"
                        ? dias(diasDesde(v.publicadaEm ?? v.criadoEm))
                        : aba === "rascunhos"
                          ? dataCurta(v.atualizadoEm)
                          : dataCurta(v.encerradaEm)}
                    </td>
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
                              onSelect={() =>
                                onNavegar({
                                  tela: "vaga",
                                  vagaId: v.id,
                                  aba: "candidatos",
                                  vista: "quadro",
                                })
                              }
                            >
                              Ver candidatos
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem
                            icone={<IconeEditar tamanho={16} />}
                            onSelect={() =>
                              onNavegar({
                                tela: "editar",
                                vagaId: v.id,
                                secao: 1,
                              })
                            }
                          >
                            {v.situacao === "rascunho"
                              ? "Continuar editando"
                              : "Editar vaga"}
                          </DropdownMenuItem>
                          {v.situacao === "publicada" ? (
                            <DropdownMenuItem
                              icone={<IconeCopiar tamanho={16} />}
                              onSelect={() => void copiarLink(v)}
                            >
                              Copiar link
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem
                            icone={<IconeRepetir tamanho={16} />}
                            onSelect={() => setDuplicar(v)}
                          >
                            Duplicar
                          </DropdownMenuItem>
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
                            Excluir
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
      </div>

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
